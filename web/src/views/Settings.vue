<template>
  <div>
    <el-row :gutter="16">
      <el-col :span="12">
        <el-card>
          <template #header><b>派单策略</b></template>
          <el-radio-group v-model="strategy" :disabled="!auth.isAdmin" @change="saveStrategy">
            <el-radio value="least_load">负载最少优先（自动选择进行中订单最少、并随机的接单人）</el-radio>
            <el-radio value="round_robin" style="display:block;margin-top:8px">轮询（按顺序轮流分配）</el-radio>
            <el-radio value="manual" style="display:block;margin-top:8px">纯手动（派单时必须指定接单人）</el-radio>
          </el-radio-group>
          <el-alert v-if="strategy === 'manual'" style="margin-top:12px" type="warning"
            description="纯手动模式下，点击「自动派单」会提示没有可用接单人，请始终指定接单人。" :closable="false" />
        </el-card>
      </el-col>
      <el-col :span="12">
        <el-card>
          <template #header><b>企业微信对接状态</b></template>
          <el-descriptions :column="1" border size="small">
            <el-descriptions-item label="应用凭证（corpid/secret）">
              <el-tag :type="status.configured ? 'success' : 'danger'" size="small">{{ status.configured ? '已配置' : '未配置' }}</el-tag>
            </el-descriptions-item>
            <el-descriptions-item label="回调配置（Token/AESKey）">
              <el-tag :type="status.callbackConfigured ? 'success' : 'danger'" size="small">{{ status.callbackConfigured ? '已配置' : '未配置' }}</el-tag>
            </el-descriptions-item>
            <el-descriptions-item label="对外访问地址">{{ status.publicBaseUrl }}</el-descriptions-item>
          </el-descriptions>
          <el-alert style="margin-top:12px" type="info" :closable="false"
            title="回调地址配置"
            description="在企微应用「接收消息 → 设置API接收」中填写：URL = 公网地址 + /api/wecom/callback，Token 与 EncodingAESKey 同 .env。配置完成后即可在企微聊天中给应用发消息（发送「帮助」查看指令）。" />
          <div style="margin-top:12px">
            <el-select v-model="testUserId" placeholder="选择推送对象" style="width:220px;margin-right:8px">
              <el-option v-for="u in users" :key="u.id" :label="`${u.name}${u.wecom_userid ? '' : '（未绑定企微）'}`" :value="u.id" />
            </el-select>
            <el-button :loading="testing" @click="testPush">发送测试消息</el-button>
          </div>
        </el-card>
      </el-col>
    </el-row>

    <el-card style="margin-top:16px">
      <template #header><b>资金分配（客户价 → 平台 / 设计师）</b></template>
      <el-form label-width="150px">
        <el-form-item label="抽成模式">
          <el-radio-group v-model="allocation.mode">
            <el-radio value="ratio">按比例抽成（客户价 × 比例）</el-radio>
            <el-radio value="fixed">按服务项固定毛利</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="平台抽成比例">
          <el-input-number v-model="allocation.ratioPercent" :min="0" :max="90" :precision="1" :disabled="allocation.mode === 'fixed'" />
          <span style="margin-left:4px">%</span>
          <span style="margin-left:18px;color:#909399">设计师分成：<b>{{ designerPercent }}%</b></span>
        </el-form-item>
        <el-form-item label="定金比例">
          <el-input-number v-model="allocation.depositPercent" :min="0" :max="100" :precision="0" />
          <span style="margin-left:4px">%</span>
          <span style="margin-left:12px;color:#909399">确认定金时按客户价 × 比例自动带出金额</span>
        </el-form-item>
        <el-form-item>
          <el-button type="primary" :loading="savingAlloc" @click="saveAllocation">保存分配设置</el-button>
        </el-form-item>
      </el-form>
      <el-alert type="info" :closable="false"
        description="客户价 = 平台抽成 + 设计师派单价。按比例模式对所有服务项生效；固定毛利模式用服务项里维护的「默认毛利」。建单、改价、非标报价、订单详情都按此计算。" />
    </el-card>

    <el-row :gutter="16" style="margin-top:16px">
      <el-col :span="12">
        <el-card>
          <template #header><b>业务参数</b></template>
          <el-form label-width="150px">
            <el-form-item label="设计师在手单上限">
              <el-input-number v-model="params.max_active_tasks" :min="1" :max="50" />
            </el-form-item>
            <el-form-item label="短信验证码登录">
              <el-switch v-model="smsEnabled" active-text="开启后支持手机号验证码登录" />
            </el-form-item>
            <el-form-item label="注册邮箱验证">
              <el-switch v-model="emailVerify" active-text="开启后注册必须填邮箱验证码" />
            </el-form-item>
            <el-form-item label="企微早报">
              <el-switch v-model="morningReport" active-text="每天 9:00 推送当日待办给客服" />
            </el-form-item>
            <el-form-item>
              <el-button type="primary" :loading="savingParams" @click="saveParams">保存</el-button>
            </el-form-item>
          </el-form>
          <el-alert type="info" :closable="false" description="抢单时校验：在手单数达到上限将不能继续接单。" />
        </el-card>
      </el-col>
      <el-col :span="12">
        <el-card>
          <template #header>
            <div style="display:flex;justify-content:space-between;align-items:center">
              <b>服务项（报价基础）</b>
              <div>
                <span v-if="pricesUpdatedAt" style="font-size:12px;color:#909399;margin-right:8px">价格更新于 {{ formatDT(pricesUpdatedAt) }}</span>
                <el-button size="small" type="primary" @click="saveServiceItems">保存价格</el-button>
              </div>
            </div>
          </template>
          <el-table :data="serviceItems" size="small">
            <el-table-column prop="name" label="服务项" />
            <el-table-column label="基准价" width="120">
              <template #default="{ row }"><el-input-number v-model="row.base_price" :min="0" :precision="0" size="small" controls-position="right" style="width:100px" /></template>
            </el-table-column>
            <el-table-column label="默认毛利" width="120">
              <template #default="{ row }"><el-input-number v-model="row.default_margin" :min="0" :precision="0" size="small" controls-position="right" style="width:100px" /></template>
            </el-table-column>
            <el-table-column label="DEMO" width="70">
              <template #default="{ row }"><el-switch v-model="row.demo_required" :active-value="1" :inactive-value="0" size="small" /></template>
            </el-table-column>
          </el-table>
        </el-card>
      </el-col>
    </el-row>

    <el-card style="margin-top:16px">
      <template #header><b>短信与邮件（仅管理员）</b></template>
      <el-form label-width="140px" style="max-width:760px">
        <el-form-item label="短信通道 Webhook">
          <el-input v-model="smtpForm.sms_webhook" placeholder="短信服务商接口地址，POST {phone, code}" />
        </el-form-item>
        <el-divider content-position="left">企业邮箱 SMTP（企业微信企业邮箱）</el-divider>
        <el-form-item label="SMTP 服务器"><el-input v-model="smtpForm.host" placeholder="smtp.exmail.qq.com" /></el-form-item>
        <el-form-item label="端口"><el-input-number v-model="smtpForm.port" :min="1" :max="65535" /></el-form-item>
        <el-form-item label="SSL 加密"><el-switch v-model="smtpForm.secure" /></el-form-item>
        <el-form-item label="发件账号"><el-input v-model="smtpForm.user" placeholder="noreply@yfdesigns.cc" /></el-form-item>
        <el-form-item label="授权码/密码"><el-input v-model="smtpForm.pass" type="password" show-password placeholder="留空则不修改已保存的授权码" /></el-form-item>
        <el-form-item label="发件人显示"><el-input v-model="smtpForm.from" placeholder="御风设计 <noreply@yfdesigns.cc>" /></el-form-item>
        <el-button type="primary" :loading="savingMail" @click="saveMail">保存配置</el-button>
        <span style="font-size:12px;color:#909399;margin-left:8px">保存后立即生效；未配置时验证码只写服务器日志</span>
      </el-form>
    </el-card>

    <el-card style="margin-top:16px">
      <template #header><b>支付接入（仅管理员）</b></template>
      <el-form label-width="140px" style="max-width:820px">
        <el-form-item label="支付模式">
          <el-select v-model="payForm.provider" style="width:180px">
            <el-option label="沙箱（mock）" value="mock" />
            <el-option label="微信支付（国内）" value="wechat" />
            <el-option label="支付宝（国内）" value="alipay" />
            <el-option label="Airwallex（海外）" value="airwallex" />
            <el-option label="Stripe（海外）" value="stripe" />
          </el-select>
          <el-select v-model="payForm.env" style="width:130px;margin-left:8px">
            <el-option label="沙箱" value="sandbox" />
            <el-option label="生产" value="prod" />
          </el-select>
        </el-form-item>
        <el-form-item label="结算币种">
          <el-select v-model="payForm.currency" style="width:130px">
            <el-option label="CNY 人民币" value="CNY" />
            <el-option label="USD 美元" value="USD" />
            <el-option label="HKD 港币" value="HKD" />
            <el-option label="EUR 欧元" value="EUR" />
          </el-select>
        </el-form-item>
        <el-form-item label="海外手续费率">
          <el-input-number v-model="payForm.overseas_rate_percent" :min="0" :max="50" :precision="1" />
          <span style="font-size:12px;color:#909399;margin-left:8px">%，报价时自动加入海外单</span>
        </el-form-item>
        <el-form-item label="回调地址">
          <el-input :model-value="payForm.callback_url" disabled />
        </el-form-item>
        <el-divider content-position="left">微信支付</el-divider>
        <el-form-item label="AppID"><el-input v-model="payForm.wechat.appid" /></el-form-item>
        <el-form-item label="商户号"><el-input v-model="payForm.wechat.mchid" /></el-form-item>
        <el-form-item label="证书序列号"><el-input v-model="payForm.wechat.serial" /></el-form-item>
        <el-form-item label="APIv3 密钥"><el-input v-model="payForm.wechat.apiv3" type="password" show-password placeholder="留空不修改" /></el-form-item>
        <el-divider content-position="left">支付宝</el-divider>
        <el-form-item label="AppID"><el-input v-model="payForm.alipay.appid" /></el-form-item>
        <el-form-item label="应用私钥"><el-input v-model="payForm.alipay.private_key" type="textarea" :rows="2" placeholder="留空不修改" /></el-form-item>
        <el-divider content-position="left">海外通道</el-divider>
        <el-form-item label="Airwallex Client ID"><el-input v-model="payForm.airwallex.client_id" /></el-form-item>
        <el-form-item label="Airwallex API Key"><el-input v-model="payForm.airwallex.api_key" type="password" show-password placeholder="留空不修改" /></el-form-item>
        <el-form-item label="Stripe Secret"><el-input v-model="payForm.stripe.secret" type="password" show-password placeholder="留空不修改" /></el-form-item>
        <el-form-item label="Stripe Publishable"><el-input v-model="payForm.stripe.publishable" /></el-form-item>
        <el-button type="primary" :loading="savingPay" @click="savePay">保存支付配置</el-button>
        <span style="font-size:12px;color:#909399;margin-left:8px">沙箱可用；真实通道需先完成商户签约，再切换模式</span>
      </el-form>
    </el-card>

    <el-card style="margin-top:16px">
      <template #header><b>收款账户（公户 / 个人）</b></template>
      <el-table :data="accounts" size="small">
        <el-table-column label="账户名称"><template #default="{ row }"><el-input v-model="row.name" size="small" /></template></el-table-column>
        <el-table-column label="类型" width="140">
          <template #default="{ row }">
            <el-select v-model="row.type" size="small">
              <el-option label="公司公户" value="company" />
              <el-option label="微信个人" value="wechat" />
              <el-option label="支付宝个人" value="alipay" />
              <el-option label="个人银行卡" value="card" />
            </el-select>
          </template>
        </el-table-column>
        <el-table-column label="账号/备注"><template #default="{ row }"><el-input v-model="row.detail" size="small" placeholder="尾号或收款说明" /></template></el-table-column>
        <el-table-column label="启用" width="70"><template #default="{ row }"><el-switch v-model="row.enabled" size="small" /></template></el-table-column>
        <el-table-column width="60"><template #default="{ $index }"><el-button link type="danger" size="small" @click="accounts.splice($index, 1)">删除</el-button></template></el-table-column>
      </el-table>
      <div style="margin-top:8px">
        <el-button size="small" @click="accounts.push({ name: '', type: 'company', detail: '', enabled: true })">+ 新增账户</el-button>
        <el-button size="small" type="primary" @click="saveAccounts">保存账户</el-button>
        <span style="font-size:12px;color:#909399;margin-left:8px">客服登记收款时从这里选；企业客户走公户，个人客户可走个人账户</span>
      </div>
    </el-card>

    <el-card style="margin-top:16px">
      <template #header><b>工资与其他固定费用（用于营收报表净利）</b></template>
      <el-form label-width="150px" style="max-width:760px">
        <el-form-item label="客服">
          <span style="margin-right:6px">预算</span>
          <el-input-number v-model="salaryForm.cs_count" :min="0" :max="50" style="width:90px" />
          <span style="margin:0 6px">人 × 月薪</span>
          <el-input-number v-model="salaryForm.cs_salary" :min="0" :step="500" style="width:140px" />
        </el-form-item>
        <el-form-item label="财务">
          <span style="margin-right:6px">预算</span>
          <el-input-number v-model="salaryForm.finance_count" :min="0" :max="20" style="width:90px" />
          <span style="margin:0 6px">人 × 月薪</span>
          <el-input-number v-model="salaryForm.finance_salary" :min="0" :step="500" style="width:140px" />
        </el-form-item>
        <el-form-item label="实际工资合计">
          <b style="color:#e6a23c">¥{{ Number(salaryActual).toLocaleString('zh-CN') }}</b>
          <span style="font-size:12px;color:#909399;margin-left:8px">人员管理里给员工填月薪后自动汇总，无需手填</span>
        </el-form-item>
        <el-form-item label="老板 / 管理员月薪">
          <el-input-number v-model="salaryForm.owner_salary" :min="0" :step="1000" style="width:160px" />
        </el-form-item>
        <el-form-item label="其他固定月支出">
          <div style="width:100%">
            <div v-for="(e, i) in salaryForm.other_expenses" :key="i" style="display:flex;gap:8px;margin-bottom:6px">
              <el-input v-model="e.name" placeholder="如：软件订阅 / 推广" style="width:220px" size="small" />
              <el-input-number v-model="e.amount" :min="0" :step="100" size="small" style="width:150px" />
              <el-button size="small" link type="danger" @click="salaryForm.other_expenses.splice(i, 1)">删除</el-button>
            </div>
            <el-button size="small" @click="salaryForm.other_expenses.push({ name: '', amount: 0 })">+ 新增费用项</el-button>
          </div>
        </el-form-item>
        <el-button type="primary" :loading="savingSalary" @click="saveSalary">保存工资与费用</el-button>
        <span style="font-size:12px;color:#909399;margin-left:8px">营收报表会按周期自动扣除这些成本</span>
      </el-form>
    </el-card>

    <el-card style="margin-top:16px">
      <template #header><b>AI 客服辅助（资料库问答）</b></template>
      <el-alert type="info" :closable="false" style="margin-bottom:12px"
        description="配置 OpenAI 兼容的模型接口后，客服在「客服辅助」里提问会先用本机资料库作答；库内没有时才会联网检索；AI 通用知识强制标注「需核实」。不配置模型时只做资料库关键词检索。" />
      <el-form label-width="130px">
        <el-form-item label="模型接口地址">
          <el-input v-model="aiForm.base_url" placeholder="https://api.deepseek.com" style="width:420px" />
        </el-form-item>
        <el-form-item label="模型名称">
          <el-input v-model="aiForm.model" placeholder="deepseek-chat" style="width:240px" />
        </el-form-item>
        <el-form-item label="API Key">
          <el-input v-model="aiForm.api_key" type="password" show-password :placeholder="aiHasKey ? '已配置，留空不修改' : '未配置'" style="width:420px" />
        </el-form-item>
        <el-form-item label="联网搜索">
          <el-switch v-model="searchForm.enabled" active-text="启用（Tavily 兼容协议）" />
        </el-form-item>
        <el-form-item label="搜索接口地址">
          <el-input v-model="searchForm.base_url" placeholder="https://api.tavily.com" style="width:420px" />
        </el-form-item>
        <el-form-item label="搜索 API Key">
          <el-input v-model="searchForm.api_key" type="password" show-password :placeholder="searchHasKey ? '已配置，留空不修改' : '未配置'" style="width:420px" />
        </el-form-item>
        <el-form-item>
          <el-button type="primary" :loading="savingAi" @click="saveAi">保存</el-button>
          <el-button :loading="testingAI" @click="testAI">测试模型</el-button>
          <el-button :loading="testingSearch" @click="testSearch">测试联网</el-button>
        </el-form-item>
      </el-form>
    </el-card>

    <el-card style="margin-top:16px">
      <template #header>
        <div style="display:flex;justify-content:space-between;align-items:center">
          <b>群机器人（发群派单）</b>
          <el-switch v-model="groupPostOnDispatch" active-text="派单时自动发群" @change="saveGroupPost" />
        </div>
      </template>
      <el-alert type="info" :closable="false" style="margin-bottom:12px"
        title="用法"
        description="在企微接单群里：群设置 → 群机器人 → 添加机器人，复制 Webhook 地址填到下方。派单/改派时系统会把订单卡片自动发到这些群；也可以对任意订单手动「发接单群」。群消息里的「点击查看订单」按钮会直接打开该订单详情，接单人在群里看到后点开即可接单。" />
      <el-form inline @submit.prevent>
        <el-form-item label="群名称">
          <el-input v-model="robotForm.name" placeholder="如：御风设计接单群" style="width:170px" />
        </el-form-item>
        <el-form-item label="Webhook">
          <el-input v-model="robotForm.url" placeholder="https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=..." style="width:400px" />
        </el-form-item>
        <el-form-item label="加签 Secret">
          <el-input v-model="robotForm.secret" placeholder="可选（开启加签时填）" style="width:200px" />
        </el-form-item>
        <el-form-item>
          <el-button type="success" :loading="robotSaving" @click="addRobot">添加</el-button>
        </el-form-item>
      </el-form>
      <el-table :data="robots" size="small">
        <el-table-column prop="name" label="群名称" width="160" />
        <el-table-column prop="url" label="Webhook" show-overflow-tooltip />
        <el-table-column label="加签" width="80">
          <template #default="{ row }">{{ row.secret ? '已开启' : '未开启' }}</template>
        </el-table-column>
        <el-table-column label="操作" width="160">
          <template #default="{ row, $index }">
            <el-button size="small" link type="primary" @click="testRobot(row)">测试</el-button>
            <el-button size="small" link type="danger" @click="removeRobot($index)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
      <div v-if="!robots.length" style="color:#909399;font-size:13px">还没有配置群机器人，配置后派单会自动发到接单群。</div>
    </el-card>

    <el-card style="margin-top:16px">
      <template #header><b>每日汇总推送</b></template>
      <div class="summary-box">{{ summaryText }}</div>
      <div style="margin-top:8px;color:#909399;font-size:12px">
        每天 18:00（北京时间）自动推送一次给全部管理员；最近一次：{{ lastSent || '尚未推送' }}
      </div>
      <el-button style="margin-top:10px" type="primary" :loading="pushing" @click="pushSummary">立即推送今日汇总</el-button>
    </el-card>

    <el-card style="margin-top:16px">
      <template #header><b>企微消息指令速查</b></template>
      <el-table :data="cmdHelp" size="small">
        <el-table-column prop="cmd" label="指令" width="260" />
        <el-table-column prop="desc" label="说明" />
      </el-table>
    </el-card>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import api from '../api'
