<template>
  <div>
    <el-card shadow="never" v-loading="loading" style="margin-bottom:16px">
      <template #header>
        <b>优质客户 TOP 20</b>
        <span style="color:#909399;font-size:12px;margin-left:8px">等级只看累计消费（订单数仅参考，不参与升降级）</span>
      </template>
      <div style="margin-bottom:10px;font-size:12px;color:#606266">
        钻石 {{ summary.diamond || 0 }} ｜ 铂金 {{ summary.platinum || 0 }} ｜ 黄金 {{ summary.gold || 0 }} ｜ 银卡 {{ summary.silver || 0 }}
      </div>
      <el-table :data="customers" size="small" @row-click="(row) => viewOrders(row)">
        <el-table-column prop="name" label="客户" min-width="140" />
        <el-table-column prop="company" label="公司" min-width="160" show-overflow-tooltip />
        <el-table-column prop="order_count" label="累计下单" width="100" />
        <el-table-column label="累计消费" width="120">
          <template #default="{ row }">¥{{ Number(row.total_spent || 0).toFixed(2) }}</template>
        </el-table-column>
        <el-table-column label="等级" width="110">
          <template #default="{ row }"><el-tag size="small" :type="row.tier_type">{{ row.tier }}</el-tag></template>
        </el-table-column>
      </el-table>
    </el-card>

    <el-card shadow="never" v-loading="loading">
      <template #header>
        <b>优质设计师 TOP 20</b>
        <span style="color:#909399;font-size:12px;margin-left:8px">综合成单率 = 关单 ÷（关单 + 退单 + 换人 + DEMO 退回）；得分 = 关单 − 退单 − 换人 − 0.5×DEMO 退回</span>
      </template>
      <el-table :data="designers" size="small">
        <el-table-column prop="name" label="设计师" width="110" />
        <el-table-column prop="won" label="关单" width="70" />
        <el-table-column prop="lost" label="退单" width="70" />
        <el-table-column prop="replaced" label="换人" width="70" />
        <el-table-column prop="demo_returned" label="DEMO退回" width="95" />
        <el-table-column label="综合成单率" width="110">
          <template #default="{ row }">
            <span :style="{ color: row.win_rate >= 70 ? '#67c23a' : row.win_rate >= 40 ? '#e6a23c' : '#f56c6c' }">{{ row.win_rate }}%</span>
          </template>
        </el-table-column>
        <el-table-column label="得分" width="80">
          <template #default="{ row }">
            <b :style="{ color: row.score >= 0 ? '#67c23a' : '#f56c6c' }">{{ row.score }}</b>
          </template>
        </el-table-column>
        <el-table-column label="累计所得" width="110">
          <template #default="{ row }">¥{{ Number(row.income || 0).toFixed(2) }}</template>
        </el-table-column>
        <el-table-column label="等级" width="120">
          <template #default="{ row }"><el-tag size="small" :type="row.level_type">{{ row.level }}</el-tag></template>
        </el-table-column>
      </el-table>
    </el-card>

    <el-card shadow="never" v-loading="loading" style="margin-top:16px">
      <template #header>
        <b>技能需求 TOP</b>
        <span style="color:#909399;font-size:12px;margin-left:8px">按历史订单所需能力统计，用于排班与招募</span>
      </template>
      <el-table :data="skills" size="small" empty-text="暂无数据">
        <el-table-column prop="skill" label="技能" min-width="160" />
        <el-table-column prop="orders" label="涉及订单数" width="120" />
      </el-table>
    </el-card>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import api from '../api'

const router = useRouter()
const loading = ref(false)
const customers = ref([])
const designers = ref([])
const summary = ref({})
const skills = ref([])

async function load() {
  loading.value = true
  try {
    const data = await api.get('/stats/rankings')
    customers.value = data.customers || []
    designers.value = data.designers || []
    summary.value = data.summary || {}
    const sk = await api.get('/stats/skills').catch(() => ({ skills: [] }))
    skills.value = sk.skills || []
  } finally {
    loading.value = false
  }
}

function viewOrders(row) {
  router.push({ path: '/app/orders', query: { q: row.name } })
}

onMounted(load)
</script>
