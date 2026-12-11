export function createRssPlugin(config = {}) {
  const source = config.plugins?.rss || {};
  return { name: "rss", enabled: source.enabled !== false, showLink: source.showLink !== false };
}
