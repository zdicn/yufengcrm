export function formatDT(iso) {
  if (!iso) return '-'
  const d = new Date(iso)
  if (isNaN(d)) return String(iso)
  return d.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

export function money(n) {
  if (n == null || n === '') return '-'
  return '¥' + Number(n).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export const STATUS_MAP = {
  draft: { label: '草稿·谈单中', type: 'info' },
  pending_confirm: { label: '待定金', type: 'warning' },
  queued: { label: '待接单', type: 'warning' },
  demo: { label: '做初稿', type: 'primary' },
  demo_review: { label: '客户看样', type: 'warning' },
  scoping: { label: '定需求', type: 'primary' },
  producing: { label: '制作中', type: 'primary' },
  closed: { label: '已关单', type: 'success' },
  aftercare: { label: '小修中', type: 'success' },
  on_hold: { label: '已挂起', type: 'info' },
  cancelled: { label: '已取消', type: 'danger' },
  refunded: { label: '已退款', type: 'danger' },
  disputed: { label: '争议中', type: 'danger' },
}

export const MAIN_STATUSES = ['draft', 'pending_confirm', 'queued', 'demo', 'demo_review', 'scoping', 'producing', 'aftercare', 'closed']

export const PRIORITY_MAP = {
  low: { label: '低', type: 'info' },
  normal: { label: '普通', type: '' },
  high: { label: '高', type: 'warning' },
  urgent: { label: '紧急', type: 'danger' },
}

export const ROLE_MAP = {
  admin: { label: '管理员', type: 'danger' },
  cs: { label: '客服', type: 'warning' },
  worker: { label: '设计师', type: 'success' },
  finance: { label: '财务', type: 'primary' },
}

export const CHECKPOINTS = ['定金确认', 'DEMO 转交', '需求确认', '尾款确认', '成品核对']
