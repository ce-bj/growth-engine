/**
 * 产品详情二期：批量生成与优化独立任务暂存箱（Batch Staging Queue）
 * - 独立于门户产品表（不动无草稿箱模型），生成结果暂存于任务箱待分级速审后再发布
 * - 被动扫描存量健康度、非结构化多源拆品（画册/任意Excel/多图聚类/老站链接）
 * - 批次防同质化差异规划 + 样板试跑 + 后台异步队列 + 置信度分级速审
 */

import {
  SAMPLE_PRODUCT_IMAGES,
  SITE_PROFILE_ARCHIVE,
  collectStructuredProductFields,
  detailRichTextLength,
  publishProductRecord,
  toEditorProduct,
} from "./productStore";
import {
  detectMultiProducts,
  extractProductFields,
  generateProductDetail,
  refineWholeDraft,
} from "./pdpGenerator";

const BATCH_STORAGE_KEY = "growth-pdp-batch-tasks-v1";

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
      <text x="178" y="148" font-size="11" fill="${accent}" font-family="sans-serif">自动识别并绑定配图</text>
    </svg>
  `.trim();
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export const BATCH_SHARED_DEMO_TEXT =
  "本批全系产品采用自动化冷镦/机加工生产线制造，出厂执行批次尺寸与表面防腐抽检，可随货提供材质化验单与检验记录；常规规格常备现货，48 小时至 3 个工作日内安排直发，支持托盘缠膜防潮包装与非标来图定制，质保 24 个月。";

export const BATCH_CREATE_PRESETS = {
  catalog: {
    id: "catalog",
    label: "画册示例",
    fileName: "越通2026工业紧固件与阀门选型画册.pdf",
    items: [
      {
        id: "cat-1",
        title: "304不锈钢外六角螺栓 M10×40",
        categoryName: "紧固件 > 螺栓",
        industry: "紧固件",
        specs: "材质：304奥氏体不锈钢\n规格：M10×40（全牙）\n执行标准：GB/T 5783 / DIN 933\n盐雾测试：中性盐雾 ≥ 96h",
        highlightsAndScenes: "户外光伏支架、潮湿厂房钢结构固定，防锈耐腐蚀、螺纹咬合顺畅。",
        serviceAndDelivery: "内盒 200 件 / 外箱 1000 件，现货 48 小时内发运。",
        images: [
          {
            id: "cat-img-1",
            name: "画册P04_304外六角螺栓M10x40.svg",
            url: SAMPLE_PRODUCT_IMAGES.hexBoltPhoto,
            caption: "304不锈钢外六角螺栓 M10×40 实物结构",
          },
        ],
        matchConfidence: "high",
        matchNote: "画册 P04 参数与配图完整提取",
      },
      {
        id: "cat-2",
        title: "弹性座封闸阀 DN100（RVHX-100）",
        categoryName: "产品中心",
        industry: "阀门与流体控制",
        specs: "公称通径：DN100\n公称压力：PN16（1.6 MPa）\n阀体材质：球墨铸铁 QT450-10\n密封形式：EPDM 橡胶全包覆闸板\n适用温度：0℃～80℃",
        highlightsAndScenes: "平底流道不积杂、弹性软密封零泄漏，适用于市政给排水主管网与二次供水泵房。",
        serviceAndDelivery: "质保 24 个月，出口木箱防潮包装，现货 3 个工作日内发货。",
        images: [
          {
            id: "cat-img-2",
            name: "画册P11_弹性座封闸阀DN100.svg",
            url: svgThumb("弹性座封闸阀 DN100", "QT450-10 阀体 · PN16 市政给排水", "#2563eb"),
            caption: "弹性座封闸阀 DN100 法兰结构与外观",
          },
        ],
        matchConfidence: "high",
        matchNote: "画册 P11 参数与配图完整提取",
      },
      {
        id: "cat-3",
        title: "高强度尼龙锁紧螺母 M12",
        categoryName: "紧固件 > 螺母",
        industry: "紧固件",
        specs: "规格：M12\n强度等级：8 级碳钢 + 尼龙防松嵌件\n表面处理：环保蓝白镀锌",
        highlightsAndScenes: "耐振动防松脱，用于工程机械底盘、振动筛及自动化设备机架连接。",
        serviceAndDelivery: "常规现货 3 个工作日内发货。",
        images: [
          {
            id: "cat-img-3",
            name: "画册P18_尼龙锁紧螺母M12.svg",
            url: SAMPLE_PRODUCT_IMAGES.flangeNutPhoto,
            caption: "高强度尼龙锁紧螺母 M12 细节实拍",
          },
        ],
        matchConfidence: "high",
        matchNote: "画册 P18 参数与配图完整提取",
      },
      {
        id: "cat-4",
        title: "重型双头地脚螺栓 M24×600",
        categoryName: "紧固件 > 螺栓",
        industry: "紧固件",
        specs: "公称直径：M24，总长 600 mm（待核对具体材质等级）",
        highlightsAndScenes: "大型设备基础预埋、钢结构厂房柱脚锚固。",
        serviceAndDelivery: "",
        images: [],
        matchConfidence: "review",
        matchNote: "画册未匹配到单品配图且材质缺省",
      },
    ],
  },
  excel: {
    id: "excel",
    label: "报价表示例",
    fileName: "2026Q4_外六角系列批发报价表.xlsx",
    items: [
      {
        id: "xls-1",
        title: "8.8级外六角螺栓 M6×20",
        categoryName: "紧固件 > 螺栓",
        industry: "紧固件",
        specs: "型号：YT-88-M620\n强度等级：8.8 级碳钢\n表面工艺：环保蓝白镀锌\n起订量：2000 件\n阶梯参考价：¥0.12/件",
        highlightsAndScenes: "精密机箱、钣金机柜与轻载自动化设备装配。",
        serviceAndDelivery: "起订量 2000 件，现货 48 小时内发运。",
        images: [
          {
            id: "xls-img-1",
            name: "M6x20_外六角.svg",
            url: SAMPLE_PRODUCT_IMAGES.hexBoltPhoto,
            caption: "8.8级外六角螺栓 M6×20",
          },
        ],
        matchConfidence: "high",
        matchNote: "表头自动映射：型号/材质/表面/MOQ/单价",
      },
      {
        id: "xls-2",
        title: "8.8级外六角螺栓 M12×50",
        categoryName: "紧固件 > 螺栓",
        industry: "紧固件",
        specs: "型号：YT-88-M1250\n强度等级：8.8 级中碳合金钢\n表面工艺：热浸镀锌\n起订量：1000 件\n阶梯参考价：¥0.58/件",
        highlightsAndScenes: "工业钢结构支架、户外管廊与重型设备框架连接。",
        serviceAndDelivery: "起订量 1000 件，常规 3 个工作日内发货。",
        images: [
          {
            id: "xls-img-2",
            name: "M12x50_热镀锌.svg",
            url: SAMPLE_PRODUCT_IMAGES.hexBoltPhoto,
            caption: "8.8级外六角螺栓 M12×50 热镀锌",
          },
        ],
        matchConfidence: "high",
        matchNote: "表头自动映射：型号/材质/表面/MOQ/单价",
      },
      {
        id: "xls-3",
        title: "10.9级高强外六角螺栓 M16×80",
        categoryName: "紧固件 > 螺栓",
        industry: "紧固件",
        specs: "型号：YT-109-M1680\n强度等级：10.9 级合金钢（调质）\n表面工艺：达克罗防腐\n起订量：500 件\n阶梯参考价：¥1.45/件",
        highlightsAndScenes: "风电塔筒附件、工程机械重承载节点及桥梁钢结构紧固。",
        serviceAndDelivery: "起订量 500 件，附批次力学性能检验报告。",
        images: [
          {
            id: "xls-img-3",
            name: "M16x80_达克罗.svg",
            url: SAMPLE_PRODUCT_IMAGES.hexBoltPhoto,
            caption: "10.9级高强外六角螺栓 M16×80",
          },
        ],
        matchConfidence: "high",
        matchNote: "表头自动映射：型号/材质/表面/MOQ/单价",
      },
      {
        id: "xls-4",
        title: "316不锈钢外六角螺栓 M20×100",
        categoryName: "紧固件 > 螺栓",
        industry: "紧固件",
        specs: "型号：YT-316-M20100\n材质：316 耐酸碱不锈钢\n起订量：200 件",
        highlightsAndScenes: "沿海高盐雾港口设施与化工车间管道支架。",
        serviceAndDelivery: "起订量 200 件，支持按项目排产。",
        images: [],
        matchConfidence: "review",
        matchNote: "缺少单价与单品配图",
      },
    ],
  },
  images: {
    id: "images",
    label: "多图示例",
    fileName: "已拖入 6 张产品实拍图（自动聚类为 3 个产品）",
    items: [
      {
        id: "img-grp-1",
        title: "内六角圆柱头螺钉 M8×35",
        categoryName: "紧固件 > 螺栓",
        industry: "紧固件",
        specs: "视觉识别铭牌：M8×35 / 12.9 级发黑内六角圆柱头",
        highlightsAndScenes: "模具装配、精密机床与空间受限沉头安装工位。",
        serviceAndDelivery: "",
        images: [
          {
            id: "grp-1-a",
            name: "M8x35内六角_正面.svg",
            url: svgThumb("内六角圆柱头螺钉 M8×35", "12.9级发黑 · 聚类图 1/2", "#0f766e"),
            caption: "内六角圆柱头螺钉 M8×35 实物图",
          },
          {
            id: "grp-1-b",
            name: "M8x35内六角_尺寸标注.svg",
            url: SAMPLE_PRODUCT_IMAGES.hexBoltPhoto,
            caption: "内六角圆柱头螺钉 M8×35 尺寸结构",
          },
        ],
        matchConfidence: "high",
        matchNote: "2 张同名图片自动聚类绑定",
      },
      {
        id: "img-grp-2",
        title: "不锈钢内膨胀锚栓 M12×100",
        categoryName: "紧固件 > 螺栓",
        industry: "紧固件",
        specs: "视觉识别结构：304 不锈钢套管式内膨胀锚栓 M12×100",
        highlightsAndScenes: "户外幕墙龙骨与潮湿环境混凝土基体锚固。",
        serviceAndDelivery: "",
        images: [
          {
            id: "grp-2-a",
            name: "M12x100膨胀锚栓_剖面.svg",
            url: SAMPLE_PRODUCT_IMAGES.anchorBoltPhoto,
            caption: "不锈钢内膨胀锚栓 M12×100 结构剖面",
          },
        ],
        matchConfidence: "high",
        matchNote: "2 张同类图片自动聚类绑定",
      },
      {
        id: "img-grp-3",
        title: "防松锯齿法兰螺母 M10",
        categoryName: "紧固件 > 螺母",
        industry: "紧固件",
        specs: "视觉识别特征：一体式带齿法兰面螺母（具体材质等级建议核对）",
        highlightsAndScenes: "振动机械与钣金外壳快速防松紧固。",
        serviceAndDelivery: "",
        images: [
          {
            id: "grp-3-a",
            name: "法兰螺母_细节.svg",
            url: SAMPLE_PRODUCT_IMAGES.flangeNutPhoto,
            caption: "防松锯齿法兰螺母 M10 齿面细节",
          },
        ],
        matchConfidence: "review",
        matchNote: "仅识别外观，材质与执行标准待确认",
      },
    ],
  },
  link: {
    id: "link",
    label: "老站链接示例",
    url: "https://shop-example.1688.com/page/offerlist.htm",
    items: [
      {
        id: "lnk-1",
        title: "碳钢镀锌外六角法兰螺栓 M8×25",
        categoryName: "紧固件 > 螺栓",
        industry: "紧固件",
        specs: "标准：GB/T 5789\n等级：8.8 级碳钢\n表面：蓝白镀锌",
        highlightsAndScenes: "汽车底盘护板、配电柜机架及自动化产线装配。",
        serviceAndDelivery: "现货直发，支持 1000 件起批。",
        images: [
          {
            id: "lnk-img-1",
            name: "原站图_法兰螺栓M8x25.svg",
            url: SAMPLE_PRODUCT_IMAGES.hexBoltPhoto,
            caption: "外六角法兰螺栓 M8×25 主图",
          },
        ],
        matchConfidence: "high",
        matchNote: "已抓取原站图文与参数，准备按 B2B 规范重构",
      },
      {
        id: "lnk-2",
        title: "304不锈钢平垫圈与弹垫组合 M10",
        categoryName: "紧固件 > 螺母",
        industry: "紧固件",
        specs: "材质：304 不锈钢\n标准：GB/T 97.1 & GB/T 93",
        highlightsAndScenes: "增大承压接触面并缓冲振动，配套 M10 系列螺栓使用。",
        serviceAndDelivery: "常备现货，24 小时内安排发运。",
        images: [
          {
            id: "lnk-img-2",
            name: "原站图_平弹垫组合.svg",
            url: svgThumb("304 平弹垫组合 M10", "GB/T 97.1 + GB/T 93 配套组合", "#2563eb"),
            caption: "304不锈钢平垫圈与弹垫组合 M10",
          },
        ],
        matchConfidence: "high",
        matchNote: "已抓取原站图文与参数，准备按 B2B 规范重构",
      },
      {
        id: "lnk-3",
        title: "热镀锌全螺纹丝杆 M14×1000",
        categoryName: "紧固件 > 螺栓",
        industry: "紧固件",
        specs: "规格：M14×1000 mm（原站未标明强度等级）",
        highlightsAndScenes: "机电抗震支吊架、管道吊装与建筑安装工程。",
        serviceAndDelivery: "",
        images: [],
        matchConfidence: "review",
        matchNote: "原站缺少材质等级与清晰主图",
      },
    ],
  },
};

/** 被动识别存量产品健康状态 */
export function classifyProductHealth(row) {
  if (!row) return { key: "empty", label: "空详情", richData: false, needsOptimize: true };
  const charCount = detailRichTextLength(row.contentHtml || "");
  const structured = collectStructuredProductFields(toEditorProduct(row));
  const richData = structured.count >= 4 || (structured.attachments?.length || 0) > 0;

  if (row.aiOptimized && charCount >= 300) {
    return { key: "optimized", label: "已优化", richData, needsOptimize: false };
  }
  if (charCount === 0) {
    return { key: "empty", label: "空详情", richData, needsOptimize: true };
  }
  if (charCount < 300) {
    return {
      key: richData ? "rich_pending" : "thin",
      label: richData ? "资料较足" : "内容过少",
      richData,
      needsOptimize: true,
    };
  }
  return {
    key: richData ? "rich_pending" : "ready",
    label: richData ? "资料较足" : "待完善",
    richData,
    needsOptimize: !row.aiOptimized,
  };
}

/** 非结构化文件/文本/多图/链接解析拆品（前端演示引擎，支持真实文件 + 预设） */
export function parseBatchSourceMaterial({ sourceType, rawText = "", files = [], url = "" }) {
  // 1. 多图文件夹按文件名前缀聚类
  if (sourceType === "images" && files.length > 0) {
    const groups = new Map();
    files.forEach((file, idx) => {
      const base = file.name
        .replace(/\.[^.]+$/, "")
        .replace(/[_-]?(正面|背面|侧面|细节|尺寸|参数|实拍|主图|\d+)$/i, "")
        .trim() || `未命名产品_${idx + 1}`;
      if (!groups.has(base)) groups.set(base, []);
      groups.get(base).push({
        id: `up-img-${Date.now()}-${idx}`,
        name: file.name,
        url: URL.createObjectURL(file),
        caption: file.name.replace(/\.[^.]+$/, ""),
      });
    });
    return [...groups.entries()].slice(0, 12).map(([title, imgs], idx) => ({
      id: `parsed-img-${Date.now()}-${idx}`,
      title,
      categoryName: /螺母|垫/.test(title) ? "紧固件 > 螺母" : /螺栓|螺钉|锚栓/.test(title) ? "紧固件 > 螺栓" : "产品中心",
      industry: /螺栓|螺母|螺钉|锚栓/.test(title) ? "紧固件" : "通用工业品",
      specs: "",
      highlightsAndScenes: "",
      serviceAndDelivery: "",
      images: imgs,
      matchConfidence: imgs.length >= 1 ? "review" : "review",
      matchNote: `已聚合 ${imgs.length} 张图片，建议核对规格参数`,
    }));
  }

  // 2. CSV / 表格文本按行拆品
  if (sourceType === "excel" && rawText.trim()) {
    const lines = rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length >= 2) {
      const sep = lines[0].includes("\t") ? "\t" : ",";
      const headers = lines[0].split(sep).map((s) => s.trim());
      return lines.slice(1, 16).map((line, idx) => {
        const cols = line.split(sep).map((s) => s.trim());
        const title = cols[0] || `表格产品 #${idx + 1}`;
        const specPairs = headers
          .slice(1)
          .map((h, i) => (cols[i + 1] ? `${h || `参数${i + 1}`}：${cols[i + 1]}` : ""))
          .filter(Boolean);
        return {
          id: `parsed-xls-${Date.now()}-${idx}`,
          title,
          categoryName: /螺母/.test(title) ? "紧固件 > 螺母" : /螺栓|螺钉/.test(title) ? "紧固件 > 螺栓" : "产品中心",
          industry: /螺栓|螺母|螺钉/.test(title) ? "紧固件" : "通用工业品",
          specs: specPairs.join("\n"),
          highlightsAndScenes: "",
          serviceAndDelivery: "",
          images: [],
          matchConfidence: specPairs.length >= 2 ? "high" : "review",
          matchNote: specPairs.length >= 2 ? `已映射 ${specPairs.length} 列规格字段` : "表格字段较少，建议核对",
        };
      });
    }
  }

  // 3. 长文本/画册多品拆条（复用单点方案 1 能力）
  if (rawText.trim()) {
    const multi = detectMultiProducts(rawText);
    const slices = multi.products.length
      ? multi.products
      : [{ id: "single-1", title: extractProductFields(rawText).productName || rawText.slice(0, 24), rawSlice: rawText }];
    return slices.map((entry, idx) => {
      const ext = extractProductFields(entry.rawSlice);
      const hasSpecs = Boolean(ext.specs);
      return {
        id: `parsed-txt-${Date.now()}-${idx}`,
        title: ext.productName || entry.title,
        categoryName: ext.categoryName || "产品中心",
        industry: /螺栓|螺母|螺钉/.test(entry.title) ? "紧固件" : /闸阀|阀/.test(entry.title) ? "阀门与流体控制" : "通用工业品",
        specs: ext.specs || "",
        highlightsAndScenes: ext.highlightsAndScenes || "",
        serviceAndDelivery: ext.serviceAndDelivery || "",
        images: [],
        matchConfidence: hasSpecs ? "high" : "review",
        matchNote: hasSpecs ? "已提取核心规格与场景" : "缺少明确规格参数",
      };
    });
  }

  // 4. 链接兜底演示解析
  if (sourceType === "link" && url.trim()) {
    return BATCH_CREATE_PRESETS.link.items.map((item, idx) => ({
      ...item,
      id: `parsed-lnk-${Date.now()}-${idx}`,
      images: (item.images || []).map((img) => ({ ...img })),
    }));
  }

  // 5. 上传了非文本 PDF/Word/XLSX 演示解析
  if (files.length > 0) {
    const fallback = sourceType === "excel" ? BATCH_CREATE_PRESETS.excel.items : BATCH_CREATE_PRESETS.catalog.items;
    return fallback.map((item, idx) => ({
      ...item,
      id: `parsed-file-${Date.now()}-${idx}`,
      images: (item.images || []).map((img) => ({ ...img })),
    }));
  }

  return [];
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
    if (/膨胀|锚栓/.test(title)) focusAngle = "侧重：混凝土基体钻孔胀紧与抗拉拔选型";
    else if (/法兰|锁紧|螺母/.test(title)) focusAngle = "侧重：高频振动防松与免垫片快装场景";
    else if (/M6|M8/.test(title)) focusAngle = "侧重：中小尺寸机箱钣金与批量定扭装配";
    else if (/M12|M16|M20|M24/.test(title)) focusAngle = "侧重：大规格钢结构主节点与高强载荷校验";
    else if (/闸阀|阀/.test(title)) focusAngle = "侧重：管网零泄漏截断与压力等级核对";
    else if (/搅拌|饲料/.test(title)) focusAngle = "侧重：多通道精准配比与料线自动化对接";
    else if (/TM900|TM1000|轮胎/.test(title)) focusAngle = idx % 2 === 0 ? "侧重：田间牵引抓地力与防压实土壤" : "侧重：高马力重牵引与长周期耐磨工况";

    return {
      ...item,
      diffAngle: focusAngle,
    };
  });
}

