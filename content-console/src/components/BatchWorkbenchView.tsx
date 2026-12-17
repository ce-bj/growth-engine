import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  FileSpreadsheet,
  Globe,
  Layers,
  ShieldAlert,
  ShieldCheck,
  Shuffle,
  Sparkles,
  Upload,
} from 'lucide-react'
import { useStore } from '../store'
import type { BatchSkuRow, RiskLevel } from '../v2/types'

export function BatchWorkbenchView({ initialStep }: { initialStep?: 1 | 2 | 3 }) {
  const {
    batchJob,
    updateBatchJob,
    publishBatchGreenItems,
    openBatchRowInCanvas,
    addKnowledgeFact,
    navigate,
    showToast,
    aiCompliantCount,
    totalSiteSkus,
  } = useStore()

  const [riskTab, setRiskTab] = useState<RiskLevel>('green')
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    batchJob.rows.filter((r) => r.risk === 'green' && !r.published).map((r) => r.id),
  )
  const [activeRowId, setActiveRowId] = useState<string>(batchJob.rows[0]?.id || '')
  const [previewMode, setPreviewMode] = useState<'after' | 'diff'>('after')
  const [yellowFillDraft, setYellowFillDraft] = useState<Record<string, string>>({})
  const [publishedBannerCount, setPublishedBannerCount] = useState<number>(0)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (initialStep && initialStep !== batchJob.step && batchJob.step === 1 && initialStep === 3) {
      updateBatchJob((prev) => ({ ...prev, step: 3, progressCount: prev.totalCount }))
    }
  }, [batchJob.step, initialStep, updateBatchJob])

  // Step 2 模拟后台并发生产推进
  useEffect(() => {
    if (batchJob.step !== 2) return
    const timer = window.setInterval(() => {
      updateBatchJob((prev) => {
        if (prev.step !== 2) return prev
        const nextCount = Math.min(prev.totalCount, prev.progressCount + 4)
        if (nextCount >= prev.totalCount) {
          return { ...prev, progressCount: prev.totalCount, step: 3 }
        }
        return { ...prev, progressCount: nextCount }
      })
    }, 260)
    return () => window.clearInterval(timer)
  }, [batchJob.step, updateBatchJob])

  // 按当前风险档位过滤
  const greenRows = useMemo(() => batchJob.rows.filter((r) => r.risk === 'green'), [batchJob.rows])
  const yellowRows = useMemo(() => batchJob.rows.filter((r) => r.risk === 'yellow'), [batchJob.rows])
  const redRows = useMemo(() => batchJob.rows.filter((r) => r.risk === 'red'), [batchJob.rows])

  // 当新 SKU 转入绿灯（如导入总规格表或原地补参后）自动勾选进待发布列表
  useEffect(() => {
    const unpublishedGreens = greenRows.filter((r) => !r.published).map((r) => r.id)
    if (unpublishedGreens.length === 0) return
    setSelectedIds((prev) => {
      const missing = unpublishedGreens.filter((id) => !prev.includes(id))
      return missing.length > 0 ? [...prev, ...missing] : prev
    })
  }, [greenRows])

  // 绿灯总篇数在批发布前后保持一致（绿灯明细行 + 同系列隐藏标准绿灯 SKU）
  const totalGreenCount = greenRows.length + batchJob.extraCount
  const unpublishedGreenRows = greenRows.filter((r) => !r.published)
  const unpublishedGreenDisplayCount =
    unpublishedGreenRows.length + (batchJob.publishedGreenCount === 0 ? batchJob.extraCount : 0)

  const visibleRows = riskTab === 'green' ? greenRows : riskTab === 'yellow' ? yellowRows : redRows

  const activeRow: BatchSkuRow | null = useMemo(() => {
    const found = visibleRows.find((r) => r.id === activeRowId)
    return found || visibleRows[0] || batchJob.rows[0] || null
  }, [activeRowId, batchJob.rows, visibleRows])

  // 模拟导入总规格表：一次性填满共用事实与部分单品缺失参数
  const handleDemoSpecImport = () => {
    updateBatchJob((prev) => ({
      ...prev,
      sharedFacts: prev.sharedFacts.map((f) => {
        if (f.key === 'packaging') {
          return {
            ...f,
            value: '内盒 100 套 / 标准瓦楞外箱防潮缠膜发运，常规现货 48 小时内发出，工程单支持整托直发',
            status: 'ready',
            sourceLabel: '自动提取 · 《越通2026螺栓总规格表.xlsx》',
          }
        }
        if (f.key === 'standard_finish') {
          return {
            ...f,
            value: '执行 GB/T 5783 / DIN 933 标准，表面可选环保蓝白镀锌（盐雾 ≥ 48h）或达克罗（≥ 500h）',
            status: 'ready',
            sourceLabel: '自动提取 · 《越通2026螺栓总规格表.xlsx》',
          }
        }
        return f
      }),
      rows: prev.rows.map((r) => {
        if (r.id === 'br-5') {
          return {
            ...r,
            torque: '14–16 N·m',
          }
        }
        return r
      }),
    }))
    showToast('已从《越通2026螺栓总规格表.xlsx》自动抽取 2 项系列共用事实与单品推荐扭矩，24 篇同步生效')
  }

  const handleRealFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    if (!f) return
    handleDemoSpecImport()
    showToast(`已解析附件「${f.name}」，自动回填系列共用事实与单品差异表`)
    e.target.value = ''
  }

  const updateSharedFact = (key: string, val: string) => {
    updateBatchJob((prev) => ({
      ...prev,
      sharedFacts: prev.sharedFacts.map((f) =>
        f.key === key
          ? {
              ...f,
              value: val,
              status: val.trim() ? 'ready' : 'missing',
              sourceLabel: val.trim() ? '本次集中补录（生效 24 篇）' : '缺失 · 填 1 次生效 24 篇',
            }
          : f,
      ),
    }))
  }

  const updateSkuField = (rowId: string, field: 'material' | 'dimension' | 'torque', val: string) => {
    updateBatchJob((prev) => ({
      ...prev,
      rows: prev.rows.map((r) => (r.id === rowId ? { ...r, [field]: val } : r)),
    }))
  }

  const startBatchGenerate = () => {
    // 根据最新补参动态重新计算每条的风险灯状态与正文
    updateBatchJob((prev) => {
      const packVal = prev.sharedFacts.find((f) => f.key === 'packaging')?.value.trim() || ''
      const stdVal = prev.sharedFacts.find((f) => f.key === 'standard_finish')?.value.trim() || ''
      const nextRows = prev.rows.map((r) => {
        if (r.risk === 'red') return r
        const missing: string[] = []
        if (!r.material.trim()) missing.push('材质等级')
        if (!r.dimension.trim()) missing.push('关键尺寸')
        if (!r.torque.trim()) missing.push('推荐安装扭矩')
        const isGreen = prev.missingStrategy === 'general_draft' || missing.length === 0
        const nextHtml = r.generatedHtml
          .replace(
            /内盒 100 套 \/ 标准瓦楞外箱防潮缠膜发运，常备现货 48 小时内发出/g,
            packVal || '内盒 100 套 / 标准瓦楞外箱防潮缠膜发运，常备现货 48 小时内发出',
          )
          .replace(
            /GB\/T 5783 \/ DIN 933 环保蓝白镀锌（中性盐雾 ≥ 48h）/g,
            stdVal || 'GB/T 5783 / DIN 933 环保蓝白镀锌（中性盐雾 ≥ 48h）',
          )
        return {
          ...r,
          risk: isGreen ? ('green' as RiskLevel) : ('yellow' as RiskLevel),
          placeholderLabels: isGreen ? [] : missing,
          riskReason: isGreen ? undefined : `含 ${missing.length} 处黄色参数占位符（${missing.join(' / ')}）待确认`,
          generatedHtml:
            isGreen && r.torque.trim()
              ? nextHtml.replace(
                  /<span class="pdp-placeholder-chip"[^>]*>【请补充：推荐安装扭矩】<\/span>/g,
                  `${r.torque} <span class="cc-cite-chip" data-quote="来自批量补参表集中录入">源:补参表</span>`,
                )
              : nextHtml,
        }
      })

      return {
        ...prev,
        step: 2,
        progressCount: 4,
        rows: nextRows,
      }
    })
    setPublishedBannerCount(0)
  }

  const handlePublishAllGreen = () => {
    const ids = unpublishedGreenRows.map((r) => r.id)
    const count = publishBatchGreenItems(ids, true)
    if (count > 0) {
      setPublishedBannerCount((c) => c + count)
      setSelectedIds([])
    }
  }

  const handleRandomSample = () => {
    const pool = greenRows.filter((r) => r.id !== activeRow?.id)
    if (pool.length === 0) return
    const picked = pool[Math.floor(Math.random() * pool.length)]
    setRiskTab('green')
    setActiveRowId(picked.id)
    setPreviewMode('diff')
    showToast(`已随机抽检「${picked.name}」，可核对改前后对比与事实出处`)
  }

  const handleInlineFillYellow = (row: BatchSkuRow) => {
    const filledVal = (yellowFillDraft[row.id] || '').trim()
    if (!filledVal) return
    updateBatchJob((prev) => ({
      ...prev,
      rows: prev.rows.map((r) => {
        if (r.id !== row.id) return r
        return {
          ...r,
          torque: r.torque || filledVal,
          material: r.material || filledVal,
          risk: 'green',
          riskReason: undefined,
          placeholderLabels: [],
          generatedHtml: r.generatedHtml.replace(
            /<span class="pdp-placeholder-chip"[^>]*>【请补充：[^】]+】<\/span>/g,
            `${filledVal} <span class="cc-cite-chip" data-quote="审核台黄灯原地补参并同步沉淀知识库">源:补参沉淀</span>`,
          ),
          factChecks: [
            ...r.factChecks,
            { fact: filledVal, source: '审核台原地补录', quote: `「${row.name}」现场补录参数：${filledVal}` },
          ],
        }
      }),
    }))
    if (batchJob.syncToKb) {
      addKnowledgeFact({
        domain: 'product',
        label: `${row.name} · 补录规格参数`,
        value: filledVal,
        quote: `“${row.name}：${filledVal}”（批量审核台黄灯原地补齐，自动同步产品库）`,
        sourceLabel: '批量审核台 · 生产即沉淀',
      })
    }
    setYellowFillDraft((prev) => ({ ...prev, [row.id]: '' }))
    setRiskTab('green')
    setActiveRowId(row.id)
    showToast(`「${row.name}」已补齐缺失参数并自动转入 [绿灯] 队列，同步沉淀至企业知识库`)
  }

  const handleBatchStripYellow = () => {
    const targets = yellowRows.filter((r) => !r.published)
    if (targets.length === 0) return
    updateBatchJob((prev) => ({
      ...prev,
      rows: prev.rows.map((r) =>
        r.risk === 'yellow' && !r.published
          ? {
              ...r,
              risk: 'green',
              riskReason: undefined,
              placeholderLabels: [],
              generatedHtml: r.generatedHtml.replace(
                /<tr><td>[^<]*<\/td><td><span class="pdp-placeholder-chip"[\s\S]*?<\/tr>/g,
                '',
              ),
            }
          : r,
      ),
    }))
    setRiskTab('green')
    showToast(`已安全剔除 ${targets.length} 篇黄灯中的未填占位行并全部转为 [绿灯]，严禁占位文案流入官网`)
  }

  const readinessPercent = (r: BatchSkuRow) => {
    const sharedFilled = batchJob.sharedFacts.filter((f) => f.status === 'ready').length
    const skuFilled = [r.material, r.dimension, r.torque].filter((x) => x.trim()).length
    return Math.round(((sharedFilled + skuFilled) / (batchJob.sharedFacts.length + 3)) * 100)
  }

  return (
    <div className="v2-page v2-batch-page">
      {/* 顶栏与 3 步工业流水线进度 */}
      <header className="v2-batch-head">
        <div className="v2-batch-head-left">
          <button
            type="button"
            className="cc-back-btn"
            onClick={() => navigate({ name: 'war-room' })}
          >
            <ArrowLeft size={15} />
            <span>返回作战台</span>
          </button>
          <span className="cc-bar-sep" aria-hidden />
          <div>
            <h1>批量治理：{batchJob.seriesName}（{batchJob.totalCount} 个产品）</h1>
            <span className="v2-batch-sub">来源：{batchJob.sourceLabel} · 一次性算齐物料预算，按红黄绿分级审核</span>
          </div>
        </div>

        <ol className="v2-stepper" aria-label="批量生产步骤">
          <li
            className={batchJob.step === 1 ? 'is-current' : 'is-done'}
            onClick={() => batchJob.step !== 2 && updateBatchJob((p) => ({ ...p, step: 1 }))}
          >
            <span className="v2-step-num">{batchJob.step > 1 ? <Check size={12} /> : '1'}</span>
            <span>一次性批量补参</span>
          </li>
          <li className={batchJob.step === 2 ? 'is-current' : batchJob.step > 2 ? 'is-done' : ''}>
            <span className="v2-step-num">{batchJob.step > 2 ? <Check size={12} /> : '2'}</span>
            <span>后台并发生成</span>
          </li>
          <li
            className={batchJob.step === 3 ? 'is-current' : ''}
            onClick={() => batchJob.step === 3 && updateBatchJob((p) => ({ ...p, step: 3 }))}
          >
            <span className="v2-step-num">3</span>
            <span>红黄绿分级审核</span>
          </li>
        </ol>
      </header>

      {/* ====================== STEP 1：一次性物料预算 & 批量补参表 ====================== */}
      {batchJob.step === 1 && (
        <div className="v2-batch-step1">
          {/* 智能提料条 */}
          <section className="v2-sheet v2-extract-bar">
            <div className="v2-extract-left">
              <span className="ai-mark">AI 智能提料</span>
              <div>
                <strong>上传系列总规格书 / 产品样本 PDF / Excel 报价表，一次自动填满下方共用事实与单品表</strong>
                <p>已自动从企业知识画像预填 2 项共用事实；仅需补齐剩余 2 项即可一次驱动全部 24 篇，不再中途反复打断。</p>
              </div>
            </div>
            <div className="v2-extract-acts">
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv,.pdf,.doc,.docx,.txt"
                style={{ display: 'none' }}
                onChange={handleRealFileUpload}
              />
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={13} />
                <span>上传本地文档</span>
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleDemoSpecImport}
              >
                <FileSpreadsheet size={13} />
                <span>一键演示：导入《2026螺栓总规格表.xlsx》</span>
              </button>
            </div>
          </section>

          {/* 模块 A：系列共用事实（填 1 次生效全系列 24 篇） */}
          <section className="v2-sheet">
            <div className="v2-sheet-head">
              <div className="v2-sheet-title">
                <h2>一、系列共用事实（填 1 次，生效全部 {batchJob.totalCount} 篇，告别重复录入）</h2>
              </div>
              <div className="v2-lang-checks">
                <span>目标发布站点：</span>
                <label>
                  <input
                    type="checkbox"
                    checked={batchJob.targetLangs.zh}
                    onChange={(e) =>
                      updateBatchJob((p) => ({
                        ...p,
                        targetLangs: { ...p.targetLangs, zh: e.target.checked },
                      }))
                    }
                  />
                  <span>中文主站</span>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={batchJob.targetLangs.en}
                    onChange={(e) =>
                      updateBatchJob((p) => ({
                        ...p,
                        targetLangs: { ...p.targetLangs, en: e.target.checked },
                      }))
                    }
                  />
                  <span>
                    <Globe size={12} style={{ verticalAlign: '-1px', marginRight: 3 }} />
                    同步派生英语站草稿（锁术语库）
                  </span>
                </label>
              </div>
            </div>

            <div className="v2-table-wrap">
              <table className="v2-grid-table">
                <thead>
                  <tr>
                    <th style={{ width: '22%' }}>共用事实项</th>
                    <th>当前值 / 集中补充输入</th>
                    <th style={{ width: '22%' }}>状态与事实来源</th>
                  </tr>
                </thead>
                <tbody>
                  {batchJob.sharedFacts.map((f) => (
                    <tr key={f.key} className={f.status === 'missing' ? 'is-missing-row' : ''}>
                      <td className="v2-td-bold">{f.label}</td>
                      <td>
                        {f.key === 'company_cert' || f.key === 'after_sales' ? (
                          <div className="v2-readonly-fact">{f.value}</div>
                        ) : (
                          <input
                            className="v2-cell-input"
                            value={f.value}
                            placeholder={f.placeholder}
                            onChange={(e) => updateSharedFact(f.key, e.target.value)}
                          />
                        )}
                      </td>
                      <td>
                        <span className={`v2-pill-status ${f.status === 'ready' ? 'is-ok' : 'is-warn'}`}>
                          {f.status === 'ready' ? '已就绪' : '缺失 · 需补充'}
                        </span>
                        <div className="v2-src-sub">{f.sourceLabel}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* 模块 B：单品差异参数表 */}
          <section className="v2-sheet">
            <div className="v2-sheet-head">
              <div className="v2-sheet-title">
                <h2>二、单品差异参数表（仅列出真正缺失的硬字段，支持 Excel 复制粘贴）</h2>
              </div>
              <div className="v2-strategy-inline">
                <span>未填格缺失策略：</span>
                <label className={batchJob.missingStrategy === 'honest_placeholder' ? 'is-on' : ''}>
                  <input
                    type="radio"
                    name="batch-strategy"
                    checked={batchJob.missingStrategy === 'honest_placeholder'}
                    onChange={() =>
                      updateBatchJob((p) => ({ ...p, missingStrategy: 'honest_placeholder' }))
                    }
                  />
                  <span>诚实留白（未填格进黄灯确认，绝不编造）</span>
                </label>
                <label className={batchJob.missingStrategy === 'general_draft' ? 'is-on' : ''}>
                  <input
                    type="radio"
                    name="batch-strategy"
                    checked={batchJob.missingStrategy === 'general_draft'}
                    onChange={() =>
                      updateBatchJob((p) => ({ ...p, missingStrategy: 'general_draft' }))
                    }
                  />
                  <span>行业通用说明（仍禁编精确数）</span>
                </label>
              </div>
            </div>

            <div className="v2-table-wrap">
              <table className="v2-grid-table">
                <thead>
                  <tr>
                    <th style={{ width: '19%' }}>产品名称 / SKU</th>
                    <th style={{ width: '17%' }}>原图与诊断</th>
                    <th style={{ width: '18%' }}>材质与强度等级</th>
                    <th style={{ width: '18%' }}>关键规格尺寸</th>
                    <th style={{ width: '16%' }}>推荐安装扭矩</th>
                    <th style={{ width: '12%' }}>资料就绪度</th>
                  </tr>
                </thead>
                <tbody>
                  {batchJob.rows.map((r) => {
                    const pct = readinessPercent(r)
                    return (
                      <tr key={r.id}>
                        <td>
                          <div className="v2-td-bold">{r.name}</div>
                          <div className="v2-mono-sub">{r.code}</div>
                        </td>
                        <td>
                          <div className="v2-diag-sub">
                            原图 {r.imageCount} 张 · {r.diagnosisTag}
                          </div>
                        </td>
                        <td>
                          <input
                            className={`v2-cell-input${!r.material.trim() ? ' is-empty' : ''}`}
                            value={r.material}
                            placeholder="点击输入材质..."
                            onChange={(e) => updateSkuField(r.id, 'material', e.target.value)}
                          />
                        </td>
                        <td>
                          <input
                            className={`v2-cell-input${!r.dimension.trim() ? ' is-empty' : ''}`}
                            value={r.dimension}
                            placeholder="点击输入尺寸..."
                            onChange={(e) => updateSkuField(r.id, 'dimension', e.target.value)}
                          />
                        </td>
                        <td>
                          <input
                            className={`v2-cell-input${!r.torque.trim() ? ' is-empty' : ''}`}
                            value={r.torque}
                            placeholder="留空则诚实留白"
                            onChange={(e) => updateSkuField(r.id, 'torque', e.target.value)}
                          />
                        </td>
                        <td>
                          <div className="v2-readiness-cell">
                            <span className={`v2-mono-pct${pct >= 85 ? ' is-ok' : ' is-warn'}`}>{pct}%</span>
                            <div className="v2-mini-bar">
                              <div style={{ width: `${pct}%` }} className={pct >= 85 ? 'is-ok' : 'is-warn'} />
                            </div>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                  <tr className="v2-extra-summary-row">
                    <td colSpan={6}>
                      <Layers size={13} style={{ verticalAlign: '-2px', marginRight: 6 }} />
                      其余 <strong>{batchJob.extraCount}</strong> 个同系列标准螺栓（M6–M24 常规规格）已在产品库具备完整材质与尺寸，自动继承上方系列共用事实，无需逐条重填。
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* 底部沉淀与提交栏 */}
            <div className="v2-batch-submit-bar">
              <label className="v2-sync-kb-check">
                <input
                  type="checkbox"
                  checked={batchJob.syncToKb}
                  onChange={(e) => updateBatchJob((p) => ({ ...p, syncToKb: e.target.checked }))}
                />
                <span>
                  将本次补充的共用事实与单品参数<strong>同步沉淀至「企业知识库 / 产品库」</strong>（后续写营销页、FAQ 与英语站自动复用）
                </span>
              </label>

              <div className="v2-batch-submit-right">
                <span className="v2-credit-note">
                  计费透明：生成与补参免费，仅确认发布上线时按达标篇数扣减（最多 {batchJob.totalCount} Credits）
                </span>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={startBatchGenerate}
                >
                  <Sparkles size={14} />
                  <span>开始后台并发生成 {batchJob.totalCount} 篇</span>
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ====================== STEP 2：后台并发生成进度 ====================== */}
      {batchJob.step === 2 && (
        <section className="v2-sheet v2-progress-sheet">
          <div className="v2-prog-head">
            <span className="cc-spin-dot" />
            <div>
              <h2>正在后台并发生成「{batchJob.seriesName}」{batchJob.totalCount} 篇产品详情…</h2>
              <p>每篇严格锁定原有正文配图与 AI Ready 合格模块，并执行品牌合规与事实溯源三重门禁校验。</p>
            </div>
          </div>

          <div className="v2-prog-bar-wrap">
            <div className="v2-prog-track">
              <div
                className="v2-prog-fill"
                style={{ width: `${Math.round((batchJob.progressCount / batchJob.totalCount) * 100)}%` }}
              />
            </div>
            <span className="v2-prog-num">
              {batchJob.progressCount} / {batchJob.totalCount} 篇
            </span>
          </div>

          <div className="v2-prog-foot">
            <span>支持离开当前页处理其他任务，生成完成后自动在作战台底部提示进入审核台。</span>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => navigate({ name: 'war-room' })}
            >
              先切回作战台（后台继续跑）
            </button>
          </div>
        </section>
      )}

      {/* ====================== STEP 3：红黄绿风险分级门禁审核台 ====================== */}
      {batchJob.step === 3 && (
        <div className="v2-batch-step3">
          {publishedBannerCount > 0 && (
            <div className="cc-publish-banner v2-batch-done-banner">
              <div className="cc-publish-banner-main">
                <CheckCircle2 size={18} />
                <div>
                  <strong>
                    已成功批量发布 {publishedBannerCount} 篇绿灯产品详情（扣 {publishedBannerCount} Credits）
                  </strong>
                  <p>
                    全站产品详情 AI 达标率已即时跃升至 {aiCompliantCount}/{totalSiteSkus}（
                    {Math.round((aiCompliantCount / totalSiteSkus) * 100)}%）；本次补录的系列共用事实已沉淀入企业知识底座。
                  </p>
                </div>
              </div>
              <div className="cc-publish-banner-acts">
                <button type="button" className="btn btn-primary" onClick={() => navigate({ name: 'assets' })}>
                  去内容资产库查看上线记录
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => navigate({ name: 'war-room' })}>
                  返回作战台
                </button>
              </div>
            </div>
          )}

          {/* 红黄绿三档门禁摘要卡 */}
          <div className="v2-risk-cards">
            <button
              type="button"
              className={`v2-risk-card is-green${riskTab === 'green' ? ' is-selected' : ''}`}
              onClick={() => {
                setRiskTab('green')
                if (greenRows[0]) setActiveRowId(greenRows[0].id)
              }}
            >
              <div className="v2-risk-top">
                <span className="v2-risk-dot is-green" />
                <strong>绿灯 · 可直接批量发布</strong>
                <span className="v2-risk-num">{totalGreenCount} 篇</span>
              </div>
              <p>事实 100% 有来源出处 · 0 处留白占位 · 原图与合格模块 100% 锁定保护</p>
            </button>

            <button
              type="button"
              className={`v2-risk-card is-yellow${riskTab === 'yellow' ? ' is-selected' : ''}`}
              onClick={() => {
                setRiskTab('yellow')
                if (yellowRows[0]) setActiveRowId(yellowRows[0].id)
              }}
            >
              <div className="v2-risk-top">
                <span className="v2-risk-dot is-yellow" />
                <strong>黄灯 · 含留白待确认</strong>
                <span className="v2-risk-num">{yellowRows.length} 篇</span>
              </div>
              <p>存在黄色参数占位符，支持右侧原地补参即刻转绿，或安全剔除占位行</p>
            </button>

            <button
              type="button"
              className={`v2-risk-card is-red${riskTab === 'red' ? ' is-selected' : ''}`}
              onClick={() => {
                setRiskTab('red')
                if (redRows[0]) setActiveRowId(redRows[0].id)
              }}
            >
              <div className="v2-risk-top">
                <span className="v2-risk-dot is-red" />
                <strong>红灯 · 阻断待人工处理</strong>
                <span className="v2-risk-num">{redRows.length} 篇</span>
              </div>
              <p>命中未授权项目名或品牌红线，禁止批量发布（绝不连坐其余篇目）</p>
            </button>
          </div>

          {/* 批量门禁操作工具条 */}
          <div className="v2-review-toolbar">
            <div className="v2-review-tb-left">
              {riskTab === 'green' && (
                <>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={unpublishedGreenDisplayCount === 0}
                    onClick={handlePublishAllGreen}
                  >
                    <ShieldCheck size={14} />
                    <span>
                      {unpublishedGreenDisplayCount === 0
                        ? '全部绿灯已发布上线'
                        : `一键发布全部 ${unpublishedGreenDisplayCount} 篇绿灯（扣 ${unpublishedGreenDisplayCount} Credits）`}
                    </span>
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={handleRandomSample}>
                    <Shuffle size={13} />
                    <span>随机抽检对比</span>
                  </button>
                </>
              )}

              {riskTab === 'yellow' && (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={yellowRows.length === 0}
                  onClick={handleBatchStripYellow}
                >
                  <AlertTriangle size={14} />
                  <span>批量剔除未填占位行并全部转绿（{yellowRows.length} 篇）</span>
                </button>
              )}

              {riskTab === 'red' && (
                <span className="v2-red-toolbar-tip">
                  <ShieldAlert size={14} />
                  红灯篇目须逐篇进入双栏画布完成脱敏或补充授权后再单独发布
                </span>
              )}
            </div>

            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => updateBatchJob((p) => ({ ...p, step: 1 }))}
            >
              返回调整补参表
            </button>
          </div>

          {/* 主从分栏：左侧待审队列 + 右侧抽检预览与原地处置 */}
          <div className="v2-review-split">
            <aside className="v2-review-list-pane">
              {visibleRows.length === 0 ? (
                <div className="v2-empty-mini">当前风险档位已全部清零。</div>
              ) : (
                visibleRows.map((row) => {
                  const isActive = activeRow?.id === row.id
                  return (
                    <div
                      key={row.id}
                      className={`v2-rev-row risk-${row.risk}${isActive ? ' is-active' : ''}`}
                      onClick={() => setActiveRowId(row.id)}
                    >
                      <div className="v2-rev-row-top">
                        {riskTab === 'green' && (
                          <input
                            type="checkbox"
                            checked={row.published || selectedIds.includes(row.id)}
                            disabled={row.published}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) =>
                              setSelectedIds((prev) =>
                                e.target.checked
                                  ? [...prev, row.id]
                                  : prev.filter((id) => id !== row.id),
                              )
                            }
                          />
                        )}
                        <strong>{row.name}</strong>
                        {row.published && <span className="v2-pub-tag">已上线</span>}
                      </div>
                      <div className="v2-rev-row-meta">
                        <span>原图保留 {row.imageCount}/{row.imageCount}</span>
                        <span>·</span>
                        <span>
                          {row.risk === 'green'
                            ? '0 处留白 · 事实 100% 溯源'
                            : row.risk === 'yellow'
                              ? `缺：${row.placeholderLabels.join(' / ')}`
                              : '未授权客户名阻断'}
                        </span>
                      </div>
                    </div>
                  )
                })
              )}

              {riskTab === 'green' && batchJob.extraCount > 0 && (
                <div className="v2-rev-extra-note">
                  另有 {batchJob.extraCount} 篇同系列标准螺栓已通过绿灯门禁（0 留白 · 事实全有出处），随上方「一键发布全部绿灯」同步上线。
                </div>
              )}
            </aside>

            <section className="v2-review-preview-pane">
              {activeRow ? (
                <>
                  <div className="v2-prev-head">
                    <div>
                      <h3>{activeRow.name}</h3>
                      <span className="v2-prev-sub">
                        {activeRow.code} · {activeRow.category}
                      </span>
                    </div>

                    <div className="v2-prev-head-acts">
                      <div className="v2-mini-seg">
                        <button
                          type="button"
                          className={previewMode === 'after' ? 'is-on' : ''}
                          onClick={() => setPreviewMode('after')}
                        >
                          改后成稿
                        </button>
                        <button
                          type="button"
                          className={previewMode === 'diff' ? 'is-on' : ''}
                          onClick={() => setPreviewMode('diff')}
                        >
                          改前 / 改后对比
                        </button>
                      </div>

                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => openBatchRowInCanvas(activeRow)}
                      >
                        <span>进双栏画布精修</span>
                        <ArrowRight size={13} />
                      </button>
                    </div>
                  </div>

                  {/* 门禁核验条 */}
                  <div className="v2-guard-strip">
                    <span>原图保护：{activeRow.imageCount}/{activeRow.imageCount}</span>
                    <span>合格模块锁定：{activeRow.qualifiedModules.length} 项</span>
                    <span>事实溯源：{activeRow.factChecks.length} 条可查</span>
                    <span className={`v2-guard-risk risk-${activeRow.risk}`}>
                      {activeRow.risk === 'green'
                        ? '门禁通过 · 绿灯'
                        : activeRow.risk === 'yellow'
                          ? `黄灯 · ${activeRow.riskReason}`
                          : `红灯阻断 · ${activeRow.riskReason}`}
                    </span>
                  </div>

                  {/* 黄灯原地快捷补参转绿面板 */}
                  {activeRow.risk === 'yellow' && !activeRow.published && (
                    <div className="v2-yellow-quick-box">
                      <div>
                        <strong>原地补齐缺失参数（{activeRow.placeholderLabels.join(' / ')}）即可立刻转入绿灯：</strong>
                        <p>填入后系统局部更新对应表格行，并自动沉淀入产品库。</p>
                      </div>
                      <div className="v2-yellow-input-row">
                        <input
                          value={yellowFillDraft[activeRow.id] || ''}
                          onChange={(e) =>
                            setYellowFillDraft((p) => ({ ...p, [activeRow.id]: e.target.value }))
                          }
                          placeholder="例如：14–16 N·m（或 45# 碳钢 · 42–48 N·m）"
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleInlineFillYellow(activeRow)
                          }}
                        />
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={!(yellowFillDraft[activeRow.id] || '').trim()}
                          onClick={() => handleInlineFillYellow(activeRow)}
                        >
                          补齐并转绿灯
                        </button>
                      </div>
                    </div>
                  )}

                  {/* 红灯处置引导条 */}
                  {activeRow.risk === 'red' && (
                    <div className="v2-red-quick-box">
                      <ShieldAlert size={16} />
                      <div>
                        <strong>{activeRow.riskReason}</strong>
                        <p>为保障品牌合规，红灯稿件禁止随批次发布；请点击右侧进入单篇双栏画布完成脱敏后单独发布。</p>
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => openBatchRowInCanvas(activeRow)}
                      >
                        进画布脱敏处理
                      </button>
                    </div>
                  )}

                  {/* 正文预览 / 改前后对比 */}
                  <div className="v2-prev-scroll">
                    {previewMode === 'diff' ? (
                      <div className="v2-diff-grid">
                        <div className="v2-diff-col is-before">
                          <div className="v2-diff-col-head">改前原文（信息不足）</div>
                          <div
                            className="v2-diff-body"
                            dangerouslySetInnerHTML={{ __html: activeRow.originalHtml }}
                          />
                        </div>
                        <div className="v2-diff-col is-after">
                          <div className="v2-diff-col-head">改后成稿（已标事实来源）</div>
                          <div className="v2-diff-summary">
                            <strong>摘要：</strong>
                            {activeRow.summary}
                          </div>
                          <div
                            className="v2-diff-body"
                            dangerouslySetInnerHTML={{ __html: activeRow.generatedHtml }}
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="v2-single-preview">
                        <div className="v2-diff-summary">
                          <strong>搜索摘要：</strong>
                          {activeRow.summary}
                        </div>
                        <div
                          className="v2-diff-body"
                          dangerouslySetInnerHTML={{ __html: activeRow.generatedHtml }}
                        />
                        <div className="v2-fact-audit-list">
                          <div className="v2-fact-audit-head">本篇已核验事实溯源（quote）</div>
                          {activeRow.factChecks.map((fc, i) => (
                            <div key={i} className="v2-fact-audit-row">
                              <span className="v2-fa-src">{fc.source}</span>
                              <strong>{fc.fact}</strong>
                              <span>— {fc.quote}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="v2-empty-mini">请从左侧列表选择一篇产品详情进行抽检。</div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  )
}
