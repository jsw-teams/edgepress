import { duplicateMarkdownNode, getMarkdownNodes, replaceMarkdownNode } from "./markdown.js";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const clone = (value) => value === undefined ? undefined : structuredClone(value);
const ICON_NAMES = new Set(["adjustments-horizontal","align-left","arrow-back-up","arrow-down","arrow-forward-up","arrow-up","article","box","circle-check","code","columns","components","copy","device-desktop","device-mobile","device-tablet","file-text","forms","heading","layout-grid","layout-navbar","layout-sidebar-left-expand","link","list","news","photo","player-pause","player-play","pointer","plus","quote","search","stack-2","table","trash","video","volume","x"]);
function iconNode(name) {
  if (!ICON_NAMES.has(name)) throw new Error(`Unknown Tabler icon: ${name}`);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "icon"); svg.setAttribute("aria-hidden", "true"); svg.setAttribute("focusable", "false");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use"); use.setAttribute("href", `/_edgepress/icons.svg#${name}`); svg.append(use);
  return svg;
}
function setIconLabel(button, name, label) { button.replaceChildren(iconNode(name), document.createTextNode(` ${label}`)); }

const words = {
  en: { choosePage:"Choose page",newPage:"New page",undo:"Undo",redo:"Redo",saved:"Saved",saving:"Saving",unsaved:"Unsaved",save:"Save",preview:"Preview",build:"Build",pages:"Pages",layers:"Layers",assets:"Assets",components:"Components",searchPages:"Search pages",sitePages:"Site pages",add:"Add",elementTree:"Element tree",addElement:"Add element",searchElements:"Search elements",siteAssets:"Site assets",searchAssets:"Search assets",reusableComponents:"Reusable components",componentsHint:"Save an element group to reuse it on another page.",saveAsComponent:"Save selection as component",visual:"Visual",desktop:"Desktop",tablet:"Tablet",mobile:"Mobile",motion:"Motion",markdownContent:"Markdown content",markdownHint:"Changes are rendered in the preview as you type.",close:"Close",timeline:"Animation timeline",timelineHint:"Scrub the playhead to preview the selected animation.",reverse:"Reverse",play:"Play",pause:"Pause",timelineLabels:"Timeline labels",addLabel:"Add label",nestedTimelines:"Nested timelines",addNestedTimeline:"Add nested timeline",offset:"Offset (ms)",conflict:"Conflict",replace:"Replace",composite:"Additive",pauseOther:"Pause other",ignoreNew:"Ignore new",labelName:"Label",milliseconds:"Time (ms)",curveEditor:"Cubic Bézier curve",curvePreview:"Cubic Bézier preview",springSettings:"Spring settings",x1:"X1",y1:"Y1",x2:"X2",y2:"Y2",mass:"Mass",stiffness:"Stiffness",damping:"Damping",velocity:"Velocity",selectedElement:"Selected element",nothingSelected:"Nothing selected",properties:"Properties",interactions:"Interactions",insert:"Insert",chooseElement:"Choose an element",searchElementTypes:"Search element types",commands:"Commands",searchCommands:"Search commands",create:"Create",pageTitle:"Page title",cancel:"Cancel",createPage:"Create page",selectPage:"Select a page to start",markdown:"Markdown",content:"Content",layout:"Layout",size:"Size",style:"Style",responsive:"Responsive",advanced:"Advanced settings",delete:"Delete element",duplicate:"Duplicate",name:"Name",text:"Text",url:"URL",alternativeText:"Alternative text",width:"Width",height:"Height",maxWidth:"Max width",display:"Display",gap:"Gap",padding:"Padding",color:"Text color",background:"Background",radius:"Corner radius",level:"Heading level",source:"Source",openInteraction:"Add interaction",addEvent:"Add event",trigger:"Trigger",action:"Action",target:"Target",condition:"Condition",addCondition:"Add condition",addAction:"Add action",remove:"Remove",componentName:"Component name",componentSaved:"Component saved",empty:"Nothing here yet.",type:"Type",duration:"Duration (ms)",easing:"Easing",addTrack:"Add track",addKeyframe:"Add keyframe",keyframePosition:"Position (%)",property:"Property",value:"Value",state:"State",desktopOverride:"Desktop",mobileOverride:"Mobile",tabletOverride:"Tablet",elements:{container:"Container",section:"Section",heading:"Heading",text:"Text",link:"Link",button:"Button",image:"Image",video:"Video",audio:"Audio",list:"List",item:"List item",divider:"Divider",spacer:"Spacer",input:"Input",textarea:"Text area",select:"Select",option:"Option",custom:"Custom element",component:"Component instance"},descriptions:{container:"Group and position elements",section:"Semantic page section",heading:"Heading text",text:"Paragraph text",link:"Text link",button:"Action or link",image:"Image media",video:"Video media",audio:"Audio media",list:"List of items",item:"One list item",divider:"Visual separator",spacer:"Flexible blank space",input:"Single-line input",textarea:"Multi-line input",select:"Choice input",option:"One choice",custom:"Safe custom tag",component:"Reusable element group"},triggers:{click:"Click",dblclick:"Double-click",hover:"Pointer enters",leave:"Pointer leaves",focus:"Focus",blur:"Focus leaves",input:"Input changes",change:"Value changes",submit:"Form submits",keydown:"Key pressed",load:"Page loads",enterView:"Enters view",leaveView:"Leaves view",scroll:"Scroll progress",custom:"Custom event"},actions:{show:"Show",hide:"Hide",toggleVisibility:"Toggle visibility",setState:"Set state",toggleState:"Toggle state",setText:"Set text",setStyle:"Set styles",focus:"Focus",scrollTo:"Scroll to",playAnimation:"Play animation",pauseAnimation:"Pause animation",reverseAnimation:"Reverse animation",dispatch:"Dispatch event",navigate:"Navigate",submit:"Submit form"}},
  "zh-CN": { choosePage:"选择页面",newPage:"新建页面",undo:"撤销",redo:"重做",saved:"已保存",saving:"保存中",unsaved:"未保存",save:"保存",preview:"预览",build:"构建",pages:"页面",layers:"图层",assets:"资源",components:"组件",searchPages:"搜索页面",sitePages:"站点页面",add:"添加",elementTree:"元素树",addElement:"添加元素",searchElements:"搜索元素",siteAssets:"站点资源",searchAssets:"搜索资源",reusableComponents:"可复用组件",componentsHint:"保存元素组合，以便在其他页面复用。",saveAsComponent:"将选中内容保存为组件",visual:"画布",desktop:"桌面",tablet:"平板",mobile:"手机",motion:"动画",markdownContent:"Markdown 内容",markdownHint:"编辑时预览会同步更新。",close:"关闭",timeline:"动画时间轴",timelineHint:"拖动播放头预览选中的动画。",reverse:"反向播放",play:"播放",pause:"暂停",timelineLabels:"时间轴标记",addLabel:"添加标记",nestedTimelines:"嵌套时间轴",addNestedTimeline:"添加嵌套时间轴",offset:"偏移（毫秒）",conflict:"属性冲突",replace:"替换",composite:"叠加",pauseOther:"暂停其他动画",ignoreNew:"忽略新动画",labelName:"标记名称",milliseconds:"时间（毫秒）",curveEditor:"三次贝塞尔曲线",curvePreview:"三次贝塞尔曲线预览",springSettings:"弹簧参数",x1:"X1",y1:"Y1",x2:"X2",y2:"Y2",mass:"质量",stiffness:"刚度",damping:"阻尼",velocity:"初速度",selectedElement:"选中元素",nothingSelected:"尚未选择元素",properties:"属性",interactions:"交互",insert:"插入",chooseElement:"选择元素",searchElementTypes:"搜索元素类型",commands:"命令",searchCommands:"搜索命令",create:"创建",pageTitle:"页面标题",cancel:"取消",createPage:"创建页面",selectPage:"选择一个页面开始编辑",markdown:"Markdown",content:"内容",layout:"布局",size:"尺寸",style:"样式",responsive:"响应式",advanced:"高级设置",delete:"删除元素",duplicate:"复制",name:"名称",text:"文本",url:"链接地址",alternativeText:"替代文字",width:"宽度",height:"高度",maxWidth:"最大宽度",display:"布局模式",gap:"间距",padding:"内边距",color:"文字颜色",background:"背景色",radius:"圆角",level:"标题级别",source:"资源地址",openInteraction:"配置交互",addEvent:"添加事件",trigger:"触发条件",action:"动作",target:"操作目标",condition:"条件",addCondition:"添加条件",addAction:"添加动作",remove:"移除",componentName:"组件名称",componentSaved:"组件已保存",empty:"暂无内容。",type:"类型",duration:"时长（毫秒）",easing:"缓动",addTrack:"添加轨道",addKeyframe:"添加关键帧",keyframePosition:"位置（%）",property:"属性",value:"值",state:"状态",desktopOverride:"桌面",mobileOverride:"手机",tabletOverride:"平板",elements:{container:"容器",section:"区段",heading:"标题",text:"文本",link:"链接",button:"按钮",image:"图片",video:"视频",audio:"音频",list:"列表",item:"列表项",divider:"分隔线",spacer:"留白",input:"输入框",textarea:"多行输入",select:"选择器",option:"选项",custom:"自定义元素",component:"组件实例"},descriptions:{container:"组合及排列元素",section:"语义区段",heading:"标题文本",text:"段落文本",link:"文字链接",button:"操作或链接",image:"图片媒体",video:"视频媒体",audio:"音频媒体",list:"列表容器",item:"单个列表项",divider:"视觉分隔线",spacer:"弹性留白",input:"单行输入",textarea:"多行输入",select:"选择输入",option:"单个选项",custom:"安全的自定义标签",component:"可复用元素组合"},triggers:{click:"点击",dblclick:"双击",hover:"指针进入",leave:"指针离开",focus:"获得焦点",blur:"失去焦点",input:"输入变化",change:"值变化",submit:"提交表单",keydown:"按键",load:"页面加载",enterView:"进入视口",leaveView:"离开视口",scroll:"滚动进度",custom:"自定义事件"},actions:{show:"显示",hide:"隐藏",toggleVisibility:"切换显示",setState:"设置状态",toggleState:"切换状态",setText:"更新文本",setStyle:"更新样式",focus:"聚焦",scrollTo:"滚动到元素",playAnimation:"播放动画",pauseAnimation:"暂停动画",reverseAnimation:"反向播放动画",dispatch:"触发事件",navigate:"跳转",submit:"提交表单"}},
  "zh-TW": { choosePage:"選擇頁面",newPage:"新增頁面",undo:"復原",redo:"重做",saved:"已儲存",saving:"儲存中",unsaved:"未儲存",save:"儲存",preview:"預覽",build:"建置",pages:"頁面",layers:"圖層",assets:"資源",components:"元件",searchPages:"搜尋頁面",sitePages:"網站頁面",add:"新增",elementTree:"元素樹",addElement:"新增元素",searchElements:"搜尋元素",siteAssets:"網站資源",searchAssets:"搜尋資源",reusableComponents:"可重用元件",componentsHint:"儲存元素組合，以便在其他頁面重用。",saveAsComponent:"將選取內容儲存為元件",visual:"畫布",desktop:"桌面",tablet:"平板",mobile:"手機",motion:"動畫",markdownContent:"Markdown 內容",markdownHint:"編輯時預覽會同步更新。",close:"關閉",timeline:"動畫時間軸",timelineHint:"拖曳播放頭預覽選取的動畫。",reverse:"反向播放",play:"播放",pause:"暫停",timelineLabels:"時間軸標記",addLabel:"新增標記",nestedTimelines:"巢狀時間軸",addNestedTimeline:"新增巢狀時間軸",offset:"偏移（毫秒）",conflict:"屬性衝突",replace:"取代",composite:"疊加",pauseOther:"暫停其他動畫",ignoreNew:"忽略新動畫",labelName:"標記名稱",milliseconds:"時間（毫秒）",curveEditor:"三次貝茲曲線",curvePreview:"三次貝茲曲線預覽",springSettings:"彈簧參數",x1:"X1",y1:"Y1",x2:"X2",y2:"Y2",mass:"質量",stiffness:"剛度",damping:"阻尼",velocity:"初速度",selectedElement:"選取元素",nothingSelected:"尚未選取元素",properties:"屬性",interactions:"互動",insert:"插入",chooseElement:"選擇元素",searchElementTypes:"搜尋元素類型",commands:"命令",searchCommands:"搜尋命令",create:"建立",pageTitle:"頁面標題",cancel:"取消",createPage:"建立頁面",selectPage:"選擇頁面開始編輯",markdown:"Markdown",content:"內容",layout:"版面",size:"尺寸",style:"樣式",responsive:"響應式",advanced:"進階設定",delete:"刪除元素",duplicate:"複製",name:"名稱",text:"文字",url:"連結網址",alternativeText:"替代文字",width:"寬度",height:"高度",maxWidth:"最大寬度",display:"版面模式",gap:"間距",padding:"內距",color:"文字顏色",background:"背景色",radius:"圓角",level:"標題層級",source:"資源網址",openInteraction:"設定互動",addEvent:"新增事件",trigger:"觸發條件",action:"動作",target:"操作目標",condition:"條件",addCondition:"新增條件",addAction:"新增動作",remove:"移除",componentName:"元件名稱",componentSaved:"元件已儲存",empty:"目前沒有內容。",type:"類型",duration:"時間（毫秒）",easing:"緩動",addTrack:"新增軌道",addKeyframe:"新增關鍵影格",keyframePosition:"位置（%）",property:"屬性",value:"值",state:"狀態",desktopOverride:"桌面",mobileOverride:"手機",tabletOverride:"平板",elements:{container:"容器",section:"區段",heading:"標題",text:"文字",link:"連結",button:"按鈕",image:"圖片",video:"影片",audio:"音訊",list:"清單",item:"清單項目",divider:"分隔線",spacer:"留白",input:"輸入框",textarea:"多行輸入",select:"選擇器",option:"選項",custom:"自訂元素",component:"元件實例"},descriptions:{container:"組合與排列元素",section:"語意區段",heading:"標題文字",text:"段落文字",link:"文字連結",button:"操作或連結",image:"圖片媒體",video:"影片媒體",audio:"音訊媒體",list:"清單容器",item:"單一清單項目",divider:"視覺分隔線",spacer:"彈性留白",input:"單行輸入",textarea:"多行輸入",select:"選擇輸入",option:"單一選項",custom:"安全的自訂標籤",component:"可重用元素組合"},triggers:{click:"點擊",dblclick:"雙擊",hover:"指標進入",leave:"指標離開",focus:"取得焦點",blur:"失去焦點",input:"輸入變更",change:"值變更",submit:"提交表單",keydown:"按鍵",load:"頁面載入",enterView:"進入視窗",leaveView:"離開視窗",scroll:"捲動進度",custom:"自訂事件"},actions:{show:"顯示",hide:"隱藏",toggleVisibility:"切換顯示",setState:"設定狀態",toggleState:"切換狀態",setText:"更新文字",setStyle:"更新樣式",focus:"聚焦",scrollTo:"捲動至元素",playAnimation:"播放動畫",pauseAnimation:"暫停動畫",reverseAnimation:"反向播放動畫",dispatch:"觸發事件",navigate:"跳轉",submit:"提交表單"}}
};

Object.assign(words.en, { edit:"Edit", moveUp:"Move up", moveDown:"Move down", siteSettingsHint:"Choose a page or edit its Markdown, design elements, and interactions.", elementHasNoText:"This element has no editable text content.", automatic:"Automatic", horizontal:"Horizontal", vertical:"Vertical", styleJson:"CSS properties (JSON)", interactionHint:"Choose a trigger, conditions, and one or more actions. Targets can be this element, an ID, or a selector.", event:"Event", key:"Key", conditionValue:"state equals open", removeEvent:"Remove event", animationHint:"Create a timeline and add tracks for any CSS property.", addAnimation:"Create animation", animationSettings:"Animation settings", speed:"Speed", scrub:"Scroll follow", direct:"Direct", smooth:"Smooth", tracks:"Tracks", track:"Track", removeKeyframe:"Remove keyframe", removeTrack:"Remove track", playback:"Playback", repeat:"Repeat", direction:"Direction", newHeading:"New heading", newText:"New text", newLink:"New link", newButton:"New button", newItem:"New item", newOption:"New option", rendering:"Rendering preview…", discardChanges:"Discard unsaved changes?", building:"Building…", built:"Built", animationError:"Animation could not be played." });
Object.assign(words["zh-CN"], { edit:"编辑", moveUp:"上移", moveDown:"下移", siteSettingsHint:"可选择页面，或编辑 Markdown、可视化元素和交互。", elementHasNoText:"此元素没有可直接编辑的文字内容。", automatic:"自动", horizontal:"横向", vertical:"纵向", styleJson:"CSS 属性（JSON）", interactionHint:"选择触发条件、判断条件及一个或多个动作。目标可以是当前元素、ID 或 CSS 选择器。", event:"事件", key:"按键", conditionValue:"状态等于 open", removeEvent:"删除事件", animationHint:"创建时间轴并为 CSS 属性添加轨道。", addAnimation:"创建动画", animationSettings:"动画设置", speed:"速度", scrub:"滚动跟随", direct:"直接映射", smooth:"平滑跟随", tracks:"轨道", track:"轨道", removeKeyframe:"删除关键帧", removeTrack:"删除轨道", playback:"播放设置", repeat:"循环", direction:"播放方向", newHeading:"新标题", newText:"新文本", newLink:"新链接", newButton:"新按钮", newItem:"新列表项", newOption:"新选项", rendering:"正在更新预览…", discardChanges:"放弃尚未保存的修改？", building:"正在构建…", built:"构建完成", animationError:"动画无法播放。" });
Object.assign(words["zh-TW"], { edit:"編輯", moveUp:"上移", moveDown:"下移", siteSettingsHint:"可選擇頁面，或編輯 Markdown、視覺元素與互動。", elementHasNoText:"此元素沒有可直接編輯的文字內容。", automatic:"自動", horizontal:"水平", vertical:"垂直", styleJson:"CSS 屬性（JSON）", interactionHint:"選擇觸發條件、判斷條件與一或多個動作。目標可以是目前元素、ID 或 CSS 選擇器。", event:"事件", key:"按鍵", conditionValue:"狀態等於 open", removeEvent:"刪除事件", animationHint:"建立時間軸，並為 CSS 屬性新增軌道。", addAnimation:"建立動畫", animationSettings:"動畫設定", speed:"速度", scrub:"捲動跟隨", direct:"直接對應", smooth:"平滑跟隨", tracks:"軌道", track:"軌道", removeKeyframe:"刪除關鍵影格", removeTrack:"刪除軌道", playback:"播放設定", repeat:"循環", direction:"播放方向", newHeading:"新標題", newText:"新文字", newLink:"新連結", newButton:"新按鈕", newItem:"新清單項目", newOption:"新選項", rendering:"正在更新預覽…", discardChanges:"放棄尚未儲存的變更？", building:"正在建置…", built:"建置完成", animationError:"動畫無法播放。" });

