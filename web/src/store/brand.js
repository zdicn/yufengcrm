import { reactive } from 'vue'

export const brand = reactive({ name: '御风设计', company: '御风设计文化传播有限公司' })

export async function loadBrand() {
  try {
    const resp = await fetch('/api/meta')
    const data = await resp.json()
    if (data.brandName) brand.name = data.brandName
    if (data.companyName) brand.company = data.companyName
  } catch {
    // 后端未就绪时使用默认名
  }
  document.title = `${brand.name} · 企微 CRM 订单管理`
}
