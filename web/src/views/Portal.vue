<template>
  <div class="portal">
    <template v-if="!data.customer">
      <div class="login-card">
        <div class="brand">御风设计</div>
        <div class="sub">客户查单 · 账号登录</div>
        <el-form v-if="mode === 'pwd'" label-position="top" @submit.prevent>
          <el-form-item label="账号"><el-input v-model="login.username" placeholder="用户名 / 邮箱 / 手机号" /></el-form-item>
          <el-form-item label="密码"><el-input v-model="login.password" type="password" show-password @keyup.enter="doLogin" /></el-form-item>
          <el-button type="primary" style="width:100%" :loading="logging" @click="doLogin">登录</el-button>
        </el-form>
        <el-form v-else label-position="top" @submit.prevent>
          <el-form-item label="手机号"><el-input v-model="phone" /></el-form-item>
          <el-form-item label="验证码">
            <div style="display:flex;gap:8px;width:100%">
              <el-input v-model="code" />
              <el-button :disabled="cooldown > 0" @click="sendCode">{{ cooldown > 0 ? cooldown + 's' : '获取验证码' }}</el-button>
            </div>
          </el-form-item>
          <el-button type="primary" style="width:100%" :loading="logging" @click="doSmsLogin">验证码登录</el-button>
        </el-form>
        <div v-if="smsEnabled" style="text-align:center;margin-top:10px">
          <el-button link type="primary" @click="mode = mode === 'pwd' ? 'sms' : 'pwd'">
            {{ mode === 'pwd' ? '手机验证码登录' : '账号密码登录' }}
          </el-button>
        </div>
        <p class="hint">账号由客服开通，也可 <a href="#/register">自助注册</a>；忘记密码请联系客服重置。</p>
        <p class="hint"><a href="javascript:;" @click="forgotPassword">忘记密码（邮箱验证码）</a></p>
      </div>
    </template>

    <template v-else>
      <header class="head">
        <div>
          <div class="brand">御风设计</div>
          <div class="sub">客户自助查单</div>
        </div>
        <div class="who">
          {{ data.customer.name }}<span v-if="data.customer.company"> · {{ data.customer.company }}</span>
          <el-button link type="primary" size="small" @click="logout">退出</el-button>
        </div>
      </header>

      <section class="stats">
        <div class="stat"><b>{{ data.summary.totalOrders }}</b><span>累计订单</span></div>
        <div class="stat"><b>¥{{ money(data.summary.totalPaid) }}</b><span>累计已付</span></div>
        <div class="stat"><b :class="{ warn: data.summary.balance > 0 }">¥{{ money(data.summary.balance) }}</b><span>待付余额</span></div>
        <div class="stat"><b>{{ data.summary.active }}</b><span>进行中</span></div>
      </section>

      <section class="panel">
        <h3>我的钱包</h3>
        <div class="wallet-row">
          <div class="balance">余额 <b>¥{{ money(wallet.balance) }}</b> <span style="font-size:12px;color:#8b857a">可用 ¥{{ money(wallet.available) }} · 锁定 ¥{{ money(wallet.locked) }}</span></div>
          <el-button type="primary" plain @click="recharge">充值</el-button>
          <el-button plain @click="withdraw">提现</el-button>
        </div>
        <el-table :data="wallet.txns" size="small" empty-text="暂无流水" style="margin-top:10px">
          <el-table-column label="类型" width="100">
            <template #default="{ row }">{{ { recharge: '充值', order_pay: '订单支付', withdraw: '提现', withdraw_reject: '提现退回', order_pay_refund: '支付退回' }[row.type] || row.type }}</template>
          </el-table-column>
          <el-table-column label="金额" width="100">
            <template #default="{ row }"><span :class="{ warn: row.amount < 0 }">{{ row.amount > 0 ? '+' : '' }}{{ money(row.amount) }}</span></template>
          </el-table-column>
          <el-table-column label="余额" width="100"><template #default="{ row }">¥{{ money(row.balance_after) }}</template></el-table-column>
          <el-table-column prop="note" label="备注" />
          <el-table-column label="时间" width="150"><template #default="{ row }">{{ String(row.created_at).slice(0, 16).replace('T', ' ') }}</template></el-table-column>
        </el-table>
      </section>

      <section class="panel">
        <h3>我的订单</h3>
        <el-table :data="data.orders" size="small" empty-text="暂无订单">
          <el-table-column prop="order_no" label="订单号" width="160" />
          <el-table-column prop="item_name" label="服务" min-width="120" />
          <el-table-column label="金额" width="90"><template #default="{ row }">¥{{ money(row.customer_price) }}</template></el-table-column>
          <el-table-column label="已付" width="90"><template #default="{ row }">¥{{ money(row.paid) }}</template></el-table-column>
          <el-table-column label="待付" width="90">
            <template #default="{ row }"><span :class="{ warn: row.due > 0 }">¥{{ money(row.due) }}</span></template>
          </el-table-column>
          <el-table-column label="状态" width="100"><template #default="{ row }"><el-tag size="small">{{ row.status_text }}</el-tag></template></el-table-column>
          <el-table-column label="交期" width="110"><template #default="{ row }">{{ row.due_at ? String(row.due_at).slice(0, 10) : '-' }}</template></el-table-column>
          <el-table-column label="建单" width="110"><template #default="{ row }">{{ String(row.created_at).slice(0, 10) }}</template></el-table-column>
          <el-table-column label="操作" width="110">
            <template #default="{ row }">
              <el-button v-if="['pending_confirm', 'scoping'].includes(row.status) && row.due > 0" size="small" type="primary" link @click="payWithWallet(row)">余额支付</el-button>
            </template>
          </el-table-column>
        </el-table>
      </section>

      <section class="panel">
        <h3>我的资料</h3>
        <el-form label-width="80px" style="max-width:460px">
          <el-form-item label="联系人"><el-input v-model="form.contact" /></el-form-item>
          <el-form-item label="电话"><el-input v-model="form.phone" /></el-form-item>
          <el-form-item label="微信"><el-input v-model="form.wechat" /></el-form-item>
          <el-form-item label="邮箱"><el-input v-model="form.email" /></el-form-item>
          <el-form-item label="地址"><el-input v-model="form.address" /></el-form-item>
          <el-button type="primary" :loading="saving" @click="save">保存资料</el-button>
        </el-form>
      </section>

      <section class="panel">
        <h3>修改密码</h3>
        <el-form label-width="80px" style="max-width:420px">
          <el-form-item label="原密码"><el-input v-model="pwd.old" type="password" show-password /></el-form-item>
          <el-form-item label="新密码"><el-input v-model="pwd.new" type="password" show-password /></el-form-item>
          <el-button type="primary" :loading="changing" @click="changePwd">修改密码</el-button>
        </el-form>
      </section>

      <footer class="foot">如需修改订单或加急，请直接联系客服 · 御风设计文化传播有限公司</footer>
    </template>
  </div>
