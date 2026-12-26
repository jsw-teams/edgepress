export function createRssComponent(config = {}) {
  const source = config.components?.rss || {};
  return { name: "rss", enabled: source.enabled !== false, showLink: source.showLink === true };
}
