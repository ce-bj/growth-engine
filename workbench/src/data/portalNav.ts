import type { ViewId } from '../types'

/** 原数字门户顶栏页面。切换改在增长工作台顶栏完成，内容仍由门户嵌入。 */
export const PORTAL_PAGES = [
  { tab: '概况', id: 'portalOverview' },
  { tab: '网站管理', id: 'portalSite' },
  { tab: '营销管理', id: 'portalMarketing' },
  { tab: '客户管理', id: 'portalCustomers' },
  { tab: '业务中心', id: 'portalBusiness' },
  { tab: '服务中心', id: 'portalService' },
  { tab: '安全中心', id: 'portalSecurity' },
  { tab: '管理设置', id: 'portalSettings' },
] as const satisfies ReadonlyArray<{ tab: string; id: ViewId }>

export type PortalViewId = (typeof PORTAL_PAGES)[number]['id']

export function isPortalView(view: ViewId): view is PortalViewId {
  return PORTAL_PAGES.some((item) => item.id === view)
}

export function portalTabOf(view: ViewId) {
  return PORTAL_PAGES.find((item) => item.id === view)?.tab
}

/** 旧门户地址带上的页签名，落到工作台对应视图。 */
export function portalViewFromTab(tab: string): ViewId | null {
  if (tab === '数据分析-旧' || tab === '数据分析-新') return 'analysisLegacy'
  return PORTAL_PAGES.find((item) => item.tab === tab)?.id ?? null
}
