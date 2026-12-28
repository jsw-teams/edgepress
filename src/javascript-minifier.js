const WORD = /[A-Za-z0-9_$]/;
const MERGE_OPERATORS = new Set([
  "++", "--", "**", "//", "/*", "*/", "=>", "==", "===", "!=", "!==", "<=", ">=", "&&", "||", "??", "?.",
  "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "<<", ">>", ">>>", "**=", "??=", "&&=", "||=", "...",
]);
const SCRIPT_KEYWORDS_BEFORE_SLASH = new Set([
  "return", "throw", "case", "yield", "await", "delete", "void", "typeof", "in", "of", "instanceof", "else", "do",
]);

function copyQuoted(source, start, quote) {
  let index = start + 1;
  while (index < source.length) {
    const char = source[index++];
    if (char === "\\") index++;
    else if (char === quote) break;
  }
  return index;
}

function copyRegex(source, start) {
  let index = start + 1;
  let inClass = false;
  while (index < source.length) {
    const char = source[index++];
    if (char === "\\") { index++; continue; }
    if (char === "[" && !inClass) { inClass = true; continue; }
    if (char === "]" && inClass) { inClass = false; continue; }
    if (char === "/" && !inClass) {
      while (/[A-Za-z]/.test(source[index] || "")) index++;
      return index;
    }
    if (char === "\n" || char === "\r") return start + 1;
  }
  return start + 1;
}

function skipTemplateExpression(source, start) {
  let index = start;
  let depth = 1;
  let canStartRegex = true;
  let word = "";
  let previous = "";
  while (index < source.length && depth > 0) {
    const char = source[index];
    const next = source[index + 1];
    if (char === "'" || char === '"') {
      index = copyQuoted(source, index, char);
      canStartRegex = false;
      word = "";
      previous = char;
      continue;
    }
    if (char === "`") {
      index = copyTemplate(source, index);
      canStartRegex = false;
      word = "";
      previous = "`";
      continue;
    }
    if (char === "/" && next === "/") {
      index += 2;
      while (index < source.length && source[index] !== "\n" && source[index] !== "\r") index++;
      continue;
    }
    if (char === "/" && next === "*") {
      const end = source.indexOf("*/", index + 2);
      index = end < 0 ? source.length : end + 2;
      continue;
    }
    if (char === "/" && canStartRegex) {
      const end = copyRegex(source, index);
      if (end > index + 1) {
        index = end;
        canStartRegex = false;
        word = "";
        previous = "/";
        continue;
      }
    }
    if (char === "{") depth++;
    else if (char === "}" && --depth === 0) return index + 1;
    if (WORD.test(char)) {
      word += char;
      canStartRegex = SCRIPT_KEYWORDS_BEFORE_SLASH.has(word);
    } else {
      word = "";
      if (char === ")" || char === "]" || char === "." || (char === "+" && previous === "+") || (char === "-" && previous === "-")) {
        canStartRegex = false;
      } else canStartRegex = true;
    }
    previous = char;
    index++;
  }
  return index;
}

function copyTemplate(source, start) {
  let index = start + 1;
  while (index < source.length) {
    const char = source[index];
    if (char === "\\") { index += 2; continue; }
    if (char === "`") return index + 1;
    if (char === "$" && source[index + 1] === "{") {
      index = skipTemplateExpression(source, index + 2);
      continue;
    }
    index++;
  }
  return index;
}

function needsSpace(previous, next, word) {
  if (!previous || !next) return false;
  if (WORD.test(previous) && WORD.test(next)) return true;
  if (/\d/.test(previous) && next === ".") return true;
  if (WORD.test(previous) && next === "/" && SCRIPT_KEYWORDS_BEFORE_SLASH.has(word)) return true;
  return MERGE_OPERATORS.has(previous + next);
}

/** Remove comments and indentation while retaining line breaks and token boundaries. */
export function minifyJavaScript(source) {
  const input = String(source ?? "");
  const output = [];
  let index = 0;
  let pendingSpace = false;
  let previous = "";
  let word = "";
  let canStartRegex = true;

  const append = (text) => {
    output.push(text);
    if (text.length) {
      const last = text.at(-1);
      if (WORD.test(last)) word += last;
      else if (last === "\n" || last === ".") word = "";
      else if (/[^A-Za-z0-9_$]/.test(last)) word = "";
      previous = last;
    }
  };

  while (index < input.length) {
    const char = input[index];
    const next = input[index + 1];
    if (char === "'" || char === '"' || char === "`") {
      if (pendingSpace && needsSpace(previous, char, word)) append(" ");
      pendingSpace = false;
      const end = char === "`" ? copyTemplate(input, index) : copyQuoted(input, index, char);
      append(input.slice(index, end));
      index = end;
      word = "";
      canStartRegex = false;
      continue;
    }
    if (char === "/" && next === "/") {
      let end = index + 2;
      while (end < input.length && input[end] !== "\n" && input[end] !== "\r") end++;
      pendingSpace = true;
      index = end;
      continue;
    }
    if (char === "/" && next === "*") {
      const keepLicense = input[index + 2] === "!" || /^\/\*\s*@(?:license|preserve)/i.test(input.slice(index, index + 32));
      let end = input.indexOf("*/", index + 2);
      end = end < 0 ? input.length : end + 2;
      if (keepLicense) {
        if (pendingSpace && needsSpace(previous, char, word)) append(" ");
        append(input.slice(index, end));
      } else {
        const lineBreaks = input.slice(index, end).match(/\r\n|\r|\n/g)?.length || 0;
        pendingSpace = true;
        if (lineBreaks) {
          if (output.at(-1) !== "\n") append("\n");
          for (let count = 1; count < lineBreaks; count++) append("\n");
          previous = "\n";
          word = "";
          pendingSpace = false;
        }
      }
      index = end;
      continue;
    }
    if (char === "/" && canStartRegex) {
      const end = copyRegex(input, index);
      if (end > index + 1) {
        if (pendingSpace && needsSpace(previous, char, word)) append(" ");
        pendingSpace = false;
        append(input.slice(index, end));
        index = end;
        word = "";
        canStartRegex = false;
        continue;
      }
    }
    if (char === "\r" || char === "\n") {
      while (index < input.length && /[\t \r\n]/.test(input[index])) index++;
      if (output.at(-1) !== "\n") append("\n");
      previous = "\n";
      word = "";
      pendingSpace = false;
      continue;
    }
    if (char === " " || char === "\t" || char === "\f") {
      pendingSpace = true;
      index++;
      continue;
    }
    if (pendingSpace && needsSpace(previous, char, word)) append(" ");
    pendingSpace = false;
    const prior = previous;
    append(char);
    if (WORD.test(char)) canStartRegex = SCRIPT_KEYWORDS_BEFORE_SLASH.has(word);
    else if (char === ")" || char === "]" || char === "}" || char === "." ||
        (char === "+" && prior === "+") || (char === "-" && prior === "-")) canStartRegex = false;
    else canStartRegex = true;
    index++;
  }
  return output.join("").trim();
}
