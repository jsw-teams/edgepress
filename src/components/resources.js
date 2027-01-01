import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { minifyCss } from "../content.js";
import { writeTablerIconAssets } from "../tabler-icons.js";

const source = path => new URL(path, import.meta.url);
const hash = bytes => createHash("sha256").update(bytes).digest("hex").slice(0, 12);

// Run after theme hooks, templates, slots and injections. A code sample displaying
// a component attribute is not a mount. Match only actual opening tags.
export function inspectPage(html) {
  const openings = (html.replace(/<!--[\s\S]*?-->|<(script|style|textarea)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "").match(/<[a-z][\w:-]*\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi) || []);
  const tags = openings.join("\n");
  const names = field => new Set([...tags.matchAll(new RegExp("\\sdata-ep-" + field + "=[\"']([a-z0-9-]+)[\"']", "gi"))].map(m => m[1]));
  const objects = openings.filter(tag => /\sdata-ep-object3d=/.test(tag));
  const full = /\sdata-ep-(?:flipcard|carousel3d|cube3d|behavior)=/.test(tags);
  return {
    tags, objects, full,
    components: names("component"), views: names("view"),
    icons: names("icon"),
    code: /\bep-code-bar\b/.test(tags),
    tabs: /\sdata-ep-tabs=/.test(tags),
    media: /\sdata-ep-player-mode=["'](?:custom|minimal)["']/.test(tags),
    docViewer: /\sdata-ep-doc-viewer=/.test(tags),
    imageViewer: /\sdata-ep-image-viewer=/.test(tags) || /<img\b/i.test(tags),
    sponsor: /\sdata-ep-sponsor=/.test(tags),
    postNavigation: /\sdata-ep-post-nav=/.test(tags),
    motion: /\sdata-ep-motion=/.test(tags),
    experience: /data-ep-experience=|data-ep-layout=["'](?:orbital|knowledge-network|infinite-canvas)["']|ep-generative-field/.test(tags),
    spatial: full || /\sdata-ep-(?:scene|layer3d|object3d|tilt|depth|parallax)=/.test(tags),
    mascot: /data-ep-shape=["']custom:(?:panda|bear)-host["']/.test(tags),
    glb: /data-ep-src=["'][^"']+\.glb(?:[?#][^"']*)?["']/i.test(tags)
  };
}

// A build owns this promise cache. Concurrent pages requesting the same runtime
// share one read, compilation and write. No unused variants are emitted.
export function createResources({ config, theme, builtIns, directory, compactScript, assetMap }) {
  const cache = new Map();
  const once = (key, fn) => {
    if (!cache.has(key)) cache.set(key, Promise.resolve().then(fn));
    return cache.get(key);
  };
  function asset(name, path, type = "js") {
    const sources = Array.isArray(path) ? path : [path];
    return once([name,...sources,type].join("|"), async () => {
      const chunks = await Promise.all(sources.map(file=>once("source:"+file,()=>readFile(file,"utf8"))));
      let text = chunks.join(type==="js"?"\n;\n":"\n");
      if (type === "js") text = compactScript(text, config);
      if (type === "css") {
        if (config.build.minifyCss !== false) text = minifyCss(text);
      }
      const filename = "ep-" + name + "." + hash(text) + "." + type;
      await writeFile(join(directory, filename), text);
      return "/assets/" + filename;
    });
  }
  function icons(page) {
    const requested = page.icons;
    for (const name of config.theme?.icons || []) requested.add(name);
    if (page.code) for (const name of ["code","copy","check","alert-circle"]) requested.add(name);
    if (page.tags.includes("ep-language-switch")) requested.add("world");
    if (builtIns.search.enabled) { requested.add("search"); requested.add("x"); }
    if (!requested.size) return "";
    return once("icons:" + [...requested].sort().join(","), async () => {
      await once("license", async () => writeFile(join(directory, "ep-tabler-icons.LICENSE"),
        await readFile(source("../icons/TablerIcons.LICENSE"))));
      return (await writeTablerIconAssets(requested, directory)).href;
    });
  }
  function landscape() {
    return once("horizon", async () => {
      let html = await readFile(source("./spatial/horizon.html"), "utf8");
      const tones = [
        ["#bed6c2","#605372"],["#8abbb0","#443f63"],["#42898a","#263951"],
        ["#1f595e","#122333"],["#f5e2be","#1b303a"],["#fdf9f0","#101b27"]
      ];
      const tokens = ["far","mid","ink","dark","sand","paper"];
      const colors = mode => tokens.map((key,i) => "--coast-" + key + ":" + tones[i][mode]).join(";");
      for (const [markup, cls] of html.matchAll(/<svg\b[^>]*class="(ep-[\w-]+)"[^>]*>[\s\S]*?<\/svg>/g)) {
        const svg = markup.replace(/<svg[^>]+>/, tag => tag + "<style>:root{" + colors(0) +
          ";color:#fff9eb99}@media(prefers-color-scheme:dark){:root{" + colors(1) + ";color:#fffaec42}}</style>");
        const file = cls + "." + hash(svg) + ".svg";
        await writeFile(join(directory, file), svg);
        html = html.replace(markup, '<img class="' + cls + '" src="/assets/' + file + '" alt="" decoding="async">');
      }
      return html;
    });
  }

  const byPage = config.build.spatialByPage ?? theme.name === "canvas";
  const spatial = builtIns.spatial;
  function spatialAssets(page, urls) {
    if (!spatial.enabled || !(page.spatial || (!byPage && spatial.autoUpgradeTheme && theme.chain.includes("canvas")))) return;
    const { tags, objects, full } = page;
    const scene = spatial.resolveConfig(theme.spatial);
    if (objects.length) urls.layers = asset("layers", source("./spatial/layers.js"));
    if (theme.chain.includes("canvas") && scene.ambient && (tags.includes("ep-spatial-hero") || scene.horizon)) {
      urls.landscape = landscape();
      urls.horizon = asset("horizon", source("./spatial/horizon.css"), "css");
    }
    const planes = byPage && !full && objects.length && objects.every(tag =>
      tag.includes('data-ep-renderer="layers"') && tag.includes("data-ep-poster=") && !tag.includes("data-ep-src="));
    const host = byPage && page.mascot && !full && objects.length === 1 && !/data-ep-(?:motion|hud)=/.test(tags);
    const shapes = Array.from(tags.matchAll(/data-ep-shape="custom:([^"]+)"/g), m => m[1]);
    const sceneFiles = new Set(shapes.map(key=>theme.sceneModules[key]).filter(Boolean));
    if(sceneFiles.size) urls.scenes=Promise.all([...sceneFiles].map(file=>asset(file.slice(0,-3).replaceAll("/","-"),assetMap.get(file))));
    const solid = byPage && !full && !page.mascot && !scene.ambient && shapes.length &&
      shapes.length === objects.length && Array.isArray(config.build.solidScenes) &&
      shapes.every(name => config.build.solidScenes.includes(name)) &&
      !/data-ep-(?:hud|wireframe|src|animate|motion|layer3d|scroll3d)=/.test(tags);
    const models = objects.length && !planes || !byPage || tags.includes("data-ep-behavior=");
    const widgets = /data-ep-(?:flipcard|carousel3d|cube3d)=/.test(tags);
    const profile = solid ? "solid" : planes ? "planes" : host ? "host" : models ? "spatial" : "surfaces";
    const scripts = [source("./spatial/surfaces.js")];
    if (widgets) scripts.push(source("./spatial/widgets.js"));
    if (models) {
      scripts.push(spatial.runtimeScript);
      if (!host) {
        scripts.push(source("./spatial/orbit.js"),source("./spatial/picking.js"));
        if(!solid && objects.some(tag=>!tag.includes('data-ep-renderer="canvas"')))
          urls.gpu=asset("webgl",source("./spatial/webgl.js"));
      }
      scripts.push(source("./spatial/viewer.js"));
    }
    if (tags.includes('data-ep-behavior="foley"')) scripts.push(source("./spatial/foley.js"));
    urls.spatial = asset(profile,scripts);
    urls.spatialCss = asset("spatial",spatial.runtimeStylesheet,"css");
    if (page.mascot) urls.mascot = asset("mascot", source("./spatial/mascot.js"));
    if (page.glb) urls.glb = asset("glb", source("./spatial/glb.js"));
  }
  const descriptors = [
    ["search", builtIns.search], ["consent", builtIns.consent], ["toc", builtIns.toc],
    ["dataSaver", builtIns.dataSaver, "data-saver"],
    ["media", builtIns.media || { enabled: true, runtimeScript: source("./media-player.js"), runtimeStylesheet: source("./media-player.css") }],
    ["docViewer", builtIns.docViewer, "doc-viewer"],
    ["imageViewer", builtIns.imageViewer, "image-viewer"],
    ["sponsor", builtIns.sponsor, "sponsor"],
    ["postNavigation", builtIns.postNavigation, "post-navigation"],
    ["accessibility", builtIns.accessibility, "accessibility"],
    ["motion", {runtimeScript:source("./motion/motion.js")}],
    ["experience", {runtimeScript:source("./motion/experience.js")}],
    ["code", builtIns.code || { enabled: true, runtimeScript: source("../runtime/code.js"), runtimeStylesheet: source("../runtime/code.css") }],
    ["primitives", {runtimeScript:source("../runtime/primitives.js")}]
  ];
  return async (page, { toc = false } = {}) => {
    const urls = { icons: icons(page) };
    const uses = {
      ...page,
      toc,
      media: page.media && builtIns.media?.enabled !== false,
      code: page.code && builtIns.code?.enabled !== false && builtIns.code?.interactive !== false,
      docViewer: page.docViewer && builtIns.docViewer?.enabled !== false,
      imageViewer: page.imageViewer && builtIns.imageViewer?.enabled !== false && builtIns.imageViewer?.interactive !== false,
      sponsor: page.sponsor && builtIns.sponsor?.enabled !== false,
      postNavigation: page.postNavigation && builtIns.postNavigation?.enabled === true,
      accessibility: builtIns.accessibility?.enabled !== false,
      primitives: page.tabs
    };
    for (const [id, definition, name = id] of descriptors) {
      if (!definition) continue;
      if (!(uses[id] ?? definition.enabled)) continue;
      if (definition.runtimeScript && (id !== "toc" || definition.interactive !== false)) urls[id] = asset(name, definition.runtimeScript);
      if (definition.runtimeStylesheet) urls[id + "Css"] = asset(name, definition.runtimeStylesheet, "css");
      if (definition.bootstrapScript) urls[id + "Bootstrap"] = asset(name + "-bootstrap", definition.bootstrapScript);
    }
    spatialAssets(page, urls);
    const results = await Promise.allSettled(Object.values(urls));
    const failed = results.find(result => result.status === "rejected");
    if (failed) throw failed.reason;
    return Object.fromEntries(Object.keys(urls).map((name, i) => [name, results[i].value]));
  };
}
