<template>
  <el-row :gutter="16">
    <el-col :span="10">
      <el-card shadow="never">
        <template #header><b>个人中心</b></template>
        <div style="display:flex;gap:12px;align-items:center">
          <el-avatar :size="56" style="background:#409eff">{{ (user.name || '?').slice(0, 1) }}</el-avatar>
          <div>
            <div style="font-size:16px;font-weight:600">
              {{ user.name }}
              <el-tag size="small">{{ roleLabel() }}</el-tag>
              <el-tag v-if="user.role === 'worker'" size="small" :type="levelType">{{ stats.level || '新锐设计师' }}</el-tag>
            </div>
            <div style="color:#909399;font-size:12px">账号：{{ user.username }}</div>
          </div>
        </div>
        <el-descriptions :column="1" border size="small" style="margin-top:12px">
          <el-descriptions-item label="企微 UserID">{{ user.wecom_userid || '未绑定' }}</el-descriptions-item>
          <el-descriptions-item label="入职时间">{{ user.joined_at || '未填写' }}</el-descriptions-item>
          <el-descriptions-item label="擅长品类">{{ user.skills || '未填写' }}</el-descriptions-item>
          <el-descriptions-item v-if="user.role === 'worker'" label="在线时段">
            {{ (form.work_days || []).map((d) => WEEKDAYS.find((w) => w.value === d)?.label).join('、') || '未填写' }}
            <span v-if="form.online_start && form.online_end"> {{ form.online_start }}-{{ form.online_end }}</span>
          </el-descriptions-item>
          <el-descriptions-item v-if="user.role === 'worker'" label="综合得分">
            {{ stats.score ?? 0 }} 分（关单 {{ stats.done || 0 }} · 退单 {{ stats.lost || 0 }} · 换人 {{ stats.replaced || 0 }} · DEMO 退回 {{ stats.demoReturned || 0 }}）
          </el-descriptions-item>
        </el-descriptions>

        <el-divider content-position="left">联系方式（可自助修改）</el-divider>
        <el-form label-width="80px">
          <el-form-item label="姓名"><el-input v-model="form.name" /></el-form-item>
          <el-form-item label="电话"><el-input v-model="form.phone" placeholder="手机号" /></el-form-item>
          <el-form-item label="微信"><el-input v-model="form.wechat" placeholder="微信号" /></el-form-item>
          <el-form-item label="邮箱"><el-input v-model="form.email" placeholder="用于账号找回" /></el-form-item>
          <el-form-item v-if="user.role === 'worker'" label="擅长技能">
            <el-select v-model="form.skills" multiple filterable allow-create default-first-option
              placeholder="选择你擅长的软件 / 技能（可多选）" style="width:100%">
              <el-option-group v-for="g in skillCatalog" :key="g.category" :label="g.category">
                <el-option v-for="s in g.items" :key="s" :label="s" :value="s" />
              </el-option-group>
            </el-select>
          </el-form-item>
          <template v-if="user.role === 'worker'">
            <el-form-item label="在线时段">
              <el-time-picker v-model="form.online_start" value-format="HH:mm" format="HH:mm" placeholder="开始" style="width:110px" />
              <span style="margin:0 6px">-</span>
              <el-time-picker v-model="form.online_end" value-format="HH:mm" format="HH:mm" placeholder="结束" style="width:110px" />
            </el-form-item>
            <el-form-item label="在线工作日">
              <el-checkbox-group v-model="form.work_days">
                <el-checkbox v-for="d in WEEKDAYS" :key="d.value" :value="d.value">{{ d.label }}</el-checkbox>
              </el-checkbox-group>
            </el-form-item>
            <el-form-item label="接单备注">
              <el-input v-model="form.online_note" placeholder="如：晚上可接急单 / 周末不接单" />
            </el-form-item>
          </template>
          <el-form-item label="收款信息"><el-input v-model="form.pay_info" placeholder="支付宝 / 银行卡，用于结算" /></el-form-item>
          <el-button type="primary" :loading="saving" @click="save">保存资料</el-button>
        </el-form>

        <el-divider content-position="left">修改密码</el-divider>
        <el-form label-width="80px">
          <el-form-item label="原密码"><el-input v-model="pwd.old" type="password" show-password /></el-form-item>
          <el-form-item label="新密码"><el-input v-model="pwd.new" type="password" show-password /></el-form-item>
          <el-button :loading="changing" @click="changePwd">修改密码</el-button>
        </el-form>
      </el-card>
    </el-col>

    <el-col :span="14">
      <el-card shadow="never" v-if="user.role === 'worker'">
        <template #header><b>我的工作台</b></template>
        <el-row :gutter="12">
          <el-col :span="6"><div class="stat"><b>{{ stats.active || 0 }}</b><span>在手订单</span></div></el-col>
          <el-col :span="6"><div class="stat"><b>{{ stats.pendingDemo || 0 }}</b><span>待交 DEMO</span></div></el-col>
          <el-col :span="6"><div class="stat"><b>{{ stats.winRate || 0 }}%</b><span>成单率</span></div></el-col>
          <el-col :span="6"><div class="stat"><b>¥{{ stats.income || 0 }}</b><span>累计所得</span></div></el-col>
        </el-row>
        <el-divider content-position="left">最近订单</el-divider>
        <el-table :data="stats.recent || []" size="small" @row-click="(row) => goOrder(row.order_no)">
          <el-table-column prop="order_no" label="订单号" width="160" />
          <el-table-column label="状态" width="100">
            <template #default="{ row }">{{ STATUS_MAP[row.status]?.label || row.status }}</template>
          </el-table-column>
          <el-table-column label="派单价" width="90">
            <template #default="{ row }">¥{{ row.dispatch_price }}</template>
          </el-table-column>
          <el-table-column label="交期" width="110">
            <template #default="{ row }">{{ row.due_at ? formatDT(row.due_at).slice(0, 10) : '-' }}</template>
          </el-table-column>
        </el-table>
        <el-divider content-position="left">给你的建议</el-divider>
        <el-alert v-for="(t, i) in tips" :key="i" :type="t.type" :closable="false" :title="t.text" style="margin-bottom:8px" />

        <el-divider content-position="left">我的钱包</el-divider>
        <div style="display:flex;align-items:center;gap:12px;margin-bottom:8px">
          <span>余额 <b style="font-size:22px">¥{{ wallet.balance }}</b> <span style="font-size:12px;color:#909399">可用 ¥{{ wallet.available }} · 锁定 ¥{{ wallet.locked }}</span></span>
          <el-button size="small" type="primary" plain @click="withdraw">提现</el-button>
        </div>
        <el-table :data="wallet.txns" size="small" empty-text="暂无流水">
          <el-table-column label="类型" width="100">
            <template #default="{ row }">{{ { income: '订单收入', withdraw: '提现', withdraw_reject: '提现退回' }[row.type] || row.type }}</template>
          </el-table-column>
          <el-table-column label="金额" width="100">
            <template #default="{ row }">{{ row.amount > 0 ? '+' : '' }}{{ row.amount }}</template>
          </el-table-column>
          <el-table-column label="余额" width="100"><template #default="{ row }">¥{{ row.balance_after }}</template></el-table-column>
          <el-table-column prop="note" label="备注" />
          <el-table-column label="时间" width="140">
            <template #default="{ row }">{{ String(row.created_at).slice(0, 16).replace('T', ' ') }}</template>
          </el-table-column>
        </el-table>
      </el-card>
      <el-card shadow="never" v-else>
        <template #header><b>我的数据</b></template>
        <el-row :gutter="12">
          <el-col :span="12"><div class="stat"><b>{{ stats.month || 0 }}</b><span>近 30 天经手订单</span></div></el-col>
          <el-col :span="12"><div class="stat"><b>{{ stats.total || 0 }}</b><span>累计经手订单</span></div></el-col>
        </el-row>
        <p style="color:#909399;font-size:12px;margin-top:12px">数据实时统计；如需修改姓名/角色，请联系管理员。</p>
      </el-card>
    </el-col>
  </el-row>