import { useAuthStore } from '../store/auth'
import { formatDT } from '../utils/format'

const auth = useAuthStore()
const strategy = ref('least_load')
const status = ref({})
const users = ref([])
const testUserId = ref(null)
const testing = ref(false)
const summaryText = ref('')
const lastSent = ref('')
const pushing = ref(false)
const robots = ref([])
const robotForm = reactive({ name: '', url: '', secret: '' })
const robotSaving = ref(false)
const groupPostOnDispatch = ref(true)
const smsEnabled = ref(false)
const emailVerify = ref(false)
const morningReport = ref(true)
const savingMail = ref(false)
const smtpForm = reactive({ sms_webhook: '', host: '', port: 465, secure: true, user: '', from: '', pass: '' })
const savingPay = ref(false)
const accounts = ref([])
const salaryActual = ref(0)
const savingSalary = ref(false)
const salaryForm = reactive({ cs_count: 2, cs_actual: 0, cs_salary: 4000, finance_count: 1, finance_actual: 0, finance_salary: 5000, owner_salary: 0, other_expenses: [] })
const payForm = reactive({
  provider: 'mock', env: 'sandbox', currency: 'CNY', overseas_rate_percent: 5, callback_url: '',
  wechat: { appid: '', mchid: '', serial: '', apiv3: '' },
  alipay: { appid: '', private_key: '' },
  airwallex: { client_id: '', api_key: '' },
  stripe: { secret: '', publishable: '' },
})
const params = reactive({ max_active_tasks: 5 })
const serviceItems = ref([])
const savingParams = ref(false)
const pricesUpdatedAt = ref('')
const allocation = reactive({ mode: 'ratio', ratioPercent: 30, depositPercent: 30 })
const savingAlloc = ref(false)
const designerPercent = computed(() => Math.round((100 - Number(allocation.ratioPercent || 0)) * 10) / 10)

