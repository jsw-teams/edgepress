export function createSitemapComponent(config = {}) {
  const source = config.components?.sitemap || {};
  return { name: "sitemap", enabled: source.enabled !== false, showLink: source.showLink === true };
}
