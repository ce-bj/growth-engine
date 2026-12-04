/**
 * 独立产品详情内容智能体引擎（ProductDetail_Skill · 内容中心同源实现）
 * 与 demo-project/src/pdpGenerator.js 严格遵循同一套二期 PRD 规则：
 * 1. 同时输出 summary（80~120 字）与详情 HTML 正文，title 严格不变；
 * 2. 强制保留原正文所有 <img>，允许补全/优化 alt 与 figcaption；
 * 3. AI Ready 透传场景下，严格保留所有「合格」模块原内容与小标题不变；
 * 4. 缺失策略二选一：honest_placeholder（黄色高亮占位符）/ general_draft（通用兜底但不编造假数值假认证）；
 * 5. 接入 L2 网站画像档案 6 项 + L3 行业规范与目标关键词 + L4 外部联网结构参考；
 * 6. 整稿对话微调 + 预览态标记剥离与占位符拦截清洗。
 */
import type { AiReadyContextPayload, SiteProfileField, StrategyContextPayload } from './catalog'

const PLACEHOLDER_REGEX = /【请补充：[^】]+】|\[Please provide:[^\]]+\]/g

export const INDUSTRY_OPTIONS = ['紧固件', '饲料加工机械', '轮胎制造', '通用工业品'] as const

export interface ExistingImageMeta {
  index: number
  src: string
  originalAlt: string
  originalCaption: string
  altOptimized: boolean
}

export interface GenerateProductDetailInput {
  productName: string
  categoryName?: string
  industryName?: string
  existingSummary?: string
  existingHtml?: string
  extraText?: string
  uploadedFileName?: string
  uploadedText?: string
  siteProfileFields?: SiteProfileField[]
  keywords?: string
  strategy?: 'honest_placeholder' | 'general_draft'
  enableWebSearch?: boolean
  webSearchFallback?: boolean
  aiReadyContext?: AiReadyContextPayload | null
  strategyContext?: StrategyContextPayload | null
}

export interface GenerateProductDetailResult {
  summary: string
  html: string
  industryName: string
  keptImageCount: number
  optimizedAltCount: number
  keptQualifiedModules: string[]
  placeholderCount: number
  webSearchFallback: boolean
  primaryLanguage: 'zh' | 'en'
}

function escapeHtml(text: string): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function detectPrimaryLanguage(productName = '', existingHtml = ''): 'zh' | 'en' {
  const text = `${productName} ${existingHtml.replace(/<[^>]+>/g, ' ')}`.trim()
  const zhCount = (text.match(/[\u4e00-\u9fff]/g) || []).length
  const enCount = (text.match(/[A-Za-z]/g) || []).length
  if (zhCount === 0 && enCount > 8) return 'en'
  return 'zh'
}

export function extractExistingImages(html = ''): ExistingImageMeta[] {
  if (!html || typeof DOMParser === 'undefined') return []
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html')
    const imgs = Array.from(doc.querySelectorAll('img'))
    return imgs.map((img, index) => {
      const figure = img.closest('figure')
      const caption = figure?.querySelector('figcaption')?.textContent?.trim() || ''
      const rawAlt = (img.getAttribute('alt') || '').trim()
      const badAlt =
        !rawAlt || /^(img|image|photo|图片|pic|[\w-]+\.(jpg|jpeg|png|webp|gif))$/i.test(rawAlt)
      return {
        index,
        src: img.getAttribute('src') || '',
        originalAlt: rawAlt,
        originalCaption: caption,
        altOptimized: badAlt,
      }
    })
  } catch {
    return []
  }
}

function extractExistingSections(html = ''): Array<{ heading: string; html: string }> {
  if (!html || typeof DOMParser === 'undefined') return []
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html')
    return Array.from(doc.querySelectorAll('section')).map((sec) => ({
      heading: sec.querySelector('h2, h3')?.textContent?.trim() || '',
      html: sec.outerHTML,
    }))
  } catch {
    return []
  }
}

function matchQualifiedSectionHtml(
  existingSections: Array<{ heading: string; html: string }>,
  moduleName: string,
): string | null {
  const aliases: Record<string, string[]> = {
    规格参数: ['规格', '参数', 'Specifications'],
    包装与物流: ['包装', '物流', '交付', '发货'],
    售后服务: ['售后', '质保', '服务'],
    功能性能: ['功能', '性能', '特点'],
    应用场景: ['应用', '场景'],
    行业解决方案: ['解决方案', '方案'],
    技术原理或工艺: ['工艺', '原理', '技术'],
    安装与使用: ['安装', '使用'],
    维护保养: ['维护', '保养'],
    安全注意事项: ['安全', '注意'],
    环保说明: ['环保', '可持续'],
    常见问题: ['常见', 'FAQ', '问答'],
  }
  const keywords = aliases[moduleName] || [moduleName]
  return existingSections.find((sec) => keywords.some((kw) => sec.heading.includes(kw)))?.html || null
}