Object.assign(words.en, { flowDirection:"Flow direction", wrap:"Wrap", alignItems:"Align items", justifyContent:"Distribute items", columns:"Grid columns", rows:"Grid rows", position:"Position", minWidth:"Min width", minHeight:"Min height", maxHeight:"Max height", margin:"Margin", objectFit:"Image fit", objectPosition:"Image position", fontSize:"Font size", fontWeight:"Font weight", lineHeight:"Line height", letterSpacing:"Letter spacing", statesJson:"Element states (JSON)", bindingsJson:"Data bindings (JSON)", parametersJson:"Component parameters (JSON)", dataPath:"Data path", eventValueHint:"Use {{event.value}} or {{input:#search}}", upload:"Upload asset", uploading:"Uploading…", actions:{...words.en.actions,setData:"Update bound data",filter:"Filter children",sort:"Sort children"} });
Object.assign(words["zh-CN"], { flowDirection:"排列方向", wrap:"自动换行", alignItems:"交叉轴对齐", justifyContent:"主轴分布", columns:"网格列", rows:"网格行", position:"定位方式", minWidth:"最小宽度", minHeight:"最小高度", maxHeight:"最大高度", margin:"外边距", objectFit:"图片适应", objectPosition:"图片位置", fontSize:"字号", fontWeight:"字重", lineHeight:"行高", letterSpacing:"字间距", statesJson:"元素状态（JSON）", bindingsJson:"数据绑定（JSON）", parametersJson:"组件参数（JSON）", dataPath:"数据路径", eventValueHint:"可使用 {{event.value}} 或 {{input:#search}}", upload:"上传资源", uploading:"正在上传…", actions:{...words["zh-CN"].actions,setData:"更新绑定数据",filter:"筛选子元素",sort:"排序子元素"} });
Object.assign(words["zh-TW"], { flowDirection:"排列方向", wrap:"自動換行", alignItems:"交錯軸對齊", justifyContent:"主軸分佈", columns:"網格欄", rows:"網格列", position:"定位方式", minWidth:"最小寬度", minHeight:"最小高度", maxHeight:"最大高度", margin:"外距", objectFit:"圖片適應", objectPosition:"圖片位置", fontSize:"字級", fontWeight:"字重", lineHeight:"行高", letterSpacing:"字距", statesJson:"元素狀態（JSON）", bindingsJson:"資料繫結（JSON）", parametersJson:"元件參數（JSON）", dataPath:"資料路徑", eventValueHint:"可使用 {{event.value}} 或 {{input:#search}}", upload:"上傳資源", uploading:"正在上傳…", actions:{...words["zh-TW"].actions,setData:"更新繫結資料",filter:"篩選子元素",sort:"排序子元素"} });
Object.assign(words.en, { start:"Start (ms)", fieldName:"Field", eventName:"Event name", operator:"Operator", mode:"Run mode", query:"Query", attributeName:"Attribute name", thenActions:"After this action (JSON)", actions:{...words.en.actions,setAttribute:"Set attribute",module:"Call trusted module",group:"Action group",branch:"Condition branch",delay:"Wait"} });
Object.assign(words["zh-CN"], { start:"开始时间（毫秒）", fieldName:"字段", eventName:"事件名称", operator:"比较方式", mode:"执行方式", query:"查询条件", attributeName:"属性名称", thenActions:"完成后执行（JSON）", actions:{...words["zh-CN"].actions,setAttribute:"设置属性",module:"调用可信模块",group:"动作组",branch:"条件分支",delay:"等待"} });
Object.assign(words["zh-TW"], { start:"開始時間（毫秒）", fieldName:"欄位", eventName:"事件名稱", operator:"比較方式", mode:"執行方式", query:"搜尋條件", attributeName:"屬性名稱", thenActions:"完成後執行（JSON）", actions:{...words["zh-TW"].actions,setAttribute:"設定屬性",module:"呼叫可信模組",group:"動作群組",branch:"條件分支",delay:"等待"} });
Object.assign(words.en, { tocPluginInactiveHint:"Turning this on also enables the site TOC plugin.", tocPluginEnabling:"Enabling the table of contents…", tocPluginEnabled:"Table of contents enabled", tocPluginEnableFailed:"Could not enable the table of contents." });
Object.assign(words["zh-CN"], { tocPluginInactiveHint:"开启此项时会一并启用站点目录插件。", tocPluginEnabling:"正在启用目录导航…", tocPluginEnabled:"目录导航已启用", tocPluginEnableFailed:"无法启用目录导航。" });
Object.assign(words["zh-TW"], { tocPluginInactiveHint:"開啟此項時會一併啟用網站目錄外掛。", tocPluginEnabling:"正在啟用目錄導覽…", tocPluginEnabled:"目錄導覽已啟用", tocPluginEnableFailed:"無法啟用目錄導覽。" });
Object.assign(words.en, { markdownSource:"Markdown source", markdownElementHint:"This rendered block is selected on the canvas. Edit its Markdown here, then save and reopen it as usual.", markdownDesignHint:"Markdown content supports text editing here. Add an element block to configure layout, states, interactions, or animation.", motionPresets:"Motion examples", motionPresetsHint:"Preview a small example, then apply it to the selected element.", presetFade:"Fade and rise", presetScale:"Soft scale", presetSlide:"Slide in", previewMotion:"Preview", applyMotion:"Apply", advancedTimeline:"Advanced timeline settings", motionTrigger:"Play when", motionDuration:"Duration", deleteSelected:"Delete selected element", insertHint:"Select an element on the canvas or in the layer list to edit it." });
Object.assign(words["zh-CN"], { markdownSource:"Markdown 源内容", markdownElementHint:"已选中画布中的这段内容。可在此修改 Markdown，之后照常保存并再次打开编辑。", markdownDesignHint:"Markdown 内容可在此编辑文字。需要布局、状态、交互或动画时，请添加元素块。", motionPresets:"动画示例", motionPresetsHint:"先预览小样，再将效果应用到选中元素。", presetFade:"淡入上移", presetScale:"柔和缩放", presetSlide:"侧边进入", previewMotion:"预览", applyMotion:"应用", advancedTimeline:"高级时间轴设置", motionTrigger:"播放时机", motionDuration:"动画时长", deleteSelected:"删除选中元素", insertHint:"在画布或图层列表中选中元素即可编辑。" });
Object.assign(words["zh-TW"], { markdownSource:"Markdown 原始內容", markdownElementHint:"已選取畫布中的這段內容。可在此修改 Markdown，之後照常儲存並再次開啟編輯。", markdownDesignHint:"Markdown 內容可在此編輯文字。需要版面、狀態、互動或動畫時，請新增元素區塊。", motionPresets:"動畫範例", motionPresetsHint:"先預覽小樣，再將效果套用至選取元素。", presetFade:"淡入上移", presetScale:"柔和縮放", presetSlide:"側邊進入", previewMotion:"預覽", applyMotion:"套用", advancedTimeline:"進階時間軸設定", motionTrigger:"播放時機", motionDuration:"動畫時間", deleteSelected:"刪除選取元素", insertHint:"在畫布或圖層清單中選取元素即可編輯。" });

Object.assign(words.en, { siteSettings:"Site settings", sitePlugins:"Site plugins", pluginSettingsHint:"These settings apply to the static site and stay outside the page element tree.", pluginSearch:"Search", pluginSearchHint:"Build a static index and on-demand search interface.", pluginSearchLimit:"Maximum results", pluginConsent:"Privacy choices", pluginConsentHint:"Optional services stay off until a purpose is selected. Vendor scripts remain in site configuration.", pluginConsentVersion:"Preference version", pluginConsentExpiry:"Preference expiry (days)", pluginConsentBanner:"Show choices banner", pluginConsentBannerHint:"Visitors can always reopen settings from the footer.", pluginToc:"Table of contents", pluginTocHint:"Enable the plugin globally; authors opt in per article.", pluginTocArticle:"Show in this article", pluginTocArticleHint:"This updates Markdown frontmatter, not page elements.", pageSettings:"Page settings", enableTocPluginFirst:"Enable the TOC plugin in site settings first.", pluginDataSaver:"Data saver", pluginDataSaverHint:"Keep text and navigation available while media waits to load.", pluginDataSaverMode:"Default behavior", modeAuto:"Automatic", modeLow:"Low data", modeNormal:"Full mode", savePlugins:"Save site settings", savingPlugins:"Saving site settings…", pluginsSaved:"Site settings saved", pluginsError:"Could not save settings." });
Object.assign(words["zh-CN"], { siteSettings:"站点设置", sitePlugins:"站点插件", pluginSettingsHint:"这些设置应用于静态站点，不会进入页面元素树。", pluginSearch:"站内搜索", pluginSearchHint:"生成静态索引，并按需加载搜索界面。", pluginSearchLimit:"最多显示结果", pluginConsent:"隐私选择", pluginConsentHint:"选择用途前保持可选服务关闭；供应商脚本仍在站点配置中管理。", pluginConsentVersion:"偏好版本", pluginConsentExpiry:"偏好有效期（天）", pluginConsentBanner:"显示选择横幅", pluginConsentBannerHint:"访客可以随时从页脚重新打开设置。", pluginToc:"目录导航", pluginTocHint:"启用插件后，由作者逐篇开启。", pluginTocArticle:"在本文显示目录", pluginTocArticleHint:"此选项写入 Markdown frontmatter，不会成为页面元素。", pageSettings:"页面设置", enableTocPluginFirst:"请先在站点插件中启用目录导航。", pluginDataSaver:"省流模式", pluginDataSaverHint:"保留正文和导航，将媒体请求延迟到需要时。", pluginDataSaverMode:"默认行为", modeAuto:"自动", modeLow:"省流优先", modeNormal:"完整模式", savePlugins:"保存站点设置", savingPlugins:"正在保存站点设置…", pluginsSaved:"站点设置已保存", pluginsError:"无法保存设置。" });
Object.assign(words["zh-TW"], { siteSettings:"網站設定", sitePlugins:"網站外掛", pluginSettingsHint:"這些設定套用於靜態網站，不會寫入頁面元素樹。", pluginSearch:"站內搜尋", pluginSearchHint:"產生靜態索引，並依需要載入搜尋介面。", pluginSearchLimit:"最多顯示結果", pluginConsent:"隱私選擇", pluginConsentHint:"選擇用途前維持可選服務關閉；供應商指令碼仍在網站設定中管理。", pluginConsentVersion:"偏好版本", pluginConsentExpiry:"偏好有效期（天）", pluginConsentBanner:"顯示選擇橫幅", pluginConsentBannerHint:"訪客可隨時從頁尾重新開啟設定。", pluginToc:"目錄導覽", pluginTocHint:"啟用外掛後，由作者逐篇開啟。", pluginTocArticle:"在本文顯示目錄", pluginTocArticleHint:"此選項寫入 Markdown frontmatter，不會成為頁面元素。", pageSettings:"頁面設定", enableTocPluginFirst:"請先在網站外掛中啟用目錄導覽。", pluginDataSaver:"省流模式", pluginDataSaverHint:"保留內文與導覽，並將媒體請求延遲至需要時。", pluginDataSaverMode:"預設行為", modeAuto:"自動", modeLow:"省流優先", modeNormal:"完整模式", savePlugins:"儲存網站設定", savingPlugins:"正在儲存網站設定…", pluginsSaved:"網站設定已儲存", pluginsError:"無法儲存設定。" });
words.ja = { siteSettings:"サイト設定", sitePlugins:"サイトプラグイン", pluginSettingsHint:"これらの設定は静的サイトに適用され、ページ要素ツリーには入りません。", pluginSearch:"サイト内検索", pluginSearchHint:"静的インデックスを作成し、検索画面を必要時に読み込みます。", pluginSearchLimit:"表示する最大件数", pluginConsent:"プライバシー設定", pluginConsentHint:"目的が選択されるまで任意サービスは無効です。外部スクリプトはサイト設定で管理します。", pluginConsentVersion:"設定のバージョン", pluginConsentExpiry:"設定の有効期間（日）", pluginConsentBanner:"選択バナーを表示", pluginConsentBannerHint:"フッターからいつでも設定を開き直せます。", pluginToc:"目次", pluginTocHint:"プラグインを有効にし、記事ごとに執筆者が表示を選びます。", pluginTocArticle:"この記事に目次を表示", pluginTocArticleHint:"Markdown の frontmatter を更新します。ページ要素にはなりません。", pageSettings:"ページ設定", enableTocPluginFirst:"サイトプラグインで目次を先に有効にしてください。", pluginDataSaver:"データ節約", pluginDataSaverHint:"本文とナビゲーションを残し、必要になるまでメディアの読み込みを遅らせます。", pluginDataSaverMode:"初期動作", modeAuto:"自動", modeLow:"データ節約", modeNormal:"通常表示", savePlugins:"サイト設定を保存", savingPlugins:"サイト設定を保存中…", pluginsSaved:"サイト設定を保存しました", pluginsError:"設定を保存できませんでした。" };
Object.assign(words.ja, { tocPluginInactiveHint:"オンにするとサイト目次プラグインも有効になります。", tocPluginEnabling:"目次を有効にしています…", tocPluginEnabled:"目次を有効にしました", tocPluginEnableFailed:"目次を有効にできませんでした。" });
Object.assign(words.en, { pluginRss:"RSS feed", pluginRssHint:"Generate RSS files and show feed links when a public site URL is configured.", pluginSitemap:"Sitemap", pluginSitemapHint:"Generate sitemap.xml and show its link when a public site URL is configured." });
Object.assign(words["zh-CN"], { pluginRss:"RSS 订阅", pluginRssHint:"配置公开站点网址后，生成 RSS 文件并显示订阅链接。", pluginSitemap:"站点地图", pluginSitemapHint:"配置公开站点网址后，生成 sitemap.xml 并显示链接。" });
Object.assign(words["zh-TW"], { pluginRss:"RSS 訂閱", pluginRssHint:"設定公開網站網址後，產生 RSS 檔案並顯示訂閱連結。", pluginSitemap:"網站地圖", pluginSitemapHint:"設定公開網站網址後，產生 sitemap.xml 並顯示連結。" });
Object.assign(words.ja, { pluginRss:"RSS フィード", pluginRssHint:"公開サイト URL を設定すると RSS ファイルを生成し、リンクを表示します。", pluginSitemap:"サイトマップ", pluginSitemapHint:"公開サイト URL を設定すると sitemap.xml を生成し、リンクを表示します。" });

const state = { locale: "en", project: {}, pluginSettings: {}, docs: [], current: null, documentLoadId: 0, raw: "", blocks: null, markdownNodes: [], selected: null, task: "properties", viewport: "desktop", pane: "pagesPane", assets: [], components: [], dirty: false, previewMode: false, motionAdvanced: false, previewSeq: 0, draftTimer: 0, undo: [], redo: [], editBefore: null, multi: new Set(), draggedId: null };
const elementTypes = ["container","section","heading","text","link","button","image","video","audio","list","item","divider","spacer","input","textarea","select","option","custom","component"];
for (const locale of ["en","zh-CN","zh-TW"]) Object.assign(words[locale].triggers, { statechange: locale === "en" ? "State changes" : locale === "zh-CN" ? "状态变化" : "狀態變更" });
const actionTypes = ["show","hide","toggleVisibility","setState","toggleState","setText","setData","filter","sort","setStyle","setAttribute","focus","scrollTo","playAnimation","pauseAnimation","reverseAnimation","dispatch","navigate","submit","module","delay","group","branch"];

