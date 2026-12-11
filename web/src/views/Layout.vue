<template>
  <el-container class="layout">
    <el-aside width="210px" class="aside">
      <div class="logo">{{ brand.name }}<span class="logo-sub"> · CRM</span></div>
      <el-menu :default-active="route.path" router background-color="#001529" text-color="#a6adb4" active-text-color="#fff">
        <el-menu-item v-if="!auth.isWorker" index="/app/dashboard">
          <el-badge :value="todoCount" :hidden="!todoCount" :max="99" class="menu-badge">
            <el-icon><Odometer /></el-icon>
          </el-badge>
          <span>工作台</span>
        </el-menu-item>
        <el-menu-item index="/app/orders"><el-icon><Tickets /></el-icon><span>订单管理</span></el-menu-item>
        <el-menu-item v-if="auth.isWorker || auth.isAdmin" index="/app/tasks"><el-icon><Aim /></el-icon><span>抢单大厅</span></el-menu-item>
        <el-menu-item v-if="auth.isCs || auth.isAdmin" index="/app/assist"><el-icon><ChatDotRound /></el-icon><span>客服辅助</span></el-menu-item>
        <el-menu-item v-if="auth.isCs || auth.isAdmin" index="/app/tools"><el-icon><Grid /></el-icon><span>素材工具</span></el-menu-item>
        <el-menu-item v-if="auth.isCs || auth.isAdmin" index="/app/content"><el-icon><Monitor /></el-icon><span>内容与官网</span></el-menu-item>
        <el-menu-item v-if="auth.isAdmin || auth.isCs || auth.isFinance" index="/app/audit"><el-icon><Wallet /></el-icon><span>费用审计</span></el-menu-item>
        <el-menu-item v-if="auth.isCs || auth.isAdmin" index="/app/rankings"><el-icon><Trophy /></el-icon><span>评估排行</span></el-menu-item>
        <el-menu-item v-if="auth.isCs || auth.isAdmin" index="/app/customers"><el-icon><Avatar /></el-icon><span>客户管理</span></el-menu-item>
        <el-menu-item v-if="auth.isCs || auth.isAdmin" index="/app/users"><el-icon><User /></el-icon><span>人员管理</span></el-menu-item>
        <el-menu-item v-if="auth.isAdmin" index="/app/settings"><el-icon><Setting /></el-icon><span>系统设置</span></el-menu-item>
        <el-menu-item index="/app/profile"><el-icon><UserFilled /></el-icon><span>个人中心</span></el-menu-item>
      </el-menu>
    </el-aside>
    <el-container>
      <el-header class="header">
        <div class="header-title">{{ route.meta.title || '' }}</div>
        <div style="display:flex;align-items:center;gap:12px">
          <el-tooltip :content="notifyEnabled ? '桌面提醒已开启' : '开启新待办桌面提醒'">
            <el-button link @click="enableNotify"><el-icon :size="18"><Bell /></el-icon></el-button>
          </el-tooltip>
          <el-dropdown @command="onCommand">
          <span class="user-info">
            <el-avatar :size="28" style="background:#409eff">{{ (auth.user?.name || '?').slice(0,1) }}</el-avatar>
            <span style="margin:0 6px">{{ auth.user?.name }}</span>
            <el-tag size="small" :type="roleTagType">{{ roleLabel }}</el-tag>
            <el-icon><ArrowDown /></el-icon>
          </span>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item command="profile">个人中心</el-dropdown-item>
              <el-dropdown-item command="logout">退出登录</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
        </div>
      </el-header>
      <el-main class="main"><router-view /></el-main>
    </el-container>
  </el-container>
</template>

<script setup>
import { ref, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElNotification } from 'element-plus'
import { useAuthStore } from '../store/auth'
import { ROLE_MAP } from '../utils/format'
import { brand } from '../store/brand'
import api from '../api'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const todoCount = ref(0)
const notifyEnabled = ref(typeof Notification !== 'undefined' && Notification.permission === 'granted')
let timer = null
let prevCount = null
const baseTitle = document.title

function enableNotify() {
  if (typeof Notification === 'undefined') {
    ElNotification({ title: '不支持桌面通知', message: '当前浏览器不支持，请使用 Chrome/Edge', type: 'info' })
    return
  }
  Notification.requestPermission().then((p) => {
    notifyEnabled.value = p === 'granted'
    ElNotification({
      title: p === 'granted' ? '桌面提醒已开启' : '未开启提醒',
      message: p === 'granted' ? '有新待办时会弹出系统通知' : '可在浏览器设置中允许通知',
      type: p === 'granted' ? 'success' : 'info',
    })
  })
}

async function loadTodos() {
  if (!(auth.isCs || auth.isAdmin)) return
  const d = await api.get('/orders/todos').catch(() => null)
  if (!d) return
  const count = d.total || 0
  if (prevCount !== null && count > prevCount) {
    const diff = count - prevCount
    const body = `新增 ${diff} 项待办，点击查看工作台`
    if (notifyEnabled.value) {
      const n = new Notification('御风设计 · 新待办', { body })
      n.onclick = () => { window.focus(); router.push('/app/dashboard'); n.close() }
    } else {
      ElNotification({ title: '有新待办', message: body, type: 'warning', duration: 6000, onClick: () => router.push('/app/dashboard') })
    }
  }
  prevCount = count
  todoCount.value = count
  document.title = count ? `(${count}) ${baseTitle}` : baseTitle
}

onMounted(() => {
  loadTodos()
  timer = setInterval(loadTodos, 5 * 60 * 1000)
})
onUnmounted(() => { if (timer) clearInterval(timer) })

const roleLabel = ROLE_MAP[auth.user?.role]?.label || ''
const roleTagType = ROLE_MAP[auth.user?.role]?.type || 'info'

function onCommand(cmd) {
  if (cmd === 'profile') {
    router.push('/app/profile')
  } else if (cmd === 'logout') {
    auth.logout()
    router.replace('/login')
  }
}
</script>

<style scoped>
.layout { height: 100%; }
.aside { background: #001529; }
.logo { color: #fff; font-size: 18px; font-weight: 700; padding: 18px 20px; letter-spacing: 1px; }
.logo-sub { font-size: 12px; font-weight: 400; opacity: .7; }
.aside :deep(.el-menu) { border-right: none; }
.header { background: #fff; display: flex; align-items: center; justify-content: space-between; box-shadow: 0 1px 4px rgba(0,0,0,.06); z-index: 1; }
.header-title { font-size: 16px; font-weight: 600; color: #303133; }
.user-info { cursor: pointer; display: flex; align-items: center; color: #606266; font-size: 14px; }
.main { padding: 16px; }
.menu-badge :deep(.el-badge__content) { transform: translate(30%, -30%) scale(.85); }
</style>
