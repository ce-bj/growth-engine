/**
 * 产品详情二期：统一多源拆品融合 + 批量生成与优化独立任务箱（Batch Staging Queue）
 * - 支持多类型文件混传（Excel/CSV + PDF/Word/PPT + 多张实拍图 + 文本）共同解析、聚类、多源融合与冲突消解
 * - 单品「AI生成产品详情」被动拆多品与「AI批量新建」主动拆品共用同一套拆品数据结构与 UI
 * - 严格写库边界：仅写「产品名称」「产品概述」「产品详情」（+ 产品分类），并将首张关联配图写入系统「产品图片」（选项 B），不碰属性模板动态字段
 * - 样板试跑定调 + AST 三档排版样式 0 成本秒切 + 后台异步队列 + 独立任务箱速审发布
 */

import {
  SAMPLE_PRODUCT_IMAGES,
  SITE_PROFILE_ARCHIVE,
  detailRichTextLength,
  getProducts,
  publishProductRecord,
  toEditorProduct,
} from "./productStore";
import {
  detectMultiProducts,
  extractExistingImages,
  extractProductFields,
  generateProductDetail,
  refineWholeDraft,
  rerenderDetailLayout,
} from "./pdpGenerator";

const BATCH_STORAGE_KEY = "growth-pdp-draft-pool-v3";
const LEGACY_STORAGE_KEY = "growth-pdp-batch-tasks-v2";