function injectDiffAngleNote(html, diffAngle) {
  if (!diffAngle || !html) return html;
  const badgeHtml = `<p style="margin:6px 0 0;color:#475569;font-size:12px;"><strong>选型侧重：</strong>${diffAngle.replace(/^侧重：/, "")}。</p>`;
  if (html.includes("应用场景与选型建议")) {
    return html.replace(/(应用场景与选型建议<\/h2>)/, `$1\n${badgeHtml}`);
  }
  return html;
}

/** 评估单条生成结果的审稿置信度（高置信可一键群发，待核对则列出明确原因） */
export function assessBatchItemConfidence({ mode, sourceItem, result, strategy }) {
  const reasons = [];
  const structuredCount = result?.structuredFieldsCount || 0;
  const hasRichSpecs =
    mode === "optimize"
      ? Boolean(sourceItem.health?.richData || structuredCount >= 4)
      : Boolean(sourceItem.specs && sourceItem.specs.trim().length >= 16);

  if (!hasRichSpecs) {
    reasons.push("单品参数较少");
  }
  if (strategy === "general_draft" && !hasRichSpecs) {
    reasons.push("已走通用说明");
  }
  if (mode === "create" && sourceItem.matchConfidence === "review") {
    reasons.push(sourceItem.matchNote || "拆品信息待核对");
  }
  if (mode === "create" && (!sourceItem.images || sourceItem.images.length === 0)) {
    reasons.push("暂无配图");
  }

  return {
    confidence: reasons.length === 0 ? "high" : "review",
    reviewReason: reasons.slice(0, 2).join(" · "),
  };
}

