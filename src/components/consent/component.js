import { createHash } from "node:crypto";
import { assertSafeUrl } from "../../html.js";
import { consentMessages, componentMessages, localeFamily } from "../i18n.js";

const OPTIONAL_CATEGORIES = new Set(["preferences", "analytics", "targetedAds", "saleShare"]);
const SERVICE_ID = /^[a-zA-Z0-9_-]{1,64}$/;

function localized(value, language, fallbackLanguage) {
  if (typeof value === "string") return value.trim();
  if (!value || typeof value !== "object" || Array.isArray(value)) return "";
  const candidates = [
    value[language], value[localeFamily(language)], value.default,
    value[fallbackLanguage], value[localeFamily(fallbackLanguage)]
  ];
  return String(candidates.find((candidate) => typeof candidate === "string" && candidate.trim()) || "").trim();
}

function categoryFor(value, id) {
  const category = String(value || "");
  if (category === "marketing") return "targetedAds";
  if (category === "essential" || OPTIONAL_CATEGORIES.has(category)) return category;
  throw new Error(`Consent entry "${id}" needs a valid category`);
}

function requiredText(value, field, id, language) {
  if (!localized(value, language, language)) throw new Error(`Consent entry "${id}" needs ${field} in the site language (${language})`);
}

function normalizeService(value, index, language) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`Consent service ${index + 1} must be an object`);
  const id = String(value.id || "");
  if (!SERVICE_ID.test(id) || id === "edgepress-consent-storage") throw new Error(`Consent service ${index + 1} needs a unique id`);
  const category = categoryFor(value.category, id);
  if (category === "essential") throw new Error(`Consent service "${id}" cannot load as an always-on service`);
  let url;
  try { url = new URL(String(value.src || "")); } catch { throw new Error(`Consent service "${id}" needs an HTTPS script URL`); }
  if (url.protocol !== "https:" || url.username || url.password) throw new Error(`Consent service "${id}" needs an HTTPS script URL`);
  requiredText(value.title, "a title", id, language);
  requiredText(value.provider, "a provider", id, language);
  requiredText(value.purpose || value.description, "a purpose", id, language);
  return { ...value, id, category, src: url.href, purpose: value.purpose || value.description };
}

function normalizeDisclosure(value, index, language) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`Consent disclosure ${index + 1} must be an object`);
  const id = String(value.id || "");
  if (!SERVICE_ID.test(id)) throw new Error(`Consent disclosure ${index + 1} needs a valid id`);
  const category = categoryFor(value.category, id);
  if (category === "essential") {
    return { ...value, id, category, title: value.title || id, provider: value.provider || "", purpose: value.purpose || "" };
  }
  requiredText(value.title, "a title", id, language);
  requiredText(value.provider, "a provider", id, language);
  requiredText(value.purpose, "a purpose", id, language);
  return { ...value, id, category };
}

// Preserve the declared mechanism, but translate standard browser terms before rendering.
const STORAGE_METHODS = new Map(Object.entries({
  localstorage: "browser",
  "local storage": "browser",
  "browser storage": "browser",
  indexeddb: "browser",
  "indexed db": "browser",
  sessionstorage: "session",
  "session storage": "session",
  cookie: "cookie",
  cookies: "cookie",
  "http cookie": "cookie",
  "http cookies": "cookie",
  "first-party cookie": "firstCookie",
  "first-party cookies": "firstCookie",
  "third-party cookie": "partnerCookie",
  "third-party cookies": "partnerCookie",
  memory: "memory",
  "in-memory": "memory",
  server: "server",
  "server-side": "server",
  none: "none"
}));

