/**
 * 独立产品详情内容智能体能力（ProductDetail_Skill · v2.1 本地演示引擎）
 * 对齐《AI 产品详情内容生成与优化 · 二期迭代 PRD v2.1》：
 * 1. L1 单向全量读取编辑页结构化字段（型号/SKU/重量/体积/交货期/附件/参数/MOQ/阶梯价/主图）与原正文图片；
 * 2. 取消正文占位符（零【请补充：XX】），采用「严谨事实（无依据敏感板块跳过）/ 先写通用（仍禁编硬数据）」；
 * 3. 保留生产 200 行业大表参考，按资料丰度动态合并精简（宁短勿水），L2 知识画像按产品工况相关性裁剪；
 * 4. Skill 植入 B2B 选型指南与适用/不适用边界，以及选型导向 FAQ；
 * 5. 多模态看图按角色编排原图/上传图/主图（原图 100% 强制保留），编辑页附件非空时自动挂载资料提示块；
 * 6. 方案 1 多产品资料自动拆条单选 + 方案 B 同轮返回动态微调建议芯片（随版本刷新，整稿微调）。
 */

import { SAMPLE_PRODUCT_IMAGES, collectStructuredProductFields } from "./productStore";

export const PDP_THEME_COLORS = [
  { value: "#2563eb", label: "商务蓝", tint: "#eff6ff", border: "#bfdbfe", accent: "#2563eb", softText: "#1e40af" },
  { value: "#334155", label: "工业深灰", tint: "#f1f5f9", border: "#cbd5e1", accent: "#334155", softText: "#1e293b" },
  { value: "#dc2626", label: "工程红", tint: "#fef2f2", border: "#fecaca", accent: "#dc2626", softText: "#991b1b" },
  { value: "#059669", label: "生态绿", tint: "#ecfdf5", border: "#a7f3d0", accent: "#059669", softText: "#065f46" },
  { value: "#b45309", label: "琥珀金", tint: "#fffbeb", border: "#fde68a", accent: "#b45309", softText: "#92400e" },
];

export function resolvePdpThemePalette(themeColor = "#2563eb") {
  const key = String(themeColor || "#2563eb").trim().toLowerCase();
  return PDP_THEME_COLORS.find((c) => c.value === key) || PDP_THEME_COLORS[0];
}

export const PDP_LAYOUT_STYLES = [
  {
    id: "structured",
    label: "工业规格书风",
    badge: "推荐",
    desc: "概述卡 + 主色标题 + 规格参数表与选型问答卡，适合开箱即用的标准产品页",
    hint: "概述卡 + 主色标题 + 规格参数表与选型问答卡，适合开箱即用的标准产品页",
  },
  {
    id: "minimal",
    label: "官网原生排版",
    badge: "吃网站样式",
    desc: "纯净语义标题、段落、原生参数表与实拍图，零底色装饰，100% 融入官网原有风格",
    hint: "纯净语义标题、段落、原生参数表与实拍图，零底色装饰，100% 融入官网原有风格",
  },
  {
    id: "plain",
    label: "极简纯文本",
    badge: "零表格卡片",
    desc: "清爽纯文字分段与符号要点，无表格卡片装饰，便于极简站或跨平台直接复制",
    hint: "清爽纯文字分段与符号要点，无表格卡片装饰，便于极简站或跨平台直接复制",
  },
];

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
    tab: "detail",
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
      strategy: "strict_fact",
      language: "zh",
      enableWebSearch: false,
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
    tab: "simple",
    form: {
      rawMaterial:
        "304不锈钢六角法兰螺栓 M10×40，一体带垫防松齿面设计，冷镦成形，用于户外光伏支架、钢结构连接与潮湿环境机械装配，支持按图纸非标定制。",
      productName: "",
      categoryName: "紧固件 > 螺栓",
      specs: "",
      highlightsAndScenes: "",
      serviceAndDelivery: "",
      specialCompliance: "",
      strategy: "strict_fact",
      language: "zh",
      enableWebSearch: false,
      images: [],
    },
  },
  {
    id: "multi",
    label: "多产品示例",
    tab: "simple",
    form: {
      rawMaterial: [
        "产品1：304不锈钢外六角螺栓 M10×40",
        "材质：304奥氏体不锈钢，执行标准 GB/T 5783 / DIN 933，全牙冷镦成形，中性盐雾试验 ≥ 96h。核心卖点是防锈耐腐蚀、螺纹咬合顺畅，适用于光伏支架、户外护栏与潮湿厂房钢结构固定。包装为内盒 200 件、外箱 1000 件，现货 48 小时内发运。",
        "",
        "产品2：弹性座封闸阀 DN100（RVHX-100）",
        "公称通径 DN100，公称压力 PN16，球墨铸铁 QT450-10 阀体，EPDM 全包覆弹性闸板，适用温度 0-80℃。平底流道防淤积、启闭扭矩小，适用于市政给排水管网及二次供水泵房。质保 24 个月，木箱防潮发运。",
        "",
        "产品3：高强度尼龙锁紧螺母 M12",
        "材质 8 级碳钢 + 尼龙防松嵌件，表面环保蓝白镀锌，耐振动防松脱，常用于工程机械底盘、振动筛及自动化设备机架连接，常规现货 3 个工作日内发货。",
      ].join("\n"),
      productName: "",
      categoryName: "紧固件 > 螺栓",
      specs: "",
      highlightsAndScenes: "",
      serviceAndDelivery: "",
      specialCompliance: "",
      strategy: "strict_fact",
      language: "zh",
      enableWebSearch: false,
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

/** 自动识别产品所属行业规范（对齐生产 200 行业大表 + 7 大类回退） */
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

/** 方案 1：本地多产品资料识别与拆条（检测到 ≥ 2 个独立产品时返回候选列表） */
export function detectMultiProducts(rawText = "") {
  const text = String(rawText || "").trim();
  if (text.length < 40) return { isMultiProduct: false, products: [] };

  let chunks = [];
  const numbered = text.split(/(?=^(?:产品|型号|品名|商品|款)\s*[一二三四五六七八九十\d]+\s*[：:、.．\s])/m)
    .map((s) => s.trim())
    .filter((s) => s.length >= 16);

  if (numbered.length >= 2) {
    chunks = numbered;
  } else {
    const bulletSplit = text.split(/(?=^(?:\d+[.、)）]|【[^】]{2,24}】)\s*)/m)
      .map((s) => s.trim())
      .filter((s) => s.length >= 20);
    if (bulletSplit.length >= 2 && bulletSplit.every((b) => /[规格|型号|材质|压力|功率|螺栓|螺母|阀|泵|机|设备|适用|包装|现货]/.test(b))) {
      chunks = bulletSplit;
    } else {
      const paraSplit = text.split(/\n{2,}/).map((s) => s.trim()).filter((s) => s.length >= 24);
      if (paraSplit.length >= 2) {
        const distinctNames = new Set(
          paraSplit.map((p) => p.split(/[\n，,。：:]/)[0].replace(/^(?:产品|型号|品名)\s*[\d一二三四五六七八九十]*\s*/, "").trim().slice(0, 14)),
        );
        if (distinctNames.size >= 2) chunks = paraSplit;
      }
    }
  }

  if (chunks.length < 2) {
    return { isMultiProduct: false, products: [] };
  }

  const products = chunks.slice(0, 10).map((slice, idx) => {
    const firstLine = slice.split(/\n/)[0].trim();
    const cleanedTitle = firstLine
      .replace(/^(?:产品|型号|品名|商品|款)\s*[一二三四五六七八九十\d]+\s*[：:、.．\s]*/i, "")
      .replace(/^\d+[.、)）]\s*/, "")
      .split(/[，,。；;]/)[0]
      .trim()
      .slice(0, 30);
    const bodyRest = slice.replace(firstLine, "").replace(/\s+/g, " ").trim();
    const brief = (bodyRest || slice.replace(/\s+/g, " ")).slice(0, 62);
    const hasSpecs = /(?:DN\d+|PN\d+|M\d+|GB\/T|DIN|ISO|\d+\s*(?:mm|kg|kW|MPa|℃|小时|h|个月|台|件|套))/i.test(slice);
    return {
      id: `mp-${idx + 1}`,
      title: cleanedTitle || `候选产品 ${idx + 1}`,
      brief: brief.length >= 60 ? `${brief}…` : brief,
      hasSpecs,
      rawSlice: slice,
    };
  });

  products.sort((a, b) => Number(b.hasSpecs) - Number(a.hasSpecs) || b.rawSlice.length - a.rawSlice.length);
  return { isMultiProduct: true, products };
}