function svgThumb(title, subtitle, accent = "#2563eb") {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="520" height="250" viewBox="0 0 520 250">
      <rect width="520" height="250" fill="#f8fafc"/>
      <rect x="18" y="18" width="484" height="214" rx="8" fill="#ffffff" stroke="#cbd5e1"/>
      <rect x="36" y="42" width="120" height="120" rx="10" fill="${accent}" fill-opacity="0.1" stroke="${accent}" stroke-width="2"/>
      <circle cx="96" cy="102" r="28" fill="${accent}" fill-opacity="0.2" stroke="${accent}" stroke-width="2"/>
      <path d="M84 102h24M96 90v24" stroke="${accent}" stroke-width="2.5" stroke-linecap="round"/>
      <text x="178" y="88" font-size="16" font-weight="600" fill="#0f172a" font-family="sans-serif">${title}</text>
      <text x="178" y="116" font-size="12" fill="#64748b" font-family="sans-serif">${subtitle}</text>
      <text x="178" y="148" font-size="11" fill="${accent}" font-family="sans-serif">已识别产品配图</text>
    </svg>
  `.trim();
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export const BATCH_SHARED_DEMO_TEXT =
  "本批全系产品采用自动化冷镦/机加工生产线制造，出厂执行批次尺寸与表面防腐抽检，可随货提供材质化验单与检验记录；常规规格常备现货，48 小时至 3 个工作日内安排直发，支持托盘缠膜防潮包装与非标来图定制，质保 24 个月。";

/** 将单个拆品项的多段提取字段规范化为统一的“提取事实要点”纯文本（用于生成概述与详情，不写属性模板） */
export function composeFactsText(item = {}) {
  if (typeof item.factsText === "string" && item.factsText.trim()) {
    return item.factsText.trim();
  }
  const parts = [];
  if (item.specs?.trim()) parts.push(item.specs.trim());
  if (item.highlightsAndScenes?.trim()) parts.push(`优势与场景：${item.highlightsAndScenes.trim()}`);
  if (item.serviceAndDelivery?.trim()) parts.push(`商务交付：${item.serviceAndDelivery.trim()}`);
  return parts.join("\n");
}

function normalizeSplitItem(raw, idx = 0) {
  const images = Array.isArray(raw.images) ? raw.images.map((img) => ({ ...img })) : [];
  const conflicts = Array.isArray(raw.conflicts) ? raw.conflicts.map((c) => ({ ...c, options: [...(c.options || [])] })) : [];
  const sources = Array.isArray(raw.sources) ? [...raw.sources] : raw.sourceNote ? [raw.sourceNote] : [];
  const factsText = composeFactsText(raw);
  return {
    id: raw.id || `split-${Date.now()}-${idx}`,
    title: String(raw.title || `未命名产品 ${idx + 1}`).trim(),
    categoryName: raw.categoryName || "产品中心",
    industry: raw.industry || "",
    factsText,
    specs: raw.specs || "",
    highlightsAndScenes: raw.highlightsAndScenes || "",
    serviceAndDelivery: raw.serviceAndDelivery || "",
    images,
    sources,
    conflicts,
    rawSlice: raw.rawSlice || factsText,
  };
}

/** 统一多源混传演示预设（覆盖场景 1 冷启动混传 / 场景 4 同系列多规格 / 场景 5 展会新品包） */
export const BATCH_MULTI_SOURCE_PRESETS = {
  mixed_cold_start: {
    id: "mixed_cold_start",
    label: "冷启动混传（Excel+PDF+图）",
    description: "同时导入报价表、产品画册与 6 张实拍图，演示跨文件融合、字段冲突消解与未匹配图片归属",
    sourceFiles: [
      { id: "sf-1", name: "2026新品型号报价表.xlsx", kind: "excel" },
      { id: "sf-2", name: "越通工业紧固件与阀门画册.pdf", kind: "doc" },
      { id: "sf-3", name: "M10x40_304外六角实拍.jpg", kind: "image" },
      { id: "sf-4", name: "RVHX-100_闸阀外观.jpg", kind: "image" },
      { id: "sf-5", name: "M12_尼龙锁紧螺母细节.jpg", kind: "image" },
      { id: "sf-6", name: "IMG_0821.jpg", kind: "image" },
      { id: "sf-7", name: "IMG_0822_包装出库.jpg", kind: "image" },
    ],
    sharedText:
      "从《越通工业紧固件与阀门画册.pdf》识别的全批共用政策：全系产品出厂执行批次检验与材质溯源，支持防潮托盘/木箱包装与非标来图定制。",
    unassignedImages: [
      {
        id: "un-img-1",
        name: "IMG_0821.jpg",
        url: SAMPLE_PRODUCT_IMAGES.anchorBoltPhoto,
        caption: "未命名现场实拍图（锚栓/地脚结构）",
        reason: "文件名无型号标识，建议手动指定归属产品",
      },
      {
        id: "un-img-2",
        name: "IMG_0822_包装出库.jpg",
        url: svgThumb("防潮木箱与托盘发货", "全系通用包装与质检出库实拍", "#0f766e"),
        caption: "出口防潮木箱与托盘包装发货实拍",
        reason: "识别为通用包装图，可设为全批共用图",
      },
    ],
    items: [
      {
        id: "mix-1",
        title: "304不锈钢外六角螺栓 M10×40",
        categoryName: "紧固件 > 螺栓",
        industry: "紧固件",
        specs: "材质：304奥氏体不锈钢\n规格：M10×40（全牙）\n执行标准：GB/T 5783 / DIN 933\n盐雾测试：中性盐雾 ≥ 96h\n起订量：1000 件",
        highlightsAndScenes: "户外光伏支架、潮湿厂房钢结构固定，防锈耐腐蚀、螺纹咬合顺畅。",
        serviceAndDelivery: "内盒 200 件 / 外箱 1000 件，现货 48 小时内发运。",
        images: [
          {
            id: "mix-img-1",
            name: "M10x40_304外六角实拍.jpg",
            url: SAMPLE_PRODUCT_IMAGES.hexBoltPhoto,
            caption: "304不锈钢外六角螺栓 M10×40 实物结构",
          },
        ],
        sources: ["报价表#1", "画册P04", "1张实拍图"],
        conflicts: [],
      },
      {
        id: "mix-2",
        title: "弹性座封闸阀 DN100（RVHX-100）",
        categoryName: "产品中心",
        industry: "阀门与流体控制",
        specs: "公称通径：DN100\n公称压力：PN16（1.6 MPa）\n阀体材质：球墨铸铁 QT450-10\n密封形式：EPDM 橡胶全包覆闸板\n适用温度：0℃～80℃",
        highlightsAndScenes: "平底流道不积杂、弹性软密封零泄漏，适用于市政给排水主管网与二次供水泵房。",
        serviceAndDelivery: "质保：12 个月；发货周期：常规 5 个工作日内发运。",
        images: [
          {
            id: "mix-img-2",
            name: "RVHX-100_闸阀外观.jpg",
            url: svgThumb("弹性座封闸阀 DN100", "QT450-10 阀体 · PN16 市政给排水", "#2563eb"),
            caption: "弹性座封闸阀 DN100 法兰外观与结构",
          },
        ],
        sources: ["报价表#2", "画册P11", "1张实拍图"],
        conflicts: [
          {
            id: "cf-mix-2-warranty",
            field: "质保与交期",
            selectedIndex: 0,
            resolved: false,
            options: [
              { source: "2026新品型号报价表.xlsx（默认优先）", value: "质保：12 个月；发货周期：常规 5 个工作日内发运。" },
              { source: "越通工业紧固件与阀门画册.pdf P11", value: "质保：24 个月；发货周期：常规现货 3 个工作日内发货。" },
            ],
          },
        ],
      },
      {
        id: "mix-3",
        title: "高强度尼龙锁紧螺母 M12",
        categoryName: "紧固件 > 螺母",
        industry: "紧固件",
        specs: "规格：M12\n强度等级：8 级碳钢 + 尼龙防松嵌件\n表面处理：环保蓝白镀锌",
        highlightsAndScenes: "耐振动防松脱，用于工程机械底盘、振动筛及自动化设备机架连接。",
        serviceAndDelivery: "常规现货 3 个工作日内发货。",
        images: [
          {
            id: "mix-img-3",
            name: "M12_尼龙锁紧螺母细节.jpg",
            url: SAMPLE_PRODUCT_IMAGES.flangeNutPhoto,
            caption: "高强度尼龙锁紧螺母 M12 细节实拍",
          },
        ],
        sources: ["报价表#3", "画册P18", "1张实拍图"],
        conflicts: [],
      },
      {
        id: "mix-4",
        title: "重型双头地脚螺栓 M24×600",
        categoryName: "紧固件 > 螺栓",
        industry: "紧固件",
        specs: "公称直径：M24\n总长：600 mm\n表面工艺：热浸镀锌",
        highlightsAndScenes: "大型设备基础预埋、钢结构厂房柱脚锚固。",
        serviceAndDelivery: "支持按工程图纸排产交付。",
        images: [],
        sources: ["报价表#4", "画册P22"],
        conflicts: [],
      },
    ],
  },

  same_series_sku: {
    id: "same_series_sku",
    label: "同系列报价表+工艺说明",
    description: "Excel 同系列 4 规格 + Word 共用工艺说明，配合批次防同质化规划避免千品一面",
    sourceFiles: [
      { id: "sf-sku-1", name: "外六角系列规格报价表.xlsx", kind: "excel" },
      { id: "sf-sku-2", name: "紧固件冷镦工艺与质检说明.docx", kind: "doc" },
      { id: "sf-sku-3", name: "外六角系列实拍.jpg", kind: "image" },
    ],
    sharedText: BATCH_SHARED_DEMO_TEXT,
    unassignedImages: [],
    items: [
      {
        id: "sku-1",
        title: "8.8级外六角螺栓 M6×20",
        categoryName: "紧固件 > 螺栓",
        industry: "紧固件",
        specs: "强度等级：8.8 级碳钢\n表面工艺：环保蓝白镀锌\n执行标准：GB/T 5783\n起订量：2000 件",
        highlightsAndScenes: "精密机箱、钣金机柜与轻载自动化设备装配。",
        serviceAndDelivery: "现货 48 小时内发运。",
        images: [
          { id: "sku-img-1", name: "M6x20_外六角.jpg", url: SAMPLE_PRODUCT_IMAGES.hexBoltPhoto, caption: "8.8级外六角螺栓 M6×20" },
        ],
        sources: ["报价表#1", "工艺说明.docx", "1张图"],
        conflicts: [],
      },
      {
        id: "sku-2",
        title: "8.8级外六角螺栓 M12×50",
        categoryName: "紧固件 > 螺栓",
        industry: "紧固件",
        specs: "强度等级：8.8 级中碳合金钢\n表面工艺：热浸镀锌\n起订量：1000 件",
        highlightsAndScenes: "工业钢结构支架、户外管廊与重型设备框架连接。",
        serviceAndDelivery: "常规 3 个工作日内发货。",
        images: [
          { id: "sku-img-2", name: "M12x50_热镀锌.jpg", url: SAMPLE_PRODUCT_IMAGES.hexBoltPhoto, caption: "8.8级外六角螺栓 M12×50" },
        ],
        sources: ["报价表#2", "工艺说明.docx", "1张图"],
        conflicts: [],
      },
      {
        id: "sku-3",
        title: "10.9级高强外六角螺栓 M16×80",
        categoryName: "紧固件 > 螺栓",
        industry: "紧固件",
        specs: "强度等级：10.9 级合金钢（调质）\n表面工艺：达克罗防腐\n起订量：500 件",
        highlightsAndScenes: "风电塔筒附件、工程机械重承载节点及桥梁钢结构紧固。",
        serviceAndDelivery: "随货附批次力学性能检验报告。",
        images: [
          { id: "sku-img-3", name: "M16x80_达克罗.jpg", url: SAMPLE_PRODUCT_IMAGES.hexBoltPhoto, caption: "10.9级高强外六角螺栓 M16×80" },
        ],
        sources: ["报价表#3", "工艺说明.docx", "1张图"],
        conflicts: [],
      },
      {
        id: "sku-4",
        title: "316不锈钢外六角螺栓 M20×100",
        categoryName: "紧固件 > 螺栓",
        industry: "紧固件",
        specs: "材质：316 耐酸碱不锈钢\n执行标准：DIN 933\n起订量：200 件",
        highlightsAndScenes: "沿海高盐雾港口设施与化工车间管道支架。",
        serviceAndDelivery: "支持按项目排产。",
        images: [],
        sources: ["报价表#4", "工艺说明.docx"],
        conflicts: [],
      },
    ],
  },

  expo_pack: {
    id: "expo_pack",
    label: "展会新品资料包",
    description: "展会主推新品 PPT + 现场实拍照片混合导入，快速集中上线官网",
    sourceFiles: [
      { id: "sf-ex-1", name: "2026工博会新品发布介绍.pptx", kind: "doc" },
      { id: "sf-ex-2", name: "M8x35内六角_现场实拍.jpg", kind: "image" },
      { id: "sf-ex-3", name: "M12x100膨胀锚栓_剖面.jpg", kind: "image" },
      { id: "sf-ex-4", name: "法兰螺母_细节.jpg", kind: "image" },
    ],
    sharedText: "2026 工博会主推新品系列：支持展会客户免费申请常规规格样品包，48 小时内响应工程选型。",
    unassignedImages: [],
    items: [
      {
        id: "exp-1",
        title: "12.9级内六角圆柱头螺钉 M8×35",
        categoryName: "紧固件 > 螺栓",
        industry: "紧固件",
        specs: "规格：M8×35\n强度等级：12.9 级合金钢\n表面处理：发黑防锈",
        highlightsAndScenes: "模具装配、精密机床与空间受限沉头安装工位。",
        serviceAndDelivery: "支持常规寄样测试，现货 48 小时发货。",
        images: [
          { id: "exp-img-1", name: "M8x35内六角_现场实拍.jpg", url: svgThumb("内六角圆柱头螺钉 M8×35", "12.9级发黑 · 精密模具与机床装配", "#0f766e"), caption: "内六角圆柱头螺钉 M8×35 实物图" },
        ],
        sources: ["工博会PPT P03", "1张实拍图"],
        conflicts: [],
      },
      {
        id: "exp-2",
        title: "304不锈钢内膨胀锚栓 M12×100",
        categoryName: "紧固件 > 螺栓",
        industry: "紧固件",
        specs: "材质：304 不锈钢\n规格：M12×100\n结构：套管式内膨胀",
        highlightsAndScenes: "户外幕墙龙骨与潮湿环境混凝土基体锚固。",
        serviceAndDelivery: "常规 3 个工作日内发货，支持抗拉拔抽检报告。",
        images: [
          { id: "exp-img-2", name: "M12x100膨胀锚栓_剖面.jpg", url: SAMPLE_PRODUCT_IMAGES.anchorBoltPhoto, caption: "304不锈钢内膨胀锚栓 M12×100 结构剖面" },
        ],
        sources: ["工博会PPT P06", "1张实拍图"],
        conflicts: [],
      },
      {
        id: "exp-3",
        title: "防松锯齿法兰螺母 M10",
        categoryName: "紧固件 > 螺母",
        industry: "紧固件",
        specs: "规格：M10\n结构：一体式带齿法兰面\n表面：环保镀锌",
        highlightsAndScenes: "振动机械与钣金外壳免垫片快速防松紧固。",
        serviceAndDelivery: "常备现货，支持 1000 件起批。",
        images: [
          { id: "exp-img-3", name: "法兰螺母_细节.jpg", url: SAMPLE_PRODUCT_IMAGES.flangeNutPhoto, caption: "防松锯齿法兰螺母 M10 齿面细节" },
        ],
        sources: ["工博会PPT P09", "1张实拍图"],
        conflicts: [],
      },
    ],
  },
};

export function getPresetSplitBundle(presetKey) {
  const preset = BATCH_MULTI_SOURCE_PRESETS[presetKey];
  if (!preset) return null;
  return {
    presetId: preset.id,
    label: preset.label,
    sourceFiles: preset.sourceFiles.map((f) => ({ ...f })),
    sharedText: preset.sharedText || "",
    unassignedImages: (preset.unassignedImages || []).map((img) => ({ ...img })),
    items: preset.items.map((it, idx) => normalizeSplitItem(it, idx)),
  };
}

/** 型号与规格 token 归一化，用于跨源产品聚类与图片文件名匹配 */
function extractMatchTokens(text = "") {
  const normalized = String(text || "")
    .toUpperCase()
    .replace(/[×*＊]/g, "X")
    .replace(/[（()）【】\[\]]/g, " ");
  const tokens = new Set();
  const codeMatches = normalized.match(/(?:M\d+(?:X\d+)?|DN\d+|PN\d+|[A-Z]{2,6}[-_]?\d{2,5})/g) || [];
  codeMatches.forEach((t) => tokens.add(t));
  const cnKeywords = String(text || "").match(/(?:外六角螺栓|内六角|膨胀锚栓|地脚螺栓|锁紧螺母|法兰螺母|闸阀|球阀|蝶阀|搅拌机|轮胎)/g) || [];
  cnKeywords.forEach((k) => tokens.add(k));
  return [...tokens];
}

function classifyFileKind(file) {
  const name = String(file?.name || "").toLowerCase();
  if (file?.type?.startsWith("image/") || /\.(png|jpe?g|webp|gif|svg|bmp)$/.test(name)) return "image";
  if (/\.(xlsx|xls|csv|tsv)$/.test(name)) return "excel";
  return "doc";
}

function inferCategory(title = "") {
  if (/螺母|垫圈/.test(title)) return "紧固件 > 螺母";
  if (/螺栓|螺钉|锚栓/.test(title)) return "紧固件 > 螺栓";
  if (/搅拌|饲料/.test(title)) return "产品中心 > 饲料机械";
  if (/轮胎/.test(title)) return "产品中心 > 农机轮胎";
  return "产品中心";
}

function inferIndustrySimple(title = "") {
  if (/螺栓|螺母|螺钉|锚栓|垫圈/.test(title)) return "紧固件";
  if (/闸阀|球阀|蝶阀|阀门|水泵/.test(title)) return "阀门与流体控制";
  if (/搅拌|饲料/.test(title)) return "饲料加工机械";
  if (/轮胎/.test(title)) return "轮胎制造";
  return "通用工业品";
}

/** 检测两段文本中的关键事实冲突（质保 / 交期 / 压力 / 材质等） */
function detectFactConflicts(baseText, incomingText, baseSource, incomingSource) {
  const patterns = [
    { field: "质保期限", regex: /质保[：:\s]*(\d+\s*(?:个月|年))/i },
    { field: "发货周期", regex: /(\d+\s*(?:小时|个?工作日|天)内发[出货运])/i },
    { field: "公称压力", regex: /(PN\d+(?:\.\d+)?)/i },
    { field: "起订量", regex: /(?:起订量|MOQ)[：:\s]*(\d+\s*[件套台个只]?)/i },
  ];
  const conflicts = [];
  patterns.forEach(({ field, regex }) => {
    const m1 = String(baseText || "").match(regex);
    const m2 = String(incomingText || "").match(regex);
    if (m1 && m2 && m1[1].replace(/\s+/g, "") !== m2[1].replace(/\s+/g, "")) {
      conflicts.push({
        id: `cf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        field,
        selectedIndex: 0,
        resolved: false,
        options: [
          { source: `${baseSource}（默认优先）`, value: `${field}：${m1[1]}` },
          { source: incomingSource, value: `${field}：${m2[1]}` },
        ],
      });
    }
  });
  return conflicts;
}