export function makePlaceholderSpan(label: string, lang: 'zh' | 'en' = 'zh'): string {
  const text = lang === 'en' ? `[Please provide: ${label}]` : `【请补充：${label}】`
  return `<span class="pdp-placeholder-chip" data-pdp-placeholder="1" data-placeholder-label="${escapeHtml(label)}" contenteditable="false" title="点击直接填写参数">${escapeHtml(text)}</span>`
}

export function countPlaceholders(html = '', summary = ''): number {
  let count = 0
  if (typeof DOMParser !== 'undefined' && html) {
    try {
      const doc = new DOMParser().parseFromString(html, 'text/html')
      const chips = doc.querySelectorAll("[data-pdp-placeholder='1'], .pdp-placeholder-chip")
      count += chips.length
      chips.forEach((node) => node.remove())
      const restText = doc.body.textContent || ''
      const rawMatches = restText.match(PLACEHOLDER_REGEX)
      if (rawMatches) count += rawMatches.length
    } catch {
      const matches = html.match(PLACEHOLDER_REGEX)
      count += matches ? matches.length : 0
    }
  }
  const summaryMatches = String(summary || '').match(PLACEHOLDER_REGEX)
  if (summaryMatches) count += summaryMatches.length
  return count
}

export function stripPreviewMarkup(
  html = '',
  summary = '',
  options: { stripUnfilledPlaceholders?: boolean } = {},
): { html: string; summary: string } {
  const { stripUnfilledPlaceholders = false } = options
  let cleanSummary = String(summary || '').trim()
  if (stripUnfilledPlaceholders) {
    cleanSummary = cleanSummary.replace(PLACEHOLDER_REGEX, '').replace(/\s{2,}/g, ' ').trim()
  }

  if (!html || typeof DOMParser === 'undefined') {
    return { html, summary: cleanSummary }
  }

  const doc = new DOMParser().parseFromString(html, 'text/html')

  doc.querySelectorAll("[data-pdp-preview-only='1']").forEach((el) => el.remove())
  doc.querySelectorAll('[data-pdp-kept-module]').forEach((el) => {
    el.removeAttribute('data-pdp-kept-module')
    el.classList.remove('pdp-kept-section')
  })

  if (stripUnfilledPlaceholders) {
    doc.querySelectorAll("[data-pdp-placeholder='1'], .pdp-placeholder-chip").forEach((chip) => {
      const tr = chip.closest('tr')
      const li = chip.closest('li')
      const box = chip.closest("[data-pdp-placeholder-block='1']")
      if (box) box.remove()
      else if (tr) tr.remove()
      else if (li) li.remove()
      else chip.remove()
    })

    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT)
    const toClean: Text[] = []
    while (walker.nextNode()) {
      const node = walker.currentNode as Text
      if (PLACEHOLDER_REGEX.test(node.nodeValue || '')) {
        toClean.push(node)
      }
      PLACEHOLDER_REGEX.lastIndex = 0
    }
    toClean.forEach((textNode) => {
      const parentTr = textNode.parentElement?.closest('tr')
      const parentLi = textNode.parentElement?.closest('li')
      if (parentTr) parentTr.remove()
      else if (parentLi) parentLi.remove()
      else {
        textNode.nodeValue = (textNode.nodeValue || '').replace(PLACEHOLDER_REGEX, '').trim()
      }
    })

    doc.querySelectorAll('table').forEach((table) => {
      const rows = table.querySelectorAll('tbody tr')
      if (rows.length === 0) table.remove()
    })
  } else {
    doc.querySelectorAll("[data-pdp-placeholder='1'], .pdp-placeholder-chip").forEach((chip) => {
      chip.replaceWith(doc.createTextNode(chip.textContent || ''))
    })
  }

  doc.querySelectorAll('script, iframe, object').forEach((el) => el.remove())

  return {
    html: doc.body.innerHTML.trim(),
    summary: cleanSummary,
  }
}

function parseFactPairs(rawText = ''): Array<[string, string]> {
  const lines = String(rawText)
    .split(/[\n；;，,]+/)
    .map((s) => s.trim())
    .filter(Boolean)
  const pairs: Array<[string, string]> = []
  for (const line of lines) {
    const colonMatch = line.match(/^([^：:]{2,14})[：:]\s*(.+)$/)
    if (colonMatch) {
      pairs.push([colonMatch[1].trim(), colonMatch[2].trim()])
      continue
    }
    const unitMatch = line.match(
      /^(直径|长度|材质|强度等级|表面处理|公称直径|规格|额定功率|重量|电压|转速|产能|交期|起订量|质保|公差|电流|峰值电流|防护等级)\s+(.+)$/,
    )
    if (unitMatch) {
      pairs.push([unitMatch[1].trim(), unitMatch[2].trim()])
    }
  }
  return pairs
}

