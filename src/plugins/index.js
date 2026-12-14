import { createConsentPlugin } from "./consent/plugin.js";
import { createDataSaverPlugin } from "./data-saver/plugin.js";
import { createRssPlugin } from "./rss/plugin.js";
import { createRobotsPlugin } from "./robots/plugin.js";
import { createSearchPlugin } from "./search/plugin.js";
import { createSitemapPlugin } from "./sitemap/plugin.js";
import { createTocPlugin } from "./toc/plugin.js";

export function createBuiltInPlugins(config = {}) {
  return Object.fromEntries([
    createSearchPlugin(config),
    createConsentPlugin(config),
    createRssPlugin(config),
    createRobotsPlugin(config),
    createSitemapPlugin(config),
    createTocPlugin(config),
    createDataSaverPlugin(config)
  ].map((plugin) => [plugin.name, plugin]));
}
