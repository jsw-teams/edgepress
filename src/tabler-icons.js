import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const EDITOR_DIR = join(dirname(fileURLToPath(import.meta.url)), "editor");
const sha256 = (value) => createHash("sha256").update(value).digest("hex");

function rangesFor(face) {
  const value = face.match(/unicode-range\s*:\s*([^;}]+)/i)?.[1] || "";
  return value.split(",").map((range) => {
    const match = range.trim().match(/^U\+([0-9a-f]+)(?:-([0-9a-f]+))?$/i);
    return match ? [Number.parseInt(match[1], 16), Number.parseInt(match[2] || match[1], 16)] : null;
  }).filter(Boolean);
}

function faceContains(face, codepoint) {
  return rangesFor(face).some(([start, end]) => codepoint >= start && codepoint <= end);
}

function faceFontName(face) {
  const source = face.match(/src\s*:[^;}]*url\(([^)]+)\)/i)?.[1];
  if (!source) return "";
  return source.trim().replace(/^['"]|['"]$/g, "").split("/").at(-1).split("?")[0];
}

export async function writeTablerIconAssets(requestedNames, outputDirectory) {
  const names = [...new Set([...requestedNames].map((name) => String(name).trim().toLowerCase()).filter(Boolean))].sort();
  if (!names.length) return { href: "", assets: [] };
  const catalog = JSON.parse(await readFile(join(EDITOR_DIR, "tabler-icons.json"), "utf8"));
  const invalid = names.filter((name) => !Object.hasOwn(catalog, name));
  if (invalid.length) throw new Error(`Unknown Tabler icon${invalid.length === 1 ? "" : "s"}: ${invalid.join(", ")}`);
  const cssSource = await readFile(join(EDITOR_DIR, "tabler-icons.css"), "utf8");
  const faces = [...cssSource.matchAll(/@font-face\s*\{([^{}]+)\}/gi)].map((match) => match[1]);
  const requiredFaces = new Map();
  const iconRules = [];
  for (const name of names) {
    const unicode = String(catalog[name] || "").replace(/^U\+/i, "");
    const codepoint = Number.parseInt(unicode, 16);
    if (!/^[\da-f]{4,6}$/i.test(unicode) || !Number.isFinite(codepoint)) throw new Error(`Tabler icon "${name}" has no valid outline glyph`);
    const face = faces.find((item) => faceContains(item, codepoint));
    if (!face) throw new Error(`Tabler font subset for icon "${name}" was not found`);
    const font = faceFontName(face);
    if (!font) throw new Error(`Tabler font source for icon "${name}" was not found`);
    requiredFaces.set(font, face);
    iconRules.push(`.ti-${name}::before{content:"\\${unicode}"}`);
  }

  const assets = [];
  const rewrittenFaces = [];
  for (const [font, face] of requiredFaces) {
    const bytes = await readFile(join(EDITOR_DIR, "fonts", font));
    const filename = `ep-tabler-font.${sha256(bytes)}.woff2`;
    await writeFile(join(outputDirectory, filename), bytes);
    assets.push(filename);
    let rewritten = face.replace(/url\(([^)]+)\)/i, `url("/assets/${filename}")`);
    rewritten = rewritten.replace(/font-display\s*:[^;}]+;?/ig, "");
    rewritten = `${rewritten};font-display:swap`;
    rewrittenFaces.push(`@font-face{${rewritten}}`);
  }
  const base = '.ti{font-family:"tabler-icons";font-style:normal;font-weight:400;font-variant:normal;text-transform:none;line-height:1;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale}';
  const css = `${rewrittenFaces.join("")}\n${base}\n${iconRules.join("\n")}`;
  const stylesheet = `ep-tabler-icons.${sha256(css)}.css`;
  await writeFile(join(outputDirectory, stylesheet), css, "utf8");
  assets.push(stylesheet);
  return { href: `/assets/${stylesheet}`, assets };
}