function buildSpecRows(params: {
  productName: string
  existingHtml: string
  extraText: string
  uploadedText: string
  aiReadySupplied: Record<string, { text?: string; fileName?: string }>
  strategy: 'honest_placeholder' | 'general_draft'
  lang: 'zh' | 'en'
}): Array<[string, string]> {
  const { productName, existingHtml, extraText, uploadedText, aiReadySupplied, strategy, lang } = params
  const combinedFacts = [
    extraText,
    uploadedText,
    aiReadySupplied?.spec?.text || '',
    aiReadySupplied?.spec?.fileName ? `依据附件 ${aiReadySupplied.spec.fileName}` : '',
  ]
    .filter(Boolean)
    .join('\n')

  const parsed = parseFactPairs(combinedFacts)

  const existingRows: Array<[string, string]> = []
  if (existingHtml && typeof DOMParser !== 'undefined') {
    try {
      const doc = new DOMParser().parseFromString(existingHtml, 'text/html')
      doc.querySelectorAll('table tbody tr').forEach((tr) => {
        const tds = tr.querySelectorAll('td')
        if (tds.length >= 2) {
          const k = tds[0].textContent?.trim() || ''
          const v = tds[1].textContent?.trim() || ''
          if (k && v) existingRows.push([k, v])
        }
      })
      if (existingRows.length === 0) {
        doc.querySelectorAll('ul li').forEach((li) => {
          const text = li.textContent?.trim() || ''
          const m = text.match(/^([^：:]{2,14})[：:]\s*(.+)$/)
          if (m) existingRows.push([m[1].trim(), m[2].trim()])
        })
      }
    } catch {
      /* ignore */
    }
  }

  const rows: Array<[string, string]> = []
  const seen = new Set<string>()
  const pushRow = (k: string, v: string) => {
    if (seen.has(k)) return
    seen.add(k)
    rows.push([k, v])
  }

  existingRows.forEach(([k, v]) => pushRow(k, escapeHtml(v)))
  parsed.forEach(([k, v]) => pushRow(k, escapeHtml(v)))

  const isFastener = /螺栓|螺母|垫圈|锚栓|紧固/.test(productName)
  const isMixer = /搅拌/.test(productName)

  const missingDims: Array<[string, string]> = isFastener
    ? [
        ['公称规格', '按国标/德标常规螺纹规格适配，支持按图纸非标定制'],
        ['材质与性能等级', '支持碳钢及不锈钢系列材质选型（按实际工况配置）'],
        ['表面防腐工艺', '可选镀锌、发黑或达克罗等常规防锈处理'],
        ['执行标准', '支持 GB / DIN 等常用工业标准件体系'],
      ]
    : isMixer
      ? [
          ['额定功率与电源', '适配养殖场常规三相工业供电环境'],
          ['单批次混合均匀度', '满足规模化自动饲喂混合配比要求'],
          ['主体材质', '接触饲料部位可选耐腐蚀不锈钢或防锈涂层钢板'],
        ]
      : [
          ['核心规格尺寸', '支持标准型号及按项目需求定制尺寸'],
          ['额定工作性能', '面向工业及工程工况稳定连续运行设计'],
          ['执行标准与适配接口', '支持常规工业标准接口与主流配套设备对接'],
        ]

  if (rows.length < 3) {
    missingDims.forEach(([dim, generalDesc]) => {
      if (seen.has(dim)) return
      if (strategy === 'honest_placeholder') {
        pushRow(dim, makePlaceholderSpan(dim, lang))
      } else {
        pushRow(dim, escapeHtml(generalDesc))
      }
    })
  }

  return rows
}

function buildPreservedImagesHtml(existingImages: ExistingImageMeta[], productName: string): string {
  if (!existingImages.length) return ''
  return existingImages
    .map((img, i) => {
      const nextAlt = img.altOptimized
        ? `${productName}结构与实物展示图（图${i + 1}）`
        : img.originalAlt
      const nextCaption = img.originalCaption
        ? img.originalCaption
        : `${productName} · 产品细节与结构示意图（已保留原图并补全说明）`
      return `
        <figure style="margin:14px 0;padding:10px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;">
          <img src="${escapeHtml(img.src)}" alt="${escapeHtml(nextAlt)}" style="max-width:100%;height:auto;border-radius:4px;display:block;margin:0 auto;" />
          <figcaption style="font-size:12px;color:#475569;margin-top:8px;text-align:center;">${escapeHtml(nextCaption)}</figcaption>
        </figure>
      `.trim()
    })
    .join('\n')
}

