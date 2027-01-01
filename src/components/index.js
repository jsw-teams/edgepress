import { createAccessibilityComponent } from "./accessibility/component.js";
import { createCodeComponent } from "./code/component.js";
import { createConsentComponent } from "./consent/component.js";
import { createDataSaverComponent } from "./data-saver/component.js";
import { createDocViewerComponent } from "./doc-viewer/component.js";
import { createExternalLinksComponent } from "./external-links/component.js";
import { createImageViewerComponent } from "./image-viewer/component.js";
import { createLanguageSelectorComponent } from "./language-selector/component.js";
import { createMediaComponent } from "./media/component.js";
import { createMusicComponent } from "./music/component.js";
import { createPostNavigationComponent } from "./post-navigation/component.js";
import { createRssComponent } from "./rss/component.js";
import { createRobotsComponent } from "./robots/component.js";
import { createSearchComponent } from "./search/component.js";
import { createSitemapComponent } from "./sitemap/component.js";
import { createSpatialComponent } from "./spatial/component.js";
import { createSponsorComponent } from "./sponsor/component.js";
import { createTocComponent } from "./toc/component.js";

export function createBuiltInComponents(config = {}) {
  return Object.fromEntries([
    createMusicComponent(config),
    createMediaComponent(config),
    createDocViewerComponent(config),
    createImageViewerComponent(config),
    createSearchComponent(config),
    createSitemapComponent(config),
    createRobotsComponent(config),
    createConsentComponent(config),
    createTocComponent(config),
    createSponsorComponent(config),
    createAccessibilityComponent(config),
    createCodeComponent(config),
    createLanguageSelectorComponent(config),
    createPostNavigationComponent(config),
    createExternalLinksComponent(config),
    createRssComponent(config),
    createSpatialComponent(config),
    createDataSaverComponent(config)
  ].map((component) => [component.name, component]));
}