/** 为单条批量任务生成详情（底层 100% 复用 v2.1 generateProductDetail） */
export function runSingleBatchItemGeneration(item, config) {
  const {
    mode = "optimize",
    strategy = "strict_fact",
    enableWebSearch = false,
    enableDiffPlan = true,
    sharedMaterial = "",
    globalInstruction = "",
    siteProfileFields = SITE_PROFILE_ARCHIVE.fields.map((f) => ({ ...f, enabled: true })),
  } = config;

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
      enableWebSearch,
    });
  } else {
    generated = generateProductDetail({
      mode: "create",
      productName: item.title,
      categoryName: item.categoryName || "产品中心",
      autoIndustry: true,
      extraText: sharedMaterial,
      specs: item.specs || "",
      highlightsAndScenes: item.highlightsAndScenes || "",
      serviceAndDelivery: item.serviceAndDelivery || "",
      uploadedImages: item.images || [],
      siteProfileFields,
      strategy,
      enableWebSearch,
    });
  }

  let finalHtml = enableDiffPlan ? injectDiffAngleNote(generated.html, item.diffAngle) : generated.html;
  let finalSummary = generated.summary;
  let finalSuggested = generated.suggestedRefines || [];

  // 如果用户在样板试跑阶段加了全批口径指令，同步施加到每条成稿
  if (globalInstruction && globalInstruction.trim()) {
    const refined = refineWholeDraft({
      currentHtml: finalHtml,
      currentSummary: finalSummary,
      instruction: globalInstruction.trim(),
      productName: generated.title,
      usedInstructions: [],
    });
    finalHtml = refined.html;
    finalSummary = refined.summary;
    finalSuggested = refined.suggestedRefines || finalSuggested;
  }

  const audit = assessBatchItemConfidence({
    mode,
    sourceItem: item,
    result: generated,
    strategy,
  });

  return {
    ...item,
    status: "ready",
    draftTitle: generated.title,
    draftSummary: finalSummary,
    draftHtml: finalHtml,
    industryName: generated.industryName,
    suggestedRefines: finalSuggested,
    structuredFieldsCount: generated.structuredFieldsCount || 0,
    attachmentCount: generated.attachmentCount || 0,
    confidence: audit.confidence,
    reviewReason: audit.reviewReason,
    manualEdited: false,
  };
}