function t(key) { return words[state.locale]?.[key] ?? words.en[key] ?? key; }
function frontmatterBoolean(raw, key) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(String(raw));
  if (!match) return false;
  const escaped = String(key).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const value = match[1].match(new RegExp(`^\\s*${escaped}\\s*:\\s*(true|false)\\s*$`, "m"));
  return value?.[1] === "true";
}
function setFrontmatterBoolean(raw, key, value) {
  const source = String(raw);
  const property = `${key}: ${value ? "true" : "false"}`;
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(source);
  if (!match) return `---\n${property}\n---\n\n${source}`;
  const escaped = String(key).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const line = new RegExp(`^\\s*${escaped}\\s*:`, "m");
  const lines = match[1].split(/\r?\n/);
  const index = lines.findIndex((item) => line.test(item));
  if (index >= 0) lines[index] = property;
  else lines.push(property);
  return `---\n${lines.join("\n")}\n---${match[0].slice(match[0].lastIndexOf("---") + 3)}${source.slice(match[0].length)}`;
}
Object.assign(words.en, { interactionWorkspace:"Interaction builder", interactionWorkspaceHint:"Connect an event to conditions and actions across selected targets.", closeSettings:"Close settings", replaceImage:"Replace image", imagePreview:"Image preview", deletePage:"Delete page", deletePageConfirm:"Delete this page and its layout permanently?", pageDeleted:"Page deleted" });
Object.assign(words["zh-CN"], { interactionWorkspace:"交互编辑器", interactionWorkspaceHint:"将事件、判断条件和多个操作目标连接起来。", closeSettings:"关闭设置", replaceImage:"替换图片", imagePreview:"图片预览", deletePage:"删除页面", deletePageConfirm:"永久删除此页面及其布局？", pageDeleted:"页面已删除" });
Object.assign(words["zh-TW"], { interactionWorkspace:"互動編輯器", interactionWorkspaceHint:"連接事件、判斷條件與多個操作目標。", closeSettings:"關閉設定", replaceImage:"替換圖片", imagePreview:"圖片預覽", deletePage:"刪除頁面", deletePageConfirm:"永久刪除此頁面及其版面？", pageDeleted:"頁面已刪除" });

