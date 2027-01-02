import { MarkdownNode, markdownError } from "./markdown-node.js";
import { parseComponent } from "./markdown-tag.js";
import { inlineNodes, referenceDefinition, codePairs } from "./markdown-inline.js";

export { MarkdownNode, makeTag } from "./markdown-node.js";

const fenceSyntax = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const alertSyntax = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/i;
const moreCommentSyntax = /^ {0,3}<!--\s*more\s*-->[ \t]*$/i;
const footnoteDefSyntax = /^ {0,3}\[\^([A-Za-z0-9_-]{1,64})\]:\s*(.*)$/;
const headingSyntax = /^ {0,3}(#{1,6})(?:[ \t]+(.*)|$)/;
const underline = /^ {0,3}(=+|-+)[ \t]*$/;
const thematic = /^ {0,3}((?:\*[ \t]*){3,}|(?:_[ \t]*){3,}|(?:-[ \t]*){3,})$/;
const listSyntax = /^( *)([-+*]|\d{1,9}[.)])([ \t]+|$)(.*)$/;
const quoteSyntax = /^ {0,3}>[ \t]?/;
const indented = /^(?: {4}|\t)/;
function fenceAt(line) {
  const match = fenceSyntax.exec(line);
  if (match && !(match[1].startsWith("`") && match[2].includes("`"))) return match;
}
function closes(line,opening) {
  const match = fenceSyntax.exec(line);
  return match && match[1][0] === opening[1][0] && match[1].length >= opening[1].length && !match[2].trim();
}
function interrupts(line) {
  return moreCommentSyntax.test(line) || fenceAt(line) || footnoteDefSyntax.test(line) || headingSyntax.test(line) || quoteSyntax.test(line) ||
    !indented.test(line) && listSyntax.test(line) || thematic.test(line);
}
function checkDepth(depth,location) {
  if (depth > 48) throw markdownError({location},"Block nesting exceeds 48 levels.");
}

function splitCells(line) {
  const source = line.trim();
  const next = source.includes("`") ? codePairs(source) : null;
  const cells = [];
  let current = "";
  for (let i=source.startsWith("|") ? 1 : 0;i<source.length;i++) {
    const c=source[i];
    if (c === "\\" && i+1 < source.length) {
      if (source[i+1] !== "|") current += c;
      current += source[++i];
    } else if (c === "`" && next.has(i)) {
      let end = next.get(i);
      while (source[end] === "`") end++;
      current += source.slice(i,end).replace(/\\\|/g,"|");
      i = end-1;
    } else if (c === "|") {
      cells.push(current.trim());
      current = "";
      if (i === source.length-1) return cells;
    } else current += c;
  }
  cells.push(current.trim());
  return cells;
}

function tableHeader(line,next) {
  if (!line.includes("|") || !next || !next.includes("-") || !/^[ \t:|-]+$/.test(next)) return;
  const headers = splitCells(line), rules = splitCells(next);
  if (headers.length !== rules.length || rules.some(cell=>!/^:?-+:?$/.test(cell))) return;
  const alignments = rules.map(rule=>rule.startsWith(":") ? rule.endsWith(":") ? "center" : "left" : rule.endsWith(":") ? "right" : null);
  return {headers,alignments};
}

