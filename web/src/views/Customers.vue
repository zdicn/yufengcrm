<template>
  <div>
    <el-card shadow="never" style="margin-bottom:12px">
      <el-form inline @submit.prevent>
        <el-form-item>
          <el-input v-model="q" placeholder="客户名称 / 公司 / 联系人 / 电话" clearable style="width:260px" @keyup.enter="load" />
        </el-form-item>
        <el-form-item>
          <el-button type="primary" @click="load">查询</el-button>
          <el-button v-if="!auth.isWorker" type="success" @click="openDialog()">＋ 新增客户</el-button>
        </el-form-item>
      </el-form>
    </el-card>

    <el-card shadow="never">
      <el-table :data="rows" v-loading="loading">
        <el-table-column prop="name" label="客户名称" min-width="140" />
        <el-table-column prop="company" label="公司" min-width="160" show-overflow-tooltip />
        <el-table-column label="等级" width="100">
          <template #default="{ row }">
            <el-tag size="small" :type="row.tier_type">{{ row.tier || '普通客户' }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="industry" label="行业" width="110">
          <template #default="{ row }">{{ row.industry || '-' }}</template>
        </el-table-column>
        <el-table-column prop="contact" label="联系人" width="100" />
        <el-table-column prop="phone" label="电话" width="120" />
        <el-table-column prop="wechat" label="微信" width="120">
          <template #default="{ row }">{{ row.wechat || '-' }}</template>
        </el-table-column>
        <el-table-column prop="source" label="来源" width="100" />
        <el-table-column prop="owner_name" label="归属客服" width="90">
          <template #default="{ row }">{{ row.owner_name || '-' }}</template>
        </el-table-column>
        <el-table-column prop="order_count" label="累计下单" width="90" />
        <el-table-column label="累计消费" width="110">
          <template #default="{ row }">¥{{ Number(row.total_spent || 0).toFixed(2) }}</template>
        </el-table-column>
        <el-table-column v-if="!auth.isWorker" label="客服标签" min-width="150">
          <template #default="{ row }">
            <el-tag v-for="t in (row.review_tags || '').split(',').filter(Boolean)" :key="t" size="small" style="margin:0 4px 2px 0">{{ t }}</el-tag>
            <span v-if="!row.review_tags" style="color:#c0c4cc">—</span>
          </template>
        </el-table-column>
        <el-table-column prop="wecom_external_userid" label="企微外部联系人" width="140" show-overflow-tooltip>
          <template #default="{ row }">{{ row.wecom_external_userid || '-' }}</template>
        </el-table-column>
        <el-table-column label="操作" width="120" fixed="right">
          <template #default="{ row }">
            <el-button size="small" link type="primary" @click="openProfile(row)">画像</el-button>
            <el-button size="small" link type="primary" @click="viewOrders(row)">订单</el-button>
            <el-button size="small" link @click="portalAccount(row)">开通账号</el-button>
            <el-button v-if="!auth.isWorker" size="small" link type="warning" @click="openReview(row)">评价</el-button>
            <el-button v-if="!auth.isWorker" size="small" link @click="resetPortalPwd(row)">重置密码</el-button>
            <el-button v-if="!auth.isWorker" size="small" link @click="openDialog(row)">编辑</el-button>
          </template>
        </el-table-column>
      </el-table>
      <el-pagination style="margin-top:12px;justify-content:flex-end" layout="total, prev, pager, next"
        :total="total" :page-size="20" :current-page="page" @current-change="load" />
    </el-card>

    <el-drawer v-model="profileVisible" :title="profileRow?.name + ' · 客户画像'" size="560px">
      <template v-if="profileRow">
        <el-descriptions :column="2" border size="small">
          <el-descriptions-item label="等级"><el-tag size="small" :type="profileRow.tier_type">{{ profileRow.tier }}</el-tag></el-descriptions-item>
          <el-descriptions-item label="行业">{{ profileRow.industry || '-' }}</el-descriptions-item>
          <el-descriptions-item label="公司">{{ profileRow.company || '-' }}</el-descriptions-item>
          <el-descriptions-item label="公司规模">{{ profileRow.company_size || '-' }}</el-descriptions-item>
          <el-descriptions-item label="预算范围">{{ profileRow.budget_range || '-' }}</el-descriptions-item>
          <el-descriptions-item label="决策人">{{ profileRow.decision_maker || '-' }}</el-descriptions-item>
          <el-descriptions-item label="网站/店铺">{{ profileRow.website || '-' }}</el-descriptions-item>
          <el-descriptions-item label="方便联系">{{ profileRow.contact_time || '-' }}</el-descriptions-item>
          <el-descriptions-item label="累计下单">{{ profileRow.order_count }} 单</el-descriptions-item>
          <el-descriptions-item label="累计消费">¥{{ Number(profileRow.total_spent || 0).toFixed(2) }}</el-descriptions-item>
          <el-descriptions-item label="偏好 / 忌讳" :span="2">{{ profileRow.preferences || '-' }}</el-descriptions-item>
          <el-descriptions-item label="痛点 / 需求" :span="2">{{ profileRow.pain_points || '-' }}</el-descriptions-item>
          <el-descriptions-item label="标签" :span="2">{{ profileRow.tags || '-' }}</el-descriptions-item>
          <el-descriptions-item label="来源">{{ profileRow.source || '-' }}</el-descriptions-item>
          <el-descriptions-item label="归属客服">{{ profileRow.owner_name || '-' }}</el-descriptions-item>
          <el-descriptions-item label="电话">{{ profileRow.phone || '-' }}</el-descriptions-item>
          <el-descriptions-item label="微信">{{ profileRow.wechat || '-' }}</el-descriptions-item>
          <el-descriptions-item label="地址" :span="2">{{ profileRow.address || '-' }}</el-descriptions-item>
          <el-descriptions-item label="备注" :span="2">{{ profileRow.remark || '-' }}</el-descriptions-item>
        </el-descriptions>
        <div v-if="profileRow.review_tags" style="margin-top:10px">
          客服标签：<el-tag v-for="t in profileRow.review_tags.split(',').filter(Boolean)" :key="t" size="small" style="margin-right:4px">{{ t }}</el-tag>
        </div>
        <div v-if="profileRow.review_note || profileRow.rating" style="margin-top:8px;color:#909399;font-size:12px">
          <span v-if="profileRow.rating">评分 {{ profileRow.rating }} 星 ｜ </span>内部备注：{{ profileRow.review_note || '—' }}
        </div>
      </template>
    </el-drawer>

    <el-dialog v-model="dialogVisible" :title="form.id ? '编辑客户' : '新增客户'" width="520px">
      <el-form label-width="110px">
        <el-form-item label="客户名称" required><el-input v-model="form.name" /></el-form-item>
        <el-form-item label="公司"><el-input v-model="form.company" /></el-form-item>
        <el-form-item label="行业"><el-input v-model="form.industry" placeholder="餐饮美食 / 科技互联网 / 电商零售..." /></el-form-item>
        <el-form-item label="联系人"><el-input v-model="form.contact" /></el-form-item>
        <el-form-item label="电话"><el-input v-model="form.phone" /></el-form-item>
        <el-form-item label="微信"><el-input v-model="form.wechat" placeholder="微信号 / 企微" /></el-form-item>
        <el-form-item label="地址"><el-input v-model="form.address" placeholder="省市区 / 详细地址" /></el-form-item>
        <el-form-item label="标签"><el-input v-model="form.tags" placeholder="如：高意向,复购,急单（逗号分隔）" /></el-form-item>
        <el-form-item label="预算范围"><el-input v-model="form.budget_range" placeholder="如：5000-15000 / 未定" /></el-form-item>
        <el-form-item label="公司规模"><el-input v-model="form.company_size" placeholder="如：20-50 人 / 个体" /></el-form-item>
        <el-form-item label="网站 / 店铺"><el-input v-model="form.website" placeholder="官网或店铺链接" /></el-form-item>
        <el-form-item label="决策人"><el-input v-model="form.decision_maker" placeholder="谁拍板 / 谁付款" /></el-form-item>
        <el-form-item label="方便联系时段"><el-input v-model="form.contact_time" placeholder="如：工作日 14:00 后" /></el-form-item>
        <el-form-item label="偏好 / 忌讳"><el-input v-model="form.preferences" type="textarea" :rows="2" placeholder="喜欢的风格、忌讳的颜色/元素" /></el-form-item>
        <el-form-item label="痛点 / 需求"><el-input v-model="form.pain_points" type="textarea" :rows="2" placeholder="当前问题、最在意什么" /></el-form-item>
        <el-form-item label="来源"><el-input v-model="form.source" placeholder="官网咨询 / 老客户介绍 / 电话拜访..." /></el-form-item>
        <el-form-item label="归属客服">
          <el-select v-model="form.owner_id" clearable style="width:100%">
            <el-option v-for="u in csUsers" :key="u.id" :label="u.name" :value="u.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="企微外部联系人ID">
          <el-input v-model="form.wecom_external_userid" placeholder="客户在企微中的 external_userid（可选）" />
        </el-form-item>
        <el-form-item label="备注"><el-input v-model="form.remark" type="textarea" :rows="2" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submit">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="reviewVisible" :title="'客服评价 · ' + reviewTargetName" width="520px">
      <el-form label-width="90px">
        <el-form-item label="评分"><el-rate v-model="reviewForm.rating" /></el-form-item>
        <el-form-item label="标签">
          <el-checkbox-group v-model="reviewForm.tags">
            <el-checkbox v-for="t in CUSTOMER_TAGS" :key="t" :value="t">{{ t }}</el-checkbox>
          </el-checkbox-group>
        </el-form-item>
        <el-form-item label="自定义标签">
          <el-input v-model="reviewForm.custom" placeholder="多个用逗号分隔" @keyup.enter="addCustomTags" />
          <el-button size="small" style="margin-top:6px" @click="addCustomTags">加入标签</el-button>
        </el-form-item>
        <el-form-item label="内部备注">
          <el-input v-model="reviewForm.note" type="textarea" :rows="3" placeholder="仅客服/管理员可见，如：难缠、需求反复、需先收全款" />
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
import { ref, reactive, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import api from '../api'
import { useAuthStore } from '../store/auth'

const auth = useAuthStore()
const router = useRouter()
const rows = ref([])
const total = ref(0)
const page = ref(1)
const profileVisible = ref(false)
const profileRow = ref(null)

function openProfile(row) {
  profileRow.value = row
  profileVisible.value = true
}
const q = ref('')
const loading = ref(false)
const submitting = ref(false)
const dialogVisible = ref(false)
const reviewVisible = ref(false)
const savingReview = ref(false)
const reviewTargetId = ref(null)
const reviewTargetName = ref('')
const reviewForm = reactive({ rating: 5, tags: [], custom: '', note: '' })
const CUSTOMER_TAGS = ['爽快', '砍价狠', '需求反复', '拖尾款', '难缠', '优质客户', '急单']
const csUsers = ref([])
const form = reactive({ id: null, name: '', company: '', industry: '', contact: '', phone: '', wechat: '', address: '', tags: '', source: '', owner_id: null, wecom_external_userid: '', remark: '', budget_range: '', company_size: '', website: '', decision_maker: '', contact_time: '', preferences: '', pain_points: '' })

async function load(p = page.value) {
  page.value = p
  loading.value = true
  try {
    const data = await api.get('/customers', { params: { q: q.value || undefined, page: p, pageSize: 20 } })
    rows.value = data.customers
    total.value = data.total || 0
  } finally {
    loading.value = false
  }
}

function viewOrders(row) {
  router.push({ path: '/app/orders', query: { q: row.name } })
}

async function resetPortalPwd(row) {
  const p = await ElMessageBox.prompt(`为 ${row.name} 设置新的登录密码（至少 6 位）`, '重置客户密码', {
    inputType: 'password', inputPattern: /^.{6,}$/, inputErrorMessage: '至少 6 位',
  }).catch(() => null)
  if (!p) return
  await api.post(`/customers/${row.id}/portal-reset`, { password: p.value })
  ElMessage.success('客户密码已重置，请告知客户')
}

async function portalAccount(row) {
  const u = await ElMessageBox.prompt('登录账号（默认手机号）', '开通客户账号', {
    inputValue: row.phone || '', inputPattern: /\S+/, inputErrorMessage: '账号不能为空',
  }).catch(() => null)
  if (!u) return
  const p = await ElMessageBox.prompt('初始密码（至少 6 位）', '设置密码', {
    inputType: 'password', inputPattern: /^.{6,}$/, inputErrorMessage: '至少 6 位',
  }).catch(() => null)
  if (!p) return
  await api.post(`/customers/${row.id}/portal-account`, { username: u.value, password: p.value })
  ElMessage.success('客户账号已开通：' + u.value + '，把账号密码发给客户即可登录查单')
}

async function openReview(row) {
  reviewTargetId.value = row.id
  reviewTargetName.value = row.name
  const data = await api.get(`/reviews/customer/${row.id}`).catch(() => ({ review: null }))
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
    await api.put(`/reviews/customer/${reviewTargetId.value}`, {
      rating: reviewForm.rating, tags: reviewForm.tags, note: reviewForm.note,
    })
    ElMessage.success('评价已保存（仅客服/管理员可见）')
    reviewVisible.value = false
    load()
  } finally {
    savingReview.value = false
  }
}

function openDialog(row) {
  Object.assign(form, row
    ? { id: row.id, name: row.name, company: row.company || '', industry: row.industry || '', contact: row.contact || '', phone: row.phone || '', wechat: row.wechat || '', address: row.address || '', tags: row.tags || '', source: row.source || '', owner_id: row.owner_id, wecom_external_userid: row.wecom_external_userid || '', remark: row.remark || '', budget_range: row.budget_range || '', company_size: row.company_size || '', website: row.website || '', decision_maker: row.decision_maker || '', contact_time: row.contact_time || '', preferences: row.preferences || '', pain_points: row.pain_points || '' }
    : { id: null, name: '', company: '', industry: '', contact: '', phone: '', wechat: '', address: '', tags: '', source: '', owner_id: null, wecom_external_userid: '', remark: '', budget_range: '', company_size: '', website: '', decision_maker: '', contact_time: '', preferences: '', pain_points: '' })
  dialogVisible.value = true
}

async function submit() {
  if (!form.name) return ElMessage.warning('请填写客户名称')
  submitting.value = true
  try {
    const payload = { ...form }
    delete payload.id
    if (form.id) await api.put(`/customers/${form.id}`, payload)
    else await api.post('/customers', payload)
    ElMessage.success('已保存')
    dialogVisible.value = false
    load()
  } finally {
    submitting.value = false
  }
}

onMounted(async () => {
  load()
  const data = await api.get('/users', { params: { role: 'cs' } }).catch(() => ({ users: [] }))
  csUsers.value = data.users || []
})
</script>