/**
 * 统一多源混传解析引擎：支持一次混合上传 Excel/CSV + PDF/Word/PPT/TXT + 多张实拍图 + 补充文本
 * 完成分类型解析 → 主键聚类融合 → 跨源冲突检出 → 图片精准匹配（匹配不上进入未匹配图片池）
 */
export function parseMixedBatchSources({ files = [], textContents = {}, rawText = "" } = {}) {
  const excelFiles = [];
  const docFiles = [];
  const imageFiles = [];

  (files || []).forEach((file, idx) => {
    const kind = classifyFileKind(file);
    const entry = { id: file.id || `file-${Date.now()}-${idx}`, name: file.name, kind, file };
    if (kind === "excel") excelFiles.push(entry);
    else if (kind === "image") imageFiles.push(entry);
    else docFiles.push(entry);
  });

  const skeletonItems = [];
  const docCandidates = [];
  const sharedNotes = [];

  // 1. 解析表格类文本（CSV/TSV 或剪贴板表格行）作为主键骨架
  const parseTableText = (content, sourceName) => {
    const lines = String(content || "")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) return false;
    const sep = lines[0].includes("\t") ? "\t" : lines[0].includes(",") ? "," : "";
    if (!sep) return false;
    const headers = lines[0].split(sep).map((s) => s.trim());
    if (headers.length < 2) return false;

    lines.slice(1, 31).forEach((line, idx) => {
      const cols = line.split(sep).map((s) => s.trim());
      const title = cols[0] || `表格产品 #${idx + 1}`;
      const specPairs = headers
        .slice(1)
        .map((h, i) => (cols[i + 1] ? `${h || `参数${i + 1}`}：${cols[i + 1]}` : ""))
        .filter(Boolean);
      skeletonItems.push(
        normalizeSplitItem(
          {
            id: `tbl-${Date.now()}-${idx}`,
            title,
            categoryName: inferCategory(title),
            industry: inferIndustrySimple(title),
            specs: specPairs.join("\n"),
            sources: [`${sourceName}#${idx + 1}`],
          },
          idx,
        ),
      );
    });
    return true;
  };

  excelFiles.forEach((ef) => {
    const txt = textContents[ef.name] || "";
    if (txt) parseTableText(txt, ef.name);
  });

  // 2. 解析文档类文本与粘贴的原始文本
  const parseDocText = (content, sourceName) => {
    const trimmed = String(content || "").trim();
    if (!trimmed) return;
    // 先检测是不是直接粘贴的表格
    if (skeletonItems.length === 0 && parseTableText(trimmed, sourceName)) return;

    const multi = detectMultiProducts(trimmed);
    if (multi.isMultiProduct && multi.products.length >= 2) {
      multi.products.forEach((entry, idx) => {
        const ext = extractProductFields(entry.rawSlice);
        docCandidates.push(
          normalizeSplitItem(
            {
              id: `doc-${Date.now()}-${idx}`,
              title: ext.productName || entry.title,
              categoryName: ext.categoryName || inferCategory(entry.title),
              industry: inferIndustrySimple(entry.title),
              specs: ext.specs || "",
              highlightsAndScenes: ext.highlightsAndScenes || "",
              serviceAndDelivery: ext.serviceAndDelivery || "",
              factsText: entry.rawSlice,
              sources: [`${sourceName}#${idx + 1}`],
              rawSlice: entry.rawSlice,
            },
            idx,
          ),
        );
      });
    } else if (skeletonItems.length > 0) {
      // 已有表格骨架且文档未拆出多品，则视为全批共用工艺/交付说明
      sharedNotes.push(`来自 ${sourceName}：${trimmed.slice(0, 400)}`);
    } else {
      const ext = extractProductFields(trimmed);
      docCandidates.push(
        normalizeSplitItem(
          {
            id: `doc-single-${Date.now()}`,
            title: ext.productName || trimmed.slice(0, 24),
            categoryName: ext.categoryName || inferCategory(trimmed),
            industry: inferIndustrySimple(trimmed),
            specs: ext.specs || "",
            highlightsAndScenes: ext.highlightsAndScenes || "",
            serviceAndDelivery: ext.serviceAndDelivery || "",
            factsText: trimmed,
            sources: [sourceName],
            rawSlice: trimmed,
          },
          0,
        ),
      );
    }
  };

  docFiles.forEach((df) => {
    const txt = textContents[df.name] || "";
    if (txt) parseDocText(txt, df.name);
  });
  if (rawText && rawText.trim()) {
    parseDocText(rawText.trim(), "粘贴素材");
  }

  // 3. 跨源聚类融合：把 docCandidates 往表格骨架上归并，检测跨源冲突
  let mergedItems = [...skeletonItems];
  docCandidates.forEach((cand) => {
    const candTokens = extractMatchTokens(`${cand.title} ${cand.factsText}`);
    const matchTarget = mergedItems.find((sk) => {
      const skTokens = extractMatchTokens(`${sk.title} ${sk.factsText}`);
      if (sk.title === cand.title || sk.title.includes(cand.title) || cand.title.includes(sk.title)) return true;
      return candTokens.length > 0 && candTokens.some((t) => skTokens.includes(t));
    });

    if (matchTarget) {
      const newConflicts = detectFactConflicts(
        matchTarget.factsText,
        cand.factsText,
        matchTarget.sources[0] || "主表",
        cand.sources[0] || "补充文档",
      );
      matchTarget.factsText = [matchTarget.factsText, cand.factsText].filter(Boolean).join("\n");
      matchTarget.specs = [matchTarget.specs, cand.specs].filter(Boolean).join("\n");
      matchTarget.highlightsAndScenes = [matchTarget.highlightsAndScenes, cand.highlightsAndScenes].filter(Boolean).join("；");
      matchTarget.serviceAndDelivery = [matchTarget.serviceAndDelivery, cand.serviceAndDelivery].filter(Boolean).join("；");
      matchTarget.sources = [...new Set([...matchTarget.sources, ...cand.sources])];
      matchTarget.conflicts = [...(matchTarget.conflicts || []), ...newConflicts];
    } else {
      mergedItems.push(cand);
    }
  });

  // 4. 若用户上传了浏览器无法直接解析的真实二进制文件（如 .xlsx / .pdf / .docx / .pptx），按文件组合兜底为贴合文件名的真实演示拆品
  if (mergedItems.length === 0 && (excelFiles.length > 0 || docFiles.length > 0)) {
    const presetKey =
      excelFiles.length > 0 && docFiles.length > 0
        ? "mixed_cold_start"
        : excelFiles.length > 0
          ? "same_series_sku"
          : "expo_pack";
    const bundle = getPresetSplitBundle(presetKey);
    const excelLabel = excelFiles[0]?.name || "";
    const docLabel = docFiles[0]?.name || "";
    mergedItems = bundle.items.map((it, idx) => ({
      ...it,
      id: `bin-${Date.now()}-${idx}`,
      sources: [
        ...(excelLabel ? [`${excelLabel}#${idx + 1}`] : []),
        ...(docLabel ? [`${docLabel}`] : []),
      ],
    }));
    if (bundle.sharedText) sharedNotes.push(bundle.sharedText);
  }

  // 5. 图片挂载与聚类（已有产品骨架时精准匹配，未命中归入「未匹配图片池」；纯图片模式按文件名前缀聚类）
  const unassignedImages = [];
  const uploadedImageObjs = imageFiles.map((entry, idx) => ({
    id: `up-img-${Date.now()}-${idx}`,
    name: entry.name,
    url: entry.file instanceof File ? URL.createObjectURL(entry.file) : entry.file?.url || SAMPLE_PRODUCT_IMAGES.hexBoltPhoto,
    caption: entry.name.replace(/\.[^.]+$/, ""),
  }));

  if (mergedItems.length > 0 && uploadedImageObjs.length > 0) {
    uploadedImageObjs.forEach((imgObj) => {
      const imgTokens = extractMatchTokens(imgObj.name);
      const isGenericName = /^(img|dsc|pxl|photo|image|微信图片|screenshot|未命名)[_\-\s\d]*$/i.test(
        imgObj.name.replace(/\.[^.]+$/, ""),
      );
      const matched =
        !isGenericName &&
        mergedItems.find((item) => {
          const itemTokens = extractMatchTokens(`${item.title} ${item.factsText}`);
          if (imgTokens.some((t) => itemTokens.includes(t))) return true;
          const cleanImg = imgObj.name.replace(/\.[^.]+$/, "").replace(/[_-]?(正面|背面|侧面|细节|尺寸|参数|实拍|主图|\d+)$/i, "");
          return cleanImg.length >= 2 && item.title.includes(cleanImg);
        });

      if (matched) {
        matched.images = [...(matched.images || []), imgObj];
        matched.sources = [...new Set([...(matched.sources || []), "关联实拍图"])];
      } else {
        unassignedImages.push({
          ...imgObj,
          reason: isGenericName ? "文件名无产品标识，请手动归属" : "未自动命中产品型号，请手动归属",
        });
      }
    });
  } else if (mergedItems.length === 0 && uploadedImageObjs.length > 0) {
    // 纯多图上传：按去后缀后的文件名前缀自动聚类为多个产品
    const groups = new Map();
    uploadedImageObjs.forEach((imgObj, idx) => {
      const base =
        imgObj.name
          .replace(/\.[^.]+$/, "")
          .replace(/[_-]?(正面|背面|侧面|细节|尺寸|参数|实拍|主图|\d+)$/i, "")
          .trim() || `未命名产品_${idx + 1}`;
      if (!groups.has(base)) groups.set(base, []);
      groups.get(base).push(imgObj);
    });
    mergedItems = [...groups.entries()].slice(0, 20).map(([title, imgs], idx) =>
      normalizeSplitItem(
        {
          id: `img-grp-${Date.now()}-${idx}`,
          title,
          categoryName: inferCategory(title),
          industry: inferIndustrySimple(title),
          factsText: `由 ${imgs.length} 张产品实拍图聚合识别（建议按需补充关键规格参数后写入详情）`,
          images: imgs,
          sources: [`${imgs.length}张图片聚类`],
        },
        idx,
      ),
    );
  }

  return {
    items: mergedItems,
    unassignedImages,
    sharedText: sharedNotes.join("\n"),
    sourceFiles: [...excelFiles, ...docFiles, ...imageFiles].map((f) => ({
      id: f.id,
      name: f.name,
      kind: f.kind,
    })),
  };
}