// ===== 独立任务箱全局状态（支持后台异步运行 & 关窗不丢失） =====

function createEmptyState() {
  return {
    activeBatch: null, // { id, mode, createdAt, config, items: [], running: false }
  };
}

function readStoredBatch() {
  try {
    const raw = sessionStorage.getItem(BATCH_STORAGE_KEY);
    if (!raw) return createEmptyState();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return createEmptyState();
    return parsed;
  } catch {
    return createEmptyState();
  }
}

let batchState = readStoredBatch();
const batchListeners = new Set();
let runTimerId = 0;

function persistAndEmit() {
  try {
    // 剥离过大的 blob 不可序列化字段前已全部是纯对象
    sessionStorage.setItem(BATCH_STORAGE_KEY, JSON.stringify(batchState));
  } catch {
    /* ignore quota */
  }
  const snap = JSON.parse(JSON.stringify(batchState));
  batchListeners.forEach((fn) => fn(snap));
}

export function getBatchState() {
  return JSON.parse(JSON.stringify(batchState));
}

export function subscribeBatchState(fn) {
  batchListeners.add(fn);
  return () => batchListeners.delete(fn);
}

export function stopBatchRunner() {
  if (runTimerId) {
    clearTimeout(runTimerId);
    runTimerId = 0;
  }
  if (batchState.activeBatch?.running) {
    batchState = {
      ...batchState,
      activeBatch: {
        ...batchState.activeBatch,
        running: false,
      },
    };
    persistAndEmit();
  }
}

