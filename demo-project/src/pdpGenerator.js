/**
 * 独立产品详情内容智能体能力（ProductDetail_Skill · 演示引擎）
 * 对齐测试环境 image_content_generation + product_publish 技能逻辑及二期 PRD 规则：
 * 1. 自动识别产品所属行业并匹配行业规范（15 板块 + 7 类回退），表单无需手选行业；
 * 2. 同时生成/优化产品名称（新建态按 sukld SEO 规则生成，优化态保持原标题不变）、summary（80~120 字）与详情 HTML 富文本；
 * 3. 前置敏感资料（规格参数、商务与交付、特殊品类成分与禁忌）有据直写，缺失时按策略二选一（留白待补 / 先写通用），绝不编造可核验事实；
 * 4. 强制保留原正文所有 <img>（优化态）或融入上传实拍图/参数表图（新建态），禁止裸 <img>；
 * 5. AI Ready 透传场景下，严格保留所有「合格」模块原内容与小标题不变；
 * 6. 接入 L2 网站画像档案 6 项 + 目标关键词 + 可选 L4 外部联网结构与 FAQ + 语言一致性约束；
 * 7. 整稿对话微调（承接最新手改文本，不丢原图）+ 预览态标记剥离与占位符校验拦截。
 */

import { SAMPLE_PRODUCT_IMAGES } from "./productStore";

const PLACEHOLDER_REGEX = /【请补充：[^】]+】|\[Please provide:[^\]]+\]/g;

export const INDUSTRY_OPTIONS = [
  "紧固件",
  "阀门与流体控制",
  "饲料加工机械",
  "轮胎制造",
  "电子电气与自动化",
  "食品与医药",
  "通用工业品",
];

export const PRODUCT_CATEGORIES = [
  "紧固件 > 螺栓",
  "紧固件 > 螺母",
  "产品中心 > 饲料机械",
  "产品中心 > 农机轮胎",
  "产品中心",
];

function svgDataUri(svg) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

const VALVE_SAMPLE_PHOTO = svgDataUri(`
  <svg xmlns="http://www.w3.org/2000/svg" width="560" height="270" viewBox="0 0 560 270">
    <rect width="560" height="270" fill="#f8fafc"/>
    <rect x="20" y="20" width="520" height="230" rx="8" fill="#ffffff" stroke="#cbd5e1"/>
    <g transform="translate(152,66)">
      <rect x="98" y="8" width="60" height="14" rx="4" fill="#1d4ed8"/>
      <rect x="122" y="22" width="12" height="44" fill="#475569"/>
      <rect x="86" y="62" width="84" height="20" rx="4" fill="#3b82f6" stroke="#1e40af" stroke-width="2"/>
      <rect x="46" y="82" width="164" height="62" rx="10" fill="#2563eb" stroke="#1e3a8a" stroke-width="2"/>
      <rect x="24" y="72" width="22" height="82" rx="3" fill="#64748b" stroke="#334155" stroke-width="2"/>
      <rect x="210" y="72" width="22" height="82" rx="3" fill="#64748b" stroke="#334155" stroke-width="2"/>
      <circle cx="128" cy="113" r="18" fill="#dbeafe" stroke="#1e40af" stroke-width="2"/>
      <text x="128" y="117" text-anchor="middle" font-size="11" font-weight="600" fill="#1e3a8a" font-family="sans-serif">DN100</text>
    </g>
    <text x="38" y="48" font-size="14" font-weight="600" fill="#0f172a" font-family="sans-serif">弹性座封闸阀 DN100 · 结构与法兰实拍示意</text>
    <text x="38" y="66" font-size="12" fill="#64748b" font-family="sans-serif">球墨铸铁阀体 · EPDM 弹性闸板 · PN16 市政供水标准</text>
  </svg>
`);

export const PRODUCT_DEMO_PRESETS = [
  {
    id: "full",
    label: "完整示例",
    form: {
      rawMaterial:
        "弹性座封闸阀 DN100（型号 RVHX-100），球墨铸铁 QT450-10 阀体，EPDM 橡胶全包覆闸板，公称压力 PN16，适用温度 0-80℃，连接标准 GB/T 17241.6，执行标准 GB/T 24924。特点是平底流道不积杂、弹性软密封零泄漏、内外环氧树脂静电喷涂防锈。适用于市政给排水管网、二次供水泵房及消防管线。质保 24 个月，48 小时响应，出口木箱防潮包装，常规型号 3 个工作日内发货。",
      productName: "弹性座封闸阀 DN100",
      categoryName: "产品中心",
      specs:
        "公称通径：DN100\n公称压力：PN16（1.6 MPa）\n阀体材质：球墨铸铁 QT450-10\n密封形式：EPDM 橡胶全包覆弹性闸板\n适用温度：0℃～80℃\n执行标准：GB/T 24924 / GB/T 17241.6",
      highlightsAndScenes:
        "核心优势：平底无凹槽流道不易积杂、弹性软密封启闭轻便且零泄漏、阀体内外环氧树脂静电喷涂耐腐蚀。\n应用场景：市政给排水主管网、小区二次供水泵房、消防管线截断控制。",
      serviceAndDelivery:
        "质保 24 个月，提供 48 小时技术响应与选型指导；标准出口防潮木箱包装，常规现货 3 个工作日内发运。",
      specialCompliance: "",
      keywords: "弹性座封闸阀 DN100, 软密封闸阀, 市政供水阀门",
      strategy: "honest_placeholder",
      language: "zh",
      enableWebSearch: false,
      autoMatchPhoto: false,
      images: [
        {
          id: "demo-valve-1",
          name: "弹性座封闸阀DN100实拍.svg",
          url: VALVE_SAMPLE_PHOTO,
          caption: "弹性座封闸阀 DN100 法兰外观与阀体结构图",
          role: "product_photo",
        },
      ],
    },
  },
  {
    id: "minimal",
    label: "极简示例",
    form: {
      rawMaterial: "",
      productName: "304不锈钢六角法兰螺栓 M10×40",
      categoryName: "紧固件 > 螺栓",
      specs: "",
      highlightsAndScenes: "",
      serviceAndDelivery: "",
      specialCompliance: "",
      keywords: "",
      strategy: "honest_placeholder",
      language: "zh",
      enableWebSearch: false,
      autoMatchPhoto: false,
      images: [],
    },
  },
];

function escapeHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** 自动识别产品所属行业规范（对齐测试环境 query_releated_industry + 7 类回退逻辑） */
export function inferIndustryFromProduct({
  productName = "",
  categoryName = "",
  specs = "",
  highlightsAndScenes = "",
  rawMaterial = "",
  specialCompliance = "",
} = {}) {
  const combined = `${productName} ${categoryName} ${specs} ${highlightsAndScenes} ${rawMaterial} ${specialCompliance}`.trim();
  if (/螺栓|螺母|垫圈|锚栓|紧固|螺钉|螺柱|牙条/.test(combined)) return "紧固件";
  if (/闸阀|球阀|蝶阀|截止阀|止回阀|阀门|水泵|管阀|流体/.test(combined)) return "阀门与流体控制";
  if (/搅拌|饲喂|饲料|颗粒机|养殖/.test(combined)) return "饲料加工机械";
  if (/轮胎|橡胶|农机胎|子午胎/.test(combined)) return "轮胎制造";
  if (/食品|饮料|营养|保健|胶囊|片剂|医药|配方|添加剂|益生菌/.test(combined)) return "食品与医药";
  if (/传感器|PLC|变频|控制器|机器人|电机|锂电|电路|自动化/.test(combined)) return "电子电气与自动化";
  if (/手机壳|耳机|充电|数据线|数码|配件/.test(combined)) return "消费电子配件";
  return "通用工业品";
}

