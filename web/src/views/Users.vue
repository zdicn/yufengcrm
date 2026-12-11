<template>
  <div>
    <el-card shadow="never" style="margin-bottom:12px">
      <el-form inline @submit.prevent>
        <el-form-item>
          <el-button type="success" @click="openDialog()">＋ 新增人员</el-button>
          <el-button :loading="syncing" @click="syncContacts">从企业微信同步通讯录</el-button>
          <el-input v-model="q" placeholder="姓名 / 账号 / 手机号" clearable style="width:200px;margin-left:8px" @keyup.enter="load(1)" />
          <el-button @click="load(1)">查询</el-button>
          <el-select v-model="skillFilter" clearable filterable placeholder="按技能筛选" style="width:180px;margin-left:8px" @change="load(1)">
            <el-option v-for="s in allSkills" :key="s" :label="s" :value="s" />
          </el-select>
        </el-form-item>
        <el-form-item>
          <el-tag type="info">角色说明：管理员=全部权限；客服=录单/派单/跟单；接单人=接单/跟进/结单</el-tag>
        </el-form-item>
      </el-form>
    </el-card>

    <el-card shadow="never">
      <el-table :data="rows" v-loading="loading">
        <el-table-column prop="username" label="账号" width="120" />
        <el-table-column prop="name" label="姓名" width="110" />
        <el-table-column label="角色" width="90">
          <template #default="{ row }">
            <el-tag size="small" :type="ROLE_MAP[row.role]?.type">{{ ROLE_MAP[row.role]?.label }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="wecom_userid" label="企微 UserID" width="140">
          <template #default="{ row }">{{ row.wecom_userid || '未绑定' }}</template>
        </el-table-column>
        <el-table-column prop="phone" label="电话" width="120" />
        <el-table-column prop="wechat" label="微信" width="120">
          <template #default="{ row }">{{ row.wechat || '-' }}</template>
        </el-table-column>
        <el-table-column prop="skills" label="擅长" min-width="220" show-overflow-tooltip>
          <template #default="{ row }">
            <el-tag v-for="s in (row.skills || '').split(',').filter(Boolean).slice(0, 6)" :key="s" size="small" style="margin:0 4px 2px 0">{{ s }}</el-tag>
            <span v-if="(row.skills || '').split(',').filter(Boolean).length > 6" style="color:#909399;font-size:12px">+{{ (row.skills || '').split(',').filter(Boolean).length - 6 }}</span>
            <span v-if="!row.skills" style="color:#c0c4cc">未填写</span>
          </template>
        </el-table-column>
        <el-table-column label="成单率" width="90">
          <template #default="{ row }">
            <span v-if="row.role === 'worker'">{{ row.win_rate ?? '-' }}%</span>
            <span v-else>-</span>
          </template>
        </el-table-column>
        <el-table-column label="退单 / 退回" width="120">
          <template #default="{ row }">
            <span v-if="row.role === 'worker'">退{{ row.lost || 0 }} · 换{{ row.replaced || 0 }} · DEMO{{ row.demo_returned || 0 }}</span>
            <span v-else>-</span>
          </template>
        </el-table-column>
        <el-table-column label="在线时段" width="170">
          <template #default="{ row }">
            <span v-if="row.role === 'worker' && (row.online_start || row.work_days)">
              {{ (row.work_days || '').split(',').filter(Boolean).length ? '周' + (row.work_days || '').split(',').filter(Boolean).join('、') : '' }}
              {{ row.online_start || '' }}{{ row.online_start && row.online_end ? '-' : '' }}{{ row.online_end || '' }}
            </span>
            <span v-else style="color:#c0c4cc">-</span>
          </template>
        </el-table-column>
        <el-table-column v-if="auth.isAdmin" label="月薪" width="100">
          <template #default="{ row }">{{ row.salary ? '¥' + Number(row.salary).toLocaleString('zh-CN') : '-' }}</template>
        </el-table-column>
        <el-table-column label="得分" width="70">
          <template #default="{ row }">
            <b v-if="row.role === 'worker'" :style="{ color: (row.score || 0) >= 0 ? '#67c23a' : '#f56c6c' }">{{ row.score ?? '-' }}</b>
            <span v-else>-</span>
          </template>
        </el-table-column>
        <el-table-column label="等级" width="120">
          <template #default="{ row }">
            <el-tag v-if="row.role === 'worker'" size="small" :type="row.level_type || 'info'">{{ row.level || '-' }}</el-tag>
            <span v-else>-</span>
          </template>
        </el-table-column>
        <el-table-column label="客服标签" min-width="150">
          <template #default="{ row }">
            <el-tag v-for="t in (row.review_tags || '').split(',').filter(Boolean)" :key="t" size="small" type="warning" style="margin:0 4px 2px 0">{{ t }}</el-tag>
            <span v-if="!row.review_tags" style="color:#c0c4cc">—</span>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="80">
          <template #default="{ row }">
            <el-tag size="small" :type="row.status === 'active' ? 'success' : 'info'">{{ row.status === 'active' ? '在职' : '停用' }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" min-width="240" fixed="right">
          <template #default="{ row }">
            <el-button v-if="auth.isAdmin" size="small" link type="primary" @click="openDialog(row)">编辑</el-button>
            <el-button v-if="row.role === 'worker'" size="small" link type="warning" @click="openInsight(row)">画像</el-button>
            <el-button v-if="row.role === 'worker'" size="small" link @click="openReview(row)">评价</el-button>
            <el-button v-if="auth.isAdmin" size="small" link @click="resetPwd(row)">重置密码</el-button>
            <el-button v-if="auth.isAdmin" size="small" link :type="row.status === 'active' ? 'danger' : 'success'" @click="toggleStatus(row)">
              {{ row.status === 'active' ? '停用' : '启用' }}
            </el-button>
          </template>
        </el-table-column>
      </el-table>
      <el-pagination style="margin-top:12px;justify-content:flex-end" layout="total, prev, pager, next"
        :total="total" :page-size="20" :current-page="page" @current-change="load" />
    </el-card>

    <el-dialog v-model="dialogVisible" :title="form.id ? '编辑人员' : '新增人员'" width="480px">
      <el-form label-width="110px">
        <el-form-item label="账号" required>
          <el-input v-model="form.username" :disabled="!!form.id" placeholder="登录账号 / 企微 UserID" />
        </el-form-item>
        <el-form-item label="姓名" required><el-input v-model="form.name" /></el-form-item>
        <el-form-item label="角色" required>
          <el-radio-group v-model="form.role">
            <el-radio value="admin">管理员</el-radio>
            <el-radio value="cs">客服</el-radio>
            <el-radio value="worker">接单人</el-radio>
            <el-radio value="finance">财务</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item v-if="!form.id" label="初始密码">
          <el-input v-model="form.password" placeholder="留空则无密码（仅企微登录）" />
        </el-form-item>
        <el-form-item v-else label="重置密码">
          <el-input v-model="form.password" placeholder="留空则不修改" />
        </el-form-item>
        <el-form-item label="企微 UserID">
          <el-input v-model="form.wecom_userid" placeholder="用于企微消息推送与免登（可选）" />
        </el-form-item>
        <el-form-item label="电话"><el-input v-model="form.phone" /></el-form-item>
        <el-form-item label="微信"><el-input v-model="form.wechat" /></el-form-item>
        <el-form-item label="擅长品类"><el-input v-model="form.skills" placeholder="如：LOGO / 包装 / 电商主图" /></el-form-item>
        <el-form-item label="入职时间"><el-input v-model="form.joined_at" placeholder="2025-06-01" /></el-form-item>
        <el-form-item label="月薪"><el-input-number v-model="form.salary" :min="0" :step="500" style="width:180px" /><span style="font-size:12px;color:#909399;margin-left:8px">用于财务营收报表实际工资</span></el-form-item>
        <el-form-item label="收款信息"><el-input v-model="form.pay_info" placeholder="支付宝 / 银行卡（结算用）" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submit">保存</el-button>
      </template>
    </el-dialog>
    <el-dialog v-model="insightVisible" :title="(insight.user?.name || '') + ' · 设计师画像'" width="720px">
      <template v-if="insight.user">
        <el-descriptions :column="3" border size="small">
          <el-descriptions-item label="综合成单率">{{ insight.metrics.win_rate }}%</el-descriptions-item>
          <el-descriptions-item label="综合得分">{{ insight.metrics.score }}</el-descriptions-item>
          <el-descriptions-item label="按时交付率">{{ insight.onTimeRate }}%</el-descriptions-item>
          <el-descriptions-item label="关单">{{ insight.metrics.won }}</el-descriptions-item>
          <el-descriptions-item label="退单">{{ insight.metrics.lost }}</el-descriptions-item>
          <el-descriptions-item label="换人">{{ insight.metrics.replaced }}</el-descriptions-item>
          <el-descriptions-item label="DEMO退回">{{ insight.metrics.demo_returned }}</el-descriptions-item>
          <el-descriptions-item label="超时在手">{{ insight.overdue }}</el-descriptions-item>
          <el-descriptions-item label="争议">{{ insight.disputes }}</el-descriptions-item>
        </el-descriptions>
        <el-alert style="margin:10px 0" :closable="false" type="warning" :title="'谈话方向：' + insight.advice" />
        <el-table :data="insight.problems" size="small" empty-text="暂无问题记录">
          <el-table-column prop="type" label="类型" width="90" />
          <el-table-column prop="order_no" label="订单号" width="150" />
          <el-table-column prop="note" label="说明" />
          <el-table-column label="时间" width="140">
            <template #default="{ row }">{{ formatDT(row.at) }}</template>
          </el-table-column>
        </el-table>
      </template>
    </el-dialog>

    <el-dialog v-model="reviewVisible" :title="'客服评价 · ' + reviewTargetName" width="520px">
      <el-form label-width="90px">
        <el-form-item label="评分"><el-rate v-model="reviewForm.rating" /></el-form-item>
        <el-form-item label="标签">
          <el-checkbox-group v-model="reviewForm.tags">
            <el-checkbox v-for="t in WORKER_TAGS" :key="t" :value="t">{{ t }}</el-checkbox>
          </el-checkbox-group>
        </el-form-item>
        <el-form-item label="自定义标签">
          <el-input v-model="reviewForm.custom" placeholder="多个用逗号分隔" @keyup.enter="addCustomTags" />
          <el-button size="small" style="margin-top:6px" @click="addCustomTags">加入标签</el-button>
        </el-form-item>
        <el-form-item label="内部备注">
          <el-input v-model="reviewForm.note" type="textarea" :rows="3" placeholder="仅客服/管理员可见，如：情绪不稳定、需要多盯进度" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="reviewVisible = false">取消</el-button>
        <el-button type="primary" :loading="savingReview" @click="saveReview">保存评价</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import api from '../api'
import { ROLE_MAP, formatDT } from '../utils/format'
import { askPassword } from '../utils/confirm'
import { useAuthStore } from '../store/auth'

const auth = useAuthStore()

const rows = ref([])
const total = ref(0)
const page = ref(1)
const q = ref('')
const skillFilter = ref('')
const allSkills = ref([])
const filteredRows = computed(() => {
  if (!skillFilter.value) return rows.value
  return rows.value.filter((r) => (r.skills || '').split(',').includes(skillFilter.value))
})
const loading = ref(false)
const submitting = ref(false)
const syncing = ref(false)
const dialogVisible = ref(false)
const insightVisible = ref(false)
const insight = ref({})
const reviewVisible = ref(false)
const savingReview = ref(false)
const reviewTargetId = ref(null)
const reviewTargetName = ref('')
const reviewForm = reactive({ rating: 5, tags: [], custom: '', note: '' })
const WORKER_TAGS = ['交付稳', '技术强', '沟通差', '拖后腿', '情绪不稳定', '靠谱', '需要盯']
const form = reactive({ id: null, username: '', name: '', role: 'worker', password: '', wecom_userid: '', phone: '', wechat: '', skills: '', joined_at: '', pay_info: '', salary: 0 })

async function load(p = page.value) {
  page.value = p
  loading.value = true
  try {
    const params = { page: p, pageSize: 20 }
    if (q.value) params.q = q.value
    if (skillFilter.value) params.skill = skillFilter.value
    const data = await api.get('/users', { params })
    rows.value = data.users
    total.value = data.total || 0
  } finally {
    loading.value = false
  }
}

function openDialog(row) {
  Object.assign(form, row
    ? { id: row.id, username: row.username, name: row.name, role: row.role, password: '', wecom_userid: row.wecom_userid || '', phone: row.phone || '', wechat: row.wechat || '', skills: row.skills || '', joined_at: row.joined_at || '', pay_info: row.pay_info || '', salary: Number(row.salary) || 0 }
    : { id: null, username: '', name: '', role: 'worker', password: '', wecom_userid: '', phone: '', wechat: '', skills: '', joined_at: '', pay_info: '', salary: 0 })
  dialogVisible.value = true
}

async function openInsight(row) {
  const data = await api.get(`/users/${row.id}/insight`)
  insight.value = data
  insightVisible.value = true
}

async function openReview(row) {
  reviewTargetId.value = row.id
  reviewTargetName.value = row.name
  const data = await api.get(`/reviews/worker/${row.id}`).catch(() => ({ review: null }))
  const r = data.review || {}
  reviewForm.rating = r.rating || 5
  reviewForm.tags = (r.tags || '').split(',').filter(Boolean)
  reviewForm.custom = ''
  reviewForm.note = r.note || ''
  reviewVisible.value = true
}

function addCustomTags() {
  const list = (reviewForm.custom || '').split(/[,，\s]+/).map((s) => s.trim()).filter(Boolean)
  for (const t of list) if (!reviewForm.tags.includes(t)) reviewForm.tags.push(t)
  reviewForm.custom = ''
}

async function saveReview() {
  savingReview.value = true
  try {
    await api.put(`/reviews/worker/${reviewTargetId.value}`, {
      rating: reviewForm.rating, tags: reviewForm.tags, note: reviewForm.note,
    })
    ElMessage.success('评价已保存（仅客服/管理员可见）')
    reviewVisible.value = false
    load()
  } finally {
    savingReview.value = false
  }
}

async function submit() {
  if (!form.username || !form.name) return ElMessage.warning('请填写账号和姓名')
  let confirmPassword = undefined
  if (form.id) {
    const original = rows.value.find((r) => r.id === form.id)
    const sensitive = Boolean(form.password) || (original && original.role !== form.role)
    if (sensitive) {
      confirmPassword = await askPassword('修改角色或密码，请输入登录密码确认')
      if (!confirmPassword) return
    }
  }
  submitting.value = true
  try {
    if (form.id) {
      await api.put(`/users/${form.id}`, {
        name: form.name, role: form.role,
        wecom_userid: form.wecom_userid, phone: form.phone, wechat: form.wechat,
        skills: form.skills, joined_at: form.joined_at, pay_info: form.pay_info, salary: form.salary,
        password: form.password || undefined,
        confirm_password: confirmPassword,
      })
    } else {
      await api.post('/users', { ...form })
    }
    ElMessage.success('已保存')
    dialogVisible.value = false
    load()
  } finally {
    submitting.value = false
  }
}

async function toggleStatus(row) {
  const next = row.status === 'active' ? 'disabled' : 'active'
  const pwd = await askPassword(next === 'disabled' ? '停用账号，请输入登录密码确认' : '启用账号，请输入登录密码确认')
  if (!pwd) return
  await api.put(`/users/${row.id}`, { status: next, confirm_password: pwd })
  ElMessage.success(next === 'active' ? '已启用' : '已停用')
  load()
}

async function resetPwd(row) {
  const { value } = await ElMessageBox.prompt(`为 ${row.name} 设置新密码`, '重置密码', { inputValue: '123456' }).catch(() => ({}))
  if (!value) return
  const pwd = await askPassword('重置他人密码，请输入登录密码确认')
  if (!pwd) return
  await api.post(`/users/${row.id}/reset-password`, { password: value, confirm_password: pwd })
  ElMessage.success('密码已重置')
}

async function syncContacts() {
  syncing.value = true
  try {
    const data = await api.post('/wecom/sync-contacts')
    ElMessage.success(`同步完成：共 ${data.total} 人，新增 ${data.created}，更新 ${data.updated}`)
    load()
  } finally {
    syncing.value = false
  }
}

onMounted(async () => {
  await load()
  const c = await api.get('/skills/catalog').catch(() => ({ catalog: [] }))
  allSkills.value = (c.catalog || []).flatMap((g) => g.items)
})
</script>
