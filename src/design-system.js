import { rgbToHsl, hslToRgb, rgbToHex, parseHex, contrastRatio } from "./color-system.js";

const designRows = [
  ["swiss-editorial", "Swiss Editorial", "#F5F5F2", "#171717", "#D92332", "#D4D4D0", "sans", "grid", "paper", "compact", "index", "restrained"],
  ["paper-ink", "Paper & Ink", "#F8F5ED", "#292722", "#835D40", "#D8D0C2", "serif", "paper", "paper", "editorial", "chapter", "slow"],
  ["bauhaus", "Bauhaus", "#F2EFE5", "#171717", "#D13B32", "#E7B72C", "sans", "geometry", "flat", "standard", "geometric", "snappy"],
  ["constructivism", "Constructivism", "#E6DCC8", "#171717", "#BD3028", "#948674", "display", "diagonal", "rough", "compact", "directional", "decisive"],
  ["de-stijl", "De Stijl", "#F4F2E9", "#171717", "#D82626", "#1649A1", "sans", "orthogonal", "flat", "compact", "geometric", "snappy"],
  ["editorial-collage", "Editorial Collage", "#F0E7D9", "#252525", "#B95042", "#819287", "serif", "collage", "paper", "editorial", "freeform", "layered"],
  ["kinetic-typography", "Kinetic Typography", "#E7E6DE", "#181818", "#FF4B24", "#AAAAA0", "display", "type", "flat", "compact", "typographic", "kinetic"],
  ["digital-zine", "Digital Zine", "#F5E8D0", "#262320", "#E86683", "#527C9A", "display", "zine", "paper", "editorial", "issue", "playful"],
  ["letterpress", "Letterpress", "#E9DFCA", "#302923", "#864334", "#B9AA90", "serif", "letterpress", "ink", "editorial", "index", "measured"],
  ["newspaper-grid", "Newspaper Grid", "#F6F4ED", "#1D1D1B", "#9E3030", "#C9C6BB", "serif", "newspaper", "paper", "dense", "edition", "measured"],
  ["nordic", "Nordic", "#F4F3EE", "#34453E", "#537451", "#DCE4DB", "sans", "landscape", "natural", "airy", "chapter", "slow"],
  ["japanese-minimal", "Japanese Minimal", "#F7F4ED", "#33302B", "#A63838", "#C7BBA8", "serif", "minimal", "paper", "airy", "chapter", "restrained"],
  ["east-asian-ink", "East Asian Ink", "#F5F3EB", "#242A28", "#9A3838", "#A6B4AB", "cjk-serif", "ink-landscape", "ink", "airy", "scroll", "slow"],
  ["botanical", "Botanical", "#F2F0E5", "#263A2B", "#537451", "#D6DCC7", "serif", "botanical", "natural", "airy", "organic", "growth"],
  ["wabi-sabi", "Wabi-Sabi", "#DCD3C1", "#49453D", "#88755C", "#A9A99A", "serif", "imperfect", "rough", "airy", "organic", "slow"],
  ["zen-garden", "Zen Garden", "#EAE7DC", "#484D46", "#939B85", "#C8C2B1", "sans", "garden", "sand", "airy", "spatial", "slow"],
  ["art-nouveau", "Art Nouveau", "#E8D9B8", "#385348", "#B47C44", "#8D4557", "serif", "curvilinear", "ornamental", "editorial", "path", "flowing"],
  ["art-deco", "Art Deco", "#172B2A", "#E8E0CD", "#D7B778", "#38635D", "display", "radial", "metal", "compact", "radial", "ceremonial"],
  ["scroll-painting", "Scroll Painting", "#EEE7D5", "#31372F", "#A44B3E", "#9DAE9C", "cjk-serif", "scroll", "ink", "airy", "scroll", "slow"],
  ["naturalist", "Naturalist", "#EDE7D6", "#354335", "#8A6946", "#8E9F82", "serif", "specimen", "natural", "editorial", "field-index", "measured"],
  ["modern-product", "Modern Product", "#FFFFFF", "#171717", "#5555D9", "#E7E7EB", "sans", "product", "flat", "compact", "contextual", "snappy"],
  ["cobalt-engineering", "Cobalt Engineering", "#F2F6FC", "#14243C", "#0F62FE", "#C8D8EF", "sans", "engineering-grid", "technical", "dense", "system-map", "precise"],
  ["material-expressive", "Material Expressive", "#F7F2FA", "#252038", "#6750A4", "#E8DEF8", "sans", "expressive", "soft", "standard", "contextual", "elastic"],
  ["soft-glass", "Soft Glass", "#EDF3F9", "#243347", "#3677BD", "#FFFFFF", "sans", "spatial-product", "glass", "standard", "contextual", "restrained"],
  ["terminal", "Terminal", "#101713", "#D7E8DB", "#58D68D", "#293B30", "mono", "terminal", "screen", "dense", "command", "type"],
  ["blueprint", "Blueprint", "#12395C", "#DCEFFF", "#79C6E8", "#396787", "mono", "blueprint", "blueprint", "dense", "coordinates", "precise"],
  ["instrument-panel", "Instrument Panel", "#1A2127", "#E3E9EA", "#F3A93B", "#56A8AD", "mono", "instrument", "screen", "dense", "instrument", "responsive"],
  ["public-information", "Public Information", "#FFFFFF", "#0B0C0C", "#1D70B8", "#FFDD00", "sans", "public", "flat", "dense", "task", "direct"],
  ["monochrome-engineering", "Monochrome Engineering", "#F4F4F4", "#171717", "#656565", "#D5D5D5", "mono", "mono-engineering", "technical", "dense", "index", "precise"],
  ["technical-schematic", "Technical Schematic", "#E9EEF1", "#24333D", "#327C91", "#9CAFB6", "sans", "schematic", "technical", "dense", "system-map", "precise"],
  ["neo-brutalism", "Neo Brutalism", "#FFF4DA", "#161616", "#FF90B8", "#F5D547", "display", "brutal", "hard", "compact", "direct", "snappy"],
  ["raw-web", "Raw Web", "#FFFFFF", "#000000", "#0000CC", "#C0C0C0", "serif", "document", "browser", "standard", "hypertext", "direct"],
  ["memphis", "Memphis", "#F6E5CF", "#202020", "#EF6F92", "#44B9B3", "display", "memphis", "pattern", "standard", "playful", "elastic"],
  ["y2k", "Y2K", "#DCE7F4", "#242744", "#A9A3E5", "#80D9E0", "display", "y2k", "metal", "standard", "window", "elastic"],
  ["vaporwave", "Vaporwave", "#30234E", "#F4D2EB", "#EFA5CF", "#76D4D6", "display", "perspective-grid", "neon", "standard", "depth", "cinematic"],
  ["glitch-art", "Glitch Art", "#101010", "#EEEEEE", "#00D5C7", "#F04470", "mono", "glitch", "screen", "standard", "signal", "interruptible"],
  ["op-art", "Op Art", "#F5F5F0", "#161616", "#777777", "#D5D5D0", "sans", "optical", "line", "standard", "pattern", "interruptible"],
  ["generative-geometry", "Generative Geometry", "#E9E8DF", "#272727", "#B4513E", "#597A89", "sans", "generative", "geometry", "standard", "seeded", "procedural"],
  ["pixel-art", "Pixel Art", "#172638", "#E6D7A9", "#D95F59", "#78B6A1", "mono", "pixel", "pixel", "compact", "world", "stepped"],
  ["risograph", "Risograph", "#F2E7D0", "#273F70", "#E65E79", "#E5A93E", "serif", "risograph", "halftone", "editorial", "issue", "layered"],
  ["cinematic", "Cinematic", "#111111", "#F1EEE7", "#B59A72", "#3C4146", "sans", "cinematic", "film", "airy", "chapters", "cinematic"],
  ["spatial-gallery", "Spatial Gallery", "#111927", "#DDE8F6", "#819BC6", "#39475F", "sans", "gallery", "space", "airy", "spatial", "camera"],
  ["isometric-world", "Isometric World", "#E6DDC8", "#3C5046", "#D18C59", "#8AB2AA", "sans", "isometric", "world", "standard", "spatial", "explore"],
  ["cosmic", "Cosmic", "#080E20", "#D7E4FF", "#839CFA", "#B8A1D4", "sans", "orbital", "space", "airy", "orbital", "cinematic"],
  ["liquid-organic", "Liquid Organic", "#E6E9E2", "#243B36", "#80AD9E", "#C8D7AE", "sans", "fluid", "liquid", "airy", "organic", "flowing"],
  ["architectural", "Architectural", "#EAE9E4", "#333632", "#9B927F", "#B9C6CA", "sans", "architectural", "concrete", "standard", "plan", "light"],
  ["museum-exhibition", "Museum Exhibition", "#F0EDE5", "#34312B", "#9C7655", "#D1C5B4", "serif", "exhibition", "gallery", "airy", "exhibition", "measured"],
  ["dreamscape", "Dreamscape", "#DED6E9", "#33304C", "#C28DAF", "#83A6B7", "display", "surreal", "soft", "airy", "nonlinear", "dream"],
  ["infinite-atelier", "Infinite Atelier", "#E7E3D8", "#26282C", "#A35D46", "#748C9E", "sans", "infinite", "studio", "standard", "spatial", "explore"],
  ["light-shadow", "Light & Shadow", "#1D2327", "#F1EBDD", "#C4A777", "#65727B", "serif", "light-shadow", "architectural", "airy", "camera", "light"],
  ["digital-archive", "Digital Archive", "#F0ECE3", "#34312C", "#80502E", "#D5CBB9", "mono", "archive", "paper", "dense", "archive", "measured"],
  ["cartographic", "Cartographic", "#E9E3D1", "#3A5046", "#537F9C", "#BE9B62", "serif", "cartographic", "map", "standard", "map", "explore"],
  ["knowledge-atlas", "Knowledge Atlas", "#EDF0F4", "#243044", "#5577B5", "#87AFA4", "sans", "knowledge", "technical", "standard", "network", "focus"],
  ["scientific-notebook", "Scientific Notebook", "#F6F5EE", "#30332F", "#406C79", "#B9B9A8", "serif", "notebook", "paper", "editorial", "research", "measured"],
  ["data-journalism", "Data Journalism", "#FAF8F1", "#202020", "#BC5145", "#4F86A0", "sans", "data-story", "paper", "editorial", "chapters", "evidence"],
  ["interactive-comic", "Interactive Comic", "#F3E7CF", "#202020", "#D44E41", "#467F9D", "display", "comic", "halftone", "standard", "storyboard", "cinematic"],
  ["field-notes", "Field Notes", "#EAE2CE", "#3B4535", "#947049", "#A1AC83", "serif", "field-notes", "paper", "editorial", "field-index", "measured"],
  ["midnight-research", "Midnight Research", "#10131C", "#E6EAF2", "#9DAEFF", "#242C3D", "sans", "research-dark", "screen", "standard", "research", "focus"],
  ["hypertext-library", "Hypertext Library", "#F4F1E8", "#262C35", "#3B6097", "#B9B6A8", "serif", "hypertext", "paper", "editorial", "hypertext", "measured"],
  ["temporal-atlas", "Temporal Atlas", "#E9EDF0", "#283746", "#C06C47", "#8099A8", "sans", "temporal", "technical", "standard", "timeline", "continuous"]
];