</template>

<script setup>
import { ref, reactive, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'

const KEY = 'crm_customer_token'
const token = ref(localStorage.getItem(KEY) || '')
const data = ref({ customer: null, orders: [], summary: {} })
const saving = ref(false)
const logging = ref(false)
const login = reactive({ username: '', password: '' })
const mode = ref('pwd')
const smsEnabled = ref(false)
const phone = ref('')
const code = ref('')
const cooldown = ref(0)
let timer = null
const form = reactive({ contact: '', phone: '', wechat: '', email: '', address: '' })
const pwd = reactive({ old: '', new: '' })
const changing = ref(false)
const wallet = ref({ balance: 0, txns: [] })

async function loadWallet() {
  if (!token.value) return
  const r = await fetch('/api/portal/wallet', { headers: { Authorization: 'Bearer ' + token.value } })
  if (r.ok) wallet.value = await r.json()
}

async function recharge() {
  const { value } = await ElMessageBox.prompt('充值金额（元）', '充值', {
    inputPattern: /^\d+(\.\d{1,2})?$/, inputErrorMessage: '请输入正确金额',
  }).catch(() => ({}))
  if (value === undefined) return
  const r = await fetch('/api/portal/wallet/recharge', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token.value },
    body: JSON.stringify({ amount: Number(value) }),
  })
  const d = await r.json()
  if (!r.ok) return ElMessage.error(d.error || '充值失败')
  ElMessage.success('已生成充值支付单，请在新窗口完成支付')
  window.open(d.url, '_blank')
}

async function withdraw() {
  const { value } = await ElMessageBox.prompt('提现金额（元）', '提现', {
    inputPattern: /^\d+(\.\d{1,2})?$/, inputErrorMessage: '请输入正确金额',
  }).catch(() => ({}))
  if (value === undefined) return
  const r = await fetch('/api/portal/wallet/withdraw', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token.value },
    body: JSON.stringify({ amount: Number(value) }),
  })
  const d = await r.json()
  if (!r.ok) return ElMessage.error(d.error || '提现失败')
  ElMessage.success('提现申请已提交，等待审核')
  loadWallet()
}

async function payWithWallet(row) {
  const ok = await ElMessageBox.confirm(`用余额支付订单 ${row.order_no}？`, '余额支付', { type: 'warning' }).then(() => true).catch(() => false)
  if (!ok) return
  const r = await fetch('/api/portal/wallet/pay', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token.value },
    body: JSON.stringify({ order_id: row.id }),
  })
  const d = await r.json()
  if (!r.ok) return ElMessage.error(d.error || '支付失败')
  ElMessage.success('支付成功')
  await load()
}

const money = (v) => Number(v || 0).toFixed(2)

