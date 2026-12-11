export function createSitemapPlugin(config = {}) {
  const source = config.plugins?.sitemap || {};
  return { name: "sitemap", enabled: source.enabled !== false, showLink: source.showLink !== false };
}