// Authentic, distinct, zero-external-network typographic families
const fontStacks = Object.freeze({
  sans: '"Inter", "Avenir Next", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei UI", system-ui, -apple-system, "Segoe UI", sans-serif',
  serif: '"Iowan Old Style", "Palatino Linotype", "Book Antiqua", Georgia, "Songti SC", "STSong", "Noto Serif SC", serif',
  mono: '"JetBrains Mono", "Cascadia Mono", ui-monospace, "SFMono-Regular", Consolas, "Liberation Mono", monospace',
  display: '"Avenir Next", "Optima", "Segoe UI", "PingFang SC", "Microsoft YaHei UI", system-ui, sans-serif',
  editorial: '"Iowan Old Style", Georgia, "Songti SC", "Noto Serif SC", "STSong", serif',
  "cjk-serif": '"Songti SC", "Noto Serif SC", "Source Han Serif SC", "STSong", Georgia, serif',
  "cjk-sans": '"PingFang SC", "Hiragino Sans GB", "Noto Sans SC", "Microsoft YaHei UI", system-ui, sans-serif'
});

const typographyProfiles = Object.freeze({
  sans: { body: fontStacks.sans, heading: fontStacks.sans, reading: fontStacks.sans, mono: fontStacks.mono, track: "-.025em" },
  serif: { body: fontStacks.serif, heading: fontStacks.serif, reading: fontStacks.serif, mono: fontStacks.mono, track: "-.02em" },
  mono: { body: fontStacks.mono, heading: fontStacks.mono, reading: fontStacks.mono, mono: fontStacks.mono, track: "-.035em" },
  display: { body: fontStacks.sans, heading: fontStacks.display, reading: fontStacks.sans, mono: fontStacks.mono, track: "-.048em" },
  editorial: { body: fontStacks.editorial, heading: fontStacks.editorial, reading: fontStacks.editorial, mono: fontStacks.mono, track: "-.022em" },
  "cjk-serif": { body: fontStacks["cjk-sans"], heading: fontStacks["cjk-serif"], reading: fontStacks["cjk-serif"], mono: fontStacks.mono, track: "-.015em" },
  "cjk-sans": { body: fontStacks["cjk-sans"], heading: fontStacks["cjk-sans"], reading: fontStacks["cjk-sans"], mono: fontStacks.mono, track: "-.02em" }
});

