import { createRouter, createWebHashHistory } from 'vue-router'
import { useAuthStore } from '../store/auth'

const routes = [
  { path: '/', component: () => import('../views/Site.vue'), meta: { public: true } },
  { path: '/site', redirect: '/' },
  { path: '/portal', component: () => import('../views/Portal.vue'), meta: { public: true } },
  { path: '/pay/:token', component: () => import('../views/Pay.vue'), meta: { public: true } },
  { path: '/login', component: () => import('../views/Login.vue'), meta: { public: true } },
  { path: '/register', component: () => import('../views/Register.vue'), meta: { public: true } },
  {
    path: '/app',
    component: () => import('../views/Layout.vue'),
    children: [
      { path: '', redirect: '/app/dashboard' },
      { path: 'dashboard', component: () => import('../views/Dashboard.vue'), meta: { title: '工作台', roles: ['admin', 'cs', 'finance'] } },
      { path: 'orders', component: () => import('../views/Orders.vue'), meta: { title: '订单管理' } },
      { path: 'tasks', component: () => import('../views/Tasks.vue'), meta: { title: '抢单大厅', roles: ['worker', 'admin'] } },
      { path: 'assist', component: () => import('../views/Assist.vue'), meta: { title: '客服辅助', roles: ['cs', 'admin'] } },
      { path: 'tools', component: () => import('../views/Tools.vue'), meta: { title: '素材工具', roles: ['cs', 'admin'] } },
      { path: 'content', component: () => import('../views/Content.vue'), meta: { title: '内容与官网', roles: ['cs', 'admin'] } },
      { path: 'audit', component: () => import('../views/Audit.vue'), meta: { title: '费用审计', roles: ['admin', 'cs', 'finance'] } },
      { path: 'rankings', component: () => import('../views/Rankings.vue'), meta: { title: '评估排行', roles: ['admin', 'cs'] } },
      { path: 'profile', component: () => import('../views/Profile.vue'), meta: { title: '个人中心' } },
      { path: 'customers', component: () => import('../views/Customers.vue'), meta: { title: '客户管理', roles: ['cs', 'admin'] } },
      { path: 'users', component: () => import('../views/Users.vue'), meta: { title: '人员管理', roles: ['admin', 'cs'] } },
      { path: 'settings', component: () => import('../views/Settings.vue'), meta: { title: '系统设置', roles: ['admin'] } },
    ],
  },
  { path: '/:pathMatch(.*)*', redirect: '/' },
]

const router = createRouter({
  history: createWebHashHistory(),
  routes,
})

router.beforeEach(async (to) => {
  const auth = useAuthStore()
  // io 子域访问根路径 → 进后台；官网根路径 → 展示官网（客户端跳转，nginx 不参与重定向）
  if (to.path === '/' && location.hostname.startsWith('io.')) {
    if (auth.token) { try { await auth.fetchMe() } catch {} }
    return auth.token ? '/app/dashboard' : '/login'
  }
  if (to.meta.public) return true
  if (!auth.token) return '/login'
  if (!auth.user) {
    try { await auth.fetchMe() } catch { return '/login' }
  }
  if (to.meta.roles && !to.meta.roles.includes(auth.user.role)) {
    return auth.user.role === 'worker' ? '/app/profile' : '/app/dashboard'
  }
  return true
})

export default router
