<template>
  <div>
    <el-row :gutter="16">
      <el-col :span="15">
        <el-card shadow="never">
          <template #header>
            <b>客服辅助 · 问一问</b>
            <span style="color:#909399;font-size:12px;margin-left:8px">资料库优先 → 没有才联网 → AI 内容标「需核实」；带客户/订单上下文更准</span>
          </template>

          <el-alert type="warning" :closable="false" style="margin-bottom:10px">
            <template #title>
              <b>报价前必问（缺一项不报价）</b>：① 交付物几个 ② 规格尺寸 ③ 格式 / 源文件 ④ 修改次数 ⑤ 交期
            </template>
            <div style="font-size:12px;line-height:1.7">
              客户说「很简单 / 随便做 / 先报个价」时，先翻译成可计数交付物再报价——按抽象概念定价，是对客户、对设计师都不负责。
              付款后加量一律走变更单补差价。
            </div>
          </el-alert>

          <div style="display:flex;gap:8px;margin-bottom:8px">
            <el-select v-model="customerId" clearable filterable remote :remote-method="searchCustomers"
              placeholder="客户（可选，带画像）" style="width:220px">
              <el-option v-for="c in customerOptions" :key="c.id" :label="c.name" :value="c.id" />
            </el-select>
            <el-input v-model="question" placeholder="如：客户嫌贵怎么回 / 定金多少 / 交期多久" @keyup.enter="ask" clearable />
            <el-button type="primary" :loading="asking" @click="ask">提问</el-button>
          </div>

          <div v-if="ctxLine" style="font-size:12px;color:#909399;margin-bottom:8px">
            当前阶段：<el-tag size="small">{{ ctxLine }}</el-tag>
          </div>

          <div v-if="answer" style="margin-top:6px">
            <el-alert :type="answer.found ? 'success' : 'warning'" :closable="false" style="margin-bottom:10px">
              <template #title>
                <el-tag size="small" :type="modeTag()">{{ modeLabel() }}</el-tag>
                <span v-if="answer.need_verify" style="color:#e6a23c;margin-left:8px;font-weight:600">⚠️ 需核实</span>
                <span v-if="!answer.found && answer.mode !== 'ai'" style="color:#909399;margin-left:8px">资料库暂无</span>
                <span v-if="answer.context?.summary" style="color:#909399;margin-left:8px;font-size:12px">{{ answer.context.summary }}</span>
              </template>
            </el-alert>

            <el-card v-if="answer.answer?.customer" shadow="never" class="answer-card customer-card">
              <div class="answer-head">
                <b>① 给客户说</b>
                <el-button size="small" link type="primary" @click="copyText(answer.answer.customer)">复制</el-button>
              </div>
              <div class="customer-text">{{ answer.answer.customer }}</div>
            </el-card>

            <el-card v-if="answer.answer?.internal" shadow="never" class="answer-card internal-card">
              <div class="answer-head"><b>② 内部口径</b></div>
              <div class="internal-text">{{ answer.answer.internal }}</div>
            </el-card>

            <el-card v-if="answer.answer?.next_action" shadow="never" class="answer-card next-card">
              <div class="answer-head"><b>③ 下一步促单</b></div>
              <div>{{ answer.answer.next_action }}</div>
            </el-card>

            <div v-if="answer.caution" style="font-size:12px;color:#e6a23c;margin-top:6px">{{ answer.caution }}</div>

            <div v-if="answer.sources && answer.sources.length" style="margin-top:10px">
              <div style="font-size:12px;color:#909399;margin-bottom:4px">依据</div>
              <div v-for="(s, i) in answer.sources" :key="i" class="source-item">
                <el-tag size="small" type="info">{{ s.source === 'web' ? '网络' : (s.category || '资料库') }}</el-tag>
                <b>{{ s.title }}</b>
                <span v-if="s.hint" style="color:#909399">{{ s.hint }}</span>
                <el-link v-if="s.url" type="primary" :href="s.url" target="_blank">打开</el-link>
              </div>
            </div>

            <div style="margin-top:10px;display:flex;gap:8px;align-items:center">
              <span style="font-size:12px;color:#909399">这个回答有用吗？</span>
              <el-button size="small" @click="feedback(1)">有用</el-button>
              <el-button size="small" @click="feedback(0)">没用</el-button>
              <el-button v-if="answer.draft" size="small" type="warning" plain @click="saveDraft">确认入库（需核实草稿）</el-button>
            </div>
          </div>
          <el-empty v-else description="问点什么吧；带客户上下文会给出更准的促单建议" :image-size="60" />
        </el-card>
      </el-col>

      <el-col :span="9">
        <el-card shadow="never">
          <template #header>
            <div style="display:flex;justify-content:space-between;align-items:center">
              <b>资料库</b>
              <div>
                <el-button size="small" @click="search">搜索</el-button>
                <el-button size="small" type="success" @click="openEdit()">＋ 新增</el-button>
              </div>
            </div>
          </template>
          <div style="display:flex;gap:8px;margin-bottom:8px">
            <el-input v-model="q" placeholder="关键词" clearable @keyup.enter="search" />
            <el-select v-model="category" clearable placeholder="分类" style="width:110px" @change="search">
              <el-option v-for="c in categories" :key="c" :label="c" :value="c" />
            </el-select>
          </div>
          <el-table :data="items" size="small" max-height="420" empty-text="没有资料">
            <el-table-column prop="title" label="标题" show-overflow-tooltip />
            <el-table-column prop="category" label="分类" width="80" />
            <el-table-column label="操作" width="96">
              <template #default="{ row }">
                <el-button size="small" link type="primary" @click="openEdit(row)">编辑</el-button>
                <el-button size="small" link type="danger" @click="remove(row)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>
        </el-card>

        <el-card v-if="auth.isAdmin" shadow="never" style="margin-top:12px">
          <template #header>
            <div style="display:flex;justify-content:space-between;align-items:center">
              <b>资料库完整度</b>
              <el-button size="small" link @click="loadCoverage">刷新</el-button>
            </div>
          </template>
          <div v-if="coverage">
            <div style="margin-bottom:6px">
              知识点覆盖 <b>{{ coverage.covered }}/{{ coverage.total }}</b>（{{ coverage.percent }}%），共 {{ coverage.itemCount }} 条资料
            </div>
            <el-progress :percentage="coverage.percent" :status="coverage.percent === 100 ? 'success' : 'warning'" />
            <div v-for="c in coverage.categories" :key="c.category" style="margin-top:10px">
              <div style="display:flex;justify-content:space-between;font-size:13px">
                <span>{{ c.category }}</span>
                <span :style="{ color: c.covered === c.total ? '#67c23a' : '#e6a23c' }">{{ c.covered }}/{{ c.total }}</span>
              </div>
              <el-progress :percentage="c.total ? Math.round((c.covered / c.total) * 100) : 0" :show-text="false"
                :status="c.covered === c.total ? 'success' : 'warning'" />
              <div v-if="c.missing.length" style="font-size:12px;color:#f56c6c;margin-top:2px">缺：{{ c.missing.join('、') }}</div>
            </div>
            <div v-if="coverage.missing > 0" style="margin-top:8px">
              <el-button size="small" type="warning" plain @click="fillGap">补齐缺失知识点</el-button>
            </div>
          </div>
        </el-card>

        <el-card v-if="auth.isAdmin" shadow="never" style="margin-top:12px">
          <template #header>
            <div style="display:flex;justify-content:space-between;align-items:center">
              <b>价格新鲜度</b>
              <el-button size="small" link @click="loadFreshness">刷新</el-button>
            </div>
          </template>
          <div v-if="freshness">
            <div style="font-size:13px;margin-bottom:6px">
              价格资料 {{ freshness.total }} 条，超出 {{ freshness.staleDays }} 天未复核：
              <b :style="{ color: freshness.stale ? '#f56c6c' : '#67c23a' }">{{ freshness.stale }}</b> 条
            </div>
            <div v-for="p in staleItems" :key="p.id" class="stat-line" style="display:flex;justify-content:space-between;align-items:center">
              <span>{{ p.title }}（{{ p.days }} 天）</span>
              <el-button size="small" link type="primary" @click="reviewPrice(p)">确认无误</el-button>
            </div>
            <div v-if="!freshness.stale" style="font-size:12px;color:#67c23a">✓ 全部价格都在有效期内</div>
            <div v-if="freshness.pricesUpdatedAt" style="font-size:12px;color:#909399;margin-top:6px">服务项价格更新于：{{ formatDT(freshness.pricesUpdatedAt) }}</div>
          </div>
        </el-card>

        <el-card v-if="auth.isAdmin" shadow="never" style="margin-top:12px">
          <template #header>
            <div style="display:flex;justify-content:space-between;align-items:center">
              <b>运营统计（30 天）</b>
              <el-button size="small" link @click="loadStats">刷新</el-button>
            </div>
          </template>
          <div v-if="stats" style="font-size:13px">
            <div>提问 <b>{{ stats.total }}</b> 次 ｜ 命中率 <b>{{ stats.hitRate }}%</b> ｜ 有用 {{ stats.helpful }} / 没用 {{ stats.unhelpful }}</div>
            <div style="margin-top:8px;color:#909399">高频问题</div>
            <div v-for="(t, i) in stats.topAsked.slice(0, 5)" :key="'a' + i" class="stat-line">{{ t.question }} ×{{ t.count }}</div>
            <div style="margin-top:8px;color:#f56c6c">未命中（建议补资料）</div>
            <div v-for="(t, i) in stats.topMissed.slice(0, 5)" :key="'m' + i" class="stat-line">{{ t.question }} ×{{ t.count }}</div>
          </div>
        </el-card>
      </el-col>
    </el-row>

    <el-dialog v-model="editVisible" :title="editForm.id ? '编辑资料' : '新增资料'" width="680px">
      <el-form label-width="80px">
        <el-form-item label="分类">
          <el-select v-model="editForm.category" style="width:160px">
            <el-option v-for="c in categories" :key="c" :label="c" :value="c" />
          </el-select>
          <el-select v-model="editForm.intent" clearable placeholder="意图（可选）" style="width:150px;margin-left:8px">
            <el-option v-for="(v, k) in intentOptions" :key="k" :label="v" :value="k" />
          </el-select>
          <el-select v-model="editForm.stage" clearable placeholder="阶段（可选）" style="width:140px;margin-left:8px">
            <el-option v-for="(v, k) in stageOptions" :key="k" :label="v" :value="k" />
          </el-select>
        </el-form-item>
        <el-form-item label="标题" required><el-input v-model="editForm.title" /></el-form-item>
        <el-form-item label="同义问法">
          <el-input v-model="editForm.asks" placeholder="逗号分隔，如：太贵了,能便宜点吗,打折,优惠" />
        </el-form-item>
        <el-form-item label="标签"><el-input v-model="editForm.tags" placeholder="逗号分隔" /></el-form-item>
        <el-form-item label="权重">
          <el-input-number v-model="editForm.priority" :min="0" :max="10" />
          <span style="color:#909399;font-size:12px;margin-left:8px">常用资料可加权，优先展示</span>
        </el-form-item>
        <el-form-item label="官网公开">
          <el-switch v-model="editForm.public" />
          <span style="color:#909399;font-size:12px;margin-left:8px">公开后显示在官网「常见问题」</span>
        </el-form-item>
        <el-form-item label="正文" required><el-input v-model="editForm.content" type="textarea" :rows="7" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import api from '../api'