const layoutRows = [
  ["long-read", "Long-form reading", "flow", "reading", "single"], ["editorial-columns", "Editorial columns", "columns", "reading", "two"],
  ["newspaper", "Newspaper", "columns", "publication", "three"], ["swiss-grid", "Swiss asymmetric grid", "grid", "index", "asymmetric"],
  ["free-composition", "Free composition", "overlap", "composition", "free"], ["marginalia", "Marginal notes", "rail", "reading", "side"],
  ["full-bleed-story", "Full-bleed story", "fullbleed", "narrative", "single"], ["zine-spread", "Zine spread", "collage", "publication", "free"],
  ["book-pages", "Book pages", "pages", "publication", "two"], ["comic-panels", "Comic panels", "panels", "narrative", "grid"],
  ["scroll-chapters", "Scroll chapters", "chapters", "narrative", "single"], ["horizontal-sequence", "Horizontal sequence", "horizontal", "narrative", "sequence"],
  ["hybrid-story", "Hybrid scroll and horizontal", "hybrid", "narrative", "mixed"], ["storyboard", "Storyboard", "filmstrip", "narrative", "sequence"],
  ["continuous-scroll", "Continuous scroll", "continuous", "narrative", "single"], ["timeline", "Interactive timeline", "timeline", "index", "axis"],
  ["media-chapters", "Media chapters", "media", "narrative", "split"], ["data-story", "Data journalism", "data", "narrative", "split"],
  ["experiment", "Scientific experiment", "steps", "research", "sequence"], ["branching-story", "Branching narrative", "branches", "narrative", "network"],
  ["depth-layers", "Layered space", "layers", "space", "depth"], ["exhibition", "Exhibition hall", "exhibition", "space", "gallery"],
  ["infinite-canvas", "Infinite canvas", "canvas", "space", "free"], ["spatial-map", "Spatial map", "map", "space", "coordinates"],
  ["isometric", "Isometric world", "isometric", "space", "grid"], ["architectural-section", "Architectural section", "section", "space", "split"],
  ["assembly", "Exploded assembly", "assembly", "space", "layers"], ["knowledge-network", "Knowledge network", "network", "index", "graph"],
  ["organic-composition", "Organic composition", "organic", "composition", "free"], ["orbital", "Radial and orbital", "orbit", "space", "radial"],
  ["project-index", "Project index", "index", "index", "lines"], ["archive", "Archive", "archive", "index", "dense"],
  ["encyclopedia", "Dictionary and encyclopedia", "dictionary", "reading", "alphabetical"], ["research-desk", "Research workbench", "workbench", "research", "panels"],
  ["engineering-console", "Engineering console", "console", "tool", "dense"], ["public-entry", "Public information", "public", "tool", "task"],
  ["task-flow", "Task flow", "flow", "tool", "steps"], ["dual-screen", "Synchronized split screen", "dual", "tool", "split"],
  ["inline-expansion", "Inline expansion", "expand", "index", "list"], ["constraint-canvas", "Magnetic constrained canvas", "constraints", "space", "free"]
];

