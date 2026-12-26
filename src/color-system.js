/**
 * EdgePress Accessible Color System
 * Derives complete light & dark WCAG AA/AAA compliant theme tokens from a single primary seed color.
 */

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export function parseHex(hex) {
  const clean = String(hex || "").trim().replace(/^#/, "");
  if (/^[\da-f]{3}$/i.test(clean)) {
    return [0, 1, 2].map((i) => parseInt(clean[i] + clean[i], 16));
  }
  if (/^[\da-f]{6}$/i.test(clean)) {
    return [0, 2, 4].map((i) => parseInt(clean.slice(i, i + 2), 16));
  }
  return [56, 61, 165]; // fallback #383da5
}

export function rgbToHex([r, g, b], alpha = null) {
  const toHex = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, "0");
  const base = `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  if (alpha == null) return base;
  return `${base}${toHex(clamp(alpha, 0, 1) * 255)}`;
}

export function rgbToHsl([r, g, b]) {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
  }
  return [h, s * 100, l * 100];
}

export function hslToRgb([h, s, l]) {
  const hn = (((h % 360) + 360) % 360) / 360;
  const sn = clamp(s, 0, 100) / 100;
  const ln = clamp(l, 0, 100) / 100;
  if (sn === 0) {
    const v = ln * 255;
    return [v, v, v];
  }
  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  const hue2rgb = (t) => {
    let x = t;
    if (x < 0) x += 1;
    if (x > 1) x -= 1;
    if (x < 1 / 6) return p + (q - p) * 6 * x;
    if (x < 1 / 2) return q;
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
    return p;
  };
  return [hue2rgb(hn + 1 / 3) * 255, hue2rgb(hn) * 255, hue2rgb(hn - 1 / 3) * 255];
}

function relativeLuminance([r, g, b]) {
  const chan = [r, g, b].map((c) => {
    const n = c / 255;
    return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * chan[0] + 0.7152 * chan[1] + 0.0722 * chan[2];
}

export function contrastRatio(rgbA, rgbB) {
  const la = relativeLuminance(rgbA);
  const lb = relativeLuminance(rgbB);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/**
 * Adjusts lightness via binary search until color achieves >= minRatio against ALL background RGBs.
 */
function ensureContrast(h, s, initialL, backgrounds, minRatio, direction = "darker") {
  let rgb = hslToRgb([h, s, initialL]);
  const passes = (candidate) => backgrounds.every((bg) => contrastRatio(candidate, bg) >= minRatio);
  if (passes(rgb)) return rgb;

  let low = direction === "darker" ? 2 : initialL;
  let high = direction === "darker" ? initialL : 98;
  let best = hslToRgb([h, s, direction === "darker" ? 4 : 96]);

  for (let i = 0; i < 18; i++) {
    const mid = (low + high) / 2;
    const cand = hslToRgb([h, s, mid]);
    if (passes(cand)) {
      best = cand;
      if (direction === "darker") low = mid;
      else high = mid;
    } else {
      if (direction === "darker") high = mid;
      else low = mid;
    }
  }
  return best;
}

const HARMONY_SHIFTS = {
  analogous: 30,
  complementary: 180,
  triadic: 120,
  "split-complementary": 150,
  monochrome: 0
};

export function deriveAccessibleThemeTokens(palette = {}) {
  const seed = typeof palette === "string" ? palette : (palette.seed || palette.primary || "#383da5");
  const harmony = HARMONY_SHIFTS[palette.harmony] !== undefined ? palette.harmony : "analogous";
  const accentHueShift = HARMONY_SHIFTS[harmony];

  const [h, rawS] = rgbToHsl(parseHex(seed));
  const s = clamp(rawS, 28, 78);
  const accentH = (h + accentHueShift) % 360;
  const neutralS = clamp(s * 0.24, 8, 22);

  // --- Light surfaces ---
  const lightCanvas = hslToRgb([h, neutralS + 6, 97]);
  const lightSurface = [255, 255, 255];
  const lightSurfaceMuted = hslToRgb([h, neutralS + 10, 93.5]);
  const lightSurfaces = [lightCanvas, lightSurface];

  const lightBrand = ensureContrast(h, clamp(s, 42, 72), 42, lightSurfaces, 5.4, "darker");
  const [, lightBrandS, lightBrandL] = rgbToHsl(lightBrand);
  const lightBrandHover = ensureContrast(h, clamp(lightBrandS + 4, 42, 78), Math.max(12, lightBrandL - 9), lightSurfaces, 6.2, "darker");
  const lightAccent = ensureContrast(accentH, clamp(s * 0.85, 36, 68), 40, lightSurfaces, 5.4, "darker");
  const lightText = ensureContrast(h, neutralS + 6, 15, lightSurfaces, 12.5, "darker");
  const lightMuted = ensureContrast(h, neutralS + 2, 36, lightSurfaces, 5.5, "darker");
  const lightFocus = ensureContrast(h, clamp(s + 8, 48, 80), 46, lightSurfaces, 4.5, "darker");
  const lightBorder = hslToRgb([h, neutralS + 6, 85]);
  const lightBorderStrong = hslToRgb([h, neutralS + 4, 54]);
  const lightOnBrand = contrastRatio([255, 255, 255], lightBrand) >= 4.5 && contrastRatio([255, 255, 255], lightBrandHover) >= 4.5
    ? [255, 255, 255]
    : [15, 18, 34];

  // --- Dark surfaces ---
  const darkCanvas = hslToRgb([h, clamp(neutralS + 10, 18, 32), 10.5]);
  const darkSurface = hslToRgb([h, clamp(neutralS + 10, 18, 30), 15.5]);
  const darkSurfaceMuted = hslToRgb([h, clamp(neutralS + 8, 16, 28), 21.5]);
  const darkSurfaces = [darkCanvas, darkSurface];

  const darkBrand = ensureContrast(h, clamp(s + 14, 58, 92), 80, darkSurfaces, 5.8, "lighter");
  const [, darkBrandS, darkBrandL] = rgbToHsl(darkBrand);
  const darkBrandHover = ensureContrast(h, clamp(darkBrandS, 58, 94), Math.min(94, darkBrandL + 9), darkSurfaces, 7.2, "lighter");
  const darkAccent = ensureContrast(accentH, clamp(s + 12, 54, 90), 82, darkSurfaces, 5.8, "lighter");
  const darkText = ensureContrast(h, neutralS + 12, 95, darkSurfaces, 12.5, "lighter");
  const darkMuted = ensureContrast(h, neutralS + 12, 79, darkSurfaces, 5.8, "lighter");
  const darkFocus = ensureContrast(h, clamp(s + 16, 60, 94), 84, darkSurfaces, 5.2, "lighter");
  const darkBorder = hslToRgb([h, clamp(neutralS + 6, 14, 26), 31]);
  const darkBorderStrong = hslToRgb([h, clamp(neutralS + 6, 14, 28), 53]);
  const darkOnBrand = ensureContrast(h, clamp(s * 0.5, 18, 38), 13, [darkBrand, darkBrandHover], 5.2, "darker");

  const tokens = {
    "--ep-color-brand": rgbToHex(lightBrand),
    "--ep-color-brand-hover": rgbToHex(lightBrandHover),
    "--ep-color-accent": rgbToHex(lightAccent),
    "--ep-color-on-brand": rgbToHex(lightOnBrand),
    "--ep-color-canvas": rgbToHex(lightCanvas),
    "--ep-color-surface": rgbToHex(lightSurface),
    "--ep-color-surface-muted": rgbToHex(lightSurfaceMuted),
    "--ep-color-text": rgbToHex(lightText),
    "--ep-color-muted": rgbToHex(lightMuted),
    "--ep-color-focus": rgbToHex(lightFocus),
    "--ep-color-border": rgbToHex(lightBorder),
    "--ep-color-border-strong": rgbToHex(lightBorderStrong),
    "--ep-color-code-surface": "#0d1117",
    "--ep-color-code-header": "#161b22",
    "--ep-color-code-border": "#30363d",
    "--ep-color-code-text": "#e6edf3",
    "--ep-color-code-muted": "#8b949e",
    "--ep-content-width": "1200px",
    "--ep-prose-width": "70ch",
    "--ep-gutter": "clamp(1rem, 4vw, 3rem)",
    "--ep-3d-glare-opacity": "0.2",
    "--ep-3d-rim-color": rgbToHex([255, 255, 255], 0.76),
    "--ep-3d-ambient-glow": rgbToHex(lightBrand, 0.16),
    "--ep-3d-shadow-depth": `0 26px 60px -16px ${rgbToHex(lightText, 0.22)}`,
    "--ep-player-panel-bg": rgbToHex(lightSurface),
    "--ep-player-panel-text": rgbToHex(lightText),
    "--ep-player-panel-muted": rgbToHex(lightMuted),
    "--ep-player-panel-border": rgbToHex(lightBorder),
    "--ep-player-panel-accent": rgbToHex(lightBrand),
    "--ep-player-panel-accent-text": rgbToHex(lightOnBrand),
    "--ep-player-panel-soft": rgbToHex(lightSurfaceMuted),
    "--ep-player-panel-width": "29rem",
    "--ep-player-panel-radius": "1.1rem",
    "--ep-player-panel-shadow": `0 22px 64px ${rgbToHex(lightText, 0.23)}`,
    "--ep-player-artwork-start": rgbToHex(lightBrand),
    "--ep-player-artwork-end": rgbToHex(lightAccent),
    "--ep-player-artwork-line": "#ffffffb8",
    "--ep-player-artwork-core": "#ffffff35"
  };

  const darkTokens = {
    "--ep-color-brand": rgbToHex(darkBrand),
    "--ep-color-brand-hover": rgbToHex(darkBrandHover),
    "--ep-color-accent": rgbToHex(darkAccent),
    "--ep-color-on-brand": rgbToHex(darkOnBrand),
    "--ep-color-canvas": rgbToHex(darkCanvas),
    "--ep-color-surface": rgbToHex(darkSurface),
    "--ep-color-surface-muted": rgbToHex(darkSurfaceMuted),
    "--ep-color-text": rgbToHex(darkText),
    "--ep-color-muted": rgbToHex(darkMuted),
    "--ep-color-focus": rgbToHex(darkFocus),
    "--ep-color-border": rgbToHex(darkBorder),
    "--ep-color-border-strong": rgbToHex(darkBorderStrong),
    "--ep-3d-glare-opacity": "0.26",
    "--ep-3d-rim-color": rgbToHex(darkBrand, 0.34),
    "--ep-3d-ambient-glow": rgbToHex(darkBrand, 0.24),
    "--ep-3d-shadow-depth": "0 30px 68px -16px #00000094",
    "--ep-player-panel-bg": rgbToHex(darkSurface),
    "--ep-player-panel-text": rgbToHex(darkText),
    "--ep-player-panel-muted": rgbToHex(darkMuted),
    "--ep-player-panel-border": rgbToHex(darkBorder),
    "--ep-player-panel-accent": rgbToHex(darkBrand),
    "--ep-player-panel-accent-text": rgbToHex(darkOnBrand),
    "--ep-player-panel-soft": rgbToHex(darkSurfaceMuted),
    "--ep-player-panel-shadow": "0 22px 64px #0000007a",
    "--ep-player-artwork-start": rgbToHex(lightBrand),
    "--ep-player-artwork-end": rgbToHex(hslToRgb([accentH, 35, 28])),
    "--ep-player-artwork-line": "#f1f2ffad",
    "--ep-player-artwork-core": "#f1f2ff30"
  };

  return { tokens, darkTokens, meta: { seed, harmony } };
}