async function saveAllocation() {
  savingAlloc.value = true
  try {
    const r = await api.put('/settings', {
      allocation: {
        mode: allocation.mode,
        ratio: Number(allocation.ratioPercent || 0) / 100,
        deposit_ratio: Number(allocation.depositPercent || 0) / 100,
      },
    })
    allocation.mode = r.allocation.mode
    allocation.ratioPercent = Math.round(r.allocation.ratio * 1000) / 10
    allocation.depositPercent = Math.round(r.allocation.deposit_ratio * 100)
    ElMessage.success('资金分配已保存，建单/改价/非标报价即时生效')
  } finally {
    savingAlloc.value = false
  }
}

async function saveServiceItems() {
  const r = await api.put('/settings', { service_items: serviceItems.value })
  serviceItems.value = r.service_items || serviceItems.value
  pricesUpdatedAt.value = r.prices_updated_at || ''
  ElMessage.success('价格已保存，客服检索与报价即时生效')
}
const aiForm = reactive({ base_url: 'https://api.deepseek.com', model: 'deepseek-chat', api_key: '' })
const searchForm = reactive({ enabled: false, base_url: '', api_key: '' })
const aiHasKey = ref(false)
const searchHasKey = ref(false)
const savingAi = ref(false)
const testingAI = ref(false)
const testingSearch = ref(false)

