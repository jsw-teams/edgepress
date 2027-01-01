function extractHost(input) {
  if (!input || typeof input !== "string") return "";
  try {
    return new URL(input).hostname.toLowerCase().replace(/\.$/, "");
  } catch {
    return "";
  }
}

function normalizeDomain(value) {
  const raw = String(value || "").trim().toLowerCase().replace(/\.$/, "");
  if (!raw) return "";
  const cleaned = raw.startsWith("*.") ? raw : raw.startsWith(".") ? "*" + raw : raw;
  const host = cleaned.startsWith("*.") ? cleaned.slice(2) : cleaned;
  if (!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(host)) {
    throw new Error(`Invalid externalLinks.trustedDomains entry "${value}"`);
  }
  return cleaned;
}

export function createExternalLinksComponent(config = {}) {
  const source = config.components?.externalLinks ?? config.externalLinks ?? null;
  const settings = source && typeof source === "object" && !Array.isArray(source) ? source : {};
  const enabled = source === true || settings.enabled === true;

  if (settings.trustedDomains !== undefined && !Array.isArray(settings.trustedDomains)) {
    throw new Error("components.externalLinks.trustedDomains must be an array");
  }
  if (settings.trustedOrigins !== undefined && !Array.isArray(settings.trustedOrigins)) {
    throw new Error("components.externalLinks.trustedOrigins must be an array");
  }
  if (settings.newTab !== undefined && typeof settings.newTab !== "boolean") {
    throw new Error("components.externalLinks.newTab must be boolean");
  }

  const trustedDomains = (settings.trustedDomains || []).map(normalizeDomain).filter(Boolean);
  const trustedOrigins = (settings.trustedOrigins || []).map((origin) => {
    try {
      return new URL(String(origin)).origin;
    } catch {
      throw new Error(`Invalid externalLinks.trustedOrigins entry "${origin}"`);
    }
  });

  // Always auto-trust the configured site host and its apex/www sibling so the site itself is never treated as external.
  const siteHosts = new Set();
  const primaryHost = extractHost(config.site?.url);
  if (primaryHost) {
    siteHosts.add(primaryHost);
    if (primaryHost.startsWith("www.")) siteHosts.add(primaryHost.slice(4));
    else if (primaryHost.split(".").length === 2) siteHosts.add("www." + primaryHost);
  }

  return {
    name: "externalLinks",
    enabled,
    trustedDomains,
    trustedOrigins,
    siteHosts: [...siteHosts],
    newTab: settings.newTab !== false,
    runtimeScript: new URL("./manager.js", import.meta.url),
    runtimeStylesheet: new URL("./manager.css", import.meta.url),
    resolveOptions() {
      if (!enabled) return null;
      return {
        enabled: true,
        siteHosts: [...siteHosts],
        trustedDomains,
        trustedOrigins,
        newTab: settings.newTab !== false
      };
    }
  };
}