const motionRows = [
  "scroll-story,scroll,story,section states follow document progress", "chapter-timeline,scroll,story,chapters have independent start and end positions", "film-storyboard,scroll,story,continuous framing links scenes", "keyframe-track,time,timeline,interpolate declared properties", "parallel-sequence,time,timeline,run tracks together or in sequence", "progress-scrub,input,timeline,map pointer or scroll to playback time", "velocity-response,input,feedback,derive movement from measured input velocity", "reverse-playback,input,timeline,restore the prior state when direction reverses", "narrative-pause,scroll,story,hold at a meaningful chapter boundary", "media-clock,media,sync,use the media element currentTime as the clock", "reading-progress,scroll,story,derive progress from the article reading range", "process-replay,input,story,advance through recorded process states",
  "layered-parallax,scroll,space,move foreground and background at bounded ratios", "depth-focus,input,space,change focus scale and depth together", "camera-push,scroll,space,move the view toward a named object", "camera-orbit,input,space,orbit a real object within limits", "isometric-projection,state,space,project objects into an isometric scene", "node-explode,state,space,separate configured model nodes", "free-space,input,space,move through positioned content objects", "infinite-plane,input,space,pan and zoom a finite reusable object set", "semantic-zoom,input,space,change information detail with zoom level", "spatial-portal,state,space,enter a linked section through a geometric opening", "projection-switch,state,space,interpolate between flat and perspective views", "foreground-focus,input,space,move the selected object into focus",
  "glyph-reassembly,state,type,rearrange glyph positions into a target layout", "variable-font-axis,time,type,interpolate supported font variation axes", "text-on-path,state,type,place text along a declared path", "glyph-mask,state,type,use glyph outlines as a content reveal", "ink-line-fill,scroll,type,reveal lines in reading order", "headline-reflow,state,type,reflow a title at a chapter boundary", "text-wave,time,type,apply a bounded wave to text rows", "character-matrix,time,type,change character cells in a deterministic field", "stroke-order,time,type,reveal configured vector strokes in order", "type-image-blend,state,type,coordinate a text mask and an image", "scroll-type-morph,scroll,type,interpolate layout and scale from progress", "locale-reflow,state,type,reflow translated text while retaining semantic anchors",
  "shape-morph,time,form,interpolate shape geometry", "mask-expand,scroll,form,expand a bounded circle or rectangle reveal", "directional-clip,scroll,form,reveal by an authored direction", "soft-boundary,input,form,deform a boundary with damped pointer response", "ink-diffusion,time,form,spread a low-resolution seeded ink field", "particle-assemble,state,form,move particles to a target silhouette", "pixel-dissolve,time,form,replace pixels in a seeded order", "page-fold,input,form,fold a page edge or reveal the reverse", "cloth-wave,time,form,displace a low-resolution mesh", "view-light,input,form,change local highlight from view position", "seeded-noise,time,form,change deterministic noise within a bounded range", "halftone-spread,scroll,form,change dot size and density",
  "flip-layout,state,layout,capture old and new bounds and animate one inverse transform", "shared-object,state,layout,retain one identity across a layout transition", "page-continuity,navigation,layout,share named view-transition elements across documents", "inline-expand,input,layout,expand content in its document position", "accordion-space,input,layout,allocate more space to the open item", "mixed-axis-story,scroll,layout,switch selected chapters between vertical and horizontal flow", "looping-index,input,layout,recycle bounded index items at the edge", "magnetic-snap,input,layout,snap a dragged object to declared anchors", "bounded-window,input,layout,move a content window within its canvas", "relation-navigation,input,layout,follow explicit content links", "map-navigation,input,layout,select content by region and coordinate", "paired-navigation,input,layout,keep two content panes on the same active item",
  "pointer-camera,input,feedback,respond to pointer position within a bounded view", "touch-gesture,input,feedback,support swipe and pinch with keyboard alternatives", "inertial-drag,input,feedback,continue drag motion with capped friction", "damped-spring,input,feedback,settle a value using stiffness mass and damping", "magnetic-target,input,feedback,attract a nearby pointer toward a control", "focus-spotlight,input,feedback,highlight the active region while preserving contrast", "interaction-ripple,input,feedback,emit a bounded local response on activation", "pointer-trail,input,feedback,draw the actual pointer path then clear it", "audio-spectrum,media,feedback,drive shape from actual audio amplitude and bins", "live-data-map,data,feedback,map source values to documented visual ranges", "simple-collision,input,feedback,resolve a bounded pair of object collisions", "interaction-state-machine,input,feedback,validate explicit state transitions",
  "parametric-curve,time,generative,generate a curve from bounded parameters", "vector-field,time,generative,move objects along a seeded vector field", "reaction-diffusion,time,generative,generate a bounded low-resolution texture", "voronoi-regions,state,generative,build regions from seeded points", "recursive-fractal,time,generative,render recursion with a hard depth cap", "flocking,time,generative,move a bounded group by local neighbor rules", "organic-growth,time,generative,expand branches along content relationships", "contour-field,data,generative,derive contours from a scalar field", "light-cycle,time,environment,change light by configured time or chapter", "seasonal-scene,state,environment,change palette and objects by explicit season", "path-tracing-particles,time,generative,follow a real path with short trails", "seeded-composition,state,generative,compose content with reproducible constraints",
  "citation-preview,input,content,open the referenced article in place", "backlink-expansion,input,content,show actual pages that cite this content", "search-regroup,input,content,regroup indexed content from query state", "time-range-zoom,input,content,change information detail across date ranges", "chart-morph,data,content,retain datum identity between chart forms", "chapter-map-sync,scroll,content,keep a map marker aligned with reading position", "code-step-replay,input,content,highlight steps from a recorded process", "media-story-sync,media,content,sync captions frames and chapter markers to media time", "state-comparison,input,content,compare two actual content states", "language-continuity,navigation,content,retain the corresponding translated anchor", "position-restore,navigation,content,restore scroll filter and spatial position", "priority-reflow,state,content,reorder by explicit content priority and user state"
];