function parseListBlock(lines, startIndex, firstLine, ctx, depth) {
  const start = listSyntax.exec(lines[startIndex]);
  const base = start[1].length, marker = start[2].at(-1), ordered = /^\d/.test(start[2]);
  const number = ordered ? parseInt(start[2],10) : 1;
  const items = [];
  let index = startIndex, loose = false;
  while (index < lines.length) {
    const m = listSyntax.exec(lines[index]);
    if (!m || m[1].length !== base || m[2].at(-1) !== marker || thematic.test(lines[index])) break;
    const itemLine = index++;
    const indent = base+m[2].length+(m[3].length > 4 ? 1 : m[3].length || 1);
    const task = /^\[([ xX])\]\s+(.*)$/.exec(m[4]);
    const sub = [task ? task[2] : m[3].length > 4 ? m[3].slice(1)+m[4] : m[4]];
    const attrs = task ? {checked:task[1] !== " "} : {};
    let pending = 0;
    while (index < lines.length) {
      const line = lines[index];
      if (!line.trim()) { pending++; index++; continue; }
      const spaces = line.match(/^ */)[0].length;
      if (spaces < indent && (pending || interrupts(line) || !sub.at(-1))) {
        const sibling = listSyntax.exec(line);
        if (pending && sibling && spaces === base && sibling[2].at(-1) === marker) loose = true;
        break;
      }
      if (pending) {
        loose = true;
        for (;pending;pending--) sub.push("");
      }
      sub.push(line.slice(Math.min(spaces,indent)));
      index++;
    }
    const children = markdownBlocks(sub,firstLine+itemLine,ctx,depth+1);
    items.push(new MarkdownNode("item",attrs,children,{line:firstLine+itemLine,file:ctx.file}));
  }
  if (!loose) for (const item of items) item.children = item.children.flatMap(child=>child.type === "paragraph" ? child.children : child);
  const attrs = ordered && number !== 1 ? {ordered,start:number} : {ordered};
  return {node:new MarkdownNode("list",attrs,items,{line:firstLine+startIndex,file:ctx.file}),next:index};
}

