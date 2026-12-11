<template>
  <div>
    <el-row :gutter="16">
      <el-col :span="15">
        <el-card shadow="never">
          <template #header>
            <div style="display:flex;justify-content:space-between;align-items:center">
              <b>素材尺寸矩阵</b>
              <div>
                <el-button size="small" @click="selectAll">全选</el-button>
                <el-button size="small" @click="selected = []">清空</el-button>
                <el-button size="small" type="primary" @click="copyMatrix">复制清单</el-button>
                <el-button size="small" @click="exportCsv">导出 CSV</el-button>
              </div>
            </div>
          </template>
          <div v-for="group in groups" :key="group.name" style="margin-bottom:8px">
            <div style="font-size:12px;color:#909399;margin-bottom:4px">{{ group.name }}</div>
            <el-checkbox-group v-model="selected">
              <el-checkbox v-for="p in group.platforms" :key="p.key" :value="p.key" style="margin-right:12px">{{ p.name }}</el-checkbox>
            </el-checkbox-group>
          </div>
          <el-table :data="rows" size="small" max-height="460" style="margin-top:8px">
            <el-table-column prop="platform" label="平台" width="130" />
            <el-table-column prop="use" label="用途" width="120" />
            <el-table-column prop="size" label="尺寸" width="180" />
            <el-table-column prop="note" label="备注" />
          </el-table>
          <div v-if="!rows.length" style="color:#909399;font-size:13px;padding:8px 0">勾选平台后自动生成尺寸清单</div>
        </el-card>
      </el-col>

      <el-col :span="9">
        <el-card shadow="never">
          <template #header>
            <div style="display:flex;justify-content:space-between;align-items:center">
              <b>海外多语言文案</b>
              <el-select v-model="lang" size="small" style="width:150px" @change="loadCopywriting">
                <el-option v-for="l in languages" :key="l.key" :label="l.name" :value="l.key" />
              </el-select>
            </div>
          </template>
          <div v-for="b in blocks" :key="b.key" class="block">
            <div class="block-head">
              <b>{{ b.label }}</b>
              <el-button size="small" link type="primary" @click="copyText(b.text)">复制</el-button>
            </div>
            <pre class="block-text">{{ b.text }}</pre>
          </div>
        </el-card>
      </el-col>
    </el-row>

    <el-card shadow="never" style="margin-top:16px">
      <template #header>
        <div style="display:flex;justify-content:space-between;align-items:center">
          <b>图表速查（做报表/看板时选型）</b>
          <el-button size="small" @click="copyCharts">复制指南</el-button>
        </div>
      </template>
      <el-table :data="charts" size="small">
        <el-table-column prop="type" label="图表" width="140" />
        <el-table-column prop="scene" label="适用场景" />
        <el-table-column prop="avoid" label="不适用" width="220" />
        <el-table-column prop="note" label="注意事项" width="260" />
      </el-table>
      <div style="margin-top:8px;font-size:12px;color:#909399">
        <div v-for="(r, i) in rules" :key="i">· {{ r }}</div>
      </div>
    </el-card>

    <el-card shadow="never" style="margin-top:16px">
      <template #header><b>非标报价（尺寸 / 页数 / 数量换算）</b></template>
      <el-form inline @submit.prevent>
        <el-form-item label="服务项">
          <el-select v-model="quote.item_code" style="width:190px" @change="onItemChange">
            <el-option v-for="it in serviceItems" :key="it.code" :label="`${it.name}（基准 ${it.base_price}）`" :value="it.code" />
          </el-select>
        </el-form-item>
        <el-form-item label="标准规格">
          <el-input-number v-model="quote.standard" :min="1" style="width:140px" />
        </el-form-item>
        <el-form-item label="实际规格">
          <el-input-number v-model="quote.actual" :min="1" style="width:140px" />
        </el-form-item>
        <el-form-item label="复杂度">
          <el-select v-model="quote.complexity" style="width:120px">
            <el-option label="简单 0.8" :value="0.8" />
            <el-option label="标准 1.0" :value="1" />
            <el-option label="复杂 1.5" :value="1.5" />
            <el-option label="高定 2.0" :value="2" />
          </el-select>
        </el-form-item>
        <el-form-item label="数量"><el-input-number v-model="quote.qty" :min="1" style="width:100px" /></el-form-item>
        <el-form-item label="加急"><el-switch v-model="quote.urgent" /></el-form-item>
        <el-form-item label="海外">
          <el-switch v-model="quote.overseas" />
          <span style="font-size:12px;color:#909399;margin-left:8px">+5% 跨境支付手续费</span>
        </el-form-item>
        <el-form-item><el-button type="primary" :loading="quoting" @click="calcQuote">计算</el-button></el-form-item>
      </el-form>
      <el-alert type="info" :closable="false"
        description="标准规格/实际规格用同一度量：面积（mm²）或页数/张数。例：A4→A3 用面积 62370→124740；详情页 5 屏→8 屏用页数；卡片张数×3 用数量。" />
      <div v-if="quoteResult" class="quote-box">
        <div>客户价区间：<b>{{ quoteResult.customer_low }} - {{ quoteResult.customer_high }}</b> 元（中值 {{ quoteResult.customer }}）</div>
        <div style="margin-top:4px;font-size:13px;color:#606266">
          单价 {{ quoteResult.unit_price }} ｜ 规格系数 {{ quoteResult.size_factor }} ｜ 复杂度 {{ quoteResult.complexity }} ｜ 数量折扣 {{ quoteResult.qty_factor }}{{ quoteResult.urgent ? ' ｜ 加急 1.3' : '' }}{{ quoteResult.overseas ? ' ｜ 海外 +5%' : '' }}
        </div>
        <div style="margin-top:4px;font-size:13px">派单价 {{ quoteResult.dispatch }} ｜ 毛利 {{ quoteResult.margin }}</div>
        <div style="margin-top:6px;font-size:12px;color:#909399">{{ quoteResult.note }}</div>
        <el-button size="small" type="primary" plain style="margin-top:8px" @click="copyQuote">复制报价话术</el-button>
      </div>
    </el-card>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import api from '../api'

