export function localeFamily(language = "en") {
  const tag = String(language).toLowerCase();
  if (tag.startsWith("zh-tw") || tag.startsWith("zh-hk") || tag.includes("hant") || tag.startsWith("hak")) return "zh-TW";
  if (tag.startsWith("zh")) return "zh-CN";
  if (tag.startsWith("ja")) return "ja";
  return "en";
}

export const searchMessages = {
  en: {
    open: "Search", title: "Search this site", label: "Search the site", placeholder: "Search titles, topics, and keywords",
    close: "Close search", loading: "Loading the search index…", loadError: "Search is unavailable. Check your connection and try again.",
    retry: "Retry", noResults: "No results for", emptyIndex: "There are no searchable pages yet.", start: "Search published pages and articles.",
    results: "Search results", resultCount: "results", hint: "Use ↑ and ↓ to move, Enter to open, Esc to close.", shortcut: "Ctrl K"
  },
  "zh-CN": {
    open: "搜索", title: "搜索本站", label: "搜索网站内容", placeholder: "搜索标题、主题和关键词",
    close: "关闭搜索", loading: "正在加载搜索索引…", loadError: "搜索暂时不可用，请检查网络后重试。",
    retry: "重试", noResults: "没有找到与此相关的内容：", emptyIndex: "目前没有可搜索的页面。", start: "搜索已发布的页面和文章。",
    results: "搜索结果", resultCount: "条结果", hint: "使用 ↑ 和 ↓ 移动，Enter 打开，Esc 关闭。", shortcut: "Ctrl K"
  },
  "zh-TW": {
    open: "搜尋", title: "搜尋本站", label: "搜尋網站內容", placeholder: "搜尋標題、主題與關鍵字",
    close: "關閉搜尋", loading: "正在載入搜尋索引…", loadError: "搜尋暫時無法使用，請檢查網路後重試。",
    retry: "重試", noResults: "找不到相關內容：", emptyIndex: "目前沒有可搜尋的頁面。", start: "搜尋已發佈的頁面與文章。",
    results: "搜尋結果", resultCount: "筆結果", hint: "使用 ↑ 和 ↓ 移動，Enter 開啟，Esc 關閉。", shortcut: "Ctrl K"
  },
  ja: {
    open: "検索", title: "サイト内検索", label: "サイト内を検索", placeholder: "タイトル、トピック、キーワードを検索",
    close: "検索を閉じる", loading: "検索インデックスを読み込んでいます…", loadError: "検索を利用できません。接続を確認して再試行してください。",
    retry: "再試行", noResults: "次の検索に一致する結果はありません：", emptyIndex: "検索できるページはまだありません。", start: "公開済みのページと記事を検索します。",
    results: "検索結果", resultCount: "件", hint: "↑ と ↓ で移動、Enter で開く、Esc で閉じます。", shortcut: "Ctrl K"
  }
};