async function saveAi() {
  savingAi.value = true
  try {
    const r = await api.put('/settings', {
      ai: { base_url: aiForm.base_url, model: aiForm.model, api_key: aiForm.api_key },
      search: { enabled: searchForm.enabled, base_url: searchForm.base_url, api_key: searchForm.api_key },
    })
    aiHasKey.value = r.ai.has_key
    searchHasKey.value = r.search.has_key
    aiForm.api_key = ''
    searchForm.api_key = ''
    ElMessage.success('AI 配置已保存')
  } finally {
    savingAi.value = false
  }
}

async function testAI() {
  testingAI.value = true
  try {
    const r = await api.post('/kb/test-ai')
    ElMessage.success(`模型可用：${r.reply}`)
  } finally {
    testingAI.value = false
  }
}

async function testSearch() {
  testingSearch.value = true
  try {
    const r = await api.post('/kb/test-search', {})
    ElMessage.success(`联网搜索可用，返回 ${r.count} 条结果`)
  } finally {
    testingSearch.value = false
  }
}

async function saveParams() {
  savingParams.value = true
  try {
    const r = await api.put('/settings', { params: { max_active_tasks: params.max_active_tasks }, sms_enabled: smsEnabled.value, email_verify: emailVerify.value, morning_report: morningReport.value })
    params.max_active_tasks = Number(r.params?.max_active_tasks) || params.max_active_tasks
    ElMessage.success('业务参数已保存')
  } finally {
    savingParams.value = false
  }
}

