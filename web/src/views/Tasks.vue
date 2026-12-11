<template>
  <div>
    <el-card shadow="never" style="margin-bottom:12px">
      <div style="display:flex;justify-content:space-between;align-items:center">
        <div>
          <b style="font-size:16px">抢单大厅</b>
          <span style="color:#909399;font-size:13px;margin-left:12px">任务金额为派单价；抢单需输入 4 位图形验证码，先到先得</span>
        </div>
        <el-button :loading="loading" @click="load">刷新</el-button>
      </div>
    </el-card>

    <el-empty v-if="!tasks.length && !loading" description="暂时没有可抢任务，等客服确认定金后会出现在这里" />
    <el-row :gutter="16">
      <el-col v-for="t in tasks" :key="t.id" :span="12" style="margin-bottom:16px">
        <el-card shadow="hover">
          <div style="display:flex;justify-content:space-between">
            <div>
              <div style="font-size:16px;font-weight:600">
                {{ t.order_no }}
                <el-tag v-if="t.match_count" size="small" type="success" style="margin-left:6px">适配 {{ t.match_count }} 项技能</el-tag>
              </div>
              <div style="color:#606266;margin-top:4px">{{ t.item_name }} × {{ t.qty }} ｜ 客户：{{ t.customer_name || '-' }}</div>
            </div>
            <div style="text-align:right">
              <div style="font-size:20px;font-weight:700;color:#e6a23c">{{ money(t.price) }}</div>
              <div style="font-size:12px;color:#909399">任务金额</div>
            </div>
          </div>
          <div class="card-meta">
            <span v-if="t.demo_due_at">初稿：{{ formatDT(t.demo_due_at) }}</span>
            <span v-if="t.due_at">交付：{{ formatDT(t.due_at) }}</span>
            <span>行业：{{ t.customer_industry || '未填写' }}</span>
          </div>
          <pre class="card-text">{{ t.card_text }}</pre>
          <div style="display:flex;gap:8px;margin-top:8px">
            <el-button @click="openDetail(t)">查看需求</el-button>
            <el-button v-if="auth.isWorker" type="primary" @click="openClaim(t)">我要接单</el-button>
            <el-button @click="copyCard(t)">复制派单卡</el-button>
            <el-button v-if="auth.isAdmin" type="warning" plain @click="openAssign(t)">指定承接方</el-button>
          </div>
        </el-card>
      </el-col>
    </el-row>

    <!-- 任务详情：先看需求再抢 -->
    <el-dialog v-model="detailVisible" title="任务详情（看好再接）" width="640px">
      <template v-if="detail.task">
        <el-descriptions :column="2" border size="small">
          <el-descriptions-item label="订单号">{{ detail.task.order_no }}</el-descriptions-item>
          <el-descriptions-item label="服务项">{{ detail.task.item_name }} × {{ detail.task.qty }}</el-descriptions-item>
          <el-descriptions-item label="行业">{{ detail.task.customer_industry || '-' }}</el-descriptions-item>
          <el-descriptions-item label="任务金额">¥{{ money(detail.task.price) }}</el-descriptions-item>
          <el-descriptions-item label="初稿时间">{{ formatDT(detail.task.demo_due_at) || '-' }}</el-descriptions-item>
          <el-descriptions-item label="交付时间">{{ formatDT(detail.task.due_at) || '-' }}</el-descriptions-item>
          <el-descriptions-item label="需求说明" :span="2">{{ detail.task.description || '-' }}</el-descriptions-item>
        </el-descriptions>
        <div style="margin:12px 0 6px;font-weight:600">交付范围</div>
        <el-table :data="detail.scope" size="small" empty-text="未填写交付范围">
          <el-table-column prop="name" label="交付物" />
          <el-table-column prop="qty" label="数量" width="70" />
          <el-table-column prop="spec" label="规格" width="120" />
          <el-table-column prop="format" label="格式" width="110" />
        </el-table>
        <el-alert type="info" :closable="false" style="margin-top:10px"
          title="确认需求、范围与交期后再接单；接单需输入 4 位图形验证码，先到先得。" />
      </template>
      <template #footer>
        <el-button @click="detailVisible = false">关闭</el-button>
        <el-button v-if="auth.isWorker && detail.task?.status === 'open'" type="primary" @click="claimFromDetail">我要接单</el-button>
      </template>
    </el-dialog>

    <!-- 抢单弹窗 -->
    <el-dialog v-model="claimVisible" title="抢单验证" width="360px">
      <div style="text-align:center">
        <img v-if="captchaSvg" :src="captchaSvg" style="width:120px;height:40px;cursor:pointer;border-radius:6px" @click="refreshCaptcha" title="点击刷新" />
        <el-input v-model="captchaCode" placeholder="输入 4 位验证码" maxlength="4" style="margin-top:12px" @keyup.enter="submitClaim" />
        <div style="font-size:12px;color:#909399;margin-top:8px">任务：{{ claimTarget?.order_no }} ｜ {{ money(claimTarget?.price) }}</div>
      </div>
      <template #footer>
        <el-button @click="claimVisible = false">取消</el-button>
        <el-button type="primary" :loading="claiming" @click="submitClaim">确认抢单</el-button>
      </template>
    </el-dialog>

    <!-- 指定承接方 -->
    <el-dialog v-model="assignVisible" title="指定承接方" width="420px">
      <el-select v-model="assignWorker" placeholder="选择设计师" style="width:100%">
        <el-option v-for="w in workers" :key="w.id" :label="`${w.name}（在手 ${w.active_orders} 单${w.match_count ? ' · 匹配 ' + w.match_count : ''}${w.online_now ? ' · 在线' : ' · 离线'}）`" :value="w.id" />
      </el-select>
      <template #footer>
        <el-button @click="assignVisible = false">取消</el-button>
        <el-button type="primary" :loading="claiming" @click="submitAssign">确定</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import api from '../api'
