import { useRef, useState } from 'react'
import {
  ArrowRight,
  AtSign,
  Award,
  FileSpreadsheet,
  FileText,
  Globe,
  HelpCircle,
  Layers,
  Package,
  Paperclip,
  Sparkles,
  Table2,
  X,
} from 'lucide-react'
import { useStore } from '../store'

export function NewCreationModal() {
  const {
    newCreationOpen,
    setNewCreationOpen,
    products,
    batchJob,
    openProductCanvas,
    createTopicClusterFromPrompt,
    completeFaqSinglePoint,
    extractCertSinglePoint,
    navigate,
    showToast,
  } = useStore()

  const [prompt, setPrompt] = useState('')
  const [selectedProdId, setSelectedProdId] = useState('')
  const [enableWeb, setEnableWeb] = useState(false)
  const [uploadedFile, setUploadedFile] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  if (!newCreationOpen) return null

  const selectedProduct = products.find((p) => p.id === selectedProdId) || null

  const close = () => setNewCreationOpen(false)

  const handleRouteSubmit = () => {
    const text = prompt.trim()
    if (!text && !selectedProduct) return

    // 意图自动路由：批量 -> 批量补参台；专题/系列 -> 专题排产；单篇 -> 双栏精修画布
    if (/批量|全部|整个分类|系列|Excel|24|多个/.test(text) && !selectedProduct) {
      close()
      navigate({ name: 'batch', jobId: batchJob.id, initialStep: 1 })
      showToast('已识别为批量补全意图，为您打开「批量补参 & 分级审核台」')
      return
    }
    if (/专题|矩阵|规划|每周|系列文章|选型包|零结果/.test(text)) {
      const cluster = createTopicClusterFromPrompt(text)
      close()
      navigate({ name: 'topic-cluster', focusClusterId: cluster.id })
      return
    }

    close()
    openProductCanvas({
      mode: selectedProduct ? 'optimize' : 'create',
      product: selectedProduct,
      productName: selectedProduct?.name || text.slice(0, 28) || '不锈钢法兰螺栓 M10×40',
      extraPrompt: text,
      uploadedFileName: uploadedFile,
      enableWebSearch: enableWeb,
      autoGenerate: true,
      returnTo: 'war-room',
    })
  }

  return (
    <div className="cc-modal-mask v2-create-mask" onClick={close}>
      <div className="v2-create-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="发起新创作">
        <div className="v2-create-head">
          <div>
            <span className="ai-mark">AI 意图路由</span>
            <h2>发起新内容创作</h2>
          </div>
          <button type="button" className="cc-icon-close" onClick={close} aria-label="关闭">
            <X size={16} />
          </button>
        </div>

        {/* 自然语言意图路由器 */}
        <div className="v2-router-box">
          <textarea
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="输入你的内容目标，AI 将自动分流到最合适的工作台：例如「批量补全螺栓系列 24 个产品」「围绕 304/316 盐雾防腐规划 4 篇选型专题」「给新品不锈钢法兰螺栓 M10×40 写详情」…"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                handleRouteSubmit()
              }
            }}
          />

          <div className="v2-router-tools">
            <div className="v2-router-left-tools">
              <label className="v2-inline-select">
                <AtSign size={13} />
                <select
                  value={selectedProdId}
                  onChange={(e) => setSelectedProdId(e.target.value)}
                >
                  <option value="">关联站内产品（可选）</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.code})
                    </option>
                  ))}
                </select>
              </label>

              <input
                ref={fileRef}
                type="file"
                accept=".pdf,.xlsx,.csv,.txt,.md,.doc,.docx"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) setUploadedFile(f.name)
                  e.target.value = ''
                }}
              />
              <button
                type="button"
                className={`v2-tool-pill${uploadedFile ? ' is-on' : ''}`}
                onClick={() => fileRef.current?.click()}
              >
                <Paperclip size={13} />
                <span>{uploadedFile ? uploadedFile : '上传规格书 / Excel'}</span>
              </button>

              <button
                type="button"
                className={`v2-tool-pill${enableWeb ? ' is-on' : ''}`}
                onClick={() => setEnableWeb((v) => !v)}
              >
                <Globe size={13} />
                <span>联网结构参考：{enableWeb ? '开' : '关'}</span>
              </button>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              disabled={!prompt.trim() && !selectedProduct}
              onClick={handleRouteSubmit}
            >
              <Sparkles size={13} />
              <span>智能路由并开始</span>
            </button>
          </div>
        </div>

        {/* 4 张显性创作模式卡 */}
        <div className="v2-mode-grid">
          <button
            type="button"
            className="v2-mode-card is-recommended"
            onClick={() => {
              close()
              navigate({ name: 'batch', jobId: batchJob.id, initialStep: 1 })
            }}
          >
            <div className="v2-mode-top">
              <Table2 size={16} />
              <span className="v2-rec-tag">推荐 · 100× 提效</span>
            </div>
            <strong>批量产品详情补全（按系列）</strong>
            <p>一次补录系列共用事实 + 差异参数表，并发生成后按红黄绿分级审核一键批发布。</p>
          </button>

          <button
            type="button"
            className="v2-mode-card"
            onClick={() => {
              const p = products.find((x) => x.id === 'bolt-0') || products[0]
              close()
              openProductCanvas({
                mode: 'optimize',
                product: p,
                extraPrompt: '优化产品核心规格参数与选型场景说明，保留原正文结构图',
                autoGenerate: true,
                returnTo: 'war-room',
              })
            }}
          >
            <div className="v2-mode-top">
              <Package size={16} />
            </div>
            <strong>单品详情优化 / 新品详情</strong>
            <p>进入双栏精修画布，支持改前后对比、事实出处溯源、单块重写与黄色占位填空。</p>
          </button>

          <button
            type="button"
            className="v2-mode-card"
            onClick={() => {
              close()
              openProductCanvas({
                mode: 'create',
                productName: '光伏支架 304 不锈钢紧固件耐候选型指南',
                extraPrompt: '面向光伏电站 EPC 工程采购，写一篇带产品内链的选型技术指南，引用企业盐雾与 ISO 9001 事实',
                autoGenerate: true,
                returnTo: 'war-room',
              })
            }}
          >
            <div className="v2-mode-top">
              <FileSpreadsheet size={16} />
            </div>
            <strong>单篇专业文章 / 选型指南</strong>
            <p>围绕 B2B 选型痛点生成带产品内链与出处引用的高可信技术文章。</p>
          </button>

          <button
            type="button"
            className="v2-mode-card"
            onClick={() => {
              close()
              navigate({ name: 'topic-cluster' })
            }}
          >
            <div className="v2-mode-top">
              <Layers size={16} />
            </div>
            <strong>规划专题内容矩阵（Topic Cluster）</strong>
            <p>围绕零结果搜索词或主力产品线规划 4–10 篇确定性矩阵，发射前 24h 绿灯门禁把关。</p>
          </button>
        </div>

        {/* 底部应用内单点工具快捷入口（明确一脑多端边界） */}
        <div className="v2-sp-footer">
          <span className="v2-sp-footer-label">单条基础内容就地工具（一脑多端）：</span>
          <div className="v2-sp-footer-links">
            <button
              type="button"
              onClick={() => {
                close()
                showToast('客户案例(60003)采用独立案例 Agent：单条生成默认匿名脱敏、严禁占位符与网图，发布后自动同步至本资产库')
              }}
            >
              <FileText size={13} />
              <span>AI 生成客户案例 (60003)</span>
              <ArrowRight size={12} />
            </button>
            <button
              type="button"
              onClick={() => {
                close()
                completeFaqSinglePoint()
              }}
            >
              <HelpCircle size={13} />
              <span>增量补齐官网 FAQ</span>
              <ArrowRight size={12} />
            </button>
            <button
              type="button"
              onClick={() => {
                close()
                extractCertSinglePoint()
              }}
            >
              <Award size={13} />
              <span>荣誉资质证书提取 (196602)</span>
              <ArrowRight size={12} />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