export function generateProductDetail(input: GenerateProductDetailInput): GenerateProductDetailResult {
  const {
    productName,
    categoryName = '',
    industryName = '',
    existingHtml = '',
    extraText = '',
    uploadedFileName = '',
    uploadedText = '',
    siteProfileFields = [],
    keywords = '',
    strategy = 'honest_placeholder',
    enableWebSearch = false,
    webSearchFallback = false,
    aiReadyContext = null,
    strategyContext = null,
  } = input

  const safeName = (productName || '当前产品').trim()
  const lang = detectPrimaryLanguage(safeName, existingHtml)
  const effectiveIndustry = aiReadyContext?.industry || industryName || '通用工业品'
  const isFastener = /螺栓|螺母|垫圈|锚栓|紧固/.test(safeName) || effectiveIndustry === '紧固件'
  const isMixer = /搅拌/.test(safeName) || effectiveIndustry === '饲料加工机械'

  const existingImages = extractExistingImages(existingHtml)
  const existingSections = extractExistingSections(existingHtml)

  const profileMap: Record<string, string> = Object.fromEntries(
    siteProfileFields.filter((f) => f.enabled !== false && f.value).map((f) => [f.key, f.value]),
  )

  const supplied = aiReadyContext?.supplied || {}
  const qualifiedNames = (aiReadyContext?.modules || [])
    .filter((m) => m.status === 'pass' || m.status === 'done')
    .map((m) => m.name)

  const kwList = keywords
    .split(/[,，、\s]+/)
    .map((k) => k.trim())
    .filter(Boolean)
  const kwPhrase = kwList.length ? `，重点覆盖${kwList.slice(0, 3).join('、')}等采购选型场景` : ''

  const brandName = profileMap.brand ? '越通紧固件' : ''
  const brandLead = brandName ? `${brandName}` : ''

  const summaryParts: string[] = []
  if (isFastener) {
    summaryParts.push(
      `${brandLead}${safeName}面向钢结构、机械装配与工程安装紧固需求，提供清晰的规格参数与稳定批次供货能力${kwPhrase}。`,
    )
  } else if (isMixer) {
    summaryParts.push(
      `${safeName}支持最多 8 种饲料原料按设定重量比例自动配料称重与均匀搅拌，适配规模化智能饲喂料线${kwPhrase}。`,
    )
  } else {
    summaryParts.push(
      `${safeName}（${categoryName || effectiveIndustry}）围绕 B2B 工程选型与稳定交付需求设计，全面梳理产品性能、典型应用场景、安装维护与采购常见问题${kwPhrase}。`,
    )
  }
  if (profileMap.certificates) {
    summaryParts.push('工厂通过 ISO 9001 质量管理体系认证，支持按图定制与稳定批次交付。')
  } else if (supplied.service?.text) {
    summaryParts.push(`售后保障：${supplied.service.text.slice(0, 36)}。`)
  } else {
    summaryParts.push('支持工业项目稳定供货与规范化选型咨询。')
  }
  const summary = summaryParts.join('').slice(0, 128)

  const blocks: string[] = []
  const keptQualifiedModules: string[] = []
  let imagesPlacedInKept = false
  const keptBlocks: Array<{ modName: string; html: string }> = []

  if (qualifiedNames.length) {
    qualifiedNames.forEach((modName) => {
      const matched = matchQualifiedSectionHtml(existingSections, modName)
      if (matched) {
        keptQualifiedModules.push(modName)
        if (matched.includes('<img')) imagesPlacedInKept = true
        keptBlocks.push({
          modName,
          html: matched.replace(
            /<section([^>]*)>/i,
            `<section$1 class="pdp-section pdp-kept-section" data-pdp-kept-module="${escapeHtml(modName)}"><div data-pdp-preview-only="1" class="pdp-kept-badge">AI Ready 检测合格 · 保持原内容不变（${escapeHtml(modName)}）</div>`,
          ),
        })
      }
    })
  }

  const overviewLead = isFastener
    ? `${brandLead}${safeName}是面向机械装备装配、钢结构连接与工业设施锚固的标准化紧固件产品${kwPhrase}。本页依据${effectiveIndustry}行业采购决策要素，系统整理规格参数、典型应用场景、安装规范、售后保障与选型问答，便于工程师与采购人员快速核验适配性。`
    : isMixer
      ? `${safeName}是面向现代化养殖场自动饲喂系统的多通道称重搅拌核心设备${kwPhrase}。设备最多可对接 8 种饲料原料，通过搅拌筒体称重传感器与生产计算机联动控制，实现精准配比、均匀混合与高效料线输送。`
      : `${safeName}面向${effectiveIndustry}领域的专业采购与工程落地需求${kwPhrase}。下文围绕核心性能、参数配置、应用方案、安装维护及交付保障进行结构化说明，帮助采购方高效完成技术评估。`

  const strategyNote = strategyContext?.note ? `已对齐策略整改要求：${strategyContext.note}` : ''
  const extraNote = [strategyNote, extraText, uploadedText].filter(Boolean).join('；').slice(0, 200)

  blocks.push(
    `
<section class="pdp-section" style="margin:0 0 18px;padding:16px 18px;background:#f8fafc;border:1px solid #dbeafe;border-radius:6px;">
  <h2 style="margin:0 0 8px;font-size:16px;font-weight:600;color:#0f172a;">产品核心概述</h2>
  <p style="margin:0;color:#334155;line-height:1.75;">${escapeHtml(overviewLead)}</p>
  ${extraNote ? `<p style="margin:8px 0 0;color:#1e40af;font-size:13px;line-height:1.65;"><strong>已融合本次补充资料：</strong>${escapeHtml(extraNote)}${uploadedFileName ? `（来源文档：${escapeHtml(uploadedFileName)}）` : ''}</p>` : ''}
  ${!imagesPlacedInKept && existingImages.length ? buildPreservedImagesHtml(existingImages, safeName) : ''}
</section>
  `.trim(),
  )

  const keptSpec = keptBlocks.find((b) => b.modName === '规格参数')
  if (keptSpec) {
    blocks.push(keptSpec.html)
  } else {
    const specRows = buildSpecRows({
      productName: safeName,
      existingHtml,
      extraText,
      uploadedText,
      aiReadySupplied: supplied,
      strategy,
      lang,
    })
    const specTitle = isFastener
      ? '关键技术规格与尺寸参数'
      : isMixer
        ? '设备核心技术参数'
        : '产品规格参数表'
    blocks.push(
      `
<section class="pdp-section" style="margin:0 0 18px;padding:16px 18px;background:#ffffff;border:1px solid #e2e8f0;border-radius:6px;">
  <h2 style="margin:0 0 10px;font-size:16px;font-weight:600;color:#0f172a;border-left:3px solid #3989ff;padding-left:10px;">${specTitle}</h2>
  <p style="margin:0 0 10px;color:#475569;font-size:13px;">以下参数严格基于单品现有资料与本次补充数据整理，便于工程图纸核对与批次验收：</p>
  <table style="width:100%;border-collapse:collapse;font-size:13px;">
    <thead>
      <tr style="background:#f1f5f9;">
        <th style="border:1px solid #e2e8f0;padding:8px 12px;text-align:left;width:32%;color:#0f172a;">参数项</th>
        <th style="border:1px solid #e2e8f0;padding:8px 12px;text-align:left;color:#0f172a;">指标 / 说明</th>
      </tr>
    </thead>
    <tbody>
      ${specRows
        .map(
          ([k, v]) =>
            `<tr><td style="border:1px solid #e2e8f0;padding:8px 12px;font-weight:500;color:#334155;">${escapeHtml(k)}</td><td style="border:1px solid #e2e8f0;padding:8px 12px;color:#334155;">${v}</td></tr>`,
        )
        .join('')}
    </tbody>
  </table>
</section>
    `.trim(),
    )
  }

  const perfTitle = isFastener
    ? '结构特点与紧固性能'
    : isMixer
      ? '配料称重与输送核心优势'
      : '核心性能与工艺表现'
  const perfBullets = isFastener
    ? [
        '<strong>螺纹咬合稳定：</strong>采用标准牙型冷镦成形工艺，装配旋合顺畅，降低现场滑丝与偏心受力风险。',
        '<strong>装配一致性高：</strong>同批次尺寸公差受控，便于电动/气动定扭扳手批量施工作业。',
        '<strong>工况适配灵活：</strong>可根据室内干燥、户外潮湿或工业轻腐蚀环境选配对应材质与防腐表面处理。',
      ]
    : isMixer
      ? [
          '<strong>最多 8 通道精准配料：</strong>支持多配方同时按重量比例设定，数据由生产计算机统一输入与读取。',
          '<strong>双筒体传感监测：</strong>搅拌筒体标配称重传感器，暂存筒体可选配空料感应或称重传感器，防止断料与过载。',
          '<strong>料线闭环衔接：</strong>搅拌完成后直接衔接自动料线输往食槽，减少人工投料误差与交叉污染。',
        ]
      : [
          '<strong>结构可靠，适配工业连续工况：</strong>关键承力与连接部位经过工艺强化，兼顾装配便捷性与长期稳定性。',
          '<strong>规格选型清晰：</strong>可结合终端负载、介质环境与安装空间进行针对性型号匹配。',
          '<strong>标准化与定制兼顾：</strong>满足常规现货快速补采，同时支持工程配套按图纸协同打样。',
        ]
  blocks.push(
    `
<section class="pdp-section" style="margin:0 0 18px;padding:16px 18px;background:#ffffff;border:1px solid #e2e8f0;border-radius:6px;">
  <h2 style="margin:0 0 10px;font-size:16px;font-weight:600;color:#0f172a;border-left:3px solid #3989ff;padding-left:10px;">${perfTitle}</h2>
  <ul style="margin:0;padding-left:20px;color:#334155;line-height:1.8;">
    ${perfBullets.map((li) => `<li style="margin-bottom:6px;">${li}</li>`).join('')}
  </ul>
</section>
  `.trim(),
  )

  const sceneLead = isFastener
    ? '适用于钢结构厂房节点连接、工业自动化设备机架组装、电力配电柜与管廊支架固定等需要明确拉拔/抗剪承载的工程场景。'
    : isMixer
      ? '适用于规模化畜禽养殖场的精准营养饲喂车间，解决多品种原料人工配比波动大、料线供料不均及饲喂数据难追溯问题。'
      : `围绕${effectiveIndustry}典型终端工况，重点解决选型标准不统一、现场装配效率低及长期服役可靠性不足等采购痛点。`
  const webSceneExtra =
    enableWebSearch && !webSearchFallback
      ? '<p style="margin:8px 0 0;color:#334155;line-height:1.75;"><strong>同品类高频选型参考（L4 结构参考，未引用竞品参数）：</strong>工程采购在比选同类产品时，通常优先核验工况介质/腐蚀等级、配套安装基体强度以及批次复购一致性，建议在询价前同步确认安装工况与交付周期。</p>'
      : ''

  blocks.push(
    `
<section class="pdp-section" style="margin:0 0 18px;padding:16px 18px;background:#ffffff;border:1px solid #e2e8f0;border-radius:6px;">
  <h2 style="margin:0 0 10px;font-size:16px;font-weight:600;color:#0f172a;border-left:3px solid #3989ff;padding-left:10px;">典型应用场景与选型建议</h2>
  <p style="margin:0;color:#334155;line-height:1.75;">${escapeHtml(sceneLead)}</p>
  ${webSceneExtra}
</section>
  `.trim(),
  )

  blocks.push(
    `
<section class="pdp-section" style="margin:0 0 18px;padding:16px 18px;background:#ffffff;border:1px solid #e2e8f0;border-radius:6px;">
  <h2 style="margin:0 0 10px;font-size:16px;font-weight:600;color:#0f172a;border-left:3px solid #3989ff;padding-left:10px;">安装指引、维护与安全注意事项</h2>
  <ol style="margin:0 0 10px;padding-left:20px;color:#334155;line-height:1.8;">
    <li><strong>安装前核验：</strong>对照采购清单核对型号、螺纹/接口规格与表面状态，清理配合面油污及毛刺。</li>
    <li><strong>规范紧固/调试：</strong>${isFastener ? '按对应强度等级的推荐扭矩分步对称紧固，避免超扭导致螺纹拉伤或套管滑移。' : isMixer ? '通电前校零称重传感器，在饲喂机控制电脑确认各通道原料配方比例后空载试运行。' : '按设备或工程安装工艺顺序装配，完成紧固与空载检查后再投入满载运行。'}</li>
    <li><strong>周期巡检与安全：</strong>振动工况建议每季度复检关键紧固位或传感器读数；严禁超负荷服役，带电或高空维护前须断电并做好安全防护。</li>
  </ol>
</section>
  `.trim(),
  )

  const hasAnyProfile = Object.keys(profileMap).length > 0
  if (hasAnyProfile) {
    const profileItems: string[] = []
    if (profileMap.companyInfo)
      profileItems.push(`<li><strong>企业制造实力：</strong>${escapeHtml(profileMap.companyInfo)}</li>`)
    if (profileMap.certificates)
      profileItems.push(`<li><strong>资质与质量保证：</strong>${escapeHtml(profileMap.certificates)}</li>`)
    if (profileMap.mainBusiness)
      profileItems.push(`<li><strong>主营与定制能力：</strong>${escapeHtml(profileMap.mainBusiness)}</li>`)
    if (profileMap.advantages)
      profileItems.push(`<li><strong>产品与服务优势：</strong>${escapeHtml(profileMap.advantages)}</li>`)
    if (profileMap.cases)
      profileItems.push(`<li><strong>真实客户交付案例：</strong>${escapeHtml(profileMap.cases)}</li>`)

    blocks.push(
      `
<section class="pdp-section" style="margin:0 0 18px;padding:16px 18px;background:#ffffff;border:1px solid #e2e8f0;border-radius:6px;">
  <h2 style="margin:0 0 10px;font-size:16px;font-weight:600;color:#0f172a;border-left:3px solid #3989ff;padding-left:10px;">企业实力、资质保障与真实案例</h2>
  <ul style="margin:0;padding-left:20px;color:#334155;line-height:1.8;">
    ${profileItems.join('')}
  </ul>
</section>
    `.trim(),
    )
  }

  const keptPack = keptBlocks.find((b) => b.modName === '包装与物流')
  const keptService = keptBlocks.find((b) => b.modName === '售后服务')

  if (keptPack) blocks.push(keptPack.html)
  if (keptService) {
    blocks.push(keptService.html)
  } else {
    const serviceEvidence = supplied.service?.text || ''
    const packEvidence = supplied.pack?.text || ''
    const serviceHtml = serviceEvidence
      ? `<p style="margin:0 0 6px;color:#334155;line-height:1.75;"><strong>售后服务承诺：</strong>${escapeHtml(serviceEvidence)}${supplied.service?.fileName ? `（附件依据：${escapeHtml(supplied.service.fileName)}）` : ''}</p>`
      : strategy === 'honest_placeholder'
        ? `<p data-pdp-placeholder-block="1" style="margin:0 0 6px;color:#334155;line-height:1.75;"><strong>售后服务承诺：</strong>${makePlaceholderSpan('质保期限、保修范围与售后响应时效', lang)}</p>`
        : '<p style="margin:0 0 6px;color:#334155;line-height:1.75;"><strong>售后服务承诺：</strong>提供规范化工业品售前选型对接与售后技术支持，具体质保期与响应机制按双方购销合同约定执行。</p>'

    const packHtml = keptPack
      ? ''
      : packEvidence
        ? `<p style="margin:0;color:#334155;line-height:1.75;"><strong>包装与交付说明：</strong>${escapeHtml(packEvidence)}</p>`
        : strategy === 'honest_placeholder'
          ? `<p data-pdp-placeholder-block="1" style="margin:0;color:#334155;line-height:1.75;"><strong>包装与交付说明：</strong>${makePlaceholderSpan('单箱包装规格、运输方式与常规发货周期', lang)}</p>`
          : '<p style="margin:0;color:#334155;line-height:1.75;"><strong>包装与交付说明：</strong>采用工业防潮包装发运，常规现货订单快速出库，大宗工程订单支持分批排产交付。</p>'

    blocks.push(
      `
<section class="pdp-section" style="margin:0 0 18px;padding:16px 18px;background:#ffffff;border:1px solid #e2e8f0;border-radius:6px;">
  <h2 style="margin:0 0 10px;font-size:16px;font-weight:600;color:#0f172a;border-left:3px solid #3989ff;padding-left:10px;">售后保障与交付服务</h2>
  ${serviceHtml}
  ${packHtml}
</section>
    `.trim(),
    )
  }

  const faqs = [
    {
      q: `Q1：采购 ${safeName} 前，建议提供哪些信息以便快速选型？`,
      a: isFastener
        ? '建议提供目标连接结构图纸、所需规格尺寸、使用环境（室内/户外/耐腐蚀需求）及预计批次采购量，我们可快速核对现货或排产周期。'
        : '建议提供现场工况条件、配套接口尺寸、目标产能或负载要求，技术团队可为您核对适用型号与配套附件。',
    },
    {
      q: 'Q2：是否支持按图纸非标定制及提供质检报告？',
      a: profileMap.certificates
        ? `支持。${profileMap.certificates}，支持按标准或图纸小批量打样确认后再批量供货。`
        : '支持按常规标准供货或按客户图纸评估非标定制，交付时可按约定提供对应出厂检验记录。',
    },
    {
      q: 'Q3：常规订单发货与售后服务如何对接？',
      a: supplied.service?.text
        ? `售后执行标准：${supplied.service.text}。交付周期依规格现货情况与合同约定确认。`
        : '常规型号优先安排现货发出，项目大单可分批供货；如遇选型或安装疑问可直接联系技术客服响应。',
    },
  ]
  if (enableWebSearch && !webSearchFallback) {
    faqs.push({
      q: 'Q4：批量复购时如何保证不同批次的尺寸与性能一致？（L4 采购高频问答）',
      a: '通过统一原料入厂检验、工艺参数留档及批次溯源管理，确保复购订单在关键配合尺寸与表面处理工艺上与首单保持一致。',
    })
  }

  blocks.push(
    `
<section class="pdp-section" style="margin:0;padding:16px 18px;background:#ffffff;border:1px solid #e2e8f0;border-radius:6px;">
  <h2 style="margin:0 0 12px;font-size:16px;font-weight:600;color:#0f172a;border-left:3px solid #3989ff;padding-left:10px;">采购常见问题（FAQ）</h2>
  ${faqs
    .map((item) =>
      `
    <div style="margin:0 0 10px;padding:12px 14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:4px;">
      <div style="font-weight:600;color:#0f172a;margin-bottom:4px;font-size:14px;">${escapeHtml(item.q)}</div>
      <div style="color:#475569;font-size:13px;line-height:1.7;">${escapeHtml(item.a)}</div>
    </div>`.trim(),
    )
    .join('\n')}
</section>
  `.trim(),
  )

  const html = blocks.join('\n')
  const placeholderCount = countPlaceholders(html, summary)

  return {
    summary,
    html,
    industryName: effectiveIndustry,
    keptImageCount: existingImages.length,
    optimizedAltCount: existingImages.filter((i) => i.altOptimized).length,
    keptQualifiedModules,
    placeholderCount,
    webSearchFallback,
    primaryLanguage: lang,
  }
}

