<template>
  <div>
  <el-card shadow="never" style="margin-bottom:16px" v-if="auth.isAdmin || auth.isFinance">
    <template #header><b>资金概览</b></template>
    <el-row :gutter="12">
      <el-col :span="6"><div class="fin"><b>¥{{ finance.received }}</b><span>累计实收</span></div></el-col>
      <el-col :span="6"><div class="fin"><b>¥{{ finance.refund }}</b><span>累计退款</span></div></el-col>
      <el-col :span="6"><div class="fin"><b>¥{{ finance.passThrough }}</b><span>代收代付</span></div></el-col>
      <el-col :span="6"><div class="fin"><b>¥{{ finance.designerIncome }}</b><span>设计师已入账</span></div></el-col>
    </el-row>
    <div style="font-size:12px;color:#909399;margin-top:8px">
      已提现 ¥{{ finance.withdrawn }} ｜ 客户余额 ¥{{ finance.customerBalance }} ｜ 设计师余额 ¥{{ finance.designerBalance }} ｜ 锁定 ¥{{ finance.locked }}
    </div>
  </el-card>
  <el-card shadow="never" style="margin-bottom:16px" v-if="auth.isAdmin || auth.isFinance">
    <template #header>
      <div style="display:flex;align-items:center;justify-content:space-between">
        <b>营收统计（月 / 季 / 年）</b>
        <div style="display:flex;gap:8px;align-items:center">
          <el-select v-model="reportYear" style="width:110px" @change="loadReport">
            <el-option v-for="y in years" :key="y" :label="y + ' 年'" :value="y" />
          </el-select>
          <el-radio-group v-model="granularity" @change="loadReport">
            <el-radio-button value="month">月</el-radio-button>
            <el-radio-button value="quarter">季</el-radio-button>
            <el-radio-button value="year">年</el-radio-button>
          </el-radio-group>
          <el-radio-group v-model="salaryMode" @change="loadReport">
            <el-radio-button value="actual">实际成本</el-radio-button>
            <el-radio-button value="budget">预算成本</el-radio-button>
          </el-radio-group>
          <el-button size="small" @click="exportReport">导出 CSV</el-button>
        </div>
      </div>
    </template>
    <el-table :data="report.rows" size="small">
      <el-table-column prop="period" label="周期" width="100" />
      <el-table-column label="收款"><template #default="{ row }">{{ money(row.received) }}</template></el-table-column>
      <el-table-column label="退款"><template #default="{ row }">{{ money(row.refund) }}</template></el-table-column>
      <el-table-column label="净收"><template #default="{ row }"><b>{{ money(row.net) }}</b></template></el-table-column>
      <el-table-column prop="orders" label="订单数" width="80" />
      <el-table-column label="客单价"><template #default="{ row }">{{ money(row.avg_order) }}</template></el-table-column>
      <el-table-column label="代收代付"><template #default="{ row }">{{ money(row.pass_through) }}</template></el-table-column>
      <el-table-column label="设计师结算"><template #default="{ row }">{{ money(row.designer_income) }}</template></el-table-column>
      <el-table-column label="平台毛利"><template #default="{ row }"><b :style="{ color: row.platform_gross >= 0 ? '#67c23a' : '#f56c6c' }">{{ money(row.platform_gross) }}</b></template></el-table-column>
      <el-table-column label="工资"><template #default="{ row }">{{ money(row.salary) }}</template></el-table-column>
      <el-table-column label="其他费用"><template #default="{ row }">{{ money(row.other_expense) }}</template></el-table-column>
      <el-table-column label="净利"><template #default="{ row }"><b :style="{ color: row.net_profit >= 0 ? '#67c23a' : '#f56c6c' }">{{ money(row.net_profit) }}</b></template></el-table-column>
    </el-table>
    <div style="margin-top:10px;font-size:13px">
      合计：收款 <b>{{ money(report.totals.net) }}</b> ｜ 订单 {{ report.totals.orders || 0 }} 单 ｜ 客单价 {{ money(report.totals.avg_order) }}
      ｜ 代收代付 {{ money(report.totals.pass_through) }} ｜ 设计师结算 {{ money(report.totals.designer_income) }}
      ｜ 平台毛利 <b>{{ money(report.totals.platform_gross) }}</b>
      ｜ 工资 {{ money(report.totals.salary) }} ｜ 其他 {{ money(report.totals.other_expense) }}
      ｜ 净利 <b :style="{ color: (report.totals.net_profit || 0) >= 0 ? '#67c23a' : '#f56c6c' }">{{ money(report.totals.net_profit) }}</b>
    </div>
    <div v-if="report.accounts?.length" style="margin-top:8px;font-size:12px;color:#909399">
      账户收款：<span v-for="a in report.accounts" :key="a.account" style="margin-right:12px">{{ a.account }}（{{ a.type }}）{{ money(a.amount) }}</span>
    </div>
  </el-card>
  <el-card shadow="never">
    <template #header>
      <b>费用审计 · 变更单</b>
      <span style="color:#909399;font-size:12px;margin-left:8px">每笔补差都要有类目、依据与凭证；代收代付单独统计</span>
      <el-button size="small" type="primary" plain style="float:right" @click="exportAudit">导出 CSV</el-button>
    </template>

    <div style="display:flex;gap:8px;align-items:center;margin-bottom:12px;flex-wrap:wrap">
      <el-date-picker v-model="range" type="daterange" value-format="YYYY-MM-DD" start-placeholder="开始" end-placeholder="结束" style="width:260px" />
      <el-checkbox v-model="onlyPass">只看含代收代付</el-checkbox>
      <el-button type="primary" :loading="loading" @click="load">查询</el-button>
      <div style="margin-left:auto;font-size:13px">
        合计补差 <b>¥{{ totalDelta }}</b> ｜ 其中代收代付 <b>¥{{ totalPass }}</b> ｜ 共 {{ rows.length }} 笔
      </div>
    </div>

    <el-table :data="rows" size="small" v-loading="loading" empty-text="暂无变更单">
      <el-table-column prop="order_no" label="订单号" width="150" />
      <el-table-column prop="customer_name" label="客户" width="110" />
      <el-table-column label="类型" width="90">
        <template #default="{ row }">{{ { scope: '追加范围', rush: '加急', revision: '超次修改' }[row.kind] || '追加范围' }}</template>
      </el-table-column>
      <el-table-column label="补差" width="90">
        <template #default="{ row }">¥{{ row.delta_amount }}</template>
      </el-table-column>
      <el-table-column label="代收代付" width="90">
        <template #default="{ row }">
          <span :style="{ color: row.pass_through_amount ? '#e6a23c' : '#c0c4cc' }">¥{{ row.pass_through_amount || 0 }}</span>
        </template>
      </el-table-column>
      <el-table-column label="费用构成 / 依据" min-width="240">
        <template #default="{ row }">
          <div v-for="(it, i) in row.items" :key="i" style="font-size:12px;line-height:1.6">
            {{ it.category }} · {{ it.name }} ¥{{ it.amount }}
            <span style="color:#909399">（{{ it.basis || '无依据' }}）</span>
            <el-tag v-if="it.pass_through" size="small" type="warning" style="margin-left:4px">代收</el-tag>
          </div>
          <span v-if="!row.items.length" style="color:#909399;font-size:12px">未填写构成</span>
        </template>
      </el-table-column>
      <el-table-column label="状态" width="80">
        <template #default="{ row }">
          <el-tag size="small" :type="row.status === 'paid' ? 'success' : row.status === 'rejected' ? 'info' : 'warning'">
            {{ { pending: '待付款', paid: '已付款', rejected: '已驳回' }[row.status] }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="凭证" width="80">
        <template #default="{ row }">
          <el-link v-if="row.evidence_file_id" type="primary" :href="`/api/files/${row.evidence_file_id}`" target="_blank">查看</el-link>
          <span v-else style="color:#c0c4cc">—</span>
        </template>
      </el-table-column>
      <el-table-column label="操作人" width="90">
        <template #default="{ row }">{{ row.created_by_name || '—' }}</template>
      </el-table-column>
      <el-table-column label="时间" width="140">
        <template #default="{ row }">{{ formatDT(row.created_at) }}</template>
      </el-table-column>
    </el-table>
  </el-card>

  <el-card shadow="never" style="margin-top:16px" v-loading="wLoading">
    <template #header>
      <b>提现审核</b>
      <span style="color:#909399;font-size:12px;margin-left:8px">客户 / 设计师提现申请，审核通过后线下打款</span>
    </template>
    <el-table :data="withdrawals" size="small" empty-text="暂无待审核提现">
      <el-table-column label="对象" width="160">
        <template #default="{ row }">{{ row.owner_type === 'customer' ? '客户' : '设计师' }} · {{ row.customer_name || row.user_name || row.owner_id }}</template>
      </el-table-column>
      <el-table-column label="金额" width="110"><template #default="{ row }">¥{{ Number(row.amount).toFixed(2) }}</template></el-table-column>
      <el-table-column prop="note" label="备注" />
      <el-table-column label="状态" width="100">
        <template #default="{ row }">
          <el-tag size="small" :type="row.status === 'approved' ? 'warning' : 'info'">{{ row.status === 'approved' ? '已通过·待打款' : '待审核' }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="申请时间" width="150"><template #default="{ row }">{{ formatDT(row.created_at) }}</template></el-table-column>
      <el-table-column label="操作" width="200">
        <template #default="{ row }">
          <template v-if="auth.isAdmin || auth.isFinance">
            <el-button v-if="row.status === 'pending'" size="small" link type="success" @click="approveWd(row)">审核通过</el-button>
            <el-button v-if="row.status === 'approved'" size="small" link type="primary" @click="payWd(row)">确认打款</el-button>
            <el-button size="small" link type="danger" @click="rejectWd(row)">驳回</el-button>
          </template>
          <span v-else style="color:#c0c4cc">待管理员审核</span>
        </template>
      </el-table-column>
    </el-table>
  </el-card>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import api from '../api'
import { formatDT } from '../utils/format'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAuthStore } from '../store/auth'
import { askPassword } from '../utils/confirm'

const auth = useAuthStore()

const rows = ref([])
const loading = ref(false)
const range = ref(null)
const onlyPass = ref(false)
const totalDelta = ref(0)
const totalPass = ref(0)
const withdrawals = ref([])
const wLoading = ref(false)
const finance = ref({})
const report = ref({ rows: [], totals: {}, accounts: [] })
const nowYear = new Date().getFullYear()
const reportYear = ref(nowYear)
const years = [nowYear, nowYear - 1, nowYear - 2]
const granularity = ref('month')
const salaryMode = ref('actual')

function money(v) {
  return '¥' + Number(v || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

async function loadReport() {
  report.value = await api.get('/wallet/report', { params: { year: reportYear.value, granularity: granularity.value, mode: salaryMode.value } }).catch(() => ({ rows: [], totals: {}, accounts: [] }))
}

function exportReport() {
  const header = ['周期', '收款', '退款', '净收', '订单数', '客单价', '代收代付', '设计师结算', '平台毛利', '工资', '其他费用', '净利']
  const lines = [header.join(',')]
  for (const r of report.value.rows || []) {
    lines.push([r.period, r.received, r.refund, r.net, r.orders, r.avg_order, r.pass_through, r.designer_income, r.platform_gross, r.salary, r.other_expense, r.net_profit].join(','))
  }
  const t = report.value.totals || {}
  lines.push(['合计', t.net, t.refund, t.net, t.orders, t.avg_order, t.pass_through, t.designer_income, t.platform_gross, t.salary, t.other_expense, t.net_profit].join(','))
  const blob = new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `营收统计-${reportYear.value}-${granularity.value}.csv`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

async function loadFinance() {
  finance.value = await api.get('/wallet/finance-summary').catch(() => ({}))
}

async function exportAudit() {
  const p = new URLSearchParams()
  if (range.value?.length === 2) { p.set('from', range.value[0]); p.set('to', range.value[1] + ' 23:59:59') }
  if (onlyPass.value) p.set('only_pass', '1')
  const r = await fetch('/api/orders/changes/audit/export?' + p, { headers: { Authorization: 'Bearer ' + localStorage.getItem('crm_token') } })
  const blob = await r.blob()
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `费用审计-${new Date().toLocaleDateString('sv-SE')}.csv`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

async function loadWithdrawals() {
  wLoading.value = true
  try {
    const data = await api.get('/wallet/withdrawals')
    withdrawals.value = (data.withdrawals || []).filter((w) => ['pending', 'approved'].includes(w.status))
  } finally {
    wLoading.value = false
  }
}

async function approveWd(row) {
  const pwd = await askPassword(`确认通过提现 ¥${row.amount}？通过后金额保持锁定，确认打款后才扣余额。`)
  if (!pwd) return
  await api.post(`/wallet/withdrawals/${row.id}/approve`, { confirm_password: pwd })
  ElMessage.success('审核通过，待打款')
  loadWithdrawals()
}

async function payWd(row) {
  const pwd = await askPassword(`确认已线下打款 ¥${row.amount}？确认后扣减余额并释放锁定。`)
  if (!pwd) return
  await api.post(`/wallet/withdrawals/${row.id}/pay`, { confirm_password: pwd })
  ElMessage.success('已确认打款，余额与锁定已更新')
  loadWithdrawals()
}

async function rejectWd(row) {
  const { value } = await ElMessageBox.prompt('驳回原因', '驳回提现', { inputPlaceholder: '如：收款信息有误' }).catch(() => ({}))
  if (value === undefined) return
  const pwd = await askPassword('驳回提现，请输入登录密码确认')
  if (!pwd) return
  await api.post(`/wallet/withdrawals/${row.id}/reject`, { reason: value, confirm_password: pwd })
  ElMessage.success('已驳回，金额解锁')
  loadWithdrawals()
}

async function load() {
  loading.value = true
  try {
    const params = {}
    if (range.value?.length === 2) { params.from = range.value[0]; params.to = range.value[1] + ' 23:59:59' }
    if (onlyPass.value) params.only_pass = '1'
    const data = await api.get('/orders/changes/audit', { params })
    rows.value = data.changes || []
    totalDelta.value = Number(data.totalDelta || 0).toFixed(2)
    totalPass.value = Number(data.totalPass || 0).toFixed(2)
  } finally {
    loading.value = false
  }
}

onMounted(() => { load(); loadWithdrawals(); loadFinance(); if (auth.isAdmin || auth.isFinance) loadReport() })
</script>

<style scoped>
.fin { background:#f5f7fa; border-radius:8px; padding:12px; text-align:center; display:flex; flex-direction:column; gap:6px; }
.fin b { font-size:20px; }
.fin span { color:#909399; font-size:12px; }
</style>