async function load() {
  if (!token.value) return
  const r = await fetch('/api/portal/me', { headers: { Authorization: 'Bearer ' + token.value } })
  if (r.status === 401) { token.value = ''; localStorage.removeItem(KEY); return }
  const d = await r.json()
  data.value = d
  Object.assign(form, {
    contact: d.customer.contact || '', phone: d.customer.phone || '',
    wechat: d.customer.wechat || '', email: d.customer.email || '', address: d.customer.address || '',
  })
  await loadWallet()
}

async function doLogin() {
  if (!login.username || !login.password) return ElMessage.warning('请输入账号和密码')
  logging.value = true
  try {
    const r = await fetch('/api/portal/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(login),
    })
    const d = await r.json()
    if (!r.ok) return ElMessage.error(d.error || '登录失败')
    token.value = d.token
    localStorage.setItem(KEY, d.token)
    await load()
  } finally {
    logging.value = false
  }
}

async function sendCode() {
  if (!/^1\d{10}$/.test(phone.value)) return ElMessage.warning('请输入正确的手机号')
  const r = await fetch('/api/auth/sms/send', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: phone.value, role: 'customer' }),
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
  const r = await fetch('/api/auth/sms/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: phone.value, code: code.value, role: 'customer' }),
  })
  const d = await r.json()
  if (!r.ok) return ElMessage.error(d.error || '登录失败')
  token.value = d.token
  localStorage.setItem(KEY, d.token)
  await load()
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
    body: JSON.stringify({ email: mail, code, new_password: pwd, role: 'customer' }),
  }).then((x) => x.json())
  if (!r.ok) return ElMessage.error(r.error || '重置失败')
  ElMessage.success('密码已重置，请用新密码登录')
}

async function logout() {
  await fetch('/api/portal/logout', { method: 'POST', headers: { Authorization: 'Bearer ' + token.value } }).catch(() => {})
  token.value = ''
  localStorage.removeItem(KEY)
  data.value = { customer: null, orders: [], summary: {} }
}

async function changePwd() {
  if (!pwd.new || pwd.new.length < 6) return ElMessage.warning('新密码至少 6 位')
  changing.value = true
  try {
    const r = await fetch('/api/portal/me/password', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token.value },
      body: JSON.stringify({ old_password: pwd.old, new_password: pwd.new }),
    })
    const d = await r.json()
    if (!r.ok) return ElMessage.error(d.error || '修改失败')
    ElMessage.success('密码已修改')
    pwd.old = ''
    pwd.new = ''
  } finally {
    changing.value = false
  }
}

async function save() {
  saving.value = true
  try {
    await fetch('/api/portal/me/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token.value },
      body: JSON.stringify(form),
    })
    ElMessage.success('资料已保存')
  } finally {
    saving.value = false
  }
}

onMounted(async () => {
  fetch('/api/meta').then((r) => r.json()).then((m) => { smsEnabled.value = Boolean(m.smsEnabled) }).catch(() => {})
  await load()
})
</script>

<style scoped>
.portal { min-height: 100vh; background: #f4f0e8; color: #1c1b19; padding: 28px 5vw 60px; font-family: "PingFang SC","Microsoft YaHei",sans-serif; }
.login-card { max-width: 380px; margin: 14vh auto 0; background: #fff; border: 1px solid #e6dfd2; border-radius: 12px; padding: 28px; }
.login-card .brand { font-size: 24px; letter-spacing: .2em; font-weight: 600; }
.login-card .sub { font-size: 12px; color: #8b857a; margin: 6px 0 20px; letter-spacing: .15em; }
.hint { font-size: 12px; color: #8b857a; margin-top: 14px; }
.head { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 1px solid rgba(14,14,17,.15); padding-bottom: 16px; margin-bottom: 22px; }
.brand { font-size: 22px; letter-spacing: .2em; font-weight: 600; }
.sub { font-size: 12px; color: #8b857a; margin-top: 4px; letter-spacing: .15em; }
.who { font-size: 14px; color: #4a463f; }
.stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 22px; }
.stat { background: #fff; border: 1px solid #e6dfd2; border-radius: 10px; padding: 16px; display: flex; flex-direction: column; gap: 6px; }
.stat b { font-size: 22px; }
.stat span { color: #8b857a; font-size: 12px; }
.wallet-row { display: flex; align-items: center; gap: 12px; }
.wallet-row .balance { font-size: 15px; margin-right: 8px; }
.wallet-row .balance b { font-size: 24px; }
.warn { color: #c45656; }
.panel { background: #fff; border: 1px solid #e6dfd2; border-radius: 10px; padding: 18px; margin-bottom: 18px; }
.panel h3 { margin: 0 0 12px; font-size: 16px; }
.foot { color: #8b857a; font-size: 12px; text-align: center; margin-top: 24px; letter-spacing: .1em; }
@media (max-width: 800px) { .stats { grid-template-columns: repeat(2, 1fr); } }
</style>
