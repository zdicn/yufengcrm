<template>
  <div>
    <el-tabs v-model="tab">
      <el-tab-pane label="站点配置" name="site" v-if="auth.isAdmin">
        <el-card shadow="never">
          <el-form label-width="110px">
            <el-form-item label="站点标题"><el-input v-model="site.title" /></el-form-item>
            <el-form-item label="公司全称"><el-input v-model="site.company" placeholder="御风设计文化传播有限公司" /></el-form-item>
            <el-form-item label="二维码路径"><el-input v-model="site.qrcode" placeholder="/cases/wechat-qr.jpg" /></el-form-item>
            <el-form-item label="站点简介"><el-input v-model="site.intro" type="textarea" :rows="3" /></el-form-item>
            <el-form-item label="微信"><el-input v-model="site.wechat" placeholder="微信号 / 客服企微" /></el-form-item>
            <el-form-item label="电话"><el-input v-model="site.phone" placeholder="400-xxx-xxxx" /></el-form-item>
            <el-form-item label="显示价格"><el-switch v-model="site.show_prices" /></el-form-item>
            <el-form-item label="显示 FAQ"><el-switch v-model="site.show_faq" /></el-form-item>
            <el-form-item>
              <el-button type="primary" :loading="savingSite" @click="saveSite">保存站点配置</el-button>
              <el-button @click="openSite">预览官网</el-button>
            </el-form-item>
          </el-form>
          <el-alert type="info" :closable="false"
            description="官网（/#/）直接读取后台的服务项、案例、公开 FAQ 与联系方式；这里改完即时生效。FAQ 在「客服辅助 → 资料库」里勾选「官网公开」。" />
        </el-card>
      </el-tab-pane>

      <el-tab-pane label="案例管理" name="cases">
        <el-card shadow="never">
          <div style="margin-bottom:10px">
            <el-button type="success" @click="openCase()">＋ 新增案例</el-button>
          </div>
          <el-table :data="cases" size="small">
            <el-table-column prop="title" label="标题" min-width="160" />
            <el-table-column prop="category" label="分类" width="80" />
            <el-table-column prop="industry" label="行业" width="110" />
            <el-table-column prop="year" label="年份" width="70" />
            <el-table-column label="官网展示" width="90">
              <template #default="{ row }">{{ row.featured ? '展示' : '隐藏' }}</template>
            </el-table-column>
            <el-table-column label="操作" width="120">
              <template #default="{ row }">
                <el-button size="small" link type="primary" @click="openCase(row)">编辑</el-button>
                <el-button size="small" link type="danger" @click="removeCase(row)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>
        </el-card>
      </el-tab-pane>

      <el-tab-pane label="咨询线索" name="leads">
        <el-card shadow="never">
          <div style="margin-bottom:10px">
            <el-button :loading="loadingLeads" @click="loadLeads">刷新</el-button>
          </div>
          <el-table :data="leads" size="small">
            <el-table-column prop="name" label="称呼" width="100" />
            <el-table-column prop="contact" label="联系方式" width="140" />
            <el-table-column prop="service" label="意向" width="120" />
            <el-table-column prop="budget" label="预算" width="110" />
            <el-table-column prop="message" label="需求" show-overflow-tooltip />
            <el-table-column label="状态" width="100">
              <template #default="{ row }">
                <el-tag size="small" :type="leadStatus(row.status).type">{{ leadStatus(row.status).label }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="时间" width="140">
              <template #default="{ row }">{{ formatDT(row.created_at) }}</template>
            </el-table-column>
            <el-table-column label="操作" width="200" fixed="right">
              <template #default="{ row }">
                <el-button size="small" link @click="setLead(row, 'contacted')">已联系</el-button>
                <el-button size="small" link type="success" @click="setLead(row, 'won')">成交</el-button>
                <el-button size="small" link type="danger" @click="setLead(row, 'lost')">无效</el-button>
              </template>
            </el-table-column>
          </el-table>
        </el-card>
      </el-tab-pane>
    </el-tabs>

    <el-dialog v-model="caseVisible" :title="caseForm.id ? '编辑案例' : '新增案例'" width="600px">
      <el-form label-width="80px">
        <el-form-item label="标题" required><el-input v-model="caseForm.title" /></el-form-item>
        <el-form-item label="分类">
          <el-select v-model="caseForm.category" style="width:160px">
            <el-option v-for="c in ['品牌', '电商', '物料', '插画', '文档', '数据']" :key="c" :label="c" :value="c" />
          </el-select>
        </el-form-item>
        <el-form-item label="行业"><el-input v-model="caseForm.industry" /></el-form-item>
        <el-form-item label="年份"><el-input v-model="caseForm.year" placeholder="2025" /></el-form-item>
        <el-form-item label="封面色"><el-input v-model="caseForm.cover_color" placeholder="#4f46e5" /></el-form-item>
        <el-form-item label="配图">
          <el-input v-model="caseForm.image" placeholder="如 ecom-1.webp（web/public/cases 下的文件名）" />
          <img v-if="caseForm.image" :src="'/cases/' + caseForm.image" style="width:120px;margin-top:6px;border-radius:6px" />
        </el-form-item>
        <el-form-item label="标签"><el-input v-model="caseForm.tags" placeholder="逗号分隔" /></el-form-item>
        <el-form-item label="简介"><el-input v-model="caseForm.summary" type="textarea" :rows="3" /></el-form-item>
        <el-form-item label="官网展示"><el-switch v-model="caseForm.featured" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="caseVisible = false">取消</el-button>
        <el-button type="primary" :loading="savingCase" @click="saveCase">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, reactive, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import api from '../api'
import { useAuthStore } from '../store/auth'
import { formatDT } from '../utils/format'

const auth = useAuthStore()
const tab = ref('site')
const site = reactive({ title: '', company: '', qrcode: '', intro: '', wechat: '', phone: '', show_prices: true, show_faq: true })
const savingSite = ref(false)
const cases = ref([])
const caseVisible = ref(false)
const savingCase = ref(false)
const caseForm = reactive({ id: null, title: '', category: '品牌', industry: '', year: '', cover_color: '#4f46e5', image: '', tags: '', summary: '', featured: true })
const leads = ref([])
const loadingLeads = ref(false)

function leadStatus(s) {
  return { new: { label: '新线索', type: 'warning' }, contacted: { label: '已联系', type: 'primary' }, won: { label: '已成交', type: 'success' }, lost: { label: '无效', type: 'info' } }[s] || { label: s, type: 'info' }
}

async function loadSite() {
  const s = await api.get('/settings')
  Object.assign(site, s.site || {})
}

async function saveSite() {
  savingSite.value = true
  try {
    await api.put('/settings', { site })
    ElMessage.success('站点配置已保存，官网即时生效')
  } finally {
    savingSite.value = false
  }
}

function openSite() {
  window.open('/#/', '_blank')
}

async function loadCases() {
  const data = await api.get('/cases')
  cases.value = data.cases || []
}

function openCase(row) {
  Object.assign(caseForm, row
    ? { id: row.id, title: row.title, category: row.category || '品牌', industry: row.industry || '', year: row.year || '', cover_color: row.cover_color || '#4f46e5', image: row.image || '', tags: row.tags || '', summary: row.summary || '', featured: Boolean(row.featured) }
    : { id: null, title: '', category: '品牌', industry: '', year: '', cover_color: '#4f46e5', image: '', tags: '', summary: '', featured: true })
  caseVisible.value = true
}

async function saveCase() {
  if (!caseForm.title) return ElMessage.warning('请填写案例标题')
  savingCase.value = true
  try {
    if (caseForm.id) await api.put(`/cases/${caseForm.id}`, caseForm)
    else await api.post('/cases', caseForm)
    ElMessage.success('已保存')
    caseVisible.value = false
    loadCases()
  } finally {
    savingCase.value = false
  }
}

async function removeCase(row) {
  const ok = await ElMessageBox.confirm(`删除案例「${row.title}」？`, '确认', { type: 'warning' }).then(() => true).catch(() => false)
  if (!ok) return
  await api.delete(`/cases/${row.id}`)
  ElMessage.success('已删除')
  loadCases()
}

async function loadLeads() {
  loadingLeads.value = true
  try {
    const data = await api.get('/inquiries')
    leads.value = data.inquiries || []
  } finally {
    loadingLeads.value = false
  }
}

async function setLead(row, status) {
  await api.put(`/inquiries/${row.id}`, { status })
  ElMessage.success('状态已更新')
  loadLeads()
}

onMounted(() => {
  loadSite()
  loadCases()
  loadLeads()
})
</script>
