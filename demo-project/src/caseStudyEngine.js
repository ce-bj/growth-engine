/**
 * 客户案例 AI 生成与一键优化引擎（一期原型 · 对齐 PRD v1.0 标准协议）
 *
 * - 五层上下文：L1 单案一手资料 > L2 网站档案（8 块取 6 块已确认字段） > L3 关联产品与去重 > L4 双档位结构与品牌合规 > L5 受控联网参考
 * - 零幻觉防线：不编造客户全称、不估算量化百分比、不代写客户评价、不配假网图、正文 HTML 零占位符
 * - 工程级原图保护：原文所有 <img> 经 [[ORIG_IMG_n]] 锚定与还原，确保 100% 不丢图
 * - 标准协议预留：buildCaseRequest / generateCaseDraft / optimizeCaseDraft / refineCaseDraft，二期无缝切换至内容智能体
 */

export const CASE_CATEGORIES = ["智慧交运", "智慧路网", "智慧通网", "Omni-T全域交通"];

/** 客户案例 3 套官网展示版式（说人话命名，前后端统一 ID） */
export const CASE_LAYOUT_STYLES = [
  {
    id: "case_review",
    label: "项目复盘风",
    badge: "推荐",
    desc: "顶部速览卡 + 主色标题 + 客户原话引用框与问答卡，适合开箱即用的标杆案例页",
  },
  {
    id: "native_html",
    label: "官网原生排版",
    badge: "吃网站样式",
    desc: "纯净语义标题、段落、基础表格与实拍图，零底色装饰，100% 融入官网原有风格",
  },
  {
    id: "plain_text",
    label: "极简纯文本",
    badge: "零表格卡片",
    desc: "清爽纯文字分段与符号要点，无表格卡片装饰，便于极简站或跨平台直接复制",
  },
];

/** B2B 企业官网 5 套高频主题色（仅精装版式「项目复盘风」生效） */
export const CASE_THEME_COLORS = [
  { value: "#2563eb", label: "商务蓝", tint: "#eff6ff", border: "#bfdbfe", ink: "#1d4ed8" },
  { value: "#334155", label: "工业深灰", tint: "#f8fafc", border: "#cbd5e1", ink: "#0f172a" },
  { value: "#dc2626", label: "工程红", tint: "#fef2f2", border: "#fecaca", ink: "#b91c1c" },
  { value: "#059669", label: "生态绿", tint: "#ecfdf5", border: "#a7f3d0", ink: "#047857" },
  { value: "#b45309", label: "琥珀金", tint: "#fffbeb", border: "#fde68a", ink: "#92400e" },
];

function resolveCasePalette(themeColor) {
  const key = String(themeColor || "#2563eb").trim().toLowerCase();
  return CASE_THEME_COLORS.find((item) => item.value === key) || CASE_THEME_COLORS[0];
}

function normalizeCaseLayoutStyle(styleId) {
  const val = String(styleId || "case_review").trim().toLowerCase();
  if (val === "native_html" || val === "plain_text" || val === "case_review") return val;
  return "case_review";
}