import { useAuthStore } from '../store/auth'
import { money, formatDT } from '../utils/format'

const auth = useAuthStore()
const route = useRoute()
const tasks = ref([])
const detailVisible = ref(false)
const detail = ref({ task: null, scope: [] })
const loading = ref(false)
const claimVisible = ref(false)
const claimTarget = ref(null)
const captchaSvg = ref('')
const captchaCode = ref('')
const claiming = ref(false)
const assignVisible = ref(false)
const assignWorker = ref(null)
const workers = ref([])

async function load() {
  loading.value = true
  try {
    const data = await api.get('/tasks')
    tasks.value = data.tasks
  } finally {
    loading.value = false
  }
}

async function refreshCaptcha() {
  const resp = await fetch('/api/tasks/captcha', { headers: { Authorization: `Bearer ${localStorage.getItem('crm_token')}` } })
  const svg = await resp.text()
  captchaSvg.value = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svg)))
  captchaCode.value = ''
}

function openClaim(t) {
  claimTarget.value = t
  claimVisible.value = true
  refreshCaptcha()
}

async function submitClaim() {
  if (!captchaCode.value) return ElMessage.warning('请输入验证码')
  claiming.value = true
  try {
    const r = await api.post(`/tasks/${claimTarget.value.id}/claim`, { captcha: captchaCode.value })
    if (r.won) {
      ElMessage.success('抢单成功！请到订单详情交 DEMO')
    } else {
      ElMessage.warning(`手慢了，这单已被 ${r.winner || '其他设计师'} 抢走`)
    }
    claimVisible.value = false
    load()
  } finally {
    claiming.value = false
  }
}

function copyCard(t) {
  navigator.clipboard.writeText(t.card_text).then(() => ElMessage.success('派单卡已复制'))
}

async function openDetail(t) {
  const d = await api.get(`/tasks/${t.id}`).catch(() => null)
  if (!d) return
  detail.value = d
  detailVisible.value = true
}

function claimFromDetail() {
  const t = detail.value.task
  if (!t) return
  detailVisible.value = false
  openClaim(t)
}

async function openAssign(t) {
  claimTarget.value = t
  assignVisible.value = true
  assignWorker.value = null
  const data = await api.get('/orders/meta/workers', { params: t.item_code ? { item_code: t.item_code } : {} }).catch(() => ({ workers: [] }))
  workers.value = data.workers || []
}

async function submitAssign() {
  if (!assignWorker.value) return ElMessage.warning('请选择设计师')
  claiming.value = true
  try {
    await api.post(`/tasks/${claimTarget.value.id}/assign`, { user_id: assignWorker.value })
    ElMessage.success('已指定承接方')
    assignVisible.value = false
    load()
  } finally {
    claiming.value = false
  }
}

onMounted(async () => {
  await load()
  const tid = Number(route.query.task || 0)
  if (tid) {
    const d = await api.get(`/tasks/${tid}`).catch(() => null)
    if (d) { detail.value = d; detailVisible.value = true }
  }
})
</script>

<style scoped>
.card-meta { display: flex; gap: 16px; color: #909399; font-size: 12px; margin: 8px 0; flex-wrap: wrap; }
.card-text { background: #f8fafc; border: 1px solid #eef2f7; border-radius: 6px; padding: 10px 12px; font-size: 12px; line-height: 1.7; color: #475569; white-space: pre-wrap; max-height: 200px; overflow: auto; }
</style>