/** 给单品「AI生成产品详情」被动拆多品调用：产出与批量新建 100% 同构的拆品数据 */
export function buildSplitBundleFromSingleInput({ rawText = "", uploadedFileName = "", uploadedImages = [] } = {}) {
  const multi = detectMultiProducts(rawText);
  if (!multi.isMultiProduct || multi.products.length < 2) {
    return { isMultiProduct: false, items: [], unassignedImages: [], sharedText: "", sourceFiles: [] };
  }
  const sourceBase = uploadedFileName || "粘贴素材";
  const items = multi.products.map((entry, idx) => {
    const ext = extractProductFields(entry.rawSlice);
    return normalizeSplitItem(
      {
        id: entry.id || `sp-${Date.now()}-${idx}`,
        title: ext.productName || entry.title,
        categoryName: ext.categoryName || inferCategory(entry.title),
        industry: inferIndustrySimple(entry.title),
        specs: ext.specs || "",
        highlightsAndScenes: ext.highlightsAndScenes || "",
        serviceAndDelivery: ext.serviceAndDelivery || "",
        factsText: entry.rawSlice,
        images: [],
        sources: [`${sourceBase}#${idx + 1}`],
        rawSlice: entry.rawSlice,
      },
      idx,
    );
  });

  const unassignedImages = [];
  (uploadedImages || []).forEach((img) => {
    const imgTokens = extractMatchTokens(img.name || img.caption || "");
    const matched = items.find((it) => {
      const itTokens = extractMatchTokens(`${it.title} ${it.factsText}`);
      return imgTokens.length > 0 && imgTokens.some((t) => itTokens.includes(t));
    });
    if (matched) {
      matched.images.push({ ...img });
      matched.sources = [...new Set([...matched.sources, "已传图片"])];
    } else {
      unassignedImages.push({
        ...img,
        reason: "未自动匹配到单一产品，可在下方指定归属",
      });
    }
  });

  return {
    isMultiProduct: true,
    items,
    unassignedImages,
    sharedText: "",
    sourceFiles: uploadedFileName ? [{ id: "single-doc", name: uploadedFileName, kind: "doc" }] : [],
  };
}

/** 拆品确认清单：合并多个被误拆为多行的候选产品为 1 个产品 */
export function mergeParsedItems(items = [], idsToMerge = []) {
  if (!Array.isArray(idsToMerge) || idsToMerge.length < 2) return items;
  const pickSet = new Set(idsToMerge);
  const targets = items.filter((it) => pickSet.has(it.id));
  if (targets.length < 2) return items;

  const [primary, ...rest] = targets;
  const merged = {
    ...primary,
    factsText: [primary.factsText, ...rest.map((r) => r.factsText)].filter(Boolean).join("\n"),
    specs: [primary.specs, ...rest.map((r) => r.specs)].filter(Boolean).join("\n"),
    highlightsAndScenes: [primary.highlightsAndScenes, ...rest.map((r) => r.highlightsAndScenes)].filter(Boolean).join("；"),
    serviceAndDelivery: [primary.serviceAndDelivery, ...rest.map((r) => r.serviceAndDelivery)].filter(Boolean).join("；"),
    images: [...(primary.images || []), ...rest.flatMap((r) => r.images || [])],
    sources: [...new Set([...(primary.sources || []), ...rest.flatMap((r) => r.sources || [])])],
    conflicts: [...(primary.conflicts || []), ...rest.flatMap((r) => r.conflicts || [])],
  };

  let inserted = false;
  return items.reduce((acc, it) => {
    if (pickSet.has(it.id)) {
      if (!inserted) {
        acc.push(merged);
        inserted = true;
      }
      return acc;
    }
    acc.push(it);
    return acc;
  }, []);
}