/** 从单产品原始资料中提取结构化表单字段（原文未出现字段留空不猜填） */
export function extractProductFields(rawText = "") {
  const text = String(rawText || "").trim();
  if (!text) return {};

  const sentences = text
    .split(/[\n。；;]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  let productName = "";
  const firstSentence = sentences[0] || "";
  const nameBeforeComma = firstSentence
    .replace(/^(?:产品|型号|品名|商品|款)\s*[一二三四五六七八九十\d]*\s*[：:、.．\s]*/i, "")
    .split(/[，,：:]/)[0]
    .trim();
  if (nameBeforeComma && nameBeforeComma.length <= 36) {
    productName = nameBeforeComma.replace(/^产品名称\s*/, "").trim();
  }

  let categoryName = "";
  if (/螺栓|锚栓|螺钉/.test(text)) categoryName = "紧固件 > 螺栓";
  else if (/螺母|垫圈/.test(text)) categoryName = "紧固件 > 螺母";
  else if (/搅拌|饲料|养殖/.test(text)) categoryName = "产品中心 > 饲料机械";
  else if (/轮胎/.test(text)) categoryName = "产品中心 > 农机轮胎";
  else if (/闸阀|球阀|阀门|水泵/.test(text)) categoryName = "产品中心";

  const specLines = [];
  const specPatterns = [
    /(?:公称通径|通径|口径|规格|型号)[：:\s]*([A-Za-z0-9\-×xX*./（）()℃～~ ]{2,28})/g,
    /(?:公称压力|工作压力|压力等级)[：:\s]*([A-Za-z0-9.\-（）()MPaPa ]{2,24})/g,
    /(?:阀体材质|主体材质|材质|材料)[：:\s]*([^\n，,。；;]{2,24})/g,
    /(?:密封形式|表面处理|防腐工艺|强度等级)[：:\s]*([^\n，,。；;]{2,24})/g,
    /(?:适用温度|工作温度|额定功率|电源|电压|重量|尺寸|盐雾)[：:\s]*([^\n，,。；;]{2,24})/g,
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

  const sceneAndAdv = sentences.filter((s) =>
    /优势|特点|卖点|密封|耐腐蚀|高强度|防松|适用|用于|场景|管网|工程|车间|工厂|泵房|支架/.test(s),
  );
  const deliveryLines = sentences.filter((s) =>
    /质保|保修|售后|响应|包装|木箱|纸箱|发货|发运|交期|起订|物流|现货/.test(s),
  );
  const specialLines = sentences.filter((s) =>
    /成分|配料|营养|禁忌|适用人群|过敏|不适宜|储存|保质期|认证|定制/.test(s),
  );

  return {
    ...(productName ? { productName } : {}),
    ...(categoryName ? { categoryName } : {}),
    ...(specLines.length ? { specs: specLines.join("\n") } : {}),
    ...(sceneAndAdv.length ? { highlightsAndScenes: sceneAndAdv.slice(0, 3).join("；") } : {}),
    ...(deliveryLines.length ? { serviceAndDelivery: deliveryLines.slice(0, 2).join("；") } : {}),
    ...(specialLines.length ? { specialCompliance: specialLines.slice(0, 2).join("；") } : {}),
  };
}

export function detectPrimaryLanguage(productName = "", existingHtml = "", explicitLang = "auto") {
  if (explicitLang === "en") return "en";
  if (explicitLang === "zh") return "zh";
  const text = `${productName} ${existingHtml.replace(/<[^>]+>/g, " ")}`.trim();
  const zhCount = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const enCount = (text.match(/[A-Za-z]/g) || []).length;
  if (zhCount === 0 && enCount > 8) return "en";
  return "zh";
}

/** 从原正文 HTML 中提取全部 <img>（100% 强制保留不丢图） */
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

/** 模拟多模态视觉判图角色：将图片精准分插到规格 / 性能 / 场景 / 概述章节 */
function classifyImageRole(caption = "", alt = "", index = 0) {
  const txt = `${caption} ${alt}`;
  if (/尺寸|规格|参数|铭牌|剖面|套管/.test(txt)) return "spec";
  if (/细节|齿面|工艺|密封|阀体|螺纹/.test(txt)) return "perf";
  if (/场景|现场|车间|工地|安装|应用/.test(txt)) return "scene";
  return index === 0 ? "overview" : "scene";
}

function renderFigureHtml(src, alt, caption, styleId = "structured") {
  if (styleId === "minimal") {
    return `
<figure style="margin:12px 0;">
  <img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" style="max-width:100%;max-height:280px;object-fit:contain;display:block;" />
  ${caption ? `<figcaption style="font-size:12px;color:#64748b;margin-top:6px;">${escapeHtml(caption)}</figcaption>` : ""}
</figure>
    `.trim();
  }
  if (styleId === "plain") {
    return `
<p style="margin:10px 0 4px;"><img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" style="max-width:100%;max-height:260px;object-fit:contain;display:block;" /></p>
${caption ? `<p style="margin:0 0 10px;font-size:12px;color:#64748b;">图：${escapeHtml(caption)}</p>` : ""}
    `.trim();
  }
  return `
<figure style="margin:14px 0;padding:10px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;">
  <img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" style="max-width:100%;max-height:280px;object-fit:contain;border-radius:4px;display:block;margin:0 auto;" />
  <figcaption style="font-size:12px;color:#475569;margin-top:8px;text-align:center;">${escapeHtml(caption)}</figcaption>
</figure>
  `.trim();
}

function stripInlineTags(htmlStr = "") {
  return String(htmlStr || "").replace(/<[^>]+>/g, "").trim();
}

/**
 * 确定性多样式渲染器：同一份结构化 AST 可 0 成本实时切换 3 档排版样式
 * - structured: 结构化图文（带规整分块、规格表、FAQ 卡片与图文穿插）
 * - minimal: 极简文档（纯净语义 h3/p/ul/ol/table/figure，零外框底色装饰）
 * - plain: 纯文字（分段纯文本，可选保留原图/上传图附于文末防丢图）
 */
export function renderProductDetailByStyle(
  ast,
  styleId = "structured",
  { keepImagesInPlain = true, themeColor = "#2563eb" } = {},
) {
  if (!ast) return "";
  const mode = styleId === "minimal" || styleId === "plain" ? styleId : "structured";
  const pal = resolvePdpThemePalette(themeColor);
  const placedSrcs = new Set();
  const images = Array.isArray(ast.images) ? ast.images : [];

  const pullImages = (role) => {
    if (ast.imagesPlacedInKept || mode === "plain") return "";
    const matched = images.filter((img) => img.role === role && !placedSrcs.has(img.src));
    matched.forEach((img) => placedSrcs.add(img.src));
    return matched.map((img) => renderFigureHtml(img.src, img.alt, img.caption, mode)).join("\n");
  };
  const pullRestImages = () => {
    if (ast.imagesPlacedInKept || mode === "plain") return "";
    const rest = images.filter((img) => !placedSrcs.has(img.src));
    rest.forEach((img) => placedSrcs.add(img.src));
    return rest.map((img) => renderFigureHtml(img.src, img.alt, img.caption, mode)).join("\n");
  };

  if (mode === "plain") {
    const parts = [];
    const pushHeading = (title) => parts.push(`<p style="margin:14px 0 6px;"><strong>【${escapeHtml(title)}】</strong></p>`);
    const pushPara = (text) => {
      if (text && String(text).trim()) parts.push(`<p style="margin:0 0 8px;line-height:1.75;">${escapeHtml(text)}</p>`);
    };

    if (ast.overview) {
      pushHeading(ast.overview.title);
      pushPara(ast.overview.lead);
      if (ast.overview.extraNote) {
        pushPara(`补充要点：${ast.overview.extraNote}${ast.overview.uploadedFileName ? `（${ast.overview.uploadedFileName}）` : ""}`);
      }
      if (ast.overview.otherNote) pushPara(ast.overview.otherNote);
    }

    if (ast.specs?.rows?.length) {
      pushHeading(ast.specs.title);
      ast.specs.rows.forEach(([k, v, hint]) => {
        pushPara(`• ${k}：${v}${hint ? `（选型提示：${hint}）` : ""}`);
      });
    }

    if (ast.attachments?.length) {
      pushHeading("技术资料与附件");
      ast.attachments.forEach((att) => {
        pushPara(`• ${att.name}${att.size ? `（${att.size}）` : ""} — 供技术选型与入厂验收参考`);
      });
    }

    if (ast.performance?.bullets?.length) {
      pushHeading(ast.performance.title);
      ast.performance.bullets.forEach((b) => pushPara(`• ${stripInlineTags(b)}`));
      if (ast.performance.l2Note) pushPara(`• ${ast.performance.l2Note}`);
    }

    if (ast.scenarios) {
      pushHeading(ast.scenarios.title);
      if (ast.scenarios.diffAngle) pushPara(`选型侧重：${ast.scenarios.diffAngle.replace(/^侧重：/, "")}。`);
      pushPara(ast.scenarios.lead);
      pushPara(ast.scenarios.boundary);
      if (ast.scenarios.caseNote) pushPara(ast.scenarios.caseNote);
      if (ast.scenarios.webExtra) pushPara(`同类选型参考：${ast.scenarios.webExtra}`);
    }

    if (ast.compliance) {
      pushHeading(ast.compliance.title);
      pushPara(ast.compliance.text);
    }

    if (ast.installation?.steps?.length) {
      pushHeading(ast.installation.title);
      ast.installation.steps.forEach((step, idx) => pushPara(`${idx + 1}. ${stripInlineTags(step)}`));
    }

    if (ast.delivery?.lines?.length) {
      pushHeading(ast.delivery.title);
      ast.delivery.lines.forEach((line) => pushPara(`• ${line}`));
    }

    if (ast.faqs?.length) {
      pushHeading("采购选型常见问题（FAQ）");
      ast.faqs.forEach((item) => {
        pushPara(item.q);
        pushPara(`答：${item.a}`);
      });
    }

    if (keepImagesInPlain && images.length > 0) {
      pushHeading("产品相关图片");
      images.forEach((img) => {
        parts.push(renderFigureHtml(img.src, img.alt, img.caption, "plain"));
      });
    }

    return parts.join("\n");
  }

  if (mode === "minimal") {
    const parts = [];
    if (ast.overview) {
      const ovImg = pullImages("overview");
      parts.push(`
<h3>${escapeHtml(ast.overview.title)}</h3>
<p>${escapeHtml(ast.overview.lead)}</p>
${ast.overview.extraNote ? `<p><strong>补充要点：</strong>${escapeHtml(ast.overview.extraNote)}${ast.overview.uploadedFileName ? `（${escapeHtml(ast.overview.uploadedFileName)}）` : ""}</p>` : ""}
${ast.overview.otherNote ? `<p>${escapeHtml(ast.overview.otherNote)}</p>` : ""}
${ovImg}
      `.trim());
    }

    const keptSpec = (ast.keptBlocks || []).find((b) => b.modName === "规格参数");
    const spImg = pullImages("spec");
    if (keptSpec) {
      parts.push(keptSpec.html);
    } else if (ast.specs?.rows?.length) {
      const hasThird = Boolean(ast.specs.extraColHeader);
      parts.push(`
<h3>${escapeHtml(ast.specs.title)}</h3>
<table>
  <thead>
    <tr>
      <th>参数项</th>
      <th>指标 / 说明</th>
      ${hasThird ? `<th>${escapeHtml(ast.specs.extraColHeader)}</th>` : ""}
    </tr>
  </thead>
  <tbody>
    ${ast.specs.rows
      .map(
        ([k, v, hint]) =>
          `<tr><td>${escapeHtml(k)}</td><td>${escapeHtml(v)}</td>${hasThird ? `<td>${escapeHtml(hint || "结合现场工况核对")}</td>` : ""}</tr>`,
      )
      .join("")}
  </tbody>
</table>
${spImg}
      `.trim());
    }

    if (ast.attachments?.length) {
      parts.push(`
<h3>技术资料与附件</h3>
<ul>
  ${ast.attachments.map((att) => `<li><strong>${escapeHtml(att.name)}</strong>${att.size ? `（${escapeHtml(att.size)}）` : ""} — 供技术选型、图纸核对与入厂验收参考</li>`).join("")}
</ul>
      `.trim());
    }

    if (ast.performance?.bullets?.length) {
      const pfImg = pullImages("perf");
      parts.push(`
<h3>${escapeHtml(ast.performance.title)}</h3>
<ul>
  ${ast.performance.bullets.map((li) => `<li>${li}</li>`).join("")}
  ${ast.performance.l2Note ? `<li>${escapeHtml(ast.performance.l2Note)}</li>` : ""}
</ul>
${pfImg}
      `.trim());
    }

    if (ast.scenarios) {
      const scImg = `${pullImages("scene")}\n${pullRestImages()}`.trim();
      parts.push(`
<h3>${escapeHtml(ast.scenarios.title)}</h3>
${ast.scenarios.diffAngle ? `<p><strong>选型侧重：</strong>${escapeHtml(ast.scenarios.diffAngle.replace(/^侧重：/, ""))}。</p>` : ""}
<p>${escapeHtml(ast.scenarios.lead)}</p>
<p>${escapeHtml(ast.scenarios.boundary)}</p>
${ast.scenarios.caseNote ? `<p>${escapeHtml(ast.scenarios.caseNote)}</p>` : ""}
${ast.scenarios.webExtra ? `<p><strong>同类选型参考：</strong>${escapeHtml(ast.scenarios.webExtra)}</p>` : ""}
${scImg}
      `.trim());
    }

    if (ast.compliance) {
      parts.push(`
<h3>${escapeHtml(ast.compliance.title)}</h3>
<p>${escapeHtml(ast.compliance.text)}</p>
      `.trim());
    }

    if (ast.installation?.steps?.length) {
      parts.push(`
<h3>${escapeHtml(ast.installation.title)}</h3>
<ol>
  ${ast.installation.steps.map((s) => `<li>${s}</li>`).join("")}
</ol>
      `.trim());
    }

    const keptPack = (ast.keptBlocks || []).find((b) => b.modName === "包装与物流");
    const keptService = (ast.keptBlocks || []).find((b) => b.modName === "售后服务");
    if (keptPack) parts.push(keptPack.html);
    if (keptService) parts.push(keptService.html);
    if (!keptService && ast.delivery?.lines?.length) {
      parts.push(`
<h3>${escapeHtml(ast.delivery.title)}</h3>
<ul>
  ${ast.delivery.lines.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}
</ul>
      `.trim());
    }

    if (ast.faqs?.length) {
      parts.push(`
<h3>采购选型常见问题（FAQ）</h3>
${ast.faqs.map((item) => `<p><strong>${escapeHtml(item.q)}</strong><br/>${escapeHtml(item.a)}</p>`).join("\n")}
      `.trim());
    }

    return parts.join("\n");
  }

  // 默认：structured（工业规格书风，支持跟随网站主题色）
  const blocks = [];
  if (ast.overview) {
    const overviewImgHtml = pullImages("overview");
    blocks.push(`
<section class="pdp-section" style="margin:0 0 16px;padding:16px 18px;background:${pal.tint};border:1px solid ${pal.border};border-radius:6px;">
  <h2 style="margin:0 0 8px;font-size:16px;font-weight:600;color:${pal.softText};">${escapeHtml(ast.overview.title)}</h2>
  <p style="margin:0;color:#334155;line-height:1.75;">${escapeHtml(ast.overview.lead)}</p>
  ${ast.overview.extraNote ? `<p style="margin:8px 0 0;color:${pal.softText};font-size:13px;line-height:1.65;"><strong>本次补充要点：</strong>${escapeHtml(ast.overview.extraNote)}${ast.overview.uploadedFileName ? `（${escapeHtml(ast.overview.uploadedFileName)}）` : ""}</p>` : ""}
  ${ast.overview.otherNote ? `<p style="margin:8px 0 0;color:#334155;line-height:1.75;">${escapeHtml(ast.overview.otherNote)}</p>` : ""}
  ${overviewImgHtml}
</section>
    `.trim());
  }

  const keptSpec = (ast.keptBlocks || []).find((b) => b.modName === "规格参数");
  const specImgHtml = pullImages("spec");
  if (keptSpec) {
    blocks.push(keptSpec.html);
  } else if (ast.specs?.rows?.length) {
    const hasThird = Boolean(ast.specs.extraColHeader);
    blocks.push(`
<section class="pdp-section" style="margin:0 0 16px;padding:16px 18px;background:#ffffff;border:1px solid #e2e8f0;border-radius:6px;">
  <h2 style="margin:0 0 10px;font-size:16px;font-weight:600;color:#0f172a;border-left:3px solid ${pal.accent};padding-left:10px;">${escapeHtml(ast.specs.title)}</h2>
  <table style="width:100%;border-collapse:collapse;font-size:13px;">
    <thead>
      <tr style="background:${pal.tint};">
        <th style="border:1px solid #e2e8f0;padding:8px 12px;text-align:left;width:30%;color:${pal.softText};">参数项</th>
        <th style="border:1px solid #e2e8f0;padding:8px 12px;text-align:left;color:${pal.softText};">指标 / 说明</th>
        ${hasThird ? `<th style="border:1px solid #e2e8f0;padding:8px 12px;text-align:left;color:${pal.softText};">${escapeHtml(ast.specs.extraColHeader)}</th>` : ""}
      </tr>
    </thead>
    <tbody>
      ${ast.specs.rows
        .map(
          ([k, v, hint]) =>
            `<tr><td style="border:1px solid #e2e8f0;padding:8px 12px;font-weight:500;color:#334155;">${escapeHtml(k)}</td><td style="border:1px solid #e2e8f0;padding:8px 12px;color:#334155;">${escapeHtml(v)}</td>${hasThird ? `<td style="border:1px solid #e2e8f0;padding:8px 12px;color:#64748b;">${escapeHtml(hint || "结合图纸与腐蚀/负载工况核对")}</td>` : ""}</tr>`,
        )
        .join("")}
    </tbody>
  </table>
  ${specImgHtml}
</section>
    `.trim());
  }

  if (ast.attachments?.length) {
    blocks.push(`
<section class="pdp-section" style="margin:0 0 16px;padding:14px 18px;background:${pal.tint};border:1px solid ${pal.border};border-radius:6px;">
  <h2 style="margin:0 0 8px;font-size:15px;font-weight:600;color:#0f172a;border-left:3px solid ${pal.accent};padding-left:10px;">技术资料与附件</h2>
  <ul style="margin:0;padding-left:18px;color:#334155;font-size:13px;line-height:1.8;">
    ${ast.attachments
      .map(
        (att) =>
          `<li><strong>${escapeHtml(att.name)}</strong>${att.size ? `（${escapeHtml(att.size)}）` : ""} — 供技术选型、图纸核对与入厂验收参考</li>`,
      )
      .join("")}
  </ul>
</section>
    `.trim());
  }

  if (ast.performance?.bullets?.length) {
    const perfImgHtml = pullImages("perf");
    blocks.push(`
<section class="pdp-section" style="margin:0 0 16px;padding:16px 18px;background:#ffffff;border:1px solid #e2e8f0;border-radius:6px;">
  <h2 style="margin:0 0 10px;font-size:16px;font-weight:600;color:#0f172a;border-left:3px solid ${pal.accent};padding-left:10px;">${escapeHtml(ast.performance.title)}</h2>
  <ul style="margin:0;padding-left:20px;color:#334155;line-height:1.8;">
    ${ast.performance.bullets.map((li) => `<li style="margin-bottom:6px;">${li}</li>`).join("")}
    ${ast.performance.l2Note ? `<li style="margin-bottom:0;">${escapeHtml(ast.performance.l2Note)}</li>` : ""}
  </ul>
  ${perfImgHtml}
</section>
    `.trim());
  }

  if (ast.scenarios) {
    const sceneImgHtml = `${pullImages("scene")}\n${pullRestImages()}`.trim();
    blocks.push(`
<section class="pdp-section" style="margin:0 0 16px;padding:16px 18px;background:#ffffff;border:1px solid #e2e8f0;border-radius:6px;">
  <h2 style="margin:0 0 10px;font-size:16px;font-weight:600;color:#0f172a;border-left:3px solid ${pal.accent};padding-left:10px;">${escapeHtml(ast.scenarios.title)}</h2>
  ${ast.scenarios.diffAngle ? `<p style="margin:0 0 8px;color:#475569;font-size:12px;"><strong>选型侧重：</strong>${escapeHtml(ast.scenarios.diffAngle.replace(/^侧重：/, ""))}。</p>` : ""}
  <p style="margin:0 0 8px;color:#334155;line-height:1.75;">${escapeHtml(ast.scenarios.lead)}</p>
  <p style="margin:0;padding:10px 12px;background:${pal.tint};border-left:3px solid ${pal.accent};border-radius:4px;color:#1e293b;font-size:13px;line-height:1.7;">${escapeHtml(ast.scenarios.boundary)}</p>
  ${ast.scenarios.caseNote ? `<p style="margin:8px 0 0;color:#475569;font-size:13px;line-height:1.7;">${escapeHtml(ast.scenarios.caseNote)}</p>` : ""}
  ${ast.scenarios.webExtra ? `<p style="margin:8px 0 0;color:#334155;line-height:1.75;"><strong>同类选型参考：</strong>${escapeHtml(ast.scenarios.webExtra)}</p>` : ""}
  ${sceneImgHtml}
</section>
    `.trim());
  }

  if (ast.compliance) {
    blocks.push(`
<section class="pdp-section" style="margin:0 0 16px;padding:16px 18px;background:#ffffff;border:1px solid #e2e8f0;border-radius:6px;">
  <h2 style="margin:0 0 10px;font-size:16px;font-weight:600;color:#0f172a;border-left:3px solid ${pal.accent};padding-left:10px;">${escapeHtml(ast.compliance.title)}</h2>
  <p style="margin:0;color:#334155;line-height:1.75;">${escapeHtml(ast.compliance.text)}</p>
</section>
    `.trim());
  }

  if (ast.installation?.steps?.length) {
    blocks.push(`
<section class="pdp-section" style="margin:0 0 16px;padding:16px 18px;background:#ffffff;border:1px solid #e2e8f0;border-radius:6px;">
  <h2 style="margin:0 0 10px;font-size:16px;font-weight:600;color:#0f172a;border-left:3px solid ${pal.accent};padding-left:10px;">${escapeHtml(ast.installation.title)}</h2>
  <ol style="margin:0;padding-left:20px;color:#334155;line-height:1.8;">
    ${ast.installation.steps.map((s) => `<li>${s}</li>`).join("")}
  </ol>
</section>
    `.trim());
  }

  const keptPack = (ast.keptBlocks || []).find((b) => b.modName === "包装与物流");
  const keptService = (ast.keptBlocks || []).find((b) => b.modName === "售后服务");
  if (keptPack) blocks.push(keptPack.html);
  if (keptService) blocks.push(keptService.html);
  if (!keptService && ast.delivery?.lines?.length) {
    blocks.push(`
<section class="pdp-section" style="margin:0 0 16px;padding:16px 18px;background:#ffffff;border:1px solid #e2e8f0;border-radius:6px;">
  <h2 style="margin:0 0 10px;font-size:16px;font-weight:600;color:#0f172a;border-left:3px solid ${pal.accent};padding-left:10px;">${escapeHtml(ast.delivery.title)}</h2>
  <ul style="margin:0;padding-left:20px;color:#334155;line-height:1.8;">
    ${ast.delivery.lines.map((line) => `<li style="margin-bottom:4px;">${escapeHtml(line)}</li>`).join("")}
  </ul>
</section>
    `.trim());
  }

  if (ast.faqs?.length) {
    blocks.push(`
<section class="pdp-section" style="margin:0 0 16px;padding:16px 18px;background:#ffffff;border:1px solid #e2e8f0;border-radius:6px;">
  <h2 style="margin:0 0 12px;font-size:16px;font-weight:600;color:#0f172a;border-left:3px solid ${pal.accent};padding-left:10px;">采购选型常见问题（FAQ）</h2>
  ${ast.faqs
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
  }

  return blocks.join("\n");
}

/** 0 成本秒切排版样式与网站主题色：优先基于结构化 AST 无损渲染，缺 AST 时降级从当前 HTML 转换 */
export function rerenderDetailLayout({
  ast = null,
  currentHtml = "",
  styleId = "structured",
  themeColor = "#2563eb",
  keepImagesInPlain = true,
}) {
  if (ast) {
    return renderProductDetailByStyle(ast, styleId, { keepImagesInPlain, themeColor });
  }
  if (!currentHtml || typeof DOMParser === "undefined") return currentHtml;
  const doc = new DOMParser().parseFromString(currentHtml, "text/html");
  if (styleId === "plain") {
    const out = [];
    doc.querySelectorAll("h2, h3, p, li").forEach((el) => {
      const txt = el.textContent?.trim();
      if (!txt) return;
      if (el.tagName === "H2" || el.tagName === "H3") {
        out.push(`<p style="margin:12px 0 6px;"><strong>【${escapeHtml(txt)}】</strong></p>`);
      } else {
        out.push(`<p style="margin:0 0 8px;line-height:1.75;">${escapeHtml(txt)}</p>`);
      }
    });
    if (keepImagesInPlain) {
      doc.querySelectorAll("img").forEach((img) => {
        out.push(renderFigureHtml(img.getAttribute("src") || "", img.getAttribute("alt") || "", img.getAttribute("alt") || "", "plain"));
      });
    }
    return out.join("\n") || currentHtml;
  }
  if (styleId === "minimal") {
    doc.querySelectorAll("*").forEach((el) => {
      if (el.tagName !== "IMG") el.removeAttribute("style");
    });
    return doc.body.innerHTML;
  }
  return currentHtml;
}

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
  return existingSections.find((sec) => keywords.some((kw) => sec.heading.includes(kw)))?.html || null;
}

/** 回填/发布前清洗：剥离预览期标记与不安全标签（本期已取消正文占位符） */
export function stripPreviewMarkup(html = "", summary = "") {
  const cleanSummary = String(summary || "").trim();
  if (!html || typeof DOMParser === "undefined") {
    return { html, summary: cleanSummary };
  }
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("[data-pdp-preview-only='1']").forEach((el) => el.remove());
  doc.querySelectorAll("[data-pdp-kept-module]").forEach((el) => {
    el.removeAttribute("data-pdp-kept-module");
    el.classList.remove("pdp-kept-section");
  });
  doc.querySelectorAll("script, iframe, object").forEach((el) => el.remove());
  return {
    html: doc.body.innerHTML.trim(),
    summary: cleanSummary,
  };
}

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

/** 组装规格表行（单向吸收编辑页结构化字段 + 原表格 + 补充文本，绝不生成占位符） */
function buildSpecRows({
  productName,
  industryName,
  existingHtml,
  structuredFields = [],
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
    const cleanKey = String(k || "").trim();
    const cleanVal = String(v || "").trim();
    if (!cleanKey || !cleanVal || seen.has(cleanKey)) return;
    seen.add(cleanKey);
    rows.push([cleanKey, cleanVal]);
  };

  // 1. 优先吸收编辑页结构化字段（排除交货期/MOQ/价格等商务字段，放入商务模块）
  structuredFields.forEach((f) => {
    if (/交货期|起订量|阶梯参考价/.test(f.key)) return;
    pushRow(f.key, f.value);
  });
  // 2. 保留原正文规格表真实数值行
  existingRows.forEach(([k, v]) => pushRow(k, v));
  // 3. 吸收弹窗补充或表单规格文本
  parsed.forEach(([k, v]) => pushRow(k, v));

  if (rows.length === 0 && specs.trim()) {
    pushRow(lang === "en" ? "Core Specifications" : "核心规格说明", specs.trim());
  }

  // 策略 B（先写通用）且无真实参数时，仅补通用选型说明，不编造精确数值；策略 A（严谨事实）绝不强凑空行
  if (rows.length === 0 && strategy === "general_draft") {
    const isFastener = /螺栓|螺母|垫圈|锚栓|紧固/.test(productName) || industryName === "紧固件";
    const isValve = /阀|泵/.test(productName) || industryName === "阀门与流体控制";
    if (isFastener) {
      pushRow("常规规格体系", "覆盖工业常用公制螺纹规格，支持按图纸非标定制");
      pushRow("材质与防腐选型", "可按室内/户外工况选配碳钢镀锌、达克罗或不锈钢系列");
    } else if (isValve) {
      pushRow("通径与压力选型", "适配市政与工业管网常用通径及标准压力等级");
      pushRow("阀体与密封选型", "按介质特性选配球墨铸铁/不锈钢阀体与软硬密封结构");
    } else {
      pushRow("规格与配置方式", "提供常规标准型号并支持按项目工况图纸定制");
      pushRow("接口与标准适配", "兼容工业主流配套接口与常规验收规范");
    }
  }

  return rows;
}

/** 构造 B2B 选型指南与适用/不适用边界（基于已知材质/工艺定性提醒，不编极限数值） */
function buildSelectionBoundary({ productName, industryName, factText, lang }) {
  if (lang === "en") {
    return "Selection & Operating Boundary: Confirm actual load, media corrosion level, and mating dimensions prior to ordering. For coastal, high-humidity, or chemically aggressive environments, consider upgrading material grade or protective coating rather than standard indoor configurations.";
  }
  const combined = `${productName} ${factText}`;
  if (/碳钢|Q235|8\.8|镀锌/.test(combined) && /螺栓|螺母|锚栓|紧固/.test(combined)) {
    return "选型与适用边界：碳钢及常规环保蓝白镀锌工艺适合室内干燥厂房、常规机械装配及一般钢结构连接；若用于沿海高湿、户外长期淋雨或强酸碱腐蚀环境，建议升级选用达克罗防腐或 304/316 不锈钢规格，混凝土锚固类产品不建议直接用于轻质空心砖或酥松墙体。";
  }
  if (/304|316|不锈钢/.test(combined) && /螺栓|螺母|锚栓|紧固/.test(combined)) {
    return "选型与适用边界：304 不锈钢兼顾耐户外潮湿腐蚀与装配通用性，适合光伏支架、户外设施及常规工业设备；若现场涉及高盐雾海洋气候或含氯介质，建议进一步升级 316 不锈钢并提前核对承载等级。";
  }
  if (/闸阀|阀门|EPDM|球墨铸铁/.test(combined) || industryName === "阀门与流体控制") {
    return "选型与适用边界：弹性软密封闸阀适合清水、给排水及常规中性流体管路的截断控制（全开/全关工况）；不建议长期用于半开状态节流调节，如涉及高温蒸汽、强酸强碱或高磨蚀含砂介质，请改选硬密封或专用耐腐阀型。";
  }
  if (/搅拌|饲料/.test(combined) || industryName === "饲料加工机械") {
    return "选型与适用边界：适合规模化养殖场多通道干粉/颗粒饲料连续配料场景；采购前需核对现场三相供电容量、原料仓通道数及料线接口高度，不建议用于高粘度湿料或强腐蚀化工原料混合。";
  }
  return `选型与适用边界：选型前请结合现场负载、介质环境、安装接口尺寸及连续运行时长进行核验；若工况存在高温、高湿、强腐蚀或高频振动，建议提前提供工况参数以确认适配材质与非标配置。`;
}

/** 方案 B：同轮基于本篇成稿实际内容吐出 2~4 条动态微调芯片（千品千面） */
export function buildDynamicRefineChips({
  productName = "",
  summary = "",
  html = "",
  hasDelivery = false,
  hasAttachments = false,
  hasSpecTable = false,
  usedInstructions = [],
}) {
  const candidates = [];
  const deliveryMatch = `${html}`.match(/(\d+\s*(?:小时|工作日|日|天)内发[出货运]|质保\s*\d+\s*个月)/);
  if (deliveryMatch && !summary.includes(deliveryMatch[1])) {
    candidates.push(`把「${deliveryMatch[1]}」写进概述`);
  } else if (hasDelivery) {
    candidates.push("突出交期与现货优势");
  }

  if (!/对比/.test(html) && hasSpecTable) {
    candidates.push("补充选型对比维度");
  }
  if (/螺栓|螺母|锚栓/.test(productName)) {
    candidates.push("突出防腐与防松优势");
  } else if (/阀/.test(productName)) {
    candidates.push("强调密封防漏与耐压工况");
  } else if (/搅拌/.test(productName)) {
    candidates.push("突出多通道精准配比优势");
  } else {
    candidates.push("强化工程应用说服力");
  }

  if (html.replace(/<[^>]+>/g, "").length > 680) {
    candidates.push("精简全文保留干货");
  } else {
    candidates.push("补充2组采购选型FAQ");
  }

  if (hasAttachments) {
    candidates.push("前置规格书与图纸引导");
  } else {
    candidates.push("语气更偏工程师专业口吻");
  }

  const usedSet = new Set(usedInstructions.map((s) => String(s || "").trim()));
  const filtered = candidates.filter((item) => !usedSet.has(item));
  const fallbacks = ["精简全文保留干货", "语气更偏工程师专业口吻", "补充选型对比维度", "强化交付与定制说明"];
  for (const fb of fallbacks) {
    if (filtered.length >= 4) break;
    if (!filtered.includes(fb) && !usedSet.has(fb)) filtered.push(fb);
  }
  return filtered.slice(0, 4);
}

function buildSeoTitle({ productName, highlightsAndScenes, industryName, lang }) {
  const base = String(productName || "").trim();
  if (!base) return lang === "en" ? "Industrial Product" : "未命名产品";
  if (base.length >= 24) return base;
  const snippet = String(highlightsAndScenes || "")
    .replace(/^(优势与场景|卖点与场景|核心优势|应用场景|适用场景|卖点|特点|交付与服务|规格参数)[：:]\s*/gm, "")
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
 * 核心生成函数：ProductDetail_Skill（v2.1 · 单向全量读编辑页 + 零占位 + 动态合并 + 选型边界 + 方案 B 动态建议）
 */
export function generateProductDetail({
  mode = "optimize", // 'create' | 'optimize'
  product = null, // 完整编辑页产品对象（优化态单向全量读取）
  productName,
  categoryName,
  industryName,
  autoIndustry = true,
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
  siteProfileFields = [],
  strategy = "strict_fact", // 'strict_fact' | 'general_draft'
  language = "auto",
  enableWebSearch = false,
  webSearchFallback = false,
  aiReadyContext = null,
  layoutStyle = "structured",
  themeColor = "#2563eb",
  keepImagesInPlain = true,
  diffAngle = "",
}) {
  const normalizedStrategy = strategy === "general_draft" ? "general_draft" : "strict_fact";
  const structured = product ? collectStructuredProductFields(product) : { fields: [], mainImages: [], attachments: [], count: 0 };

  // 极简模式可能未填 productName，自动从 rawMaterial 提取
  const autoExtracted = !String(productName || "").trim() && extraText ? extractProductFields(extraText) : {};
  const safeName = (productName || autoExtracted.productName || product?.title || "当前产品").trim();
  const effectiveCategory = categoryName || autoExtracted.categoryName || product?.categoryName || "";
  const effectiveSpecs = specs || autoExtracted.specs || "";
  const effectiveHighlights = highlightsAndScenes || autoExtracted.highlightsAndScenes || "";
  const effectiveDeliveryInput = serviceAndDelivery || autoExtracted.serviceAndDelivery || "";
  const effectiveOther = specialCompliance || autoExtracted.specialCompliance || "";

  const lang = detectPrimaryLanguage(`${safeName} ${effectiveSpecs} ${effectiveHighlights}`, existingHtml, language);
  const effectiveIndustry =
    aiReadyContext?.industry ||
    (autoIndustry || !industryName
      ? inferIndustryFromProduct({
          productName: safeName,
          categoryName: effectiveCategory,
          specs: effectiveSpecs,
          highlightsAndScenes: effectiveHighlights,
          rawMaterial: `${extraText} ${uploadedText} ${structured.fields.map((f) => f.value).join(" ")}`,
          specialCompliance: effectiveOther,
        })
      : industryName);

  const isFastener = /螺栓|螺母|垫圈|锚栓|紧固/.test(safeName) || effectiveIndustry === "紧固件";
  const isValve = /阀|泵/.test(safeName) || effectiveIndustry === "阀门与流体控制";
  const isMixer = /搅拌/.test(safeName) || effectiveIndustry === "饲料加工机械";
  const isFoodPharma =
    effectiveIndustry === "食品与医药" ||
    /成分|配料|营养|禁忌|适用人群|过敏|医药|食品/.test(effectiveOther);

  const existingImages = extractExistingImages(existingHtml);
  const existingSections = extractExistingSections(existingHtml);

  // 图文来源：优化态优先 100% 保留原正文图（原正文无图时按需引入编辑页主图）；新建态融入上传图
  const imageItems = [];
  if (existingImages.length > 0) {
    existingImages.forEach((img, idx) => {
      const cap = img.originalCaption || `${safeName} · 结构与实拍展示（图${idx + 1}）`;
      const alt = img.altOptimized ? `${safeName} ${cap}` : img.originalAlt;
      imageItems.push({
        src: img.src,
        alt,
        caption: cap,
        role: classifyImageRole(cap, alt, idx),
        fromOriginal: true,
      });
    });
  } else if (mode === "optimize" && structured.mainImages.length > 0) {
    structured.mainImages.slice(0, 2).forEach((img, idx) => {
      const cap = img.caption || `${safeName} 产品主图展示`;
      imageItems.push({
        src: img.url,
        alt: `${safeName} ${cap}`,
        caption: cap,
        role: classifyImageRole(cap, img.name, idx),
        fromOriginal: false,
      });
    });
  } else if (uploadedImages.length > 0) {
    uploadedImages.forEach((img, idx) => {
      const cap = (img.caption || "").trim() || `${safeName} · 实拍细节图（图${idx + 1}）`;
      imageItems.push({
        src: img.url,
        alt: `${safeName} ${cap}`,
        caption: cap,
        role: classifyImageRole(cap, img.name, idx),
        fromOriginal: false,
      });
    });
  }

  const profileMap = Object.fromEntries(
    siteProfileFields.filter((f) => f.enabled && f.value).map((f) => [f.key, f.value]),
  );
  const supplied = aiReadyContext?.supplied || {};
  const qualifiedNames = (aiReadyContext?.modules || [])
    .filter((m) => m.status === "pass" || m.status === "done")
    .map((m) => m.name);

  // 优化态严格保持原标题不变；新建态按 SEO 规则生成建议标题
  const generatedTitle =
    mode === "create"
      ? buildSeoTitle({ productName: safeName, highlightsAndScenes: effectiveHighlights, industryName: effectiveIndustry, lang })
      : safeName;

  // 商务与交付实据整合（编辑页交货期/MOQ/阶梯价 + 表单输入 + AI Ready 补充）
  const structuredDeliveryParts = structured.fields
    .filter((f) => /交货期|起订量|阶梯参考价/.test(f.key))
    .map((f) => `${f.key}：${f.value}`);
  const mergedDeliveryFacts = [
    effectiveDeliveryInput.trim(),
    ...structuredDeliveryParts,
    supplied.service?.text ? `售后保障：${supplied.service.text}` : "",
    supplied.pack?.text ? `包装与物流：${supplied.pack.text}` : "",
  ].filter(Boolean);

  // 1. 生成优化后的产品概述（80–120 字）
  const brandPrefix = profileMap.brand && isFastener ? "越通紧固件" : "";
  let summary = "";
  if (lang === "en") {
    summary = `${safeName} (${effectiveCategory || effectiveIndustry}) is designed for B2B industrial procurement and reliable field operation. Structured with verified specifications, operating boundaries, and buyer selection FAQs.`.slice(0, 210);
  } else {
    const parts = [];
    if (effectiveHighlights.trim()) {
      const compact = effectiveHighlights
        .replace(/^(优势与场景|卖点与场景|核心优势|应用场景|适用场景|卖点|特点|交付与服务|规格参数)[：:]\s*/gm, "")
        .replace(/[。；;\n]+/g, "，")
        .replace(/，{2,}/g, "，")
        .replace(/^[，\s]+|[，\s]+$/g, "")
        .slice(0, 66)
        .trim();
      parts.push(`${brandPrefix}${safeName}面向${effectiveIndustry}工程采购需求，${compact}。`);
    } else if (isFastener) {
      parts.push(`${brandPrefix}${safeName}面向钢结构连接、机械装配与工程安装紧固工况，规格清晰、批次一致。`);
    } else if (isValve) {
      parts.push(`${safeName}面向市政给排水与工业管网截断控制，兼顾密封可靠性与工程选型便利。`);
    } else if (isMixer) {
      parts.push(`${safeName}支持最多 8 种饲料原料按重量比例自动配料称重与均匀搅拌，适配规模化饲喂料线。`);
    } else {
      parts.push(`${safeName}面向${effectiveIndustry} B2B 选型与项目采购，系统呈现核心参数、工况边界与采购问答。`);
    }
    if (mergedDeliveryFacts.length > 0) {
      const deliveryClause = mergedDeliveryFacts[0]
        .replace(/^(交付与服务|商务与交付)[：:]\s*/, "")
        .replace(/[。；;\s]+$/, "")
        .slice(0, 40)
        .trim();
      if (deliveryClause) parts.push(`${deliveryClause}。`);
    } else if (profileMap.certificates) {
      parts.push("出厂遵循质量检验规范，支持按项目工况核验选型。");
    }
    summary = parts.join("").slice(0, 126);
  }

  // 2. 构造结构化 AST（内容与样式解耦，支持 3 档排版 0 成本实时秒切）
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
            `<section$1 class="pdp-section pdp-kept-section" data-pdp-kept-module="${escapeHtml(modName)}"><div data-pdp-preview-only="1" class="pdp-kept-badge">AI Ready 合格模块 · 原样保留（${escapeHtml(modName)}）</div>`,
          ),
        });
      }
    });
  }

  // (1) 核心概述
  const overviewLead =
    lang === "en"
      ? `${safeName} is configured for ${effectiveIndustry} procurement and field operation. Key specifications, selection boundaries, and procurement FAQs are summarized below based on verified product records.`
      : isFastener
        ? `${brandPrefix}${safeName}是面向钢结构节点连接、设备机架装配与工业锚固的紧固件产品。下文整合当前产品规格、结构性能、工况选型边界与采购要点，便于工程师与采购人员快速核验适配性。`
        : isValve
          ? `${safeName}面向市政给排水管网、泵房及消防管线截断控制工况，聚焦结构密封可靠性、耐腐工艺与选型匹配要点。`
          : isMixer
            ? `${safeName}面向现代化养殖场自动饲喂系统，支持最多 8 种饲料原料按配方重量比例精准称重、均匀混合并直连料线输送。`
            : `${safeName}面向${effectiveIndustry} B2B 选型与项目落地需求，基于现有产品资料整理核心参数、适用边界与采购参考。`;

  const extraNote = mode === "optimize" ? [extraText, uploadedText].filter(Boolean).join("；").slice(0, 180) : "";

  // (2) 规格参数表（有真实数据或先写通用才渲染，严谨模式下完全无参数直接跳过，零占位符）
  const keptSpec = keptBlocks.find((b) => b.modName === "规格参数");
  let hasSpecTable = Boolean(keptSpec);
  const specRows = keptSpec
    ? []
    : buildSpecRows({
        productName: safeName,
        industryName: effectiveIndustry,
        existingHtml,
        structuredFields: structured.fields,
        specs: effectiveSpecs,
        extraText,
        uploadedText,
        aiReadySupplied: supplied,
        strategy: normalizedStrategy,
        lang,
      });

  if (specRows.length > 0) hasSpecTable = true;
  const specTitle = isFastener
    ? "技术规格与关键参数"
    : isValve
      ? "阀门技术参数与执行标准"
      : isMixer
        ? "设备核心技术参数"
        : "产品规格参数";

  // (3) 结构性能与工艺特点（融入局部细节图与相关性裁剪的 L2 能力）
  const userHighlightPoints = String(effectiveHighlights || "")
    .split(/[\n；;]+/)
    .map((s) => s.replace(/^(优势与场景|卖点与场景|核心优势|应用场景|适用场景|卖点|特点|交付与服务|规格参数)[：:]\s*/, "").trim())
    .filter(Boolean);

  const perfBullets =
    userHighlightPoints.length > 0
      ? userHighlightPoints.slice(0, 4).map((pt) => escapeHtml(pt))
      : isFastener
        ? [
            "<strong>螺纹咬合稳定：</strong>冷镦成形牙型规整，装配旋合顺畅，降低现场滑丝与偏心受力风险。",
            "<strong>批次尺寸一致：</strong>关键公差受控，适配电动/气动定扭扳手批量施工作业。",
          ]
        : isValve
          ? [
              "<strong>弹性软密封设计：</strong>阀板橡胶包覆补偿管路微变形，降低关闭渗漏风险。",
              "<strong>平底流道防淤积：</strong>阀座底部与管路平齐，减少杂物沉积保持启闭顺畅。",
            ]
          : isMixer
            ? [
                "<strong>8 通道称重联动：</strong>搅拌筒体配置称重传感器，与生产计算机联动精准控料。",
                "<strong>料线闭环衔接：</strong>混合完成后直连料线输往食槽，降低人工投料误差。",
              ]
            : [
                "<strong>结构可靠：</strong>面向工业连续运行工况设计，兼顾现场装配便捷性与稳定性。",
                "<strong>支持按需配套：</strong>常规型号支持标准选型，复杂项目可按图纸对接定制。",
              ];

  // L2 按相关性裁剪：只取 1 条最相关资质/工艺优势融入
  const relevantL2Note = isFastener
    ? profileMap.certificates
      ? `质量保障：${profileMap.certificates}`
      : profileMap.advantages || ""
    : profileMap.certificates || profileMap.advantages || "";

  // (4) 应用场景与 B2B 选型边界（合并场景+行业方案，植入适用与不适用边界 + 相关案例背书）
  const sceneLine = userHighlightPoints.find((s) => /市政|管网|泵房|工程|车间|设备|钢结构|场景|用于|适用|光伏/.test(s));
  const sceneLead = sceneLine
    ? `适用于${sceneLine}，满足项目标准选型、稳定装配与长期复购需求。`
    : isFastener
      ? "适用于钢结构厂房节点连接、自动化设备机架组装、管廊支架与设备基座锚固等工业紧固场景。"
      : isValve
        ? "适用于市政给排水主管网、小区二次供水泵房、消防管线及工业循环水系统截断控制。"
        : isMixer
          ? "适用于规模化畜禽养殖场的精准营养饲喂车间，实现多原料配比与自动料线供料。"
          : `适用于${effectiveIndustry}典型工程装配与设备配套工况。`;

  const allFactText = [
    ...specRows.map(([k, v]) => `${k} ${v}`),
    effectiveSpecs,
    extraText,
    uploadedText,
    existingHtml.replace(/<[^>]+>/g, " "),
  ].join(" ");
  const boundaryNote = buildSelectionBoundary({
    productName: safeName,
    industryName: effectiveIndustry,
    factText: allFactText,
    lang,
  });

  // L2 真实客户案例按品类相关性节选
  const relevantCaseNote = isFastener && profileMap.cases ? `工程应用背书：${profileMap.cases}` : "";
  const webSceneExtraText =
    enableWebSearch && !webSearchFallback
      ? "结合同类工业品采购关注维度，建议在确认规格时同步核对载荷等级、防腐工艺与现场配合公差。"
      : "";

  const installationSteps =
    isFastener || isValve || isMixer || normalizedStrategy === "general_draft"
      ? [
          "<strong>装配前核验：</strong>对照订单核对型号、螺纹/法兰尺寸与表面状态，清理配合面油污及杂物。",
          `<strong>规范施工作业：</strong>${isFastener ? "按对应强度等级的推荐扭矩对称紧固，避免超扭导致螺纹拉伤或套管滑移。" : isValve ? "法兰对中后对称拧紧螺栓，安装完成后执行启闭行程与密封试压复核。" : isMixer ? "通电前校零称重传感器，确认配方通道参数后先空载试机再投入运行。" : "按设备装配工艺顺序紧固调试，经空载检查无异常后投入满载运行。"}`,
          "<strong>运维安全边界：</strong>承压或振动工况建议周期复检紧固与密封状态；维护前务必断电卸压，严禁超负荷服役。",
        ]
      : [];

  const deliveryLines =
    mergedDeliveryFacts.length > 0
      ? mergedDeliveryFacts
      : normalizedStrategy === "general_draft"
        ? ["提供售前选型对接与技术资料核验支持；具体包装方式、发货周期与质保条款按项目购销合同执行。"]
        : [];

  // (7) 选型导向 FAQ（至少 3 组，至少 2 组聚焦选型与工况边界）
  const faqs = [
    {
      q: `Q1：选型 ${safeName} 前，建议先确认哪些工况参数？`,
      a: isFastener
        ? "建议核对连接基体/板厚、所需规格尺寸、承载等级及使用环境（室内干燥/户外高湿/腐蚀介质），以便匹配准确材质与表面处理工艺。"
        : isValve
          ? "建议确认管路公称通径、公称压力等级、介质类型及温度范围，以及现场法兰连接标准，避免超温或错配压力等级。"
          : "建议提供现场负载或产能要求、配套接口尺寸及运行环境条件，便于技术团队快速核对适用型号。",
    },
    {
      q: isFastener
        ? "Q2：室内与户外防腐工况，碳钢镀锌与不锈钢/达克罗该如何取舍？"
        : isValve
          ? "Q2：弹性座封闸阀是否可以用于长期半开节流调节？"
          : `Q2：${safeName} 在特殊工况或非标接口下能否定制？`,
      a: isFastener
        ? "室内干燥常规装配优先选用碳钢环保镀锌兼顾成本与强度；若处于户外淋雨、沿海盐雾或潮湿环境，建议选用达克罗防腐或 304/316 不锈钢规格。"
        : isValve
          ? "不建议长期半开节流，以免高速介质冲刷损伤弹性包胶闸板；本产品主要用于管路全开全关截断与检修隔断。"
          : profileMap.mainBusiness
            ? `支持按图纸评估非标定制。${profileMap.mainBusiness}`
            : "支持基于工程图纸与工况要求评估非标定制，并可先安排打样核验。",
    },
    {
      q: "Q3：采购时能否核验质检记录或技术资料？",
      a: structured.attachments.length > 0
        ? `页面已关联《${structured.attachments[0].name}》等 ${structured.attachments.length} 份技术资料；批量供货可按约定随货提供对应检验记录。`
        : profileMap.certificates
          ? `可以。${profileMap.certificates}`
          : "常规订单可按约定提供出厂规格检验记录，具体交付与资料要求欢迎在询价时一并说明。",
    },
  ];

  const ast = {
    overview: {
      title: lang === "en" ? "Product Overview" : "产品核心概述",
      lead: overviewLead,
      extraNote,
      uploadedFileName,
      otherNote: effectiveOther && !isFoodPharma ? effectiveOther : "",
    },
    specs: specRows.length > 0 ? { title: specTitle, rows: specRows, extraColHeader: "" } : null,
    attachments: structured.attachments,
    performance: {
      title: isFastener ? "结构特点与紧固性能" : isValve ? "密封性能与工艺特点" : "核心性能与工艺特点",
      bullets: perfBullets,
      l2Note: relevantL2Note,
    },
    scenarios: {
      title: "应用场景与选型建议",
      diffAngle: diffAngle || "",
      lead: sceneLead,
      boundary: boundaryNote,
      caseNote: relevantCaseNote,
      webExtra: webSceneExtraText,
    },
    compliance: isFoodPharma && effectiveOther ? { title: "成分说明与适用注意事项", text: effectiveOther } : null,
    installation: installationSteps.length > 0 ? { title: "安装与使用注意事项", steps: installationSteps } : null,
    delivery: deliveryLines.length > 0 ? { title: "商务交付与售后保障", lines: deliveryLines } : null,
    faqs,
    keptBlocks,
    images: imageItems,
    imagesPlacedInKept,
  };

  const html = renderProductDetailByStyle(ast, layoutStyle, { keepImagesInPlain, themeColor });
  const suggestedRefines = buildDynamicRefineChips({
    productName: safeName,
    summary,
    html,
    hasDelivery: mergedDeliveryFacts.length > 0,
    hasAttachments: structured.attachments.length > 0,
    hasSpecTable,
  });

  return {
    title: generatedTitle,
    summary,
    html,
    ast,
    layoutStyle,
    themeColor,
    keepImagesInPlain,
    industryName: effectiveIndustry,
    keptImageCount: existingImages.length,
    uploadedImageCount: imageItems.filter((i) => !i.fromOriginal).length,
    structuredFieldsCount: structured.count,
    attachmentCount: structured.attachments.length,
    keptQualifiedModules,
    suggestedRefines,
    webSearchFallback,
    primaryLanguage: lang,
  };
}

/**
 * 底部整稿对话微调（承接最新 AST/手改 + 不丢原图 + 支持三档样式同步保留）
 */
export function refineWholeDraft({
  currentHtml,
  currentSummary,
  currentAst = null,
  layoutStyle = "structured",
  themeColor = "#2563eb",
  keepImagesInPlain = true,
  instruction,
  productName,
  usedInstructions = [],
}) {
  const cmd = String(instruction || "").trim();
  if (!cmd || typeof DOMParser === "undefined") {
    return {
      html: currentHtml,
      summary: currentSummary,
      ast: currentAst,
      note: "未检测到微调指令",
      suggestedRefines: buildDynamicRefineChips({ productName, summary: currentSummary, html: currentHtml }),
    };
  }

  let nextSummary = currentSummary || "";
  let note = `已按「${cmd}」完成整稿微调`;
  const nextAst = currentAst ? JSON.parse(JSON.stringify(currentAst)) : null;

  if (nextAst) {
    if (/精简|简短|压缩|简洁|干货/.test(cmd)) {
      if (nextAst.overview?.lead && nextAst.overview.lead.length > 68) {
        nextAst.overview.lead = `${nextAst.overview.lead.split("。")[0]}。`;
      }
      if (nextAst.scenarios?.boundary && nextAst.scenarios.boundary.length > 80) {
        nextAst.scenarios.boundary = `${nextAst.scenarios.boundary.split("；")[0]}。`;
      }
      if (nextSummary.length > 86) {
        nextSummary = `${nextSummary.slice(0, 84).replace(/[，、；：]$/, "")}。`;
      }
      note = "已精简冗余表述，保留核心参数、选型边界与全部配图";
    } else if (/表格|对比|选型/.test(cmd)) {
      if (nextAst.specs?.rows?.length) {
        nextAst.specs.extraColHeader = "工况选型提示";
        nextAst.specs.rows = nextAst.specs.rows.map(([k, v, hint]) => [k, v, hint || "结合图纸与腐蚀/负载工况核对"]);
      }
      note = "已补充工况选型对比列，原有参数与图片保持不变";
    } else if (/概述|交期|现货|写进/.test(cmd)) {
      const quoteMatch = cmd.match(/「([^」]+)」/);
      const snippet = quoteMatch ? quoteMatch[1] : "常规现货快速交付";
      if (!nextSummary.includes(snippet)) {
        nextSummary = nextSummary.replace(/。$/, `，${snippet}。`).slice(0, 128);
      }
      note = `已将「${snippet}」前置融入产品概述`;
    } else if (/专业|工程师|口吻|防松|防腐|密封|配比/.test(cmd)) {
      if (nextAst.overview) nextAst.overview.title = "产品工程定位与概要";
      if (!nextSummary.includes("工程选型")) {
        nextSummary = nextSummary.replace(/。$/, "，便于工程选型快速核验。").slice(0, 128);
      }
      note = `已按「${cmd}」强化技术与工程表达`;
    } else if (/FAQ|问答|问题/.test(cmd)) {
      nextAst.faqs = [
        ...(nextAst.faqs || []),
        {
          q: `Q：采购 ${productName || "本产品"} 前是否支持先拿样测试？`,
          a: "支持常规规格寄样确认及配套技术资料核验，具体样品安排可结合项目用量对接确认。",
        },
      ];
      note = "已补充采购选型 FAQ，其余内容与手改部分保持不变";
    } else if (nextAst.overview && !nextAst.overview.lead.includes(cmd)) {
      nextAst.overview.lead = `${nextAst.overview.lead}（已结合要求强化：${cmd}）`;
      note = `已完成整稿微调（${cmd}）`;
    }

    const nextHtml = renderProductDetailByStyle(nextAst, layoutStyle, { keepImagesInPlain, themeColor });
    const nextUsed = [...usedInstructions, ...cmd.split(/[；;]/).map((s) => s.trim()).filter(Boolean)];
    const suggestedRefines = buildDynamicRefineChips({
      productName,
      summary: nextSummary,
      html: nextHtml,
      hasDelivery: Boolean(nextAst.delivery?.lines?.length),
      hasAttachments: Boolean(nextAst.attachments?.length),
      hasSpecTable: Boolean(nextAst.specs?.rows?.length),
      usedInstructions: nextUsed,
    });
    return {
      html: nextHtml,
      summary: nextSummary,
      ast: nextAst,
      note,
      suggestedRefines,
    };
  }

  const doc = new DOMParser().parseFromString(currentHtml || "", "text/html");
  if (/精简|简短|压缩|简洁|干货/.test(cmd)) {
    doc.querySelectorAll("p").forEach((p) => {
      const text = p.textContent || "";
      if (text.length > 86) {
        const parts = text.split("。").filter(Boolean);
        if (parts.length > 1) p.textContent = `${parts[0]}。`;
      }
    });
    if (nextSummary.length > 86) {
      nextSummary = `${nextSummary.slice(0, 84).replace(/[，、；：]$/, "")}。`;
    }
    note = "已精简冗余表述，保留核心参数、选型边界与全部配图";
  } else if (/表格|对比|选型/.test(cmd)) {
    const table = doc.querySelector("table");
    if (table) {
      const headRow = table.querySelector("thead tr");
      if (headRow && headRow.children.length === 2) {
        const th = doc.createElement("th");
        th.setAttribute("style", "border:1px solid #e2e8f0;padding:8px 12px;text-align:left;color:#0f172a;");
        th.textContent = "工况选型提示";
        headRow.appendChild(th);
        table.querySelectorAll("tbody tr").forEach((tr) => {
          const td = doc.createElement("td");
          td.setAttribute("style", "border:1px solid #e2e8f0;padding:8px 12px;color:#64748b;");
          td.textContent = "结合图纸与腐蚀/负载工况核对";
          tr.appendChild(td);
        });
      }
    }
    note = "已补充工况选型对比列，原有参数与图片保持不变";
  } else if (/概述|交期|现货|写进/.test(cmd)) {
    const quoteMatch = cmd.match(/「([^」]+)」/);
    const snippet = quoteMatch ? quoteMatch[1] : "常规现货快速交付";
    if (!nextSummary.includes(snippet)) {
      nextSummary = nextSummary.replace(/。$/, `，${snippet}。`).slice(0, 128);
    }
    note = `已将「${snippet}」前置融入产品概述`;
  } else if (/专业|工程师|口吻|防松|防腐|密封|配比/.test(cmd)) {
    doc.querySelectorAll("h2, h3").forEach((h2) => {
      if (h2.textContent?.includes("核心概述")) h2.textContent = "产品工程定位与概要";
    });
    if (!nextSummary.includes("工程选型")) {
      nextSummary = nextSummary.replace(/。$/, "，便于工程选型快速核验。").slice(0, 128);
    }
    note = `已按「${cmd}」强化技术与工程表达`;
  } else if (/FAQ|问答|问题/.test(cmd)) {
    const sections = doc.querySelectorAll("section");
    const lastSec = sections[sections.length - 1];
    if (lastSec && lastSec.textContent?.includes("FAQ")) {
      const card = doc.createElement("div");
      card.setAttribute("style", "margin:0;padding:12px 14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:4px;");
      card.innerHTML = `<div style="font-weight:600;color:#0f172a;margin-bottom:4px;font-size:14px;">Q：采购 ${escapeHtml(productName || "本产品")} 前是否支持先拿样测试？</div><div style="color:#475569;font-size:13px;line-height:1.7;">支持常规规格寄样确认及配套技术资料核验，具体样品安排可结合项目用量对接确认。</div>`;
      lastSec.appendChild(card);
    }
    note = "已补充采购选型 FAQ，其余内容与手改部分保持不变";
  } else {
    const firstP = doc.querySelector("section p, p");
    if (firstP && !firstP.textContent?.includes(cmd)) {
      firstP.textContent = `${firstP.textContent}（已结合要求强化：${cmd}）`;
    }
    note = `已完成整稿微调（${cmd}）`;
  }

  const nextHtml = doc.body.innerHTML;
  const nextUsed = [...usedInstructions, ...cmd.split(/[；;]/).map((s) => s.trim()).filter(Boolean)];
  const suggestedRefines = buildDynamicRefineChips({
    productName,
    summary: nextSummary,
    html: nextHtml,
    hasDelivery: /发货|发运|交期|现货|质保/.test(nextHtml),
    hasAttachments: /技术资料与附件/.test(nextHtml),
    hasSpecTable: /<table/.test(nextHtml),
    usedInstructions: nextUsed,
  });

  return {
    html: nextHtml,
    summary: nextSummary,
    ast: null,
    note,
    suggestedRefines,
  };
}
