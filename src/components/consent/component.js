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
        retentionLabel: localized({ default: "Retention", "zh-CN": "保留期限", "zh-TW": "保留期限", ja: "保存期間" }, language, fallbackLanguage),
        policyHeading: localized({ default: "Policy", "zh-CN": "政策文档", "zh-TW": "政策文件", ja: "ポリシー" }, language, fallbackLanguage),
        providerLabel: localized({ default: "Provider", "zh-CN": "提供方", "zh-TW": "提供方", ja: "提供元" }, language, fallbackLanguage),
        purposeLabel: localized({ default: "Purpose", "zh-CN": "用途说明", "zh-TW": "用途說明", ja: "利用目的" }, language, fallbackLanguage),
        detailsToggle: localized({ default: "Storage and providers", "zh-CN": "查看存储与提供方", "zh-TW": "檢視儲存與提供方", ja: "保存方法と提供元を表示" }, language, fallbackLanguage),
        geoEndpoint: typeof settings.geoEndpoint === "string" && /^\/(?!\/)/.test(settings.geoEndpoint) ? settings.geoEndpoint : "",
        defaultJurisdiction: typeof settings.defaultJurisdiction === "string" ? settings.defaultJurisdiction.toUpperCase() : "",
        jurisdictions: {
          EU: {
            code: "EU",
            name: localized({ default: "European Union & EEA", "zh-CN": "欧盟及欧洲经济区", "zh-TW": "歐盟及歐洲經濟區", ja: "EU・EEA" }, language, fallbackLanguage),
            law: localized({ default: "EU GDPR & ePrivacy Directive", "zh-CN": "欧盟 GDPR 与 ePrivacy 指令", "zh-TW": "歐盟 GDPR 與 ePrivacy 指令", ja: "EU GDPR・ePrivacy 指令" }, language, fallbackLanguage),
            note: localized({ default: "Prior opt-in consent is required before non-essential storage. Reject and Accept carry equal weight, and you may withdraw consent at any time.", "zh-CN": "非必要存储须先获得明确同意；拒绝与接受具有同等权重，您可随时撤回。", "zh-TW": "非必要儲存須先取得明確同意；拒絕與接受具同等權重，您可隨時撤回。", ja: "必須以外の保存には事前の明示的同意が必要です。拒否と許可は同等に扱われ、いつでも撤回できます。" }, language, fallbackLanguage),
            basis: {
              essential: localized({ default: "Strictly necessary (ePrivacy Art. 5(3), GDPR Art. 6(1)(f))", "zh-CN": "严格必要（ePrivacy 第 5(3) 条 / GDPR 第 6(1)(f) 条）", "zh-TW": "嚴格必要（ePrivacy 第 5(3) 條 / GDPR 第 6(1)(f) 條）", ja: "厳格に必要（ePrivacy 第5条(3)・GDPR 第6条(1)(f)）" }, language, fallbackLanguage),
              optional: localized({ default: "Prior explicit consent (GDPR Art. 6(1)(a))", "zh-CN": "事先明确同意（GDPR 第 6(1)(a) 条）", "zh-TW": "事先明確同意（GDPR 第 6(1)(a) 條）", ja: "事前の明示的同意（GDPR 第6条(1)(a)）" }, language, fallbackLanguage)
            }
          },
          UK: {
            code: "UK",
            name: localized({ default: "United Kingdom", "zh-CN": "英国", "zh-TW": "英國", ja: "イギリス" }, language, fallbackLanguage),
            law: localized({ default: "UK GDPR & PECR (ICO)", "zh-CN": "英国 UK GDPR 与 PECR", "zh-TW": "英國 UK GDPR 與 PECR", ja: "UK GDPR・PECR" }, language, fallbackLanguage),
            note: localized({ default: "Non-essential browser storage stays disabled until you opt in. You can change or withdraw choices at any time.", "zh-CN": "非必要浏览器存储默认关闭，仅在您主动同意后启用，并可随时更改或撤回。", "zh-TW": "非必要瀏覽器儲存預設關閉，僅於您主動同意後啟用，並可隨時變更或撤回。", ja: "必須以外の保存は同意するまで無効のまま維持されます。" }, language, fallbackLanguage),
            basis: {
              essential: localized({ default: "Strictly necessary exemption (PECR Reg. 6)", "zh-CN": "严格必要豁免（PECR 第 6 条）", "zh-TW": "嚴格必要豁免（PECR 第 6 條）", ja: "必須保存の例外（PECR 規則6）" }, language, fallbackLanguage),
              optional: localized({ default: "Granular opt-in consent (UK GDPR Art. 6(1)(a))", "zh-CN": "分项明确同意（UK GDPR 第 6(1)(a) 条）", "zh-TW": "分項明確同意（UK GDPR 第 6(1)(a) 條）", ja: "項目別の明示的同意（UK GDPR 第6条(1)(a)）" }, language, fallbackLanguage)
            }
          },
          CH: {
            code: "CH",
            name: localized({ default: "Switzerland", "zh-CN": "瑞士", "zh-TW": "瑞士", ja: "スイス" }, language, fallbackLanguage),
            law: localized({ default: "Swiss FADP (revDSG)", "zh-CN": "瑞士联邦数据保护法（revDSG）", "zh-TW": "瑞士聯邦資料保護法（revDSG）", ja: "スイス連邦データ保護法（revDSG）" }, language, fallbackLanguage),
            note: localized({ default: "Transparent disclosure of storage purpose and proportionality with opt-in control for optional features.", "zh-CN": "按瑞士联邦数据保护法遵循比例原则与透明披露，非必要功能需经同意。", "zh-TW": "依瑞士聯邦資料保護法遵循比例原則與透明揭露，非必要功能須經同意。", ja: "透明性と比例原則に基づき、任意機能は同意により制御されます。" }, language, fallbackLanguage),
            basis: {
              essential: localized({ default: "Proportionate site operation (revDSG Art. 6)", "zh-CN": "站点运行必要且符合比例原则（revDSG 第 6 条）", "zh-TW": "網站運行必要且符合比例原則（revDSG 第 6 條）", ja: "サイト運営に必要（revDSG 第6条）" }, language, fallbackLanguage),
              optional: localized({ default: "Informed consent (revDSG Art. 6(6))", "zh-CN": "知情同意（revDSG 第 6(6) 条）", "zh-TW": "知情同意（revDSG 第 6(6) 條）", ja: "インフォームド・コンセント（revDSG 第6条(6)）" }, language, fallbackLanguage)
            }
          },
          US: {
            code: "US",
            name: localized({ default: "United States", "zh-CN": "美国", "zh-TW": "美國", ja: "アメリカ合衆国" }, language, fallbackLanguage),
            law: localized({ default: "CCPA/CPRA & US State Privacy Laws", "zh-CN": "美国 CCPA/CPRA 及各州隐私法", "zh-TW": "美國 CCPA/CPRA 及各州隱私法", ja: "米国 CCPA/CPRA・各州プライバシー法" }, language, fallbackLanguage),
            note: localized({ default: "Notice at collection with Global Privacy Control (GPC) honored automatically and immediate right to opt out of sale, sharing, or targeted advertising.", "zh-CN": "提供收集前告知，自动响应浏览器 GPC 信号，保障随时退出个人信息出售、共享或定向广告的权利。", "zh-TW": "提供蒐集前告知，自動套用瀏覽器 GPC 訊號，保障隨時退出個人資料出售、分享或定向廣告的權利。", ja: "収集時通知を提供し、GPC 信号を自動適用して販売・共有・ターゲティング広告のオプトアウト権を保障します。" }, language, fallbackLanguage),
            basis: {
              essential: localized({ default: "First-party operational necessity (CPRA §1798.140)", "zh-CN": "第一方运行必要（CPRA §1798.140）", "zh-TW": "第一方運行必要（CPRA §1798.140）", ja: "ファーストパーティ運営上必要（CPRA）" }, language, fallbackLanguage),
              optional: localized({ default: "User choice and CCPA/CPRA Opt-Out / GPC right", "zh-CN": "用户自主选择与 CCPA/CPRA 退出权 / GPC 保护", "zh-TW": "使用者自主選擇與 CCPA/CPRA 退出權 / GPC 保護", ja: "ユーザー選択と CCPA/CPRA オプトアウト・GPC 保護" }, language, fallbackLanguage)
            }
          },
          CN: {
            code: "CN",
            name: localized({ default: "China Mainland", "zh-CN": "中国大陆", "zh-TW": "中國大陸", ja: "中国本土" }, language, fallbackLanguage),
            law: localized({ default: "PIPL & Data Security Law", "zh-CN": "《个人信息保护法》（PIPL）与《数据安全法》", "zh-TW": "《個人資訊保護法》（PIPL）與《資料安全法》", ja: "中国個人情報保護法（PIPL）・データ安全法" }, language, fallbackLanguage),
            note: localized({ default: "Follows minimum-necessity and informed-consent principles. Essential browser state supports normal browsing; optional preferences require explicit authorization and can be withdrawn anytime.", "zh-CN": "遵循最小必要与告知—同意原则：仅保存维持站点基本运行所需的必要本地数据，可选偏好须经单独同意且随时可撤回或重置。", "zh-TW": "遵循最小必要與告知—同意原則：僅保存維持網站基本運行所需的必要本機資料，選用偏好須經單獨同意且隨時可撤回或重設。", ja: "最小必要および告知・同意の原則に従い、任意設定は明示的同意と随時撤回が可能です。" }, language, fallbackLanguage),
            basis: {
              essential: localized({ default: "Minimum necessity for requested service (PIPL Art. 13)", "zh-CN": "提供请求服务所必需（《个人信息保护法》第十三条）", "zh-TW": "提供請求服務所必需（《個人資訊保護法》第十三條）", ja: "サービス提供に必要最小限（PIPL 第13条）" }, language, fallbackLanguage),
              optional: localized({ default: "Separate informed consent with free withdrawal (PIPL Art. 14-15)", "zh-CN": "单独告知同意与随时撤回权（《个人信息保护法》第十四、十五条）", "zh-TW": "單獨告知同意與隨時撤回權（《個人資訊保護法》第十四、十五條）", ja: "個別同意と撤回権（PIPL 第14・15条）" }, language, fallbackLanguage)
            }
          },
          HK: {
            code: "HK",
            name: localized({ default: "Hong Kong", "zh-CN": "中国香港", "zh-TW": "香港", ja: "香港" }, language, fallbackLanguage),
            law: localized({ default: "Hong Kong PDPO (Cap. 486)", "zh-CN": "香港《个人资料（私隐）条例》（PDPO）", "zh-TW": "香港《個人資料（私隱）條例》（PDPO）", ja: "香港個人データ（プライバシー）条例（PDPO）" }, language, fallbackLanguage),
            note: localized({ default: "In accordance with the Hong Kong Personal Data (Privacy) Ordinance (PDPO), this panel states the purpose and scope of local browser storage, and you may review or clear optional preferences at any time.", "zh-CN": "依据香港《个人资料（私隐）条例》（PDPO）保障资料原则，说明本地存储用途与范围，您可随时查阅、拒绝或清除可选偏好。", "zh-TW": "依據香港《個人資料（私隱）條例》（PDPO）保障資料原則，說明本機儲存用途與範圍，您可隨時查閱、拒絕或清除選用偏好。", ja: "香港 PDPO に基づき、保存目的と範囲を明示し、いつでも任意設定を拒否・削除できます。" }, language, fallbackLanguage)
          },
          TW: {
            code: "TW",
            name: localized({ default: "Taiwan", "zh-CN": "中国台湾", "zh-TW": "台灣", ja: "台湾" }, language, fallbackLanguage),
            law: localized({ default: "Taiwan PDPA", "zh-CN": "台湾《个人资料保护法》（PDPA）", "zh-TW": "台灣《個人資料保護法》", ja: "台湾個人情報保護法（PDPA）" }, language, fallbackLanguage),
            note: localized({ default: "Under the Taiwan Personal Data Protection Act (PDPA), this site clearly discloses storage purpose, retention period, and your right to stop use or delete local data at any time.", "zh-CN": "依据台湾《个人资料保护法》（PDPA）明确告知本地存储目的、保存期限与方式，您可随时要求停止使用或清除本机数据。", "zh-TW": "依據台灣《個人資料保護法》明確告知本機儲存目的、保存期間與方式，您可隨時停止使用或清除本機資料。", ja: "台湾個人情報保護法（PDPA）に基づき、利用目的・保存期間・利用停止および削除の権利を明示します。" }, language, fallbackLanguage)
          },
          MO: {
            code: "MO",
            name: localized({ default: "Macau", "zh-CN": "中国澳门", "zh-TW": "澳門", ja: "マカオ" }, language, fallbackLanguage),
            law: localized({ default: "Macau PDPA (Law 8/2005)", "zh-CN": "澳门《个人资料保护法》（第 8/2005 号法律）", "zh-TW": "澳門《個人資料保護法》（第 8/2005 號法律）", ja: "マカオ個人データ保護法（第8/2005号法）" }, language, fallbackLanguage),
            note: localized({ default: "In accordance with the Macau Personal Data Protection Act (Law No. 8/2005), optional browser preferences require explicit consent and may be withdrawn or cleared anytime.", "zh-CN": "依据澳门《个人资料保护法》（第 8/2005 号法律），可选本地偏好须经明确同意且可随时撤回或清除。", "zh-TW": "依據澳門《個人資料保護法》（第 8/2005 號法律），選用本機偏好須經明確同意且可隨時撤回或清除。", ja: "マカオ個人データ保護法に基づき、任意設定は明示的同意のもと管理・削除できます。" }, language, fallbackLanguage)
          },
          JP: {
            code: "JP",
            name: localized({ default: "Japan", "zh-CN": "日本", "zh-TW": "日本", ja: "日本" }, language, fallbackLanguage),
            law: localized({ default: "APPI & External Transmission Rule", "zh-CN": "日本《个人信息保护法》（APPI）与外部送信规律", "zh-TW": "日本 APPI 與外部送信規律", ja: "個人情報保護法（APPI）・電気通信事業法 外部送信規律" }, language, fallbackLanguage),
            note: localized({ default: "Discloses destination providers, data purposes, and browser storage under Japan APPI and Telecommunications Business Act.", "zh-CN": "依日本 APPI 与《电气通信事业法》外部送信规律披露信息接收方、用途与退出控制。", "zh-TW": "依日本 APPI 與《電氣通信事業法》外部送信規律揭露接收方、用途與退出控制。", ja: "APPI および電気通信事業法の外部送信規律に基づき、送信先・利用目的・停止手段を明示します。" }, language, fallbackLanguage),
            basis: {
              essential: localized({ default: "Essential site delivery (External Transmission exempt)", "zh-CN": "页面正常传输所必需（外部送信规律豁免项）", "zh-TW": "頁面正常傳輸所必需（外部送信規律豁免項）", ja: "ページ表示に必須（外部送信規律の適用除外）" }, language, fallbackLanguage),
              optional: localized({ default: "Disclosed purpose and user consent (APPI)", "zh-CN": "明确披露用途与用户授权（APPI）", "zh-TW": "明確揭露用途與使用者授權（APPI）", ja: "利用目的の公表と同意（APPI）" }, language, fallbackLanguage)
            }
          },
          KR: {
            code: "KR",
            name: localized({ default: "South Korea", "zh-CN": "韩国", "zh-TW": "南韓", ja: "韓国" }, language, fallbackLanguage),
            law: localized({ default: "South Korea PIPA", "zh-CN": "韩国《个人信息保护法》（PIPA）", "zh-TW": "南韓《個人資訊保護法》（PIPA）", ja: "韓国個人情報保護法（PIPA）" }, language, fallbackLanguage),
            note: localized({ default: "Separates essential and optional storage with clear retention period and refusal without service denial.", "zh-CN": "区分必要项与可选项并明示保留期限；拒绝可选项不影响正常浏览本站。", "zh-TW": "區分必要項與選項並明示保留期限；拒絕選項不影響正常瀏覽本站。", ja: "必須項目と選択項目を分離し、選択項目を拒否してもサイトを利用できます。" }, language, fallbackLanguage),
            basis: {
              essential: localized({ default: "Essential service provision (PIPA Art. 15(1))", "zh-CN": "提供服务所必需（PIPA 第 15(1) 条）", "zh-TW": "提供服務所必需（PIPA 第 15(1) 條）", ja: "サービス提供に必須（PIPA 第15条(1)）" }, language, fallbackLanguage),
              optional: localized({ default: "Separate optional consent (PIPA Art. 22)", "zh-CN": "独立可选同意（PIPA 第 22 条）", "zh-TW": "獨立選用同意（PIPA 第 22 條）", ja: "個別選択同意（PIPA 第22条）" }, language, fallbackLanguage)
            }
          },
          SG: {
            code: "SG",
            name: localized({ default: "Singapore & ASEAN", "zh-CN": "新加坡及东盟", "zh-TW": "新加坡及東協", ja: "シンガポール・ASEAN" }, language, fallbackLanguage),
            law: localized({ default: "Singapore PDPA & ASEAN Frameworks", "zh-CN": "新加坡 PDPA 与东盟隐私框架", "zh-TW": "新加坡 PDPA 與東協隱私架構", ja: "シンガポール PDPA・ASEAN 枠組み" }, language, fallbackLanguage),
            note: localized({ default: "Purpose limitation and clear notification with straightforward withdrawal of consent.", "zh-CN": "遵循目的限定与透明通知原则，支持随时撤回非必要存储授权。", "zh-TW": "遵循目的限定與透明通知原則，支援隨時撤回非必要儲存授權。", ja: "利用目的の限定と明確な通知に基づき、いつでも同意を撤回できます。" }, language, fallbackLanguage),
            basis: {
              essential: localized({ default: "Reasonable site operation (PDPA)", "zh-CN": "站点正常运行所必需（PDPA）", "zh-TW": "網站正常運行所必需（PDPA）", ja: "サイト運営に必要（PDPA）" }, language, fallbackLanguage),
              optional: localized({ default: "Informed consent with withdrawal right (PDPA Sec. 16)", "zh-CN": "知情同意与撤回权（PDPA 第 16 条）", "zh-TW": "知情同意與撤回權（PDPA 第 16 條）", ja: "同意および撤回権（PDPA 第16条）" }, language, fallbackLanguage)
            }
          },
          BR: {
            code: "BR",
            name: localized({ default: "Brazil & Latin America", "zh-CN": "巴西及拉美地区", "zh-TW": "巴西及拉美地區", ja: "ブラジル・中南米" }, language, fallbackLanguage),
            law: localized({ default: "Brazil LGPD (Lei 13.709/2018)", "zh-CN": "巴西通用数据保护法（LGPD）", "zh-TW": "巴西通用資料保護法（LGPD）", ja: "ブラジル一般データ保護法（LGPD）" }, language, fallbackLanguage),
            note: localized({ default: "Explicit legal basis per category and free revocation of consent under LGPD Art. 8 and Art. 18.", "zh-CN": "依 LGPD 第 8 条与第 18 条逐项说明法律依据，支持免费随时撤销授权。", "zh-TW": "依 LGPD 第 8 條與第 18 條逐項說明法律依據，支援免費隨時撤銷授權。", ja: "LGPD 第8条・第18条に基づき法的根拠と同意撤回権を明示します。" }, language, fallbackLanguage),
            basis: {
              essential: localized({ default: "Legitimate operational necessity (LGPD Art. 7(IX))", "zh-CN": "合法运行必要（LGPD 第 7 条第 IX 项）", "zh-TW": "合法運行必要（LGPD 第 7 條第 IX 項）", ja: "正当な利益（LGPD 第7条IX）" }, language, fallbackLanguage),
              optional: localized({ default: "Free informed consent (LGPD Art. 7(I))", "zh-CN": "自由知情同意（LGPD 第 7 条第 I 项）", "zh-TW": "自由知情同意（LGPD 第 7 條第 I 項）", ja: "明示的同意（LGPD 第7条I）" }, language, fallbackLanguage)
            }
          },
          CA: {
            code: "CA",
            name: localized({ default: "Canada", "zh-CN": "加拿大", "zh-TW": "加拿大", ja: "カナダ" }, language, fallbackLanguage),
            law: localized({ default: "PIPEDA & Quebec Law 25", "zh-CN": "加拿大 PIPEDA 与魁北克第 25 号法案", "zh-TW": "加拿大 PIPEDA 與魁北克第 25 號法案", ja: "カナダ PIPEDA・ケベック州法25" }, language, fallbackLanguage),
            note: localized({ default: "Highest privacy settings enabled by default for optional tracking, with meaningful consent and easy withdrawal.", "zh-CN": "可选功能默认遵循最高隐私保护级别，仅在知情同意后启用并支持随时撤回。", "zh-TW": "選用功能預設遵循最高隱私保護等級，僅於知情同意後啟用並支援隨時撤回。", ja: "デフォルトで最高水準のプライバシー設定を適用し、任意機能は同意後に有効化されます。" }, language, fallbackLanguage),
            basis: {
              essential: localized({ default: "Essential site delivery (PIPEDA)", "zh-CN": "基本页面访问所需（PIPEDA）", "zh-TW": "基本頁面存取所需（PIPEDA）", ja: "サイト表示に必須（PIPEDA）" }, language, fallbackLanguage),
              optional: localized({ default: "Meaningful opt-in consent (Law 25 / PIPEDA)", "zh-CN": "明确知情同意（第 25 号法案 / PIPEDA）", "zh-TW": "明確知情同意（第 25 號法案 / PIPEDA）", ja: "明確な同意（法25・PIPEDA）" }, language, fallbackLanguage)
            }
          },
          AU: {
            code: "AU",
            name: localized({ default: "Australia & New Zealand", "zh-CN": "澳大利亚与新西兰", "zh-TW": "澳洲與紐西蘭", ja: "オーストラリア・ニュージーランド" }, language, fallbackLanguage),
            law: localized({ default: "Australian APPs & NZ Privacy Act", "zh-CN": "澳大利亚隐私原则（APPs）与新西兰隐私法", "zh-TW": "澳洲隱私原則（APPs）與紐西蘭隱私法", ja: "豪州 APPs・NZ プライバシー法" }, language, fallbackLanguage),
            note: localized({ default: "Open and transparent collection notice under APP 1 and APP 5 with direct browser preference control.", "zh-CN": "遵循开放透明原则披露本地存储用途与保留期限，并提供直接偏好管理。", "zh-TW": "遵循開放透明原則揭露本機儲存用途與保留期限，並提供直接偏好管理。", ja: "透明な通知のもと、ブラウザ内の設定を直接管理できます。" }, language, fallbackLanguage),
            basis: {
              essential: localized({ default: "Reasonably necessary for site function (APP 3)", "zh-CN": "站点正常功能合理所需（APP 3）", "zh-TW": "網站正常功能合理所需（APP 3）", ja: "サイト機能に合理的に必要（APP 3）" }, language, fallbackLanguage),
              optional: localized({ default: "Voluntary user consent (APP 3 & NZ IPP)", "zh-CN": "用户自愿同意（APP 3 与新西兰 IPP）", "zh-TW": "使用者自願同意（APP 3 與紐西蘭 IPP）", ja: "任意の同意（APP 3・NZ IPP）" }, language, fallbackLanguage)
            }
          },
          IN: {
            code: "IN",
            name: localized({ default: "India", "zh-CN": "印度", "zh-TW": "印度", ja: "インド" }, language, fallbackLanguage),
            law: localized({ default: "India DPDP Act 2023", "zh-CN": "印度《数字个人数据保护法》（DPDP 2023）", "zh-TW": "印度《數位個人資料保護法》（DPDP 2023）", ja: "インド DPDP 法 2023" }, language, fallbackLanguage),
            note: localized({ default: "Free, specific, informed, and unconditional consent with equally simple withdrawal.", "zh-CN": "遵循自由、明确、知情且无条件的同意原则，撤回与同意同等便捷。", "zh-TW": "遵循自由、明確、知情且無條件的同意原則，撤回與同意同等便捷。", ja: "自由かつ明確な同意と、同意と同等に容易な撤回手段を提供します。" }, language, fallbackLanguage),
            basis: {
              essential: localized({ default: "Legitimate functional necessity (DPDP Sec. 7)", "zh-CN": "所请求服务功能必要（DPDP 第 7 条）", "zh-TW": "所請求服務功能必要（DPDP 第 7 條）", ja: "正当な利用目的（DPDP 第7条）" }, language, fallbackLanguage),
              optional: localized({ default: "Specific informed consent (DPDP Sec. 6)", "zh-CN": "特定知情同意（DPDP 第 6 条）", "zh-TW": "特定知情同意（DPDP 第 6 條）", ja: "明示的同意（DPDP 第6条）" }, language, fallbackLanguage)
            }
          },
          GLOBAL: {
            code: "GLOBAL",
            name: localized({ default: "International", "zh-CN": "国际通用", "zh-TW": "國際通用", ja: "国際基準" }, language, fallbackLanguage),
            law: localized({ default: "OECD Privacy Guidelines", "zh-CN": "OECD 国际隐私保护准则", "zh-TW": "OECD 國際隱私保護準則", ja: "OECD プライバシーガイドライン" }, language, fallbackLanguage),
            note: localized({ default: "Minimal data storage by default, transparent disclosure of browser state, and full local control.", "zh-CN": "默认最小化存储，公开所有本地与第三方存储用途，并支持随时撤回或清除。", "zh-TW": "預設最小化儲存，公開所有本機與第三方儲存用途，並支援隨時撤回或清除。", ja: "最小限の保存と透明な開示を原則とし、すべての設定をいつでも管理できます。" }, language, fallbackLanguage),
            basis: {
              essential: localized({ default: "Essential site operation", "zh-CN": "站点正常运行所必需", "zh-TW": "網站正常運行所必需", ja: "サイト運営に必須" }, language, fallbackLanguage),
              optional: localized({ default: "Voluntary user consent", "zh-CN": "用户自主同意", "zh-TW": "使用者自主同意", ja: "ユーザーの任意同意" }, language, fallbackLanguage)
            }
          }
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
