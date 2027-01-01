const SAFE_AGENT = /^[A-Za-z0-9_*.-]{1,128}$/;

function normalizePaths(value, field, fallback = []) {
  if (value === undefined) return fallback;
  const values = Array.isArray(value) ? value : [value];
  if (!values.length) return [];
  return values.map((entry) => {
    if (typeof entry !== "string") throw new Error(`robots.${field} entries must be strings`);
    const path = entry.trim();
    if (!path || !path.startsWith("/") || /[\u0000-\u0020#]/.test(path)) {
      throw new Error(`robots.${field} entries must be absolute URL paths without whitespace or comments`);
    }
    return path;
  });
}

export function createRobotsComponent(config = {}) {
  const source = config.components?.robots ?? {};
  const userAgent = String(source.userAgent || "*").trim();
  if (!SAFE_AGENT.test(userAgent)) throw new Error("components.robots.userAgent contains invalid characters");
  const allow = normalizePaths(source.allow, "allow", ["/"]);
  const disallow = normalizePaths(source.disallow, "disallow", []);

  return {
    name: "robots",
    enabled: source !== false && source.enabled !== false,
    render(siteBaseUrl, sitemapEnabled) {
      const lines = [`User-agent: ${userAgent}`, ...allow.map((path) => `Allow: ${path}`), ...disallow.map((path) => `Disallow: ${path}`)];
      if (sitemapEnabled && siteBaseUrl) lines.push(`Sitemap: ${siteBaseUrl}/sitemap.xml`);
      return `${lines.join("\n")}\n`;
    }
  };
}