async function saveMail() {
  savingMail.value = true
  try {
    await api.put('/settings', {
      sms_webhook: smtpForm.sms_webhook,
      smtp: {
        host: smtpForm.host, port: smtpForm.port, secure: smtpForm.secure,
        user: smtpForm.user, from: smtpForm.from, pass: smtpForm.pass || undefined,
      },
    })
    smtpForm.pass = ''
    ElMessage.success('短信/邮件配置已保存')
    loadSettings()
  } finally {
    savingMail.value = false
  }
}

async function savePay() {
  savingPay.value = true
  try {
    await api.put('/settings', {
      payment: {
        provider: payForm.provider,
        env: payForm.env,
        currency: payForm.currency,
        overseas_fee_rate: Math.round(payForm.overseas_rate_percent * 10) / 1000,
        wechat: { ...payForm.wechat },
        alipay: { ...payForm.alipay },
        airwallex: { ...payForm.airwallex },
        stripe: { ...payForm.stripe },
      },
    })
    ElMessage.success('支付配置已保存')
    loadSettings()
  } finally {
    savingPay.value = false
  }
}

async function saveAccounts() {
  await api.put('/settings', { payment_accounts: accounts.value })
  ElMessage.success('收款账户已保存')
  loadSettings()
}

async function saveSalary() {
  savingSalary.value = true
  try {
    await api.put('/settings', { salary: salaryForm })
    ElMessage.success('工资与费用已保存')
    loadSettings()
  } finally {
    savingSalary.value = false
  }
}