/** 写入样板并启动后台异步队列生成剩余条目 */
export function startBatchAsyncRun({ mode, config, items }) {
  stopBatchRunner();
  const batchId = `batch-${Date.now()}`;
  const planned = config.enableDiffPlan ? planBatchDifferentiation(items) : items;

  const normalizedItems = planned.map((item) => ({
    ...item,
    status: item.status === "ready" ? "ready" : "queued",
  }));

  batchState = {
    activeBatch: {
      id: batchId,
      mode,
      createdAt: new Date().toLocaleTimeString("zh-CN", { hour12: false }),
      config,
      items: normalizedItems,
      running: normalizedItems.some((it) => it.status !== "ready"),
    },
  };
  persistAndEmit();

  function stepNext() {
    const current = batchState.activeBatch;
    if (!current || current.id !== batchId || !current.running) return;
    const nextIdx = current.items.findIndex((it) => it.status === "queued" || it.status === "running");
    if (nextIdx === -1) {
      batchState = {
        ...batchState,
        activeBatch: { ...current, running: false },
      };
      persistAndEmit();
      return;
    }

    // 标为 running
    const marking = current.items.map((it, idx) => (idx === nextIdx ? { ...it, status: "running" } : it));
    batchState = {
      ...batchState,
      activeBatch: { ...current, items: marking },
    };
    persistAndEmit();

    runTimerId = setTimeout(() => {
      const latest = batchState.activeBatch;
      if (!latest || latest.id !== batchId || !latest.running) return;
      const target = latest.items[nextIdx];
      const finished = runSingleBatchItemGeneration(target, latest.config);
      const nextItems = latest.items.map((it, idx) => (idx === nextIdx ? finished : it));
      const hasMore = nextItems.some((it) => it.status === "queued");

      batchState = {
        ...batchState,
        activeBatch: {
          ...latest,
          items: nextItems,
          running: hasMore,
        },
      };
      persistAndEmit();

      if (hasMore) {
        stepNext();
      }
    }, 420);
  }

  if (batchState.activeBatch.running) {
    stepNext();
  }

  return getBatchState();
}