import { useAuthStore } from '../store/auth'
import { formatDT } from '../utils/format'

const auth = useAuthStore()
const question = ref('')
const asking = ref(false)
const answer = ref(null)
const customerId = ref(null)
const customerOptions = ref([])
const items = ref([])
const categories = ref(['行业资料', '营销话术', '价格速查', '规格工艺', '常见问题'])
const q = ref('')
const category = ref('')
const editVisible = ref(false)
const saving = ref(false)
const stats = ref(null)
const coverage = ref(null)
const freshness = ref(null)
const staleItems = computed(() => (freshness.value?.items || []).filter((i) => i.stale))
const ctxLine = ref('')
const editForm = reactive({ id: null, category: '行业资料', intent: '', stage: '', title: '', tags: '', asks: '', priority: 0, content: '', source: 'manual', public: false })

const modeLabel = () => ({ kb: '本机资料库', web: '联网搜索', ai: 'AI 通用知识', retrieval: '资料库检索', none: '无资料' }[answer.value?.mode] || answer.value?.mode)
const modeTag = () => ({ kb: 'success', web: 'warning', ai: 'danger', retrieval: 'info', none: 'info' }[answer.value?.mode] || 'info')

const intentOptions = { price: '价格', objection: '异议/砍价', spec: '规格工艺', process: '流程周期', sales: '促单/话术', faq: '售后常见' }
const stageOptions = { '谈单': '谈单', '待定金': '待定金', '待接单': '待接单', '做初稿': '做初稿', '看样': '看样', '定需求': '定需求', '制作': '制作', '售后': '售后' }

