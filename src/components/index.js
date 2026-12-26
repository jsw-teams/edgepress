import { createConsentComponent } from "./consent/component.js";
import { createDataSaverComponent } from "./data-saver/component.js";
import { createRssComponent } from "./rss/component.js";
import { createRobotsComponent } from "./robots/component.js";
import { createSearchComponent } from "./search/component.js";
import { createSitemapComponent } from "./sitemap/component.js";
import { createSpatialComponent } from "./spatial/component.js";
import { createTocComponent } from "./toc/component.js";

export function createBuiltInComponents(config = {}) {
  return Object.fromEntries([
    createSearchComponent(config),
    createConsentComponent(config),
    createRssComponent(config),
    createRobotsComponent(config),
    createSitemapComponent(config),
    createSpatialComponent(config),
    createTocComponent(config),
    createDataSaverComponent(config)
  ].map((component) => [component.name, component]));
}