export const consentMessages = {
  en: {
    title: "Privacy choices", intro: "Choose which optional services may run on this site. Required storage is always on.",
    banner: "This site uses required storage. You can allow or reject optional services by purpose.", manage: "Privacy settings",
    essential: "Required", essentialInfo: "Needed for core site features; always active.",
    preferences: "Preferences", preferencesInfo: "Remember choices such as language or display settings.",
    analytics: "Analytics", analyticsInfo: "Measure site usage to improve content and performance.",
    targetedAds: "Targeted advertising", targetedAdsInfo: "Personalize or measure advertising across services.",
    saleShare: "Sale or sharing of personal information", saleShareInfo: "Allow services that may sell or share personal information.",
    alwaysOn: "Always on", gpc: "Global Privacy Control is active. Sale, sharing, and targeted advertising services are blocked while it is active; your saved choices are kept.",
    acceptAll: "Accept all", rejectAll: "Reject all optional", customize: "Choose by purpose", save: "Save choices", close: "Close",
    noServices: "No optional services are configured; no optional tracking scripts run.", serviceList: "Services on this site", noCategoryServices: "No service is configured for this purpose.", analyticsNotConfigured: "No analytics provider is configured. No analytics or tracking script runs.", preferenceStorageTitle: "Privacy choice storage", firstParty: "This site", preferenceStoragePurpose: "Stores your privacy choices so the banner does not return after every page view.", storageLabel: "Storage", noScript: "JavaScript is disabled. Optional services remain off, and required site features remain available.",
    saved: "Your privacy choices were saved.", updated: "Your choices were updated.", error: "Preferences could not be saved in this browser. Optional services will remain off until this page reloads."
  },
  "zh-CN": {
    title: "隐私选择", intro: "请选择本站可以运行哪些可选服务。必要存储始终启用。",
    banner: "本站使用必要存储。你可以按用途允许或拒绝可选服务。", manage: "隐私设置",
    essential: "必要项", essentialInfo: "保障网站核心功能所需，始终启用。",
    preferences: "偏好设置", preferencesInfo: "记住语言、显示等选项。",
    analytics: "统计分析", analyticsInfo: "衡量网站使用情况，以改进内容和性能。",
    targetedAds: "定向广告", targetedAdsInfo: "在不同服务间个性化或衡量广告。",
    saleShare: "出售或共享个人信息", saleShareInfo: "允许可能出售或共享个人信息的服务。",
    alwaysOn: "始终启用", gpc: "Global Privacy Control 信号已启用。信号有效期间将阻止出售、共享和定向广告服务；保留你已保存的用途选择。",
    acceptAll: "全部接受", rejectAll: "拒绝全部可选项", customize: "按用途选择", save: "保存选择", close: "关闭",
    noServices: "尚未配置可选服务，网站不会运行可选追踪脚本。", serviceList: "本站使用的服务", noCategoryServices: "此用途尚未配置服务。", analyticsNotConfigured: "尚未配置统计服务，不会运行分析或追踪脚本。", preferenceStorageTitle: "隐私选择存储", firstParty: "本站", preferenceStoragePurpose: "保存你的隐私选择，避免每次浏览页面都重新显示横幅。", storageLabel: "存储方式", noScript: "JavaScript 已关闭。可选服务保持关闭，网站必要功能仍可使用。",
    saved: "隐私选择已保存。", updated: "选择已更新。", error: "此浏览器无法保存偏好设置。刷新页面前，可选服务将保持关闭。"
  },
  "zh-TW": {
    title: "隱私選擇", intro: "請選擇本站可以執行哪些可選服務。必要儲存一律啟用。",
    banner: "本站使用必要儲存。你可以依用途允許或拒絕可選服務。", manage: "隱私設定",
    essential: "必要項目", essentialInfo: "維持網站核心功能所需，一律啟用。",
    preferences: "偏好設定", preferencesInfo: "記住語言、顯示等選項。",
    analytics: "統計分析", analyticsInfo: "衡量網站使用情形，以改善內容與效能。",
    targetedAds: "目標式廣告", targetedAdsInfo: "在不同服務間個人化或衡量廣告。",
    saleShare: "出售或分享個人資訊", saleShareInfo: "允許可能出售或分享個人資訊的服務。",
    alwaysOn: "一律啟用", gpc: "Global Privacy Control 訊號已啟用。訊號有效期間會阻擋出售、分享與目標式廣告服務；保留你已儲存的用途選擇。",
    acceptAll: "全部接受", rejectAll: "拒絕全部可選項目", customize: "依用途選擇", save: "儲存選項", close: "關閉",
    noServices: "尚未設定可選服務，網站不會執行可選追蹤指令碼。", serviceList: "本站使用的服務", noCategoryServices: "此用途尚未設定服務。", analyticsNotConfigured: "尚未設定統計服務，不會執行分析或追蹤指令碼。", preferenceStorageTitle: "隱私選擇儲存空間", firstParty: "本站", preferenceStoragePurpose: "儲存你的隱私選擇，避免每次瀏覽頁面都重新顯示橫幅。", storageLabel: "儲存方式", noScript: "JavaScript 已關閉。可選服務維持關閉，網站必要功能仍可使用。",
    saved: "隱私選項已儲存。", updated: "選項已更新。", error: "此瀏覽器無法儲存偏好設定。重新載入頁面前，可選服務將維持關閉。"
  },
  ja: {
    title: "プライバシー設定", intro: "このサイトで実行する任意サービスを目的ごとに選択できます。必須の保存領域は常に有効です。",
    banner: "このサイトでは必須の保存領域を使用します。任意サービスは目的ごとに許可または拒否できます。", manage: "プライバシー設定",
    essential: "必須", essentialInfo: "サイトの基本機能に必要なため、常に有効です。",
    preferences: "設定", preferencesInfo: "言語や表示などの選択を保存します。",
    analytics: "アクセス解析", analyticsInfo: "サイトの利用状況を測定し、内容や性能を改善します。",
    targetedAds: "ターゲティング広告", targetedAdsInfo: "サービス間で広告をパーソナライズまたは測定します。",
    saleShare: "個人情報の販売または共有", saleShareInfo: "個人情報を販売または共有する可能性のあるサービスを許可します。",
    alwaysOn: "常に有効", gpc: "Global Privacy Control の信号が有効です。有効な間は販売、共有、ターゲティング広告サービスを停止し、保存済みの目的別設定は保持します。",
    acceptAll: "すべて許可", rejectAll: "任意項目をすべて拒否", customize: "目的ごとに選択", save: "選択を保存", close: "閉じる",
    noServices: "任意サービスは設定されていません。任意の解析と追跡スクリプトは動作しません。", serviceList: "このサイトで使用するサービス", noCategoryServices: "この目的のサービスは設定されていません。", analyticsNotConfigured: "解析プロバイダーは設定されていません。解析スクリプトは動作しません。", preferenceStorageTitle: "プライバシー選択の保存", firstParty: "このサイト", preferenceStoragePurpose: "ページを開くたびにバナーが表示されないよう、プライバシー選択を保存します。", storageLabel: "保存方法", noScript: "JavaScript が無効です。任意サービスは無効のままで、サイトの必須機能は利用できます。",
    saved: "プライバシー設定を保存しました。", updated: "設定を更新しました。", error: "このブラウザーでは設定を保存できません。ページを再読み込みするまで任意サービスは無効です。"
  }
};