const recommendedLayouts = Object.freeze({
  grid: "swiss-grid", paper: "long-read", geometry: "free-composition", diagonal: "free-composition", orthogonal: "swiss-grid",
  collage: "zine-spread", type: "free-composition", zine: "zine-spread", letterpress: "newspaper", newspaper: "newspaper",
  landscape: "full-bleed-story", minimal: "long-read", "ink-landscape": "continuous-scroll", botanical: "archive", imperfect: "long-read",
  garden: "spatial-map", curvilinear: "organic-composition", radial: "orbital", scroll: "continuous-scroll", specimen: "archive",
  product: "project-index", "engineering-grid": "project-index", expressive: "free-composition", "spatial-product": "exhibition",
  terminal: "engineering-console", blueprint: "engineering-console", instrument: "research-desk", public: "public-entry",
  "mono-engineering": "project-index", schematic: "knowledge-network", brutal: "swiss-grid", document: "long-read", memphis: "free-composition",
  y2k: "dual-screen", "perspective-grid": "spatial-map", glitch: "free-composition", optical: "continuous-scroll", generative: "free-composition",
  pixel: "storyboard", risograph: "zine-spread", cinematic: "scroll-chapters", gallery: "exhibition", isometric: "isometric",
  orbital: "orbital", fluid: "organic-composition", architectural: "architectural-section", exhibition: "exhibition", surreal: "depth-layers",
  infinite: "infinite-canvas", "light-shadow": "depth-layers", archive: "archive", cartographic: "spatial-map", knowledge: "knowledge-network",
  notebook: "research-desk", "data-story": "data-story", comic: "comic-panels", "field-notes": "archive", "research-dark": "research-desk",
  hypertext: "knowledge-network", temporal: "timeline"
});

const presetMap = Object.fromEntries(designRows.map(([id, name, canvas, ink, brand, accent, type, composition, surface, density, navigation, motion]) => [id, Object.freeze({
  id, name, palette: Object.freeze({ canvas, ink, brand, accent, surface: canvas, line: accent }),
  typography: type, composition, surface, density, navigation, motion, layout: recommendedLayouts[composition] || "long-read"
})]));
const paletteMap = Object.freeze(Object.fromEntries(designRows.map(([id, name, canvas, ink, brand, accent]) => [id, Object.freeze({ id, name, canvas, ink, brand, accent, surface: canvas, line: accent })])));
const layoutMap = Object.freeze(Object.fromEntries(layoutRows.map(([id, name, form, navigation, density]) => [id, Object.freeze({ id, name, form, navigation, density })])));
const motionMap = Object.freeze(Object.fromEntries(motionRows.map((row) => {
  const [id, trigger, family, purpose] = row.split(",");
  return [id, Object.freeze({ id, trigger, family, purpose })];
})));

export const DESIGN_PRESETS = Object.freeze(presetMap);
export const DESIGN_PALETTES = paletteMap;
export const CANVAS_LAYOUTS = layoutMap;
export const MOTION_MECHANISMS = motionMap;

