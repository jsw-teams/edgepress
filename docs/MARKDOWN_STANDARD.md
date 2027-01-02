# EdgePress Structured Markdown Standard (v2)

EdgePress defines a **strict three-tier structured Markdown standard** so technical documents, project showcases, interactive media, 3D scenes, and long-form essays maintain unmistakable visual and semantic hierarchy—without collapsing structure into unreadable single-line attribute strings or flattening primary and secondary information together.

---

## 1. Three-Tier Information Hierarchy

Every EdgePress document and structured block separates content into three clear layers:

1. **Tier 1 — Primary Thesis & Core Asset (`tier="lead"` / `tier="primary"`, `{% source %}`, `{% model %}`)**
   The single focal claim, primary media stream, or primary 3D/document source.
2. **Tier 2 — Structured Navigation & Interaction (`tier="secondary"`, `{% chapter %}`, `{% view %}`, `{% track %}`, `{% viewport %}`)**
   Time-indexed chapters, camera viewpoints, subtitle tracks, Blender/Three.js viewport settings, and camera framing.
3. **Tier 3 — Supporting Evidence & Editorial Notes (`tier="supporting"` / `tier="aside"`, `{% hotspot %}`, block body prose)**
   Part annotations, technical captions, command evidence, and cross-references.

```markdown
{% section tier="lead" title="Primary Architecture" eyebrow="Tier 1 · Core" %}
Primary statement with crisp typographic weight and hairline top anchor.
{% /section %}

{% section tier="supporting" title="Verification Notes" eyebrow="Tier 3 · Reference" %}
Secondary operational details and edge-case notes visually recessed below primary blocks.
{% /section %}
```

---

## 2. Structured Video & Audio Standard (`{% video %}` / `{% media %}`)

Instead of cramming JSON arrays and URLs into one self-closing line, declare the primary media source, CDN chunk manifest, subtitle tracks, and timeline chapters as explicit nested children, with editorial caption prose in the block body:

```markdown
{% video id="airflow" title="台扇装配过程" poster="/videos/airflow.webp" link="airflow-demo" step=2 %}
  {% source src="/videos/airflow.mp4" type="video/mp4" manifest="/videos/airflow.chunks.json" /%}
  {% track lang="zh-SG" label="简体中文" src="/videos/airflow.zh-sg.vtt" default=true /%}
  {% track lang="en" label="English" src="/videos/airflow.en.vtt" /%}
  {% track lang="zh-TW" label="繁體中文" src="/videos/airflow.zh-tw.vtt" /%}
  {% chapter time=0 title="整机" /%}
  {% chapter time=4 title="叶轮" /%}
  {% chapter time=8 title="俯视" /%}
  无声动画，支持 CDN 分片缓存加载、多语言 WebVTT 字幕、倍速、画中画与全屏。
{% /video %}
```

- **`{% source %}`** (Tier 1): Declares `src`, optional MIME `type`, and optional static CDN chunk `manifest` (`*.chunks.json`) for Cloudflare 128 MiB cache / 25 MiB Pages safety and Worker-free seeking.
- **`{% track %}`** (Tier 2): Declares one WebVTT track per line (`lang`, `label`, `src`, `kind`, `default`).
- **`{% chapter %}`** (Tier 2): Declares one timeline cue per line (`time` in seconds, `title`). Emitted in SSR HTML to guarantee zero layout shift (CLS = 0).
- **Body Prose** (Tier 3): Rendered as semantic `<figcaption>`.

---

## 3. Structured 3D Scene Standard — Blender & Three.js Parity (`{% object3d %}`)

```markdown
{% object3d id="fan-assembly" title="可拆解台扇" link="airflow-demo" explode=true autoRotate=true height=380 %}
  {% model src="/models/desk-fan.glb" manifest="/models/desk-fan.chunks.json" scale=100 /%}
  {% camera fov=52 distance=3.4 zoom=1.45 /%}
  {% viewport renderer="auto" shading="material" lighting="studio" gizmo=true grid=true hud=true /%}
  {% view label="整机" rx=-0.24 ry=0.45 zoom=1.45 explode=0 /%}
  {% view label="叶轮" rx=-0.12 ry=0.95 zoom=1.65 explode=0.48 /%}
  {% view label="俯视" rx=-0.88 ry=0.18 zoom=1.35 explode=0.78 /%}
  {% hotspot part="blades" label="三叶叶轮" detail="由电机轴直接驱动并可随轴向拆解展开" /%}
  {% hotspot part="grille" label="前后防护网罩" detail="拆解视图下沿出风方向分离" /%}
  支持 Blender 导出 glTF 2.0/GLB、轴向指南针、着色模式切换与可选 Three.js 渲染后端。
{% /object3d %}
```

- **`{% model %}`** (Tier 1): Primary `.glb`/`.obj` model or procedural `shape`, optional CDN chunk `manifest`, `scale`, and default animation `clip`.
- **`{% camera %}`** (Tier 2): Initial perspective framing (`fov`, `distance`, `zoom`).
- **`{% viewport %}`** (Tier 2): Blender/Three.js inspection surface (`renderer`: `auto | webgl2 | three | canvas | layers`, `shading`: `material | solid | wireframe | normals | xray`, `lighting`, `gizmo`, `grid`, `hud`).
- **`{% view %}`** (Tier 2): Named camera/explode keyframes synced automatically with video chapters when sharing `link="..."`.
- **`{% hotspot %}`** (Tier 3): Part-bound or 3D-coordinate inspection callouts.

---

## 4. Structured Document Viewer Standard (`{% docviewer %}`)

```markdown
{% docviewer id="architecture-spec" title="EdgePress 静态分片规范" height=560 %}
  {% source src="/docs/edgepress-cdn-chunking.md" manifest="/docs/edgepress-cdn-chunking.chunks.json" format="md" /%}
  {% chapter page=1 title="Cloudflare 128 MiB 缓存上限与分片设计" /%}
  {% chapter page=2 title="零 Worker 计费静态部署清单" /%}
  按需拉取不可变分片并缓存于边缘节点，无需动态 Worker。
{% /docviewer %}
```

---

## 5. CDN Chunking CLI (`edgepress chunk`)

Cloudflare CDN caps cacheable single objects at **128 MiB** (and Cloudflare Pages caps single static files at **25 MiB**). Use the built-in CLI to split large videos, audio tracks, PDFs, or `.glb` models into immutable `<= 4 MiB` static chunks with a compact JSON manifest:

```bash
# Split media, PDF, or GLB into 4 MiB immutable CDN chunks
npx edgepress chunk static/videos/demo.mp4 --chunk-mb 4 --url-prefix /videos/demo-chunks

# Split a large plain-text or Markdown document into on-demand page chunks
npx edgepress chunk static/docs/manual.md --strategy pages --lines-per-page 120 --url-prefix /docs/manual-pages
```

Serve chunk directories with immutable static headers (`Cache-Control: public, max-age=31536000, immutable`) and **zero dynamic Worker `fetch()` routes**.

---

## 6. Backward Compatibility

All legacy self-closing tags (`{% video src="..." /%}`, `{% object3d src="..." /%}`, `{% docviewer src="..." /%}`) remain 100% supported and compile to the exact same accessible HTML markup.
