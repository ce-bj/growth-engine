// 内容中心 v2.0 · 核心业务类型定义（严格对齐《新内容中心重构-产品方案与原型设计PRD》）

export type RoleMode = 'ops' | 'delivery'

export type RiskLevel = 'green' | 'yellow' | 'red'

export type AssetType = 'product' | 'article' | 'faq' | 'case' | 'certificate'

export type AssetProgress = 'draft' | 'pending_review' | 'scheduled' | 'published' | 'skipped'

export type KnowledgeDependency = 'complete' | 'missing_fact' | 'missing_glossary' | 'missing_auth'

export interface KnowledgeFact {
  id: string
  domain: 'company' | 'product' | 'case' | 'term' | 'certificate'
  label: string
  value: string
  quote: string
  sourceLabel: string
  status: 'ready' | 'missing' | 'conflict'
  updatedAt: string
  isFresh?: boolean
}

export interface BatchSharedFact {
  key: string
  label: string
  value: string
  status: 'ready' | 'missing'
  sourceLabel: string
  placeholder: string
}

export interface BatchSkuRow {
  id: string
  productId: string
  name: string
  code: string
  category: string
  imageCount: number
  diagnosisTag: string
  material: string
  dimension: string
  torque: string
  qualifiedModules: string[]
  // 生成后字段
  risk: RiskLevel
  riskReason?: string
  placeholderLabels: string[]
  summary: string
  originalHtml: string
  generatedHtml: string
  published: boolean
  englishDerived?: boolean
  factChecks: Array<{ fact: string; source: string; quote: string }>
}

export interface BatchJob {
  id: string
  title: string
  seriesName: string
  sourceLabel: string
  totalCount: number
  targetLangs: { zh: boolean; en: boolean }
  missingStrategy: 'honest_placeholder' | 'general_draft'
  syncToKb: boolean
  step: 1 | 2 | 3
  progressCount: number
  sharedFacts: BatchSharedFact[]
  rows: BatchSkuRow[]
  extraCount: number // 模拟大批量中复用共用事实的其余同系列 SKU 数
  publishedGreenCount: number
  updatedAt: string
}

export type PackCategory = 'gate2' | 'ai_ready' | 'geo_topic' | 'decay' | 'single_point'

export interface WarRoomPack {
  id: string
  category: PackCategory
  priority: number
  badge: string
  sourceLabel: string
  railTone: 'stamp' | 'decision' | 'danger' | 'ok'
  title: string
  evidence: string
  readinessLine: string
  creditCost?: number
  status: 'open' | 'deferred' | 'done'
  actionType: 'open_gate2_canvas' | 'open_batch' | 'open_cluster' | 'single_point_bundle' | 'open_decay_canvas'
  targetId?: string
  detailItems?: string[]
}

export interface TopicClusterItem {
  id: string
  seq: number
  title: string
  targetKeyword: string
  contentType: '选型指南' | '对比文章' | '官网FAQ' | '客户案例'
  factStatus: 'ready' | 'missing_fact' | 'missing_auth'
  factDetail: string
  scheduledDate: string
  status: 'published' | 'pending_fill' | 'scheduled' | 'blocked' | 'gate2_ready'
  risk: RiskLevel
}

export interface TopicCluster {
  id: string
  title: string
  sourceLabel: string
  anchorProductId: string
  anchorProductName: string
  publishChannel: string
  sites: string[]
  cadence: string
  autoGreenGate: boolean
  status: 'active' | 'paused' | 'done'
  items: TopicClusterItem[]
}

export interface ContentAsset {
  id: string
  title: string
  skuCode?: string
  productId?: string
  draftId?: string
  type: AssetType
  sourceLabel: string
  progress: AssetProgress
  versionTag?: string
  updatedAt: string
  knowledgeDep: KnowledgeDependency
  knowledgeDepText: string
  langs: { zh: 'published' | 'draft' | 'pending'; en?: 'published' | 'draft' | 'missing'; de?: 'published' | 'missing' }
  metricTag?: string
  metricTone?: 'ok' | 'warn' | 'info'
  aiCited?: boolean
  aiEngines?: string[]
  leadsCount?: number
  decayAlert?: boolean
  bodyPreview?: string
}

export interface SinglePointStatus {
  faqPublished: number
  faqTarget: number
  caseCount: number
  certPendingCount: number
  certExtracted: boolean
}