async function loadSummary() {
  const s = await api.get('/stats/daily-summary').catch(() => ({ text: '', lastSent: '' }))
  summaryText.value = s.text || ''
  lastSent.value = s.lastSent || ''
}

async function pushSummary() {
  pushing.value = true
  try {
    const r = await api.post('/stats/daily-summary')
    ElMessage.success(`已推送给 ${r.sentTo} 位管理员（绑定企微后才会实际送达）`)
    await loadSummary()
  } finally {
    pushing.value = false
  }
}

const cmdHelp = [
  { cmd: '帮助', desc: '查看指令列表' },
  { cmd: '查单', desc: '查看自己名下的待办订单' },
  { cmd: '查单 DG-261211-PL-001', desc: '查看指定订单详情' },
  { cmd: '抢单', desc: '查看抢单大厅里的任务' },
  { cmd: '接单 DG-261211-PL-001', desc: '接下任务（设计师本人）' },
]

async function saveStrategy(v) {
  await api.put('/settings', { dispatch_strategy: v })
  ElMessage.success('派单策略已更新')
}

async function testPush() {
  if (!testUserId.value) return ElMessage.warning('请选择推送对象')
  testing.value = true
  try {
    const r = await api.post('/wecom/test-push', { user_id: testUserId.value })
    if (r.errcode === 0) ElMessage.success('发送成功，请到企业微信查看')
    else ElMessage.error(`发送失败：${r.errcode} ${r.errmsg}`)
  } finally {
    testing.value = false
  }
}

