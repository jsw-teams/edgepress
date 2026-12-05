export const CODE_LANGUAGES = Object.freeze([
  "abap", "abc", "agda", "arduino", "ascii art", "assembly", "bash", "basic", "bnf", "c", "c#", "c++", "clojure", "coffeescript", "coq", "css", "dart", "dhall", "diff", "docker", "ebnf", "elixir", "elm", "erlang", "f#", "flow", "fortran", "gherkin", "glsl", "go", "graphql", "groovy", "haskell", "hcl", "html", "idris", "java", "javascript", "json", "julia", "kotlin", "latex", "less", "lisp", "livescript", "llvm ir", "lua", "makefile", "markdown", "markup", "matlab", "mathematica", "mermaid", "nix", "notion formula", "objective-c", "ocaml", "pascal", "perl", "php", "plain text", "powershell", "prolog", "protobuf", "purescript", "python", "r", "racket", "reason", "ruby", "rust", "sass", "scala", "scheme", "scss", "shell", "smalltalk", "solidity", "sql", "swift", "toml", "typescript", "vb.net", "verilog", "vhdl", "visual basic", "webassembly", "xml", "yaml", "java/c/c++/c#"
]);

const ALIASES = new Map([
  ["js", "javascript"], ["node", "javascript"], ["nodejs", "javascript"],
  ["ts", "typescript"], ["py", "python"], ["htm", "html"], ["yml", "yaml"],
  ["sh", "bash"], ["shell script", "shell"], ["plain", "plain text"], ["txt", "plain text"]
]);

const SHORT_LABELS = Object.freeze({
  "plain text": "TXT", javascript: "JS", typescript: "TS", python: "PY", html: "HTML", css: "CSS",
  json: "{}", bash: "SH", shell: "SH", powershell: "PS", go: "GO", rust: "RS", java: "JV", php: "PHP",
  sql: "SQL", yaml: "YML", xml: "XML", markdown: "MD", docker: "DK", c: "C", "c++": "C++", "c#": "C#"
});

const ICONS = Object.freeze({
  javascript: "brand-javascript", typescript: "brand-typescript", python: "brand-python", html: "brand-html5",
  css: "brand-css3", go: "brand-golang", rust: "brand-rust", php: "brand-php", powershell: "brand-powershell",
  docker: "brand-docker", vue: "brand-vue", react: "brand-react", bash: "terminal-2", shell: "terminal-2",
  "plain text": "file-text", json: "braces", sql: "database", java: "coffee", markdown: "markdown",
  yaml: "file-code", xml: "file-code"
});

export function normalizeCodeLanguage(value) {
  const language = String(value || "").trim().toLowerCase();
  return ALIASES.get(language) || language || "plain text";
}

export function codeLanguageLabel(value) {
  const language = normalizeCodeLanguage(value);
  const labels = {
    "plain text": "Plain text", javascript: "JavaScript", typescript: "TypeScript", python: "Python",
    html: "HTML", css: "CSS", json: "JSON", yaml: "YAML", xml: "XML", bash: "Bash", shell: "Shell",
    powershell: "PowerShell", go: "Go", rust: "Rust", java: "Java", php: "PHP", sql: "SQL", markdown: "Markdown",
    docker: "Dockerfile", c: "C", "c++": "C++", "c#": "C#"
  };
  return labels[language] || language.replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

export function codeLanguageShortLabel(value) {
  const language = normalizeCodeLanguage(value);
  return SHORT_LABELS[language] || language.slice(0, 3).toUpperCase();
}

export function codeLanguageIcon(value) {
  return ICONS[normalizeCodeLanguage(value)] || "code";
}

export function detectCodeLanguage(source) {
  const code = String(source || "").trim();
  if (!code) return "plain text";
  if (/^#!.*\bpython\b/i.test(code) || /^(?:async\s+)?def\s+[A-Za-z_]\w*\s*\(|^class\s+[A-Za-z_]\w*\s*(?:\([^)]*\))?\s*:/m.test(code) || /^from\s+[\w.]+\s+import\s+|^import\s+[\w.]+(?:\s+as\s+\w+)?\s*$/m.test(code)) return "python";
  if (/^\s*<!doctype\s+html\b|<\/?(?:html|head|body|main|section|div|span|p|h[1-6]|script|style|button|input)\b[^>]*>/i.test(code)) return "html";
  if (/^\s*\{[\s\S]*\}\s*$/.test(code)) {
    try { JSON.parse(code); return "json"; } catch {}
  }
  if (/^\s*(?:--|\/\*).*[\r\n]|^\s*(?:SELECT|WITH|INSERT\s+INTO|UPDATE\s+\w+\s+SET|CREATE\s+TABLE|DELETE\s+FROM)\b/i.test(code)) return "sql";
  if (/^\s*(?:#!.*\b(?:bash|sh)\b|set\s+-[euxo]|export\s+[A-Z_][A-Z0-9_]*=|(?:echo|printf|cd|mkdir|curl|grep|awk|sed)\s+[^\n]*)/m.test(code)) return "bash";
  if (/^\s*(?:package\s+main|func\s+(?:main|\w+)\s*\()/m.test(code)) return "go";
  if (/^\s*(?:fn\s+main\s*\(|use\s+std::|let\s+mut\s+\w+)/m.test(code)) return "rust";
  if (/^\s*(?:public\s+class\s+|class\s+\w+\s*\{[\s\S]*public\s+static\s+void\s+main)/m.test(code)) return "java";
  if (/^\s*(?:interface\s+\w+|type\s+\w+\s*=|enum\s+\w+|import\s+type\s+)/m.test(code) || /:\s*(?:string|number|boolean|unknown|any|void)\b/.test(code)) return "typescript";
  if (/^\s*(?:const|let|var)\s+[$\w]+\s*=|\b(?:function|console\.|export\s+default|import\s+\{)[\s\S]*|=>/m.test(code)) return "javascript";
  if (/^[.#@]?[\w*\s,>:+~()[\]-]+\s*\{\s*[\w-]+\s*:/m.test(code)) return "css";
  if (/^\s*(?:---\s*$|[\w.-]+\s*:\s*(?:[^\n]*|$))/m.test(code) && code.includes(":")) return "yaml";
  if (/^\s*<\?xml\b|<\w+:[\w-]+\b/i.test(code)) return "xml";
  return "plain text";
}
