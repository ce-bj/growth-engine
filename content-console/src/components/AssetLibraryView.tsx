import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  Globe,
  Search,
  Sparkles,
  Table2,
} from 'lucide-react'
import { useStore } from '../store'
import type { AssetProgress, AssetType, ContentAsset, KnowledgeDependency } from '../v2/types'

const TYPE_LABELS: Record<AssetType, string> = {
  product: '产品详情',
  article: '专业文章',
  faq: '官网 FAQ',
  case: '客户案例',
  certificate: '荣誉资质',
}

const PROGRESS_LABELS: Record<AssetProgress, string> = {
  draft: '草稿中',
  pending_review: '待审发布',
  scheduled: '排期中',
  published: '已上线',
  skipped: '已跳过',
}

export function AssetLibraryView({ initialType }: { initialType?: string }) {
  const {
    assets,
    drafts,
    products,
    batchJob,
    deriveEnglishAsset,
    openExistingDraft,
    openProductCanvas,
    openGate2PackInCanvas,
    extractCertSinglePoint,
    navigate,
    showToast,
  } = useStore()

  const [typeFilter, setTypeFilter] = useState<'all' | AssetType>(
    (initialType as 'all' | AssetType) || 'all',
  )
  const [progressFilter, setProgressFilter] = useState<'all' | AssetProgress>('all')
  const [depFilter, setDepFilter] = useState<'all' | KnowledgeDependency>('all')
  const [effectFilter, setEffectFilter] = useState<'all' | 'cited' | 'decay'>('all')
  const [query, setQuery] = useState('')
  const [checkedIds, setCheckedIds] = useState<string[]>([])

  // 合并内容中心实时草稿箱，确保全站 5 类内容与草稿归一在一张台账
  const mergedAssets: ContentAsset[] = useMemo(() => {
    const extraDraftAssets: ContentAsset[] = drafts
      .filter((d) => !assets.some((a) => a.productId === d.productId || a.title === d.productName))
      .map((d) => ({
        id: `draft-row-${d.draftId}`,
        draftId: d.draftId,
        productId: d.productId,
        title: d.productName,
        type: 'product',
        sourceLabel: '内容中心精修草稿',
        progress: 'draft',
        versionTag: d.versions.length > 0 ? `V1.${Math.max(0, d.versions.length - 1)}` : '草稿',
        updatedAt: d.updatedAt,
        knowledgeDep: d.placeholderCount > 0 ? 'missing_fact' : 'complete',
        knowledgeDepText:
          d.placeholderCount > 0 ? `待补 ${d.placeholderCount} 处参数占位` : '事实已完整',
        langs: { zh: 'draft', en: 'missing' },
        metricTag: '留存在草稿箱，发布后生效官网',
        metricTone: 'info',
      }))
    return [...extraDraftAssets, ...assets]
  }, [assets, drafts])

  const filtered = useMemo(() => {
    return mergedAssets.filter((a) => {
      if (typeFilter !== 'all' && a.type !== typeFilter) return false
      if (progressFilter !== 'all' && a.progress !== progressFilter) return false
      if (depFilter !== 'all' && a.knowledgeDep !== depFilter) return false
      if (effectFilter === 'cited' && !a.aiCited) return false
      if (effectFilter === 'decay' && !a.decayAlert) return false
      if (query.trim()) {
        const q = query.trim().toLowerCase()
        if (
          !a.title.toLowerCase().includes(q) &&
          !(a.skuCode || '').toLowerCase().includes(q) &&
          !a.sourceLabel.toLowerCase().includes(q)
        ) {
          return false
        }
      }
      return true
    })
  }, [depFilter, effectFilter, mergedAssets, progressFilter, query, typeFilter])

  const typeCounts = useMemo(
    () => ({
      all: mergedAssets.length,
      product: mergedAssets.filter((a) => a.type === 'product').length,
      article: mergedAssets.filter((a) => a.type === 'article').length,
      faq: mergedAssets.filter((a) => a.type === 'faq').length,
      case: mergedAssets.filter((a) => a.type === 'case').length,
      certificate: mergedAssets.filter((a) => a.type === 'certificate').length,
    }),
    [mergedAssets],
  )

  const handleRowAction = (a: ContentAsset) => {
    if (a.draftId) {
      openExistingDraft(a.draftId, 'assets')
      return
    }
    if (a.type === 'certificate') {
      extractCertSinglePoint()
      return
    }
    if (a.id === 'asset-bolt-1') {
      openGate2PackInCanvas('pack-gate2-anchor')
      return
    }
    if (a.id === 'asset-nut-0') {
      openGate2PackInCanvas('pack-decay-nut')
      return
    }
    const matchedProd = a.productId ? products.find((p) => p.id === a.productId) || null : null
    openProductCanvas({
      mode: matchedProd ? 'optimize' : 'create',
      product: matchedProd,
      productName: a.title,
      extraPrompt: a.decayAlert
        ? '该页面近 14 天跳出率偏高，请前置核心规格、应用场景与真实客户案例，提升停留与转化'
        : `基于当前已沉淀的企业事实，精修「${a.title}」内容与选型说明`,
      autoGenerate: true,
      returnTo: 'assets',
    })
  }

  const handleBatchDeriveEn = () => {
    checkedIds.forEach((id) => deriveEnglishAsset(id))
    showToast(`已为勾选的 ${checkedIds.length} 项内容按企业术语库派生英语站草稿`)
    setCheckedIds([])
  }

  return (
    <div className="v2-page">
      <section className="v2-sheet">
        <div className="v2-sheet-head">
          <div className="v2-sheet-title">
            <h1>内容资产库 & 效果复盘</h1>
            <span className="v2-head-pill">全站 5 类官网内容统一台账</span>
          </div>
          <span className="v2-head-meta">
            汇聚内容中心与门户单点工具（案例 60003 / 资质 196602 / FAQ）全部产出 · 处理进度与知识依赖双轴分离
          </span>
        </div>

        {/* 类型切换栏 */}
        <div className="v2-asset-filters-top">
          <div className="v2-seg-filter">
            {(
              [
                ['all', '全部'],
                ['product', '产品详情'],
                ['article', '专业文章'],
                ['faq', '官网 FAQ'],
                ['case', '客户案例'],
                ['certificate', '荣誉资质'],
              ] as Array<['all' | AssetType, string]>
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                className={typeFilter === k ? 'is-on' : ''}
                onClick={() => setTypeFilter(k)}
              >
                {label} <span className="v2-cnt">{typeCounts[k]}</span>
              </button>
            ))}
          </div>

          <div className="v2-search-box">
            <Search size={14} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索标题、SKU 或来源..."
            />
          </div>
        </div>

        {/* 双轴状态筛选 + 效果筛选 */}
        <div className="v2-asset-subfilters">
          <label>
            <span>处理进度</span>
            <select
              value={progressFilter}
              onChange={(e) => setProgressFilter(e.target.value as 'all' | AssetProgress)}
            >
              <option value="all">全部进度</option>
              <option value="draft">草稿中</option>
              <option value="pending_review">待审发布 (Gate 2)</option>
              <option value="scheduled">排期中</option>
              <option value="published">已上线</option>
            </select>
          </label>

          <label>
            <span>知识依赖</span>
            <select
              value={depFilter}
              onChange={(e) => setDepFilter(e.target.value as 'all' | KnowledgeDependency)}
            >
              <option value="all">全部依赖</option>
              <option value="complete">事实已完整</option>
              <option value="missing_fact">缺事实参数</option>
              <option value="missing_glossary">缺多语术语</option>
              <option value="missing_auth">缺授权</option>
            </select>
          </label>

          <div className="v2-effect-pills">
            <button
              type="button"
              className={effectFilter === 'all' ? 'is-on' : ''}
              onClick={() => setEffectFilter('all')}
            >
              全部效果
            </button>
            <button
              type="button"
              className={effectFilter === 'cited' ? 'is-on' : ''}
              onClick={() => setEffectFilter('cited')}
            >
              AI 引擎已引用
            </button>
            <button
              type="button"
              className={effectFilter === 'decay' ? 'is-on' : ''}
              onClick={() => setEffectFilter('decay')}
            >
              高跳出预警
            </button>
          </div>
        </div>

        {/* 勾选批量操作栏 */}
        {checkedIds.length > 0 && (
          <div className="v2-batch-select-bar">
            <span>
              已勾选 <strong>{checkedIds.length}</strong> 项内容资产
            </span>
            <div className="v2-batch-select-acts">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => navigate({ name: 'batch', jobId: batchJob.id, initialStep: 1 })}
              >
                <Table2 size={13} />
                <span>送入批量补参台治理</span>
              </button>
              <button type="button" className="btn btn-ghost" onClick={handleBatchDeriveEn}>
                <Globe size={13} />
                <span>批量派生英语站（锁术语库）</span>
              </button>
              <button type="button" className="v2-text-act" onClick={() => setCheckedIds([])}>
                取消勾选
              </button>
            </div>
          </div>
        )}

        {/* 统一台账表 */}
        <div className="v2-table-wrap">
          <table className="v2-grid-table">
            <thead>
              <tr>
                <th style={{ width: '4%' }}>
                  <input
                    type="checkbox"
                    checked={filtered.length > 0 && checkedIds.length === filtered.length}
                    onChange={(e) =>
                      setCheckedIds(e.target.checked ? filtered.map((x) => x.id) : [])
                    }
                  />
                </th>
                <th style={{ width: '28%' }}>资产标题与来源</th>
                <th style={{ width: '9%' }}>类型</th>
                <th style={{ width: '11%' }}>处理进度</th>
                <th style={{ width: '15%' }}>知识依赖</th>
                <th style={{ width: '12%' }}>语言站覆盖</th>
                <th style={{ width: '21%' }}>T+7 / T+14 效果与操作</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="v2-empty-cell">
                    当前筛选条件下暂无匹配内容资产。
                  </td>
                </tr>
              ) : (
                filtered.map((a) => (
                  <tr key={a.id} className={a.decayAlert ? 'is-decay-row' : ''}>
                    <td>
                      <input
                        type="checkbox"
                        checked={checkedIds.includes(a.id)}
                        onChange={(e) =>
                          setCheckedIds((prev) =>
                            e.target.checked ? [...prev, a.id] : prev.filter((id) => id !== a.id),
                          )
                        }
                      />
                    </td>
                    <td>
                      <div className="v2-td-bold">{a.title}</div>
                      <div className="v2-src-sub">
                        {a.skuCode ? `${a.skuCode} · ` : ''}来源：{a.sourceLabel} · {a.updatedAt}
                      </div>
                    </td>
                    <td>
                      <span className="v2-type-pill">{TYPE_LABELS[a.type]}</span>
                    </td>
                    <td>
                      <span
                        className={`v2-pill-status ${
                          a.progress === 'published'
                            ? 'is-ok'
                            : a.progress === 'pending_review'
                              ? 'is-blue'
                              : 'is-muted'
                        }`}
                      >
                        {PROGRESS_LABELS[a.progress]}
                      </span>
                      {a.versionTag && <div className="v2-src-sub">{a.versionTag}</div>}
                    </td>
                    <td>
                      <span
                        className={`v2-pill-status ${
                          a.knowledgeDep === 'complete' ? 'is-ok' : 'is-warn'
                        }`}
                      >
                        {a.knowledgeDep === 'complete' ? '已完整' : '待补事实'}
                      </span>
                      <div className="v2-src-sub">{a.knowledgeDepText}</div>
                    </td>
                    <td>
                      <div className="v2-lang-badges">
                        <span className={`v2-lang-chip is-${a.langs.zh}`}>
                          中{a.langs.zh === 'published' ? '✓' : '·'}
                        </span>
                        {a.langs.en && (
                          <button
                            type="button"
                            className={`v2-lang-chip is-${a.langs.en}`}
                            title={
                              a.langs.en === 'missing'
                                ? '点击按企业术语库一键派生英语站草稿'
                                : '英语站已覆盖'
                            }
                            onClick={() => {
                              if (a.langs.en === 'missing') deriveEnglishAsset(a.id)
                            }}
                          >
                            英{a.langs.en === 'published' ? '✓' : a.langs.en === 'draft' ? '草稿' : '+派生'}
                          </button>
                        )}
                      </div>
                    </td>
                    <td>
                      <div className="v2-effect-cell">
                        {a.metricTag && (
                          <div className={`v2-metric-line tone-${a.metricTone || 'info'}`}>
                            {a.decayAlert && <AlertTriangle size={12} />}
                            <span>{a.metricTag}</span>
                          </div>
                        )}
                        {a.aiCited && a.aiEngines && (
                          <div className="v2-ai-cite-line">
                            <Sparkles size={11} />
                            <span>AI 引用：{a.aiEngines.join(' / ')}</span>
                          </div>
                        )}
                        <button
                          type="button"
                          className="v2-link-act"
                          onClick={() => handleRowAction(a)}
                        >
                          <span>
                            {a.progress === 'pending_review'
                              ? '去审稿发布'
                              : a.decayAlert
                                ? '发起二次优化'
                                : a.type === 'certificate' && a.progress !== 'published'
                                  ? '执行证书提取'
                                  : a.progress === 'draft'
                                    ? '继续编辑'
                                    : '进画布精修'}
                          </span>
                          <ArrowRight size={12} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