async function saveRobots() {
  robotSaving.value = true
  try {
    const r = await api.put('/settings', { robots: robots.value, group_post_on_dispatch: groupPostOnDispatch.value })
    robots.value = r.robots || []
    ElMessage.success('群机器人已保存')
  } finally {
    robotSaving.value = false
  }
}

function addRobot() {
  if (!robotForm.url) return ElMessage.warning('请填写 Webhook 地址')
  robots.value.push({ name: robotForm.name || '接单群', url: robotForm.url.trim(), secret: robotForm.secret.trim() })
  Object.assign(robotForm, { name: '', url: '', secret: '' })
  saveRobots()
}

function removeRobot(index) {
  robots.value.splice(index, 1)
  saveRobots()
}

async function testRobot(row) {
  const r = await api.post('/wecom/test-robot', { url: row.url, secret: row.secret }).catch(() => null)
  if (!r) return
  if (r.errcode === 0) ElMessage.success(`已发送到「${row.name}」，请到群里查看`)
  else ElMessage.error(`发送失败：${r.errcode} ${r.errmsg}`)
}

async function saveGroupPost() {
  await saveRobots()
}

async function loadSettings() {
  loadSummary()
  const [s, settings, u] = await Promise.all([
    api.get('/wecom/status'),
    api.get('/settings'),
    api.get('/users').catch(() => ({ users: [] })),
  ])
  status.value = s
  strategy.value = settings.dispatch_strategy
  lastSent.value = settings.last_daily_summary || ''
  robots.value = settings.robots || []
  groupPostOnDispatch.value = settings.group_post_on_dispatch !== false
  smsEnabled.value = Boolean(settings.sms_enabled)
  emailVerify.value = Boolean(settings.email_verify)
  morningReport.value = settings.morning_report !== false
  smtpForm.sms_webhook = settings.sms_webhook || ''
  if (settings.smtp) {
    smtpForm.host = settings.smtp.host || ''
    smtpForm.port = settings.smtp.port || 465
    smtpForm.secure = settings.smtp.secure !== false
    smtpForm.user = settings.smtp.user || ''
    smtpForm.from = settings.smtp.from || ''
    smtpForm.pass = ''
  }
  if (settings.payment) {    const p = settings.payment
    payForm.provider = p.provider || 'mock'
    payForm.env = p.env || 'sandbox'
    payForm.currency = p.currency || 'CNY'
    payForm.overseas_rate_percent = Math.round((p.overseas_fee_rate ?? 0.05) * 1000) / 10
    payForm.callback_url = p.callback_url || ''
    payForm.wechat.appid = p.wechat?.appid || ''
    payForm.wechat.mchid = p.wechat?.mchid || ''
    payForm.wechat.serial = p.wechat?.serial || ''
    payForm.wechat.apiv3 = ''
    payForm.alipay.appid = p.alipay?.appid || ''
    payForm.alipay.private_key = ''
    payForm.airwallex.client_id = p.airwallex?.client_id || ''
    payForm.airwallex.api_key = ''
    payForm.stripe.secret = ''
    payForm.stripe.publishable = p.stripe?.publishable || ''
  }
  accounts.value = (settings.payment_accounts || []).map((a) => ({ ...a }))
  if (settings.salary) {
    Object.assign(salaryForm, settings.salary)
    salaryForm.other_expenses = (settings.salary.other_expenses || []).map((e) => ({ ...e }))
  }
  salaryActual.value = Number(settings.salary_actual_total) || 0
  serviceItems.value = settings.service_items || []
  pricesUpdatedAt.value = settings.prices_updated_at || ''
  if (settings.allocation) {
    allocation.mode = settings.allocation.mode
    allocation.ratioPercent = Math.round(settings.allocation.ratio * 1000) / 10
    allocation.depositPercent = Math.round(settings.allocation.deposit_ratio * 100)
  }
  params.max_active_tasks = Number(settings.params?.max_active_tasks) || 5
  if (settings.ai) {
    aiForm.base_url = settings.ai.base_url || aiForm.base_url
    aiForm.model = settings.ai.model || aiForm.model
    aiHasKey.value = Boolean(settings.ai.has_key)
  }
  if (settings.search) {
    searchForm.enabled = Boolean(settings.search.enabled)
    searchForm.base_url = settings.search.base_url || ''
    searchHasKey.value = Boolean(settings.search.has_key)
  }
  users.value = u.users || []
  const bound = users.value.find((x) => x.wecom_userid)
  if (bound) testUserId.value = bound.id
}

onMounted(loadSettings)
</script>

<style scoped>
.summary-box { background: #f5f7fa; border-radius: 6px; padding: 12px 14px; white-space: pre-line; line-height: 1.7; color: #303133; }
</style>