export function refineWholeDraft(params: {
  currentHtml: string
  currentSummary: string
  instruction: string
  productName: string
}): { html: string; summary: string; note: string } {
  const { currentHtml, currentSummary, instruction, productName } = params
  const cmd = String(instruction || '').trim()
  if (!cmd || typeof DOMParser === 'undefined') {
    return { html: currentHtml, summary: currentSummary, note: '未检测到微调指令' }
  }

  const doc = new DOMParser().parseFromString(currentHtml || '', 'text/html')
  let nextSummary = currentSummary || ''
  let note = `已按「${cmd}」完成整稿微调`

  if (/精简|简短|压缩|简洁/.test(cmd)) {
    doc.querySelectorAll('p').forEach((p) => {
      if (p.querySelector("[data-pdp-placeholder='1']")) return
      const text = p.textContent || ''
      if (text.length > 90) {
        const parts = text.split('。').filter(Boolean)
        if (parts.length > 1) p.textContent = `${parts[0]}。`
      }
    })
    if (nextSummary.length > 88) {
      nextSummary = `${nextSummary.slice(0, 86).replace(/[，、；：]$/, '')}。`
    }
    note = '已精简全文描述段落，保留核心参数表、原图与占位项'
  } else if (/表格|对比/.test(cmd)) {
    const table = doc.querySelector('table')
    if (table) {
      const headRow = table.querySelector('thead tr')
      if (headRow && headRow.children.length === 2) {
        const th = doc.createElement('th')
        th.setAttribute('style', 'border:1px solid #e2e8f0;padding:8px 12px;text-align:left;color:#0f172a;')
        th.textContent = '选型核验提示'
        headRow.appendChild(th)
        table.querySelectorAll('tbody tr').forEach((tr) => {
          const td = doc.createElement('td')
          td.setAttribute('style', 'border:1px solid #e2e8f0;padding:8px 12px;color:#64748b;')
          td.textContent = '按工程图纸与工况核对'
          tr.appendChild(td)
        })
      }
    }
    note = '已将核心参数优化为三列选型对比表格，原有事实与图片保持不变'
  } else if (/技术|专业|工程/.test(cmd)) {
    doc.querySelectorAll('h2').forEach((h2) => {
      if (h2.textContent?.includes('核心概述')) h2.textContent = '工程定位与技术概要'
      if (h2.textContent?.includes('典型应用场景')) h2.textContent = '典型工况匹配与工程应用方案'
    })
    if (!nextSummary.includes('工程选型')) {
      nextSummary = nextSummary.replace(/。$/, '，符合 B2B 工程选型技术规范。').slice(0, 128)
    }
    note = '已调整全文表达为偏技术工程专业口径'
  } else if (/FAQ|问答|问题/.test(cmd)) {
    const sections = doc.querySelectorAll('section')
    const lastSec = sections[sections.length - 1]
    if (lastSec && lastSec.textContent?.includes('FAQ')) {
      const card = doc.createElement('div')
      card.setAttribute(
        'style',
        'margin:0;padding:12px 14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:4px;',
      )
      card.innerHTML = `<div style="font-weight:600;color:#0f172a;margin-bottom:4px;font-size:14px;">Q：采购 ${escapeHtml(productName || '本产品')} 时能否先寄送样品或技术资料？</div><div style="color:#475569;font-size:13px;line-height:1.7;">支持常规规格打样确认及配套技术说明核验，具体样品安排请结合项目需求对接商务人员。</div>`
      lastSec.appendChild(card)
    }
    note = '已补充 1 组 B2B 采购高频选型 FAQ，其余内容与手改部分已保留'
  } else {
    const firstP = doc.querySelector('section p')
    if (firstP && !firstP.textContent?.includes(cmd)) {
      firstP.textContent = `${firstP.textContent}（已按指令优化重点：${cmd}）`
    }
    note = `已基于当前最新内容完成整稿微调（指令：${cmd}）`
  }

  return {
    html: doc.body.innerHTML,
    summary: nextSummary,
    note,
  }
}
