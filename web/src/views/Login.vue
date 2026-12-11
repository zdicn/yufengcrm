<template>
  <div class="login-page">
    <div class="login-card">
      <div class="login-title">{{ brand.name }}</div>
      <div class="login-sub">{{ brand.company }} · 企微 CRM 订单管理</div>
      <el-form v-if="mode === 'pwd'" @submit.prevent="doLogin">
        <el-form-item>
          <el-input v-model="username" placeholder="账号 / 邮箱 / 手机号" size="large">
            <template #prefix><el-icon><User /></el-icon></template>
          </el-input>
        </el-form-item>
        <el-form-item>
          <el-input v-model="password" type="password" placeholder="密码" size="large" show-password @keyup.enter="doLogin">
            <template #prefix><el-icon><Lock /></el-icon></template>
          </el-input>
        </el-form-item>
        <el-button type="primary" size="large" style="width:100%" :loading="loading" @click="doLogin">登 录</el-button>
      </el-form>
      <el-form v-else @submit.prevent="doSmsLogin">
        <el-form-item><el-input v-model="phone" placeholder="手机号" size="large" /></el-form-item>
        <el-form-item>
          <div style="display:flex;gap:8px;width:100%">
            <el-input v-model="code" placeholder="验证码" size="large" />
            <el-button size="large" :disabled="cooldown > 0" @click="sendCode">{{ cooldown > 0 ? cooldown + 's' : '获取验证码' }}</el-button>
          </div>
        </el-form-item>
        <el-button type="primary" size="large" style="width:100%" :loading="loading" @click="doSmsLogin">验证码登录</el-button>
      </el-form>
      <el-button size="large" style="width:100%;margin-top:12px" :loading="wecomLoading" @click="wecomLogin">
        企业微信登录
      </el-button>
      <div v-if="wecomError" class="wecom-error">{{ wecomError }}</div>
      <div style="text-align:center;margin-top:10px" v-if="smsEnabled">
        <el-button link type="primary" @click="mode = mode === 'pwd' ? 'sms' : 'pwd'">
          {{ mode === 'pwd' ? '手机验证码登录' : '账号密码登录' }}
        </el-button>
      </div>
      <div class="login-tip">还没有账号？<a href="#/register">立即注册</a> ｜ 客户查单 <a href="#/portal">客户登录</a> ｜ <a href="javascript:;" @click="forgotPassword">忘记密码</a></div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import api from '../api'
import { useAuthStore } from '../store/auth'
import { brand } from '../store/brand'

const router = useRouter()
const route = useRoute()
const auth = useAuthStore()
const username = ref('')
const password = ref('')
const mode = ref('pwd')
const smsEnabled = ref(false)
const phone = ref('')
const code = ref('')
const cooldown = ref(0)
let timer = null
const loading = ref(false)
const wecomLoading = ref(false)
const wecomError = ref(route.query.wecom_error || '')

onMounted(() => {
  api.get('/meta').then((m) => { smsEnabled.value = Boolean(m.smsEnabled) }).catch(() => {})
  // 企微 OAuth 回跳：#wecom_token=<TOKEN>&redirect=/
  const hash = location.hash || ''
  const m = hash.match(/wecom_token=([^&]+)/)
  if (m) {
    auth.setToken(decodeURIComponent(m[1]))
    const redirect = (hash.match(/redirect=([^&]+)/) || [])[1]
    auth.fetchMe().then(() => {
      const home = auth.user?.role === 'worker' ? '/app/profile' : '/app/dashboard'
    router.replace(decodeURIComponent(redirect || home))
    }).catch(() => {
      wecomError.value = '企微登录失败：token 无效'
    })
  }
})

async function doLogin() {
  if (!username.value || !password.value) return ElMessage.warning('请输入账号和密码')
  loading.value = true
  try {
    await auth.login(username.value.trim(), password.value)
    ElMessage.success(`欢迎，${auth.user.name}`)
    const home = auth.user?.role === 'worker' ? '/app/profile' : '/app/dashboard'
    router.replace(route.query.redirect || home)
  } finally {
    loading.value = false
  }
}

async function sendCode() {
  if (!/^1\d{10}$/.test(phone.value)) return ElMessage.warning('请输入正确的手机号')
  const r = await fetch('/api/auth/sms/send', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: phone.value }),
  })
  const d = await r.json()
  if (!r.ok) return ElMessage.error(d.error || '发送失败')
  ElMessage.success('验证码已发送')
  cooldown.value = 60
  timer = setInterval(() => {
    cooldown.value -= 1
    if (cooldown.value <= 0) clearInterval(timer)
  }, 1000)
}

async function doSmsLogin() {
  if (!phone.value || !code.value) return ElMessage.warning('请输入手机号和验证码')
  loading.value = true
  try {
    const r = await fetch('/api/auth/sms/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: phone.value, code: code.value }),
    })
    const d = await r.json()
    if (!r.ok) return ElMessage.error(d.error || '登录失败')
    auth.setToken(d.token)
    auth.user = d.user
    ElMessage.success(`欢迎，${d.user.name}`)
    const home = d.user?.role === 'worker' ? '/app/profile' : '/app/dashboard'
    router.replace(home)
  } finally {
    loading.value = false
  }
}

async function forgotPassword() {
  const { value: mail } = await ElMessageBox.prompt('注册邮箱', '找回密码', { inputPlaceholder: 'name@example.com' }).catch(() => ({}))
  if (!mail) return
  const s = await fetch('/api/auth/email/send', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: mail, purpose: 'reset' }),
  }).then((r) => r.json())
  if (!s.ok) return ElMessage.error(s.error || '发送失败')
  ElMessage.success(s.message || '验证码已发送')
  const { value: code } = await ElMessageBox.prompt('邮箱验证码', '找回密码').catch(() => ({}))
  if (!code) return
  const { value: pwd } = await ElMessageBox.prompt('新密码（至少 6 位）', '设置新密码', { inputType: 'password' }).catch(() => ({}))
  if (!pwd) return
  const r = await fetch('/api/auth/password/reset-by-email', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: mail, code, new_password: pwd, role: 'worker' }),
  }).then((x) => x.json())
  if (!r.ok) return ElMessage.error(r.error || '重置失败')
  ElMessage.success('密码已重置，请用新密码登录')
}

async function wecomLogin() {
  wecomLoading.value = true
  try {
    const data = await api.get('/wecom/oauth-url', { params: { state: 'login' } })
    location.href = data.url
  } catch {
    wecomError.value = '企业微信未配置，请在 .env 中填写凭证后重启服务'
    wecomLoading.value = false
  }
}
</script>

<style scoped>
.login-page { height: 100%; display: flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, #1e3c72 0%, #2a5298 100%); }
.login-card { width: 380px; background: #fff; border-radius: 12px; padding: 40px 36px; box-shadow: 0 12px 40px rgba(0,0,0,.25); }
.login-title { font-size: 22px; font-weight: 700; text-align: center; color: #303133; }
.login-sub { font-size: 13px; color: #909399; text-align: center; margin: 6px 0 24px; }
.wecom-error { margin-top: 12px; font-size: 12px; color: #f56c6c; }
.login-tip { margin-top: 16px; font-size: 12px; color: #c0c4cc; text-align: center; }
</style>