/** 在拆品项上采纳冲突的某一来源选项，并同步更新 factsText 与交付字段 */
export function resolveConflictOnItem(item, conflictId, choiceIndex) {
  const conflicts = (item.conflicts || []).map((cf) => {
    if (cf.id !== conflictId) return cf;
    return { ...cf, selectedIndex: choiceIndex, resolved: true };
  });
  const targetCf = conflicts.find((cf) => cf.id === conflictId);
  const chosenOption = targetCf?.options?.[choiceIndex];
  const otherOption = targetCf?.options?.[choiceIndex === 0 ? 1 : 0];

  let nextFacts = item.factsText || "";
  let nextDelivery = item.serviceAndDelivery || "";
  if (chosenOption?.value) {
    if (otherOption?.value && nextFacts.includes(otherOption.value)) {
      nextFacts = nextFacts.replace(otherOption.value, chosenOption.value);
    } else if (!nextFacts.includes(chosenOption.value)) {
      nextFacts = [nextFacts, chosenOption.value].filter(Boolean).join("\n");
    }
    if (/质保|发货|交期/.test(targetCf.field || "")) {
      nextDelivery = chosenOption.value;
    }
  }

  return {
    ...item,
    factsText: nextFacts,
    serviceAndDelivery: nextDelivery,
    conflicts,
  };
}

/** 批次防同质化规划：为同批产品分配差异化工况切入点与选型侧重，避免千品一面 */
const DIFF_ANGLES = [
  "侧重：钢结构与常规工程节点装配",
  "侧重：重承载与混凝土/基体锚固工况",
  "侧重：高频振动防松与设备机架稳定连接",
  "侧重：连续产线自动控料与工艺集成",
  "侧重：高载荷牵引与复杂野外作业耐久",
  "侧重：耐候防腐蚀与长期低维护成本",
  "侧重：标准化快装与备件集采替换",
];

export function planBatchDifferentiation(items) {
  return items.map((item, idx) => {
    const title = item.title || item.name || "";
    let focusAngle = DIFF_ANGLES[idx % DIFF_ANGLES.length];
    if (/膨胀|锚栓|地脚/.test(title)) focusAngle = "侧重：混凝土基体钻孔胀紧与抗拉拔选型";
    else if (/法兰|锁紧|螺母/.test(title)) focusAngle = "侧重：高频振动防松与免垫片快装场景";
    else if (/M6|M8/.test(title)) focusAngle = "侧重：中小尺寸机箱钣金与批量定扭装配";
    else if (/M12|M16|M20|M24/.test(title)) focusAngle = "侧重：大规格钢结构主节点与高强载荷校验";
    else if (/闸阀|阀/.test(title)) focusAngle = "侧重：管网零泄漏截断与压力等级核对";
    else if (/搅拌|饲料/.test(title)) focusAngle = "侧重：多通道精准配比与料线自动化对接";
    else if (/TM900|TM1000|轮胎/.test(title)) {
      focusAngle = idx % 2 === 0 ? "侧重：田间牵引抓地力与防压实土壤" : "侧重：高马力重牵引与长周期耐磨工况";
    }
    return { ...item, diffAngle: focusAngle };
  });
}

/** 构造单条结果的客观事实备注（不做主观“待优化/资料少”评判标签） */
function buildObjectiveFactNote({ mode, sourceItem, generated }) {
  const notes = [];
  if (mode === "optimize") {
    const keptImgs = generated?.keptImageCount || 0;
    if (keptImgs > 0) notes.push(`保留原图 ${keptImgs} 张`);
    if (generated?.attachmentCount > 0) notes.push(`参考 ${generated.attachmentCount} 份附件`);
    if (detailRichTextLength(sourceItem.editorProduct?.contentHtml || "") === 0) {
      notes.push("原详情为空，已按产品信息生成");
    }
  } else {
    const imgCount = (sourceItem.images || []).length;
    if (imgCount > 0) notes.push(`首图写入主图 · 共 ${imgCount} 张图`);
    const resolvedConflicts = (sourceItem.conflicts || []).filter((c) => c.resolved).length;
    if (resolvedConflicts > 0) notes.push(`已消解 ${resolvedConflicts} 项冲突`);
    if (!sourceItem.factsText?.trim()) notes.push("仅含标题，建议核对正文");
  }
  return notes.slice(0, 2).join(" · ") || "已按规范生成概述与详情";
}