function markdownBlocks(lines,firstLine,ctx,depth) {
  const nodes = [];
  const {file,refs} = ctx;
  let index=0;
  const at = (offset = index) => ({line:firstLine+offset,file});
  const inline = (s,offset=index) => inlineNodes(s,firstLine+offset,file,refs);
  checkDepth(depth,at());
  while (index < lines.length) {
    const line=lines[index];
    if (!line.trim() || moreCommentSyntax.test(line)) { index++; continue; }
    const fence = fenceAt(line);
    if (fence) {
      const start=index++, indent = line.indexOf(fence[1]), content = [];
      while (index < lines.length && !closes(lines[index],fence)) {
        const text=lines[index++];
        content.push(text.slice(Math.min(indent,text.match(/^ */)[0].length)));
      }
      if (index >= lines.length) throw markdownError({location:at(start)},`Unclosed code fence on line ${firstLine+start}.`);
      index++;
      nodes.push(new MarkdownNode("fence",{content:content.join("\n"),language:fence[2].trim().split(/\s+/)[0] || "text"},[],at(start)));
      continue;
    }
    if (indented.test(line)) {
      const start=index, content=[];
      while (index < lines.length && (!lines[index].trim() || indented.test(lines[index]))) content.push(lines[index++].replace(indented,""));
      while (content.length && !content.at(-1).trim()) content.pop();
      nodes.push(new MarkdownNode("fence",{content:content.join("\n"),language:"text"},[],at(start)));
      continue;
    }
    const def = footnoteDefSyntax.exec(line);
    if (def) {
      const start=index++, body=[def[2]];
      while (index < lines.length && (/^ {2,}/.test(lines[index]) || (!lines[index].trim() && /^ {2,}/.test(lines[index+1] || "")))) {
        body.push(lines[index++].replace(/^ {2,4}/,""));
      }
      nodes.push(new MarkdownNode("footnoteDef",{id:def[1]},inline(body.join("\n").trim(),start),at(start)));
      continue;
    }
    const heading=headingSyntax.exec(line);
    if (heading) {
      const title=(heading[2]||"").replace(/(?:^|\s+)#+[ \t]*$/,"").trim();
      nodes.push(new MarkdownNode("heading",{level:heading[1].length},inline(title),at()));
      index++;
      continue;
    }
    if (thematic.test(line)) { nodes.push(new MarkdownNode("hr",{},[],at())); index++; continue; }
    if (quoteSyntax.test(line)) {
      const start=index,quote=[];
      while (index < lines.length && quoteSyntax.test(lines[index])) quote.push(lines[index++].replace(quoteSyntax,""));
      const alert = alertSyntax.exec(quote[0]);
      const offset = alert ? 1 : 0;
      const children=markdownBlocks(quote.slice(offset),firstLine+start+offset,ctx,depth+1);
      nodes.push(new MarkdownNode(alert ? "callout" : "blockquote",alert ? {tone:alert[1].toLowerCase()} : {},children,at(start)));
      continue;
    }
    if (listSyntax.test(line)) {
      const list = parseListBlock(lines,index,firstLine,ctx,depth);
      nodes.push(list.node);
      index=list.next;
      continue;
    }
    const table=tableHeader(line,lines[index+1]);
    if (table) {
      const {headers,alignments}=table;
      const start=index;
      const row = (values,type,n) => new MarkdownNode("tr",{},headers.map((_,col)=>
        new MarkdownNode(type,alignments[col]?{align:alignments[col]}:{},inline(values[col]||"",n),at(n))),at(n));
      const rows = [row(headers,"th",index)];
      index+=2;
      while (index < lines.length && lines[index].trim() && lines[index].includes("|") && !interrupts(lines[index])) {
        rows.push(row(splitCells(lines[index]),"td",index));
        index++;
      }
      nodes.push(new MarkdownNode("table",{},rows,at(start)));
      continue;
    }
    const start=index, paragraph=[line.trimStart()];
    index++;
    let level;
    while (index < lines.length && lines[index].trim()) {
      const rule=underline.exec(lines[index]);
      if (rule) {
        level=rule[1][0]==="="?1:2;
        index++;
        break;
      }
      if (interrupts(lines[index]) || tableHeader(lines[index],lines[index+1])) break;
      paragraph.push(lines[index++].trimStart());
    }
    const content=paragraph.join("\n").trimEnd();
    nodes.push(new MarkdownNode(level?"heading":"paragraph",level?{level}:{},inline(content,start),at(start)));
  }
  return nodes;
}

function parseScope(lines,start,ctx,expectedClose="",depth=0) {
  const nodes=[];
  const {file,refs}=ctx;
  let index=start, bufferStart=start, fence;
  checkDepth(depth,{file,line:start+1});
  const flush = () => {
    for (const block of markdownBlocks(lines.slice(bufferStart,index),bufferStart+1,ctx,depth)) nodes.push(block);
  };
  while (index < lines.length) {
    const line = lines[index];
    if (fence) {
      if (closes(line,fence)) fence=null;
      index++;
      continue;
    }
    fence=fenceAt(line);
    if (fence || indented.test(line) || !line.trimStart().startsWith("{%")) { index++; continue; }
    const part=parseComponent(line,index+1,file);
    if (!part) {
      const input = line.trim();
      if (input.endsWith("%}") && input.includes("{%")) {
        const ast=inlineNodes(input,index+1,file,refs);
        if (ast.length === 1 && ast[0].type === "tag") {
          flush(); nodes.push(ast[0]); bufferStart=++index; continue;
        }
      }
      index++;
      continue;
    }
    if (part.closing) {
      if (!expectedClose) throw markdownError({location:part.location},`Unexpected closing component "${part.closing}".`);
      if (part.closing !== expectedClose) throw markdownError({location:part.location},`Expected closing component "${expectedClose}", got "${part.closing}".`);
      flush();
      return {nodes,next:index+1};
    }
    flush();
    if (part.node.selfClosing) index++;
    else {
      const child=parseScope(lines,index+1,ctx,part.node.tag,depth+1);
      part.node.children=child.nodes;
      index=child.next;
    }
    nodes.push(part.node);
    bufferStart=index;
  }
  flush();
  if (expectedClose) throw markdownError({location:{line:start,file}},`Component "${expectedClose}" has no closing tag.`);
  return {nodes,next:index};
}

export function parseMarkdown(source,file="") {
  const lines=String(source??"").replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n").replace(/\0/g,"\uFFFD").split("\n");
  const refs=new Map();
  let fence;
  for (let i=0;i<lines.length;i++) {
    const line=lines[i];
    if (fence) {
      if (closes(line,fence)) fence=null;
      continue;
    }
    if ((fence=fenceAt(line))) continue;
    if (!/^ {0,3}\[/.test(line)) continue;
    const entry = referenceDefinition(line);
    if (entry) {
      if (!refs.has(entry[0])) refs.set(...entry);
      lines[i]="";
    }
  }
  return parseScope(lines,0,{file,refs}).nodes;
}