</template>

<script setup>
import { reactive, ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import api from '../api'
import { formatDT, ROLE_MAP, STATUS_MAP } from '../utils/format'

const router = useRouter()
const user = ref({})
const stats = ref({})
const wallet = ref({ balance: 0, txns: [] })
const saving = ref(false)
const changing = ref(false)
const form = reactive({ name: '', phone: '', wechat: '', email: '', pay_info: '', skills: [], online_start: '', online_end: '', work_days: [], online_note: '' })
const WEEKDAYS = [
  { value: '1', label: '周一' }, { value: '2', label: '周二' }, { value: '3', label: '周三' },
  { value: '4', label: '周四' }, { value: '5', label: '周五' }, { value: '6', label: '周六' }, { value: '7', label: '周日' },
]
const skillCatalog = ref([])
const pwd = reactive({ old: '', new: '' })

const roleLabel = () => ROLE_MAP[user.value.role]?.label || ''
const levelType = computed(() => {
  const l = stats.value.level || ''
  if (l.includes('首席')) return 'danger'
  if (l.includes('金牌')) return 'warning'
  if (l.includes('资深')) return 'success'
  return 'info'
})

const tips = computed(() => {
  if (user.value.role !== 'worker') return []
  const s = stats.value
  const out = []
  const done = s.done || 0
  if (done === 0) {
    out.push({ type: 'info', text: '还没有关单记录：先把第一单做扎实——按锁定范围交付、按时交稿，等级会随得分自动提升。' })
  } else if ((s.winRate || 0) >= 80) {
    out.push({ type: 'success', text: `成单率 ${s.winRate}%，交付质量很稳，继续保持，金牌/首席就在前面。` })
  } else if ((s.winRate || 0) >= 60) {
    out.push({ type: 'success', text: `成单率 ${s.winRate}%，整体不错；把退单原因复盘掉，还能再上一档。` })
  } else {
    out.push({ type: 'warning', text: `综合成单率 ${s.winRate || 0}%：先找出失单的共同原因，再定改进动作。` })
  }
  if ((s.score || 0) >= 30) out.push({ type: 'success', text: `综合得分 ${s.score}，已进入金牌区间，稳定交付就能保住等级。` })
  if (s.demoReturned > 0) out.push({ type: 'warning', text: `DEMO 被退回 ${s.demoReturned} 次：接单前把「范围五问」问全，初稿前先和客户对方向。` })
  if (s.replaced > 0) out.push({ type: 'warning', text: `被换人 ${s.replaced} 次：注意响应速度和沟通节奏，有变化提前同步，别让客户等。` })
  if (s.lost > 0) out.push({ type: 'warning', text: `有 ${s.lost} 单退单：复盘是范围没锁、交付不到位还是沟通问题，写进下次接单检查。` })
  if (s.overdueActive > 0) out.push({ type: 'danger', text: `当前有 ${s.overdueActive} 单已超时：优先处理，超时最伤成单率。` })
  if (!out.length) out.push({ type: 'info', text: '保持稳定交付，等级会随关单和得分自动提升。' })
  return out
})

async function load() {
  const data = await api.get('/me')
  user.value = data.user
  stats.value = data.stats || {}
  Object.assign(form, {
    name: data.user.name || '', phone: data.user.phone || '', wechat: data.user.wechat || '',
    email: data.user.email || '', pay_info: data.user.pay_info || '',
    skills: (data.user.skills || '').split(',').filter(Boolean),
    online_start: data.user.online_start || '', online_end: data.user.online_end || '',
    work_days: (data.user.work_days || '1,2,3,4,5').split(',').filter(Boolean),
    online_note: data.user.online_note || '',
  })
  if (data.user.role === 'worker' && !skillCatalog.value.length) {
    const c = await api.get('/skills/catalog').catch(() => ({ catalog: [] }))
    skillCatalog.value = c.catalog || []
  }
  if (data.user.role === 'worker') {
    const w = await api.get('/me/wallet').catch(() => ({ balance: 0, txns: [] }))
    wallet.value = w
  }
}

async function withdraw() {
  const { value } = await ElMessageBox.prompt('提现金额（元）', '提现', {
    inputPattern: /^\d+(\.\d{1,2})?$/, inputErrorMessage: '请输入正确金额',
  }).catch(() => ({}))
  if (value === undefined) return
  try {
    await api.post('/me/withdraw', { amount: Number(value) })
    ElMessage.success('提现申请已提交，等待管理员审核')
    load()
  } catch (e) { /* 已提示 */ }
}

async function save() {
  saving.value = true
  try {
    await api.put('/me', form)
    ElMessage.success('资料已保存')
    load()
  } finally {
    saving.value = false
  }
}

async function changePwd() {
  if (!pwd.new || pwd.new.length < 6) return ElMessage.warning('新密码至少 6 位')
  changing.value = true
  try {
    await api.post('/me/password', { old_password: pwd.old, new_password: pwd.new })
    ElMessage.success('密码已修改')
    pwd.old = ''
    pwd.new = ''
  } finally {
    changing.value = false
  }
}

function goOrder(orderNo) {
  router.push(`/app/orders?order_no=${orderNo}`)
}

onMounted(load)
</script>

<style scoped>
.stat { background:#f5f7fa; border-radius:8px; padding:14px; text-align:center; display:flex; flex-direction:column; gap:6px; }
.stat b { font-size:22px; }
.stat span { color:#909399; font-size:12px; }
</style>