/** 为单条批量任务生成详情（底层复用 AST + 三档样式解耦引擎） */
export function runSingleBatchItemGeneration(item, config) {
  const {
    mode = "optimize",
    strategy = "strict_fact",
    layoutStyle = "structured",
    themeColor = "#2563eb",
    keepImagesInPlain = true,
    enableWebSearch = false,
    enableDiffPlan = true,
    sharedMaterial = "",
    globalInstruction = "",
    siteProfileFields = SITE_PROFILE_ARCHIVE.fields.map((f) => ({ ...f, enabled: true })),
  } = config;

  const activeDiffAngle = enableDiffPlan ? item.diffAngle || "" : "";
  let generated;

  if (mode === "optimize" && item.editorProduct) {
    generated = generateProductDetail({
      mode: "optimize",
      product: item.editorProduct,
      productName: item.editorProduct.title,
      categoryName: item.editorProduct.categoryName,
      autoIndustry: true,
      existingSummary: item.editorProduct.summary,
      existingHtml: item.editorProduct.contentHtml,
      extraText: sharedMaterial,
      siteProfileFields,
      strategy,
      layoutStyle,
      themeColor,
      keepImagesInPlain,
      diffAngle: activeDiffAngle,
      enableWebSearch,
    });
  } else {
    const factsCombined = composeFactsText(item);
    const extractedFromFacts = extractProductFields(factsCombined);
    generated = generateProductDetail({
      mode: "create",
      productName: item.title,
      categoryName: item.categoryName || "产品中心",
      autoIndustry: true,
      extraText: [factsCombined, sharedMaterial].filter(Boolean).join("\n"),
      specs: item.specs || extractedFromFacts.specs || "",
      highlightsAndScenes: item.highlightsAndScenes || extractedFromFacts.highlightsAndScenes || "",
      serviceAndDelivery: item.serviceAndDelivery || extractedFromFacts.serviceAndDelivery || "",
      uploadedImages: item.images || [],
      siteProfileFields,
      strategy,
      layoutStyle,
      themeColor,
      keepImagesInPlain,
      diffAngle: activeDiffAngle,
      enableWebSearch,
    });
  }

  let finalHtml = generated.html;
  let finalSummary = generated.summary;
  let finalAst = generated.ast;
  let finalSuggested = generated.suggestedRefines || [];

  if (globalInstruction && globalInstruction.trim()) {
    const refined = refineWholeDraft({
      currentHtml: finalHtml,
      currentSummary: finalSummary,
      currentAst: finalAst,
      layoutStyle,
      themeColor,
      keepImagesInPlain,
      instruction: globalInstruction.trim(),
      productName: generated.title,
      usedInstructions: [],
    });
    finalHtml = refined.html;
    finalSummary = refined.summary;
    finalAst = refined.ast || finalAst;
    finalSuggested = refined.suggestedRefines || finalSuggested;
  }

  const factNote = buildObjectiveFactNote({ mode, sourceItem: item, generated });
  const origHtml = item.editorProduct?.contentHtml || "";
  const origWordCount = mode === "optimize" ? detailRichTextLength(origHtml) : 0;
  const newWordCount = detailRichTextLength(finalHtml);
  const origImageCount =
    mode === "optimize"
      ? extractExistingImages(origHtml).length
      : (item.images || []).length;
  const qualifiedCount = generated.keptQualifiedModules?.length || 0;
  const attachmentCount = generated.attachmentCount || 0;

  const v1 = {
    id: `v1-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    label: "V1",
    kind: "generate",
    instruction: mode === "optimize" ? "初次优化" : "首次生成",
    title: generated.title,
    summary: finalSummary,
    html: finalHtml,
    ast: finalAst,
    layoutStyle,
    themeColor,
    keepImagesInPlain,
    suggestedRefines: finalSuggested,
  };
  const initVersions =
    mode === "optimize"
      ? [
          {
            id: "v0",
            label: "V0",
            kind: "original",
            instruction: "原正文",
            title: item.editorProduct?.title || item.title,
            summary: item.editorProduct?.summary || "",
            html: origHtml,
            ast: null,
            layoutStyle,
            themeColor,
            keepImagesInPlain,
            suggestedRefines: [],
          },
          v1,
        ]
      : [v1];

  return {
    ...item,
    taskType: mode === "optimize" ? "optimize" : "create",
    status: "ready",
    errorMessage: "",
    draftTitle: generated.title,
    draftSummary: finalSummary,
    draftHtml: finalHtml,
    draftAst: finalAst,
    layoutStyle,
    themeColor,
    keepImagesInPlain,
    industryName: generated.industryName,
    suggestedRefines: finalSuggested,
    origWordCount,
    newWordCount,
    origImageCount,
    keptImageCount: generated.keptImageCount || origImageCount,
    qualifiedCount,
    attachmentCount,
    sourceUpdatedAt: item.editorProduct?.publishTime || item.sourceUpdatedAt || "",
    factNote,
    versions: initVersions,
    activeVersionId: v1.id,
    manualEdited: false,
    updatedAt: nowStamp(),
  };
}

/** 判断原产品是否含图片（供批量优化纯文字模式保留原图开关提示） */
export function countOriginalImagesInItems(items = []) {
  return items.reduce((sum, item) => {
    const html = item?.editorProduct?.contentHtml || item?.contentHtml || "";
    const inHtml = extractExistingImages(html).length;
    const inUploaded = Array.isArray(item?.images) ? item.images.length : 0;
    return sum + inHtml + inUploaded;
  }, 0);
}

// ===== 持久化全量产品草稿与任务箱（多批次累积 + 单品暂存 + 刷新不丢失） =====

function nowStamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function createEmptyState() {
  return {
    batches: [], // { id, taskType: 'create'|'optimize'|'single', label, createdAt, running, stopped, config }
    items: [], // 平铺持久化全部草稿项（支持新建与优化同池并存）
    latestBatchId: "",
  };
}

function normalizePoolState(parsed) {
  if (!parsed || typeof parsed !== "object") return createEmptyState();

  // 兼容迁移旧版单槽 activeBatch 结构
  if (parsed.activeBatch && !Array.isArray(parsed.items)) {
    const legacy = parsed.activeBatch;
    const taskType = legacy.mode === "optimize" ? "optimize" : "create";
    const batch = {
      id: legacy.id || `batch-${Date.now()}`,
      taskType,
      label: taskType === "optimize" ? `批量优化 ${legacy.items?.length || 0} 项` : `批量新建 ${legacy.items?.length || 0} 项`,
      createdAt: legacy.createdAt || nowStamp(),
      running: false,
      stopped: false,
      config: legacy.config || {},
    };
    const items = (legacy.items || []).map((it) => ({
      ...it,
      batchId: batch.id,
      taskType,
      status: it.status === "queued" || it.status === "running" ? "failed" : it.status,
      errorMessage: it.status === "queued" || it.status === "running" ? "上次运行中断" : it.errorMessage || "",
    }));
    return { batches: items.length ? [batch] : [], items, latestBatchId: batch.id };
  }

  const batches = Array.isArray(parsed.batches) ? parsed.batches : [];
  const items = Array.isArray(parsed.items) ? parsed.items : [];
  // 页面刷新后，把中断在队列里的 running/queued 恢复为 failed，可单条重试
  const recoveredItems = items.map((it) => {
    const taskType = it.taskType || (it.editorProduct ? "optimize" : "create");
    if (it.status === "queued" || it.status === "running") {
      return { ...it, taskType, status: "failed", errorMessage: "刷新中断" };
    }
    return { ...it, taskType };
  });
  const recoveredBatches = batches.map((b) => ({ ...b, running: false }));
  return {
    batches: recoveredBatches,
    items: recoveredItems,
    latestBatchId: parsed.latestBatchId || recoveredBatches[0]?.id || "",
  };
}

function readStoredBatch() {
  try {
    const raw = localStorage.getItem(BATCH_STORAGE_KEY);
    if (raw) return normalizePoolState(JSON.parse(raw));
    const legacyRaw = sessionStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacyRaw) return normalizePoolState(JSON.parse(legacyRaw));
  } catch {
    /* ignore */
  }
  return createEmptyState();
}

let batchState = readStoredBatch();
const batchListeners = new Set();
const activeBatchTimers = new Map(); // batchId -> timerId

function isCommittedStatus(status) {
  return status === "published" || status === "updated";
}

function cloneState(s) {
  return JSON.parse(JSON.stringify(s));
}

function safePersist(stateObj) {
  try {
    localStorage.setItem(BATCH_STORAGE_KEY, JSON.stringify(stateObj));
  } catch {
    // 若触发存储配额上限，剥离已归档项的 AST 缓存后重试
    try {
      const slim = {
        ...stateObj,
        items: (stateObj.items || []).map((it) =>
          isCommittedStatus(it.status) ? { ...it, draftAst: null, versions: [] } : it,
        ),
      };
      localStorage.setItem(BATCH_STORAGE_KEY, JSON.stringify(slim));
    } catch {
      /* ignore quota */
    }
  }
}

function pruneEmptyBatches(stateObj) {
  const usedIds = new Set((stateObj.items || []).map((it) => it.batchId));
  return {
    ...stateObj,
    batches: (stateObj.batches || []).filter((b) => usedIds.has(b.id)),
  };
}

function emitState() {
  batchState = pruneEmptyBatches(batchState);
  safePersist(batchState);
  const snap = cloneState(batchState);
  batchListeners.forEach((fn) => fn(snap));
}

export function getBatchState() {
  return cloneState(batchState);
}

export function subscribeBatchState(fn) {
  batchListeners.add(fn);
  return () => batchListeners.delete(fn);
}

/** 汇总产品草稿箱指标（供列表顶栏徽标与行级“优化稿待审”反显） */
export function getBatchBoxSummary(snapshot = batchState) {
  const items = snapshot?.items || [];
  const batches = snapshot?.batches || [];
  let pendingCount = 0;
  let createPendingCount = 0;
  let optimizePendingCount = 0;
  let runningCount = 0;
  let failedCount = 0;
  let committedCount = 0;
  const pendingOptimizeMap = new Map();

  items.forEach((it) => {
    if (it.status === "queued" || it.status === "running") {
      runningCount += 1;
    } else if (it.status === "failed") {
      failedCount += 1;
    } else if (it.status === "ready") {
      pendingCount += 1;
      if (it.taskType === "optimize") {
        optimizePendingCount += 1;
        if (it.bizId) pendingOptimizeMap.set(it.bizId, it);
      } else {
        createPendingCount += 1;
      }
    } else if (isCommittedStatus(it.status)) {
      committedCount += 1;
    }
  });

  const running = runningCount > 0 || batches.some((b) => b.running);
  return {
    hasItems: items.length > 0,
    total: items.length,
    pendingCount,
    createPendingCount,
    optimizePendingCount,
    runningCount,
    failedCount,
    committedCount,
    running,
    pendingOptimizeMap,
  };
}

export function stopBatchRunner(targetBatchId = "") {
  const batchIds = targetBatchId ? [targetBatchId] : [...activeBatchTimers.keys()];
  batchIds.forEach((bid) => {
    const tid = activeBatchTimers.get(bid);
    if (tid) {
      clearTimeout(tid);
      activeBatchTimers.delete(bid);
    }
  });

  const idSet = new Set(targetBatchId ? [targetBatchId] : batchState.batches.filter((b) => b.running).map((b) => b.id));
  if (!idSet.size) return;

  batchState = {
    ...batchState,
    batches: batchState.batches.map((b) => (idSet.has(b.id) ? { ...b, running: false, stopped: true } : b)),
    items: batchState.items.map((it) =>
      idSet.has(it.batchId) && (it.status === "queued" || it.status === "running")
        ? { ...it, status: "failed", errorMessage: "已暂停" }
        : it,
    ),
  };
  emitState();
}

function appendOrMergePoolItems({ batchId, taskType, incomingItems }) {
  const nextItems = [...batchState.items];
  const createdIds = [];

  // 倒序插入使新批次顺序保持自然且整体置顶
  [...incomingItems].reverse().forEach((incoming) => {
    const bizId = incoming.bizId || incoming.editorProduct?.bizId || "";
    if (taskType === "optimize" && bizId) {
      const existIdx = nextItems.findIndex(
        (it) => it.taskType === "optimize" && it.bizId === bizId && !isCommittedStatus(it.status),
      );
      if (existIdx >= 0) {
        const prev = nextItems[existIdx];
        const prevVersions = Array.isArray(prev.versions) ? prev.versions : [];
        let mergedVersions = incoming.versions || prevVersions;
        let nextActiveId = incoming.activeVersionId || prev.activeVersionId;

        // 若新条目已生成且旧条目也有草稿，将新稿追加为下一个 AI 版本保留历史
        if (incoming.status === "ready" && prev.status === "ready" && prev.draftHtml) {
          const aiCount = prevVersions.filter((v) => v.kind !== "original").length;
          const nextVer = {
            id: `v-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            label: aiCount === 0 ? "V1" : `V${aiCount + 1}`,
            kind: "generate",
            instruction: "重新优化",
            title: incoming.draftTitle || incoming.title,
            summary: incoming.draftSummary || "",
            html: incoming.draftHtml || "",
            ast: incoming.draftAst || null,
            layoutStyle: incoming.layoutStyle || "structured",
            themeColor: incoming.themeColor || "#2563eb",
            keepImagesInPlain: incoming.keepImagesInPlain !== false,
            suggestedRefines: incoming.suggestedRefines || [],
          };
          mergedVersions = [...prevVersions, nextVer];
          nextActiveId = nextVer.id;
        }

        const merged = {
          ...prev,
          ...incoming,
          id: prev.id,
          batchId,
          taskType: "optimize",
          versions: mergedVersions,
          activeVersionId: nextActiveId,
          updatedAt: nowStamp(),
        };
        nextItems.splice(existIdx, 1);
        nextItems.unshift(merged);
        createdIds.unshift(merged.id);
        return;
      }
    }

    const uid = `pdp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const normalized = {
      ...incoming,
      id: uid,
      batchId,
      taskType,
      createdAt: incoming.createdAt || nowStamp(),
      updatedAt: nowStamp(),
    };
    nextItems.unshift(normalized);
    createdIds.unshift(uid);
  });

  batchState = {
    ...batchState,
    items: nextItems,
  };
  return createdIds;
}

function scheduleBatchQueue(batchId) {
  const stepNext = () => {
    const batch = batchState.batches.find((b) => b.id === batchId);
    if (!batch || !batch.running || batch.stopped) {
      activeBatchTimers.delete(batchId);
      return;
    }

    const target = batchState.items.find((it) => it.batchId === batchId && it.status === "queued");
    if (!target) {
      activeBatchTimers.delete(batchId);
      batchState = {
        ...batchState,
        batches: batchState.batches.map((b) => (b.id === batchId ? { ...b, running: false } : b)),
      };
      emitState();
      return;
    }

    batchState = {
      ...batchState,
      items: batchState.items.map((it) => (it.id === target.id ? { ...it, status: "running", errorMessage: "" } : it)),
    };
    emitState();

    const tid = setTimeout(() => {
      const latestBatch = batchState.batches.find((b) => b.id === batchId);
      if (!latestBatch || !latestBatch.running || latestBatch.stopped) return;
      const liveTarget = batchState.items.find((it) => it.id === target.id);
      if (!liveTarget) {
        stepNext();
        return;
      }
      const finished = runSingleBatchItemGeneration(liveTarget, latestBatch.config);
      const prevVersions = Array.isArray(liveTarget.versions) ? liveTarget.versions : [];
      let finalVersions = finished.versions;
      let finalActiveId = finished.activeVersionId;
      if (prevVersions.length > 1) {
        const aiCount = prevVersions.filter((v) => v.kind !== "original").length;
        const latestVer = {
          ...(finished.versions[finished.versions.length - 1] || {}),
          id: `v-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          label: `V${aiCount + 1}`,
          instruction: "重新优化",
        };
        finalVersions = [...prevVersions, latestVer];
        finalActiveId = latestVer.id;
      }

      const nextItems = batchState.items.map((it) =>
        it.id === target.id
          ? {
              ...it,
              ...finished,
              id: it.id,
              batchId: it.batchId,
              versions: finalVersions,
              activeVersionId: finalActiveId,
            }
          : it,
      );
      const hasMore = nextItems.some((it) => it.batchId === batchId && it.status === "queued");

      batchState = {
        ...batchState,
        batches: batchState.batches.map((b) => (b.id === batchId ? { ...b, running: hasMore } : b)),
        items: nextItems,
      };
      emitState();

      if (hasMore) {
        stepNext();
      } else {
        activeBatchTimers.delete(batchId);
      }
    }, 380);

    activeBatchTimers.set(batchId, tid);
  };

  stepNext();
}

