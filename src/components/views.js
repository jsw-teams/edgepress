import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { compileTemplate } from "../template.js";
import { escapeHtml, isSafeObjectKey } from "../html.js";

// A view is authored alongside a site component, never in untrusted Markdown.
// Its language, query results and named Markdown slots share one lexical scope.
export async function loadViews(cwd, state) {
  const dir = join(cwd, "components", "views");
  const files = await readdir(dir, { withFileTypes: true }).catch(error => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const names = new Set(files.filter(file => file.isFile()).map(file => file.name).sort());
  const views = new Map();
  for (const file of names) {
    if (!file.endsWith(".html")) continue;
    const id = file.slice(0,-5);
    if (!/^[a-z][a-z0-9-]{0,40}$/.test(id)) throw new Error("Invalid view name: " + id);
    const source = await readFile(join(dir, file), "utf8");
    state.stamp.update(file).update(source);
    // Only rendered Markdown can supply raw fragments. URLs are checked
    // after binding, so even a hostile string in a data file is rejected.
    if (/\{\{\{/.test(source) || /\b(?:href|src|poster|action)\s*=\s*(["'])\s*\{\{(?!url:)/i.test(source)) {
      throw new Error(file + " needs escaped values, {{slot:name}} for Markdown and {{url:path}} for dynamic URLs");
    }
    try { views.set(id, compileTemplate(source)); }
    catch (error) { throw new Error(file + ": " + error.message, { cause: error }); }
    for (const type of ["css","js"]) {
      const path = id + "." + type;
      if (names.has(path)) state.assets.push({ type, path: join(dir, path), view: id });
    }
  }
  return (context, data) => {
    const { attrs, language, slots } = context;
    const render = views.get(attrs.view);
    if (!render) throw new Error("Missing component view: " + attrs.view);
    const items = context.items.map((item, i, records) => ({
      ...(item && typeof item === "object" ? item : {value:item}),
      position: i + 1, sequence: records.length - i
    }));
    const groups = new Map();
    if (attrs.groupBy) {
      if (!isSafeObjectKey(attrs.groupBy) || !/^[a-z][\w-]*$/i.test(attrs.groupBy)) throw new Error("Invalid view groupBy");
      for (const item of items) {
        const key = Object.hasOwn(item, attrs.groupBy) ? item[attrs.groupBy] : "";
        if (typeof key === "object") throw new Error("View groups need scalar keys");
        if (!groups.has(key)) groups.set(key, { key, items: [] });
        groups.get(key).items.push(item);
      }
    }
    const content = render({
      attrs, data, language, items, lead: items[0], rest: items.slice(1), count: items.length,
      groups: Array.from(groups.values(), group => ({ ...group, count: group.items.length, lead: group.items[0], rest: group.items.slice(1) }))
    }, slots);
    const tag = attrs.as || "div";
    const attr = (key, value) => value ? " " + key + '="' + escapeHtml(value) + '"' : "";
    return "<" + tag + attr("data-ep-view", attrs.view) + attr("id", attrs.id) +
      attr("class", attrs.class) + attr("aria-label", attrs.label) + ">" + content + "</" + tag + ">";
  };
}