function applyTranslations() {
  document.documentElement.lang = state.locale;
  for (const node of $$('[data-i18n]')) node.textContent = t(node.dataset.i18n);
  for (const node of $$('[data-i18n-placeholder]')) node.placeholder = t(node.dataset.i18nPlaceholder);
  for (const node of $$('[data-i18n-aria]')) node.setAttribute("aria-label", t(node.dataset.i18nAria));
  for (const node of $$('[data-i18n-title]')) node.title = t(node.dataset.i18nTitle);
}
async function request(path, options = {}) {
  const response = await fetch(path, { cache: "no-store", ...options, headers: { ...(options.body ? { "Content-Type": "application/json" } : {}), ...(options.headers || {}) } });
  const value = response.headers.get("content-type")?.includes("json") ? await response.json() : null;
  if (!response.ok) throw new Error(value?.error || `Request failed (${response.status})`);
  return value;
}
function snapshot() { return { raw: state.raw, blocks: clone(state.blocks), selected: state.selected }; }
function currentSnapshot() { return JSON.stringify(snapshot()); }
function commitHistory(before) {
  if (!before || JSON.stringify(before) === currentSnapshot()) return;
  state.undo.push(before);
  if (state.undo.length > 100) state.undo.shift();
  state.redo = [];
  renderHistory();
}
function beginFieldEdit() { if (!state.editBefore) state.editBefore = snapshot(); }
function endFieldEdit() { if (state.editBefore) commitHistory(state.editBefore); state.editBefore = null; }
function mutate(action) {
  const before = snapshot();
  action();
  commitHistory(before);
  dirty();
  renderLayers();
  renderInspector();
  renderTimeline();
  if (state.task === "animation" && findNode(state.selected)?.node.animation) scheduleFrameSeek($("#timelineScrubber").value);
}
function dirty() {
  state.dirty = true;
  const status = $("#saveState");
  status.dataset.state = "dirty";
  status.textContent = t("unsaved");
  clearTimeout(state.draftTimer);
  state.draftTimer = setTimeout(pushDraft, 320);
}
function clean() {
  state.dirty = false;
  const status = $("#saveState");
  status.dataset.state = "";
  status.textContent = t("saved");
}
function makeId() { return `ep-${crypto.randomUUID?.() || Math.random().toString(36).slice(2, 12)}`; }
function currentElements() { return state.blocks?.elements || []; }
function ensureBlocks() { state.blocks ||= { version: 1, design: { breakpoints: { mobile: 640, tablet: 960 } }, elements: [] }; return state.blocks; }
function findElementNode(id, list = currentElements(), parent = null) {
  for (let index = 0; index < list.length; index++) {
    const node = list[index];
    if (node.id === id) return { node, parent: list, index, owner: parent };
    const result = findElementNode(id, Array.isArray(node.children) ? node.children : [], node);
    if (result) return result;
  }
  return null;
}
function findNode(id) {
  const element = findElementNode(id);
  if (element) return element;
  const index = state.markdownNodes.findIndex((node) => node.id === id);
  return index < 0 ? null : { node: state.markdownNodes[index], index, markdown: true };
}
function allNodes(list = currentElements(), out = []) { for (const node of list) { out.push(node); if (Array.isArray(node.children)) allNodes(node.children, out); } return out; }
function setText(el, value) { el.textContent = String(value ?? ""); }
function setSaveState(value, kind = "") { const el = $("#saveState"); el.textContent = value; el.dataset.state = kind; }
function routePath(route) { try { return new URL(route || "/", location.origin).pathname; } catch { return "/"; } }
function previewUrl(route, version = Date.now()) { return `${routePath(route)}?__edgepress_preview=1&v=${version}`; }
function renderHistory() {
  $("#undoButton").disabled = state.undo.length === 0;
  $("#redoButton").disabled = state.redo.length === 0;
}
function renderDocumentList(filter = "") {
  const list = $("#pageList");
  list.replaceChildren();
  const docs = state.docs.filter((doc) => `${doc.title} ${doc.file} ${doc.kind}`.toLowerCase().includes(filter.toLowerCase()));
  for (const doc of docs) {
    const row = document.createElement("div"); row.className = "page-row";
    const button = document.createElement("button");
    button.type = "button";
    button.className = `tree-item page-select${state.current?.file === doc.file ? " is-selected" : ""}`;
    button.dataset.file = doc.file;
    const icon = document.createElement("span"); icon.className = "tree-type"; icon.append(iconNode(doc.kind === "post" ? "news" : "file-text"));
    const label = document.createElement("span"); label.className = "tree-label"; label.textContent = doc.title;
    button.append(icon, label);
    const remove = document.createElement("button"); remove.type = "button"; remove.className = "page-delete"; remove.dataset.deletePage = doc.file; remove.append(iconNode("trash")); remove.title = t("deletePage"); remove.setAttribute("aria-label", t("deletePage") + ": " + doc.title);
    row.append(button, remove); list.append(row);
  }
  if (!docs.length) { const empty = document.createElement("p"); empty.className = "empty-note"; empty.textContent = t("empty"); list.append(empty); }
  const select = $("#documentSelect");
  const previous = state.current?.file;
  select.replaceChildren();
  for (const doc of state.docs) {
    const option = document.createElement("option"); option.value = doc.file; option.textContent = doc.title; option.selected = doc.file === previous; select.append(option);
  }
}
function renderLayers(filter = $("#layerSearch").value || "") {
  const list = $("#layerList");
  list.replaceChildren();
  const nodes = [];
  function visit(items, depth = 0) {
    for (const node of items) {
      const label = node.props?.text || node.props?.alt || node.props?.component || node.id;
      if (`${node.type} ${label} ${node.id}`.toLowerCase().includes(filter.toLowerCase())) nodes.push({ node, depth, label });
      if (Array.isArray(node.children)) visit(node.children, depth + 1);
    }
  }
  visit(currentElements());
  for (const node of state.markdownNodes) {
    const label = node.label || node.source;
    if (`markdown ${node.kind} ${label} ${node.source}`.toLowerCase().includes(filter.toLowerCase())) nodes.push({ node, depth: 0, label, markdown: true });
  }
  for (const { node, depth, label, markdown = false } of nodes) {
    const row = document.createElement("div");
    row.className = `tree-item${state.selected === node.id ? " is-selected" : ""}`;
    row.draggable = !markdown; row.dataset.id = node.id;
    const indent = document.createElement("span"); indent.className = "tree-indent"; indent.style.setProperty("--indent", `${Math.min(depth, 10) * 13}px`);
    const type = document.createElement("span"); type.className = "tree-type";
    const layerIcons = { container:"box",section:"layout-grid",heading:"heading",text:"align-left",link:"link",button:"pointer",image:"photo",video:"video",audio:"volume",list:"list",item:"list",option:"circle-check",input:"forms",textarea:"forms",select:"forms",component:"components",custom:"code",quote:"quote",code:"code",table:"table",search:"search",tabs:"layout-navbar",grid:"layout-grid",columns:"columns" };
    type.append(iconNode(markdown ? (node.kind === "heading" ? "heading" : "article") : (layerIcons[node.type] || "box")));
    const name = document.createElement("span"); name.className = "tree-label"; name.textContent = label; name.title = `${markdown ? `Markdown ${node.kind}` : node.type} (#${node.id})`;
    const actions = document.createElement("span"); actions.className = "tree-actions";
    if (!markdown) {
      const up = document.createElement("button"); up.type = "button"; up.dataset.move = "up"; up.dataset.id = node.id; up.append(iconNode("arrow-up")); up.title = t("moveUp"); up.setAttribute("aria-label", t("moveUp"));
      const down = document.createElement("button"); down.type = "button"; down.dataset.move = "down"; down.dataset.id = node.id; down.append(iconNode("arrow-down")); down.title = t("moveDown"); down.setAttribute("aria-label", t("moveDown"));
      actions.append(up, down);
    }
    const duplicate = document.createElement("button"); duplicate.type = "button"; duplicate.dataset.duplicate = node.id; duplicate.append(iconNode("copy")); duplicate.title = t("duplicate"); duplicate.setAttribute("aria-label", t("duplicate"));
    const remove = document.createElement("button"); remove.type = "button"; remove.dataset.delete = node.id; remove.append(iconNode("trash")); remove.title = t("delete"); remove.setAttribute("aria-label", t("delete"));
    actions.append(duplicate, remove);
    row.append(indent, type, name, actions); list.append(row);
  }
  if (!nodes.length) { const empty = document.createElement("p"); empty.className = "empty-note"; empty.textContent = t("empty"); list.append(empty); }
  renderHistory();
}
function renderAssets() {
  const list = $("#assetList");
  list.replaceChildren();
  const filter = $("#assetSearch").value.toLowerCase();
  for (const asset of state.assets.filter((item) => `${item.file} ${item.url}`.toLowerCase().includes(filter))) {
    const button = document.createElement("button"); button.type = "button"; button.className = "asset-item"; button.dataset.url = asset.url; button.dataset.file = asset.file;
    if (/\.(?:avif|gif|jpe?g|png|svg|webp)$/i.test(asset.file)) {
      const img = document.createElement("img"); img.src = asset.url; img.alt = ""; img.loading = "lazy"; img.width = 32; img.height = 32; img.style.objectFit = "cover"; img.style.borderRadius = "4px"; button.append(img);
    }
    const label = document.createElement("span"); label.textContent = asset.file; button.append(label); list.append(button);
  }
}
function renderComponents() {
  const list = $("#componentList"); list.replaceChildren();
  for (const component of state.components) {
    const button = document.createElement("button"); button.type = "button"; button.className = "tree-item"; button.dataset.component = component.name;
    const icon = document.createElement("span"); icon.className = "tree-type"; icon.append(iconNode("components"));
    const label = document.createElement("span"); label.className = "tree-label"; label.textContent = component.title;
    button.append(icon, label); list.append(button);
  }
  if (!state.components.length) { const empty = document.createElement("p"); empty.className = "empty-note"; empty.textContent = t("empty"); list.append(empty); }
}
function setPane(name) {
  state.pane = name;
  for (const panel of $$(".left-pane")) panel.hidden = panel.id !== name;
  for (const button of $$(".left-tabs [data-pane]")) { const active = button.dataset.pane === name; button.classList.toggle("is-active", active); button.classList.toggle("active", active); }
}
function setTask(name) {
  state.task = name;
  state.motionAdvanced = false;
  for (const button of $$(".task-tabs [data-task]")) { const active = button.dataset.task === name; button.classList.toggle("is-active", active); button.classList.toggle("active", active); }
  renderInspector();
  $("#timelineSettings").replaceChildren(); $("#timelineSettings").hidden = true; delete $("#timelineSettings").dataset.node;
  $("#timelineDock").hidden = true; $(".canvas-area").classList.remove("has-timeline");
  if (name === "interactions") requestAnimationFrame(() => $("#closeInteractionWorkspace").focus());
}
function selectionFromFrame(id) {
  state.selected = id || null; state.multi.clear();
  renderLayers(); renderInspector(); renderTimeline();
  if (state.task === "animation" && findNode(state.selected)?.node.animation) scheduleFrameSeek($("#timelineScrubber").value);
  if (id) $(".inspector").classList.add("is-open");
}
function field(labelText, value, onInput, options = {}) {
  const wrapper = document.createElement("label"); wrapper.className = "form-field";
  const label = document.createElement("span"); label.className = "form-label"; label.textContent = labelText; wrapper.append(label);
  let input;
  if (options.options) {
    input = document.createElement("select");
    input.className = "form-select form-select-sm";
    for (const item of options.options) { const option = document.createElement("option"); option.value = item.value; option.textContent = item.label; input.append(option); }
    input.value = value ?? "";
  } else if (options.multiline) {
    input = document.createElement("textarea"); input.className = "form-control"; input.value = value ?? "";
  } else {
    input = document.createElement("input"); input.className = "form-control form-control-sm"; input.type = options.type || "text"; input.value = value ?? "";
    if (options.type === "number") { input.min = options.min ?? "0"; input.max = options.max ?? ""; input.step = options.step ?? "1"; }
    if (options.placeholder) input.placeholder = options.placeholder;
  }
  input.addEventListener("focus", beginFieldEdit);
  input.addEventListener("input", () => { onInput(input.value); dirty(); });
  input.addEventListener("change", endFieldEdit);
  input.addEventListener("blur", endFieldEdit);
  wrapper.append(input); return wrapper;
}
function section(title) { const box = document.createElement("section"); box.className = "inspector-section"; const heading = document.createElement("h3"); heading.textContent = title; box.append(heading); return box; }
function fieldRow(parent, ...fields) { const row = document.createElement("div"); row.className = "form-grid"; fields.forEach((item) => row.append(item)); parent.append(row); }
function setResponsiveStyle(node, name, value) {
  const property = String(name).replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
  const viewport = state.viewport;
  let style;
  if (viewport === "desktop") { node.props ||= {}; node.props.style ||= {}; style = node.props.style; }
  else { node.responsive ||= {}; node.responsive[viewport] ||= { style: {} }; node.responsive[viewport].style ||= {}; style = node.responsive[viewport].style; }
  if (value === "") delete style[property]; else style[property] = value;
}
function readStyle(node, name) {
  const responsive = state.viewport === "desktop" ? {} : node.responsive?.[state.viewport]?.style || {};
  const style = responsive;
  const dashed = String(name).replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
  return style[dashed] ?? style[name] ?? node.props?.style?.[dashed] ?? node.props?.style?.[name] ?? "";
}
function renderInspector() {
  const body = $("#inspectorBody"); body.replaceChildren();
  const interactionBody = $("#interactionWorkspaceBody"); interactionBody.replaceChildren();
  const interactionOpen = state.task === "interactions";
  $("#interactionWorkspace").hidden = !interactionOpen;
  const found = state.selected ? findNode(state.selected) : null;
  const node = found?.node;
  setText($("#inspectorTitle"), found?.markdown ? node.label : node ? (words[state.locale]?.elements?.[node.type] || node.type) : (state.current?.title || t("nothingSelected")));
  if (state.current?.kind === "post") {
    const settings = section(t("pageSettings"));
    const row = document.createElement("label"); row.className = "plugin-setting-row";
    const copy = document.createElement("span"); copy.append(document.createElement("strong"), document.createElement("small"));
    copy.children[0].textContent = t("pluginTocArticle");
    const tocEnabled = state.pluginSettings.toc?.enabled === true;
    copy.children[1].textContent = tocEnabled ? t("pluginTocArticleHint") : t("tocPluginInactiveHint");
    const toggle = document.createElement("input"); toggle.type = "checkbox"; toggle.checked = frontmatterBoolean(state.raw, "toc");
    toggle.addEventListener("change", async () => {
      if (toggle.checked && !tocEnabled) {
        toggle.disabled = true;
        setSaveState(t("tocPluginEnabling"));
        try {
          const result = await request("/__edgepress/api/plugins", {
            method: "PUT",
            body: JSON.stringify({ ...state.pluginSettings, toc: { enabled: true } })
          });
          state.pluginSettings = result.settings;
          setSaveState(t("tocPluginEnabled"));
        } catch (error) {
          toggle.checked = false;
          setSaveState(`${t("tocPluginEnableFailed")} ${error.message}`, "error");
          return;
        } finally {
          toggle.disabled = false;
        }
      }
      const before = snapshot();
      state.raw = setFrontmatterBoolean(state.raw, "toc", toggle.checked);
      state.markdownNodes = getMarkdownNodes(state.raw);
      commitHistory(before); dirty(); renderLayers(); renderInspector();
      if (!$("#markdownDock").hidden) $("#markdownEditor").value = state.raw;
    });
    row.append(copy, toggle); settings.append(row);
    body.append(settings);
  }
  if (!node) {
    const note = document.createElement("p"); note.className = "empty-note"; note.textContent = state.current ? t("siteSettingsHint") : t("selectPage"); (interactionOpen ? interactionBody : body).append(note);
    return;
  }
  if (found.markdown) {
    if (interactionOpen || state.task === "animation") {
      const note = document.createElement("p"); note.className = "empty-note"; note.textContent = t("markdownDesignHint"); (interactionOpen ? interactionBody : body).append(note); return;
    }
    const content = section(t("markdownContent"));
    const hint = document.createElement("p"); hint.className = "empty-note"; hint.textContent = t("markdownElementHint"); content.append(hint);
    content.append(field(t("markdownSource"), node.source, (value) => updateMarkdownSelection(node.id, value), { multiline: true }));
    const actions = document.createElement("div"); actions.className = "inspector-actions";
    const duplicate = document.createElement("button"); duplicate.type = "button"; duplicate.className = "btn btn-outline-secondary"; duplicate.textContent = t("duplicate"); duplicate.addEventListener("click", duplicateSelected);
    const remove = document.createElement("button"); remove.type = "button"; remove.className = "btn danger"; remove.textContent = t("delete"); remove.addEventListener("click", deleteSelected);
    actions.append(duplicate, remove); body.append(content, actions); return;
  }
  if (interactionOpen) { renderInteractionPanel(interactionBody, node); return; }
  if (state.task === "animation") { renderAnimationPanel(body, node); return; }

  const content = section(t("content"));
  if (["heading","text","link","button","item","option","custom"].includes(node.type)) {
    content.append(field(t("text"), node.props?.text || "", (value) => updateNode(node.id, (target) => { target.props ||= {}; target.props.text = value; }), { multiline: node.type === "text" }));
  }
  if (["link","button"].includes(node.type)) content.append(field(t("url"), node.props?.href || "", (value) => updateNode(node.id, (target) => { target.props ||= {}; target.props.href = value; }), { placeholder: "https://" }));
  if (node.type === "image" || node.type === "video" || node.type === "audio") {
    content.append(field(t("source"), node.props?.src || "", (value) => updateNode(node.id, (target) => { target.props ||= {}; target.props.src = value; }), { placeholder: "https://" }));
    if (node.type === "image") {
      if (node.props?.src) {
        const imagePreview = document.createElement("img"); imagePreview.className = "inspector-image-preview"; imagePreview.src = node.props.src; imagePreview.alt = node.props.alt || ""; imagePreview.setAttribute("aria-label", t("imagePreview")); content.append(imagePreview);
      }
      const replace = document.createElement("button"); replace.type = "button"; replace.className = "btn btn-outline-secondary"; replace.textContent = t("replaceImage"); replace.addEventListener("click", () => $("#assetUpload").click()); content.append(replace);
      content.append(field(t("alternativeText"), node.props?.alt || "", (value) => updateNode(node.id, (target) => { target.props ||= {}; target.props.alt = value; })));
      fieldRow(content,
        field(t("objectFit"), readStyle(node, "objectFit"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "objectFit", value)), { options: ["", "cover", "contain", "fill", "none", "scale-down"].map((value) => ({ value, label: value || t("automatic") })) }),
        field(t("objectPosition"), readStyle(node, "objectPosition"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "objectPosition", value)), { placeholder: "center" })
      );
    }
  }
  if (node.type === "heading") content.append(field(t("level"), node.props?.level || 2, (value) => updateNode(node.id, (target) => { target.props ||= {}; target.props.level = Number(value) || 2; }), { options: [1,2,3,4,5,6].map((value) => ({ value, label: `H${value}` })) }));
  if (node.type === "input") content.append(field(t("type"), node.props?.inputType || "text", (value) => updateNode(node.id, (target) => { target.props ||= {}; target.props.inputType = value; }), { options: ["text","search","email","url","number","checkbox","radio","file"].map((value) => ({ value, label: value })) }));
  if (node.type === "component") {
    content.append(field(t("componentName"), node.props?.component || "", (value) => updateNode(node.id, (target) => { target.props ||= {}; target.props.component = value; })));
    content.append(field(t("parametersJson"), JSON.stringify(node.props?.parameters || {}, null, 2), (value) => {
      try { const parameters = JSON.parse(value); if (parameters && typeof parameters === "object" && !Array.isArray(parameters)) updateNode(node.id, (target) => { target.props ||= {}; target.props.parameters = parameters; }); } catch {}
    }, { multiline: true }));
  }
  if (!content.children.length) { const note = document.createElement("p"); note.className = "empty-note"; note.textContent = t("elementHasNoText"); content.append(note); }
  body.append(content);

  if (["container","section","list","item","component"].includes(node.type)) {
    const layout = section(t("layout"));
    layout.append(field(t("display"), readStyle(node, "display"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "display", value)), { options: [{value:"",label:t("automatic")},{value:"block",label:"Block"},{value:"flex",label:"Flex"},{value:"grid",label:"Grid"}] }));
    const row = document.createElement("div"); row.className = "segment btn-group btn-group-sm";
    for (const [label, value] of [[t("horizontal"),"row"],[t("vertical"),"column"]]) { const button=document.createElement("button");button.type="button";button.className="btn btn-outline-secondary";button.textContent=label;const active=readStyle(node,"flexDirection")===value;button.classList.toggle("is-active",active);button.classList.toggle("active",active);button.addEventListener("click",()=>mutate(()=>{const target=findNode(node.id)?.node;if(target){target.props ||= {};target.props.style ||= {};target.props.style.display="flex";target.props.style["flex-direction"]=value;}}));row.append(button); }
    const displayMode = readStyle(node, "display");
    if (displayMode === "grid") {
      fieldRow(layout,
        field(t("columns"), readStyle(node, "gridTemplateColumns"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "gridTemplateColumns", value)), { placeholder: "repeat(3, minmax(0, 1fr))" }),
        field(t("rows"), readStyle(node, "gridTemplateRows"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "gridTemplateRows", value)), { placeholder: "auto" })
      );
      layout.append(field(t("wrap"), readStyle(node, "gridAutoFlow"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "gridAutoFlow", value)), { options: ["row", "column", "row dense", "column dense"].map((value) => ({ value, label: value })) }));
    } else if (displayMode === "flex") {
      layout.append(field(t("flowDirection"), readStyle(node, "flexDirection"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "flexDirection", value)), { options: [{value:"row",label:t("horizontal")},{value:"column",label:t("vertical")},{value:"row-reverse",label:"Row reverse"},{value:"column-reverse",label:"Column reverse"}] }), row);
      fieldRow(layout,
        field(t("alignItems"), readStyle(node, "alignItems"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "alignItems", value)), { options: ["stretch", "start", "center", "end", "baseline"].map((value) => ({ value, label: value })) }),
        field(t("justifyContent"), readStyle(node, "justifyContent"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "justifyContent", value)), { options: ["start", "center", "end", "space-between", "space-around", "space-evenly"].map((value) => ({ value, label: value })) })
      );
      layout.append(field(t("wrap"), readStyle(node, "flexWrap"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "flexWrap", value)), { options: ["nowrap", "wrap", "wrap-reverse"].map((value) => ({ value, label: value })) }));
    }
    fieldRow(layout,
      field(t("gap"), readStyle(node, "gap"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "gap", value)), { placeholder: "16px" }),
      field(t("padding"), readStyle(node, "padding"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "padding", value)), { placeholder: "24px" })
    );
    body.append(layout);
  }

  const sizing = section(t("size"));
  fieldRow(sizing,
    field(t("width"), readStyle(node, "width"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "width", value)), { placeholder: "auto" }),
    field(t("height"), readStyle(node, "height"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "height", value)), { placeholder: "auto" })
  );
  fieldRow(sizing,
    field(t("minWidth"), readStyle(node, "minWidth"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "minWidth", value))),
    field(t("minHeight"), readStyle(node, "minHeight"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "minHeight", value)))
  );
  if (node.type !== "image") sizing.append(field(t("maxWidth"), readStyle(node, "maxWidth"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "maxWidth", value)), { placeholder: "100%" }));
  sizing.append(field(t("position"), readStyle(node, "position"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "position", value)), { options: ["", "static", "relative", "absolute", "fixed", "sticky"].map((value) => ({ value, label: value || t("automatic") })) }));
  body.append(sizing);

  const appearance = section(t("style"));
  fieldRow(appearance,
    field(t("color"), readStyle(node, "color"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "color", value)), { placeholder: "#26332c" }),
    field(t("background"), readStyle(node, "backgroundColor"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "backgroundColor", value)), { placeholder: "transparent" })
  );
  fieldRow(appearance,
    field(t("radius"), readStyle(node, "borderRadius"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "borderRadius", value)), { placeholder: "8px" }),
    field(t("state"), node.state || "default", (value) => updateNode(node.id, (target) => { target.state = value || "default"; }))
  );
  if (["heading","text","link","button","item","option"].includes(node.type)) {
    fieldRow(appearance,
      field(t("fontSize"), readStyle(node, "fontSize"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "fontSize", value)), { placeholder: "1rem" }),
      field(t("fontWeight"), readStyle(node, "fontWeight"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "fontWeight", value)), { placeholder: "400" })
    );
    fieldRow(appearance,
      field(t("lineHeight"), readStyle(node, "lineHeight"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "lineHeight", value)), { placeholder: "1.5" }),
      field(t("letterSpacing"), readStyle(node, "letterSpacing"), (value) => updateNode(node.id, (target) => setResponsiveStyle(target, "letterSpacing", value)), { placeholder: "normal" })
    );
  }
  body.append(appearance);

  const responsive = section(t("responsive"));
  const segment = document.createElement("div"); segment.className = "segment btn-group btn-group-sm";
  for (const [label, value] of [[t("desktopOverride"),"desktop"],[t("tabletOverride"),"tablet"],[t("mobileOverride"),"mobile"]]) {
    const button = document.createElement("button"); button.type = "button"; button.className = "btn btn-outline-secondary"; button.textContent = label; const active = state.viewport === value; button.classList.toggle("is-active", active); button.classList.toggle("active", active); button.addEventListener("click", () => { state.viewport = value; renderInspector(); }); segment.append(button);
  }
  responsive.append(segment); body.append(responsive);

  const advancedToggle = document.createElement("button"); advancedToggle.className = "btn btn-outline-secondary w-100"; advancedToggle.type = "button"; advancedToggle.textContent = t("advanced");
  const advanced = document.createElement("div"); advanced.hidden = true; advanced.className = "inspector-section";
  advanced.append(field(t("styleJson"), JSON.stringify(node.props?.style || {}, null, 2), (value) => {
    try { const style = JSON.parse(value); updateNode(node.id, (target) => { target.props ||= {}; target.props.style = style; }); }
    catch { /* Keep an incomplete JSON edit local until it parses. */ }
  }, { multiline: true }));
  advanced.append(field(t("statesJson"), JSON.stringify(node.states || {}, null, 2), (value) => {
    try { const states = JSON.parse(value); if (states && typeof states === "object" && !Array.isArray(states)) updateNode(node.id, (target) => { target.states = states; }); } catch {}
  }, { multiline: true }));
  advanced.append(field(t("bindingsJson"), JSON.stringify(node.bindings || node.props?.bindings || {}, null, 2), (value) => {
    try { const bindings = JSON.parse(value); if (bindings && typeof bindings === "object" && !Array.isArray(bindings)) updateNode(node.id, (target) => { target.bindings = bindings; }); } catch {}
  }, { multiline: true }));
  advancedToggle.addEventListener("click", () => { advanced.hidden = !advanced.hidden; advancedToggle.textContent = `${t("advanced")} ${advanced.hidden ? "+" : "−"}`; });
  body.append(advancedToggle, advanced);

  const actions = document.createElement("div"); actions.className = "inspector-actions";
  const interactionButton = document.createElement("button"); interactionButton.type = "button"; interactionButton.className = "btn btn-outline-secondary"; interactionButton.textContent = t("openInteraction"); interactionButton.addEventListener("click", () => setTask("interactions"));
  const motionButton = document.createElement("button"); motionButton.type = "button"; motionButton.className = "btn btn-outline-secondary"; motionButton.textContent = t("motion"); motionButton.addEventListener("click", () => setTask("animation"));
  const duplicate = document.createElement("button"); duplicate.type = "button"; duplicate.className = "btn btn-outline-secondary"; duplicate.textContent = t("duplicate"); duplicate.addEventListener("click", duplicateSelected);
  const remove = document.createElement("button"); remove.type = "button"; remove.className = "btn danger"; remove.textContent = t("delete"); remove.addEventListener("click", deleteSelected);
  actions.append(interactionButton, motionButton, duplicate, remove); body.append(actions);
}
function updateNode(id, updater) {
  const found = findNode(id); if (!found) return;
  updater(found.node);
  dirty(); renderLayers(); renderTimeline();
  if (state.task === "animation" && found.node.animation) scheduleFrameSeek($("#timelineScrubber").value);
}
function renderInteractionPanel(parent, node) {
  const intro = document.createElement("p"); intro.className = "empty-note"; intro.textContent = t("interactionHint"); parent.append(intro);
  const list = Array.isArray(node.interactions) ? node.interactions : [];
  for (let index = 0; index < list.length; index++) {
    const interaction = list[index];
    const box = section(`${t("event")} ${index + 1}`); box.dataset.index = index;
    box.append(field(t("trigger"), interaction.trigger?.type || "click", (value) => updateNode(node.id, (target) => { target.interactions[index].trigger.type = value; }), { options: Object.entries(words[state.locale]?.triggers || words.en.triggers).map(([value,label]) => ({value,label})) }));
    fieldRow(box,
      field(t("target"), interaction.trigger?.target || "self", (value) => updateNode(node.id, (target) => { target.interactions[index].trigger.target = value; }), { placeholder: "self, #id, or selector" }),
      field(t("mode"), interaction.match || "all", (value) => updateNode(node.id, (target) => { target.interactions[index].match = value; }), { options: [{value:"all",label:"All conditions"},{value:"any",label:"Any condition"}] })
    );
    if (interaction.trigger?.type === "keydown") box.append(field(t("key"), interaction.trigger.key || "Escape", (value) => updateNode(node.id, (target) => { target.interactions[index].trigger.key = value; })));
    if (interaction.trigger?.type === "custom") box.append(field(t("eventName"), interaction.trigger.name || "app:ready", (value) => updateNode(node.id, (target) => { target.interactions[index].trigger.name = value; })));
    const cond = Array.isArray(interaction.conditions) ? interaction.conditions : [];
    for (let c = 0; c < cond.length; c++) {
      const condition = cond[c];
      const conditionRow = document.createElement("div"); conditionRow.className = "inspector-section";
      conditionRow.append(field(t("condition"), condition.type || "state", (value) => updateNode(node.id, (target) => { target.interactions[index].conditions[c].type = value; }), { options: ["state","value","checked","attribute","text","media"].map((value)=>({value,label:value})) }));
      fieldRow(conditionRow,
        field(t("target"), condition.target || "self", (value) => updateNode(node.id, (target) => { target.interactions[index].conditions[c].target = value; }), { placeholder: "self, #id, or selector" }),
        field(t("operator"), condition.operator || "equals", (value) => updateNode(node.id, (target) => { target.interactions[index].conditions[c].operator = value; }), { options: ["equals","notEquals","contains","greaterThan","lessThan","truthy","falsy"].map((value)=>({value,label:value})) })
      );
      if (condition.type === "attribute") conditionRow.append(field(t("attributeName"), condition.name || "aria-expanded", (value) => updateNode(node.id, (target) => { target.interactions[index].conditions[c].name = value; })));
      conditionRow.append(field(condition.type === "media" ? t("query") : t("value"), condition.type === "media" ? condition.query || "" : condition.value || "", (value) => updateNode(node.id, (target) => { const item=target.interactions[index].conditions[c];if(item.type==="media")item.query=value;else item.value=value; }), { placeholder: t("conditionValue") }));
      const remove = document.createElement("button"); remove.type="button";remove.className="btn btn-link btn-sm text-button danger";remove.textContent=t("remove");remove.addEventListener("click",()=>mutate(()=>node.interactions[index].conditions.splice(c,1)));conditionRow.append(remove);box.append(conditionRow);
    }
    const actions = Array.isArray(interaction.actions) ? interaction.actions : [];
    for (let a = 0; a < actions.length; a++) {
      const action = actions[a];
      fieldRow(box,
        field(t("action"), action.type || "toggleState", (value) => updateNode(node.id, (target) => { target.interactions[index].actions[a].type = value; }), { options: actionTypes.map((value) => ({ value, label: words[state.locale]?.actions?.[value] || words.en.actions[value] || value })) }),
        field(t("target"), action.target || "self", (value) => updateNode(node.id, (target) => { target.interactions[index].actions[a].target = value; }), { placeholder: "self, #id, or selector" })
      );
      if (action.type === "setData") {
        fieldRow(box,
          field(t("dataPath"), action.key || "", (value) => updateNode(node.id, (target) => { target.interactions[index].actions[a].key = value; })),
          field(t("value"), action.value || "", (value) => updateNode(node.id, (target) => { target.interactions[index].actions[a].value = value; }), { placeholder: t("eventValueHint") })
        );
      } else if (["setText","setState","toggleState","navigate","dispatch","filter"].includes(action.type)) {
        const valueLabel = action.type === "filter" ? t("query") : t("value");
        box.append(field(valueLabel, action.value || action.state || action.url || "", (value) => updateNode(node.id, (target) => { const item=target.interactions[index].actions[a]; if(item.type.includes("State"))item.state=value;else if(item.type==="navigate")item.url=value;else item.value=value; }), { placeholder: action.type === "filter" ? t("eventValueHint") : "" }));
      }
      if (action.type === "filter" || action.type === "sort") {
        fieldRow(box,
          field(t("fieldName"), action.field || "text", (value) => updateNode(node.id, (target) => { target.interactions[index].actions[a].field = value; })),
          field(t("operator"), action.type === "sort" ? action.direction || "asc" : action.operator || "contains", (value) => updateNode(node.id, (target) => { target.interactions[index].actions[a][action.type === "sort" ? "direction" : "operator"] = value; }), { options: action.type === "filter" ? ["contains","equals"].map((value)=>({value,label:value})) : [{value:"asc",label:"A → Z"},{value:"desc",label:"Z → A"}] })
        );
      }
      if (action.type === "setStyle") box.append(field(t("styleJson"), JSON.stringify(action.values || {}, null, 2), (value) => { try { const parsed=JSON.parse(value);if(parsed&&typeof parsed==="object"&&!Array.isArray(parsed))updateNode(node.id,(target)=>{target.interactions[index].actions[a].values=parsed;}); } catch {} }, { multiline: true }));
      if (action.type === "setAttribute") fieldRow(box,
        field(t("attributeName"), action.name || "aria-expanded", (value) => updateNode(node.id, (target) => { target.interactions[index].actions[a].name = value; })),
        field(t("value"), action.value || "", (value) => updateNode(node.id, (target) => { target.interactions[index].actions[a].value = value; }))
      );
      if (action.type === "module") fieldRow(box,
        field(t("name"), action.name || "", (value) => updateNode(node.id, (target) => { target.interactions[index].actions[a].name = value; })),
        field(t("styleJson"), JSON.stringify(action.detail || {}, null, 2), (value) => { try { const parsed=JSON.parse(value);if(parsed&&typeof parsed==="object"&&!Array.isArray(parsed))updateNode(node.id,(target)=>{target.interactions[index].actions[a].detail=parsed;}); } catch {} }, { multiline: true })
      );
      if (action.type === "delay") box.append(field(t("duration"), action.duration || 250, (value) => updateNode(node.id, (target) => { target.interactions[index].actions[a].duration = Math.max(0,Number(value)||0); }), { type: "number", min: 0, max: 30000 }));
      if (action.type === "group") {
        box.append(field(t("mode"), action.mode || "serial", (value) => updateNode(node.id, (target) => { target.interactions[index].actions[a].mode = value; }), { options: [{value:"serial",label:"Serial"},{value:"parallel",label:"Parallel"}] }));
        box.append(field(t("thenActions"), JSON.stringify(action.actions || [], null, 2), (value) => { try { const parsed=JSON.parse(value);if(Array.isArray(parsed))updateNode(node.id,(target)=>{target.interactions[index].actions[a].actions=parsed;}); } catch {} }, { multiline: true }));
      }
      if (action.type === "branch") {
        box.append(field(t("condition"), JSON.stringify(action.conditions || [], null, 2), (value) => { try { const parsed=JSON.parse(value);if(Array.isArray(parsed))updateNode(node.id,(target)=>{target.interactions[index].actions[a].conditions=parsed;}); } catch {} }, { multiline: true }));
        fieldRow(box,
          field(t("thenActions"), JSON.stringify(action.then || [], null, 2), (value) => { try { const parsed=JSON.parse(value);if(Array.isArray(parsed))updateNode(node.id,(target)=>{target.interactions[index].actions[a].then=parsed;}); } catch {} }, { multiline: true }),
          field(t("value"), JSON.stringify(action.else || [], null, 2), (value) => { try { const parsed=JSON.parse(value);if(Array.isArray(parsed))updateNode(node.id,(target)=>{target.interactions[index].actions[a].else=parsed;}); } catch {} }, { multiline: true })
        );
      }
      if (action.then && !["branch","group"].includes(action.type)) box.append(field(t("thenActions"), JSON.stringify(action.then, null, 2), (value) => { try { const parsed=JSON.parse(value);if(Array.isArray(parsed))updateNode(node.id,(target)=>{target.interactions[index].actions[a].then=parsed;}); } catch {} }, { multiline: true }));
      const remove = document.createElement("button"); remove.type="button";remove.className="btn btn-link btn-sm text-button danger";remove.textContent=t("remove");remove.addEventListener("click",()=>mutate(()=>node.interactions[index].actions.splice(a,1)));box.append(remove);
    }
    const addAction = document.createElement("button"); addAction.type="button"; addAction.className="btn btn-outline-secondary"; setIconLabel(addAction,"plus",t("addAction")); addAction.addEventListener("click",()=>mutate(()=>node.interactions[index].actions.push({type:"show",target:"self"}))); box.append(addAction);
    const addCondition = document.createElement("button"); addCondition.type="button"; addCondition.className="btn btn-link btn-sm text-button"; setIconLabel(addCondition,"plus",t("addCondition")); addCondition.addEventListener("click",()=>mutate(()=>node.interactions[index].conditions.push({type:"state",target:"self",operator:"equals",value:"open"}))); box.append(addCondition);
    const removeEvent = document.createElement("button"); removeEvent.type="button"; removeEvent.className="btn btn-link btn-sm text-button danger"; removeEvent.textContent=t("removeEvent"); removeEvent.addEventListener("click",()=>mutate(()=>node.interactions.splice(index,1))); box.append(removeEvent);
    parent.append(box);
  }
  const add = document.createElement("button"); add.type="button";add.className="btn btn-primary w-100";setIconLabel(add,"plus",t("addEvent"));add.addEventListener("click",()=>mutate(()=>{node.interactions ||= [];node.interactions.push({id:makeId(),trigger:{type:"click",target:"self"},conditions:[],actions:[]});}));parent.append(add);
}
function ensureAnimation(node) {
  node.animation ||= { id: makeId(), trigger: { type: "manual" }, playback: { speed: 1, repeat: 1, direction: "normal", fill: "both", easing: "ease-out" }, timeline: { duration: 700, labels: { start: 0, end: 700 }, tracks: [{ id: makeId(), target: "self", property: "opacity", easing: "ease-out", keyframes: [{ offset: 0, value: 0 }, { offset: 1, value: 1 }] }] } };
  node.animation.timeline ||= { duration: node.animation.duration || 700, tracks: node.animation.tracks || [] };
  node.animation.timeline.tracks ||= [];
  node.animation.playback ||= { speed: 1, repeat: 1, direction: "normal", fill: "both", easing: "ease-out" };
  return node.animation;
}
function renderEasingControls(parent, node) {
  const current = String(node.animation.playback.easing || "ease-out");
  const mode = current.startsWith("cubic-bezier(") ? "cubic-bezier" : current.startsWith("spring(") ? "spring" : current;
  const curve = document.createElement("div"); curve.className = "easing-curve-editor"; curve.hidden = mode !== "cubic-bezier";
  const spring = section(t("springSettings")); spring.hidden = mode !== "spring";
  const select = field(t("easing"), mode, (value) => {
    const next = value === "cubic-bezier" ? "cubic-bezier(0.25, 0.1, 0.25, 1)" : value === "spring" ? "spring(1, 170, 26, 0)" : value;
    updateNode(node.id, (target) => { ensureAnimation(target).playback.easing = next; });
    curve.hidden = value !== "cubic-bezier"; spring.hidden = value !== "spring";
  }, { options: ["linear","ease","ease-in","ease-out","ease-in-out","steps(5, end)","cubic-bezier","spring"].map((value) => ({ value, label: value === "cubic-bezier" ? t("cubicBezier") : value === "spring" ? t("spring") : value })) });
  parent.append(select);

  const match = current.match(/^cubic-bezier\(\s*([^,]+)\s*,\s*([^,]+)\s*,\s*([^,]+)\s*,\s*([^)]+)\s*\)$/);
  const values = match ? match.slice(1).map(Number) : [0.25, 0.1, 0.25, 1];
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); svg.setAttribute("viewBox","0 0 100 100"); svg.setAttribute("role","img"); svg.setAttribute("aria-label",t("curvePreview"));
  const lines = [0,1].map(()=>document.createElementNS("http://www.w3.org/2000/svg","line"));
  const path = document.createElementNS("http://www.w3.org/2000/svg","path");
  const handles = [0,1].map((index)=>{const circle=document.createElementNS("http://www.w3.org/2000/svg","circle");circle.setAttribute("r","3");circle.dataset.index=String(index);circle.setAttribute("fill","currentColor");circle.style.cursor="grab";svg.append(lines[index],circle);return circle;});
  svg.append(path);
  const inputs = document.createElement("div"); inputs.className="easing-control-grid";
  const updateCurve = () => {
    const [x1Value,y1Value,x2Value,y2Value]=values;
    const x1=Math.min(100,Math.max(0,x1Value*100)), y1=Math.min(300,Math.max(-200,(1-y1Value)*100));
    const x2=Math.min(100,Math.max(0,x2Value*100)), y2=Math.min(300,Math.max(-200,(1-y2Value)*100));
    path.setAttribute("d","M 0 100 C "+x1+" "+y1+", "+x2+" "+y2+", 100 0");
    lines[0].setAttribute("x1","0");lines[0].setAttribute("y1","100");lines[0].setAttribute("x2",String(x1));lines[0].setAttribute("y2",String(y1));
    lines[1].setAttribute("x1","100");lines[1].setAttribute("y1","0");lines[1].setAttribute("x2",String(x2));lines[1].setAttribute("y2",String(y2));
    handles[0].setAttribute("cx",String(x1));handles[0].setAttribute("cy",String(y1));handles[1].setAttribute("cx",String(x2));handles[1].setAttribute("cy",String(y2));
    inputs.querySelectorAll("input").forEach((input,index)=>{if(document.activeElement!==input)input.value=String(values[index]);});
  };
  const saveCurve = () => updateNode(node.id,(target)=>{ensureAnimation(target).playback.easing="cubic-bezier("+values.join(", ")+")";});
  [["x1",0,1],["y1",-2,2],["x2",0,1],["y2",-2,2]].forEach(([key,min,max],index)=>inputs.append(field(t(key),values[index],(value)=>{values[index]=Math.min(max,Math.max(min,Number(value)||0));saveCurve();updateCurve();},{type:"number",min,max,step:0.01})));
  curve.append(svg,inputs); parent.append(curve); updateCurve();
  let dragging = -1;
  const move = (event) => {
    if (dragging < 0) return;
    const rect=svg.getBoundingClientRect();
    values[dragging*2]=Math.min(1,Math.max(0,(event.clientX-rect.left)/rect.width));
    values[dragging*2+1]=Math.min(2,Math.max(-2,1-(event.clientY-rect.top)/rect.height));
    saveCurve();updateCurve();
  };
  svg.addEventListener("pointerdown",(event)=>{if(!event.target.hasAttribute("data-index"))return;dragging=Number(event.target.dataset.index);svg.setPointerCapture(event.pointerId);move(event);});
  svg.addEventListener("pointermove",move);svg.addEventListener("pointerup",()=>{dragging=-1;});svg.addEventListener("pointercancel",()=>{dragging=-1;});

  const springMatch=current.match(/^spring\(\s*([^,]+)\s*,\s*([^,]+)\s*,\s*([^,]+)\s*,\s*([^)]+)\s*\)$/);
  const springValues=springMatch?springMatch.slice(1).map(Number):[1,170,26,0];
  [["mass",0.05,20,0.01],["stiffness",1,2000,1],["damping",0,300,0.1],["velocity",-100,100,0.1]].forEach(([key,min,max,step],index)=>spring.append(field(t(key),springValues[index],(value)=>{springValues[index]=Math.min(max,Math.max(min,Number(value)||0));updateNode(node.id,(target)=>{ensureAnimation(target).playback.easing="spring("+springValues.join(", ")+")";});},{type:"number",min,max,step})));
  parent.append(spring);
}
function editNestedTimeline(nodeId, path, update) {
  updateNode(nodeId, (target) => {
    let timeline = target.animation.timeline;
    for (const index of path) timeline = timeline?.children?.[index];
    if (timeline) update(timeline);
  });
}
function timelineForPath(timeline, path) {
  let current = timeline;
  for (const index of path) current = current?.children?.[index];
  return current;
}
function defaultNestedTrack(depth, duration) {
  const presets = [
    { property:"transform", from:"translateY(18px)", to:"translateY(0)" },
    { property:"filter", from:"blur(8px)", to:"blur(0px)" },
    { property:"opacity", from:0, to:1 }
  ];
  const preset = presets[Math.min(depth, presets.length - 1)];
  return { id:makeId(), target:"self", property:preset.property, duration, keyframes:[{offset:0,value:preset.from},{offset:1,value:preset.to}] };
}
function collectTimelineTracks(timeline, offset = 0, label = "", result = []) {
  const base = Number(timeline?.offset ?? offset) || 0;
  for (const track of timeline?.tracks || []) result.push({ track, start: base + (Number(track.start) || 0), duration: Number(track.duration) || Number(timeline.duration) || 1, label });
  for (const [index, child] of (timeline?.children || []).entries()) collectTimelineTracks(child, base + (Number(child.offset) || 0), label ? label + " / " + (child.name || (index + 1)) : (child.name || (index + 1)), result);
  return result;
}
function renderNestedTimelines(parent, node, path = [], depth = 0) {
  const timeline = timelineForPath(node.animation.timeline, path);
  if (!timeline) return;
  for (const [index, child] of (timeline.children || []).entries()) {
    const childPath = [...path, index];
    const box = section((child.name || t("nestedTimelines")) + " " + (index + 1));
    fieldRow(box,
      field(t("name"), child.name || "", (value) => editNestedTimeline(node.id, childPath, (target) => { target.name = value; })),
      field(t("offset"), child.offset || 0, (value) => editNestedTimeline(node.id, childPath, (target) => { target.offset = Math.max(0, Number(value) || 0); }), { type:"number", min:0, max:60000 })
    );
    box.append(field(t("duration"), child.duration || timeline.duration || 700, (value) => editNestedTimeline(node.id, childPath, (target) => { target.duration = Math.max(1, Number(value) || 1); }), { type:"number", min:1, max:60000 }));
    for (const [trackIndex, track] of (child.tracks || []).entries()) {
      const trackBox = section(t("track") + " " + (trackIndex + 1));
      fieldRow(trackBox,
        field(t("property"), track.property || "opacity", (value) => editNestedTimeline(node.id, childPath, (target) => { target.tracks[trackIndex].property = value; })),
        field(t("target"), track.target || "self", (value) => editNestedTimeline(node.id, childPath, (target) => { target.tracks[trackIndex].target = value; }), { placeholder:"self, #id, or selector" })
      );
      fieldRow(trackBox,
        field(t("start"), track.start || 0, (value) => editNestedTimeline(node.id, childPath, (target) => { target.tracks[trackIndex].start = Math.max(0, Number(value) || 0); }), { type:"number", min:0, max:60000 }),
        field(t("duration"), track.duration || child.duration || timeline.duration || 700, (value) => editNestedTimeline(node.id, childPath, (target) => { target.tracks[trackIndex].duration = Math.max(1, Number(value) || 1); }), { type:"number", min:1, max:60000 })
      );
      for (const [frameIndex, frame] of (track.keyframes || []).entries()) {
        fieldRow(trackBox,
          field(t("keyframePosition"), Math.round(Number(frame.offset ?? frame.at ?? 0) * 100), (value) => editNestedTimeline(node.id, childPath, (target) => { target.tracks[trackIndex].keyframes[frameIndex].offset = Math.min(100, Math.max(0, Number(value) || 0)) / 100; }), { type:"number", min:0, max:100 }),
          field(t("value"), frame.value, (value) => editNestedTimeline(node.id, childPath, (target) => { target.tracks[trackIndex].keyframes[frameIndex].value = value; }))
        );
      }
      const conflict = document.createElement("div"); conflict.className="form-grid";
      conflict.append(field(t("conflict"),track.conflict||"replace",(value)=>editNestedTimeline(node.id,childPath,(target)=>{target.tracks[trackIndex].conflict=value;}),{options:[["replace",t("replace")],["add",t("composite")],["pause",t("pauseOther")],["ignore",t("ignoreNew")]].map(([value,label])=>({value,label}))}));
      trackBox.append(conflict);
      const removeTrack = document.createElement("button"); removeTrack.type="button"; removeTrack.className="btn btn-link btn-sm text-button danger"; removeTrack.textContent=t("removeTrack");
      removeTrack.addEventListener("click",()=>mutate(()=>timelineForPath(node.animation.timeline,childPath).tracks.splice(trackIndex,1))); trackBox.append(removeTrack); box.append(trackBox);
    }
    const addTrack = document.createElement("button"); addTrack.type="button"; addTrack.className="btn btn-outline-secondary"; setIconLabel(addTrack,"plus",t("addTrack"));
    addTrack.addEventListener("click",()=>mutate(()=>{const target=timelineForPath(node.animation.timeline,childPath);target.tracks ||= [];target.tracks.push(defaultNestedTrack(depth,Number(child.duration)||Number(timeline.duration)||700));})); box.append(addTrack);
    if (depth < 3) renderNestedTimelines(box, node, childPath, depth + 1);
    const remove = document.createElement("button"); remove.type="button"; remove.className="btn btn-link btn-sm text-button danger"; remove.textContent=t("remove");
    remove.addEventListener("click",()=>mutate(()=>timelineForPath(node.animation.timeline,path).children.splice(index,1))); box.append(remove); parent.append(box);
  }
  if (depth >= 4) return;
  const add = document.createElement("button"); add.type="button"; add.className="btn btn-outline-secondary w-100"; setIconLabel(add,"plus",t("addNestedTimeline"));
  add.addEventListener("click",()=>mutate(()=>{
    const target=timelineForPath(node.animation.timeline,path),duration=Math.max(1,Number(target.duration)||Number(node.animation.timeline.duration)||700),childDuration=Math.max(1,Math.round(duration/2));
    target.children ||= [];target.children.push({id:makeId(),name:t("nestedTimelines")+" "+(target.children.length+1),offset:0,duration:childDuration,tracks:[defaultNestedTrack(depth,childDuration)],children:[]});
  })); parent.append(add);
}
function makeMotionPreset(node, preset, duration = 700, trigger = "enterView") {
  const motion = {
    fade: [{ property: "opacity", from: "0", to: "1" }, { property: "transform", from: "translateY(20px)", to: "translateY(0)" }],
    scale: [{ property: "opacity", from: "0", to: "1" }, { property: "transform", from: "scale(0.94)", to: "scale(1)" }],
    slide: [{ property: "opacity", from: "0", to: "1" }, { property: "transform", from: "translateX(24px)", to: "translateX(0)" }]
  }[preset] || [];
  return {
    id: node.animation?.id || makeId(),
    trigger: { type: trigger },
    playback: { speed: node.animation?.playback?.speed || 1, repeat: 1, direction: "normal", fill: "both", easing: "ease-out" },
    timeline: {
      duration,
      labels: { start: 0, end: duration },
      tracks: motion.map(({ property, from, to }) => ({ id: makeId(), target: "self", property, easing: "ease-out", keyframes: [{ offset: 0, value: from }, { offset: 1, value: to }] }))
    }
  };
}
function renderMotionPresets(parent, node) {
  const gallery = document.createElement("div"); gallery.className = "motion-preset-grid";
  for (const [preset, label] of [["fade", t("presetFade")], ["scale", t("presetScale")], ["slide", t("presetSlide")]]) {
    const button = document.createElement("button"); button.type = "button"; button.className = "motion-preset"; button.dataset.preset = preset;
    const demo = document.createElement("span"); demo.className = "motion-demo"; demo.dataset.preset = preset; demo.setAttribute("aria-hidden", "true");
    const dot = document.createElement("i"); demo.append(dot);
    const title = document.createElement("strong"); title.textContent = label;
    button.append(demo, title);
    button.addEventListener("click", () => mutate(() => { node.animation = makeMotionPreset(node, preset, Number(node.animation?.timeline?.duration) || 700, node.animation?.trigger?.type || "enterView"); }));
    gallery.append(button);
  }
  parent.append(gallery);
}
function renderAnimationPanel(parent, node) {
  const intro = document.createElement("p"); intro.className = "empty-note"; intro.textContent = t("motionPresetsHint"); parent.append(intro);
  renderMotionPresets(parent, node);
  if (!node.animation) return;

  const quick = section(t("motion"));
  const trigger = field(t("motionTrigger"), node.animation.trigger?.type || "enterView", (value) => updateNode(node.id, (target) => {
    const animation = ensureAnimation(target); animation.trigger ||= {}; animation.trigger.type = value;
    if (value === "scroll") animation.driver = { type: "scroll", start: "top bottom", end: "bottom top", scrub: true }; else delete animation.driver;
  }), { options: ["enterView", "load", "click", "hover", "manual", "scroll"].map((value) => ({ value, label: words[state.locale]?.triggers?.[value] || value })) });
  quick.append(trigger);
  const durationLabel = document.createElement("label"); durationLabel.className = "motion-duration";
  const durationText = document.createElement("span"); durationText.textContent = t("motionDuration");
  const durationInput = document.createElement("input"); durationInput.type = "range"; durationInput.min = "150"; durationInput.max = "2000"; durationInput.step = "50"; durationInput.value = String(Math.max(150, Math.min(2000, Number(node.animation.timeline?.duration) || 700)));
  const durationValue = document.createElement("output"); durationValue.textContent = `${durationInput.value} ms`;
  durationInput.addEventListener("input", () => { durationValue.textContent = `${durationInput.value} ms`; updateNode(node.id, (target) => { ensureAnimation(target).timeline.duration = Number(durationInput.value); }); });
  durationLabel.append(durationText, durationInput, durationValue); quick.append(durationLabel);
  const preview = document.createElement("button"); preview.type = "button"; preview.className = "btn btn-primary"; preview.textContent = t("previewMotion");
  preview.addEventListener("click", () => $("#previewFrame").contentWindow?.postMessage({ type: "edgepress:play", id: node.id }, location.origin)); quick.append(preview);
  parent.append(quick);

  const advancedToggle = document.createElement("button"); advancedToggle.type = "button"; advancedToggle.className = "btn btn-outline-secondary w-100"; advancedToggle.textContent = t("advancedTimeline");
  advancedToggle.addEventListener("click", () => {
    state.motionAdvanced = !state.motionAdvanced;
    if (state.motionAdvanced) {
      $("#timelineSettings").dataset.node = "";
      renderTimeline(); scheduleFrameSeek($("#timelineScrubber").value);
    } else {
      $("#timelineSettings").replaceChildren(); $("#timelineSettings").hidden = true;
      $("#timelineDock").hidden = true; $(".canvas-area").classList.remove("has-timeline");
    }
  });
  parent.append(advancedToggle);
}
function renderAnimationAdvanced(parent, node) {
  const animation = node.animation;
  const timeline = animation.timeline;
  const settings = section(t("animationSettings"));
  settings.append(field(t("trigger"), animation.trigger?.type || "manual", (value) => updateNode(node.id, (target) => { const a=ensureAnimation(target);a.trigger ||= {};a.trigger.type=value;if(value==="scroll")a.driver={type:"scroll",start:"top bottom",end:"bottom top",scrub:true};else delete a.driver; }), { options: ["manual","load","click","hover","enterView","scroll"].map((value)=>({value,label:words[state.locale]?.triggers?.[value]||value})) }));
  fieldRow(settings,
    field(t("duration"), timeline.duration || 700, (value) => updateNode(node.id, (target) => { ensureAnimation(target).timeline.duration = Number(value)||1; }), { type:"number", min:1, max:60000 }),
    field(t("speed"), animation.playback.speed || 1, (value) => updateNode(node.id, (target) => { ensureAnimation(target).playback.speed = Number(value)||1; }), { type:"number", min:.05, max:20, step:.05 })
  );
  renderEasingControls(settings, node);
  if (animation.driver?.type === "scroll") settings.append(field(t("scrub"), animation.driver.scrub === true ? "true" : animation.driver.scrub, (value) => updateNode(node.id,(target)=>{ensureAnimation(target).driver.scrub=value==="true"?true:Number(value)||1;}), { options:[{value:"true",label:t("direct")},{value:"0.6",label:t("smooth")}] }));
  parent.append(settings);

  const tracks = section(t("tracks"));
  for (let index=0; index<timeline.tracks.length; index++) {
    const track=timeline.tracks[index];
    const row=section(`${t("track")} ${index+1}`);
    fieldRow(row,
      field(t("property"),track.property||"opacity",(value)=>updateNode(node.id,(target)=>{ensureAnimation(target).timeline.tracks[index].property=value;})),
      field(t("target"),track.target||"self",(value)=>updateNode(node.id,(target)=>{ensureAnimation(target).timeline.tracks[index].target=value;}),{placeholder:"self, #id, or selector"})
    );
    fieldRow(row,
      field(t("start"),Math.max(0,Number(track.start)||0),(value)=>updateNode(node.id,(target)=>{ensureAnimation(target).timeline.tracks[index].start=Math.max(0,Number(value)||0);}),{type:"number",min:0,max:60000}),
      field(t("duration"),track.duration||timeline.duration||700,(value)=>updateNode(node.id,(target)=>{ensureAnimation(target).timeline.tracks[index].duration=Math.max(1,Number(value)||1);}),{type:"number",min:1,max:60000})
    );
    row.append(field(t("conflict"),track.conflict||"replace",(value)=>updateNode(node.id,(target)=>{ensureAnimation(target).timeline.tracks[index].conflict=value;}),{options:[["replace",t("replace")],["add",t("composite")],["pause",t("pauseOther")],["ignore",t("ignoreNew")]].map(([value,label])=>({value,label}))}));
    for(let frameIndex=0;frameIndex<(track.keyframes||[]).length;frameIndex++){
      const frame=track.keyframes[frameIndex];
      fieldRow(row,
        field(t("keyframePosition"),Math.round(Number(frame.offset??frame.at??0)*100),(value)=>updateNode(node.id,(target)=>{ensureAnimation(target).timeline.tracks[index].keyframes[frameIndex].offset=Math.min(100,Math.max(0,Number(value)||0))/100;}),{type:"number",min:0,max:100}),
        field(t("value"),frame.value,(value)=>updateNode(node.id,(target)=>{ensureAnimation(target).timeline.tracks[index].keyframes[frameIndex].value=value;}))
      );
      row.append(field(t("easing"),frame.easing||"",(value)=>updateNode(node.id,(target)=>{ensureAnimation(target).timeline.tracks[index].keyframes[frameIndex].easing=value.trim();}),{placeholder:"ease-out, cubic-bezier(...), or spring(...)"}));
      const removeFrame=document.createElement("button");removeFrame.type="button";removeFrame.className="btn btn-link btn-sm text-button danger";removeFrame.textContent=t("removeKeyframe");removeFrame.addEventListener("click",()=>mutate(()=>track.keyframes.splice(frameIndex,1)));row.append(removeFrame);
    }
    const frameButton=document.createElement("button");frameButton.type="button";frameButton.className="btn btn-link btn-sm text-button";setIconLabel(frameButton,"plus",t("addKeyframe"));frameButton.addEventListener("click",()=>mutate(()=>{track.keyframes ||= [];track.keyframes.push({offset:.5,value:track.keyframes.at(-1)?.value??"0"});}));
    const removeTrack=document.createElement("button");removeTrack.type="button";removeTrack.className="btn btn-link btn-sm text-button danger";removeTrack.textContent=t("removeTrack");removeTrack.addEventListener("click",()=>mutate(()=>timeline.tracks.splice(index,1)));
    row.append(frameButton,removeTrack);tracks.append(row);
  }
  const addTrack=document.createElement("button");addTrack.type="button";addTrack.className="btn btn-outline-secondary w-100";setIconLabel(addTrack,"plus",t("addTrack"));addTrack.addEventListener("click",()=>mutate(()=>timeline.tracks.push({id:makeId(),target:"self",property:"transform",easing:"ease",keyframes:[{offset:0,value:"translateY(24px)"},{offset:1,value:"translateY(0)"}]})));
  tracks.append(addTrack);parent.append(tracks);
  const nestedTimelines = section(t("nestedTimelines")); renderNestedTimelines(nestedTimelines,node); parent.append(nestedTimelines);
  const playback=section(t("playback"));
  fieldRow(playback,
    field(t("repeat"),animation.playback.repeat??1,(value)=>updateNode(node.id,(target)=>{ensureAnimation(target).playback.repeat=value==="infinite"?"infinite":Number(value)||1;}),{options:[1,2,3,"infinite"].map((value)=>({value,label:String(value)}))}),
    field(t("direction"),animation.playback.direction||"normal",(value)=>updateNode(node.id,(target)=>{ensureAnimation(target).playback.direction=value;}),{options:["normal","reverse","alternate","alternate-reverse"].map((value)=>({value,label:value}))})
  ); parent.append(playback);
  timeline.labels ||= {};
  const labels = section(t("timelineLabels"));
  for (const [name, time] of Object.entries(timeline.labels)) {
    const row = document.createElement("div"); row.className = "form-grid";
    row.append(
      field(t("labelName"), name, (value) => {
        const next = value.trim();
        if (!next || (next !== name && Object.hasOwn(timeline.labels, next))) return;
        updateNode(node.id, (target) => { const items = ensureAnimation(target).timeline.labels; const current = items[name]; delete items[name]; items[next] = current; });
      }),
      field(t("milliseconds"), time, (value) => updateNode(node.id, (target) => { ensureAnimation(target).timeline.labels[name] = Math.max(0, Number(value) || 0); }), { type:"number", min:0, max:60000 })
    );
    const remove = document.createElement("button"); remove.type="button"; remove.className="btn btn-link btn-sm text-button danger"; remove.textContent=t("remove");
    remove.addEventListener("click",()=>mutate(()=>delete node.animation.timeline.labels[name])); row.append(remove); labels.append(row);
  }
  const addLabel = document.createElement("button"); addLabel.type="button"; addLabel.className="btn btn-outline-secondary w-100"; setIconLabel(addLabel,"plus",t("addLabel"));
  addLabel.addEventListener("click",()=>mutate(()=>{const items=ensureAnimation(node).timeline.labels;let name="label",index=1;while(Object.hasOwn(items,name))name="label-"+(++index);items[name]=Math.round((Number(timeline.duration)||700)/2);}));
  labels.append(addLabel); parent.append(labels);
}
function renderTimeline() {
  const dock=$("#timelineDock");
  const node=findNode(state.selected)?.node;
  const settings=$("#timelineSettings");
  if (!node?.animation || state.task !== "animation" || !state.motionAdvanced) { $("#trackList").replaceChildren(); $("#timelineLabels").replaceChildren(); settings.replaceChildren(); settings.hidden=true; delete settings.dataset.node; dock.hidden=true; $(".canvas-area").classList.remove("has-timeline"); return; }
  if (settings.dataset.node !== node.id) { settings.replaceChildren(); renderAnimationAdvanced(settings,node); settings.dataset.node=node.id; settings.hidden=false; }
  const timeline=node.animation.timeline||{};
  const tracks=collectTimelineTracks(timeline);
  const duration=Math.max(1,Number(timeline.duration)||700);
  const scrubber=$("#timelineScrubber");
  const progress=Math.min(1000,Math.max(0,Number(scrubber.value)||0))/10;
  $("#timelineDuration").textContent=duration+" ms";
  $("#timelineTime").textContent=Math.round(progress/100*duration)+" ms";
  const list=$("#trackList"); list.replaceChildren();
  const ruler=document.createElement("div");ruler.className="timeline-ruler";ruler.append(document.createElement("span"));
  for(const point of [0,25,50,75,100]){const mark=document.createElement("span");mark.textContent=Math.round(duration*point/100)+" ms";mark.style.insetInlineStart=point+"%";ruler.append(mark);}
  list.append(ruler);
  const labelList=$("#timelineLabels");labelList.replaceChildren();
  for(const [name,time] of Object.entries(timeline.labels||{})){const chip=document.createElement("span");chip.className="timeline-label-chip";const label=document.createElement("strong");label.textContent=name;const position=document.createElement("small");position.textContent=Math.round(Number(time)||0)+" ms";chip.append(label,position);labelList.append(chip);}
  for(const entry of tracks){
    const track=entry.track;
    const row=document.createElement("div");row.className="track-row";
    const title=document.createElement("span");title.className="track-title";if(entry.label){const label=document.createElement("small");label.textContent=entry.label;title.append(label);}const target=document.createElement("span");target.textContent=track.target||"self";const property=document.createElement("strong");property.textContent=track.property||"";title.append(target,property);
    const lane=document.createElement("div");lane.className="track-lane";lane.dataset.track=track.id;
    const playhead=document.createElement("span");playhead.className="timeline-playhead";playhead.style.insetInlineStart=progress+"%";lane.append(playhead);
    for(const frame of track.keyframes||[]){const local=Number(frame.offset??frame.at??0);const marker=document.createElement("span");marker.className="keyframe";marker.draggable=true;marker.dataset.track=track.id;marker.dataset.offset=local;marker.style.insetInlineStart=Math.max(0,Math.min(100,(entry.start+local*entry.duration)/duration*100))+"%";marker.title=Math.round((entry.start+local*entry.duration)/duration*100)+"%: "+String(frame.value??"");marker.setAttribute("aria-label",t("keyframePosition")+" "+Math.round(local*100)+"%");lane.append(marker);}
    row.append(title,lane);list.append(row);
  }
  dock.hidden=false;$(".canvas-area").classList.add("has-timeline");
}
function scheduleFrameSeek(value) {
  const frame=$("#previewFrame");
  frame.contentWindow?.postMessage({type:"edgepress:seek",id:state.selected,progress:Number(value)/1000},location.origin);
  const duration=Number(findNode(state.selected)?.node.animation?.timeline?.duration)||700;
  $("#timelineTime").textContent=Math.round(Number(value)/1000*duration)+" ms";
  for(const playhead of $$(".timeline-playhead"))playhead.style.insetInlineStart=Number(value)/10+"%";
}
function openPicker() { $("#elementPicker").hidden=false; $("#elementSearch").focus(); renderElementOptions(); }
function renderElementOptions(filter="") {
  const box=$("#elementOptions");box.replaceChildren();
  for(const type of elementTypes.filter((item)=>`${words[state.locale]?.elements?.[item]||item} ${item} ${words[state.locale]?.descriptions?.[item]||""}`.toLowerCase().includes(filter.toLowerCase()))){
    const button=document.createElement("button");button.type="button";button.className="element-option";button.dataset.type=type;
    const title=document.createElement("strong");title.textContent=words[state.locale]?.elements?.[type]||type;
    const description=document.createElement("span");description.textContent=words[state.locale]?.descriptions?.[type]||"";
    button.append(title,description);box.append(button);
  }
}
function createNode(type) {
  const defaults={heading:{text:t("newHeading"),level:2},text:{text:t("newText")},link:{text:t("newLink"),href:"#"},button:{text:t("newButton")},image:{src:"",alt:""},video:{src:""},audio:{src:""},item:{text:t("newItem")},option:{text:t("newOption")},component:{component:""}};
  return {id:makeId(),type,props:clone(defaults[type]||{}),children:[]};
}
function insertElement(type, parentId = null) {
  const node=createNode(type);
  mutate(()=>{
    const explicit=parentId?findNode(parentId):null;
    const selected=findNode(state.selected);
    const parentCandidate=explicit?.node || (!parentId ? selected?.node : null);
    if(parentCandidate&&["container","section","list","item","component"].includes(parentCandidate.type)){
      parentCandidate.children ||= [];parentCandidate.children.push(node);
    } else if(selected&&!parentId){selected.parent.splice(selected.index+1,0,node);}
    else ensureBlocks().elements.push(node);
    state.selected=node.id;
  });
  $("#elementPicker").hidden=true;setPane("layersPane");setTask("properties");
}
function moveElement(sourceId,targetId,asChild=false) {
  if(sourceId===targetId)return;
  const source=findNode(sourceId),target=findNode(targetId);if(!source||!target)return;
  if(asChild){let current=target.node;while(current){if(current.id===sourceId)return;current=findNode(current.id)?.owner;} }
  mutate(()=>{
    const [node]=source.parent.splice(source.index,1);
    const fresh=findNode(targetId);
    if(!fresh)return;
    if(asChild){fresh.node.children ||= [];fresh.node.children.push(node);}else fresh.parent.splice(fresh.index,0,node);
  });
}
function moveIndex(id,direction){const found=findNode(id);if(!found||found.markdown)return;const next=found.index+(direction==="up"?-1:1);if(next<0||next>=found.parent.length)return;mutate(()=>{const [node]=found.parent.splice(found.index,1);found.parent.splice(next,0,node);});}
function duplicateTree(source) {
  const copy=clone(source), ids=new Map();
  const collect=(node)=>{const previous=node.id;node.id=makeId();ids.set(previous,node.id);for(const child of node.children||[])collect(child);};collect(copy);
  const rewrite=(value)=>{if(typeof value==="string"&&value.startsWith("#")&&ids.has(value.slice(1)))return `#${ids.get(value.slice(1))}`;if(Array.isArray(value))return value.map(rewrite);if(value&&typeof value==="object")return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,rewrite(item)]));return value;};
  const update=(node)=>{node.interactions=rewrite(node.interactions);node.animation=rewrite(node.animation);node.bindings=rewrite(node.bindings);for(const child of node.children||[])update(child);};update(copy);return copy;
}
function updateMarkdownSelection(id, source) {
  const found = findNode(id);
  if (!found?.markdown) return;
  const before = snapshot();
  state.raw = replaceMarkdownNode(state.raw, found.node, source);
  state.markdownNodes = getMarkdownNodes(state.raw);
  state.selected = state.markdownNodes.find((node) => node.id === id)?.id || null;
  commitHistory(before); dirty(); renderLayers();
  if (!state.selected) renderInspector();
  if (!$("#markdownDock").hidden) $("#markdownEditor").value = state.raw;
}
function duplicateSelected() {
  const found=findNode(state.selected);if(!found)return;
  if(found.markdown){
    const before=snapshot();state.raw=duplicateMarkdownNode(state.raw,found.node);state.markdownNodes=getMarkdownNodes(state.raw);
    state.selected=state.markdownNodes.find((node)=>node.start>found.node.start&&node.source===found.node.source)?.id||found.node.id;
    commitHistory(before);dirty();renderLayers();renderInspector();return;
  }
  mutate(()=>{const copy=duplicateTree(found.node);found.parent.splice(found.index+1,0,copy);state.selected=copy.id;});
}
function deleteSelected() {
  const found=findNode(state.selected);if(!found)return;
  if(found.markdown){const before=snapshot();state.raw=replaceMarkdownNode(state.raw,found.node,"");state.markdownNodes=getMarkdownNodes(state.raw);state.selected=null;commitHistory(before);dirty();renderLayers();renderInspector();if(!$("#markdownDock").hidden)$("#markdownEditor").value=state.raw;return;}
  mutate(()=>{found.parent.splice(found.index,1);state.selected=null;});
}
async function pushDraft() {
  if(!state.current)return;
  const sequence=++state.previewSeq;setSaveState(t("rendering"),"dirty");
  try {
    const result=await request("/__edgepress/api/draft",{method:"PUT",body:JSON.stringify({file:state.current.file,raw:state.raw,blocks:state.blocks})});
    if(sequence!==state.previewSeq)return;
    $("#previewFrame").src=result.preview;setSaveState(t("unsaved"),"dirty");
  } catch(error) { setSaveState(error.message,"error"); }
}
async function save() {
  if(!state.current)return;
  clearTimeout(state.draftTimer);setSaveState(t("saving"));
  try {
    const result=await request("/__edgepress/api/save",{method:"POST",body:JSON.stringify({file:state.current.file,raw:state.raw,blocks:state.blocks})});
    state.current=result;state.raw=result.raw;state.blocks=result.blocks;state.markdownNodes=getMarkdownNodes(state.raw);state.undo=[];state.redo=[];clean();renderDocumentList();renderLayers();renderInspector();
    await reloadPreview(result.url);
  } catch(error) { setSaveState(error.message,"error"); }
}
async function reloadPreview(route=state.current?.url||"/") {
  $("#previewFrame").src=previewUrl(route,Date.now());
}
async function loadDocument(file, force = false) {
  if(!force&&state.dirty&&!confirm(t("discardChanges")))return;
  const loadId = ++state.documentLoadId;
  try {
    const doc=await request(`/__edgepress/api/document?file=${encodeURIComponent(file)}`);
    if (loadId !== state.documentLoadId) return;
    state.current=doc;state.raw=doc.raw;state.blocks=doc.blocks;state.markdownNodes=getMarkdownNodes(state.raw);state.selected=null;state.multi.clear();state.undo=[];state.redo=[];state.task="properties";state.motionAdvanced=false;for(const button of $$(".task-tabs [data-task]")){const active=button.dataset.task==="properties";button.classList.toggle("is-active",active);button.classList.toggle("active",active);}clean();
    $("#timelineSettings").replaceChildren();$("#timelineSettings").hidden=true;delete $("#timelineSettings").dataset.node;
    $("#canvasPageTitle").textContent=doc.title;$("#markdownEditor").value=doc.raw;$("#emptyState").hidden=true;$("#previewFrame").hidden=false;
    renderDocumentList($("#pageSearch").value);renderLayers();renderInspector();renderTimeline();
    await reloadPreview(doc.url);
    if (loadId !== state.documentLoadId) return;
    $("#documentSelect").value=file;
  }catch(error){if (loadId === state.documentLoadId) setSaveState(error.message,"error");}
}
async function refreshDocuments(selectFile) {
  const refreshId = ++state.documentLoadId;
  const docs = await request("/__edgepress/api/documents");
  if (refreshId !== state.documentLoadId) return;
  state.docs=docs;renderDocumentList($("#pageSearch").value);
  const file=selectFile||state.current?.file||state.docs[0]?.file;
  if(file)await loadDocument(file,true);else{$("#emptyState").hidden=false;$("#previewFrame").hidden=true;}
}
async function createPage() {
  const title=$("#newPageTitle").value.trim();if(!title)return;
  try {const doc=await request("/__edgepress/api/new",{method:"POST",body:JSON.stringify({title,kind:"page",language:state.project.language})});$("#newPageDialog").close();$("#newPageTitle").value="";await refreshDocuments(doc.file);}
  catch(error){setSaveState(error.message,"error");}
}
async function deleteDocument(file) {
  const documentInfo = state.docs.find((item) => item.file === file);
  if (!documentInfo || !confirm(t("deletePageConfirm"))) return;
  if (state.current?.file === file && state.dirty && !confirm(t("discardChanges"))) return;
  try {
    await request("/__edgepress/api/delete", { method: "POST", body: JSON.stringify({ file }) });
    if (state.current?.file === file) { state.current = null; state.raw = ""; state.blocks = null; state.markdownNodes = []; state.selected = null; state.dirty = false; }
    setSaveState(t("pageDeleted"));
    await refreshDocuments();
  } catch (error) { setSaveState(error.message, "error"); }
}
function renderCommands(filter="") {
  const box=$("#commandOptions");box.replaceChildren();box.className="command-list";
  const commands=[
    ["newPage","newPage","Ctrl+Alt+N",()=>openNewPage()],
    ["addElement","addElement","",()=>openPicker()],
    ["markdown","markdown","",()=>openMarkdown()],
    ["interactions","interactions","",()=>setTask("interactions")],
    ["motion","motion","",()=>setTask("animation")],
    ["save","save","Ctrl+S",()=>save()],
    ["preview","preview","",()=>reloadPreview()],
    ["build","build","",()=>runBuild()],
    ["layers","layers","",()=>setPane("layersPane")],
    ["pages","pages","",()=>setPane("pagesPane")]
  ].filter((entry)=>`${t(entry[0])} ${t(entry[1])}`.toLowerCase().includes(filter.toLowerCase()));
  for(const [label,_,shortcut,run] of commands){const button=document.createElement("button");button.type="button";button.className="command-item";const name=document.createElement("span");name.textContent=t(label);const hint=document.createElement("small");hint.textContent=shortcut;button.append(name,hint);button.addEventListener("click",()=>{$("#commandPalette").hidden=true;run();});box.append(button);}
}
function openNewPage() { const dialog=$("#newPageDialog"); if(dialog.showModal)dialog.showModal();else dialog.setAttribute("open",""); $("#newPageTitle").focus(); }
async function openPluginSettings() {
  const dialog = $("#pluginSettingsDialog");
  const status = $("#pluginSettingsStatus");
  status.textContent = ""; status.dataset.state = "";
  try {
    const settings = await request("/__edgepress/api/plugins");
    state.pluginSettings = settings;
    $("#pluginSearchEnabled").checked = settings.search.enabled;
    $("#pluginSearchLimit").value = settings.search.maxResults;
    $("#pluginRssEnabled").checked = settings.rss.enabled;
    $("#pluginSitemapEnabled").checked = settings.sitemap.enabled;
    $("#pluginConsentEnabled").checked = settings.consent.enabled;
    $("#pluginConsentVersion").value = settings.consent.version;
    $("#pluginConsentExpiry").value = settings.consent.expiryDays;
    $("#pluginConsentBanner").checked = settings.consent.showBanner;
    $("#pluginTocEnabled").checked = settings.toc.enabled;
    $("#pluginDataSaverEnabled").checked = settings.dataSaver.enabled;
    $("#pluginDataSaverMode").value = settings.dataSaver.mode;
    renderInspector();
    if (dialog.showModal) dialog.showModal(); else dialog.setAttribute("open", "");
  } catch (error) {
    status.textContent = `${t("pluginsError")} ${error.message}`; status.dataset.state = "error";
  }
}
async function savePluginSettings() {
  const button = $("#savePluginSettings");
  const status = $("#pluginSettingsStatus");
  button.disabled = true; status.textContent = t("savingPlugins"); status.dataset.state = "";
  try {
    clearTimeout(state.draftTimer);
    if (state.dirty) await pushDraft();
    const settings = {
      search: { enabled: $("#pluginSearchEnabled").checked, maxResults: Number($("#pluginSearchLimit").value) || 8 },
      rss: { enabled: $("#pluginRssEnabled").checked },
      sitemap: { enabled: $("#pluginSitemapEnabled").checked },
      consent: { enabled: $("#pluginConsentEnabled").checked, version: Number($("#pluginConsentVersion").value) || 1, expiryDays: Number($("#pluginConsentExpiry").value) || 180, showBanner: $("#pluginConsentBanner").checked },
      toc: { enabled: $("#pluginTocEnabled").checked },
      dataSaver: { enabled: $("#pluginDataSaverEnabled").checked, mode: $("#pluginDataSaverMode").value }
    };
    const result = await request("/__edgepress/api/plugins", { method: "PUT", body: JSON.stringify(settings) });
    state.pluginSettings = result.settings;
    status.textContent = `${t("pluginsSaved")} (${result.durationMs} ms)`;
    if (state.current) {
      renderInspector();
      await reloadPreview(state.current.url);
    }
  } catch (error) {
    status.textContent = `${t("pluginsError")} ${error.message}`; status.dataset.state = "error";
  } finally { button.disabled = false; }
}
function openMarkdown() { $("#markdownDock").hidden=false;$(".canvas-area").classList.add("has-markdown");$("#markdownEditor").value=state.raw;$("#markdownTab").classList.add("active");$("#visualTab").classList.remove("active");$("#markdownTab").setAttribute("aria-selected","true");$("#visualTab").setAttribute("aria-selected","false");$("#markdownEditor").focus(); }
async function runBuild() { const button=$("#buildButton");button.disabled=true;setSaveState(t("building"));try{const result=await request("/__edgepress/api/build",{method:"POST",body:"{}"});setSaveState(`${t("built")} (${result.durationMs} ms)`);if(state.current&&!state.dirty)await reloadPreview(state.current.url);}catch(error){setSaveState(error.message,"error");}finally{button.disabled=false;} }
function dismissTransientUi() {
  let handled = false;
  let focusTarget = null;
  const interaction = $("#interactionWorkspace");
  if (!interaction.hidden) {
    setTask("properties");
    focusTarget = $(".task-tabs [data-task='properties']");
    handled = true;
  }
  const picker = $("#elementPicker");
  if (!picker.hidden) { picker.hidden = true; focusTarget ||= $("#insertElementButton"); handled = true; }
  const commands = $("#commandPalette");
  if (!commands.hidden) { commands.hidden = true; focusTarget ||= $("#commandButton"); handled = true; }
  for (const id of ["newPageDialog", "pluginSettingsDialog"]) {
    const dialog = $("#" + id);
    if (dialog.open || dialog.hasAttribute("open")) {
      if (typeof dialog.close === "function" && dialog.open) dialog.close();
      else dialog.removeAttribute("open");
      handled = true;
    }
  }
  const markdown = $("#markdownDock");
  if (!markdown.hidden) {
    markdown.hidden = true;
    $(".canvas-area").classList.remove("has-markdown");
    $("#markdownTab").classList.remove("active");
    $("#visualTab").classList.add("active");
    $("#markdownTab").setAttribute("aria-selected", "false");
    $("#visualTab").setAttribute("aria-selected", "true");
    focusTarget ||= $("#visualTab");
    handled = true;
  }
  const timeline = $("#timelineDock");
  if (!timeline.hidden) { timeline.hidden = true; $(".canvas-area").classList.remove("has-timeline"); handled = true; }
  const inspector = $(".inspector");
  if (inspector.classList.contains("is-open")) { inspector.classList.remove("is-open"); focusTarget ||= $("#openInspector"); handled = true; }
  const leftPanel = $(".left-panel");
  if (leftPanel.classList.contains("is-open")) { leftPanel.classList.remove("is-open"); focusTarget ||= $("#openLeftPanel"); handled = true; }
  if (focusTarget && !document.querySelector("dialog[open]")) focusTarget.focus();
  return handled;
}
function handleEditorKey(event) {
  if (event.key === "Escape") {
    if (dismissTransientUi()) event.preventDefault();
    return;
  }
  const command = event.ctrlKey || event.metaKey;
  const editingText = event.target.closest?.("input,textarea,select,[contenteditable=true]");
  if (editingText && !(command && ["s", "k"].includes(event.key.toLowerCase()))) return;
  if (command && event.key.toLowerCase() === "s") { event.preventDefault(); save(); }
  else if (command && event.key.toLowerCase() === "z" && !event.shiftKey) { event.preventDefault(); undo(); }
  else if (command && (event.key.toLowerCase() === "z" && event.shiftKey || event.key.toLowerCase() === "y")) { event.preventDefault(); redo(); }
  else if (command && event.key.toLowerCase() === "k") { event.preventDefault(); openCommands(); }
  else if (command && event.altKey && event.key.toLowerCase() === "n") { event.preventDefault(); openNewPage(); }
  else if (command && event.key.toLowerCase() === "d") { event.preventDefault(); duplicateSelected(); }
  else if (event.altKey && event.key === "ArrowUp") { event.preventDefault(); moveIndex(state.selected, "up"); }
  else if (event.altKey && event.key === "ArrowDown") { event.preventDefault(); moveIndex(state.selected, "down"); }
  else if ((event.key === "Delete" || event.key === "Backspace") && state.selected) { event.preventDefault(); deleteSelected(); }
}
function installListeners() {
  $("#pageSearch").addEventListener("input",(event)=>renderDocumentList(event.target.value));
  $("#layerSearch").addEventListener("input",(event)=>renderLayers(event.target.value));
  $("#assetSearch").addEventListener("input",renderAssets);
  $("#documentSelect").addEventListener("change",(event)=>loadDocument(event.target.value));
  $("#pageList").addEventListener("click",(event)=>{const remove=event.target.closest("[data-delete-page]");if(remove){event.preventDefault();event.stopPropagation();deleteDocument(remove.dataset.deletePage);return;}const button=event.target.closest("[data-file]");if(button)loadDocument(button.dataset.file);});
  $("#leftPanel");
  for(const button of $$(".left-tabs [data-pane]"))button.addEventListener("click",()=>setPane(button.dataset.pane));
  for(const button of $$(".task-tabs [data-task]"))button.addEventListener("click",()=>setTask(button.dataset.task));
  $("#layerList").addEventListener("click",(event)=>{const remove=event.target.closest("[data-delete]");if(remove){selectionFromFrame(remove.dataset.delete);deleteSelected();return;}const duplicate=event.target.closest("[data-duplicate]");if(duplicate){selectionFromFrame(duplicate.dataset.duplicate);duplicateSelected();return;}const move=event.target.closest("[data-move]");if(move){moveIndex(move.dataset.id,move.dataset.move);return;}const row=event.target.closest("[data-id]");if(row){selectionFromFrame(row.dataset.id);setTask("properties");}});
  $("#layerList").addEventListener("dragstart",(event)=>{const row=event.target.closest("[data-id]");if(row){state.draggedId=row.dataset.id;event.dataTransfer.setData("text/plain",state.draggedId);event.dataTransfer.effectAllowed="move";}});
  $("#layerList").addEventListener("dragover",(event)=>{if(event.target.closest("[data-id]"))event.preventDefault();});
  $("#layerList").addEventListener("drop",(event)=>{const row=event.target.closest("[data-id]");if(!row||!state.draggedId)return;event.preventDefault();const target=findNode(row.dataset.id);moveElement(state.draggedId,row.dataset.id,Boolean(target&&["container","section","list","component"].includes(target.node.type)));state.draggedId=null;});
  $("#assetList").addEventListener("click",(event)=>{const button=event.target.closest("[data-url]");if(!button)return;const current=findNode(state.selected)?.node;const mediaType=/\.(?:mp4|webm)$/i.test(button.dataset.file||"")?"video":/\.(?:mp3|m4a|ogg|wav)$/i.test(button.dataset.file||"")?"audio":"image";if(current?.type===mediaType){updateNode(current.id,(target)=>{target.props ||= {};target.props.src=button.dataset.url;if(mediaType==="image"&&!target.props.alt)target.props.alt=button.dataset.file||"";});return;}insertElement(mediaType);const node=findNode(state.selected)?.node;if(node?.type===mediaType)updateNode(node.id,(target)=>{target.props.src=button.dataset.url;target.props.alt=mediaType==="image"?(button.dataset.file||""):"";});});
  $("#componentList").addEventListener("click",(event)=>{const button=event.target.closest("[data-component]");if(!button)return;insertElement("component");const node=findNode(state.selected)?.node;if(node?.type==="component")updateNode(node.id,(target)=>{target.props.component=button.dataset.component;});});
  for(const button of $$("[data-width]"))button.addEventListener("click",()=>{for(const item of $$("[data-width]")){const active=item===button;item.classList.toggle("is-active",active);item.classList.toggle("active",active);}$("#previewFrame").style.width=button.dataset.width;state.viewport=button.dataset.width==="390px"?"mobile":button.dataset.width==="768px"?"tablet":"desktop";renderInspector();});
  $("#insertElementButton").addEventListener("click",openPicker);$("#addElementInline").addEventListener("click",openPicker);
  $("#assetUpload").addEventListener("change",async(event)=>{const file=event.target.files?.[0];if(file)await uploadAsset(file);event.target.value="";});
  $("#elementOptions").addEventListener("click",(event)=>{const button=event.target.closest("[data-type]");if(button)insertElement(button.dataset.type);});
  $("#elementSearch").addEventListener("input",(event)=>renderElementOptions(event.target.value));
  $("#closeElementPicker").addEventListener("click",()=>$("#elementPicker").hidden=true);
  $("#newPageButton").addEventListener("click",openNewPage);$("#addPageInline").addEventListener("click",openNewPage);$("#emptyNewPage").addEventListener("click",openNewPage);
  $("#pluginSettingsButton").addEventListener("click",openPluginSettings);$("#closePluginSettings").addEventListener("click",()=>$("#pluginSettingsDialog").close());$("#cancelPluginSettings").addEventListener("click",()=>$("#pluginSettingsDialog").close());$("#savePluginSettings").addEventListener("click",savePluginSettings);
  $("#newPageForm").addEventListener("submit",(event)=>{event.preventDefault();if(event.submitter?.value==="cancel"){const dialog=$("#newPageDialog");if(dialog.open)dialog.close();else dialog.removeAttribute("open");return;}createPage();});
  $("#markdownTab").addEventListener("click",openMarkdown);$("#visualTab").addEventListener("click",()=>{$("#markdownDock").hidden=true;$(".canvas-area").classList.remove("has-markdown");$("#visualTab").classList.add("active");$("#markdownTab").classList.remove("active");$("#visualTab").setAttribute("aria-selected","true");$("#markdownTab").setAttribute("aria-selected","false");});$("#closeMarkdown").addEventListener("click",()=>{$("#markdownDock").hidden=true;$(".canvas-area").classList.remove("has-markdown");$("#visualTab").classList.add("active");$("#markdownTab").classList.remove("active");$("#visualTab").setAttribute("aria-selected","true");$("#markdownTab").setAttribute("aria-selected","false");});
  $("#markdownEditor").addEventListener("focus",beginFieldEdit);$("#markdownEditor").addEventListener("input",(event)=>{state.raw=event.target.value;state.markdownNodes=getMarkdownNodes(state.raw);dirty();renderLayers();});$("#markdownEditor").addEventListener("change",endFieldEdit);$("#markdownEditor").addEventListener("blur",endFieldEdit);
  $("#saveButton").addEventListener("click",save);$("#undoButton").addEventListener("click",undo);$("#redoButton").addEventListener("click",redo);$("#buildButton").addEventListener("click",runBuild);$("#previewButton").addEventListener("click",()=>{state.previewMode=!state.previewMode;const button=$("#previewButton");button.textContent=t(state.previewMode?"edit":"preview");button.dataset.mode=state.previewMode?"preview":"edit";$("#previewFrame").contentWindow?.postMessage({type:"edgepress:mode",mode:state.previewMode?"preview":"edit"},location.origin);});
  $("#motionButton").addEventListener("click",()=>setTask("animation"));$("#playTimeline").addEventListener("click",()=>$("#previewFrame").contentWindow?.postMessage({type:"edgepress:play",id:state.selected},location.origin));$("#pauseTimeline").addEventListener("click",()=>$("#previewFrame").contentWindow?.postMessage({type:"edgepress:pause",id:state.selected},location.origin));$("#reverseTimeline").addEventListener("click",()=>$("#previewFrame").contentWindow?.postMessage({type:"edgepress:reverse",id:state.selected},location.origin));$("#timelineScrubber").addEventListener("input",(event)=>scheduleFrameSeek(event.target.value));
  $("#closeTimeline").addEventListener("click",()=>{state.motionAdvanced=false;$("#timelineDock").hidden=true;$("#timelineSettings").hidden=true;$("#timelineSettings").replaceChildren();delete $("#timelineSettings").dataset.node;$(".canvas-area").classList.remove("has-timeline");});
  $("#closeInteractionWorkspace").addEventListener("click",()=>{setTask("properties");$(".task-tabs [data-task='properties']")?.focus();});
  $("#trackList").addEventListener("dragstart",(event)=>{const frame=event.target.closest(".keyframe");if(frame){event.dataTransfer.setData("text/plain",JSON.stringify({track:frame.dataset.track,from:Number(frame.dataset.offset)}));event.dataTransfer.effectAllowed="move";}});
  $("#trackList").addEventListener("dragover",(event)=>{if(event.target.closest(".track-lane"))event.preventDefault();});
  $("#trackList").addEventListener("drop",(event)=>{const lane=event.target.closest(".track-lane");if(!lane)return;event.preventDefault();let data;try{data=JSON.parse(event.dataTransfer.getData("text/plain"));}catch{return;}if(!data.track)return;const rect=lane.getBoundingClientRect();if(rect.width<=0)return;const progress=Math.min(1,Math.max(0,(event.clientX-rect.left)/rect.width));const node=findNode(state.selected)?.node;if(!node?.animation)return;const entry=collectTimelineTracks(node.animation.timeline).find((item)=>item.track.id===data.track);const frame=entry?.track.keyframes?.find((item)=>Number(item.offset??item.at??0)===data.from);if(frame)mutate(()=>{frame.offset=Math.round(Math.min(1,Math.max(0,(progress*(Number(node.animation.timeline.duration)||700)-entry.start)/entry.duration))*100)/100;});});
  $("#saveComponentButton").addEventListener("click",saveComponent);$("#commandButton").addEventListener("click",()=>openCommands());$("#commandSearch").addEventListener("input",(event)=>renderCommands(event.target.value));
  $("#commandPalette").addEventListener("keydown",(event)=>{if(event.key==="Enter")$(".command-item",event.currentTarget)?.click();});
  $("#openInspector").addEventListener("click",()=>$(".inspector").classList.add("is-open"));$("#closeInspector").addEventListener("click",()=>$(".inspector").classList.remove("is-open"));$("#openLeftPanel").addEventListener("click",()=>$(".left-panel").classList.toggle("is-open"));
  $("#previewFrame").addEventListener("load",()=>{const frame=$("#previewFrame").contentWindow;frame?.postMessage({type:"edgepress:mode",mode:state.previewMode?"preview":"edit"},location.origin);const node=findNode(state.selected)?.node;if(node&&!state.previewMode)frame?.postMessage({type:"edgepress:select",id:node.id},location.origin);if(state.task==="animation"&&node?.animation)scheduleFrameSeek($("#timelineScrubber").value);});
  window.addEventListener("message",(event)=>{
    if(event.origin!==location.origin||event.source!==$("#previewFrame").contentWindow)return;
    const data=event.data||{};
    if (data.type === "edgepress:escape") { dismissTransientUi(); return; }
    if (data.type === "edgepress:shortcut") {
      handleEditorKey({ ...data, target: { closest: () => null }, preventDefault() {} });
      return;
    }
    if(data.type==="edgepress:select")selectionFromFrame(data.id);
    if(data.type==="edgepress:markdown-edit"){
      selectionFromFrame(data.id);setTask("properties");$(".inspector").classList.add("is-open");
      requestAnimationFrame(()=>$("#inspectorBody textarea")?.focus());
    }
    if(data.type==="edgepress:delete"||data.type==="edgepress:duplicate"){
      selectionFromFrame(data.id);if(data.type==="edgepress:delete")deleteSelected();else duplicateSelected();
    }
    if(data.type==="edgepress:text"){
      const node=findNode(data.id)?.node;
      if(node&&node.props.text!==data.text){const before=snapshot();node.props.text=data.text;commitHistory(before);dirty();renderLayers();renderInspector();}
    }
    if(data.type==="edgepress:move"){
      const node=findNode(data.id)?.node;
      if(node){const before=snapshot();const style=node.props.style||{};node.props.style={...style,position:"relative",left:`${(parseFloat(style.left)||0)+Math.round(data.x)}px`,top:`${(parseFloat(style.top)||0)+Math.round(data.y)}px`};commitHistory(before);dirty();renderInspector();}
    }
    if(data.type==="edgepress:resize"){
      const node=findNode(data.id)?.node;
      if(node){const before=snapshot();node.props.style={...(node.props.style||{}),width:data.width,height:data.height};commitHistory(before);dirty();renderInspector();}
    }
    if(data.type==="edgepress:animationerror")setSaveState(data.message||t("animationError"),"error");
  });
  window.addEventListener("keydown",handleEditorKey);
}
function undo() { const previous=state.undo.pop();if(!previous)return;state.redo.push(snapshot());state.raw=previous.raw;state.blocks=clone(previous.blocks);state.markdownNodes=getMarkdownNodes(state.raw);state.selected=previous.selected;$("#markdownEditor").value=state.raw;dirty();renderLayers();renderInspector();renderTimeline();renderHistory(); }
function redo() { const next=state.redo.pop();if(!next)return;state.undo.push(snapshot());state.raw=next.raw;state.blocks=clone(next.blocks);state.markdownNodes=getMarkdownNodes(state.raw);state.selected=next.selected;$("#markdownEditor").value=state.raw;dirty();renderLayers();renderInspector();renderTimeline();renderHistory(); }
async function openAssets() { try{state.assets=await request("/__edgepress/api/assets");renderAssets();}catch(error){setSaveState(error.message,"error");} }
async function openComponents() { try{state.components=await request("/__edgepress/api/components");renderComponents();}catch(error){setSaveState(error.message,"error");} }
async function uploadAsset(file) {
  const input=$("#assetUpload");
  input.disabled=true;setSaveState(t("uploading"));
  try {
    const dataUrl=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result||""));reader.onerror=()=>reject(reader.error||new Error("File read failed"));reader.readAsDataURL(file);});
    const data=dataUrl.slice(dataUrl.indexOf(",")+1);
    const asset=await request("/__edgepress/api/assets",{method:"POST",body:JSON.stringify({name:file.name,type:file.type,data})});
    const type=file.type.startsWith("video/")?"video":file.type.startsWith("audio/")?"audio":file.type==="application/pdf"?"link":"image";
    const current=findNode(state.selected)?.node;
    if(current?.type===type)updateNode(current.id,(target)=>{target.props ||= {};if(type==="link"){target.props.href=asset.url;target.props.text ||= file.name;}else{target.props.src=asset.url;if(type==="image"&&!target.props.alt)target.props.alt=file.name;}});
    else if(type==="link"){insertElement("link");const node=findNode(state.selected)?.node;if(node)updateNode(node.id,(target)=>{target.props.href=asset.url;target.props.text=file.name;});}
    else {insertElement(type);const node=findNode(state.selected)?.node;if(node)updateNode(node.id,(target)=>{target.props.src=asset.url;if(type==="image")target.props.alt=file.name;});}
    await openAssets();setSaveState(`${file.name}: ${t("saved")}`);
  } catch(error) { setSaveState(error.message,"error"); }
  finally { input.disabled=false; }
}
async function saveComponent() {
  const node=findNode(state.selected)?.node;if(!node)return;
  const title=prompt(t("componentName"),node.props?.text||words[state.locale]?.elements?.[node.type]||node.type);if(!title)return;
  try{await request("/__edgepress/api/components",{method:"POST",body:JSON.stringify({title,elements:[clone(node)]})});await openComponents();setPane("componentsPane");setSaveState(t("componentSaved"));}catch(error){setSaveState(error.message,"error");}
}
function openCommands() { $("#commandPalette").hidden=false;$("#commandSearch").value="";renderCommands();$("#commandSearch").focus(); }
async function init() {
  try {
    [state.project,state.pluginSettings]=await Promise.all([request("/__edgepress/api/project"),request("/__edgepress/api/plugins")]);
    const tag=String(state.project.language||"en").toLowerCase();
    state.locale=tag.startsWith("zh-tw")||tag.startsWith("zh-hant")?"zh-TW":tag.startsWith("zh")?"zh-CN":tag.startsWith("ja")?"ja":"en";
    applyTranslations();installListeners();renderElementOptions();
    await Promise.all([openAssets(),openComponents()]);
    await refreshDocuments();
    renderHistory();
  } catch(error) { setSaveState(error.message,"error");$("#emptyState").hidden=false; }
}

init();
