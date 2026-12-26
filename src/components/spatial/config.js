/**
 * Open, composable spatial 3D defaults for EdgePress.
 * No closed presets: themes and sites configure physical parameters directly
 * and extend geometries, materials, lights, and behaviors via `window.EdgePress3D`.
 */

export const DEFAULT_SPATIAL_CONFIG = {
  perspective: 1200,
  tiltMax: 10,
  depthScale: 1,
  ambient: true,
  nav3d: true,
  footer3d: true,
  scroll3d: true,
  glare: true,
  motionEase: "cubic-bezier(0.22, 1, 0.36, 1)",
  motionDuration: "520ms",
  particleCount: 32,
  gridOpacity: 0.14
};

function clampNum(value, min, max, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

export function resolveSpatialConfig(themeSpatial = {}, siteSpatial = {}) {
  const merged = {
    ...DEFAULT_SPATIAL_CONFIG,
    ...(themeSpatial && typeof themeSpatial === "object" ? themeSpatial : {}),
    ...(siteSpatial && typeof siteSpatial === "object" ? siteSpatial : {})
  };
  return {
    perspective: clampNum(merged.perspective, 600, 2600, DEFAULT_SPATIAL_CONFIG.perspective),
    tiltMax: clampNum(merged.tiltMax, 0, 28, DEFAULT_SPATIAL_CONFIG.tiltMax),
    depthScale: clampNum(merged.depthScale, 0, 2.5, DEFAULT_SPATIAL_CONFIG.depthScale),
    ambient: merged.ambient !== false,
    nav3d: merged.nav3d !== false,
    footer3d: merged.footer3d !== false,
    scroll3d: merged.scroll3d !== false,
    glare: merged.glare !== false,
    motionEase: typeof merged.motionEase === "string" && merged.motionEase.trim() ? merged.motionEase.trim() : DEFAULT_SPATIAL_CONFIG.motionEase,
    motionDuration: typeof merged.motionDuration === "string" && merged.motionDuration.trim() ? merged.motionDuration.trim() : DEFAULT_SPATIAL_CONFIG.motionDuration,
    particleCount: clampNum(merged.particleCount, 0, 80, DEFAULT_SPATIAL_CONFIG.particleCount),
    gridOpacity: clampNum(merged.gridOpacity, 0, 0.5, DEFAULT_SPATIAL_CONFIG.gridOpacity)
  };
}