/** 写入样板并累加启动后台异步队列生成剩余条目（不覆盖旧草稿！） */
export function startBatchAsyncRun({ mode, config, items, batchLabel = "" }) {
  const taskType = mode === "optimize" ? "optimize" : "create";
  const batchId = `batch-${Date.now()}`;
  const planned = config.enableDiffPlan ? planBatchDifferentiation(items) : items;
  const normalizedItems = planned.map((item) => ({
    ...item,
    taskType,
    status: item.status === "ready" ? "ready" : "queued",
    errorMessage: "",
  }));

  const hasQueued = normalizedItems.some((it) => it.status === "queued");
  const stamp = nowStamp();
  const label =
    batchLabel ||
    `${taskType === "optimize" ? "批量优化" : "批量新建"} · ${normalizedItems.length} 项 (${stamp.slice(6)})`;

  const newBatch = {
    id: batchId,
    taskType,
    label,
    createdAt: stamp,
    running: hasQueued,
    stopped: false,
    config,
  };

  batchState = {
    ...batchState,
    batches: [newBatch, ...batchState.batches],
    latestBatchId: batchId,
  };

  const itemIds = appendOrMergePoolItems({ batchId, taskType, incomingItems: normalizedItems });
  emitState();

  if (hasQueued) {
    scheduleBatchQueue(batchId);
  }

  return { batchId, itemIds, state: getBatchState() };
}

/** 单品新建 / 单品优化弹窗暂存到草稿任务箱（彻底打通单品与批量） */
export function stashSingleProductDraft({
  mode = "create",
  product = null,
  draftTitle = "",
  draftSummary = "",
  draftHtml = "",
  draftAst = null,
  layoutStyle = "structured",
  themeColor = "#2563eb",
  keepImagesInPlain = true,
  suggestedRefines = [],
  images = [],
  categoryName = "产品中心",
  industryName = "",
  strategy = "strict_fact",
  qualifiedCount = 0,
  attachmentCount = 0,
  versions = [],
  activeVersionId = "",
}) {
  const taskType = mode === "optimize" ? "optimize" : "create";
  const stamp = nowStamp();
  const dayKey = stamp.slice(0, 5);
  let singleBatch = batchState.batches.find((b) => b.taskType === "single" && b.createdAt.startsWith(dayKey));
  if (!singleBatch) {
    singleBatch = {
      id: `batch-single-${Date.now()}`,
      taskType: "single",
      label: `单品暂存 (${dayKey})`,
      createdAt: stamp,
      running: false,
      stopped: false,
      config: { strategy, layoutStyle, themeColor, keepImagesInPlain },
    };
    batchState = {
      ...batchState,
      batches: [singleBatch, ...batchState.batches],
    };
  }

  const origHtml = product?.contentHtml || "";
  const origWordCount = taskType === "optimize" ? detailRichTextLength(origHtml) : 0;
  const newWordCount = detailRichTextLength(draftHtml);
  const origImageCount =
    taskType === "optimize" ? extractExistingImages(origHtml).length : (images || []).length;

  const fallbackVer = {
    id: activeVersionId || `v1-${Date.now()}`,
    label: "V1",
    kind: "generate",
    instruction: taskType === "optimize" ? "单品优化" : "单品生成",
    title: draftTitle || product?.title || "未命名产品",
    summary: draftSummary,
    html: draftHtml,
    ast: draftAst,
    layoutStyle,
    themeColor,
    keepImagesInPlain,
    suggestedRefines,
  };
  const finalVersions =
    Array.isArray(versions) && versions.length
      ? versions
      : taskType === "optimize"
        ? [
            {
              id: "v0",
              label: "V0",
              kind: "original",
              instruction: "原正文",
              title: product?.title || draftTitle,
              summary: product?.summary || "",
              html: origHtml,
              ast: null,
              layoutStyle,
              themeColor,
              keepImagesInPlain,
              suggestedRefines: [],
            },
            fallbackVer,
          ]
        : [fallbackVer];

  const incoming = {
    bizId: taskType === "optimize" ? product?.bizId || "" : "",
    editorProduct: taskType === "optimize" ? product : null,
    title: draftTitle || product?.title || "未命名产品",
    draftTitle: draftTitle || product?.title || "未命名产品",
    categoryName: categoryName || product?.categoryName || "产品中心",
    industryName: industryName || product?.industry || "",
    draftSummary,
    draftHtml,
    draftAst,
    layoutStyle,
    themeColor,
    keepImagesInPlain,
    suggestedRefines: Array.isArray(suggestedRefines) ? suggestedRefines : [],
    images: Array.isArray(images) ? images : [],
    sources: [taskType === "optimize" ? "单品优化暂存" : "单品生成暂存"],
    origWordCount,
    newWordCount,
    origImageCount,
    keptImageCount: origImageCount,
    qualifiedCount,
    attachmentCount,
    sourceUpdatedAt: product?.publishTime || "",
    status: "ready",
    errorMessage: "",
    versions: finalVersions,
    activeVersionId: activeVersionId || fallbackVer.id,
    manualEdited: false,
  };

  const [itemId] = appendOrMergePoolItems({
    batchId: singleBatch.id,
    taskType,
    incomingItems: [incoming],
  });
  batchState = { ...batchState, latestBatchId: singleBatch.id };
  emitState();
  return itemId;
}

export function retryBatchTaskItem(itemId) {
  const target = batchState.items.find((it) => it.id === itemId);
  if (!target || target.status === "running") return;
  const batch = batchState.batches.find((b) => b.id === target.batchId);
  const cfg = batch?.config || {
    mode: target.taskType,
    strategy: "strict_fact",
    layoutStyle: target.layoutStyle || "structured",
    themeColor: target.themeColor || "#2563eb",
    keepImagesInPlain: target.keepImagesInPlain !== false,
    enableDiffPlan: false,
  };

  batchState = {
    ...batchState,
    items: batchState.items.map((it) => (it.id === itemId ? { ...it, status: "running", errorMessage: "" } : it)),
  };
  emitState();

  setTimeout(() => {
    const live = batchState.items.find((it) => it.id === itemId);
    if (!live) return;
    const finished = runSingleBatchItemGeneration(live, { ...cfg, mode: live.taskType });
    batchState = {
      ...batchState,
      items: batchState.items.map((it) =>
        it.id === itemId ? { ...it, ...finished, id: it.id, batchId: it.batchId } : it,
      ),
    };
    emitState();
  }, 360);
}