const platforms = ref([])
const selected = ref([])
const languages = ref([])
const lang = ref('en')
const blocks = ref([])
const charts = ref([])
const rules = ref([])
const serviceItems = ref([])
const quoting = ref(false)
const quoteResult = ref(null)
const quote = reactive({ item_code: '', standard: 0, actual: 0, complexity: 1, qty: 1, urgent: false, overseas: false })

const groups = computed(() => {
  const map = new Map()
  for (const p of platforms.value) {
    const g = p.group || '其他'
    if (!map.has(g)) map.set(g, [])
    map.get(g).push(p)
  }
  return [...map.entries()].map(([name, list]) => ({ name, platforms: list }))
})

const rows = computed(() => {
  const out = []
  for (const p of platforms.value) {
    if (!selected.value.includes(p.key)) continue
    for (const it of p.items) out.push({ platform: p.name, use: it.use, size: it.size, note: it.note || '' })
  }
  return out
})

function selectAll() {
  selected.value = platforms.value.map((p) => p.key)
}

async function copyMatrix() {
  const text = rows.value.map((r) => `${r.platform}｜${r.use}｜${r.size}${r.note ? '｜' + r.note : ''}`).join('\n')
  if (!text) return ElMessage.warning('请先勾选平台')
  await navigator.clipboard.writeText(text)
  ElMessage.success('尺寸清单已复制，可直接发客户')
}

function exportCsv() {
  if (!rows.value.length) return ElMessage.warning('请先勾选平台')
  const esc = (s) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)
  const lines = [['平台', '用途', '尺寸', '备注'].map(esc).join(',')]
  for (const r of rows.value) lines.push([r.platform, r.use, r.size, r.note].map(esc).join(','))
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = '素材尺寸矩阵.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

async function loadCopywriting() {
  const data = await api.get('/tools/copywriting', { params: { lang: lang.value } })
  blocks.value = data.blocks || []
}

function onItemChange(code) {
  const it = serviceItems.value.find((x) => x.code === code)
  quoteResult.value = null
  if (it) {
    quote.standard = it.base_price ? 1 : 1
    quote.actual = 1
  }
}

async function calcQuote() {
  if (!quote.item_code) return ElMessage.warning('请选择服务项')
  quoting.value = true
  try {
    quoteResult.value = await api.post('/tools/quote', quote)
  } finally {
    quoting.value = false
  }
}

function copyQuote() {
  const q = quoteResult.value
  if (!q) return
  const text = `【非标报价】${q.item}：客户价 ${q.customer_low}-${q.customer_high} 元（中值 ${q.customer}）；确认材质/工艺/交期后锁定价，有效期 7 天。`
  copyText(text)
}

function copyText(text) {
  navigator.clipboard.writeText(text).then(() => ElMessage.success('已复制'))
}

function copyCharts() {
  const text = charts.value.map((c) => `${c.type}：${c.scene}｜避免：${c.avoid}｜注意：${c.note}`).join('\n')
  copyText(text)
}

onMounted(async () => {
  const [p, l, c, s] = await Promise.all([
    api.get('/tools/platforms'),
    api.get('/tools/languages'),
    api.get('/tools/charts'),
    api.get('/settings').catch(() => ({ service_items: [] })),
  ])
  platforms.value = p.platforms || []
  languages.value = l.languages || []
  charts.value = c.charts || []
  rules.value = c.rules || []
  serviceItems.value = s.service_items || []
  selectAll()
  loadCopywriting()
})
</script>

<style scoped>
.block { border: 1px solid #eef2f7; border-radius: 6px; padding: 8px 10px; margin-bottom: 8px; background: #fafcff; }
.block-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px; }
.block-text { margin: 0; white-space: pre-wrap; font-size: 12px; line-height: 1.7; color: #475569; font-family: inherit; }
</style>
