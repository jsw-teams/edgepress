export function createSitemapComponent(config = {}) {
  const source = config.components?.sitemap ?? {};
  return { name: "sitemap", enabled: source !== false && source.enabled !== false, showLink: source.showLink === true };
}