const compositionNames = new Set(Object.values(DESIGN_PRESETS).map((preset) => preset.composition));
const surfaceNames = new Set(Object.values(DESIGN_PRESETS).map((preset) => preset.surface));
const motionNames = new Set(Object.values(DESIGN_PRESETS).map((preset) => preset.motion));
const navigationNames = new Set([
  ...Object.values(DESIGN_PRESETS).map((preset) => preset.navigation),
  "editorial-bar", "command-strip", "editorial-masthead", "minimal-rail", "archive-ledger", "floating-island"
]);
const densityNames = new Set(Object.values(DESIGN_PRESETS).map((preset) => preset.density));
const atmosphereNames = new Set(["none", "paper-grain", "blueprint-grid", "ink-wash", "studio-light", "halftone", "scanline", "glass-aura"]);
const radiusKeywords = Object.freeze({ sharp: "0", subtle: ".28rem", soft: ".85rem", pill: "999px" });
const hex = /^#[0-9a-f]{6}$/i;
const safeCssLength = /^(?:0|\d+(?:\.\d+)?(?:px|rem|em|ch|vw|vh|%))$/;
const safeCssDuration = /^\d+(?:\.\d+)?m?s$/;
const safeCssTiming = /^(?:linear|ease|ease-in|ease-out|ease-in-out|cubic-bezier\(\s*-?\d*\.?\d+\s*,\s*-?\d*\.?\d+\s*,\s*-?\d*\.?\d+\s*,\s*-?\d*\.?\d+\s*\))$/;
const safeFontFamily = /^[A-Za-z0-9"',.\s_-]{1,220}$/;

function validSlug(value, allowed, label) {
  if (typeof value !== "string" || !allowed.has(value)) throw new Error(`Unknown Canvas ${label}: ${String(value)}`);
  return value;
}

function validateColorPatch(patch, label) {
  if (patch === undefined) return null;
  if (!patch || typeof patch !== "object" || Array.isArray(patch) || Object.entries(patch).some(([key, value]) => !["canvas", "ink", "brand", "accent", "surface", "line"].includes(key) || typeof value !== "string" || !hex.test(value))) {
    throw new Error(`Canvas ${label} must use canvas, ink, brand, accent, surface, or line with six-digit hex values.`);
  }
  return patch;
}

function resolveTypography(inputTypography, fallbackName) {
  if (inputTypography === undefined) {
    const profile = typographyProfiles[fallbackName] || typographyProfiles.sans;
    return { name: fallbackName, fonts: Object.freeze({ ...profile }) };
  }
  if (typeof inputTypography === "string") {
    if (!Object.hasOwn(typographyProfiles, inputTypography)) throw new Error(`Unknown Canvas typography: ${String(inputTypography)}`);
    return { name: inputTypography, fonts: Object.freeze({ ...typographyProfiles[inputTypography] }) };
  }
  if (inputTypography && typeof inputTypography === "object" && !Array.isArray(inputTypography)) {
    const base = typographyProfiles[inputTypography.base || fallbackName] || typographyProfiles.sans;
    const resolveFace = (value, fallback) => {
      if (value === undefined) return fallback;
      if (typeof value === "string" && Object.hasOwn(fontStacks, value)) return fontStacks[value];
      if (typeof value === "string" && safeFontFamily.test(value)) return value;
      throw new Error(`Invalid Canvas font family: ${String(value)}`);
    };
    const track = inputTypography.track !== undefined ? String(inputTypography.track) : base.track;
    if (!/^-?\d*\.?\d+em$/.test(track)) throw new Error(`Invalid Canvas heading tracking: ${track}`);
    return {
      name: inputTypography.base || fallbackName,
      fonts: Object.freeze({
        body: resolveFace(inputTypography.body, base.body),
        heading: resolveFace(inputTypography.heading, base.heading),
        reading: resolveFace(inputTypography.reading, base.reading),
        mono: resolveFace(inputTypography.mono, base.mono),
        track
      })
    };
  }
  throw new Error(`Unknown Canvas typography: ${String(inputTypography)}`);
}

export function resolveCanvasDesign(input = {}) {
  if (input == null) input = {};
  if (typeof input === "string") input = { preset: input };
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Canvas design must be a preset name or object.");
  const presetId = input.preset || "modern-product";
  const preset = DESIGN_PRESETS[validSlug(presetId, new Set(Object.keys(DESIGN_PRESETS)), "preset")];
  const paletteId = input.palette || presetId;
  const palette = DESIGN_PALETTES[validSlug(paletteId, new Set(Object.keys(DESIGN_PALETTES)), "palette")];
  const layout = input.layout ? validSlug(input.layout, new Set(Object.keys(CANVAS_LAYOUTS)), "layout") : preset.layout;
  const composition = input.composition ? validSlug(input.composition, compositionNames, "composition") : preset.composition;
  const surface = input.surface ? validSlug(input.surface, surfaceNames, "surface") : preset.surface;
  const motion = input.motion ? validSlug(input.motion, motionNames, "motion") : preset.motion;
  const navigation = input.navigation ? validSlug(input.navigation, navigationNames, "navigation") : preset.navigation;
  const density = input.density ? validSlug(input.density, densityNames, "density") : preset.density;
  const atmosphere = input.atmosphere ? validSlug(input.atmosphere, atmosphereNames, "atmosphere") : "none";
  const custom = validateColorPatch(input.colors, "design colors");
  const darkCustom = validateColorPatch(input.darkColors, "dark design colors");
  const colors = { ...palette, ...(custom || {}) };
  const { name: typography, fonts } = resolveTypography(input.typography, preset.typography);

  let radius = null;
  if (input.radius !== undefined) {
    const raw = String(input.radius).trim();
    if (Object.hasOwn(radiusKeywords, raw)) radius = radiusKeywords[raw];
    else if (safeCssLength.test(raw)) radius = raw;
    else throw new Error(`Invalid Canvas radius: ${raw}`);
  }
  const contentWidth = input.contentWidth !== undefined ? String(input.contentWidth).trim() : null;
  if (contentWidth && !safeCssLength.test(contentWidth)) throw new Error(`Invalid Canvas contentWidth: ${contentWidth}`);
  const proseWidth = input.proseWidth !== undefined ? String(input.proseWidth).trim() : null;
  if (proseWidth && !safeCssLength.test(proseWidth)) throw new Error(`Invalid Canvas proseWidth: ${proseWidth}`);
  const motionDuration = input.motionDuration !== undefined ? String(input.motionDuration).trim() : null;
  if (motionDuration && !safeCssDuration.test(motionDuration)) throw new Error(`Invalid Canvas motionDuration: ${motionDuration}`);
  const motionCurve = input.motionCurve !== undefined ? String(input.motionCurve).trim() : null;
  if (motionCurve && !safeCssTiming.test(motionCurve)) throw new Error(`Invalid Canvas motionCurve: ${motionCurve}`);

  return Object.freeze({
    preset: preset.id, presetName: preset.name, palette: palette.id, layout,
    composition, surface, motion, navigation, density, atmosphere, typography,
    ...(radius !== null ? { radius } : {}),
    ...(contentWidth ? { contentWidth } : {}),
    ...(proseWidth ? { proseWidth } : {}),
    ...(motionDuration ? { motionDuration } : {}),
    ...(motionCurve ? { motionCurve } : {}),
    colors: Object.freeze(colors),
    ...(darkCustom ? { darkColors: Object.freeze(darkCustom) } : {}),
    fonts
  });
}

function luminanceOfHex(hexColor) {
  return parseHex(hexColor).map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
}

function ensureReadableHex(color, backgrounds, minRatio = 5) {
  const bgs = (Array.isArray(backgrounds) ? backgrounds : [backgrounds]).map((b) => parseHex(b));
  const srcRgb = parseHex(color);
  const passes = (hexCandidate) => {
    const rgb = parseHex(hexCandidate);
    return bgs.every((bg) => contrastRatio(rgb, bg) >= minRatio);
  };
  if (passes(color)) return color;
  const primaryBg = bgs[0];
  const target = contrastRatio([0, 0, 0], primaryBg) >= contrastRatio([255, 255, 255], primaryBg) ? [0, 0, 0] : [255, 255, 255];
  let low = 0, high = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (low + high) / 2;
    const rounded = rgbToHex(srcRgb.map((v, c) => v + (target[c] - v) * mid));
    if (passes(rounded)) high = mid;
    else low = mid;
  }
  return rgbToHex(srcRgb.map((v, c) => v + (target[c] - v) * high));
}