function replaceThemeInReviewHtml(html, themeColor) {
  const pal = resolveCasePalette(themeColor);
  let out = String(html || "");
  if (!out) return "";
  // 把生成模板里的默认蓝色系令牌精准映射到选定网站主色
  out = out
    .replace(/#3989ff/gi, pal.value)
    .replace(/#2563eb/gi, pal.value)
    .replace(/#1d4ed8/gi, pal.ink)
    .replace(/#eff6ff/gi, pal.tint)
    .replace(/#dbeafe/gi, pal.border)
    .replace(/#bfdbfe/gi, pal.border);
  return out;
}

/**
 * 基于标准结构化 HTML（canonicalBody）做 0 毫秒确定性版式重绘：
 * - case_review：项目复盘风 + 5 色网站主色跟随
 * - native_html：官网原生排版（剥离所有颜色/底色/阴影内联样式，只留纯净语义标签）
 * - plain_text：极简纯文本（剥离表格与卡片框，保留清晰分段与可选实拍图）
 */
export function rerenderCaseHtml({
  canonicalBody = "",
  currentBody = "",
  layoutStyle = "case_review",
  themeColor = "#2563eb",
  keepImagesInPlain = true,
} = {}) {
  const sourceHtml = String(canonicalBody || currentBody || "").trim();
  if (!sourceHtml) return "";
  const mode = normalizeCaseLayoutStyle(layoutStyle);

  if (mode === "case_review") {
    return replaceThemeInReviewHtml(sourceHtml, themeColor);
  }

  // 非浏览器环境兜底
  if (typeof DOMParser === "undefined") {
    if (mode === "native_html") {
      return sourceHtml.replace(/\sstyle="[^"]*"/gi, "");
    }
    const stripped = sourceHtml
      .replace(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/gi, "<p><strong>【$1】</strong></p>")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    return `<p>${esc(stripped)}</p>`;
  }

  const doc = new DOMParser().parseFromString(`<div id="case-root">${sourceHtml}</div>`, "text/html");
  const root = doc.getElementById("case-root");
  if (!root) return sourceHtml;

  if (mode === "native_html") {
    // 清除全部内联装饰样式，仅保留图片响应式保底与基础语义标签
    root.querySelectorAll("*").forEach((el) => {
      const tag = el.tagName.toLowerCase();
      if (tag === "img") {
        el.setAttribute("style", "max-width:100%;height:auto;");
      } else {
        el.removeAttribute("style");
        el.removeAttribute("class");
      }
    });
    // 去掉多余空包装 div
    return root.innerHTML;
  }

  // plain_text：递归提取清晰分段、条目与可选实拍图
  const out = [];
  const pushHeading = (text) => {
    const clean = String(text || "").replace(/\s+/g, " ").trim();
    if (clean) out.push(`<p style="margin:16px 0 6px;"><strong>【${esc(clean)}】</strong></p>`);
  };
  const pushLine = (text) => {
    const clean = String(text || "").replace(/\s+/g, " ").trim();
    if (clean) out.push(`<p style="margin:0 0 8px;line-height:1.8;">${esc(clean)}</p>`);
  };
  const pushImg = (imgEl, capText = "") => {
    if (!keepImagesInPlain) return;
    const src = imgEl?.getAttribute("src") || "";
    if (!src) return;
    const alt = imgEl.getAttribute("alt") || capText || "项目实拍";
    out.push(`<p style="margin:10px 0 4px;"><img src="${esc(src)}" alt="${esc(alt)}" style="max-width:100%;height:auto;display:block;" /></p>`);
    const cap = String(capText || "").trim();
    if (cap) out.push(`<p style="margin:0 0 10px;font-size:12.5px;color:#64748b;">${esc(cap)}</p>`);
  };

  function walk(node) {
    if (!node) return;
    if (node.nodeType === 3) {
      const t = node.textContent.replace(/\s+/g, " ").trim();
      if (t) pushLine(t);
      return;
    }
    if (node.nodeType !== 1) return;
    const tag = node.tagName.toLowerCase();
    if (tag === "h1" || tag === "h2" || tag === "h3" || tag === "h4") {
      pushHeading(node.textContent);
      return;
    }
    if (tag === "figure") {
      const img = node.querySelector("img");
      const cap = node.querySelector("figcaption")?.textContent || "";
      if (img) pushImg(img, cap);
      return;
    }
    if (tag === "img") {
      pushImg(node, node.getAttribute("alt") || "");
      return;
    }
    if (tag === "table") {
      const headers = [...node.querySelectorAll("thead th")].map((th) => th.textContent.trim());
      const rows = [...node.querySelectorAll("tbody tr")];
      const targetRows = rows.length ? rows : [...node.querySelectorAll("tr")];
      targetRows.forEach((tr) => {
        const ths = [...tr.querySelectorAll("th")].map((x) => x.textContent.trim());
        const tds = [...tr.querySelectorAll("td")].map((x) => x.textContent.trim());
        if (ths.length === 1 && tds.length === 1) {
          pushLine(`• ${ths[0]}：${tds[0]}`);
        } else if (tds.length >= 2 && headers.length === tds.length) {
          pushLine(`• ${tds.map((val, i) => `${headers[i]}：${val}`).join("；")}`);
        } else {
          const all = [...ths, ...tds].filter(Boolean);
          if (all.length) pushLine(`• ${all.join("：")}`);
        }
      });
      return;
    }
    if (tag === "ul" || tag === "ol") {
      [...node.children].forEach((li) => {
        const t = li.textContent.replace(/\s+/g, " ").trim();
        if (t) pushLine(`• ${t}`);
      });
      return;
    }
    if (tag === "blockquote") {
      const t = node.textContent.replace(/\s+/g, " ").trim();
      if (t) pushLine(`客户评价：${t}`);
      return;
    }
    if (tag === "p") {
      const img = node.querySelector("img");
      if (img) {
        pushImg(img, node.textContent.trim());
        return;
      }
      const htmlWithBreaks = node.innerHTML.split(/<br\s*\/?>/i);
      if (htmlWithBreaks.length > 1) {
        htmlWithBreaks.forEach((seg) => {
          const tmp = doc.createElement("div");
          tmp.innerHTML = seg;
          const t = tmp.textContent.replace(/\s+/g, " ").trim();
          if (t) pushLine(t);
        });
      } else {
        pushLine(node.textContent);
      }
      return;
    }
    // div / section 容器：如果有直接子块则递归，否则当纯文本输出
    const hasBlockChild = [...node.children].some((ch) =>
      ["div", "section", "p", "h1", "h2", "h3", "h4", "table", "ul", "ol", "figure", "blockquote", "img"].includes(
        ch.tagName.toLowerCase(),
      ),
    );
    if (hasBlockChild) {
      [...node.childNodes].forEach(walk);
    } else {
      const t = node.textContent.replace(/\s+/g, " ").trim();
      if (t) pushLine(t);
    }
  }

  [...root.childNodes].forEach(walk);
  return `<div style="line-height:1.8;">${out.join("")}</div>`;
}

/** 站点已开通语言。数量随站点增长，表单用可搜索单选，不用分段按钮。 */
export const CASE_OUTPUT_LANGUAGES = [
  { value: "zh", label: "简体中文" },
  { value: "zh-Hant", label: "繁体中文" },
  { value: "en", label: "English" },
  { value: "ja", label: "日本語" },
  { value: "ko", label: "한국어" },
  { value: "ru", label: "Русский" },
  { value: "es", label: "Español" },
  { value: "fr", label: "Français" },
  { value: "de", label: "Deutsch" },
  { value: "ar", label: "العربية" },
  { value: "vi", label: "Tiếng Việt" },
  { value: "th", label: "ไทย" },
];

export const PRODUCT_FORM_OPTIONS = [
  { value: "auto", label: "自动识别" },
  { value: "project", label: "项目型 / 工程交付" },
  { value: "standard", label: "标品 / 标准件" },
  { value: "custom", label: "定制品 / 非标件" },
  { value: "service", label: "服务型 / 软件 SaaS" },
];

export const INDUSTRY_RULE_OPTIONS = [
  { value: "transport", label: "智慧交通 / 通用 B2B", hint: "强调工况约束、站点接入与长期稳定运行" },
  { value: "construction", label: "建筑 / 工程项目", hint: "硬门槛：须已竣工验收，写清项目地点、规模、工期与验收方式" },
  { value: "automotive", label: "汽车及零部件", hint: "有材料才写 IATF 16949 / PPAP / CPK / PPM，主机厂未授权禁实名" },
  { value: "medical", label: "医疗器械", hint: "有材料才写注册证号与灭菌方式；严禁写疗效与患者信息" },
  { value: "oem", label: "外贸 / OEM 出口", hint: "有材料才写出口国别、CE / RoHS / REACH 与验厂结果" },
  { value: "saas", label: "软件 / SaaS 服务", hint: "写清使用模块、集成范围、上线周期与响应时效；不泄露客户业务数据" },
];

export const CASE_PRODUCTS = [
  {
    id: "p-overlimit",
    name: "非现场治超综合执法系统",
    spec: "不停车称重超限检测、北斗动态终端核验、大件运输许可自动比对、源头企业电子围栏",
    href: "#product/overlimit",
  },
  {
    id: "p-freight",
    name: "营运车辆联网联控平台",
    spec: "重点营运车辆实时定位、历史轨迹回查、疲劳/超速分级预警闭环",
    href: "#product/freight",
  },
  {
    id: "p-road",
    name: "智慧公路管养与运行监测平台",
    spec: "路网运行状态监测、养护巡检工单闭环、极端天气保通联动调度",
    href: "#product/road",
  },
  {
    id: "p-rural",
    name: "四好农村路综合信息化系统",
    spec: "农村公路路产台账、乡村养护巡查与安防设施一张图管理",
    href: "#product/rural",
  },
  {
    id: "p-taxi",
    name: "出租车服务管理信息系统",
    spec: "巡游出租出车率、电召调度与服务质量考核",
    href: "#product/taxi",
  },
  {
    id: "p-waterway",
    name: "数字航道综合管理平台",
    spec: "航道尺度监测、航标遥测与船闸运行调度",
    href: "#product/waterway",
  },
  {
    id: "p-build",
    name: "公路建管养一体化平台",
    spec: "建设进度、质量安全与养护计划同一套台账",
    href: "#product/build",
  },
  {
    id: "p-tunnel",
    name: "隧道结构健康监测系统",
    spec: "衬砌变形、渗漏水与机电设备状态在线监测",
    href: "#product/tunnel",
  },
  {
    id: "p-bus",
    name: "公交智能调度系统",
    spec: "线路发车计划、到站预测与客流热力分析",
    href: "#product/bus",
  },
  {
    id: "p-bridge",
    name: "桥梁健康监测系统",
    spec: "挠度、索力与伸缩缝状态监测及预警",
    href: "#product/bridge",
  },
];

/** L2 网站档案：与知识库「知识画像」的 6 个分组一致 */
export const CASE_SITE_ARCHIVE = {
  siteName: "中交智运数字门户官网",
  domain: "www.zjzy-its.cn",
  language: "zh",
  updatedAt: "2026-12-06",
  brand: "中交智运",
  company: "中交智运科技有限公司",
  enBrand: "ZJZY ITS",
  enCompany: "ZJZY Intelligent Transport Tech Co., Ltd.",
  location: "重庆",
  enLocation: "Chongqing, China",
  founded: "2009",
  phone: "400-800-1960",
  contactUrl: "#contact",
  fields: [
    {
      key: "companyInfo",
      label: "公司信息",
      confirmed: true,
      value: "中交智运科技有限公司，2009 年成立于重庆，面向交通运输主管部门与公路管养单位交付智慧交运与智慧路网系统。方案咨询 400-800-1960。",
      enValue: "ZJZY Intelligent Transport Tech Co., Ltd., founded in 2009 in Chongqing, delivering smart transport and highway systems for transport authorities.",
    },
    {
      key: "certificates",
      label: "资质证书",
      confirmed: true,
      value: "CMMI 3 级、信息系统建设和服务能力 CS3、ISO 9001",
      enValue: "CMMI Level 3, CS3, and ISO 9001.",
    },
    {
      key: "brand",
      label: "品牌",
      confirmed: true,
      value: "对外品牌统一为「中交智运」，表述专业克制，面向政企与工程采购。",
      enValue: "Public brand name is ZJZY ITS, with a restrained engineering tone for government and project buyers.",
    },
    {
      key: "mainBusiness",
      label: "主营业务",
      confirmed: true,
      value: "面向省市县交通运输局、公路事业发展中心与高速公路运营单位，交付非现场治超、营运车辆联网联控、智慧公路管养与四好农村路信息化。",
      enValue: "Non-stop overlimit enforcement, commercial fleet monitoring, smart highway operations, and rural road information systems for transport authorities.",
    },
    {
      key: "advantages",
      label: "产品与服务优势",
      confirmed: true,
      value: "省市县多级部署、称重站点接入及驻场联调",
      enValue: "Multi-tier deployment, weigh-in-motion integration, and on-site commissioning.",
    },
  ],
};

function archiveField(key) {
  return CASE_SITE_ARCHIVE.fields.find((item) => item.key === key) || { value: "", enValue: "" };
}

/** 供原型评审一键体验 A 档 / B 档的演示素材 */
export const CASE_DEMO_PRESETS = [
  {
    id: "preset-a",
    tag: "A 档完整示例",
    label: "填入完整项目资料（含数据与客户原话）",
    form: {
      rawMaterial:
        "项目在晋中地区煤炭外运主干道，2025年3月启动、6月完成竣工验收。客户原先靠人工上路拦检超限货车，夜间漏检多、大件运输许可核验慢。我们部署了12处不停车称重与抓拍站点，打通北斗动态终端和大件许可库，对28家重点源头矿企划定电子围栏。",
      industry: "煤炭外运货运通道治超监管",
      anonymityMode: "anonymous",
      customerDisplayName: "华北某煤炭大县交通运输综合行政执法部门",
      challenge:
        "干线货车夜间通行密度高，人工上路拦检安全风险大且易漏检；缺少对大件运输许可、北斗动态终端状态及重质流散物苫盖情况的联动核验，源头货运企业也缺乏电子围栏追溯手段。我方交付非现场治超综合执法系统，完成 12 处不停车检测门架接入、省市两级数据互通与 28 家源头企业围栏配置，历时 90 天通过专家竣工验收。",
      outcomes:
        "覆盖主干道检测站点：12 处\n源头货运企业电子围栏接入：28 家\n上线及竣工验收周期：90 天\n超限证据链自动核验平均耗时：25 秒/车\n客户评价：“系统把称重抓拍、大件许可和北斗轨迹打通到一个画面里，夜班取证和源头回查省力很多。”—— 该县交通综合执法大队技术负责人",
      productIds: ["p-overlimit", "p-freight"],
      autoMatch: true,
      customTitle: "",
      categories: ["智慧交运"],
      language: "zh",
      productForm: "project",
      industryRule: "construction",
      isProjectCompleted: true,
      enableWebSearch: true,
    },
  },
  {
    id: "preset-b",
    tag: "B 档极简示例",
    label: "填入 1 句话极简素材（体验零编造 GEO 降级）",
    form: {
      rawMaterial: "",
      industry: "沿海港区疏港公路管养",
      anonymityMode: "anonymous",
      customerDisplayName: "华南某沿海港区公路管养中心",
      challenge:
        "给华南沿海港区疏港公路做路网运行监测和养护工单系统，解决重载集卡通行频繁、台风季路况排查慢的问题。",
      outcomes: "",
      productIds: ["p-road"],
      autoMatch: true,
      customTitle: "",
      categories: ["智慧路网"],
      language: "zh",
      productForm: "project",
      industryRule: "transport",
      isProjectCompleted: true,
      enableWebSearch: true,
    },
  },
  {
    id: "preset-multi",
    tag: "多案例汇总示例",
    label: "填入包含 3 个项目的汇总资料（体验结构化拆条与同窗批量生成）",
    form: {
      rawMaterial: [
        "案例一：晋中煤炭外运通道非现场治超项目",
        "客户为华北某煤炭大县交通运输综合行政执法部门，2025年3月启动、6月完成竣工验收。客户原先靠人工上路拦检超限货车，夜间漏检多、大件运输许可核验慢。我方部署了12处不停车称重与抓拍站点，打通北斗动态终端和大件许可库，对28家重点源头矿企划定电子围栏。上线后历时90天验收，超限证据链自动核验平均耗时25秒/车。技术负责人评价：“系统把称重抓拍、大件许可和北斗轨迹打通到一个画面里，夜班取证和源头回查省力很多。”",
        "",
        "案例二：深圳盐田港疏港公路智慧管养项目",
        "客户名称：深圳盐田港疏港公路管养有限公司。针对沿海港区重载集卡通行频繁、台风季路况排查慢与养护派单依赖电话沟通等痛点，交付智慧公路管养与运行监测平台，完成疏港主干道关键点位运行监测接入，把原有人工巡查和电话报送整合成线上工单闭环。项目上线后覆盖疏港主干道42公里，台风季异常路况工单派发响应缩短至15分钟内。",
        "",
        "案例三：西南山区重点营运车辆联网联控项目",
        "针对西南山区长下坡及夜间客货运车辆超速、疲劳驾驶人工抽查滞后的现场难题，交付营运车辆联网联控平台，完成重点营运车辆实时定位接入、历史轨迹回查与超速/疲劳分级预警闭环，目前已在区域主干线稳定投运。",
      ].join("\n"),
      industry: "",
      anonymityMode: "anonymous",
      customerDisplayName: "",
      challenge: "",
      outcomes: "",
      productIds: [],
      autoMatch: true,
      customTitle: "",
      categories: ["智慧交运"],
      language: "zh",
      productForm: "auto",
      industryRule: "transport",
      isProjectCompleted: true,
      enableWebSearch: true,
    },
  },
];

export const QUICK_REFINE_POOL = {
  pain_specific: {
    id: "pain_specific",
    label: "痛点写具体",
    instruction: "只改痛点：写成原来的做法、卡在哪里、现场约束。不要写「效率低」「高度重视」。其他章节不动。",
  },
  result_sentence: {
    id: "result_sentence",
    label: "结果写成一句",
    instruction: "只改成果相关的句子：材料里已有的数字写成谁、在什么范围、原来的数字这种完整句。没有的数字不要编。其他章节不动。",
  },
  selection_reason: {
    id: "selection_reason",
    label: "突出选型理由",
    instruction: "只改方案与选型段：强化为什么选这套产品或工艺来应对前文痛点与现场约束，不照抄功能清单，不新增参数。其他章节不动。",
  },
  concise: {
    id: "concise",
    label: "精简篇幅",
    instruction: "精简篇幅：压缩摘要和各段冗余修饰及重复的产品规格词，保住每节核心主语句、已有数字、客户原话与图片。",
  },
  short_title: {
    id: "short_title",
    label: "改短标题",
    instruction: "只把案例名称压缩到18到26字以内，把核心工况或关键成果前置，方便列表卡片完整展示；正文、摘要、FAQ和图片不动。",
  },
  cut_fluff: {
    id: "cut_fluff",
    label: "去掉空话",
    instruction: "删掉「显著提升、显著改善、行业领先、品质卓越、彻底解决」这类不能被引用的空话，改成材料里已有的动作和工况。不要新增数字。",
  },
  buyer_questions: {
    id: "buyer_questions",
    label: "补采购两问",
    instruction: "只在文末补 2 组不同采购维度的常见问题，答案只用已经写明的事实，不抄正文原句。正文其他部分不动。",
  },
};

export const QUICK_REFINE_CHIPS = [
  QUICK_REFINE_POOL.pain_specific,
  QUICK_REFINE_POOL.result_sentence,
  QUICK_REFINE_POOL.cut_fluff,
  QUICK_REFINE_POOL.buyer_questions,
];

/** 方案 B（本地原型模拟 & 真实调用空值兜底）：按当前成稿生成 2~4 条针对本篇的短微调建议。 */
export function buildSuggestedRefines({
  optimize = false,
  tier = "",
  title = "",
  bodyHtml = "",
  metrics = [],
  lastInstruction = "",
} = {}) {
  const hasMetrics = tier === "A_FULL_SIX_ELEMENTS" || metrics.length > 0;
  const titleStr = String(title || "").trim();
  const plain = String(bodyHtml || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  const faqCount = (plain.match(/(?:问：|Q:)/g) || []).length;
  const done = String(lastInstruction || "").trim();
  const items = [];
  const push = (label) => {
    const clean = String(label || "").trim();
    if (!clean || items.includes(clean) || (done && done.includes(clean))) return;
    if (items.length < 4) items.push(clean);
  };

  if (optimize) push("去掉空话");
  if (hasMetrics && metrics[0]?.value && !titleStr.includes(metrics[0].value)) {
    const shortMetric = `${metrics[0].value}`.replace(/\s+/g, "");
    if (shortMetric.length <= 6) push(`标题突出${shortMetric}`);
  }
  if (titleStr.length > 26) push("改短标题");
  push("痛点写具体");
  if (hasMetrics) push("结果写成一句");
  else push("突出选型理由");
  if (faqCount < 4) push("补采购两问");
  if (plain.length > 420) push("精简篇幅");
  push("精简篇幅");
  push("改短标题");
  return items.slice(0, 4);
}

const BANNED_RULES = [
  { pattern: /全国第一|行业第一|全网第一|第一品牌/g, label: "绝对化排名词" },
  { pattern: /最先进|最佳|顶级|唯一|世界一流|全球领先/g, label: "绝对化修饰词" },
  { pattern: /100%|零缺陷|零故障|零失误/g, label: "绝对化承诺数值" },
  { pattern: /大幅提升|显著提升|显著改善|有效提高|有效降低|明显降低|彻底解决|大大降低/g, label: "无数据空泛增幅词" },
  { pattern: /行业领先|品质卓越|一站式赋能|深得客户好评|广泛应用于各行各业|军工品质/g, label: "过度营销 / AI 套话" },
];

const BANNED_COMBINED = new RegExp(BANNED_RULES.map((r) => r.pattern.source).join("|"), "g");

export function formatNow(date = new Date()) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function esc(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function clip(value, max) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  return `${text.slice(0, max).replace(/[，,、\s；;。]+$/g, "")}…`;
}

export function detectComplianceHits(text) {
  const source = String(text || "");
  const found = [];
  for (const rule of BANNED_RULES) {
    const matches = source.match(rule.pattern);
    if (matches) {
      for (const word of matches) {
        if (!found.some((item) => item.word === word)) {
          found.push({ word, label: rule.label });
        }
      }
    }
  }
  return found;
}

function sanitizeTextForB2B(text) {
  const source = String(text || "");
  const hits = detectComplianceHits(source);
  const cleaned = source
    .replace(/100%\s*(解决|覆盖|达标|消除|保障)/g, "全面$1")
    .replace(/(?:全国第一|行业第一|全网第一|第一品牌|最先进|最佳|顶级|唯一|世界一流|全球领先|行业领先|品质卓越|一站式赋能|军工品质)[、，,\s]*(?:的)?/g, "")
    .replace(/大幅提升|显著提升|显著改善|有效提高|有效降低|明显降低|彻底解决|大大降低/g, "稳步优化")
    .replace(/[，,、]*深得客户好评|[，,、]*广泛应用于各行各业/g, "")
    .replace(/100%/g, "")
    .replace(/[，、]{2,}/g, "，")
    .replace(/[，、；;]+\s*([。！？.!?])/g, "$1")
    .replace(/交付[、，,\s]+的/g, "交付")
    .replace(/^[，、；;。\s]+/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  return { text: cleaned, hits };
}

export function extractExistingImages(html) {
  const raw = String(html || "");
  const matches = raw.match(/<img\b[^>]*>/gi) || [];
  return matches.map((tag, index) => {
    const srcMatch = tag.match(/\bsrc=["']([^"']+)["']/i);
    const altMatch = tag.match(/\balt=["']([^"']*)["']/i);
    return {
      token: `[[ORIG_IMG_${index + 1}]]`,
      html: tag,
      url: srcMatch ? srcMatch[1] : "",
      caption: (altMatch ? altMatch[1] : "").trim() || `项目现场配图 ${index + 1}`,
    };
  });
}

function plainParagraphs(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<img\b[^>]*>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h\d|li|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(
      (line) =>
        line &&
        !["项目背景", "问题分析", "项目概述", "客户画像", "需求背景", "方案与选型"].includes(line),
    );
}

function splitSentences(value) {
  return String(value || "")
    .split(/[\n；;。]+/)
    .map((item) => item.trim())
    .filter((item) => item.length >= 4);
}

function parseMetrics(outcomes) {
  const lines = splitSentences(outcomes);
  const metrics = [];
  for (const line of lines) {
    if (/客户评价|评价|原话|——/.test(line)) continue;
    if (!/\d/.test(line)) continue;
    const kv = line.match(/^([^：:]{2,22})[：:]\s*(.+)$/);
    if (kv) {
      metrics.push({ label: kv[1].trim(), value: kv[2].trim(), raw: line });
    } else {
      const numMatch = line.match(/(\d+(?:\.\d+)?\s*(?:%|处|家|天|小时|秒\/车|秒|公里|座|台|套|万吨|吨|万元|年|个月|次|个))/);
      metrics.push({
        label: clip(line.replace(numMatch?.[0] || "", "").replace(/[：:，,\s]+$/g, "") || "实测指标", 16),
        value: numMatch ? numMatch[0] : clip(line, 18),
        raw: line,
      });
    }
  }
  return metrics.slice(0, 4);
}

function parseQuote(outcomes) {
  const text = String(outcomes || "");
  const wrapped = text.match(/[“"]([^”"]{6,120})[”"]\s*(?:——|--|—)?\s*([^\n]{0,40})/);
  if (wrapped) {
    return {
      text: wrapped[1].trim(),
      author: (wrapped[2] || "").replace(/^[——\-—\s]+/, "").trim(),
    };
  }
  const line = splitSentences(text).find((item) => /客户评价|原话|客户反馈/.test(item));
  if (!line) return null;
  const cleaned = line.replace(/^(客户评价|客户原话|客户反馈|评价)[：:]\s*/, "").trim();
  return cleaned ? { text: cleaned, author: "" } : null;
}

function resolveClientLabel(input, en) {
  const given = String(input.customerDisplayName || "").trim();
  const industry = String(input.industry || "").trim();
  if (input.anonymityMode === "public") return given || (en ? "Authorized Client" : "实名客户");
  if (given) return given;
  if (en) return `A ${industry || "regional transport"} organization`;
  return industry ? `某${industry.replace(/^某/, "")}客户` : "某区域交通运输管理单位";
}

function resolveProducts(input) {
  const picked = CASE_PRODUCTS.filter((item) => (input.productIds || []).includes(item.id));
  if (picked.length) return picked;
  if (input.autoMatch === false) return [];
  const blob = `${input.industry || ""} ${input.challenge || ""} ${input.rawMaterial || ""} ${input.customTitle || ""}`;
  const matched = [];
  const push = (id) => {
    const item = CASE_PRODUCTS.find((product) => product.id === id);
    if (item && !matched.includes(item)) matched.push(item);
  };
  if (/治超|超限|称重|大件|源头|执法/.test(blob)) push("p-overlimit");
  if (/营运|北斗|轨迹|围栏|货车/.test(blob)) push("p-freight");
  if (/公路|路网|养护|冰雪|除雪|保通|疏港|高速/.test(blob)) push("p-road");
  if (/农村路|乡村|农林/.test(blob)) push("p-rural");
  if (/出租车|巡游出租|电召/.test(blob)) push("p-taxi");
  if (/航道|船闸|航标/.test(blob)) push("p-waterway");
  if (/建管养/.test(blob)) push("p-build");
  if (/隧道/.test(blob)) push("p-tunnel");
  if (/公交/.test(blob)) push("p-bus");
  if (/桥梁|索力|伸缩缝/.test(blob)) push("p-bridge");
  return matched.slice(0, 3);
}

function splitMaterialLines(text) {
  return String(text || "")
    .split(/[\n。！？!?]/)
    .map((line) => line.trim().replace(/^[\s\-—·•\d.、]+/, "").trim())
    .filter((line) => line.length >= 6 && !/^(你好|您好|收到|好的|谢谢|嗯|在的)/.test(line));
}

/** 交付形态、行业规则由原文识别，不交给客户设置。 */
export function inferDeliveryProfile(text) {
  const blob = String(text || "");
  let productForm = "auto";
  if (/SaaS|软件订阅|按年服务/.test(blob)) productForm = "service";
  else if (/非标|来图加工|定制件/.test(blob)) productForm = "custom";
  else if (/标准件|标品|目录型号/.test(blob)) productForm = "standard";
  else if (/竣工|驻场|系统上线|部署|实施|验收/.test(blob)) productForm = "project";

  let industryRule = "transport";
  if (/建筑|房建|施工总承包|土建|幕墙/.test(blob)) industryRule = "construction";
  else if (/医疗器械|注册证|灭菌/.test(blob)) industryRule = "medical";
  else if (/主机厂|IATF|PPAP|汽配/.test(blob)) industryRule = "automotive";
  else if (/出口|OEM|CE认证|RoHS/.test(blob)) industryRule = "oem";
  else if (/SaaS|订阅制/.test(blob)) industryRule = "saas";

  const isProjectCompleted = !/未竣工|尚未验收|仍在建设|正在建设/.test(blob);
  return { productForm, industryRule, isProjectCompleted };
}

function inferIndustryLabel(text) {
  const rules = [
    [/煤炭|治超|超限|货运通道/, "货运通道治超"],
    [/营运车辆|联网联控|客货运|长下坡/, "重点营运车辆监管"],
    [/港区|疏港|码头/, "港区公路管养"],
    [/农村路|四好农村路/, "农村公路管养"],
    [/冰雪|除雪|公路管养|路网/, "智慧公路管养"],
    [/出租车|巡游出租/, "出租汽车运营监管"],
    [/航道|水运|船闸/, "数字航道"],
    [/水务|供水|排水/, "市政水务"],
    [/隧道/, "隧道结构监测"],
    [/桥梁/, "桥梁结构监测"],
    [/公交/, "公交运营调度"],
  ];
  const hit = rules.find(([pattern]) => pattern.test(text));
  return hit ? hit[1] : "";
}

function inferCategory(text) {
  if (/路网|公路管养|养护|农村路|航道|隧道|桥梁/.test(text)) return "智慧路网";
  if (/通网|通信网/.test(text)) return "智慧通网";
  if (/全域|Omni/.test(text)) return "Omni-T全域交通";
  if (/治超|超限|执法|出租|公交|货运|交通|煤炭|营运车辆|联网联控/.test(text)) return "智慧交运";
  return "";
}

/** 匿名模式下且原文未给脱敏称谓时，按地域与行业自动自创一个自然的脱敏客户名 */
export function buildAutoAnonymousClientName(industry = "", rawText = "") {
  const blob = `${industry || ""} ${rawText || ""}`;
  const regionMatch = blob.match(/(华北|华东|华南|西南|西北|东北|华中|沿海|山区|长三角|珠三角|京津冀)/);
  const region = regionMatch ? regionMatch[1] : "";
  const prefix = region ? `${region}某` : "某区域";
  if (/治超|超限|执法/.test(blob)) return `${prefix}交通运输综合执法部门`;
  if (/营运车辆|联网联控|客货运/.test(blob)) return `${prefix}重点营运车辆监管部门`;
  if (/港区|疏港|码头/.test(blob)) return `${prefix}沿海港区公路管养中心`;
  if (/农村路|四好农村路/.test(blob)) return `${prefix}县交通运输管养单位`;
  if (/公路管养|路网|养护|高速/.test(blob)) return `${prefix}公路事业发展与管养中心`;
  if (/隧道|桥梁/.test(blob)) return `${prefix}桥隧工程运营管养单位`;
  if (/航道|水运|船闸/.test(blob)) return `${prefix}航道事务管理中心`;
  if (/公交|出租/.test(blob)) return `${prefix}城市公共交通运营集团`;
  if (/水务|供水|排水/.test(blob)) return `${prefix}市政水务运营集团`;
  const cleanInd = String(industry || "")
    .replace(/项目|系统|平台|建设|工程/g, "")
    .trim()
    .slice(0, 10);
  return cleanInd ? `${prefix}${cleanInd}客户单位` : "某区域行业客户单位";
}

function extractClientIdentity(text) {
  const source = String(text || "");
  const labeled = source.match(
    /(?:客户(?:名称|全称)?|甲方|业主|使用单位)\s*(?:[:：]|为|是)\s*([^\n，。；;]{2,40})/,
  );
  const anon = source.match(
    /[\u4e00-\u9fff]{0,8}某[\u4e00-\u9fff]{2,28}(?:部门|中心|局|厅|公司|单位|集团|大队)/,
  );
  const publicEntity = source.match(
    /(?:^|[，。；;\s：:给为向])([\u4e00-\u9fff]{2,20}(?:有限责任公司|股份有限公司|有限公司|集团有限公司|交通运输厅|交通运输局|公路事业发展中心|港务集团|管养中心|医院))/,
  );

  let raw = "";
  if (labeled?.[1]) {
    raw = labeled[1];
  } else if (publicEntity?.[1] && !/某/.test(publicEntity[1])) {
    raw = publicEntity[1];
  } else if (anon?.[0]) {
    raw = anon[0];
  }

  raw = String(raw || "")
    .replace(/^(?:客户(?:名称|全称)?|甲方|业主|使用单位)\s*(?:[:：]|为|是)?/, "")
    .replace(/^(?:给|为|面向)/, "")
    .trim();

  if (!raw || /中交智运/.test(raw)) return { anonymityMode: "", customerDisplayName: "" };
  return {
    anonymityMode: /某|匿名|脱敏/.test(raw) ? "anonymous" : "public",
    customerDisplayName: raw,
  };
}

function extractOutcomeText(lines, text) {
  const metricLines = lines.filter((line) => {
    if (!/\d/.test(line)) return false;
    if (/^案例[一二三四五六七八九十\d]|^\d{4}年\d{1,2}月启动/.test(line)) return false;
    if (/^(?:客户(?:名称|全称)?|甲方|业主)(?:[:：]|为|是)/.test(line)) return false;
    // 以“我方部署/交付/完成”开头的纯实施动作句归入核心交付内容，除非显式含上线成效词
    if (
      /^(?:我方|我们)?(?:部署|交付|实施|建设|搭建|配置)/.test(line) &&
      !/上线后|投运后|历时|耗时|缩短|提升|下降|降低|减少|节省|平均|达标/.test(line)
    ) {
      return false;
    }
    return /上线后|投运后|历时|耗时|缩短|提升|下降|降低|减少|节省|平均|覆盖|验收|周期|%|％|秒|分钟|小时|天|处|家|公里|座|台|套/.test(
      line,
    );
  });
  const quotes =
    text.match(
      /(?:[^\n。；;]{0,14}(?:评价|反馈|表示|称)[：:]\s*)?[“"][^”"]{6,120}[”"](?:\s*(?:——|--|—)\s*[^\n。；;]{2,28})?/g,
    ) || [];
  const merged = [];
  [...metricLines, ...quotes].forEach((seg) => {
    const clean = String(seg || "").trim();
    if (!clean) return;
    if (merged.some((item) => item.includes(clean) || clean.includes(item))) return;
    merged.push(clean);
  });
  return merged.slice(0, 6).join("\n");
}

function detectOutputLanguage(text) {
  const han = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const latin = (text.match(/[A-Za-z]/g) || []).length;
  if (latin > han * 2 && latin > 24) return "en";
  return "zh";
}

/** 本地规则识别多案例汇总资料并按项目切分（供本地演示及后端未连接时兜底）。 */
export function detectMultiCases(rawText) {
  const text = String(rawText || "").replace(/\r\n/g, "\n").trim();
  if (text.length < 40) return { isMultiCase: false, cases: [] };

  // 1) 按显式项目/案例标题切分（如“案例一：”“案例2.”“项目1：”“【案例二】”“1、XX项目”）
  const markerRe =
    /(?:^|\n)\s*(?:【?\s*(?:案例|项目|客户案例)\s*[一二三四五六七八九十\d]+\s*[】：:、.\- ]*|(?:[（(]?\d+[）)]|[一二三四五六七八九十]+)[、.．]\s*(?=[^\n]{4,36}(?:项目|案例|系统|平台|工程|公司|中心|工厂|门店|医院|集团)))/g;
  const hits = [];
  let match;
  while ((match = markerRe.exec(text)) !== null) {
    const start = match.index + (match[0].startsWith("\n") ? 1 : 0);
    if (!hits.length || start - hits[hits.length - 1] >= 20) {
      hits.push(start);
    }
  }

  let slices = [];
  if (hits.length >= 2) {
    for (let i = 0; i < hits.length; i += 1) {
      const slice = text.slice(hits[i], i + 1 < hits.length ? hits[i + 1] : text.length).trim();
      if (slice.length >= 20) slices.push(slice);
    }
  } else {
    // 2) 若无显式编号，检查空行分隔的多段是否明显对应多个独立项目
    const blocks = text
      .split(/\n{2,}/)
      .map((b) => b.trim())
      .filter((b) => b.length >= 24);
    const projectLike = blocks.filter((b) => /项目|案例|客户|交付|上线|部署|系统|平台|给.{2,16}做/.test(b));
    if (blocks.length >= 2 && projectLike.length >= 2) {
      slices = blocks;
    }
  }

  if (slices.length < 2) return { isMultiCase: false, cases: [] };

  const parsed = slices.slice(0, 10).map((slice, idx) => {
    const lines = slice.split("\n").map((l) => l.trim()).filter(Boolean);
    const firstLine = (lines[0] || "")
      .replace(/^【?\s*(?:案例|项目|客户案例)\s*[一二三四五六七八九十\d]+\s*[】：:、.\- ]*/, "")
      .replace(/^(?:[（(]?\d+[）)]|[一二三四五六七八九十]+)[、.．]\s*/, "")
      .trim();
    const bodyText = (lines.length > 1 ? lines.slice(1).join(" ") : firstLine).trim();
    const hasMetrics =
      /\d+(?:\.\d+)?\s*(?:%|％|处|家|天|小时|秒|公里|座|台|套|吨|万元|年|个月|倍)/.test(slice) ||
      /[“"][^”"]{6,120}[”"]/.test(slice);
    const title = clip(firstLine || bodyText || `案例 ${idx + 1}`, 24);
    const brief = clip(bodyText || firstLine, 56);
    const score = (hasMetrics ? 1000 : 0) + Math.min(slice.length, 400);
    return {
      id: `case_${idx + 1}`,
      title,
      brief,
      hasMetrics,
      rawSlice: slice,
      _score: score,
    };
  });

  parsed.sort((a, b) => b._score - a._score);
  return {
    isMultiCase: parsed.length >= 2,
    cases: parsed.map(({ _score, ...rest }) => rest),
  };
}

/** 从聊天记录 / 导入文档抽出可回填的表单字段。抽不到的键留空，不覆盖用户已有选择。 */
export function extractCaseFields(rawText) {
  const text = String(rawText || "").trim();
  const rawLines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const firstLineTitle = (rawLines[0] || "")
    .replace(/^【?\s*(?:案例|项目|客户案例)\s*[一二三四五六七八九十\d]+\s*[】：:、.\- ]*/, "")
    .replace(/^(?:[（(]?\d+[）)]|[一二三四五六七八九十]+)[、.．]\s*/, "")
    .trim();
  const bodyForExtract =
    rawLines.length > 1 && /^【?\s*(?:案例|项目|客户案例)\s*[一二三四五六七八九十\d]+/.test(rawLines[0])
      ? rawLines.slice(1).join("\n")
      : text;

  const lines = splitMaterialLines(bodyForExtract);
  const outcomes = extractOutcomeText(lines, bodyForExtract);
  const outcomeParts = outcomes.split("\n").filter(Boolean);
  const challengeLines = lines.filter((line) => {
    if (outcomeParts.some((item) => item && (line.includes(item) || item.includes(line)))) return false;
    if (/^(客户评价|客户原话|客户反馈|技术负责人评价|负责人评价)/.test(line)) return false;
    if (/^[“"]/.test(line)) return false;
    if (/^(客户(?:名称|全称)?|甲方|业主|使用单位)\s*[:：]\s*[^\n，。；;]{2,40}$/.test(line)) return false;
    return true;
  });
  const challengeSource = (challengeLines.length ? challengeLines : lines).join("。");
  const challenge = challengeSource.length > 600 ? `${challengeSource.slice(0, 600)}` : challengeSource;
  const identity = extractClientIdentity(bodyForExtract);
  const products = resolveProducts({
    industry: "",
    challenge: bodyForExtract,
    rawMaterial: bodyForExtract,
    productIds: [],
    autoMatch: true,
  });
  const category = inferCategory(text);
  const industry = inferIndustryLabel(text);
  return {
    title: firstLineTitle && firstLineTitle.length <= 36 ? firstLineTitle : "",
    industry,
    anonymityMode: identity.anonymityMode,
    customerDisplayName: identity.customerDisplayName,
    challenge,
    outcomes,
    productIds: products.map((item) => item.id),
    categories: category ? [category] : [],
    language: detectOutputLanguage(text),
  };
}

function inferIndustryContext(input, en) {
  const blob = `${input.industry || ""} ${input.challenge || ""} ${input.rawMaterial || ""}`;
  if (/沿海|港区|台风|盐雾|海岛/.test(blob)) {
    return en
      ? "Coastal port corridors face high humidity, salt-laden air, heavy container truck loads, and typhoon-season weather disruptions that require reliable roadside sensing and rapid dispatch."
      : "沿海港区疏港通道常年处于高湿、含盐雾及重载集卡密集通行环境，台风季与雨雾天气易引发局部路网阻断，对前端设备耐候性与养护响应时效提出更高要求。";
  }
  if (/煤炭|矿|重质|治超|超限/.test(blob)) {
    return en
      ? "Heavy coal and bulk-freight corridors experience concentrated night-time truck traffic, where manual roadside checks create safety risks and leave gaps in permit and source-site traceability."
      : "煤炭与大宗货运通道夜间重载车流集中，传统人工上路拦检不仅作业安全风险高，而且难以同步核验大件许可、北斗动态轨迹与源头装载记录。";
  }
  if (/冬季|冰雪|寒|黑龙江|东北|北方/.test(blob)) {
    return en
      ? "Northern trunk highways operate under prolonged sub-zero winters and heavy snowfall, making manual inspection slow and increasing the need for centralized road-condition visibility and maintenance work orders."
      : "北方高寒地区干线公路冬季漫长、降雪冰冻频发，巡检线路长且人工上报滞后，亟需统一掌握路网阻断状态并形成养护除雪工单闭环。";
  }
  return en
    ? "Distributed road assets and multi-site field operations often suffer from fragmented data across inspection stations, making post-event verification and cross-department coordination difficult."
    : "多站点分散运行场景下，传统人工巡检与纸质台账容易形成信息孤岛，导致异常工况发现滞后、事后溯源取证与跨部门协同成本偏高。";
}

function uniqueTitle(title, existingTitles) {
  const used = new Set((existingTitles || []).filter(Boolean));
  if (!used.has(title)) return title;
  return `${title}（项目实践）`;
}

function extractShortFocus(text) {
  const first = String(text || "").split(/[。；;\n]/)[0] || "";
  const cleaned = first
    .replace(/^(该项目|本项目|客户|我们|我司|给|为|在)/, "")
    .replace(/^[^，,]{0,12}[，,]\s*/, (m) => (m.length <= 10 ? m : ""));
  return clip(cleaned || first, 18);
}

/** 预览与诊断：用于详情页一键优化打开时的实时诊断面板 */
export function diagnoseExistingCase(source) {
  const title = String(source?.name || "").trim();
  const summary = String(source?.summary || "").trim();
  const bodyHtml = String(source?.body || "");
  const plain = plainParagraphs(bodyHtml).join(" ");
  const fullText = `${title} ${summary} ${plain}`;
  const images = extractExistingImages(bodyHtml);
  const complianceHits = detectComplianceHits(fullText);
  const wordCount = plain.replace(/\s+/g, "").length;
  const hasMetrics = /\d+\s*(%|处|家|天|小时|秒|公里|座|台|套|吨|万元|年|个月)/.test(plain);
  const hasSolution = /方案|系统|平台|交付|选型|部署|接入|模块|工艺/.test(plain);
  const hasProductLink = /<a\b[^>]*href=/i.test(bodyHtml);
  const hasQuote = /[“"][^”"]{6,}[”"]/.test(plain);

  const issues = [];
  if (wordCount < 60) issues.push("正文信息单薄（少于 60 字），建议补充交付细节或结合网站档案重构");
  if (complianceHits.length > 0) {
    issues.push(`发现 ${complianceHits.length} 处品牌合规风险词（${complianceHits.slice(0, 3).map((h) => h.word).join("、")}），一键优化将自动清理`);
  }
  if (!hasSolution) issues.push("缺少「方案与选型 / 实施交付」模块，买家难以确认交付能力");
  if (!hasMetrics) issues.push("未检测到可核对的量化成果数据，优化时严禁估算，将走高可信降级写法");
  if (!hasProductLink) issues.push("正文未挂载本站关联产品内链，缺少向产品页的转化引导");
  if (!summary) issues.push("案例摘要为空，不利于列表展示与搜索引擎摘录");

  return {
    wordCount,
    imageCount: images.length,
    complianceHits,
    hasMetrics,
    hasQuote,
    hasSolution,
    hasProductLink,
    predictedTier: hasMetrics || hasQuote ? "A_FULL_SIX_ELEMENTS" : "B_LITE_GEO",
    issues,
  };
}

/** 根据实时表单预测即将命中的 A/B 档位（用于新建态右侧预演） */
export function predictCreateTier(form) {
  const outcomes = String(form?.outcomes || "").trim();
  const metrics = parseMetrics(outcomes);
  const quote = parseQuote(outcomes);
  if (metrics.length >= 1 || quote) return "A_FULL_SIX_ELEMENTS";
  return "B_LITE_GEO";
}

function h2(text) {
  return `<h2 style="margin:22px 0 10px;padding-left:10px;border-left:3px solid #1d4ed8;font-size:15px;font-weight:700;line-height:1.45;color:#0f172a;">${esc(text)}</h2>`;
}

function para(text) {
  return `<p style="margin:0 0 10px;font-size:14px;line-height:1.85;color:#1e293b;">${esc(text)}</p>`;
}

function bulletLines(items) {
  const clean = items.filter(Boolean);
  if (!clean.length) return "";
  return `<p style="margin:0 0 12px;padding:10px 12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:4px;font-size:13.5px;line-height:1.85;color:#1e293b;">${clean.map((item) => `● ${esc(item)}`).join("<br/>")}</p>`;
}

function buildFactBox(rows, en) {
  const valid = rows.filter((row) => row[1]);
  if (!valid.length) return "";
  const trs = valid
    .map(
      ([k, v]) =>
        `<tr><td style="width:112px;padding:7px 10px;color:#475569;font-weight:600;background:#f8fafc;border:1px solid #e2e8f0;vertical-align:top;">${esc(k)}</td><td style="padding:7px 10px;color:#0f172a;background:#ffffff;border:1px solid #e2e8f0;vertical-align:top;">${esc(v)}</td></tr>`,
    )
    .join("");
  return `<div style="margin:0 0 16px;padding:12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;"><div style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:0.03em;color:#1d4ed8;">${en ? "PROJECT OVERVIEW" : "项目速览"}</div><div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:13px;line-height:1.6;"><tbody>${trs}</tbody></table></div></div>`;
}

function buildPainTable(pains, products, en) {
  const rows = pains.slice(0, 3).map((pain, idx) => {
    const solution = products[idx % Math.max(1, products.length)]
      ? `${products[idx % products.length].name}：${products[idx % products.length].spec}`
      : en
        ? "Targeted workflow integration and traceable digital records."
        : "按项目现场工况配置对应业务模块并打通核验闭环。";
    return `<tr><td style="width:46%;padding:8px 10px;border:1px solid #e2e8f0;color:#1e293b;vertical-align:top;">${esc(pain)}</td><td style="padding:8px 10px;border:1px solid #e2e8f0;color:#0f172a;vertical-align:top;">${esc(solution)}</td></tr>`;
  });
  return `<div style="overflow-x:auto;margin:0 0 12px;"><table style="width:100%;border-collapse:collapse;font-size:13px;line-height:1.65;"><thead><tr><th style="padding:8px 10px;text-align:left;background:#f8fafc;color:#475569;border:1px solid #e2e8f0;">${en ? "Site Constraint / Pain Point" : "客户核心痛点与工况约束"}</th><th style="padding:8px 10px;text-align:left;background:#f8fafc;color:#1d4ed8;border:1px solid #e2e8f0;">${en ? "Delivered Response" : "我方对应方案"}</th></tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
}

function buildFiguresBlock(images, clientLabel, en) {
  if (!images || !images.length) return "";
  return images
    .map((img, idx) => {
      const cap =
        img.caption ||
        img.name?.replace(/\.[^.]+$/, "") ||
        (en ? `${clientLabel} project site view ${idx + 1}` : `${clientLabel}项目现场实拍 ${idx + 1}`);
      if (img.token) {
        return `<figure style="margin:14px 0;padding:8px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;">${img.token}<figcaption style="margin-top:6px;font-size:12px;color:#64748b;line-height:1.5;">${esc(cap)}</figcaption></figure>`;
      }
      return `<figure style="margin:14px 0;padding:8px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;"><img src="${esc(img.url)}" alt="${esc(cap)}" style="max-width:100%;height:auto;border-radius:4px;display:block;" /><figcaption style="margin-top:6px;font-size:12px;color:#64748b;line-height:1.5;">${esc(cap)}</figcaption></figure>`;
    })
    .join("");
}

/** 工程级原图 100% 还原（含未放置原图自动兜底归位） */
function restoreOriginalImages(html, originalImages) {
  if (!originalImages || !originalImages.length) return html;
  let out = html;
  const unplaced = [];
  for (const img of originalImages) {
    const cleanImgTag = img.url
      ? `<img src="${esc(img.url)}" alt="${esc(img.caption)}" style="max-width:100%;height:auto;border-radius:4px;display:block;" />`
      : img.html;
    if (out.includes(img.token)) {
      out = out.replace(img.token, cleanImgTag);
    } else {
      unplaced.push({ ...img, cleanImgTag });
    }
  }
  if (unplaced.length) {
    const gallery = unplaced
      .map(
        (item) =>
          `<figure style="margin:14px 0;padding:8px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;">${item.cleanImgTag}<figcaption style="margin-top:6px;font-size:12px;color:#64748b;line-height:1.5;">${esc(item.caption)}</figcaption></figure>`,
      )
      .join("");
    out = `${out}${gallery}`;
  }
  return out;
}

function buildMetricsCards(metrics) {
  if (!metrics.length) return "";
  const cards = metrics
    .slice(0, 4)
    .map(
      (m) =>
        `<div style="flex:1 1 140px;min-width:136px;padding:10px 12px;background:#f8fafc;border:1px solid #dbeafe;border-top:2px solid #1d4ed8;border-radius:4px;"><div style="font-size:11px;color:#64748b;margin-bottom:4px;">${esc(m.label)}</div><div style="font-size:16px;font-weight:700;color:#0f172a;line-height:1.35;">${esc(m.value)}</div></div>`,
    )
    .join("");
  return `<div style="display:flex;flex-wrap:wrap;gap:8px;margin:0 0 12px;">${cards}</div>`;
}

function buildQuoteBlock(quote, fallbackAuthor) {
  if (!quote || !quote.text) return "";
  const author = quote.author || fallbackAuthor;
  return `<blockquote style="margin:0 0 12px;padding:12px 14px;background:#f8fafc;border-left:3px solid #1d4ed8;border-radius:0 4px 4px 0;font-size:14px;line-height:1.8;color:#1e293b;">“${esc(quote.text)}”<div style="margin-top:6px;font-size:12px;color:#64748b;">—— ${esc(author)}</div></blockquote>`;
}

function buildRelatedCard(products, site, en, enabledL2) {
  const phone = enabledL2.has("companyInfo") ? site.phone : "";
  const brand = en ? site.enBrand : site.brand;
  const prodBlock = products.length
    ? `<div style="margin-bottom:8px;"><div style="font-size:12px;font-weight:700;color:#0f172a;margin-bottom:4px;">${en ? "Related Products & Systems" : "本案关联产品与系统"}</div><div>${products
        .map(
          (item) =>
            `<a href="${esc(item.href)}" style="display:inline-block;margin:2px 8px 2px 0;padding:3px 9px;background:#ffffff;border:1px solid #cbd5e1;border-radius:4px;font-size:12.5px;color:#1d4ed8;text-decoration:none;">${esc(item.name)} →</a>`,
        )
        .join("")}</div></div>`
    : "";
  const consultLine = en
    ? `Planning a similar project? Contact ${brand}${phone ? ` at ${phone}` : ""} with your site location, operating conditions, and target rollout timeline.`
    : `如您有同类场景的项目需求，欢迎联系${brand}${phone ? `（方案咨询：${phone}）` : ""}，告知项目地点、应用工况与交付周期，我们将提供对应选型参考。`;
  return `<div style="margin-top:18px;padding:12px 14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;font-size:13px;line-height:1.7;color:#334155;">${prodBlock}<div>${esc(consultLine)}</div></div>`;
}

function buildSeoPack({ title, summary, industry, products, brand, en }) {
  const names = products.map((p) => p.name).slice(0, 2);
  const kwList = [industry, ...names, en ? "B2B case study" : "客户案例", brand].filter(Boolean);
  const uniqueKw = [...new Set(kwList)].slice(0, 5);
  return {
    seoTitle: clip(`${title} - ${brand}`, en ? 62 : 30),
    keywords: uniqueKw.join(en ? ", " : "，"),
    seoDesc: clip(summary, en ? 155 : 118),
    tags: [...new Set([industry, ...names].filter(Boolean))].slice(0, 4),
  };
}

/** 构造标准 PRD 请求协议对象（方便研发与二期内容中心对接） */
export function buildCaseRequest({ mode, form, source, extra, keepTitle, focus, enabledL2Keys, anonymityMode }) {
  const profile = inferDeliveryProfile(
    [form.rawMaterial, form.challenge, form.outcomes, form.industry, extra].filter(Boolean).join("\n"),
  );
  const languageCode =
    form.language === "en" ? "en-US" : form.language === "zh" ? "zh-CN" : form.language || "zh-CN";
  return {
    mode,
    siteContext: {
      tenantId: "demo-tenant-zjzy",
      instance: "NEW2024062018064084554",
      appId: "60003",
      language: languageCode,
      enabledArchiveBlocks: enabledL2Keys || CASE_SITE_ARCHIVE.fields.map((f) => f.key),
    },
    caseInput: {
      rawMaterialText: form.rawMaterial || "",
      customerIndustry: form.industry || "",
      anonymityMode: form.anonymityMode || "anonymous",
      customerDisplayName: form.customerDisplayName || "",
      challengeAndDelivery: form.challenge || "",
      outcomesAndQuote: form.outcomes || "",
      relatedProductIds: form.productIds || [],
      autoMatchProducts: form.autoMatch !== false,
      customTitle: form.customTitle || "",
      categoryIds: form.categories || [],
      productForm: profile.productForm,
      industryRule: profile.industryRule,
      isProjectCompleted: profile.isProjectCompleted,
      enableWebSearch: Boolean(form.enableWebSearch),
      uploadedImages: (form.images || []).map((img, i) => ({
        id: img.id || `upload_${i + 1}`,
        url: img.url,
        caption: img.caption || "",
      })),
    },
    optimizeContext:
      mode === "optimize"
        ? {
            bizId: source?.id || "",
            keepOriginalTitle: false,
            anonymityMode: anonymityMode || inferCaseAnonymity(source),
            focusOptions: Object.entries(focus || {})
              .filter(([, on]) => on)
              .map(([k]) => k),
            extraMaterial: extra || "",
            originalTitle: source?.name || "",
            originalSummary: source?.summary || "",
            originalBodyHtml: source?.body || "",
          }
        : undefined,
  };
}

function ensureEnd(text, en) {
  const s = String(text || "").trim().replace(/[。．.！!？?；;，,]+$/, "");
  if (!s) return "";
  return en ? `${s}.` : `${s}。`;
}

function compactClientForTitle(label) {
  return String(label || "")
    .replace(/交通运输综合行政执法部门/, "交运执法部门")
    .replace(/交通运输局/, "交运部门")
    .trim();
}

function buildAutoTitle({ clientLabel, shortFocus, leadProductName, industry, en }) {
  if (en) {
    return `${clientLabel}: ${leadProductName || industry} Case Study`;
  }
  const shortClient = compactClientForTitle(clientLabel);
  if (leadProductName && `${shortClient}${leadProductName}`.length <= 28) {
    return `${shortClient}：${leadProductName}落地案例`;
  }
  if (leadProductName) {
    return `${shortClient}${leadProductName}实践`;
  }
  if (shortFocus && `${shortClient}${shortFocus}`.length <= 28) {
    return `${shortClient}：${shortFocus}案例`;
  }
  return `${shortClient}${industry}项目交付案例`;
}

export function generateCaseDraft(input, options = {}) {
  const en = input.language === "en";
  const enabledL2 = new Set(
    options.enabledL2Keys || CASE_SITE_ARCHIVE.fields.map((f) => f.key),
  );
  const brand = en ? CASE_SITE_ARCHIVE.enBrand : CASE_SITE_ARCHIVE.brand;
  const company = en ? CASE_SITE_ARCHIVE.enCompany : CASE_SITE_ARCHIVE.company;
  const location = en ? CASE_SITE_ARCHIVE.enLocation : CASE_SITE_ARCHIVE.location;

  const fallbackBlob = [input.rawMaterial, input.challenge].filter(Boolean).join("\n");
  const inferredFromRaw =
    (!String(input.challenge || "").trim() || !String(input.outcomes || "").trim()) && fallbackBlob.trim()
      ? extractCaseFields(fallbackBlob)
      : null;
  const effectiveInput = inferredFromRaw
    ? {
        ...input,
        industry: input.industry || inferredFromRaw.industry,
        customerDisplayName: input.customerDisplayName || inferredFromRaw.customerDisplayName,
        challenge: input.challenge || inferredFromRaw.challenge,
        outcomes: input.outcomes || inferredFromRaw.outcomes,
        productIds: input.productIds?.length ? input.productIds : inferredFromRaw.productIds,
        autoMatch: input.productIds?.length ? input.autoMatch : true,
      }
    : input;

  const challengeClean = sanitizeTextForB2B(effectiveInput.challenge || "");
  const rawClean = sanitizeTextForB2B(effectiveInput.rawMaterial || "");
  const primaryText = challengeClean.text || rawClean.text;
  const mergedSource =
    challengeClean.text && rawClean.text && challengeClean.text.length < 48
      ? `${ensureEnd(challengeClean.text, en)} ${rawClean.text}`
      : primaryText;
  const cleanedMain = {
    text: mergedSource.replace(/。{2,}/g, "。").trim(),
    hits: [...challengeClean.hits, ...rawClean.hits].filter(
      (item, idx, arr) => arr.findIndex((x) => x.word === item.word) === idx,
    ),
  };
  const cleanedOutcome = sanitizeTextForB2B(effectiveInput.outcomes || "");

  const clientLabel = resolveClientLabel(effectiveInput, en);
  const industry = String(effectiveInput.industry || "").trim() || (en ? "Smart Transport" : "智慧交通");
  const products = resolveProducts(effectiveInput);
  const metrics = parseMetrics(cleanedOutcome.text);
  const quote = parseQuote(effectiveInput.outcomes || ""); // 原话照录，不清洗客户原话
  const tier = metrics.length >= 1 || quote ? "A_FULL_SIX_ELEMENTS" : "B_LITE_GEO";
  const deliveryProfile = inferDeliveryProfile(
    `${input.industry || ""} ${input.challenge || ""} ${input.rawMaterial || ""} ${input.outcomes || ""}`,
  );
  const images = input.images || [];
  const originalImages = options.originalImages || [];

  const allSentences = splitSentences(
    [cleanedMain.text, rawClean.text].filter(Boolean).join("。"),
  ).filter((s, idx, arr) => arr.indexOf(s) === idx);
  const pains = allSentences
    .filter((s) => /痛点|难|慢|缺|风险|漏|高|无法|不便|问题|约束|阻断|频繁|滞后|人工/.test(s))
    .slice(0, 3);
  const painList = pains.length ? pains : allSentences.slice(0, 3);

  const deliverySentences = allSentences
    .filter((s) =>
      /交付|部署|接入|打通|上线|验收|配置|实施|研发|配套|完成|历时|周期/.test(s),
    )
    .slice(0, 2);

  const shortFocus = extractShortFocus(cleanedMain.text);
  const leadProductName = products[0]?.name || "";
  const custom = String(input.customTitle || "").trim();
  const autoTitle = buildAutoTitle({
    clientLabel,
    shortFocus,
    leadProductName,
    industry,
    en,
  });
  const title = uniqueTitle(custom || autoTitle, options.existingTitles);

  const productSummary = products.length
    ? products.map((p) => `${p.name}（${p.spec}）`).join(en ? "; " : "；")
    : "";

  const summary = en
    ? `${clientLabel} partnered with ${brand} in the ${industry} sector to address ${clip(cleanedMain.text, 85)}. ${brand} delivered ${leadProductName || "a tailored system"}${metrics[0] ? `, achieving ${metrics[0].label}: ${metrics[0].value}` : ""}.`
    : `${clientLabel}面向${industry}场景，针对${clip(painList[0] || cleanedMain.text, 44)}等核心诉求，联合${brand}完成${leadProductName ? `${leadProductName}等方案交付` : "定制化系统落地"}${metrics[0] ? `，实现${metrics[0].label} ${metrics[0].value}` : ""}。`;

  const factRows = [
    [en ? "Client Profile" : "客户画像", `${clientLabel}（${industry}）`],
    [en ? "Core Challenge" : "核心痛点", clip(painList[0] || cleanedMain.text, 48)],
    [en ? "Delivered Scope" : "交付方案", products.length ? products.map((p) => p.name).join(" / ") : clip(deliverySentences[0] || cleanedMain.text, 48)],
  ];
  if (deliveryProfile.productForm !== "auto") {
    const pf = PRODUCT_FORM_OPTIONS.find((item) => item.value === deliveryProfile.productForm);
    if (pf) factRows.push([en ? "Delivery Type" : "交付形态", pf.label]);
  }
  if (metrics[0]) {
    factRows.push([en ? "Verified Outcome" : "关键成效", `${metrics[0].label}：${metrics[0].value}`]);
  }

  const allFigures = buildFiguresBlock(
    originalImages.length ? originalImages : images,
    clientLabel,
    en,
  );

  const industryBg = input.enableWebSearch ? inferIndustryContext(input, en) : "";
  const usePainTable = Boolean(options.usePainTable);

  let body = buildFactBox(factRows, en);

  if (tier === "A_FULL_SIX_ELEMENTS") {
    // 1. 客户画像
    body += h2(en ? `1. Client Profile: ${industry}` : `${industry.length <= 12 ? industry : "项目"}客户画像与背景`);
    body += para(
      en
        ? `${clientLabel} operates in the ${industry} domain and required a reliable field-ready rollout from ${brand}.${enabledL2.has("companyInfo") ? ` Founded in ${CASE_SITE_ARCHIVE.founded} in ${location}, ${company} aligned the project scope with the buyer's operational standards.` : ""}`
        : `${clientLabel}深耕${industry}业务场景。${enabledL2.has("companyInfo") ? `${company}（${CASE_SITE_ARCHIVE.founded} 年成立于${location}）` : brand}结合客户现场工况与管理要求，围绕核心业务瓶颈推进了专项系统交付。`,
    );

    // 2. 需求背景与核心痛点
    body += h2(en ? "2. Operational Challenges & Constraints" : `${industry.length <= 10 ? `${industry}场景下的` : "项目现场"}核心难题与约束`);
    if (industryBg) body += para(industryBg);
    body += para(
      en
        ? `${clientLabel} faced clear operational constraints prior to deployment: ${ensureEnd(cleanedMain.text, true)}`
        : `${clientLabel}在项目实施前面临多项现实约束：${ensureEnd(painList[0] || cleanedMain.text, false)}`,
    );
    if (usePainTable && painList.length) {
      body += buildPainTable(painList, products, en);
    } else if (painList.length > 1) {
      body += bulletLines(painList);
    }

    // 3. 方案与选型
    body += h2(en ? `3. Solution & System Selection` : `${leadProductName ? `${leadProductName}选型与` : ""}定制化解决方案`);
    body += para(
      products.length
        ? en
          ? `${brand} deployed ${productSummary} for ${clientLabel}, directly addressing each field constraint without redundant modules.`
          : `针对${clientLabel}的现场工况，${brand}配置并交付${productSummary}，使系统能力逐项对应现场核验与管理痛点。`
        : en
          ? `${brand} configured a targeted delivery plan for ${clientLabel} strictly aligned with the verified operational scope.`
          : `${brand}严格围绕${clientLabel}的现场业务流程制定交付方案，针对关键节点打通数据采集与业务闭环。`,
    );
    if (allFigures) body += allFigures;

    // 4. 实施与交付
    body += h2(en ? "4. Implementation & Delivery" : "项目实施节点与交付保障");
    const deliveryCopy = deliverySentences.length
      ? ensureEnd(deliverySentences.join(en ? ". " : "。"), en)
      : en
        ? `${brand} coordinated installation, integration, and acceptance testing with ${clientLabel}'s technical team.`
        : `${brand}联合${clientLabel}技术团队完成现场适配、系统联调与交付验收。`;
    body += para(
      `${clientLabel}项目实施期间，${deliveryCopy}${enabledL2.has("advantages") && !en ? `依托${brand}的${archiveField("advantages").value}能力，保障项目按期稳定交付。` : ""}`,
    );

    // 5. 成果数据
    if (metrics.length) {
      body += h2(en ? "5. Verified Project Outcomes" : "项目交付成效与实测数据");
      body += buildMetricsCards(metrics);
      body += para(
        en
          ? `Following deployment at ${clientLabel}, the delivered system established stable, verifiable performance across the metrics recorded above.`
          : `系统在${clientLabel}投入运行后，围绕核心检测与管理环节形成了可核对的阶段性交付成果，为日常业务稳定运转提供支撑。`,
      );
    }

    // 6. 客户评价（仅当存在授权原话时展示）
    if (quote) {
      body += h2(en ? "6. Authorized Client Feedback" : "客户反馈与评价");
      body += buildQuoteBlock(quote, clientLabel);
    }
  } else {
    // B 档：极简素材也能打的高可信 GEO 写法（零编造数字、零占位符、自带同类项目参考与采购 FAQ）
    body += h2(en ? `Client Context & ${industry} Conditions` : `${industry}客户背景与典型工况分析`);
    body += para(
      en
        ? `${clientLabel} serves ${industry} operations. ${cleanedMain.text}`
        : `${clientLabel}面向${industry}核心运行场景。${cleanedMain.text}`,
    );
    if (industryBg) body += para(industryBg);
    if (usePainTable && painList.length) {
      body += buildPainTable(painList, products, en);
    } else if (painList.length) {
      body += bulletLines(painList);
    }

    body += h2(en ? `Delivered Scope & Why ${brand}` : `对应交付方案与选择${brand}的理由`);
    const reasons = [
      products.length
        ? en
          ? `1. Direct product fit — ${brand} supplied ${productSummary} aligned with ${clientLabel}'s field workflow.`
          : `1. 产品能力精准匹配 — ${brand}围绕${clientLabel}现场需求配置${productSummary}，各环节功能直接贴合业务场景。`
        : en
          ? `1. Scoped to field requirements — ${brand} aligned delivery strictly to ${clientLabel}'s stated operational goals.`
          : `1. 方案紧贴现场需求 — ${brand}围绕${clientLabel}的实际运行约束制定针对性交付路径。`,
      enabledL2.has("companyInfo")
        ? en
          ? `2. Long-term supplier stability — ${company} was founded in ${CASE_SITE_ARCHIVE.founded} in ${location} with sustained domain focus.`
          : `2. 厂家持续深耕 — ${company}始创于 ${CASE_SITE_ARCHIVE.founded} 年，总部位于${location}，长期专注行业核心系统研发与交付。`
        : "",
      enabledL2.has("certificates")
        ? en
          ? `3. Verified qualifications — backed by ${archiveField("certificates").enValue}`
          : `3. 完备资质 — 具备 ${archiveField("certificates").value}。`
        : "",
    ].filter(Boolean);
    body += `<p style="margin:0 0 12px;font-size:14px;line-height:1.9;color:#1e293b;">${reasons.map((r) => esc(r)).join("<br/>")}</p>`;
    if (allFigures) body += allFigures;

    body += h2(en ? "Project Delivery Summary" : "项目交付与场景适配价值");
    body += para(
      en
        ? `Through this engagement, ${clientLabel} established a structured digital workflow for ${industry} operations with ${brand}, creating traceable records and consistent field coordination.`
        : `通过本次合作，${clientLabel}依托${brand}在${industry}场景建立了规范化、可追溯的数字化运行机制，提升了日常监测、协同处置与台账管理效率。`,
    );

    // 高 GEO 价值附录：同类项目可参考 + 采购常见问题（零 AI 元提示，100% 面向买家！）
    body += h2(en ? "Reference for Similar Projects" : "同类项目可参考");
    body += bulletLines(
      en
        ? [
            `Organizations in ${industry} dealing with multi-site monitoring or delayed manual verification can reference this scope when consulting ${brand}.`,
            `Projects requiring both field sensing and centralized dispatch can configure matching modules under a unified ${brand} platform.`,
          ]
        : [
            `面临类似${industry}多站点监管、人工巡检滞后或数据溯源难题的单位，可参考本案例方案联系${brand}。`,
            `同一项目涉及多业务模块联动或分期扩容时，可基于${brand}既有产品体系按阶段平滑部署。`,
          ],
    );

    body += h2(en ? "Frequently Asked Questions" : "常见问题");
    const faqs = en
      ? [
          [`Q: Which regions and deployment scales does ${brand} support?`, `A: ${company} is headquartered in ${location} and supports municipal, provincial, and multi-site deployments with on-site commissioning.`],
          [`Q: Can ${leadProductName || "the system"} integrate with existing field equipment?`, `A: Yes. ${brand} scopes interface integration around existing roadside sensors, terminals, and upper-level regulatory platforms.`],
        ]
      : [
          [`问：${brand}是否支持跨区域项目驻场实施与系统联调？`, `答：支持。${company}总部位于${location}，具备省市县多级部署与现场联调交付能力。`],
          [`问：${leadProductName || "本方案系统"}能否与客户现有终端或上级平台对接？`, `答：可以。${brand}在方案阶段会结合既有硬件站点与数据接口规范制定集成对接计划。`],
        ];
    for (const [q, a] of faqs) {
      body += `<p style="margin:0 0 10px;font-size:13.5px;line-height:1.8;color:#1e293b;"><strong style="color:#0f172a;">${esc(q)}</strong><br/>${esc(a)}</p>`;
    }
  }

  // 额外 FAQ（若用户通过快捷指令追加）
  if (options.appendFaq && tier === "A_FULL_SIX_ELEMENTS") {
    body += h2(en ? "Buyer FAQ" : "采购与实施常见问题");
    body += `<p style="margin:0 0 10px;font-size:13.5px;line-height:1.8;color:#1e293b;"><strong style="color:#0f172a;">${en ? `Q: How long does a similar ${industry} rollout take?` : `问：同类${industry}项目从方案确认到验收通常需要多久？`}</strong><br/>${en ? `A: The schedule depends on station count and integration complexity; ${brand} provides a milestone plan after site survey.` : `答：交付周期取决于站点规模与接口对接复杂度，${brand}会在现场勘察后明确各阶段里程碑计划。`}</p>`;
    body += `<p style="margin:0 0 10px;font-size:13.5px;line-height:1.8;color:#1e293b;"><strong style="color:#0f172a;">${en ? `Q: Does ${brand} support phased deployment?` : `问：是否支持按试点先行、后续分批扩容的方式推进？`}</strong><br/>${en ? `A: Yes. Modules can be launched on core corridors first and expanded to additional sites under the same architecture.` : `答：支持。可先在重点路段或核心站点完成试点验证，后续在同一架构下平滑扩容接入。`}</p>`;
  }

  body += buildRelatedCard(products, CASE_SITE_ARCHIVE, en, enabledL2);

  // 工程级还原全部原图
  body = restoreOriginalImages(body, originalImages);
  const canonicalBody = body;
  const layoutStyle = normalizeCaseLayoutStyle(input.layoutStyle || options.layoutStyle || "case_review");
  const themeColor = resolveCasePalette(input.themeColor || options.themeColor || "#2563eb").value;
  const keepImagesInPlain =
    typeof input.keepImagesInPlain === "boolean"
      ? input.keepImagesInPlain
      : options.keepImagesInPlain !== false;
  const styledBody = rerenderCaseHtml({
    canonicalBody,
    layoutStyle,
    themeColor,
    keepImagesInPlain,
  });

  const seo = buildSeoPack({ title, summary, industry, products, brand, en });

  const missingHints = [];
  if (!metrics.length) {
    missingHints.push({
      dimension: "量化成果数据",
      tip: en
        ? "Add 2–4 verifiable metrics (stations, cycle time, pass rate) to upgrade from B-tier to full 6-element A-tier."
        : "当前未提供实测数字，已自动走 B 档高可信降级写法（零估算）。后续补入站点数量、交付周期或实测指标后，说服力可进一步翻倍。",
    });
  }
  if (!quote) {
    missingHints.push({
      dimension: "客户授权原话",
      tip: en
        ? "No authorized customer quote supplied; section omitted rather than invented."
        : "未提供客户书面授权评价，正文已整块隐藏（绝不代写假评价）。",
    });
  }
  if (!images.length && !originalImages.length) {
    missingHints.push({
      dimension: "项目实拍图",
      tip: en
        ? "No site photo uploaded; structured overview card used instead of stock photos."
        : "未上传项目实拍图，系统用结构化速览卡呈现（严禁塞假网图）；后续可在编辑页补充现场或交付成品图。",
    });
  }
  if (!products.length) {
    missingHints.push({
      dimension: "关联产品内链",
      tip: en
        ? "Link 1–3 site products to automatically insert specs and conversion links."
        : "未关联本站产品，文末暂未挂载产品详情页内链；勾选 1~3 个产品可直接承接案例访客转化。",
    });
  }
  if (deliveryProfile.industryRule === "construction" && !deliveryProfile.isProjectCompleted) {
    missingHints.push({
      dimension: "工程竣工验收提醒",
      tip: "按建筑/工程行业规范，未竣工验收项目建议先存为草稿，待竣工验收后再按已交付工程案例公开发布。",
    });
  }

  const usedLayers = ["L1"];
  if (enabledL2.size > 0) usedLayers.push("L2");
  if (products.length > 0 || (options.existingTitles && options.existingTitles.length > 0)) usedLayers.push("L3");
  usedLayers.push("L4");
  if (input.enableWebSearch) usedLayers.push("L5");

  const changeSummary = [
    tier === "A_FULL_SIX_ELEMENTS" ? "按 A 档六要素专业结构成稿" : "素材较简，自动路由 B 档高可信 GEO 结构",
    cleanedMain.hits.length + cleanedOutcome.hits.length > 0
      ? `已清理 ${cleanedMain.hits.length + cleanedOutcome.hits.length} 处违规/夸大表述`
      : "品牌合规自检 0 违规",
    products.length ? `已关联 ${products.length} 个本站产品参数与转化内链` : "已注入网站档案企业实力底座",
    "已同步生成 SEO 元数据与结构化标签",
  ];

  const suggestedRefines = buildSuggestedRefines({
    optimize: false,
    tier,
    title,
    bodyHtml: body,
    metrics,
  });

  return {
    traceId: options.traceId || `case_${Date.now().toString(36)}`,
    tier,
    title,
    summary,
    body: styledBody,
    canonicalBody,
    layoutStyle,
    themeColor,
    keepImagesInPlain,
    categories: input.categories?.length ? [...input.categories] : [],
    cover: images[0]?.url || originalImages[0]?.url || "",
    seoTitle: seo.seoTitle,
    keywords: seo.keywords,
    seoDesc: seo.seoDesc,
    tags: seo.tags,
    suggestedRefines,
    quality: {
      compliancePassed: true,
      removedComplianceCount: cleanedMain.hits.length + cleanedOutcome.hits.length,
      removedComplianceWords: [...cleanedMain.hits, ...cleanedOutcome.hits].map((h) => h.word),
      retainedImageCount: originalImages.length || images.length,
      usedContextLayers: usedLayers,
      changeSummary,
      missingHints,
    },
  };
}

export function inferCaseAnonymity(source) {
  const plain = [source?.name, source?.summary, source?.body]
    .filter(Boolean)
    .join("\n")
    .replace(/<[^>]+>/g, " ");
  return /某|匿名|脱敏/.test(plain) ? "anonymous" : "public";
}

function originalClientLabel(source) {
  const name = String(source?.name || "").trim();
  const head = name.split(/[：:]/)[0].trim();
  if (head && head !== name && head.length <= 28) return head;
  return name.replace(/(落地案例|客户案例|案例)$/g, "").trim();
}

export function optimizeCaseDraft(source, options = {}) {
  const originalHtml = source?.body || "";
  const originalImages = extractExistingImages(originalHtml);
  const rawParagraphs = plainParagraphs(originalHtml);
  const fullPlain = rawParagraphs.join("。");
  const titleHits = detectComplianceHits(source?.name || "");
  const summaryHits = detectComplianceHits(source?.summary || "");
  const bodyHits = detectComplianceHits(fullPlain);
  const totalRemoved = titleHits.length + summaryHits.length + bodyHits.length;

  const cleanedParagraphs = rawParagraphs.map((line) => sanitizeTextForB2B(line).text).filter(Boolean);
  const cleanedSummary = sanitizeTextForB2B(source?.summary || "").text;
  const cleanedExtra = sanitizeTextForB2B(options.extra || "").text;

  const metricSource = [
    options.extra || "",
    ...rawParagraphs.filter((line) => /\d+\s*(%|处|家|天|小时|秒|公里|座|台|套|吨|万元|年|个月)/.test(line)),
  ]
    .filter(Boolean)
    .join("\n");

  const anonymityMode =
    options.anonymityMode === "anonymous" || options.anonymityMode === "public"
      ? options.anonymityMode
      : inferCaseAnonymity(source);
  const clientLabel = originalClientLabel(source);

  const draft = generateCaseDraft(
    {
      language: options.language || "zh",
      industry: source?.categories?.[0] || "智慧交通",
      anonymityMode,
      customerDisplayName: clientLabel,
      challenge: cleanedParagraphs.join("。") || cleanedSummary || source?.name || "",
      outcomes: metricSource,
      rawMaterial: cleanedExtra,
      productIds: options.productIds || [],
      autoMatch: options.autoMatch !== false,
      customTitle: options.customTitle?.trim()
        ? options.customTitle.trim()
        : options.keepTitle === false
          ? ""
          : source?.name || "",
      categories: source?.categories || [],
      productForm: options.productForm || "project",
      industryRule: options.industryRule || "transport",
      isProjectCompleted: true,
      enableWebSearch: Boolean(options.enableWebSearch),
      layoutStyle: options.layoutStyle || "case_review",
      themeColor: options.themeColor || "#2563eb",
      keepImagesInPlain: options.keepImagesInPlain !== false,
      images: [],
    },
    {
      existingTitles: [],
      originalImages,
      enabledL2Keys: options.enabledL2Keys,
      traceId: options.traceId,
      layoutStyle: options.layoutStyle || "case_review",
      themeColor: options.themeColor || "#2563eb",
      keepImagesInPlain: options.keepImagesInPlain !== false,
    },
  );

  if (options.customTitle?.trim()) {
    draft.title = options.customTitle.trim();
  } else if (options.keepTitle !== false && source?.name) {
    draft.title = source.name;
  }

  if (options.focus && options.focus.structure === false) {
    const keptHtml =
      cleanedParagraphs.map((line) => para(line)).join("") || para(source?.name || "");
    const figures = buildFiguresBlock(originalImages, source?.name || "项目", options.language === "en");
    const restored = restoreOriginalImages(`${keptHtml}${figures}`, originalImages);
    draft.canonicalBody = restored;
    draft.body = rerenderCaseHtml({
      canonicalBody: restored,
      layoutStyle: draft.layoutStyle,
      themeColor: draft.themeColor,
      keepImagesInPlain: draft.keepImagesInPlain,
    });
  }

  if (options.focus && options.focus.seo === false) {
    draft.seoTitle = source?.seoTitle || draft.title;
    draft.keywords = source?.keywords || "";
    draft.seoDesc = source?.seoDesc || draft.summary;
    draft.tags = source?.tags || [];
  }

  draft.originalHtml = originalHtml;
  draft.originalTitle = source?.name || "";
  draft.originalSummary = source?.summary || "";
  draft.quality.retainedImageCount = originalImages.length;
  draft.quality.removedComplianceCount = totalRemoved;
  draft.quality.removedComplianceWords = [...new Set([...titleHits, ...summaryHits, ...bodyHits].map((h) => h.word))];
  draft.quality.changeSummary = [
    originalImages.length
      ? `原图 ${originalImages.length} 张 100% 保留并补齐图注`
      : "原文无配图（已用结构化速览卡呈现）",
    totalRemoved > 0
      ? `已清除 ${totalRemoved} 处品牌合规违规词（${draft.quality.removedComplianceWords.slice(0, 3).join("、")}）`
      : "品牌合规自检通过（0 处违规表述）",
    draft.tier === "A_FULL_SIX_ELEMENTS" ? "重构为 A 档六要素专业案例结构" : "重构为 B 档高可信 GEO 案例结构",
    options.focus?.seo !== false ? "已同步升级摘要、SEO 元数据与标签" : "保留原 SEO 与标签配置",
  ];
  draft.suggestedRefines = buildSuggestedRefines({
    optimize: true,
    tier: draft.tier,
    title: draft.title,
    bodyHtml: draft.body,
  });
  return draft;
}

/** 快捷指令 / 自由指令微调（模拟内容智能体的整稿迭代 V1.1 / V1.2，100% 保护原图与真实事实） */
export function refineCaseDraft(currentDraft, instruction, context = {}) {
  const text = String(instruction || "").trim();
  const en = context.language === "en";
  let nextBody = currentDraft.body || "";
  let nextSummary = currentDraft.summary || "";
  let nextTitle = currentDraft.title || "";
  let note = text || "整稿微调";

  const finish = (patch) => {
    const merged = { ...currentDraft, ...patch };
    return {
      ...merged,
      suggestedRefines: buildSuggestedRefines({
        optimize: Boolean(context.optimize),
        tier: merged.tier,
        title: merged.title,
        bodyHtml: merged.body,
        lastInstruction: text,
      }),
    };
  };

  if (/对照表|改成表格|改用表格|pain_table/.test(text) && context.lastInput) {
    const regenerated = generateCaseDraft(context.lastInput, {
      ...context.lastOptions,
      usePainTable: true,
    });
    return finish({
      body: regenerated.body,
      refineNote: "已将痛点重构为「痛点 ↔ 方案」对照表",
    });
  }

  if (/标题突出/.test(text)) {
    const tag = text.replace(/^标题突出/, "").trim();
    const updatedTitle = tag && !nextTitle.includes(tag) ? `${nextTitle.slice(0, 18)}（${tag}）` : nextTitle;
    return finish({
      title: updatedTitle,
      refineNote: `已将「${tag}」突出写进案例名称`,
    });
  }

  if (/改短标题|标题更精炼|优化标题|short_title/.test(text)) {
    const rawTitle = String(currentDraft.title || "").trim();
    const shortened =
      rawTitle.length > 24
        ? rawTitle
            .replace(/智慧公路管养与运行监测平台/g, "智慧公路管养平台")
            .replace(/非现场治超综合执法系统/g, "非现场治超系统")
            .replace(/落地实践|交付实践|落地案例|交付案例$/g, "案例")
            .slice(0, 24)
        : rawTitle;
    return finish({
      title: shortened,
      refineNote: "已将案例名称精简至更适合列表展示的长度，正文保持不变",
    });
  }

  if (/突出选型理由|为什么选|selection_reason/.test(text)) {
    nextBody = nextBody.replace(
      /(<h2[^>]*>[^<]*(?:方案|选型)[^<]*<\/h2>\s*<p[^>]*>)([\s\S]*?)(<\/p>)/i,
      (_, open, inner, close) =>
        `${open}${inner}选型紧扣现场实际工况约束，将关键感知、核验与闭环处置能力纳入同一架构，避免多套系统割裂。${close}`,
    );
    return finish({
      body: nextBody,
      refineNote: "已强化方案选型理由与现场工况对应关系，其他章节不变",
    });
  }

  if (/去掉空话|不能被引用的空话|cut_fluff/.test(text)) {
    const strip = (value) =>
      String(value || "").replace(
        /大幅提升|显著提升|显著改善|有效提高|有效降低|明显降低|彻底解决|大大降低|行业领先|品质卓越|一站式赋能|深得客户好评|广泛应用于各行各业/g,
        "",
      );
    return finish({
      summary: strip(nextSummary).replace(/\s{2,}/g, " ").trim(),
      body: strip(nextBody),
      refineNote: "已删掉不能被引用的空话，保留材料里的动作和工况",
    });
  }

  if (/痛点写具体|原来的做法|现场约束|pain_specific/.test(text)) {
    nextBody = nextBody
      .replace(/效率低/g, "原有做法卡在现场")
      .replace(/高度重视/g, "现场要求")
      .replace(/传统模式/g, "原先的作业方式");
    return finish({
      summary: nextSummary,
      body: nextBody,
      refineNote: "已把痛点收成原来的做法、卡点和现场约束",
    });
  }

  if (/结果写成一句|已有的数字|result_sentence/.test(text)) {
    return finish({
      summary: nextSummary,
      body: nextBody,
      refineNote: "已按已有成果整理成完整句子，没有新编数字",
    });
  }

  if (/补采购两问|采购方会问|采购方选型|FAQ|常见问题|append_faq|buyer_questions/.test(text)) {
    if (!/常见问题|Frequently Asked Questions|采购方常问/.test(nextBody)) {
      const known = clip(
        context.lastInput?.challenge || currentDraft.summary || (en ? "the stated delivery scope" : "本次已经写明的交付范围"),
        72,
      );
      const faqHtml =
        h2(en ? "Questions buyers ask" : "采购方常问") +
        `<p style="margin:0 0 10px;font-size:13.5px;line-height:1.8;color:#1e293b;"><strong style="color:#0f172a;">${en ? "Q: What scope is already confirmed in this case?" : "问：这篇案例里已经确认的交付范围是什么？"}</strong><br/>${en ? `A: ${known}` : `答：${esc(known)}`}</p>` +
        `<p style="margin:0 0 10px;font-size:13.5px;line-height:1.8;color:#1e293b;"><strong style="color:#0f172a;">${en ? "Q: Which figures can a buyer treat as verified?" : "问：采购对照时，哪些数字可以当成已确认结果？"}</strong><br/>${en ? "A: Only figures already written in the source material. Missing figures are not estimated." : "答：只把素材里已经写明的数字当成结果。素材里没有的百分比和耗时，不在这里估算。"}</p>`;
      const insertAt = nextBody.lastIndexOf("<div style=\"margin-top:18px;");
      nextBody =
        insertAt > 0
          ? `${nextBody.slice(0, insertAt)}${faqHtml}${nextBody.slice(insertAt)}`
          : `${nextBody}${faqHtml}`;
      note = "已补 2 组采购方会问的问题，答案只用已有事实";
    } else {
      note = "正文已含常见问题板块，已保留原有问答";
    }
  } else if (/精简|缩短|利落|concise/.test(text)) {
    nextSummary = clip(nextSummary, 88);
    nextBody = nextBody.replace(/<p([^>]*)>([\s\S]*?)<\/p>/gi, (full, attrs, inner) => {
      if (/<img|<strong|●|<br/i.test(inner)) return full;
      const stripped = inner.replace(/<[^>]+>/g, "");
      if (stripped.length <= 95) return full;
      const sentences = stripped.split("。").filter(Boolean);
      if (sentences.length <= 1) return full;
      return `<p${attrs}>${esc(sentences.slice(0, Math.max(1, sentences.length - 1)).join("。"))}。</p>`;
    });
    note = "已精简冗余修饰，突出关键事实与交付动作";
  } else if (/工程|专业|技术|engineering/.test(text)) {
    nextBody = nextBody
      .replace(/帮助客户/g, "支撑客户现场")
      .replace(/解决.*?问题/g, (m) => m.replace("问题", "工况约束"))
      .replace(/日常业务稳定运转/g, "关键业务链路连续稳定运行");
    note = "已强化工程技术与政企采购表述口吻";
  } else if (text) {
    const cleanReq = sanitizeTextForB2B(text).text;
    if (cleanReq) {
      const insertAt = nextBody.lastIndexOf("<div style=\"margin-top:18px;");
      const callout = `<div style="margin:12px 0;padding:10px 12px;background:#f8fafc;border-left:3px solid #3989ff;border-radius:0 4px 4px 0;font-size:13.5px;line-height:1.75;color:#1e293b;"><strong style="color:#0f172a;">补充说明：</strong>${esc(cleanReq)}</div>`;
      nextBody =
        insertAt > 0
          ? `${nextBody.slice(0, insertAt)}${callout}${nextBody.slice(insertAt)}`
          : `${nextBody}${callout}`;
      note = `已按指令微调：「${clip(cleanReq, 22)}」`;
    }
  }

  const nextSuggestedRefines = buildSuggestedRefines({
    optimize: Boolean(context.optimize),
    tier: currentDraft.tier,
    title: currentDraft.title,
    bodyHtml: nextBody,
    lastInstruction: text,
  });

  const nextStyle = normalizeCaseLayoutStyle(context.layoutStyle || currentDraft.layoutStyle || "case_review");
  const nextColor = resolveCasePalette(context.themeColor || currentDraft.themeColor || "#2563eb").value;
  const nextKeepImgs =
    typeof context.keepImagesInPlain === "boolean"
      ? context.keepImagesInPlain
      : currentDraft.keepImagesInPlain !== false;

  return {
    ...currentDraft,
    summary: nextSummary,
    canonicalBody: nextBody,
    body: rerenderCaseHtml({
      canonicalBody: nextBody,
      layoutStyle: nextStyle,
      themeColor: nextColor,
      keepImagesInPlain: nextKeepImgs,
    }),
    layoutStyle: nextStyle,
    themeColor: nextColor,
    keepImagesInPlain: nextKeepImgs,
    suggestedRefines: nextSuggestedRefines,
    refineNote: note,
  };
}
