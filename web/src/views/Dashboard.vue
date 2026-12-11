<template>
  <div v-loading="loading">
    <el-row :gutter="12">
      <el-col :span="4" v-for="card in cards" :key="card.label">
        <el-card shadow="hover" class="stat-card">
          <div class="stat-value" :style="{ color: card.color }">{{ card.value }}</div>
          <div class="stat-label">{{ card.label }}</div>
        </el-card>
      </el-col>
    </el-row>

    <el-card style="margin-top:16px" v-if="todos.groups?.length">
      <template #header>
        <div style="display:flex;justify-content:space-between;align-items:center">
          <b>我的待办 <span style="color:#f56c6c">{{ todos.total }}</span> 项</b>
          <span style="font-size:12px;color:#909399">按状态聚合，点卡片直达对应列表</span>
        </div>
      </template>
      <el-row :gutter="12">
        <el-col :span="6" v-for="g in todos.groups" :key="g.key" style="margin-bottom:12px">
          <el-card shadow="hover" class="todo-card" @click="goTodo(g)">
            <div class="todo-count" :class="{ danger: g.key === 'overdue' }">{{ g.count }}</div>
            <div class="todo-label">{{ g.label }}</div>
            <div class="todo-link">去处理 →</div>
          </el-card>
        </el-col>
      </el-row>
      <el-table :data="todoPreview" size="small" empty-text="暂无待办，今天可以喘口气">
        <el-table-column label="待办" width="150">
          <template #default="{ row }"><el-tag size="small" :type="row.__type === 'overdue' ? 'danger' : 'warning'">{{ row.__label }}</el-tag></template>
        </el-table-column>
        <el-table-column prop="order_no" label="订单号" width="170" />
        <el-table-column prop="customer_name" label="客户" width="140" />
        <el-table-column label="服务" min-width="130">
          <template #default="{ row }">{{ row.item_name }} × {{ row.qty }}</template>
        </el-table-column>
        <el-table-column label="交期" width="120">
          <template #default="{ row }">{{ row.due_at ? formatDT(row.due_at).slice(0, 10) : '-' }}</template>
        </el-table-column>
        <el-table-column label="剩余" width="90">
          <template #default="{ row }">
            <span v-if="row.days_left == null">-</span>
            <span :style="{ color: row.days_left < 0 ? '#f56c6c' : row.days_left <= 2 ? '#e6a23c' : '#67c23a' }">
              {{ row.days_left < 0 ? `超 ${-row.days_left} 天` : `${row.days_left} 天` }}
            </span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="90">
          <template #default="{ row }">
            <el-button size="small" link type="primary" @click="$router.push(`/app/orders?q=${row.order_no}`)">处理</el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-card>

    <el-row :gutter="16" style="margin-top:16px">
      <el-col :span="12">
        <el-card>
          <template #header><b>设计师在手负载</b></template>
          <el-table :data="data.workerLoad || []" size="small">
            <el-table-column prop="name" label="设计师" />
            <el-table-column prop="active_orders" label="在手订单" width="100" />
            <el-table-column label="负载">
              <template #default="{ row }">
                <el-progress :percentage="Math.min(100, row.active_orders * 20)" :show-text="false"
                  :status="row.active_orders >= 5 ? 'exception' : row.active_orders >= 3 ? 'warning' : 'success'" />
                <span style="font-size:12px;color:#909399">{{ row.active_orders >= 5 ? '满负荷' : row.active_orders >= 3 ? '较重' : '空闲' }}</span>
              </template>
            </el-table-column>
          </el-table>
        </el-card>
      </el-col>
      <el-col :span="12">
        <el-card>
          <template #header><b>最新动态</b></template>
          <el-timeline style="max-height:320px;overflow:auto;padding-right:8px">
            <el-timeline-item v-for="e in (data.recentEvents || []).slice(0, 10)" :key="e.id" :timestamp="formatDT(e.created_at)" size="normal">
              <b>{{ e.order_no }}</b> · {{ e.action }}
              <span v-if="e.note" style="color:#909399">（{{ e.note }}）</span>
              <div style="font-size:12px;color:#c0c4cc">操作人：{{ e.actor_name || '系统' }}</div>
            </el-timeline-item>
          </el-timeline>
        </el-card>
      </el-col>
    </el-row>

    <el-card style="margin-top:16px">
      <template #header><b>最新订单</b></template>
      <el-table :data="data.recentOrders || []" size="small" @row-click="(row) => $router.push(`/app/orders?order_no=${row.order_no}`)">
        <el-table-column prop="order_no" label="订单号" width="170" />
        <el-table-column prop="customer_name" label="客户" width="140" />
        <el-table-column prop="item_name" label="服务项" width="140" />
        <el-table-column label="客户价" width="110">
          <template #default="{ row }">{{ money(row.customer_price) }}</template>
        </el-table-column>
        <el-table-column label="状态" width="120">
          <template #default="{ row }">
            <el-tag size="small" :type="STATUS_MAP[row.status]?.type">{{ STATUS_MAP[row.status]?.label }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="worker_name" label="承接方" width="100">
          <template #default="{ row }">{{ row.worker_name || '未接单' }}</template>
        </el-table-column>
        <el-table-column label="交期" width="130">
          <template #default="{ row }">{{ row.due_at ? formatDT(row.due_at) : '-' }}</template>
        </el-table-column>
      </el-table>
    </el-card>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import api from '../api'
import { formatDT, money, STATUS_MAP } from '../utils/format'

const data = ref({})
const loading = ref(false)
const todos = ref({ groups: [], total: 0 })

const todoPreview = computed(() => {
  const seen = new Set()
  const list = []
  for (const g of todos.value.groups || []) {
    if (g.key === 'overdue') continue
    for (const it of g.items || []) {
      if (seen.has(it.order_no)) continue
      seen.add(it.order_no)
      list.push({ ...it, __type: g.key, __label: g.label })
    }
  }
  const overdue = (todos.value.groups || []).find((g) => g.key === 'overdue')
  for (const it of overdue?.items || []) {
    if (seen.has(it.order_no)) continue
    seen.add(it.order_no)
    list.unshift({ ...it, __type: 'overdue', __label: '已超交期' })
  }
  return list.slice(0, 10)
})

function goTodo(g) {
  const q = g.status ? `?status=${g.status}` : ''
  window.location.hash = `#/app/orders${q}`
}

const cards = computed(() => {
  const d = data.value
  const sc = d.statusCounts || {}
  return [
    { label: '今日新单', value: d.todayNew ?? '-', color: '#409eff' },
    { label: '待定金', value: sc.pending_confirm ?? 0, color: '#e6a23c' },
    { label: '待接单', value: sc.queued ?? 0, color: '#d97706' },
    { label: '进行中', value: (sc.demo || 0) + (sc.demo_review || 0) + (sc.scoping || 0) + (sc.producing || 0), color: '#7c3aed' },
    { label: '超时', value: d.overdue ?? 0, color: '#f56c6c' },
    { label: '本月实收', value: '¥' + Number(d.monthReceived?.amount || 0).toLocaleString('zh-CN', { maximumFractionDigits: 0 }), color: '#059669' },
  ]
})

onMounted(async () => {
  loading.value = true
  try {
    data.value = await api.get('/stats/dashboard')
    todos.value = await api.get('/orders/todos').catch(() => ({ groups: [], total: 0 }))
  } finally {
    loading.value = false
  }
})
</script>

<style scoped>
.stat-card { text-align: center; }
.stat-value { font-size: 26px; font-weight: 700; }
.stat-label { color: #909399; margin-top: 4px; font-size: 13px; }
.todo-card { cursor: pointer; text-align: center; }
.todo-count { font-size: 24px; font-weight: 700; color: #e6a23c; }
.todo-count.danger { color: #f56c6c; }
.todo-label { font-size: 13px; color: #606266; margin-top: 2px; }
.todo-link { font-size: 12px; color: #409eff; margin-top: 6px; }
</style>