async function ask() {
  if (!question.value.trim()) return ElMessage.warning('请输入问题')
  asking.value = true
  try {
    answer.value = await api.post('/kb/ask', { question: question.value.trim(), customer_id: customerId.value || undefined })
    ctxLine.value = answer.value.context?.stage || ''
  } finally {
    asking.value = false
  }
}

async function feedback(helpful) {
  if (!answer.value?.logId) return
  await api.post('/kb/feedback', { log_id: answer.value.logId, helpful })
  ElMessage.success('感谢反馈，已用于优化检索')
  if (auth.isAdmin) loadStats()
}

async function searchCustomers(q) {
  const data = await api.get('/customers', { params: { q } }).catch(() => ({ customers: [] }))
  customerOptions.value = data.customers
}

async function search() {
  const data = await api.get('/kb/search', { params: { q: q.value || undefined, category: category.value || undefined } })
  items.value = data.items
  if (data.terms) ctxLine.value = ''
}

async function loadStats() {
  if (!auth.isAdmin) return
  stats.value = await api.get('/kb/stats').catch(() => null)
}

async function loadCoverage() {
  if (!auth.isAdmin) return
  coverage.value = await api.get('/kb/coverage').catch(() => null)
}

async function loadFreshness() {
  if (!auth.isAdmin) return
  freshness.value = await api.get('/kb/price-freshness').catch(() => null)
}

