<template>
  <div class="pay">
    <div class="card" v-if="intent">
      <div class="brand">御风设计</div>
      <div class="sub">在线支付</div>
      <div v-if="intent.status === 'paid'" class="done">
        <h2>支付成功</h2>
        <p>金额 ¥{{ Number(intent.amount).toFixed(2) }} · 订单 {{ order.order_no }}</p>
      </div>
      <template v-else>
        <div class="row"><span>订单号</span><b>{{ order.order_no }}</b></div>
        <div class="row"><span>支付类型</span><b>{{ kindLabel }}</b></div>
        <div class="amount">¥{{ Number(intent.amount).toFixed(2) }}</div>
        <div class="channels">
          <div class="ch" :class="{ active: channel === 'wechat' }" @click="channel = 'wechat'">微信支付</div>
          <div class="ch" :class="{ active: channel === 'alipay' }" @click="channel = 'alipay'">支付宝</div>
          <div class="ch" :class="{ active: channel === 'card' }" @click="channel = 'card'">银行卡 / 海外卡</div>
        </div>
        <el-button type="primary" size="large" style="width:100%" :loading="paying" @click="pay">
          模拟支付（沙箱）
        </el-button>
        <p class="hint">当前为沙箱通道；正式接入微信/支付宝/海外收单后，此处直接拉起真实收银台。</p>
      </template>
    </div>
    <div class="card" v-else>支付单无效或已过期。</div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'

const route = useRoute()
const token = route.params.token
const intent = ref(null)
const order = ref({})
const channel = ref('wechat')
const paying = ref(false)

const kindLabel = computed(() => ({ deposit: '定金', balance: '尾款', change: '变更单补差' }[intent.value?.kind] || ''))

async function load() {
  const r = await fetch('/api/payments/' + token)
  if (!r.ok) return
  const d = await r.json()
  intent.value = d.intent
  order.value = d.order
}

async function pay() {
  if (!['wechat', 'alipay', 'card'].includes(channel.value)) return
  paying.value = true
  try {
    const r = await fetch('/api/payments/' + token + '/pay', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel: channel.value }),
    })
    const d = await r.json()
    if (!r.ok) return ElMessage.error(d.error || '支付失败')
    intent.value.status = 'paid'
    ElMessage.success('支付成功')
  } finally {
    paying.value = false
  }
}

onMounted(load)
</script>

<style scoped>
.pay { min-height: 100vh; background: #f4f0e8; display: flex; align-items: center; justify-content: center; padding: 24px; font-family: "PingFang SC","Microsoft YaHei",sans-serif; }
.card { width: 380px; background: #fff; border: 1px solid #e6dfd2; border-radius: 12px; padding: 28px; }
.brand { font-size: 22px; letter-spacing: .2em; font-weight: 600; }
.sub { font-size: 12px; color: #8b857a; margin: 6px 0 18px; letter-spacing: .15em; }
.row { display: flex; justify-content: space-between; font-size: 13px; color: #4a463f; margin-bottom: 8px; }
.amount { font-size: 34px; font-weight: 700; text-align: center; margin: 18px 0; }
.channels { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 16px; }
.ch { border: 1px solid #e6dfd2; border-radius: 8px; padding: 10px 6px; text-align: center; font-size: 13px; cursor: pointer; }
.ch.active { border-color: #b1894f; background: #fbf7ef; }
.hint { font-size: 12px; color: #8b857a; margin-top: 12px; line-height: 1.7; }
.done { text-align: center; padding: 30px 0; }
</style>
