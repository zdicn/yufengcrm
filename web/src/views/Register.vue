<template>
  <div class="register">
    <div class="card">
      <div class="brand">御风设计</div>
      <div class="sub">注册入驻</div>
      <el-radio-group v-model="form.role" style="margin-bottom:18px">
        <el-radio-button value="customer">我是客户</el-radio-button>
        <el-radio-button value="worker">我是设计师</el-radio-button>
      </el-radio-group>
      <el-form label-position="top" @submit.prevent>
        <el-form-item label="用户名">
          <el-input v-model="form.username" placeholder="2-32 个字符，登录用" />
        </el-form-item>
        <el-form-item label="密码">
          <el-input v-model="form.password" type="password" show-password placeholder="至少 6 位" />
        </el-form-item>
        <el-form-item label="邮箱">
          <el-input v-model="form.email" placeholder="用于找回密码（手机号可在个人中心补填）" />
        </el-form-item>
        <el-form-item label="邮箱验证码">
          <div style="display:flex;gap:8px;width:100%">
            <el-input v-model="form.email_code" placeholder="6 位验证码（开启邮箱验证后必填）" />
            <el-button :disabled="cooldown > 0" @click="sendCode">{{ cooldown > 0 ? cooldown + 's' : '获取验证码' }}</el-button>
          </div>
        </el-form-item>
        <el-button type="primary" style="width:100%" :loading="loading" @click="submit">注册</el-button>
      </el-form>
      <p class="hint">
        注册后请到个人中心补填手机号；后台开启短信验证码后，可用手机号验证码登录。
      </p>
      <p class="hint">已有账号？<a href="#/login">去登录</a> ｜ 客户查单 <a href="#/portal">客户登录</a></p>
    </div>
  </div>
</template>

<script setup>
import { reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'

const form = reactive({ role: 'customer', username: '', password: '', email: '', email_code: '' })
const loading = ref(false)
const cooldown = ref(0)
let timer = null

async function sendCode() {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) return ElMessage.warning('请先填写正确邮箱')
  const r = await fetch('/api/auth/email/send', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: form.email, purpose: 'register' }),
  })
  const d = await r.json()
  if (!r.ok) return ElMessage.error(d.error || '发送失败')
  ElMessage.success(d.message || '验证码已发送')
  cooldown.value = 60
  timer = setInterval(() => { cooldown.value -= 1; if (cooldown.value <= 0) clearInterval(timer) }, 1000)
}

async function submit() {
  if (!form.username || form.username.trim().length < 2) return ElMessage.warning('用户名至少 2 个字符')
  if (!form.password || form.password.length < 6) return ElMessage.warning('密码至少 6 位')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) return ElMessage.warning('请输入正确的邮箱')
  loading.value = true
  try {
    const r = await fetch('/api/auth/register', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    })
    const d = await r.json()
    if (!r.ok) return ElMessage.error(d.error || '注册失败')
    if (d.role === 'worker') {
      localStorage.setItem('crm_token', d.token)
      ElMessage.success('注册成功，正在进入个人中心')
      location.hash = '#/app/profile'
    } else {
      localStorage.setItem('crm_customer_token', d.token)
      ElMessage.success('注册成功，正在进入查单中心')
      location.hash = '#/portal'
    }
    location.reload()
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.register { min-height: 100vh; background: #f4f0e8; display: flex; align-items: center; justify-content: center; padding: 24px; font-family: "PingFang SC","Microsoft YaHei",sans-serif; }
.card { width: 380px; background: #fff; border: 1px solid #e6dfd2; border-radius: 12px; padding: 28px; }
.brand { font-size: 24px; letter-spacing: .2em; font-weight: 600; }
.sub { font-size: 12px; color: #8b857a; margin: 6px 0 20px; letter-spacing: .15em; }
.hint { font-size: 12px; color: #8b857a; line-height: 1.8; margin-top: 12px; }
</style>