export function updateBatchTaskItem(itemId, patch) {
  batchState = {
    ...batchState,
    items: batchState.items.map((it) => {
      if (it.id !== itemId) return it;
      const nextHtml = typeof patch.draftHtml === "string" ? patch.draftHtml : it.draftHtml;
      return {
        ...it,
        ...patch,
        newWordCount: typeof patch.draftHtml === "string" ? detailRichTextLength(nextHtml) : it.newWordCount,
        updatedAt: nowStamp(),
      };
    }),
  };
  emitState();
}

export function appendBatchItemRevision(itemId, { draftSummary, draftHtml, draftAst, suggestedRefines, instruction }) {
  batchState = {
    ...batchState,
    items: batchState.items.map((it) => {
      if (it.id !== itemId) return it;
      const prevVersions = Array.isArray(it.versions) ? it.versions : [];
      const aiCount = prevVersions.filter((v) => v.kind !== "original").length;
      const nextVer = {
        id: `v-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        label: aiCount <= 1 ? "V1.1" : `V1.${aiCount}`,
        kind: "refine",
        instruction: instruction || "微调",
        title: it.draftTitle || it.title,
        summary: draftSummary,
        html: draftHtml,
        ast: draftAst || it.draftAst || null,
        layoutStyle: it.layoutStyle || "structured",
        themeColor: it.themeColor || "#2563eb",
        keepImagesInPlain: it.keepImagesInPlain !== false,
        suggestedRefines: suggestedRefines || [],
      };
      return {
        ...it,
        draftSummary,
        draftHtml,
        draftAst: draftAst || it.draftAst || null,
        suggestedRefines: suggestedRefines || it.suggestedRefines || [],
        newWordCount: detailRichTextLength(draftHtml),
        versions: [...prevVersions, nextVer],
        activeVersionId: nextVer.id,
        manualEdited: true,
        updatedAt: nowStamp(),
      };
    }),
  };
  emitState();
}

export function switchBatchItemVersion(itemId, versionId) {
  batchState = {
    ...batchState,
    items: batchState.items.map((it) => {
      if (it.id !== itemId) return it;
      const ver = (it.versions || []).find((v) => v.id === versionId);
      if (!ver) return it;
      if (ver.kind === "original") {
        return { ...it, activeVersionId: ver.id };
      }
      return {
        ...it,
        activeVersionId: ver.id,
        draftTitle: it.taskType === "optimize" ? it.draftTitle : ver.title || it.draftTitle,
        draftSummary: ver.summary ?? it.draftSummary,
        draftHtml: ver.html ?? it.draftHtml,
        draftAst: ver.ast || it.draftAst || null,
        layoutStyle: ver.layoutStyle || it.layoutStyle,
        themeColor: ver.themeColor || it.themeColor || "#2563eb",
        keepImagesInPlain:
          typeof ver.keepImagesInPlain === "boolean" ? ver.keepImagesInPlain : it.keepImagesInPlain,
        suggestedRefines: ver.suggestedRefines?.length ? ver.suggestedRefines : it.suggestedRefines,
        newWordCount: detailRichTextLength(ver.html ?? it.draftHtml),
      };
    }),
  };
  emitState();
}

export function removeBatchTaskItem(itemId) {
  batchState = {
    ...batchState,
    items: batchState.items.filter((it) => it.id !== itemId),
  };
  emitState();
}

/** 任务箱 0 成本实时切换单篇展示版式与网站主题色 */
export function switchBatchItemLayoutStyle(
  itemId,
  styleId,
  keepImagesInPlain = true,
  themeColor = undefined,
) {
  batchState = {
    ...batchState,
    items: batchState.items.map((it) => {
      if (it.id !== itemId || isCommittedStatus(it.status)) return it;
      const nextColor = themeColor || it.themeColor || "#2563eb";
      const nextHtml = rerenderDetailLayout({
        ast: it.draftAst || null,
        currentHtml: it.draftHtml,
        styleId,
        themeColor: nextColor,
        keepImagesInPlain,
      });
      return {
        ...it,
        layoutStyle: styleId,
        themeColor: nextColor,
        keepImagesInPlain,
        draftHtml: nextHtml,
        newWordCount: detailRichTextLength(nextHtml),
      };
    }),
  };
  emitState();
}

/** 任务箱 0 成本将选定版式与主题色一键应用到全部待处理条目 */
export function switchAllPendingBatchLayoutStyle(
  styleId,
  keepImagesInPlain = true,
  themeColor = "#2563eb",
) {
  let count = 0;
  batchState = {
    ...batchState,
    items: batchState.items.map((it) => {
      if (it.status !== "ready") return it;
      count += 1;
      const nextColor = themeColor || it.themeColor || "#2563eb";
      const nextHtml = rerenderDetailLayout({
        ast: it.draftAst || null,
        currentHtml: it.draftHtml,
        styleId,
        themeColor: nextColor,
        keepImagesInPlain,
      });
      return {
        ...it,
        layoutStyle: styleId,
        themeColor: nextColor,
        keepImagesInPlain,
        draftHtml: nextHtml,
        newWordCount: detailRichTextLength(nextHtml),
      };
    }),
  };
  emitState();
  return count;
}

/** 检测优化稿对应的线上产品是否已被修改过 */
export function isProductSourceStale(item) {
  if (!item || item.taskType !== "optimize" || !item.bizId || !item.sourceUpdatedAt) return false;
  const live = getProducts().find((p) => p.id === item.bizId);
  if (!live || !live.publishTime) return false;
  return live.publishTime !== item.sourceUpdatedAt;
}

/**
 * 将任务箱中勾选的条目批量发布或覆盖更新到门户产品库（支持混合勾选新建 + 优化）
 * 严格遵循写库边界 + 选项 B：
 * - 优化态：保持原标题与所有属性模板字段不变，仅覆盖「产品概述」「产品详情」
 * - 新建态：仅写入「产品名称」「产品概述」「产品详情」（+ 分类），首张关联配图写入「产品图片」主图
 */
export function publishBatchTaskItems(itemIds) {
  if (!itemIds?.length) return { records: [], createdCount: 0, updatedCount: 0 };
  const idSet = new Set(itemIds);
  const records = [];
  let createdCount = 0;
  let updatedCount = 0;

  const liveProducts = getProducts();

  const nextItems = batchState.items.map((item) => {
    if (!idSet.has(item.id) || item.status !== "ready") return item;

    if (item.taskType === "optimize") {
      const liveRow = liveProducts.find((p) => p.id === item.bizId);
      const baseEditor = liveRow ? toEditorProduct(liveRow) : item.editorProduct;
      if (!baseEditor) return item;
      const saved = publishProductRecord(
        {
          ...baseEditor,
          summary: item.draftSummary,
          contentHtml: item.draftHtml,
        },
        {
          aiOptimized: true,
          aiTag: "AI优化",
          contentThin: false,
        },
      );
      records.push(saved);
      updatedCount += 1;
      return {
        ...item,
        status: "updated",
        publishedBizId: saved.id,
        committedAt: nowStamp(),
      };
    }

    const validImages = (item.images || []).filter((img) => img?.url);
    const firstMainImage = validImages.length > 0 ? [validImages[0]] : [];

    const saved = publishProductRecord(
      {
        bizId: "",
        title: item.draftTitle || item.title,
        categoryName: item.categoryName || "产品中心",
        industry: item.industryName || item.industry || "通用工业品",
        sku: "",
        model: "",
        weight: "",
        volume: "",
        delivery: "",
        mainImages: firstMainImage,
        attachments: [],
        customParams: [],
        moq: "",
        priceTiers: [],
        summary: item.draftSummary,
        contentHtml: item.draftHtml,
        thumb: /螺母/.test(item.draftTitle || item.title)
          ? "nut"
          : /螺栓|螺钉|锚栓/.test(item.draftTitle || item.title)
            ? "bolt"
            : "photo",
      },
      {
        aiOptimized: true,
        aiTag: "AI生成",
        contentThin: false,
      },
    );
    records.push(saved);
    createdCount += 1;
    return {
      ...item,
      status: "published",
      publishedBizId: saved.id,
      committedAt: nowStamp(),
    };
  });

  batchState = {
    ...batchState,
    items: nextItems,
  };
  emitState();
  return { records, createdCount, updatedCount };
}

/** 仅清理已归档（已发布 / 已覆盖更新）的条目，保留全部未处理草稿 */
export function clearCommittedBatchItems() {
  batchState = {
    ...batchState,
    items: batchState.items.filter((it) => !isCommittedStatus(it.status)),
  };
  emitState();
}

export function clearBatchTaskBox() {
  stopBatchRunner();
  batchState = createEmptyState();
  emitState();
}
