import { createHash } from "node:crypto";

function routeSegment(value, fallback = "untitled") {
  const normalized = String(value ?? "").normalize("NFKC").trim().toLowerCase()
    .replace(/[^\p{L}\p{N}._~-]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
  return encodeURIComponent(normalized || fallback).replace(/%[0-9a-f]{2}/gi, (match) => match.toUpperCase());
}

function routePath(value, fallback = "untitled") {
  const segments = String(value ?? "").replace(/\\/g, "/").split("/").filter(Boolean);
  return segments.map((segment) => routeSegment(segment, fallback)).join("/") || fallback;
}

export function normalizeRoute(value) {
  const raw = String(value || "").trim();
  if (!raw.startsWith("/") || raw.startsWith("//") || /[?#\\\u0000-\u001f]/.test(raw) || raw.split("/").includes("..")) {
    throw new Error(`Invalid document URL: ${raw}`);
  }
  for (const part of raw.split("/").filter(Boolean)) {
    let decoded;
    try { decoded = decodeURIComponent(part); }
    catch { throw new Error("Invalid document URL: " + raw); }
    if (/^(?:\.{1,2}|(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?)$/i.test(decoded) ||
        /[\\/:*?"<>|\u0000-\u001f\u007f]|[. ]$/.test(decoded)) {
      throw new Error("Invalid document URL: " + raw);
    }
  }
  const path = "/" + raw.split("/").filter(Boolean).join("/");
  return path === "/" ? path : `${path}/`;
}

/** Resolve an explicit route or a site permalink pattern into a safe static path. */
export function formatDocumentUrl({ explicit, pattern, kind, slug, data = {}, language = "en" } = {}) {
  if (explicit !== undefined && explicit !== null && String(explicit).trim()) return normalizeRoute(explicit);
  if (!pattern) return normalizeRoute(kind === "post" ? `/posts/${slug}/` : `/pages/${slug}/`);

  const date = String(data.date || "2026-01-01");
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})(?:[Tt ](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(date);
  if (!dateMatch) throw new Error(`Invalid date for permalink: ${date}`);
  const dateParts = {
    year: dateMatch[1], month: dateMatch[2], day: dateMatch[3],
    hour: dateMatch[4] || "00", minute: dateMatch[5] || "00", second: dateMatch[6] || "00"
  };
  const hasTimezone = /(?:Z|[+-]\d{2}(?::?\d{2})?)$/i.test(date);
  const parsedTimestamp = hasTimezone ? Date.parse(date) : Number.NaN;
  const utcTimestamp = Date.UTC(
    Number(dateParts.year), Number(dateParts.month) - 1, Number(dateParts.day),
    Number(dateParts.hour), Number(dateParts.minute), Number(dateParts.second)
  );
  const timestamp = Math.floor((Number.isFinite(parsedTimestamp) ? parsedTimestamp : utcTimestamp) / 1000);
  const sourceTitle = String(data.sourcePath || data.titleFile || slug || "untitled").replace(/\\/g, "/").replace(/\.md$/i, "");
  const filename = String(data.name || sourceTitle.split("/").at(-1) || slug || "untitled");
  const postTitle = data.post_title || data.title || slug;
  const hash = createHash("sha1").update(`${sourceTitle}${date}`).digest("hex").slice(0, 12);
  const categories = Array.isArray(data.categories) ? data.categories : data.category;
  const category = categories === undefined || categories === null || categories === ""
    ? data.default_category || "uncategorized"
    : Array.isArray(categories) ? categories.map((item) => routeSegment(item)).join("/") : routePath(categories);
  const permalinkDefaults = data.permalinkDefaults || data.permalink_defaults || {};
  const values = {
    ...dateParts,
    i_month: String(Number(dateParts.month)),
    i_day: String(Number(dateParts.day)),
    timestamp: String(timestamp),
    title: routePath(sourceTitle, routeSegment(slug, "untitled")),
    post_title: routeSegment(postTitle, slug),
    name: routeSegment(filename, "untitled"),
    slug: routeSegment(slug, "untitled"),
    id: routeSegment(data.id || slug, "untitled"),
    category,
    hash,
    lang: routeSegment(data.lang || permalinkDefaults.lang || language, "en")
  };
  const source = String(pattern).trim();
  if (!source || source.startsWith("//") || /[?#\\\u0000-\u001f]/.test(source) || source.split("/").includes("..")) {
    throw new Error(`Invalid permalink pattern: ${source}`);
  }
  const path = source.replace(/:([a-z][a-z0-9_]*)/gi, (token, key) => {
    const name = key.toLowerCase();
    if (Object.hasOwn(values, name)) return values[name];
    const frontmatterKey = Object.keys(data).find((candidate) => candidate.toLowerCase() === name);
    const defaultsKey = Object.keys(permalinkDefaults).find((candidate) => candidate.toLowerCase() === name);
    const customValue = frontmatterKey ? data[frontmatterKey] : permalinkDefaults[defaultsKey];
    if (typeof customValue === "string" || typeof customValue === "number") return routeSegment(customValue, "untitled");
    if (Array.isArray(customValue) && customValue.every((value) => typeof value === "string" || typeof value === "number")) return customValue.map((value) => routeSegment(value)).join("/");
    throw new Error(`Unknown permalink token: ${token}`);
  });
  return normalizeRoute(path.startsWith("/") ? path : `/${path}`);
}