function deriveDarkColors(colors, overrides = null) {
  const isAlreadyDark = luminanceOfHex(colors.canvas) < 0.14;
  if (isAlreadyDark) {
    return {
      canvas: overrides?.canvas || colors.canvas,
      surface: overrides?.surface || rgbToHex(hslToRgb((() => { const [h, s, l] = rgbToHsl(parseHex(colors.canvas)); return [h, Math.min(40, s), Math.min(20, l + 4.5)]; })())),
      ink: overrides?.ink || colors.ink,
      brand: overrides?.brand || colors.brand,
      accent: overrides?.accent || colors.accent,
      line: overrides?.line || colors.line || colors.accent
    };
  }
  const [ch, cs] = rgbToHsl(parseHex(colors.canvas));
  const [bh, bs] = rgbToHsl(parseHex(colors.brand));
  const [ah, as] = rgbToHsl(parseHex(colors.accent));
  const tintHue = cs > 6 ? ch : bh;
  const tintSat = Math.min(22, Math.max(8, cs * 0.45));
  const darkCanvas = overrides?.canvas || rgbToHex(hslToRgb([tintHue, tintSat, 8.5]));
  const darkSurface = overrides?.surface || rgbToHex(hslToRgb([tintHue, Math.min(24, tintSat + 2), 13]));
  const darkInk = overrides?.ink || rgbToHex(hslToRgb([tintHue, Math.min(18, tintSat), 92]));
  const darkBrand = overrides?.brand || rgbToHex(hslToRgb([bh, Math.min(90, Math.max(46, bs + 12)), 74]));
  const darkAccent = overrides?.accent || rgbToHex(hslToRgb([ah, Math.min(88, Math.max(40, as + 10)), 76]));
  const darkLine = overrides?.line || rgbToHex(hslToRgb([tintHue, Math.min(26, tintSat + 4), 28]));
  return { canvas: darkCanvas, surface: darkSurface, ink: darkInk, brand: darkBrand, accent: darkAccent, line: darkLine };
}

function buildColorTokens(colors) {
  const surface = colors.surface || colors.canvas;
  const surfaces = [colors.canvas, surface];
  const line = colors.line || colors.accent;
  const dark = luminanceOfHex(colors.canvas) < 0.14;
  const brand = ensureReadableHex(colors.brand, surfaces, 5);
  const accent = ensureReadableHex(colors.accent, surfaces, 5);
  const ink = ensureReadableHex(colors.ink, surfaces, 7);
  const mutedSeed = rgbToHex(parseHex(ink).map((v, i) => v * 0.72 + parseHex(colors.canvas)[i] * 0.28));
  const muted = ensureReadableHex(mutedSeed, surfaces, 5);
  const onBrand = contrastRatio([255, 255, 255], parseHex(brand)) >= 4.5 ? "#ffffff" : "#0b0e14";
  const surfaceMuted = dark
    ? `color-mix(in srgb, ${surface} 84%, ${ink})`
    : `color-mix(in srgb, ${surface} 91%, ${colors.accent})`;
  return {
    "--ep-color-canvas": colors.canvas,
    "--ep-color-surface": surface,
    "--ep-color-surface-muted": surfaceMuted,
    "--ep-color-text": ink,
    "--ep-color-muted": muted,
    "--ep-color-brand": brand,
    "--ep-color-brand-hover": accent,
    "--ep-color-on-brand": onBrand,
    "--ep-color-accent": accent,
    "--ep-color-border": `color-mix(in srgb, ${ink} ${dark ? "22%" : "17%"}, ${colors.canvas})`,
    "--ep-color-border-strong": `color-mix(in srgb, ${ink} ${dark ? "40%" : "34%"}, ${colors.canvas})`,
    "--ep-color-focus": accent,
    "--ep-design-line": line,
    "--ep-design-brand-source": colors.brand,
    "--ep-design-accent-source": colors.accent
  };
}

export function canvasDesignTokenEntries(design) {
  const colorTokens = buildColorTokens(design.colors);
  const radius = design.radius ?? (["flat", "paper", "hard", "line", "technical", "blueprint", "screen", "pixel", "ink", "rough"].includes(design.surface)
    ? "0"
    : design.surface === "glass" || design.surface === "soft" ? "1.1rem" : ".3rem");
  const motionDuration = design.motionDuration ?? (["slow", "measured", "restrained", "precise", "direct"].includes(design.motion)
    ? "480ms"
    : ["kinetic", "elastic", "flowing", "explore", "cinematic"].includes(design.motion) ? "680ms" : "260ms");
  const motionCurve = design.motionCurve ?? (["elastic", "playful", "kinetic"].includes(design.motion)
    ? "cubic-bezier(.22, 1, .36, 1)"
    : ["slow", "measured", "cinematic"].includes(design.motion) ? "cubic-bezier(.16, 1, .3, 1)" : "cubic-bezier(.2, .7, .2, 1)");
  const contentWidth = design.contentWidth ?? (design.density === "dense" ? "1440px" : design.composition === "freeform" || design.composition === "gallery" ? "1480px" : "1240px");
  const proseWidth = design.proseWidth ?? (design.density === "dense" ? "82ch" : design.density === "airy" ? "68ch" : "74ch");

  return Object.freeze({
    ...colorTokens,
    "--ep-font-body": design.fonts.body,
    "--ep-font-heading": design.fonts.heading,
    "--ep-font-reading": design.fonts.reading,
    "--ep-font-mono": design.fonts.mono || fontStacks.mono,
    "--ep-design-heading-track": design.fonts.track || (design.typography === "display" ? "-.048em" : design.typography === "mono" ? "-.035em" : "-.025em"),
    "--ep-design-content-width": contentWidth,
    "--ep-design-prose-width": proseWidth,
    "--ep-design-radius": radius,
    "--ep-design-motion": motionDuration,
    "--ep-design-ease": motionCurve
  });
}

export function canvasDesignDarkTokenEntries(design) {
  const darkPalette = deriveDarkColors(design.colors, design.darkColors || null);
  return Object.freeze(buildColorTokens(darkPalette));
}

export function canvasDesignStyle(design) {
  const light = Object.entries(canvasDesignTokenEntries(design)).map(([k, v]) => `${k}:${v}`).join(";");
  const dark = Object.entries(canvasDesignDarkTokenEntries(design)).map(([k, v]) => `${k}:${v}`).join(";");
  return [
    `:root,html[data-ep-design="${design.preset}"]{${light}}`,
    `html[data-theme-mode="dark"],html[data-theme-mode="dark"][data-ep-design="${design.preset}"]{${dark}}`,
    `@media(prefers-color-scheme:dark){:root:not([data-theme-mode="light"]),html:not([data-theme-mode="light"])[data-ep-design="${design.preset}"]{${dark}}}`
  ].join("");
}