export const tocMessages = {
  en: { title: "On this page", top: "Back to top" },
  "zh-CN": { title: "本页目录", top: "返回顶部" },
  "zh-TW": { title: "本頁目錄", top: "返回頂部" },
  ja: { title: "目次", top: "ページの先頭へ" }
};

export const dataSaverMessages = {
  en: { dataSaverManualLoad: "Load media", mediaDeferred: "Media is not loaded in data saver mode", mediaFailed: "This media could not be loaded", mediaRetry: "Retry", loadFullVersion: "Load full version", loadingFallbackTitle: "Still loading?", loadingFallbackMessage: "This page is taking longer than expected.", tryDataSaver: "Open text-first version" },
  "zh-CN": { dataSaverManualLoad: "加载媒体", mediaDeferred: "省流模式暂未加载媒体", mediaFailed: "媒体加载失败", mediaRetry: "重试", loadFullVersion: "加载完整版", loadingFallbackTitle: "页面还在加载吗？", loadingFallbackMessage: "页面加载时间超出预期。", tryDataSaver: "打开文字优先版本" },
  "zh-TW": { dataSaverManualLoad: "載入媒體", mediaDeferred: "省流模式暫未載入媒體", mediaFailed: "媒體載入失敗", mediaRetry: "重試", loadFullVersion: "載入完整版", loadingFallbackTitle: "頁面仍在載入嗎？", loadingFallbackMessage: "頁面載入時間超出預期。", tryDataSaver: "開啟文字優先版本" },
  ja: { dataSaverManualLoad: "メディアを読み込む", mediaDeferred: "データ節約モードではメディアを読み込みません", mediaFailed: "メディアを読み込めませんでした", mediaRetry: "再試行", loadFullVersion: "完全版を読み込む", loadingFallbackTitle: "まだ読み込み中ですか？", loadingFallbackMessage: "ページの読み込みに時間がかかっています。", tryDataSaver: "テキスト優先版を開く" }
};

export function pluginMessages(source, language) {
  return source[localeFamily(language)] || source.en;
}