function describeStorage(value, messages) {
  const parts = value.split(/\s*[,;/+、，；|]\s*/u);
  const descriptions = parts.map((part) => {
    const named = /^([^（(]+?)\s*([（(].*[）)])?$/u.exec(part.trim());
    const alias = named && STORAGE_METHODS.get(named[1].replaceAll("_", " ").trim().toLowerCase());
    const description = alias && messages.storageMethods[alias];
    return description && named[2] ? description + " " + named[2] : description;
  });
  if (descriptions.length && descriptions.every(Boolean)) return [...new Set(descriptions)].join(" ");
  // Respect site-authored descriptions, while still expanding standalone known terms
  // in mixed disclosures. Do not guess a method for unrecognised values.
  if (descriptions.some(Boolean)) return parts.map((part, i) => descriptions[i] || part.trim()).filter(Boolean).join(" ");
  return value;
}

function localizeEntry(entry, language, fallbackLanguage, messages) {
  return {
    ...entry,
    title: localized(entry.title, language, fallbackLanguage),
    provider: localized(entry.provider, language, fallbackLanguage),
    purpose: localized(entry.purpose, language, fallbackLanguage),
    ...(entry.storage ? { storage: describeStorage(localized(entry.storage, language, fallbackLanguage), messages) } : {})
  };
}

export function createConsentComponent(config = {}) {
  const source = config.components?.consent ?? null;
  const settings = source && typeof source === "object" ? source : {};
  const fallbackLanguage = String(config.site?.language || config.i18n?.defaultLanguage || "en");
  const version = Number.isSafeInteger(Number(settings.version)) && Number(settings.version) > 0 ? Number(settings.version) : 1;
  const expiryDays = Number.isFinite(Number(settings.expiryDays)) ? Math.max(1, Math.min(730, Number(settings.expiryDays))) : 180;
  const siteId = String(config.site?.url || config.site?.title || "site");
  const requested = source === true || source?.enabled === true;
  for (const key of ["services", "disclosures"]) {
    if (settings[key] !== undefined && !Array.isArray(settings[key])) throw new Error("consent." + key + " must be an array");
  }
  for (const key of ["showBanner", "requiredSettings", "rememberAppearance"]) {
    if (settings[key] !== undefined && typeof settings[key] !== "boolean") throw new Error("consent." + key + " must be boolean");
  }
  if (settings.placement !== undefined && settings.placement !== "overlay") throw new Error("Consent uses an independent overlay. Remove the inline placement.");
  if (settings.policyUrl !== undefined) {
    const links = typeof settings.policyUrl === "string" ? [settings.policyUrl] : Object.values(settings.policyUrl || {});
    if (!links.length) throw new Error("Consent policyUrl needs a link");
    for (const link of links) {
      if (typeof link !== "string" || !/^(?:\/(?!\/)|https:\/\/)/.test(link) || /[\s\\]/.test(link)) throw new Error("Invalid consent policyUrl");
      assertSafeUrl("a", "href", link);
    }
  }
  const services = requested ? (Array.isArray(settings.services) ? settings.services : []).map((item, index) => normalizeService(item, index, fallbackLanguage)) : [];
  const disclosures = requested ? (Array.isArray(settings.disclosures) ? settings.disclosures : []).map((item, index) => normalizeDisclosure(item, index, fallbackLanguage)) : [];
  for (const list of [services, disclosures]) {
    const unique = new Set();
    for (const item of list) {
      if (unique.has(item.id)) throw new Error("Duplicate consent id " + item.id);
      unique.add(item.id);
    }
  }
  for (const service of services) {
    const item = disclosures.find(entry => entry.id === service.id);
    if (item && item.category !== service.category) throw new Error("Inconsistent consent category for " + service.id);
  }
  const rememberAppearance = requested && settings.rememberAppearance === true;
  if (rememberAppearance && disclosures.some(item => item.id === "canvas-appearance")) throw new Error("Reserved consent id canvas-appearance");
  if (rememberAppearance && services.some(item => item.id === "canvas-appearance")) throw new Error("Reserved consent id canvas-appearance");
  if (rememberAppearance) disclosures.push({
    id: "canvas-appearance", category: "preferences", provider: siteId, storage: "localStorage",
    title: { default: "Theme and text size", "zh-CN": "外观与字号", "zh-TW": "外觀與字級", ja: "テーマと文字サイズ" },
    purpose: { default: "Restore your theme and text size on your next visit.", "zh-CN": "下次访问时恢复你选择的外观和字号。", "zh-TW": "下次造訪時還原選擇的外觀與字級。", ja: "次回の訪問時にテーマと文字サイズを復元します。" }
  });
  const requiredSettings = requested && settings.requiredSettings === true;
  const purpose = { default: "This browser remembers your language and appearance settings.", "zh-CN": "此浏览器会记住你选择的语言和页面外观。", "zh-TW": "此瀏覽器會記住你選擇的語言和頁面外觀。" };
  if (requiredSettings && !disclosures.some(item => item.id === "site-settings")) disclosures.push({
    id: "site-settings", category: "essential", provider: siteId, storage: "localStorage",
    title: { default: "Site settings", "zh-CN": "网站设置", "zh-TW": "網站設定" }, purpose
  });
  const prompt = settings.prompt ?? "visit";
  if (!["visit", "appearance"].includes(prompt)) throw new Error("consent.prompt must be visit or appearance");
  if (prompt === "appearance" && (!rememberAppearance || services.length ||
      disclosures.some(item => item.category !== "essential" && item.id !== "canvas-appearance"))) {
    throw new Error("Consent on appearance change is only available for optional appearance storage alone");
  }
  if (requiredSettings && rememberAppearance) throw new Error("Appearance storage cannot be both optional and essential");
  const configuredOptional = [...services, ...disclosures].some((entry) => OPTIONAL_CATEGORIES.has(entry.category));
  const enabled = requested;
  const policyHash = enabled
    ? createHash("sha256").update(JSON.stringify({ policyUrl:settings.policyUrl, services, disclosures, expiryDays, message: settings.message, banner: settings.banner, settingsNotice: settings.settingsNotice })).digest("hex").slice(0, 16)
    : "";

  return {
    name: "consent",
    enabled,
    runtimeScript: new URL("./manager.js", import.meta.url),
    runtimeStylesheet: new URL("./manager.css", import.meta.url),
    pageConfig(language) {
      const messages = componentMessages(consentMessages, language);
      return {
        ...messages,
        siteId, rememberAppearance, requiredSettings, prompt,
        policyUrl: localized(settings.policyUrl, language, fallbackLanguage),
        policyLabel: localized({default:"Privacy policy","zh-CN":"隐私政策","zh-TW":"隱私政策",ja:"プライバシーポリシー"},language,fallbackLanguage),
        gpcLabel: localized({default:"Global Privacy Control (GPC) honored","zh-CN":"已响应全球隐私控制信号（GPC）","zh-TW":"已套用全球隱私控制訊號（GPC）",ja:"Global Privacy Control（GPC）を適用中"},language,fallbackLanguage),
        closeNotice: localized({default:"Close without allowing extras","zh-CN":"关闭并保持可选功能关闭","zh-TW":"關閉並維持選用功能停用",ja:"許可せずに閉じる"},language,fallbackLanguage),
        retention: localized({default:"We remember your choice for {days} days. Change it in the footer at any time.","zh-CN":"选择保留 {days} 天。可随时在页脚更改或撤回。","zh-TW":"選擇會保留 {days} 天。隨時可在頁尾變更或撤回。",ja:"選択を {days} 日間保存します。いつでもページ下部から変更できます。"},language,fallbackLanguage).replace("{days}",String(expiryDays)),
        localTitle: localized({ default: "Privacy and local data", "zh-CN": "隐私与本地数据", "zh-TW": "隱私與本機資料", ja: "プライバシーと端末のデータ" }, language, fallbackLanguage),
        standardsLabel: localized({ default: "Standards", "zh-CN": "合规标准", "zh-TW": "合規標準", ja: "準拠基準" }, language, fallbackLanguage),
        standardsValue: localized({ default: "EU GDPR · ePrivacy · US CCPA/CPRA", "zh-CN": "欧盟 GDPR · ePrivacy · 美国 CCPA/CPRA", "zh-TW": "歐盟 GDPR · ePrivacy · 美國 CCPA/CPRA", ja: "EU GDPR · ePrivacy · 米国 CCPA/CPRA" }, language, fallbackLanguage),
        signalLabel: localized({ default: "Privacy signal", "zh-CN": "隐私信号", "zh-TW": "隱私訊號", ja: "プライバシー信号" }, language, fallbackLanguage),
        gpcInactive: localized({ default: "No GPC signal detected", "zh-CN": "未检测到 GPC 信号", "zh-TW": "未偵測到 GPC 訊號", ja: "GPC 信号なし" }, language, fallbackLanguage),
        retentionLabel: localized({ default: "Retention", "zh-CN": "保留期限", "zh-TW": "保留期限", ja: "保存期間" }, language, fallbackLanguage),
        policyHeading: localized({ default: "Policy", "zh-CN": "政策文档", "zh-TW": "政策文件", ja: "ポリシー" }, language, fallbackLanguage),
        basisLabel: localized({ default: "Legal basis", "zh-CN": "法律依据", "zh-TW": "法律依據", ja: "法的根拠" }, language, fallbackLanguage),
        providerLabel: localized({ default: "Provider", "zh-CN": "提供方", "zh-TW": "提供方", ja: "提供元" }, language, fallbackLanguage),
        purposeLabel: localized({ default: "Purpose", "zh-CN": "用途说明", "zh-TW": "用途說明", ja: "利用目的" }, language, fallbackLanguage),
        detailsToggle: localized({ default: "Storage & providers", "zh-CN": "查看存储与提供方", "zh-TW": "檢視儲存與提供方", ja: "保存方法と提供元を表示" }, language, fallbackLanguage),
        basisByCategory: {
          essential: localized({ default: "Strictly necessary · ePrivacy / GDPR Art. 6(1)(f)", "zh-CN": "严格必要 · 符合 ePrivacy / GDPR 第 6(1)(f) 条", "zh-TW": "嚴格必要 · 符合 ePrivacy / GDPR 第 6(1)(f) 條", ja: "必須処理 · ePrivacy / GDPR 第6条(1)(f)" }, language, fallbackLanguage),
          preferences: localized({ default: "Opt-in consent (GDPR Art. 6(1)(a)) · Device preference", "zh-CN": "明确同意（GDPR 第 6(1)(a) 条）· 本机偏好", "zh-TW": "明確同意（GDPR 第 6(1)(a) 條）· 裝置偏好", ja: "明示的同意（GDPR 第6条(1)(a)）· 端末設定" }, language, fallbackLanguage),
          analytics: localized({ default: "Opt-in consent (GDPR Art. 6(1)(a)) · CCPA/CPRA disclosure", "zh-CN": "明确同意（GDPR 第 6(1)(a) 条）· CCPA/CPRA 披露", "zh-TW": "明確同意（GDPR 第 6(1)(a) 條）· CCPA/CPRA 揭露", ja: "明示的同意（GDPR 第6条(1)(a)）· CCPA/CPRA 開示" }, language, fallbackLanguage),
          targetedAds: localized({ default: "EU explicit opt-in · US CCPA/CPRA cross-context opt-out", "zh-CN": "欧盟明确同意 · 美国 CCPA/CPRA 跨站广告退出权", "zh-TW": "歐盟明確同意 · 美國 CCPA/CPRA 跨站廣告退出權", ja: "EU 明示的同意 · 米国 CCPA/CPRA オプトアウト対象" }, language, fallbackLanguage),
          saleShare: localized({ default: "US CCPA/CPRA Do Not Sell or Share · EU explicit opt-in", "zh-CN": "美国 CCPA/CPRA 退出出售/共享 · 欧盟明确同意", "zh-TW": "美國 CCPA/CPRA 退出出售/分享 · 歐盟明確同意", ja: "米国 CCPA/CPRA 販売・共有拒否権 · EU 明示的同意" }, language, fallbackLanguage)
        },
        reset: localized({ default: "Reset site settings", "zh-CN": "重置本站设置", "zh-TW": "重設本站設定", ja: "サイト設定をリセット" }, language, fallbackLanguage),
        resetConfirm: localized({ default: "Confirm reset", "zh-CN": "确认重置", "zh-TW": "確認重設", ja: "リセットを確認" }, language, fallbackLanguage),
        resetDone: localized({ default: "Site settings reset.", "zh-CN": "本站设置已重置。", "zh-TW": "已重設本站設定。", ja: "サイト設定をリセットしました。" }, language, fallbackLanguage),
        appearanceLabel: localized({default: "Remember on this device", "zh-CN": "在此设备记住外观和字号", "zh-TW": "在此裝置記住外觀與字級", ja: "この端末に設定を保存"}, language, fallbackLanguage),
        expiresLabel: localized({default: "Review by", "zh-CN": "有效期至", "zh-TW": "有效期至", ja: "有効期限"}, language, fallbackLanguage),
        showOptOut: [...services, ...disclosures].some(item => ["saleShare","targetedAds"].includes(item.category)),
        optOutLabel: localized({default:"Do Not Sell or Share My Personal Information", "zh-CN":"退出出售或共享我的个人信息", "zh-TW":"退出出售或分享我的個人資料"}, language, fallbackLanguage),
        optOutSaved: localized({default:"Sale and sharing disabled for this browser", "zh-CN":"已阻止本站的出售与共享服务", "zh-TW":"已為此瀏覽器關閉出售與分享"}, language, fallbackLanguage),
        noticeOnly: !configuredOptional,
        ...(!configuredOptional ? {
          title: localized({default:"Site settings", "zh-CN":"网站设置", "zh-TW":"網站設定", ja:"サイト設定"}, language, fallbackLanguage),
          done: localized({default:"Got it", "zh-CN":"知道了", "zh-TW":"知道了", ja:"確認"}, language, fallbackLanguage),
          details: localized({default:"Details", "zh-CN":"查看详情", "zh-TW":"查看詳情", ja:"詳細"}, language, fallbackLanguage),
          essentialInfo: localized({default:"Used to keep your settings across visits.", "zh-CN":"用于在下次访问时恢复网站设置。", "zh-TW":"用於在下次造訪時恢復網站設定。"}, language, fallbackLanguage)
        } : {}),
        manage: localized({default:"Your Privacy Choices","zh-CN":"隐私选择","zh-TW":"隱私選擇",ja:"プライバシー設定"}, language, fallbackLanguage),
        version,
        policyHash,
        expiryDays,
        showBanner: settings.showBanner !== false && (configuredOptional || requiredSettings),
        intro: localized(settings.message, language, fallbackLanguage) || (!configuredOptional ? localized(settings.settingsNotice || purpose, language, fallbackLanguage) : messages.intro),
        banner: localized(settings.banner, language, fallbackLanguage) || (requiredSettings && !configuredOptional ? localized(settings.settingsNotice || purpose, language, fallbackLanguage) : rememberAppearance && !services.length && !disclosures.some(item => item.category !== "essential" && item.id !== "canvas-appearance")
          ? localized({ default: "Allow this site to remember your appearance preference in this browser?", "zh-CN": "允许本站在这个浏览器中记住你的外观偏好吗？", "zh-TW": "允許本站在這個瀏覽器中記住你的外觀偏好嗎？" }, language, fallbackLanguage)
          : messages.banner),
        services: services.map((item) => localizeEntry(item, language, fallbackLanguage, messages)),
        disclosures: disclosures.map(item => {
          const entry = localizeEntry(item, language, fallbackLanguage, messages);
          return { ...entry, purpose: entry.purpose.replaceAll("{days}", String(expiryDays)) };
        })
      };
    }
  };
}