export function updateBatchTaskItem(itemId, patch) {
  const current = batchState.activeBatch;
  if (!current) return;
  const nextItems = current.items.map((it) => (it.id === itemId ? { ...it, ...patch } : it));
  batchState = {
    ...batchState,
    activeBatch: { ...current, items: nextItems },
  };
  persistAndEmit();
}

/** 将任务箱中勾选的条目批量正式发布到门户产品库 */
export function publishBatchTaskItems(itemIds) {
  const current = batchState.activeBatch;
  if (!current || !itemIds.length) return [];
  const idSet = new Set(itemIds);
  const publishedRecords = [];

  const nextItems = current.items.map((item) => {
    if (!idSet.has(item.id) || item.status !== "ready") return item;

    if (current.mode === "optimize" && item.editorProduct) {
      const saved = publishProductRecord(
        {
          ...item.editorProduct,
          summary: item.draftSummary,
          contentHtml: item.draftHtml,
        },
        {
          aiOptimized: true,
          aiTag: "AI优化",
          contentThin: false,
        },
      );
      publishedRecords.push(saved);
      return { ...item, status: "published", publishedBizId: saved.id };
    }

    const saved = publishProductRecord(
      {
        bizId: "",
        title: item.draftTitle || item.title,
        categoryName: item.categoryName || "产品中心",
        industry: item.industryName || item.industry || "通用工业品",
        sku: "",
        model: "",
        mainImages: (item.images || []).filter((img) => img.url && !img.url.startsWith("blob:")),
        attachments: [],
        customParams: [],
        moq: "",
        priceTiers: [],
        summary: item.draftSummary,
        contentHtml: item.draftHtml,
        thumb: /螺母/.test(item.draftTitle || item.title) ? "nut" : /螺栓|螺钉|锚栓/.test(item.draftTitle || item.title) ? "bolt" : "photo",
      },
      {
        aiOptimized: true,
        aiTag: "AI生成",
        contentThin: false,
      },
    );
    publishedRecords.push(saved);
    return { ...item, status: "published", publishedBizId: saved.id };
  });

  batchState = {
    ...batchState,
    activeBatch: { ...current, items: nextItems },
  };
  persistAndEmit();
  return publishedRecords;
}

export function clearBatchTaskBox() {
  stopBatchRunner();
  batchState = createEmptyState();
  persistAndEmit();
}