const motionProperties = new Set(["opacity", "x", "y", "z", "rotate", "rotateX", "rotateY", "rotateZ", "scale", "scaleX", "scaleY", "blur", "clip", "fontSize", "fontWeight", "letterSpacing"]);
const motionTriggers = new Set(["scroll", "view", "media", "time", "pointer", "click", "hover"]);
const easingNames = new Set(["linear", "ease", "ease-in", "ease-out", "ease-in-out"]);

export function normalizeMotionExperience(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("An experience must be a JSON object.");
  for (const key of Object.keys(input)) if (!["trigger", "range", "duration", "loop", "media", "source", "anchor", "tracks"].includes(key)) throw new Error(`Unsupported experience property: ${key}`);
  const trigger = input.trigger || "scroll";
  if (!motionTriggers.has(trigger)) throw new Error(`Unsupported experience trigger: ${String(trigger)}`);
  const range = input.range || "section";
  if (!["section", "viewport", "document"].includes(range)) throw new Error(`Unsupported experience range: ${String(range)}`);
  if (!Array.isArray(input.tracks) || input.tracks.length < 1 || input.tracks.length > 32) throw new Error("An experience needs between 1 and 32 tracks.");
  const selectorPattern = /^(?:#[A-Za-z_][A-Za-z0-9_-]{0,63}|\.[A-Za-z_][A-Za-z0-9_-]{0,63}|[A-Za-z][A-Za-z0-9-]{0,39})(?:[ >+~.#:[\]="'()A-Za-z0-9_-]{0,120})$/;
  const tracks = input.tracks.map((track, trackIndex) => {
    if (!track || typeof track !== "object" || Array.isArray(track)) throw new Error(`Track ${trackIndex + 1} must be an object.`);
    if (typeof track.target !== "string" || track.target.length > 160 || !selectorPattern.test(track.target) || /(?:,|\*|:has\(|:not\(|:is\(|:where\()/i.test(track.target)) {
      throw new Error(`Track ${trackIndex + 1} needs a simple target selector.`);
    }
    if (!Array.isArray(track.keyframes) || track.keyframes.length < 1 || track.keyframes.length > 32) throw new Error(`Track ${trackIndex + 1} needs 1–32 keyframes.`);
    let previousAt = -1;
    const keyframes = track.keyframes.map((frame, frameIndex) => {
      if (!frame || typeof frame !== "object" || Array.isArray(frame)) throw new Error(`Track ${trackIndex + 1}, keyframe ${frameIndex + 1} must be an object.`);
      if (!Number.isFinite(frame.at) || frame.at < 0 || frame.at > 1 || frame.at <= previousAt) throw new Error(`Track ${trackIndex + 1} keyframe positions must rise from 0 to 1.`);
      previousAt = frame.at;
      const normalized = { at: frame.at };
      for (const [property, value] of Object.entries(frame)) {
        if (property === "at") continue;
        if (!motionProperties.has(property) || !Number.isFinite(value) || Math.abs(value) > 2000) throw new Error(`Unsupported or out-of-range motion value: ${property}`);
        if (property === "opacity" && (value < 0 || value > 1)) throw new Error("Experience opacity must be from 0 to 1.");
        if (property.startsWith("scale") && (value < .01 || value > 20)) throw new Error("Experience scale must be from 0.01 to 20.");
        if (property === "blur" && (value < 0 || value > 40)) throw new Error("Experience blur must be from 0 to 40 pixels.");
        if (property === "clip" && (value < 0 || value > 1)) throw new Error("Experience clip must be from 0 to 1.");
        if (property === "fontSize" && (value < 6 || value > 240)) throw new Error("Experience fontSize must be from 6 to 240 pixels.");
        if (property === "fontWeight" && (value < 100 || value > 900)) throw new Error("Experience fontWeight must be from 100 to 900.");
        if (property === "letterSpacing" && (value < -80 || value > 120)) throw new Error("Experience letterSpacing must be from -80 to 120 pixels.");
        normalized[property] = value;
      }
      if (Object.keys(normalized).length === 1) throw new Error(`Track ${trackIndex + 1}, keyframe ${frameIndex + 1} has no animated properties.`);
      return Object.freeze(normalized);
    });
    if (keyframes[0].at !== 0) throw new Error(`Track ${trackIndex + 1} must begin at at: 0.`);
    if (keyframes.at(-1).at !== 1) throw new Error(`Track ${trackIndex + 1} must end at at: 1.`);
    const easing = track.easing || "linear";
    if (!easingNames.has(easing)) throw new Error(`Unsupported experience easing: ${String(easing)}`);
    return Object.freeze({ target: track.target, easing, keyframes: Object.freeze(keyframes) });
  });
  const validSelector = (selector) => typeof selector === "string" && selector.length <= 160 && selectorPattern.test(selector) && !/(?:,|\*|:has\(|:not\(|:is\(|:where\()/i.test(selector);
  if (input.anchor !== undefined && !validSelector(input.anchor)) throw new Error("An experience anchor must be a simple target selector.");
  if (trigger === "media" && !validSelector(input.media)) throw new Error("A media-triggered experience needs a simple media selector.");
  if (["pointer", "click", "hover"].includes(trigger) && !validSelector(input.source)) throw new Error(`${trigger} experiences need a simple source selector.`);
  const duration = input.duration === undefined ? 1000 : Number(input.duration);
  if (!Number.isFinite(duration) || duration < 100 || duration > 120000) throw new Error("Experience duration must be from 100 to 120000 milliseconds.");
  return Object.freeze({ trigger, range, duration, loop: input.loop === true, ...(input.media ? { media: input.media } : {}), ...(input.source ? { source: input.source } : {}), ...(input.anchor ? { anchor: input.anchor } : {}), tracks: Object.freeze(tracks) });
}