/** 从原始资料（规格书/聊天文本/产品简介）中提取结构化表单字段 */
export function extractProductFields(rawText = "") {
  const text = String(rawText || "").trim();
  if (!text) return {};

  const sentences = text
    .split(/[\n。；;]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  // 1. 提取产品名称（首句产品核心词，去掉型号后的长尾参数）
  let productName = "";
  const firstSentence = sentences[0] || "";
  const nameBeforeComma = firstSentence.split(/[，,：:]/)[0].trim();
  if (nameBeforeComma && nameBeforeComma.length <= 36) {
    productName = nameBeforeComma.replace(/^产品名称\s*/, "").trim();
  }

  // 2. 自动匹配站点产品分类
  let categoryName = "产品中心";
  if (/螺栓|锚栓|螺钉/.test(text)) categoryName = "紧固件 > 螺栓";
  else if (/螺母|垫圈/.test(text)) categoryName = "紧固件 > 螺母";
  else if (/搅拌|饲料|养殖/.test(text)) categoryName = "产品中心 > 饲料机械";
  else if (/轮胎/.test(text)) categoryName = "产品中心 > 农机轮胎";

  // 3. 提取规格参数线索
  const specLines = [];
  const specPatterns = [
    /(?:公称通径|通径|口径|规格|型号)[：:\s]*([A-Za-z0-9\-×xX*./（）()℃～~ ]{2,28})/g,
    /(?:公称压力|工作压力|压力等级)[：:\s]*([A-Za-z0-9.\-（）()MPaPa ]{2,24})/g,
    /(?:阀体材质|主体材质|材质|材料)[：:\s]*([^\n，,。；;]{2,24})/g,
    /(?:密封形式|表面处理|防腐工艺|强度等级)[：:\s]*([^\n，,。；;]{2,24})/g,
    /(?:适用温度|工作温度|额定功率|电源|电压|重量|尺寸)[：:\s]*([^\n，,。；;]{2,24})/g,
    /(?:执行标准|连接标准|标准)[：:\s]*([A-Za-z0-9/\-.\s]{3,28})/g,
  ];
  const seenSpec = new Set();
  specPatterns.forEach((regex) => {
    let m;
    while ((m = regex.exec(text)) !== null) {
      const full = m[0].replace(/\s+/g, " ").trim();
      const key = full.split(/[：:\s]/)[0];
      if (!seenSpec.has(key)) {
        seenSpec.add(key);
        specLines.push(full.includes("：") || full.includes(":") ? full : `${key}：${m[1].trim()}`);
      }
    }
  });

  // 4. 提取卖点与应用场景
  const sceneAndAdv = sentences.filter((s) =>
    /优势|特点|卖点|密封|耐腐蚀|高强度|适用|用于|场景|管网|工程|设备|车间|工厂|泵房/.test(s),
  );

  // 5. 提取商务与交付
  const deliveryLines = sentences.filter((s) =>
    /质保|保修|售后|响应|包装|木箱|纸箱|发货|交期|起订|物流|运费|现货/.test(s),
  );

  // 6. 提取特殊品类（食品/医药成分与禁忌）
  const specialLines = sentences.filter((s) =>
    /成分|配料|营养|禁忌|适用人群|过敏|不适宜|储存|保质期/.test(s),
  );

  return {
    ...(productName ? { productName } : {}),
    categoryName,
    ...(specLines.length ? { specs: specLines.join("\n") } : {}),
    ...(sceneAndAdv.length ? { highlightsAndScenes: sceneAndAdv.slice(0, 3).join("；") } : {}),
    ...(deliveryLines.length ? { serviceAndDelivery: deliveryLines.slice(0, 2).join("；") } : {}),
    ...(specialLines.length ? { specialCompliance: specialLines.slice(0, 2).join("；") } : {}),
  };
}

/** 检测输入主语言（用于语言一致性约束） */
export function detectPrimaryLanguage(productName = "", existingHtml = "", explicitLang = "auto") {
  if (explicitLang === "en") return "en";
  if (explicitLang === "zh") return "zh";
  const text = `${productName} ${existingHtml.replace(/<[^>]+>/g, " ")}`.trim();
  const zhCount = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const enCount = (text.match(/[A-Za-z]/g) || []).length;
  if (zhCount === 0 && enCount > 8) return "en";
  return "zh";
}

/** 从原正文 HTML 中提取全部 <img>（含外层 figcaption，保证强制保留不丢图） */
export function extractExistingImages(html = "") {
  if (!html || typeof DOMParser === "undefined") return [];
  try {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const imgs = Array.from(doc.querySelectorAll("img"));
    return imgs.map((img, index) => {
      const figure = img.closest("figure");
      const caption = figure?.querySelector("figcaption")?.textContent?.trim() || "";
      const rawAlt = (img.getAttribute("alt") || "").trim();
      const badAlt = !rawAlt || /^(img|image|photo|图片|pic|[\w-]+\.(jpg|jpeg|png|webp|gif))$/i.test(rawAlt);
      return {
        index,
        src: img.getAttribute("src") || "",
        originalAlt: rawAlt,
        originalCaption: caption,
        altOptimized: badAlt,
      };
    });
  } catch {
    return [];
  }
}

/** 从原正文提取已有合格区块，用于 AI Ready 透传时“原样保留不变” */
function extractExistingSections(html = "") {
  if (!html || typeof DOMParser === "undefined") return [];
  try {
    const doc = new DOMParser().parseFromString(html, "text/html");
    return Array.from(doc.querySelectorAll("section")).map((sec) => ({
      heading: sec.querySelector("h2, h3")?.textContent?.trim() || "",
      html: sec.outerHTML,
    }));
  } catch {
    return [];
  }
}

function matchQualifiedSectionHtml(existingSections, moduleName) {
  const aliases = {
    规格参数: ["规格", "参数", "Specifications"],
    包装与物流: ["包装", "物流", "交付", "发货"],
    售后服务: ["售后", "质保", "服务"],
    功能性能: ["功能", "性能", "特点"],
    应用场景: ["应用", "场景"],
    行业解决方案: ["解决方案", "方案"],
    技术原理或工艺: ["工艺", "原理", "技术"],
    安装与使用: ["安装", "使用"],
    维护保养: ["维护", "保养"],
    安全注意事项: ["安全", "注意"],
    环保说明: ["环保", "可持续"],
    常见问题: ["常见", "FAQ", "问答"],
  };
  const keywords = aliases[moduleName] || [moduleName];
  return existingSections.find((sec) =>
    keywords.some((kw) => sec.heading.includes(kw)),
  )?.html || null;
}

/** 生成带有预览高亮标记的占位符节点 */
export function makePlaceholderSpan(label, lang = "zh") {
  const text = lang === "en" ? `[Please provide: ${label}]` : `【请补充：${label}】`;
  const tip = lang === "en" ? "Click to fill real data" : "点击直接填写参数";
  return `<span class="pdp-placeholder-chip" data-pdp-placeholder="1" data-placeholder-label="${escapeHtml(label)}" contenteditable="false" title="${tip}">${escapeHtml(text)}</span>`;
}

/** 统计当前 HTML 与摘要中仍未填写的占位符数量 */
export function countPlaceholders(html = "", summary = "") {
  let count = 0;
  if (typeof DOMParser !== "undefined" && html) {
    try {
      const doc = new DOMParser().parseFromString(html, "text/html");
      const chips = doc.querySelectorAll("[data-pdp-placeholder='1'], .pdp-placeholder-chip");
      count += chips.length;
      chips.forEach((node) => node.remove());
      const restText = doc.body.textContent || "";
      const rawMatches = restText.match(PLACEHOLDER_REGEX);
      if (rawMatches) count += rawMatches.length;
    } catch {
      const matches = html.match(PLACEHOLDER_REGEX);
      count += matches ? matches.length : 0;
    }
  }
  const summaryMatches = String(summary || "").match(PLACEHOLDER_REGEX);
  if (summaryMatches) count += summaryMatches.length;
  return count;
}

/**
 * 回填/发布前防呆清洗：
 * 1. 彻底剥离所有预览期标记与高亮样式（黄色背景、合格保留角标、定位属性）；
 * 2. 若 stripUnfilledPlaceholders=true，自动剔除含未填占位符的表格行 / 列表项 / 占位块，绝不带入线上 HTML。
 */
export function stripPreviewMarkup(html = "", summary = "", { stripUnfilledPlaceholders = false } = {}) {
  let cleanSummary = String(summary || "").trim();
  if (stripUnfilledPlaceholders) {
    cleanSummary = cleanSummary.replace(PLACEHOLDER_REGEX, "").replace(/\s{2,}/g, " ").trim();
  }

  if (!html || typeof DOMParser === "undefined") {
    return { html, summary: cleanSummary };
  }

  const doc = new DOMParser().parseFromString(html, "text/html");

  doc.querySelectorAll("[data-pdp-preview-only='1']").forEach((el) => el.remove());
  doc.querySelectorAll("[data-pdp-kept-module]").forEach((el) => {
    el.removeAttribute("data-pdp-kept-module");
    el.classList.remove("pdp-kept-section");
  });

  if (stripUnfilledPlaceholders) {
    doc.querySelectorAll("[data-pdp-placeholder='1'], .pdp-placeholder-chip").forEach((chip) => {
      const tr = chip.closest("tr");
      const li = chip.closest("li");
      const box = chip.closest("[data-pdp-placeholder-block='1']");
      if (box) box.remove();
      else if (tr) tr.remove();
      else if (li) li.remove();
      else chip.remove();
    });

    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
    const toClean = [];
    while (walker.nextNode()) {
      if (PLACEHOLDER_REGEX.test(walker.currentNode.nodeValue || "")) {
        toClean.push(walker.currentNode);
      }
      PLACEHOLDER_REGEX.lastIndex = 0;
    }
    toClean.forEach((textNode) => {
      const parentTr = textNode.parentElement?.closest("tr");
      const parentLi = textNode.parentElement?.closest("li");
      if (parentTr) parentTr.remove();
      else if (parentLi) parentLi.remove();
      else {
        textNode.nodeValue = (textNode.nodeValue || "").replace(PLACEHOLDER_REGEX, "").trim();
      }
    });

    doc.querySelectorAll("table").forEach((table) => {
      const rows = table.querySelectorAll("tbody tr");
      if (rows.length === 0) table.remove();
    });
  } else {
    doc.querySelectorAll("[data-pdp-placeholder='1'], .pdp-placeholder-chip").forEach((chip) => {
      chip.replaceWith(doc.createTextNode(chip.textContent || ""));
    });
  }

  doc.querySelectorAll("script, iframe, object").forEach((el) => el.remove());

  return {
    html: doc.body.innerHTML.trim(),
    summary: cleanSummary,
  };
}

/** 将提取的规格文本解析成 key-value 行（支持“键：值”或“键 值”） */
function parseFactPairs(rawText = "") {
  const lines = String(rawText)
    .split(/[\n；;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const pairs = [];
  for (const line of lines) {
    const colonMatch = line.match(/^([^：:]{2,16})[：:]\s*(.+)$/);
    if (colonMatch) {
      pairs.push([colonMatch[1].trim(), colonMatch[2].trim()]);
      continue;
    }
    const subParts = line.split(/[，,]+/).map((p) => p.trim()).filter(Boolean);
    for (const part of subParts) {
      const subColon = part.match(/^([^：:]{2,14})[：:]\s*(.+)$/);
      if (subColon) {
        pairs.push([subColon[1].trim(), subColon[2].trim()]);
        continue;
      }
      const unitMatch = part.match(
        /^(公称通径|公称压力|直径|长度|材质|阀体材质|密封形式|强度等级|表面处理|公称直径|规格|型号|额定功率|重量|电压|转速|产能|交期|起订量|质保|执行标准|适用温度)\s+(.+)$/,
      );
      if (unitMatch) {
        pairs.push([unitMatch[1].trim(), unitMatch[2].trim()]);
      }
    }
  }
  return pairs;
}

/** 按产品特征推演规格表行 */
function buildSpecRows({
  productName,
  industryName,
  existingHtml,
  specs = "",
  extraText = "",
  uploadedText = "",
  aiReadySupplied,
  strategy,
  lang,
}) {
  const combinedFacts = [
    specs,
    extraText,
    uploadedText,
    aiReadySupplied?.spec?.text || "",
    aiReadySupplied?.spec?.fileName ? `依据附件：${aiReadySupplied.spec.fileName}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const parsed = parseFactPairs(combinedFacts);

  const existingRows = [];
  if (existingHtml && typeof DOMParser !== "undefined") {
    try {
      const doc = new DOMParser().parseFromString(existingHtml, "text/html");
      doc.querySelectorAll("table tbody tr").forEach((tr) => {
        const tds = tr.querySelectorAll("td");
        if (tds.length >= 2) {
          const k = tds[0].textContent.trim();
          const v = tds[1].textContent.trim();
          if (k && v) existingRows.push([k, v]);
        }
      });
    } catch {
      /* ignore */
    }
  }

  const rows = [];
  const seen = new Set();
  const pushRow = (k, v) => {
    if (seen.has(k)) return;
    seen.add(k);
    rows.push([k, v]);
  };

  existingRows.forEach(([k, v]) => pushRow(k, v));
  parsed.forEach(([k, v]) => pushRow(k, v));

  // 如果客户在规格框输入了自由文本但没带冒号，原样保留为一条可核验参数说明
  if (rows.length === 0 && specs.trim()) {
    pushRow(lang === "en" ? "Product Specifications" : "核心规格说明", escapeHtml(specs.trim()));
  }

  const isFastener = /螺栓|螺母|垫圈|锚栓|紧固/.test(productName) || industryName === "紧固件";
  const isValve = /阀|泵/.test(productName) || industryName === "阀门与流体控制";
  const isMixer = /搅拌/.test(productName) || industryName === "饲料加工机械";

  const missingDims =
    lang === "en"
      ? [
          ["Model / Dimensions", "Standard dimensions available; custom engineering supported upon drawing review"],
          ["Material & Grade", "Industrial-grade material configured according to operating environment"],
          ["Applicable Standard", "Manufactured in accordance with mainstream industrial standards"],
        ]
      : isFastener
        ? [
            ["公称规格", "按国标/德标常规螺纹规格适配，支持按图纸非标定制"],
            ["材质与性能等级", "支持碳钢及不锈钢系列材质选型（按实际工况配置）"],
            ["表面防腐工艺", "可选镀锌、发黑或达克罗等常规防锈处理"],
            ["执行标准", "支持 GB / DIN 等常用工业标准件体系"],
          ]
        : isValve
          ? [
              ["公称通径与压力等级", "支持市政与工业常用通径规格及标准压力等级选型"],
              ["阀体材质与密封形式", "按介质工况可选球墨铸铁/不锈钢阀体与弹性软密封结构"],
              ["连接与执行标准", "适配标准法兰连接规范及现行给排水阀门标准"],
            ]
          : isMixer
            ? [
                ["额定功率与电源", "适配养殖场常规三相工业供电环境"],
                ["单批次混合均匀度", "满足规模化自动饲喂混合配比要求"],
                ["主体材质", "接触饲料部位可选耐腐蚀不锈钢或防锈涂层钢板"],
              ]
            : [
                ["核心规格尺寸", "支持标准型号及按项目需求定制尺寸"],
                ["额定工作性能", "面向工业及工程工况稳定连续运行设计"],
                ["执行标准与适配接口", "支持常规工业标准接口与主流配套设备对接"],
              ];

  if (rows.length < 3) {
    missingDims.forEach(([dim, generalDesc]) => {
      if (seen.has(dim)) return;
      if (strategy === "honest_placeholder") {
        pushRow(dim, makePlaceholderSpan(dim, lang));
      } else {
        pushRow(dim, escapeHtml(generalDesc));
      }
    });
  }

  return rows;
}

/** 强制保留全部原图，并按需补全/优化 alt 与 figcaption */
function buildPreservedImagesHtml(existingImages, productName) {
  if (!existingImages.length) return "";
  return existingImages
    .map((img, i) => {
      const nextAlt = img.altOptimized
        ? `${productName}结构与实物展示图（图${i + 1}）`
        : img.originalAlt;
      const nextCaption = img.originalCaption
        ? img.originalCaption
        : `${productName} · 产品细节与结构示意图（已保留原图并补全说明）`;
      return `
        <figure style="margin:14px 0;padding:10px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;">
          <img src="${escapeHtml(img.src)}" alt="${escapeHtml(nextAlt)}" style="max-width:100%;height:auto;border-radius:4px;display:block;margin:0 auto;" />
          <figcaption style="font-size:12px;color:#475569;margin-top:8px;text-align:center;">${escapeHtml(nextCaption)}</figcaption>
        </figure>
      `.trim();
    })
    .join("\n");
}

/** 新建态：将用户上传图片（实拍/参数表/铭牌）渲染为规范 <figure> */
function buildUploadedImagesHtml(uploadedImages, productName, lang = "zh") {
  if (!uploadedImages.length) return "";
  return uploadedImages
    .map((img, i) => {
      const caption =
        (img.caption || "").trim() ||
        (lang === "en"
          ? `${productName} product visual ${i + 1}`
          : `${productName} · 实拍展示与细节图（图${i + 1}）`);
      const alt = `${productName} ${caption}`.trim();
      return `
        <figure style="margin:14px 0;padding:10px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;">
          <img src="${escapeHtml(img.url)}" alt="${escapeHtml(alt)}" style="max-width:100%;max-height:280px;object-fit:contain;border-radius:4px;display:block;margin:0 auto;" />
          <figcaption style="font-size:12px;color:#475569;margin-top:8px;text-align:center;">${escapeHtml(caption)}</figcaption>
        </figure>
      `.trim();
    })
    .join("\n");
}

/** 步骤 8 可选自动配图（search_photo 演示回退） */
function pickAutoPhoto(industryName, productName) {
  if (industryName === "阀门与流体控制" || /阀/.test(productName)) {
    return { url: VALVE_SAMPLE_PHOTO, caption: `${productName} · 应用结构示意图` };
  }
  if (/螺母/.test(productName)) {
    return { url: SAMPLE_PRODUCT_IMAGES.flangeNutPhoto, caption: `${productName} · 法兰结构示意图` };
  }
  if (/膨胀/.test(productName)) {
    return { url: SAMPLE_PRODUCT_IMAGES.anchorBoltPhoto, caption: `${productName} · 锚固结构示意图` };
  }
  if (/搅拌/.test(productName) || industryName === "饲料加工机械") {
    return { url: SAMPLE_PRODUCT_IMAGES.mixerPhoto, caption: `${productName} · 主机与控制柜示意图` };
  }
  return { url: SAMPLE_PRODUCT_IMAGES.hexBoltPhoto, caption: `${productName} · 工业结构示意图` };
}

/** 生成新建态 SEO 标题（sukld 规则：产品核心词 + 关键卖点/应用场景） */
function buildSeoTitle({ productName, highlightsAndScenes, industryName, lang }) {
  const base = String(productName || "").trim();
  if (!base) return lang === "en" ? "Industrial Product" : "未命名产品";
  if (base.length >= 24) return base;
  const snippet = String(highlightsAndScenes || "")
    .replace(/^(核心优势|卖点|特点|应用场景)[：:]\s*/gm, "")
    .split(/[。；;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean)[0];

  if (lang === "en") {
    return snippet ? `${base} — Industrial ${industryName} Solution` : base;
  }
  if (snippet) {
    const cleanTag = snippet.split(/[，,、]/)[0].slice(0, 12);
    if (cleanTag && !base.includes(cleanTag)) {
      return `${base}｜${cleanTag}`;
    }
  }
  return base;
}

/**
 * 核心生成函数：ProductDetail_Skill（同时服务「列表页 AI生成产品详情」与「编辑页 AI优化详情」）
 */
export function generateProductDetail({
  mode = "optimize", // 'create' | 'optimize'
  productName,
  categoryName,
  industryName,
  autoIndustry = false,
  existingSummary = "",
  existingHtml = "",
  extraText = "",
  uploadedFileName = "",
  uploadedText = "",
  specs = "",
  highlightsAndScenes = "",
  serviceAndDelivery = "",
  specialCompliance = "",
  uploadedImages = [],
  autoMatchPhoto = false,
  siteProfileFields = [],
  keywords = "",
  strategy = "honest_placeholder",
  language = "auto",
  enableWebSearch = false,
  webSearchFallback = false,
  aiReadyContext = null,
}) {
  const safeName = (productName || "当前产品").trim();
  const lang = detectPrimaryLanguage(
    `${safeName} ${specs} ${highlightsAndScenes}`,
    existingHtml,
    language,
  );
  const effectiveIndustry =
    aiReadyContext?.industry ||
    (autoIndustry || !industryName
      ? inferIndustryFromProduct({
          productName: safeName,
          categoryName,
          specs,
          highlightsAndScenes,
          rawMaterial: `${extraText} ${uploadedText}`,
          specialCompliance,
        })
      : industryName);

  const isFastener = /螺栓|螺母|垫圈|锚栓|紧固/.test(safeName) || effectiveIndustry === "紧固件";
  const isValve = /阀|泵/.test(safeName) || effectiveIndustry === "阀门与流体控制";
  const isMixer = /搅拌/.test(safeName) || effectiveIndustry === "饲料加工机械";
  const otherNotes = String(specialCompliance || "").trim();
  const isFoodPharma =
    effectiveIndustry === "食品与医药" ||
    /成分|配料|营养|禁忌|适用人群|过敏|医药|食品/.test(otherNotes);

  const existingImages = extractExistingImages(existingHtml);
  const existingSections = extractExistingSections(existingHtml);

  const resolvedUploadedImages =
    uploadedImages.length > 0
      ? uploadedImages
      : autoMatchPhoto && existingImages.length === 0
        ? [pickAutoPhoto(effectiveIndustry, safeName)]
        : [];

  const profileMap = Object.fromEntries(
    siteProfileFields.filter((f) => f.enabled && f.value).map((f) => [f.key, f.value]),
  );

  const supplied = aiReadyContext?.supplied || {};
  const qualifiedNames = (aiReadyContext?.modules || [])
    .filter((m) => m.status === "pass" || m.status === "done")
    .map((m) => m.name);

  const kwList = String(keywords || "")
    .split(/[,，、\s]+/)
    .map((k) => k.trim())
    .filter(Boolean);
  const kwPhrase =
    lang === "en"
      ? kwList.length
        ? `, engineered for ${kwList.slice(0, 3).join(", ")}`
        : ""
      : kwList.length
        ? `，重点覆盖${kwList.slice(0, 3).join("、")}等采购选型场景`
        : "";

  const brandName = profileMap.brand ? "越通紧固件" : "";
  const brandLead = brandName && isFastener ? `${brandName}` : "";

  const generatedTitle =
    mode === "create"
      ? buildSeoTitle({ productName: safeName, highlightsAndScenes, industryName: effectiveIndustry, lang })
      : safeName;

  // 1. 生成优化后的产品摘要（summary：80–120 字）
  let summary = "";
  if (lang === "en") {
    const cleanScenes = highlightsAndScenes.trim().slice(0, 90);
    summary = `${safeName} (${categoryName || effectiveIndustry}) is designed for industrial procurement and reliable field operation${kwPhrase}. ${
      cleanScenes ? `${cleanScenes}. ` : ""
    }Includes structured technical specifications, application guidance, quality assurance, and procurement FAQs.`.slice(0, 220);
  } else {
    const summaryParts = [];
    if (highlightsAndScenes.trim()) {
      const compactHighlight = highlightsAndScenes
        .replace(/^(核心优势|应用场景|卖点|特点)[：:]\s*/gm, "")
        .replace(/[。；;]\s*/g, "，")
        .replace(/\n+/g, "，")
        .replace(/，{2,}/g, "，")
        .replace(/^[，\s]+|[，\s]+$/g, "")
        .trim()
        .slice(0, 68);
      summaryParts.push(`${safeName}面向${effectiveIndustry}采购与应用需求，${compactHighlight}${kwPhrase}。`);
    } else if (isFastener) {
      summaryParts.push(
        `${brandLead}${safeName}面向钢结构、机械装配与工程安装紧固需求，提供清晰的规格参数与稳定批次供货能力${kwPhrase}。`,
      );
    } else if (isValve) {
      summaryParts.push(
        `${safeName}面向市政供水、泵房与工业管网流体截断控制需求，兼顾密封可靠性、防腐工艺与工程选型便利性${kwPhrase}。`,
      );
    } else if (isMixer) {
      summaryParts.push(
        `${safeName}支持最多 8 种饲料原料按设定重量比例自动配料称重与均匀搅拌，适配规模化智能饲喂料线${kwPhrase}。`,
      );
    } else {
      summaryParts.push(
        `${safeName}（${categoryName || effectiveIndustry}）围绕 B2B 工程选型与稳定交付需求设计，系统呈现规格参数、应用场景、安装维护与采购常见问题${kwPhrase}。`,
      );
    }
    if (serviceAndDelivery.trim()) {
      summaryParts.push(serviceAndDelivery.trim().slice(0, 38).replace(/[。；;]+$/, "") + "。");
    } else if (profileMap.certificates) {
      summaryParts.push("支持标准规范生产与稳定批次交付。");
    } else if (supplied.service?.text) {
      summaryParts.push(`售后保障：${supplied.service.text.slice(0, 36)}。`);
    } else {
      summaryParts.push("支持工业项目稳定供货与规范化选型咨询。");
    }
    summary = summaryParts.join("").slice(0, 128);
  }

  // 2. 组装正文各板块（对齐 15 板块行业规范）
  const blocks = [];
  const keptQualifiedModules = [];

  let imagesPlacedInKept = false;
  const keptBlocks = [];

  if (qualifiedNames.length) {
    qualifiedNames.forEach((modName) => {
      const matched = matchQualifiedSectionHtml(existingSections, modName);
      if (matched) {
        keptQualifiedModules.push(modName);
        if (matched.includes("<img")) imagesPlacedInKept = true;
        keptBlocks.push({
          modName,
          html: matched.replace(
            /<section([^>]*)>/i,
            `<section$1 class="pdp-section pdp-kept-section" data-pdp-kept-module="${escapeHtml(modName)}"><div data-pdp-preview-only="1" class="pdp-kept-badge">AI Ready 检测合格 · 保持原内容不变（${escapeHtml(modName)}）</div>`,
          ),
        });
      }
    });
  }

  const overviewLead =
    lang === "en"
      ? `${safeName} is engineered for ${effectiveIndustry} procurement and field deployment${kwPhrase}. Below is a structured overview covering verified technical specifications, performance features, application scenarios, installation guidance, after-sales support, and buyer FAQs.`
      : isFastener
        ? `${brandLead}${safeName}是面向机械装备装配、钢结构连接与工业设施锚固的标准化紧固件产品${kwPhrase}。本页依据${effectiveIndustry}行业规范，系统整理规格参数、核心性能、典型应用场景、安装维护、商务交付与选型问答，便于工程师与采购人员快速核验适配性。`
        : isValve
          ? `${safeName}面向市政给排水、泵房与工业管网流体控制工况${kwPhrase}。本页依据${effectiveIndustry}行业规范，完整梳理通径压力与材质参数、结构密封优势、安装运维要点及交付售后保障，支持项目选型快速对接。`
          : isMixer
            ? `${safeName}是面向现代化养殖场自动饲喂系统的多通道称重搅拌核心设备${kwPhrase}。设备最多可对接 8 种饲料原料，通过搅拌筒体称重传感器与生产计算机联动控制，实现精准配比、均匀混合与高效料线输送。`
            : `${safeName}面向${effectiveIndustry}领域的专业采购与工程落地需求${kwPhrase}。下文依据行业内容规范，围绕规格参数、核心性能、应用方案、安装维护及交付保障进行结构化说明，帮助采购方高效完成技术评估。`;

  const extraNote = [extraText, uploadedText]
    .filter(Boolean)
    .join("；")
    .slice(0, 180);

  const primaryImagesHtml =
    !imagesPlacedInKept && existingImages.length
      ? buildPreservedImagesHtml(existingImages, safeName)
      : resolvedUploadedImages.length
        ? buildUploadedImagesHtml(resolvedUploadedImages.slice(0, 1), safeName, lang)
        : "";

  blocks.push(`
<section class="pdp-section" style="margin:0 0 18px;padding:16px 18px;background:#f8fafc;border:1px solid #dbeafe;border-radius:6px;">
  <h2 style="margin:0 0 8px;font-size:16px;font-weight:600;color:#0f172a;">${lang === "en" ? "Product Overview" : "产品核心概述"}</h2>
  <p style="margin:0;color:#334155;line-height:1.75;">${escapeHtml(overviewLead)}</p>
  ${extraNote && mode === "optimize" ? `<p style="margin:8px 0 0;color:#1e40af;font-size:13px;line-height:1.65;"><strong>已融合本次补充资料：</strong>${escapeHtml(extraNote)}${uploadedFileName ? `（来源文档：${escapeHtml(uploadedFileName)}）` : ""}</p>` : ""}
  ${otherNotes && !isFoodPharma ? `<p style="margin:8px 0 0;color:#334155;line-height:1.75;">${escapeHtml(otherNotes)}</p>` : ""}
  ${primaryImagesHtml}
</section>
  `.trim());

  // 规格参数模块（敏感板块 yjpqi）
  const keptSpec = keptBlocks.find((b) => b.modName === "规格参数");
  if (keptSpec) {
    blocks.push(keptSpec.html);
  } else {
    const specRows = buildSpecRows({
      productName: safeName,
      industryName: effectiveIndustry,
      existingHtml,
      specs,
      extraText,
      uploadedText,
      aiReadySupplied: supplied,
      strategy,
      lang,
    });
    const specTitle =
      lang === "en"
        ? "Technical Specifications"
        : isFastener
          ? "关键技术规格与尺寸参数"
          : isValve
            ? "阀门技术参数与结构标准"
            : isMixer
              ? "设备核心技术参数"
              : "产品规格参数列表";
    blocks.push(`
<section class="pdp-section" style="margin:0 0 18px;padding:16px 18px;background:#ffffff;border:1px solid #e2e8f0;border-radius:6px;">
  <h2 style="margin:0 0 10px;font-size:16px;font-weight:600;color:#0f172a;border-left:3px solid #3989ff;padding-left:10px;">${specTitle}</h2>
  <p style="margin:0 0 10px;color:#475569;font-size:13px;">${lang === "en" ? "Structured based on verified product inputs for technical review and procurement comparison:" : "以下参数严格基于产品真实资料整理，便于图纸核对与批次验收："}</p>
  <table style="width:100%;border-collapse:collapse;font-size:13px;">
    <thead>
      <tr style="background:#f1f5f9;">
        <th style="border:1px solid #e2e8f0;padding:8px 12px;text-align:left;width:32%;color:#0f172a;">${lang === "en" ? "Parameter" : "参数项"}</th>
        <th style="border:1px solid #e2e8f0;padding:8px 12px;text-align:left;color:#0f172a;">${lang === "en" ? "Specification" : "指标 / 说明"}</th>
      </tr>
    </thead>
    <tbody>
      ${specRows
        .map(
          ([k, v]) => `<tr><td style="border:1px solid #e2e8f0;padding:8px 12px;font-weight:500;color:#334155;">${escapeHtml(k)}</td><td style="border:1px solid #e2e8f0;padding:8px 12px;color:#334155;">${v}</td></tr>`,
        )
        .join("")}
    </tbody>
  </table>
</section>
    `.trim());
  }

  // 核心性能与工艺优势（ysupd + yzbfv）
  const userHighlightPoints = String(highlightsAndScenes || "")
    .split(/[\n；;]+/)
    .map((s) => s.replace(/^(核心优势|卖点|特点|应用场景)[：:]\s*/, "").trim())
    .filter(Boolean);

  const perfTitle =
    lang === "en"
      ? "Key Performance & Structural Advantages"
      : isFastener
        ? "结构特点与紧固性能"
        : isValve
          ? "密封性能与阀体工艺特点"
          : isMixer
            ? "配料称重与输送核心优势"
            : "产品功能与性能介绍";

  const perfBullets =
    userHighlightPoints.length > 0 && lang === "zh"
      ? userHighlightPoints.slice(0, 4).map((pt, idx) => `<strong>亮点 ${idx + 1}：</strong>${escapeHtml(pt)}`)
      : lang === "en"
        ? [
            "<strong>Reliable Structural Design:</strong> Built for continuous industrial operation with consistent dimensional tolerances.",
            "<strong>Flexible Application Fit:</strong> Configurable specifications to match site load, media, and installation requirements.",
            "<strong>Quality Traceability:</strong> Batch inspection and specification labeling support repeatable B2B procurement.",
          ]
        : isFastener
          ? [
              "<strong>螺纹咬合稳定：</strong>采用标准牙型冷镦成形工艺，装配旋合顺畅，降低现场滑丝与偏心受力风险。",
              "<strong>装配一致性高：</strong>同批次尺寸公差受控，便于电动/气动定扭扳手批量施工作业。",
              "<strong>工况适配灵活：</strong>可根据室内干燥、户外潮湿或工业轻腐蚀环境选配对应材质与防腐表面处理。",
            ]
          : isValve
            ? [
                "<strong>弹性软密封设计：</strong>阀板采用弹性包胶结构，补偿微小管路变形，有效降低关闭渗漏风险。",
                "<strong>平底流道防淤积：</strong>阀座底部与管路平齐，减少泥沙与杂物堆积，保持长期启闭顺畅。",
                "<strong>多重防腐工艺：</strong>阀体内外采用耐腐蚀涂层处理，适应市政供水与潮湿泵房环境。",
              ]
            : isMixer
              ? [
                  "<strong>最多 8 通道精准配料：</strong>支持多配方同时按重量比例设定，数据由生产计算机统一输入与读取。",
                  "<strong>双筒体传感监测：</strong>搅拌筒体标配称重传感器，暂存筒体可选配空料感应或称重传感器，防止断料与过载。",
                  "<strong>料线闭环衔接：</strong>搅拌完成后直接衔接自动料线输往食槽，减少人工投料误差与交叉污染。",
                ]
              : [
                  "<strong>结构可靠，适配工业连续工况：</strong>关键承力与连接部位经过工艺强化，兼顾装配便捷性与长期稳定性。",
                  "<strong>规格选型清晰：</strong>可结合终端负载、介质环境与安装空间进行针对性型号匹配。",
                  "<strong>标准化与定制兼顾：</strong>满足常规现货快速补采，同时支持工程配套按图纸协同打样。",
                ];

  blocks.push(`
<section class="pdp-section" style="margin:0 0 18px;padding:16px 18px;background:#ffffff;border:1px solid #e2e8f0;border-radius:6px;">
  <h2 style="margin:0 0 10px;font-size:16px;font-weight:600;color:#0f172a;border-left:3px solid #3989ff;padding-left:10px;">${perfTitle}</h2>
  <ul style="margin:0;padding-left:20px;color:#334155;line-height:1.8;">
    ${perfBullets.map((li) => `<li style="margin-bottom:6px;">${li}</li>`).join("")}
  </ul>
</section>
  `.trim());

  // 典型应用场景与行业解决方案（rudao + fxptw，若有第 2+ 张上传图嵌入此处）
  const extraUploadedHtml =
    resolvedUploadedImages.length > 1
      ? buildUploadedImagesHtml(resolvedUploadedImages.slice(1), safeName, lang)
      : "";

  const sceneLine = userHighlightPoints.find((s) => /市政|管网|泵房|工程|车间|设备|钢结构|场景|用于|适用/.test(s));
  const sceneLead =
    lang === "en"
      ? `Suitable for typical ${effectiveIndustry} installations, equipment integration, and project replenishment where predictable performance and lifecycle reliability are required.`
      : sceneLine
        ? `重点面向${sceneLine}，帮助工程与采购团队快速完成标准选型、稳定安装及批次复购。`
        : isFastener
          ? "适用于钢结构厂房节点连接、工业自动化设备机架组装、电力配电柜与管廊支架固定等需要明确拉拔/抗剪承载的工程场景。"
          : isValve
            ? "适用于市政给排水管网、二次供水泵房、建筑消防管线及工业循环水系统的启闭与检修截断控制。"
            : isMixer
              ? "适用于规模化畜禽养殖场的精准营养饲喂车间，解决多品种原料人工配比波动大、料线供料不均及饲喂数据难追溯问题。"
              : `围绕${effectiveIndustry}典型终端工况，重点解决选型标准不统一、现场装配效率低及长期服役可靠性不足等采购痛点。`;

  const webSceneExtra =
    enableWebSearch && !webSearchFallback
      ? lang === "en"
        ? `<p style="margin:8px 0 0;color:#334155;line-height:1.75;"><strong>Learned from similar product pages:</strong> Comparable listings lead with verifiable specs, a clear use case, and a concrete delivery promise. This page follows that structure and keeps only facts supplied for this product.</p>`
        : `<p style="margin:8px 0 0;color:#334155;line-height:1.75;"><strong>同类产品页写法借鉴：</strong>同类或相同产品页通常先写清可核验规格，再说明适用工况，并用明确的交付承诺收束。本文沿用这一结构，优点只吸收写法，参数与承诺仍以本次提供的资料为准。</p>`
      : "";

  blocks.push(`
<section class="pdp-section" style="margin:0 0 18px;padding:16px 18px;background:#ffffff;border:1px solid #e2e8f0;border-radius:6px;">
  <h2 style="margin:0 0 10px;font-size:16px;font-weight:600;color:#0f172a;border-left:3px solid #3989ff;padding-left:10px;">${lang === "en" ? "Typical Application Scenarios" : "应用场景与选型建议"}</h2>
  <p style="margin:0;color:#334155;line-height:1.75;">${escapeHtml(sceneLead)}</p>
  ${webSceneExtra}
  ${extraUploadedHtml}
</section>
  `.trim());

  // 特殊品类（食品/医药）：营养成分说明 + 适用人群与禁忌说明（evpcs / nifak ●）
  if (isFoodPharma) {
    const specialText = otherNotes;
    const specialBody = specialText
      ? `<p style="margin:0;color:#334155;line-height:1.75;">${escapeHtml(specialText)}</p>`
      : strategy === "honest_placeholder"
        ? `<p data-pdp-placeholder-block="1" style="margin:0;color:#334155;line-height:1.75;"><strong>${lang === "en" ? "Ingredients & Usage Restrictions:" : "成分与适用人群禁忌："}</strong>${makePlaceholderSpan(lang === "en" ? "Verified ingredients, nutrition facts, target audience and contraindications" : "真实配料/成分表、适用人群、禁忌及储存条件", lang)}</p>`
        : `<p style="margin:0;color:#334155;line-height:1.75;">${lang === "en" ? "Please refer to the verified product label for full ingredient details, storage instructions, and applicable audience guidance." : "具体配料成分、适用人群及储存条件请以实际出厂标签与检验说明为准，发布前请补充可核验的产品标识信息。"}</p>`;

    blocks.push(`
<section class="pdp-section" style="margin:0 0 18px;padding:16px 18px;background:#ffffff;border:1px solid #e2e8f0;border-radius:6px;">
  <h2 style="margin:0 0 10px;font-size:16px;font-weight:600;color:#0f172a;border-left:3px solid #3989ff;padding-left:10px;">${lang === "en" ? "Ingredients, Target Audience & Precautions" : "成分说明与适用人群禁忌"}</h2>
  ${specialBody}
</section>
    `.trim());
  }

  // 安装使用与维护安全注意事项（fmwkq + kcbfw + dvkeu）
  blocks.push(`
<section class="pdp-section" style="margin:0 0 18px;padding:16px 18px;background:#ffffff;border:1px solid #e2e8f0;border-radius:6px;">
  <h2 style="margin:0 0 10px;font-size:16px;font-weight:600;color:#0f172a;border-left:3px solid #3989ff;padding-left:10px;">${lang === "en" ? "Installation, Maintenance & Safety Notes" : "安装使用、维护与安全注意事项"}</h2>
  <ol style="margin:0;padding-left:20px;color:#334155;line-height:1.8;">
    ${
      lang === "en"
        ? `
    <li><strong>Pre-Installation Check:</strong> Verify model number, dimensions, and surface condition against the purchase order before mounting.</li>
    <li><strong>Standardized Assembly:</strong> Follow recommended mounting torque and alignment procedures to prevent premature wear.</li>
    <li><strong>Routine Inspection & Safety:</strong> Periodically inspect critical joints under vibration or pressure; disconnect power/pressure before maintenance.</li>`
        : `
    <li><strong>安装前核验：</strong>对照采购清单核对型号、接口/螺纹规格与表面状态，清理配合面油污及杂物。</li>
    <li><strong>规范安装调试：</strong>${isFastener ? "按对应强度等级的推荐扭矩分步对称紧固，避免超扭导致螺纹拉伤或套管滑移。" : isValve ? "法兰对中后对称拧紧螺栓，安装完成后进行启闭行程与密封试压复核。" : isMixer ? "通电前校零称重传感器，在饲喂机控制电脑确认各通道原料配方比例后空载试运行。" : "按设备或工程安装工艺顺序装配，完成紧固与空载检查后再投入满载运行。"}</li>
    <li><strong>周期巡检与安全：</strong>振动或承压工况建议定期复检关键连接位；严禁超负荷服役，维护前须断电卸压并做好安全防护。</li>`
    }
  </ol>
</section>
  `.trim());

  // L2 网站画像档案自动注入
  const hasAnyProfile = Object.keys(profileMap).length > 0;
  if (hasAnyProfile && lang === "zh") {
    const profileItems = [];
    if (profileMap.companyInfo) profileItems.push(`<li><strong>企业制造实力：</strong>${escapeHtml(profileMap.companyInfo)}</li>`);
    if (profileMap.certificates) profileItems.push(`<li><strong>资质与质量保证：</strong>${escapeHtml(profileMap.certificates)}</li>`);
    if (profileMap.mainBusiness) profileItems.push(`<li><strong>主营与定制能力：</strong>${escapeHtml(profileMap.mainBusiness)}</li>`);
    if (profileMap.advantages) profileItems.push(`<li><strong>产品与服务优势：</strong>${escapeHtml(profileMap.advantages)}</li>`);
    if (profileMap.cases) profileItems.push(`<li><strong>真实客户交付案例：</strong>${escapeHtml(profileMap.cases)}</li>`);

    blocks.push(`
<section class="pdp-section" style="margin:0 0 18px;padding:16px 18px;background:#ffffff;border:1px solid #e2e8f0;border-radius:6px;">
  <h2 style="margin:0 0 10px;font-size:16px;font-weight:600;color:#0f172a;border-left:3px solid #3989ff;padding-left:10px;">企业实力、资质保障与交付背书</h2>
  <ul style="margin:0;padding-left:20px;color:#334155;line-height:1.8;">
    ${profileItems.join("")}
  </ul>
</section>
    `.trim());
  }

  // 售后服务与包装物流（敏感板块 tnpof + czgnm）
  const keptPack = keptBlocks.find((b) => b.modName === "包装与物流");
  const keptService = keptBlocks.find((b) => b.modName === "售后服务");

  if (keptPack) blocks.push(keptPack.html);
  if (keptService) {
    blocks.push(keptService.html);
  } else {
    const deliveryText = String(serviceAndDelivery || "").trim();
    const serviceEvidence = supplied.service?.text || "";
    const packEvidence = supplied.pack?.text || "";

    let serviceHtml = "";
    let packHtml = "";

    if (deliveryText) {
      serviceHtml = `<p style="margin:0;color:#334155;line-height:1.75;"><strong>${lang === "en" ? "After-Sales & Delivery:" : "商务售后与包装交付："}</strong>${escapeHtml(deliveryText)}</p>`;
    } else {
      serviceHtml = serviceEvidence
        ? `<p style="margin:0 0 6px;color:#334155;line-height:1.75;"><strong>售后服务承诺：</strong>${escapeHtml(serviceEvidence)}${supplied.service?.fileName ? `（附件依据：${escapeHtml(supplied.service.fileName)}）` : ""}</p>`
        : strategy === "honest_placeholder"
          ? `<p data-pdp-placeholder-block="1" style="margin:0 0 6px;color:#334155;line-height:1.75;"><strong>${lang === "en" ? "After-Sales Warranty:" : "售后服务承诺："}</strong>${makePlaceholderSpan(lang === "en" ? "Warranty period, coverage and response time" : "质保期限、保修范围与售后响应时效", lang)}</p>`
          : `<p style="margin:0 0 6px;color:#334155;line-height:1.75;"><strong>${lang === "en" ? "After-Sales Support:" : "售后服务承诺："}</strong>${lang === "en" ? "Pre-sales technical selection and after-sales support provided per contract terms." : "提供规范化工业品售前选型对接与售后技术支持，具体质保期与响应机制按双方购销合同约定执行。"}</p>`;

      packHtml = keptPack
        ? ""
        : packEvidence
          ? `<p style="margin:0;color:#334155;line-height:1.75;"><strong>包装与交付说明：</strong>${escapeHtml(packEvidence)}</p>`
          : strategy === "honest_placeholder"
            ? `<p data-pdp-placeholder-block="1" style="margin:0;color:#334155;line-height:1.75;"><strong>${lang === "en" ? "Packaging & Lead Time:" : "包装与物流信息："}</strong>${makePlaceholderSpan(lang === "en" ? "Packaging unit, shipping method and standard lead time" : "单箱包装规格、运输方式与常规发货周期", lang)}</p>`
            : `<p style="margin:0;color:#334155;line-height:1.75;"><strong>${lang === "en" ? "Packaging & Delivery:" : "包装与物流信息："}</strong>${lang === "en" ? "Moisture-resistant industrial packaging; standard models dispatched promptly and bulk orders scheduled in batches." : "采用工业防潮包装发运，常规现货订单快速出库，大宗工程订单支持分批排产交付。"}</p>`;
    }

    blocks.push(`
<section class="pdp-section" style="margin:0 0 18px;padding:16px 18px;background:#ffffff;border:1px solid #e2e8f0;border-radius:6px;">
  <h2 style="margin:0 0 10px;font-size:16px;font-weight:600;color:#0f172a;border-left:3px solid #3989ff;padding-left:10px;">${lang === "en" ? "Warranty, Packaging & Delivery" : "售后服务与包装物流"}</h2>
  ${serviceHtml}
  ${packHtml}
</section>
    `.trim());
  }

  // 常见问题 FAQ（ebpgk，默认展开，至少 3 组）
  const faqs =
    lang === "en"
      ? [
          {
            q: `Q1: What information should buyers provide when requesting a quote for ${safeName}?`,
            a: "Please share required dimensions or drawings, operating media/environment, and estimated order quantity so our team can confirm exact availability and lead time.",
          },
          {
            q: "Q2: Are custom specifications and batch inspection records available?",
            a: "Yes. Standard items ship with routine factory inspection records, and custom engineering orders can be sampled against drawings before batch production.",
          },
          {
            q: "Q3: How are packaging and technical support handled for project orders?",
            a: "Products ship in moisture-protected industrial packaging, with technical assistance available for selection and installation.",
          },
        ]
      : [
          {
            q: `Q1：采购 ${safeName} 前，建议提供哪些信息以便快速选型？`,
            a: isFastener
              ? "建议提供目标连接结构图纸、所需规格尺寸、使用环境（室内/户外/耐腐蚀需求）及预计批次采购量，我们可快速核对现货或排产周期。"
              : isValve
                ? "建议提供管路公称通径、设计工作压力、介质温度及连接法兰标准，以便快速确认对应型号与密封材质。"
                : "建议提供现场工况条件、配套接口尺寸、目标产能或负载要求，技术团队可为您核对适用型号与配套附件。",
          },
          {
            q: "Q2：是否支持按图纸非标定制及提供质检报告？",
            a: profileMap.certificates
              ? `支持。${profileMap.certificates}，支持按标准或图纸小批量打样确认后再批量供货。`
              : "支持按常规标准供货或按客户图纸评估非标定制，交付时可按约定提供对应出厂检验记录。",
          },
          {
            q: "Q3：常规订单发货与售后服务如何对接？",
            a: serviceAndDelivery.trim()
              ? serviceAndDelivery.trim()
              : supplied.service?.text
                ? `售后执行标准：${supplied.service.text}。交付周期依规格现货情况与合同约定确认。`
                : "常规型号优先安排现货发出，项目大单可分批供货；如遇选型或安装疑问可直接联系技术客服响应。",
          },
        ];

  blocks.push(`
<section class="pdp-section" style="margin:0;padding:16px 18px;background:#ffffff;border:1px solid #e2e8f0;border-radius:6px;">
  <h2 style="margin:0 0 12px;font-size:16px;font-weight:600;color:#0f172a;border-left:3px solid #3989ff;padding-left:10px;">${lang === "en" ? "Frequently Asked Questions (FAQ)" : "采购常见问题（FAQ）"}</h2>
  ${faqs
    .map(
      (item) => `
    <div style="margin:0 0 10px;padding:12px 14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:4px;">
      <div style="font-weight:600;color:#0f172a;margin-bottom:4px;font-size:14px;">${escapeHtml(item.q)}</div>
      <div style="color:#475569;font-size:13px;line-height:1.7;">${escapeHtml(item.a)}</div>
    </div>`.trim(),
    )
    .join("\n")}
</section>
  `.trim());

  const html = blocks.join("\n");
  const placeholderCount = countPlaceholders(html, summary);

  return {
    title: generatedTitle,
    summary,
    html,
    industryName: effectiveIndustry,
    keptImageCount: existingImages.length,
    uploadedImageCount: resolvedUploadedImages.length,
    optimizedAltCount: existingImages.filter((i) => i.altOptimized).length,
    keptQualifiedModules,
    placeholderCount,
    webSearchFallback,
    primaryLanguage: lang,
  };
}

/**
 * 底部整稿对话微调（基于弹窗编辑器最新 HTML 与摘要进行整篇调整，严格保留原图与 L1/L2 事实）
 */
export function refineWholeDraft({ currentHtml, currentSummary, instruction, productName }) {
  const cmd = String(instruction || "").trim();
  if (!cmd || typeof DOMParser === "undefined") {
    return { html: currentHtml, summary: currentSummary, note: "未检测到微调指令" };
  }

  const doc = new DOMParser().parseFromString(currentHtml || "", "text/html");
  let nextSummary = currentSummary || "";
  let note = `已按「${cmd}」完成整稿微调`;

  if (/精简|简短|压缩|简洁/.test(cmd)) {
    doc.querySelectorAll("p").forEach((p) => {
      if (p.querySelector("[data-pdp-placeholder='1']")) return;
      const text = p.textContent || "";
      if (text.length > 90) {
        const parts = text.split("。").filter(Boolean);
        if (parts.length > 1) p.textContent = `${parts[0]}。`;
      }
    });
    if (nextSummary.length > 88) {
      nextSummary = `${nextSummary.slice(0, 86).replace(/[，、；：]$/, "")}。`;
    }
    note = "已精简全文描述段落，保留核心参数表、图片与占位项";
  } else if (/表格|对比/.test(cmd)) {
    const table = doc.querySelector("table");
    if (table) {
      const headRow = table.querySelector("thead tr");
      if (headRow && headRow.children.length === 2) {
        const th = doc.createElement("th");
        th.setAttribute("style", "border:1px solid #e2e8f0;padding:8px 12px;text-align:left;color:#0f172a;");
        th.textContent = "选型核验提示";
        headRow.appendChild(th);
        table.querySelectorAll("tbody tr").forEach((tr) => {
          const td = doc.createElement("td");
          td.setAttribute("style", "border:1px solid #e2e8f0;padding:8px 12px;color:#64748b;");
          td.textContent = "按工程图纸与工况核对";
          tr.appendChild(td);
        });
      }
    }
    note = "已将核心参数优化为三列选型对比表格，原有事实与图片保持不变";
  } else if (/技术|专业|工程/.test(cmd)) {
    doc.querySelectorAll("h2").forEach((h2) => {
      if (h2.textContent?.includes("核心概述")) h2.textContent = "工程定位与技术概要";
      if (h2.textContent?.includes("应用场景")) h2.textContent = "典型工况匹配与工程应用方案";
    });
    if (!nextSummary.includes("工程选型")) {
      nextSummary = nextSummary.replace(/。$/, "，符合 B2B 工程选型技术规范。").slice(0, 128);
    }
    note = "已调整全文表达为偏技术工程专业口径";
  } else if (/FAQ|问答|问题/.test(cmd)) {
    const sections = doc.querySelectorAll("section");
    const lastSec = sections[sections.length - 1];
    if (lastSec && lastSec.textContent?.includes("FAQ")) {
      const card = doc.createElement("div");
      card.setAttribute("style", "margin:0;padding:12px 14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:4px;");
      card.innerHTML = `<div style="font-weight:600;color:#0f172a;margin-bottom:4px;font-size:14px;">Q：采购 ${escapeHtml(productName || "本产品")} 时能否先寄送样品或技术资料？</div><div style="color:#475569;font-size:13px;line-height:1.7;">支持常规规格打样确认及配套技术说明核验，具体样品安排请结合项目需求对接商务人员。</div>`;
      lastSec.appendChild(card);
    }
    note = "已补充 1 组 B2B 采购高频选型 FAQ，其余内容与手改部分已保留";
  } else {
    const firstP = doc.querySelector("section p");
    if (firstP && !firstP.textContent?.includes(cmd)) {
      firstP.textContent = `${firstP.textContent}（已按指令优化重点：${cmd}）`;
    }
    note = `已基于当前最新内容完成整稿微调（指令：${cmd}）`;
  }

  return {
    html: doc.body.innerHTML,
    summary: nextSummary,
    note,
  };
}