async function reviewPrice(p) {
  await api.post(`/kb/${p.id}/review`)
  ElMessage.success(`「${p.title}」已确认，新鲜度已刷新`)
  loadFreshness()
}

function fillGap() {
  const topic = coverage.value?.categories.flatMap((c) => c.topics).find((t) => !t.covered)
  if (!topic) return
  Object.assign(editForm, {
    id: null, category: topic.category, intent: '', stage: '', title: topic.title,
    tags: '', asks: topic.keywords.join(','), priority: 3, content: '', source: 'manual', public: false,
  })
  editVisible.value = true
}

function openEdit(row) {
  Object.assign(editForm, row
    ? { id: row.id, category: row.category, intent: row.intent || '', stage: row.stage || '', title: row.title, tags: row.tags || '', asks: row.asks || '', priority: row.priority || 0, content: row.content, source: row.source || 'manual', public: Boolean(row.public) }
    : { id: null, category: '行业资料', intent: '', stage: '', title: '', tags: '', asks: '', priority: 0, content: '', source: 'manual', public: false })
  editVisible.value = true
}

async function save() {
  if (!editForm.title || !editForm.content) return ElMessage.warning('标题和正文必填')
  saving.value = true
  try {
    if (editForm.id) await api.put(`/kb/${editForm.id}`, editForm)
    else await api.post('/kb', editForm)
    ElMessage.success('已保存')
    editVisible.value = false
    await search()
  } finally {
    saving.value = false
  }
}

async function remove(row) {
  const ok = await ElMessageBox.confirm(`删除资料「${row.title}」？`, '确认', { type: 'warning' }).then(() => true).catch(() => false)
  if (!ok) return
  await api.delete(`/kb/${row.id}`)
  ElMessage.success('已删除')
  search()
}

function copyText(text) {
  navigator.clipboard.writeText(text).then(() => ElMessage.success('已复制，可直接发客户'))
}

async function saveDraft() {
  const d = answer.value?.draft
  if (!d) return
  const ok = await ElMessageBox.confirm('联网草稿可能不准确，确认后才会写入本机资料库。', '确认入库', { type: 'warning' }).then(() => true).catch(() => false)
  if (!ok) return
  await api.post('/kb', { category: d.category || '行业资料', title: d.title, content: d.content, source: 'web', tags: d.tags })
  ElMessage.success('已入库')
  answer.value.draft = null
  search()
}

onMounted(async () => {
  await search()
  const data = await api.get('/kb/categories').catch(() => ({ categories }))
  categories.value = data.categories || categories.value
  loadStats()
  loadCoverage()
  loadFreshness()
})
</script>

<style scoped>
.answer-card { margin-bottom: 8px; }
.answer-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; }
.customer-card { border-left: 4px solid #67c23a; }
.internal-card { border-left: 4px solid #409eff; }
.next-card { border-left: 4px solid #e6a23c; }
.customer-text { white-space: pre-wrap; line-height: 1.8; font-size: 14px; }
.internal-text { white-space: pre-wrap; line-height: 1.7; color: #606266; font-size: 13px; }
.source-item { display: flex; gap: 8px; align-items: center; font-size: 13px; padding: 4px 0; border-bottom: 1px dashed #eef2f7; }
.stat-line { font-size: 13px; color: #606266; padding: 2px 0; }
</style>
