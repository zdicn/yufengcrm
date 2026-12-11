import axios from 'axios'
import { ElMessage, ElMessageBox } from 'element-plus'

const api = axios.create({ baseURL: '/api', timeout: 15000 })

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('crm_token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

api.interceptors.response.use(
  (res) => res.data,
  async (err) => {
    const status = err.response?.status
    const msg = err.response?.data?.error || err.message || '请求失败'
    const cfg = err.config
    // 重要操作二次确认：后端要求密码时自动弹窗并重试一次
    if (status === 400 && msg.includes('二次确认') && cfg && !cfg._confirmRetry) {
      const { value } = await ElMessageBox.prompt('该操作需要二次确认，请输入登录密码', '二次确认', {
        inputType: 'password',
        inputPattern: /\S+/,
        inputErrorMessage: '请输入登录密码',
        confirmButtonText: '确认执行',
        cancelButtonText: '取消',
      }).catch(() => ({}))
      if (!value) return Promise.reject(new Error('已取消'))
      cfg._confirmRetry = true
      let data = {}
      try { data = cfg.data ? JSON.parse(cfg.data) : {} } catch { data = {} }
      cfg.data = JSON.stringify({ ...data, confirm_password: value })
      return api.request(cfg)
    }
    if (status === 401) {
      localStorage.removeItem('crm_token')
      if (!location.hash.startsWith('#/login')) location.hash = '#/login'
    }
    ElMessage.error(msg)
    return Promise.reject(new Error(msg))
  }
)

export default api
