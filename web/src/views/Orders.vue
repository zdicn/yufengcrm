<template>
  <div>
    <!-- 筛选栏 -->
    <el-card shadow="never" style="margin-bottom:12px">
      <div style="margin-bottom:10px;display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        <el-check-tag :checked="!filters.status" @change="setStatus('')">全部</el-check-tag>
        <el-check-tag v-for="s in quickStatuses" :key="s" :checked="filters.status === s" @change="setStatus(s)">
          {{ STATUS_MAP[s]?.label }}
        </el-check-tag>
      </div>
      <el-form inline @submit.prevent>
        <el-form-item>
          <el-input v-model="filters.q" placeholder="订单号 / 客户 / 描述" clearable style="width:210px" @keyup.enter="load(1)" />
        </el-form-item>
        <el-form-item>
          <el-select v-model="filters.status" placeholder="状态" clearable style="width:150px">
            <el-option v-for="(v, k) in STATUS_MAP" :key="k" :label="v.label" :value="k" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="(auth.isAdmin || auth.isCs)">
          <el-select v-model="filters.worker_id" placeholder="承接方" clearable filterable style="width:120px">
            <el-option v-for="w in workers" :key="w.id" :label="w.name" :value="w.id" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="(auth.isAdmin || auth.isCs)">
          <el-select v-model="filters.cs_id" placeholder="客服" clearable filterable style="width:110px">
            <el-option v-for="u in csOptions" :key="u.id" :label="u.name" :value="u.id" />
          </el-select>
        </el-form-item>
        <el-form-item>
          <el-date-picker v-model="filters.range" type="daterange" value-format="YYYY-MM-DD"
            start-placeholder="建单开始" end-placeholder="建单结束" style="width:240px" />
        </el-form-item>
        <el-form-item>
          <el-button type="primary" @click="load(1)">查询</el-button>
          <el-button @click="resetFilters">重置</el-button>
          <el-button type="warning" plain @click="exportCsv">导出 CSV</el-button>
          <el-button v-if="(auth.isAdmin || auth.isCs)" type="success" @click="openCreate">＋ 新建订单</el-button>
        </el-form-item>
      </el-form>
    </el-card>

    <!-- 订单列表 -->
    <el-card shadow="never">
      <el-table :data="rows" v-loading="loading" @row-click="openDetail" highlight-current-row>
        <el-table-column prop="order_no" label="订单号" width="170" />
        <el-table-column prop="customer_name" label="客户" width="130" show-overflow-tooltip />
        <el-table-column label="服务项" min-width="130">
          <template #default="{ row }">{{ row.item_name || row.item_code }} × {{ row.qty }}</template>
        </el-table-column>
        <el-table-column label="客户价" width="100">
          <template #default="{ row }">{{ money(row.customer_price) }}</template>
        </el-table-column>
        <el-table-column label="派单价" width="100">
          <template #default="{ row }">{{ money(row.dispatch_price) }}</template>
        </el-table-column>
        <el-table-column v-if="(auth.isAdmin || auth.isCs)" label="毛利" width="90">
          <template #default="{ row }">{{ money(row.margin) }}</template>
        </el-table-column>
        <el-table-column label="状态" width="120">
          <template #default="{ row }">
            <el-tag size="small" :type="isOverdue(row) ? 'danger' : STATUS_MAP[row.status]?.type">
              {{ isOverdue(row) ? '⏰ ' + STATUS_MAP[row.status]?.label : STATUS_MAP[row.status]?.label }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="cs_name" label="客服" width="90">
          <template #default="{ row }">{{ row.cs_name || '-' }}</template>
        </el-table-column>
        <el-table-column prop="worker_name" label="承接方" width="100">
          <template #default="{ row }">{{ row.worker_name || '未接单' }}</template>
        </el-table-column>
        <el-table-column label="交期" width="110">
          <template #default="{ row }">{{ row.due_at ? formatDT(row.due_at).slice(5, 10) : '-' }}</template>
        </el-table-column>
        <el-table-column label="建单时间" width="110">
          <template #default="{ row }">{{ row.created_at ? formatDT(row.created_at).slice(0, 10) : '-' }}</template>
        </el-table-column>
        <el-table-column label="操作" width="150" fixed="right">
          <template #default="{ row }">
            <el-button size="small" link type="primary" @click.stop="openDetail(row)">详情</el-button>
            <el-dropdown trigger="click" @command="(c) => quickAction(c, row)" style="margin-left:8px">
              <el-button size="small" link>更多</el-button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item command="copy">复制订单信息</el-dropdown-item>
                  <el-dropdown-item v-if="row.status === 'pending_confirm' && (auth.isAdmin || auth.isCs)" command="remind">催定金</el-dropdown-item>
                  <el-dropdown-item v-if="row.status === 'queued' && (auth.isAdmin || auth.isCs)" command="group">重发接单群</el-dropdown-item>
                  <el-dropdown-item v-if="auth.isAdmin" command="transfer">转交客服</el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
          </template>
        </el-table-column>
      </el-table>
      <el-pagination style="margin-top:12px;justify-content:flex-end" layout="total, prev, pager, next"
        :total="total" :page-size="pageSize" :current-page="page" @current-change="load" />
    </el-card>

    <!-- 详情抽屉 -->
    <el-drawer v-model="detailVisible" :title="detail?.order?.order_no" size="640px">
      <template v-if="detail">
        <el-descriptions :column="2" border size="small">
          <el-descriptions-item label="服务项">{{ detail.order.item_name }} × {{ detail.order.qty }}</el-descriptions-item>
          <el-descriptions-item label="状态">
            <el-tag size="small" :type="STATUS_MAP[detail.order.status]?.type">{{ STATUS_MAP[detail.order.status]?.label }}</el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="客户">{{ detail.order.customer_name }}</el-descriptions-item>
          <el-descriptions-item label="行业">{{ detail.order.customer_industry || '-' }}</el-descriptions-item>
          <el-descriptions-item label="客户价">{{ money(detail.order.customer_price) }}</el-descriptions-item>
          <el-descriptions-item label="派单价">{{ money(detail.order.dispatch_price) }}</el-descriptions-item>
          <el-descriptions-item label="毛利">{{ money(detail.order.margin) }}</el-descriptions-item>
          <el-descriptions-item label="客服">{{ detail.order.cs_name || '-' }}</el-descriptions-item>
          <el-descriptions-item label="承接方">{{ detail.order.worker_name || '未接单' }}</el-descriptions-item>
          <el-descriptions-item label="交期">{{ formatDT(detail.order.due_at) }}</el-descriptions-item>
          <el-descriptions-item label="加急">{{ detail.order.urgent ? `是（加急费 ¥${detail.order.rush_fee || 0}）` : '否' }}</el-descriptions-item>
          <el-descriptions-item label="建单时间">{{ formatDT(detail.order.created_at) }}</el-descriptions-item>
          <el-descriptions-item label="描述" :span="2">{{ detail.order.description || '-' }}</el-descriptions-item>
        </el-descriptions>
        <div v-if="detail.customerProfile" class="cust-box">
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">
            <b>客户画像</b>
            <el-tag size="small" :type="detail.customerProfile.tier_type">{{ detail.customerProfile.tier }}</el-tag>
            <span style="color:#909399;font-size:12px">累计 {{ detail.customerProfile.stats.order_count }} 单 · ¥{{ detail.customerProfile.stats.total_spent }}</span>
          </div>
          <div class="cust-line">预算：{{ detail.customerProfile.customer.budget_range || '未填' }} ｜ 规模：{{ detail.customerProfile.customer.company_size || '未填' }} ｜ 决策人：{{ detail.customerProfile.customer.decision_maker || '未填' }}</div>
          <div v-if="detail.customerProfile.customer.preferences" class="cust-line">偏好：{{ detail.customerProfile.customer.preferences }}</div>
          <div v-if="detail.customerProfile.customer.pain_points" class="cust-line">痛点：{{ detail.customerProfile.customer.pain_points }}</div>
          <div v-if="detail.customerProfile.customer.contact_time" class="cust-line">联系时段：{{ detail.customerProfile.customer.contact_time }}</div>
          <div v-if="detail.customerProfile.review?.tags" class="cust-line">
            客服标签：<el-tag v-for="t in detail.customerProfile.review.tags.split(',').filter(Boolean)" :key="t" size="small" style="margin-right:4px">{{ t }}</el-tag>
          </div>
          <div v-if="detail.customerProfile.review?.note" class="cust-line" style="color:#c45656">内部备注：{{ detail.customerProfile.review.note }}</div>
        </div>
        <div v-if="allocation" style="font-size:12px;color:#909399;margin-top:6px">
          资金分配：平台 {{ Math.round(allocation.ratio * 100) }}%（{{ allocation.mode === 'ratio' ? '按比例' : '固定毛利' }}）｜ 设计师 {{ Math.round(allocation.designer_ratio * 100) }}%
          ｜ 定金比例 {{ Math.round(allocation.deposit_ratio * 100) }}%
        </div>

        <div class="drawer-actions">
          <el-button size="small" plain @click="copyOrder(detail.order)">复制订单信息</el-button>
          <template v-if="detail.order.status === 'draft' && (auth.isAdmin || auth.isCs)">
            <el-button size="small" type="primary" :disabled="!scopeLocked" @click="doAdvance('pending_confirm')">报价确认</el-button>
            <el-button size="small" plain @click="openQuote">改价</el-button>
            <el-button size="small" plain @click="openLockScope" :disabled="scopeLocked">锁定交付范围</el-button>
            <span v-if="!scopeLocked" style="color:#f56c6c;font-size:12px">未锁定范围不能报价</span>
          </template>
          <template v-if="detail.order.status === 'pending_confirm' && (auth.isAdmin || auth.isCs)">
            <el-button size="small" type="warning" @click="openPay('deposit')">定金确认</el-button>
            <el-button size="small" plain @click="onlinePay('deposit')">在线收定金</el-button>
            <el-button size="small" plain @click="quickAction('remind', detail.order)">催定金</el-button>
          </template>
          <template v-if="detail.order.status === 'queued'">
            <el-button size="small" type="primary" @click="postGroup">发接单群</el-button>
            <el-button v-if="auth.isAdmin" size="small" @click="openAssign">指定承接方</el-button>
          </template>
          <el-button v-if="detail.order.status === 'demo' && canDesignerAct" size="small" type="primary" @click="openSubmit('demo')">交 DEMO</el-button>
          <template v-if="detail.order.status === 'demo_review' && (auth.isAdmin || auth.isCs)">
            <el-button size="small" type="primary" @click="doAdvance('scoping', { customer_confirmed: true })">客户确认继续</el-button>
            <el-button size="small" @click="doAdvance('demo', null, '退回重做')">退回重做</el-button>
            <el-button size="small" @click="doAdvance('queued', null, '换人重派')">换人重派</el-button>
          </template>
          <template v-if="detail.order.status === 'scoping'">
            <el-button v-if="(auth.isAdmin || auth.isCs)" size="small" type="warning" @click="openPay('balance')">登记尾款</el-button>
            <el-button v-if="(auth.isAdmin || auth.isCs)" size="small" plain @click="onlinePay('balance')">在线收尾款</el-button>
            <el-button v-if="(auth.isAdmin || auth.isCs)" size="small" type="primary" @click="doAdvance('producing')">开工（条目+尾款齐）</el-button>
          </template>
          <el-button v-if="detail.order.status === 'producing' && canDesignerAct" size="small" type="primary" @click="openSubmit('final')">交成品</el-button>
          <el-button v-if="detail.order.status === 'aftercare' && (auth.isAdmin || auth.isCs)" size="small" type="success" @click="doAdvance('closed')">关单归档</el-button>
          <el-button v-if="['demo', 'scoping', 'producing'].includes(detail.order.status) && (auth.isAdmin || auth.isCs)" size="small" plain @click="doHold">挂起</el-button>
          <el-button v-if="detail.order.status === 'on_hold' && (auth.isAdmin || auth.isCs)" size="small" plain @click="doResume">恢复</el-button>
          <el-button v-if="canCancel" size="small" type="danger" plain @click="doCancel">取消</el-button>
          <el-button v-if="canDispute" size="small" type="warning" plain @click="openDispute">发起争议</el-button>
          <el-button v-if="detail.order.status === 'disputed' && auth.isAdmin" size="small" type="primary" @click="doResolve">裁定争议</el-button>
          <el-button v-if="canRefund" size="small" type="danger" plain @click="openRefund">登记退款</el-button>
          <el-button size="small" plain @click="openCheck">登记卡点</el-button>
          <el-button v-if="(auth.isAdmin || auth.isCs)" size="small" plain @click="postGroup">发接单群</el-button>
        </div>

        <el-tabs v-model="detailTab" style="margin-top:8px" @tab-change="(n) => localStorage.setItem('crm_detail_tab', n)">
        <el-tab-pane label="范围与变更" name="scope">
        <el-divider content-position="left">
          交付范围
          <el-tag v-if="scopeLocked" size="small" type="success">已锁定 · 客户已确认</el-tag>
          <el-tag v-else size="small" type="warning">未锁定</el-tag>
        </el-divider>
        <el-table :data="detail.scope?.items || []" size="small" empty-text="尚未填写（报价前必须填写并锁定）">
          <el-table-column prop="name" label="交付物" min-width="130" />
          <el-table-column label="数量" width="70">
            <template #default="{ row }">{{ row.qty }}{{ row.unit || '' }}</template>
          </el-table-column>
          <el-table-column prop="spec" label="规格" width="110" />
          <el-table-column prop="format" label="格式" width="90" />
          <el-table-column label="修改" width="60">
            <template #default="{ row }">{{ row.revisions ?? '-' }}</template>
          </el-table-column>
        </el-table>
        <div v-if="detail.order.status === 'draft' && (auth.isAdmin || auth.isCs) && !scopeLocked" style="margin-top:8px;display:flex;gap:8px">
          <el-button size="small" plain @click="openScopeEdit">编辑范围</el-button>
          <el-button size="small" plain @click="openLockScope">客户已确认，锁定范围</el-button>
        </div>
        <div v-else-if="!scopeLocked && (auth.isAdmin || auth.isCs) && ['pending_confirm'].includes(detail.order.status)" style="margin-top:8px">
          <el-button size="small" plain @click="openLockScope">客户已确认，锁定范围</el-button>
        </div>

        <el-divider content-position="left">
          变更单（付款后加量，需补差价）
          <el-button v-if="canChange" size="small" link type="primary" @click="openChange">＋ 新增变更单</el-button>
        </el-divider>
        <el-table :data="detail.changes || []" size="small" empty-text="无变更单（交付范围未变）">
          <el-table-column prop="reason" label="新增内容" min-width="170" />
          <el-table-column label="类型" width="90">
            <template #default="{ row }">{{ { scope: '追加范围', rush: '加急', revision: '超次修改' }[row.kind] || '追加范围' }}</template>
          </el-table-column>
          <el-table-column label="补差价" width="90">
            <template #default="{ row }">{{ money(row.delta_amount) }}</template>
          </el-table-column>
          <el-table-column label="状态" width="80">
            <template #default="{ row }">
              <el-tag size="small" :type="row.status === 'paid' ? 'success' : row.status === 'rejected' ? 'info' : 'warning'">
                {{ { pending: '待付款', paid: '已付款', rejected: '已驳回' }[row.status] }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="170">
            <template #default="{ row }">
              <el-button size="small" link @click="openChangeDetail(row)">明细</el-button>
              <el-button v-if="row.status === 'pending' && (auth.isAdmin || auth.isCs)" size="small" link type="primary" @click="openChangePay(row)">收款</el-button>
              <el-button v-if="row.status === 'pending' && (auth.isAdmin || auth.isCs)" size="small" link type="success" @click="onlinePay('change', row)">在线收款</el-button>
              <el-button v-if="row.status === 'pending' && (auth.isAdmin || auth.isCs)" size="small" link type="danger" @click="rejectChange(row)">驳回</el-button>
            </template>
          </el-table-column>
        </el-table>
        </el-tab-pane>
        <el-tab-pane label="收款与条目" name="money">
        <el-divider content-position="left">收款记录（已收净额 {{ money(detail.refund.net) }}）</el-divider>
        <el-table :data="detail.payments" size="small" empty-text="暂无收款">
          <el-table-column label="类型" width="80">
            <template #default="{ row }">{{ { deposit: '定金', balance: '尾款', refund: '退款' }[row.kind] }}</template>
          </el-table-column>
          <el-table-column label="金额" width="110">
            <template #default="{ row }">{{ money(row.amount) }}</template>
          </el-table-column>
          <el-table-column prop="account" label="收款方式" width="110" />
          <el-table-column label="凭证" width="80">
            <template #default="{ row }"><el-link v-if="row.file_id" type="primary" :href="`/api/files/${row.file_id}`" target="_blank">查看</el-link><span v-else>—</span></template>
          </el-table-column>
          <el-table-column label="时间" width="150">
            <template #default="{ row }">{{ formatDT(row.created_at) }}</template>
          </el-table-column>
        </el-table>

        <el-divider content-position="left">
          需求条目
          <el-button v-if="detail.order.status === 'scoping' && (auth.isAdmin || auth.isCs) && !entriesConfirmed" size="small" link type="primary" @click="saveEntries">保存</el-button>
        </el-divider>
        <el-table :data="detail.entries" size="small" empty-text="暂无条目（定需求阶段录入）">
          <el-table-column label="条目" width="120">
            <template #default="{ row }">
              <el-input v-if="canEditEntries" v-model="row.label" size="small" />
              <span v-else>{{ row.label || row.key }}</span>
            </template>
          </el-table-column>
          <el-table-column label="内容">
            <template #default="{ row }">
              <el-input v-if="canEditEntries" v-model="row.text" size="small" />
              <span v-else>{{ row.text || '—' }}</span>
            </template>
          </el-table-column>
          <el-table-column label="客户确认" width="90">
            <template #default="{ row }">{{ row.conf_customer_at ? '✓' : '—' }}</template>
          </el-table-column>
          <el-table-column label="设计师确认" width="100">
            <template #default="{ row }">{{ row.conf_designer_at ? '✓' : '—' }}</template>
          </el-table-column>
        </el-table>
        <div v-if="detail.order.status === 'scoping'" style="margin-top:8px;display:flex;gap:8px;align-items:center">
          <el-button size="small" @click="addEntry">+ 条目</el-button>
          <el-button v-if="(auth.isAdmin || auth.isCs)" size="small" type="success" plain @click="confirmEntries('customer')">客户确认</el-button>
          <el-button v-if="auth.isWorker || auth.isAdmin || auth.isCs" size="small" type="success" plain @click="confirmEntries('designer')">设计师确认</el-button>
        </div>
        </el-tab-pane>
        <el-tab-pane label="交付记录" name="delivery">
        <el-divider content-position="left">交付记录</el-divider>
        <el-table :data="detail.submissions" size="small" empty-text="暂无提交">
          <el-table-column label="阶段" width="80">
            <template #default="{ row }">{{ row.stage === 'demo' ? 'DEMO' : '成品' }}</template>
          </el-table-column>
          <el-table-column prop="link" label="链接" show-overflow-tooltip />
          <el-table-column prop="note" label="备注" width="120" />
          <el-table-column label="提交人" width="90">
            <template #default="{ row }">{{ row.user_name }}</template>
          </el-table-column>
          <el-table-column label="时间" width="140">
            <template #default="{ row }">{{ formatDT(row.created_at) }}</template>
          </el-table-column>
        </el-table>

        <el-divider content-position="left">卡点记录（共 5 个）</el-divider>
        <el-table :data="detail.checks" size="small" empty-text="暂无卡点">
          <el-table-column prop="checkpoint" label="卡点" width="110" />
          <el-table-column prop="result" label="结果" />
          <el-table-column label="时间" width="140">
            <template #default="{ row }">{{ formatDT(row.created_at) }}</template>
          </el-table-column>
        </el-table>
        </el-tab-pane>
        <el-tab-pane label="时间线" name="timeline">
        <template v-if="detail.disputes.length">
          <el-divider content-position="left">争议记录</el-divider>
          <div v-for="d in detail.disputes" :key="d.id" class="dispute-item">
            <div><b>诉求：</b>{{ d.demand }}</div>
            <div><b>依据：</b>{{ d.basis }}</div>
            <div><b>期望：</b>{{ d.expected }}</div>
            <div style="color:#909399;font-size:12px">{{ d.user_name }} · {{ formatDT(d.created_at) }}{{ d.resolution ? ' · 已裁定：' + d.resolution : '' }}</div>
          </div>
        </template>

        <el-divider content-position="left">流程时间线</el-divider>
        <el-timeline>
          <el-timeline-item v-for="e in detail.events" :key="e.id" :timestamp="formatDT(e.created_at)"
            :type="e.to_status === 'closed' ? 'success' : ['cancelled', 'refunded', 'disputed'].includes(e.to_status) ? 'danger' : 'primary'">
            <b>{{ e.action }}</b>
            <span v-if="e.from_status && e.to_status && e.from_status !== e.to_status">
              （{{ STATUS_MAP[e.from_status]?.label }} → {{ STATUS_MAP[e.to_status]?.label }}）
            </span>
            <div v-if="e.note" style="color:#606266;font-size:13px">{{ e.note }}</div>
            <div style="font-size:12px;color:#c0c4cc">操作人：{{ e.actor_name || '系统' }}</div>
          </el-timeline-item>
        </el-timeline>
        </el-tab-pane>
        </el-tabs>
      </template>
    </el-drawer>

    <!-- 转交客服 -->
    <el-dialog v-model="transferVisible" title="转交客服" width="400px">
      <el-select v-model="transferCs" placeholder="选择客服" style="width:100%">
        <el-option v-for="u in csUsers" :key="u.id" :label="u.name" :value="u.id" />
      </el-select>
      <template #footer>
        <el-button @click="transferVisible = false">取消</el-button>
        <el-button type="primary" @click="submitTransfer">确认转交</el-button>
      </template>
    </el-dialog>

    <!-- 新建订单 -->
    <el-dialog v-model="createVisible" title="新建订单（报价前必须量化交付范围）" width="760px">
      <el-form label-width="90px">
        <el-form-item label="客户" required>
          <el-select v-model="form.customer_id" filterable remote :remote-method="searchCustomers" placeholder="输入客户名称搜索" style="width:100%">
            <el-option v-for="c in customerOptions" :key="c.id" :label="c.name + (c.company ? '（' + c.company + '）' : '')" :value="c.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="服务项" required>
          <el-select v-model="form.item_code" style="width:100%" @change="onItemChange">
            <el-option v-for="it in serviceItems" :key="it.code" :label="`${it.name}（基准价 ${it.base_price}，毛利 ${it.default_margin}）`" :value="it.code" />
          </el-select>
        </el-form-item>
        <el-form-item label="数量">
          <el-input-number v-model="form.qty" :min="1" @change="onItemChange" />
        </el-form-item>
        <el-form-item label="客户价">
          <el-input-number v-model="form.customer_price" :min="0" :precision="2" style="width:100%" />
        </el-form-item>
        <el-form-item label="毛利">
          <el-input-number v-model="form.margin" :min="0" :precision="2" style="width:100%" />
        </el-form-item>
        <el-form-item label="交期">
          <el-date-picker v-model="form.due_at" type="datetime" value-format="YYYY-MM-DDTHH:mm:ss" placeholder="期望交付时间" style="width:100%" />
        </el-form-item>
        <el-form-item label="加急">
          <el-checkbox v-model="form.urgent" @change="onUrgentChange">加急（客户价 +30%，初稿 12 小时，派单卡标【加急】）</el-checkbox>
        </el-form-item>
        <el-form-item v-if="form.urgent" label="加急费">
          <el-input-number v-model="form.rush_fee" :min="0" :precision="2" style="width:100%" />
        </el-form-item>
        <el-form-item label="指派设计师">
          <el-select v-model="form.worker_id" clearable filterable placeholder="不选=付定金后群内派单" style="width:100%">
            <el-option v-for="w in workers" :key="w.id" :label="`${w.name}（在手 ${w.active_orders} 单${w.match_count ? ' · 匹配 ' + w.match_count : ''}${w.online_now ? ' · 在线' : ' · 离线'}）`" :value="w.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="描述">
          <el-input v-model="form.description" type="textarea" :rows="2" placeholder="需求说明（派单卡会带上）" />
        </el-form-item>
        <el-form-item label="交付范围" required>
          <div style="width:100%">
            <div v-for="(s, i) in form.scope" :key="i" class="scope-row">
              <el-input v-model="s.name" placeholder="交付物（如：主图设计）" style="width:168px" />
              <el-input-number v-model="s.qty" :min="1" style="width:86px" />
              <el-input v-model="s.unit" placeholder="单位" style="width:72px" />
              <el-input v-model="s.spec" placeholder="规格/尺寸" style="width:118px" />
              <el-input v-model="s.format" placeholder="格式" style="width:92px" />
              <el-input-number v-model="s.revisions" :min="0" style="width:86px" />
              <el-button link type="danger" @click="form.scope.splice(i, 1)">删</el-button>
            </div>
            <el-button size="small" @click="form.scope.push({ name: '', qty: 1, unit: '张', spec: '', format: 'PSD/JPG', revisions: 1 })">+ 添加交付物</el-button>
            <div style="font-size:12px;color:#909399;margin-top:4px">必须量化：交付物 / 数量 / 规格 / 格式 / 修改次数。客户确认锁定后才能报价，付款后加量走变更单。</div>
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="createVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitCreate">创建</el-button>
      </template>
    </el-dialog>

    <!-- 改价 -->
    <el-dialog v-model="quoteVisible" title="改价" width="420px">
      <el-form label-width="80px">
        <el-form-item label="客户价"><el-input-number v-model="quoteForm.customer_price" :min="0" :precision="2" style="width:100%" /></el-form-item>
        <el-form-item label="毛利"><el-input-number v-model="quoteForm.margin" :min="0" :precision="2" style="width:100%" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="quoteVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitQuote">保存</el-button>
      </template>
    </el-dialog>

    <!-- 编辑交付范围 -->
    <el-dialog v-model="scopeEditVisible" title="编辑交付范围（报价前）" width="720px">
      <div v-for="(s, i) in scopeEditForm.items" :key="i" class="scope-row">
        <el-input v-model="s.name" placeholder="交付物（如：主图设计）" style="width:160px" />
        <el-input-number v-model="s.qty" :min="1" style="width:84px" />
        <el-input v-model="s.unit" placeholder="单位" style="width:70px" />
        <el-input v-model="s.spec" placeholder="规格/尺寸" style="width:110px" />
        <el-input v-model="s.format" placeholder="格式" style="width:86px" />
        <el-input-number v-model="s.revisions" :min="0" style="width:84px" />
        <el-button link type="danger" @click="scopeEditForm.items.splice(i, 1)">删</el-button>
      </div>
      <el-button size="small" @click="scopeEditForm.items.push({ name: '', qty: 1, unit: '张', spec: '', format: 'PSD/JPG', revisions: 1 })">+ 添加交付物</el-button>
      <template #footer>
        <el-button @click="scopeEditVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitScopeEdit">保存范围</el-button>
      </template>
    </el-dialog>

    <!-- 锁定交付范围 -->
    <el-dialog v-model="lockVisible" title="锁定交付范围（客户已确认）" width="480px">
      <el-form label-width="90px">
        <el-form-item label="确认方式">
          <el-input v-model="lockForm.note" type="textarea" :rows="2" placeholder="如：微信文字确认 / 客户签字单 / 会议确认" />
        </el-form-item>
        <el-form-item label="确认截图">
          <input type="file" accept="image/*" @change="onLockFile" />
          <div v-if="lockForm.fileName" style="font-size:12px;color:#909399">已选择：{{ lockForm.fileName }}</div>
          <div style="font-size:12px;color:#909399">建议上传聊天截图留证，防止事后扯皮</div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="lockVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitLockScope">确认锁定</el-button>
      </template>
    </el-dialog>

    <!-- 新增变更单 -->
    <el-dialog v-model="changeVisible" title="新增变更单（费用构成 + 依据）" width="900px">
      <el-form label-width="90px">
        <el-form-item label="新增内容" required>
          <el-input v-model="changeForm.reason" type="textarea" :rows="2" placeholder="如：由 1 个文件改为全部 20 个文件" />
        </el-form-item>
        <el-form-item label="类型">
          <el-select v-model="changeForm.kind" style="width:100%">
            <el-option label="追加范围（顺延交期）" value="scope" />
            <el-option label="加急（加急费，提前交期）" value="rush" />
            <el-option label="超次修改（按次收费）" value="revision" />
          </el-select>
        </el-form-item>
        <el-form-item label="交期调整">
          <el-input-number v-model="changeForm.due_shift_hours" :min="-240" :max="240" style="width:100%" />
          <div style="font-size:12px;color:#909399">正数顺延，负数提前（加急常用 -24 小时）</div>
        </el-form-item>
        <el-form-item label="费用构成" required>
          <div style="width:100%">
            <div v-for="(it, i) in changeForm.items" :key="i" class="scope-row">
              <el-select v-model="it.category" style="width:118px" @change="onCostCatChange(it)">
                <el-option v-for="c in COST_CATS" :key="c" :label="c" :value="c" />
              </el-select>
              <el-input v-model="it.name" placeholder="说明" style="width:140px" />
              <el-input-number v-model="it.amount" :min="0" :precision="2" style="width:100px" />
              <el-input v-model="it.basis" placeholder="依据/由头（必填）" style="width:200px" />
              <el-checkbox v-model="it.pass_through">代收代付</el-checkbox>
              <el-button link type="danger" @click="changeForm.items.splice(i, 1)">删</el-button>
            </div>
            <el-button size="small" @click="changeForm.items.push({ category: '设计追加', name: '', amount: 0, basis: '', pass_through: false })">+ 费用项</el-button>
            <div style="font-size:12px;color:#909399;margin-top:4px">
              设计追加 / 加急 / 超次修改 计入设计师分成；打样 / 印刷加工 / 外地运费 为代收代付，不计平台毛利。每项必须写依据（运费单号、加工报价、报价对比）。
            </div>
            <div style="margin-top:6px">合计 <b>¥{{ changeTotal }}</b>（其中代收代付 ¥{{ changePassTotal }}）</div>
          </div>
        </el-form-item>
        <el-form-item label="费用凭证">
          <input type="file" accept="image/*,.pdf" @change="onChangeEvidence" />
          <div v-if="changeForm.evidenceName" style="font-size:12px;color:#909399">已选择：{{ changeForm.evidenceName }}</div>
          <div style="font-size:12px;color:#909399">运费单 / 加工报价 / 打样单，供审计核对</div>
        </el-form-item>
        <el-form-item label="备注"><el-input v-model="changeForm.note" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="changeVisible = false">取消</el-button>
        <el-button type="warning" :loading="submitting" @click="submitChange">生成变更单</el-button>
      </template>
    </el-dialog>

    <!-- 变更单明细 -->
    <el-dialog v-model="changeDetailVisible" title="变更单明细" width="720px">
      <div v-if="changeDetailRow">
        <el-descriptions :column="2" border size="small">
          <el-descriptions-item label="新增内容" :span="2">{{ changeDetailRow.reason }}</el-descriptions-item>
          <el-descriptions-item label="补差价">¥{{ changeDetailRow.delta_amount }}</el-descriptions-item>
          <el-descriptions-item label="其中代收代付">¥{{ changeDetailRow.pass_through_amount || 0 }}</el-descriptions-item>
          <el-descriptions-item label="类型">{{ { scope: '追加范围', rush: '加急', revision: '超次修改' }[changeDetailRow.kind] || '追加范围' }}</el-descriptions-item>
          <el-descriptions-item label="状态">{{ { pending: '待付款', paid: '已付款', rejected: '已驳回' }[changeDetailRow.status] }}</el-descriptions-item>
          <el-descriptions-item label="费用凭证">
            <el-link v-if="changeDetailRow.evidence_file_id" type="primary" :href="`/api/files/${changeDetailRow.evidence_file_id}`" target="_blank">查看</el-link>
            <span v-else>—</span>
          </el-descriptions-item>
          <el-descriptions-item label="收款凭证">
            <el-link v-if="changeDetailRow.payment_file_id" type="primary" :href="`/api/files/${changeDetailRow.payment_file_id}`" target="_blank">查看</el-link>
            <span v-else>—</span>
          </el-descriptions-item>
        </el-descriptions>
        <el-table :data="changeDetailItems" size="small" style="margin-top:10px">
          <el-table-column prop="category" label="类目" width="100" />
          <el-table-column prop="name" label="说明" />
          <el-table-column label="金额" width="90"><template #default="{ row }">¥{{ row.amount }}</template></el-table-column>
          <el-table-column prop="basis" label="依据/由头" min-width="160" />
          <el-table-column label="代收代付" width="90"><template #default="{ row }">{{ row.pass_through ? '是' : '否' }}</template></el-table-column>
        </el-table>
      </div>
    </el-dialog>

    <!-- 变更单收款 -->
    <el-dialog v-model="changePayVisible" title="变更单收款" width="480px">
      <el-form label-width="90px">
        <el-form-item label="补差价">{{ money(changePayForm.delta) }}</el-form-item>
        <el-form-item label="实收金额" required>
          <el-input-number v-model="changePayForm.amount" :min="0" :precision="2" style="width:100%" />
        </el-form-item>
        <el-form-item label="收款方式">
          <el-select v-model="changePayForm.account" filterable allow-create placeholder="选择收款账户" style="width:100%">
            <el-option v-for="a in payAccounts.filter((x) => x.enabled)" :key="a.name" :label="a.detail ? `${a.name}（${a.detail}）` : a.name" :value="a.name" />
          </el-select>
        </el-form-item>
        <el-form-item label="凭证截图" required>
          <input type="file" accept="image/*" @change="onChangePayFile" />
          <div v-if="changePayForm.fileName" style="font-size:12px;color:#909399">已选择：{{ changePayForm.fileName }}</div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="changePayVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitChangePay">确认收款</el-button>
      </template>
    </el-dialog>

    <!-- 定金 / 尾款 -->
    <el-dialog v-model="payVisible" :title="payKind === 'deposit' ? '定金确认（发单）' : '登记尾款'" width="480px">
      <el-form label-width="90px">
        <el-form-item label="金额" required>
          <el-input-number v-model="payForm.amount" :min="0" :precision="2" style="width:100%" />
        </el-form-item>
        <el-form-item label="收款方式">
          <el-select v-model="payForm.account" filterable allow-create placeholder="选择收款账户" style="width:100%">
            <el-option v-for="a in payAccounts.filter((x) => x.enabled)" :key="a.name" :label="a.detail ? `${a.name}（${a.detail}）` : a.name" :value="a.name" />
          </el-select>
        </el-form-item>
        <el-form-item label="凭证截图" required>
          <input type="file" accept="image/*" @change="onVoucherChange" />
          <div v-if="payForm.fileName" style="font-size:12px;color:#909399">已选择：{{ payForm.fileName }}</div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="payVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitPay">确认</el-button>
      </template>
    </el-dialog>

    <!-- 交 DEMO / 交成品 -->
    <el-dialog v-model="submitVisible" :title="submitStage === 'demo' ? '交 DEMO' : '交成品'" width="480px">
      <el-form label-width="70px">
        <el-form-item label="链接"><el-input v-model="submitForm.link" placeholder="作品链接 / 网盘地址" /></el-form-item>
        <el-form-item label="备注"><el-input v-model="submitForm.note" type="textarea" :rows="2" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="submitVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitWork">提交</el-button>
      </template>
    </el-dialog>

    <!-- 争议 -->
    <el-dialog v-model="disputeVisible" title="发起争议" width="520px">
      <el-form label-width="90px">
        <el-form-item label="诉求" required><el-input v-model="disputeForm.demand" placeholder="如：要求重做" /></el-form-item>
        <el-form-item label="依据" required><el-input v-model="disputeForm.basis" placeholder="如：需求条目 style" /></el-form-item>
        <el-form-item label="期望结果" required><el-input v-model="disputeForm.expected" placeholder="如：换人重派" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="disputeVisible = false">取消</el-button>
        <el-button type="warning" :loading="submitting" @click="submitDispute">提交</el-button>
      </template>
    </el-dialog>

    <!-- 退款 -->
    <el-dialog v-model="refundVisible" title="登记退款" width="520px">
      <el-form label-width="110px">
        <el-form-item label="退款金额" required><el-input-number v-model="refundForm.amount" :min="0" :precision="2" style="width:100%" /></el-form-item>
        <el-form-item label="退款原因" required><el-input v-model="refundForm.reason" /></el-form-item>
        <el-form-item label="凭证截图" required>
          <input type="file" accept="image/*" @change="onRefundVoucherChange" />
          <div v-if="refundForm.fileName" style="font-size:12px;color:#909399">已选择：{{ refundForm.fileName }}</div>
        </el-form-item>
        <el-form-item label="登录密码" required>
          <el-input v-model="refundForm.confirm_password" type="password" show-password placeholder="二次确认：输入登录密码" />
        </el-form-item>
        <el-form-item label="超比例确认">
          <el-checkbox v-model="refundForm.allow_over_ratio">我已确认，允许超过分档上限</el-checkbox>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="refundVisible = false">取消</el-button>
        <el-button type="danger" :loading="submitting" @click="submitRefund">提交</el-button>
      </template>
    </el-dialog>

    <!-- 卡点 -->
    <el-dialog v-model="checkVisible" title="登记卡点" width="420px">
      <el-form label-width="80px">
        <el-form-item label="卡点">
          <el-select v-model="checkForm.checkpoint" style="width:100%">
            <el-option v-for="c in CHECKPOINTS" :key="c" :label="c" :value="c" />
          </el-select>
        </el-form-item>
        <el-form-item label="结果"><el-input v-model="checkForm.result" placeholder="如：已到账 9000" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="checkVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitCheck">保存</el-button>
      </template>
    </el-dialog>

    <!-- 指定承接方 -->
    <el-dialog v-model="assignVisible" title="指定承接方" width="420px">
      <el-select v-model="assignWorker" placeholder="选择设计师" style="width:100%">
        <el-option v-for="w in workers" :key="w.id" :label="`${w.name}（在手 ${w.active_orders} 单${w.match_count ? ' · 匹配 ' + w.match_count : ''}${w.online_now ? ' · 在线' : ' · 离线'}）`" :value="w.id" />
      </el-select>
      <template #footer>
        <el-button @click="assignVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitAssign">确定</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import api from '../api'
import { askPassword } from '../utils/confirm'
import { useAuthStore } from '../store/auth'
import { formatDT, money, STATUS_MAP, CHECKPOINTS } from '../utils/format'

const auth = useAuthStore()
const route = useRoute()

const rows = ref([])
const total = ref(0)
const page = ref(1)
const pageSize = 20
const loading = ref(false)
const submitting = ref(false)
const filters = reactive({ q: '', status: '', worker_id: null, cs_id: null, range: null })
const quickStatuses = ['pending_confirm', 'queued', 'demo', 'demo_review', 'scoping', 'producing']

function setStatus(s) {
  filters.status = s
  load(1)
}
const workers = ref([])
const csOptions = ref([])
const serviceItems = ref([])
const allocation = ref(null)
const customerOptions = ref([])

const detailVisible = ref(false)
const detail = ref(null)
const detailTab = ref('scope')
const transferVisible = ref(false)
const transferOrder = ref(null)
const transferCs = ref(null)
const csUsers = ref([])
const createVisible = ref(false)
const quoteVisible = ref(false)
const payVisible = ref(false)
const submitVisible = ref(false)
const disputeVisible = ref(false)
const refundVisible = ref(false)
const checkVisible = ref(false)
const assignVisible = ref(false)
const payKind = ref('deposit')
const submitStage = ref('demo')
const assignWorker = ref(null)
const payForm = reactive({ amount: 0, account: '', file: null, fileName: '', fileId: null })
const payAccounts = ref([])
const quoteForm = reactive({ customer_price: 0, margin: 0 })
const submitForm = reactive({ link: '', note: '' })
const disputeForm = reactive({ demand: '', basis: '', expected: '' })
const refundForm = reactive({ amount: 0, reason: '', file: null, fileName: '', allow_over_ratio: false, confirm_password: '' })
const checkForm = reactive({ checkpoint: '定金确认', result: '' })
const lockVisible = ref(false)
const scopeEditVisible = ref(false)
const scopeEditForm = reactive({ items: [] })
const changeVisible = ref(false)
const changeDetailVisible = ref(false)
const changeDetailRow = ref(null)
const changeDetailItems = ref([])
const changePayVisible = ref(false)
const lockForm = reactive({ note: '', file: null, fileName: '' })
const changeForm = reactive({ reason: '', delta_amount: 0, note: '', kind: 'scope', due_shift_hours: 0, items: [], evidenceFile: null, evidenceName: '' })
const COST_CATS = ['设计追加', '加急', '超次修改', '打样', '印刷加工', '外地运费', '其他']
const changeTotal = computed(() => Number((changeForm.items || []).reduce((s, it) => s + (Number(it.amount) || 0), 0).toFixed(2)))
const changePassTotal = computed(() => Number((changeForm.items || []).filter((it) => it.pass_through).reduce((s, it) => s + (Number(it.amount) || 0), 0).toFixed(2)))
const changePayForm = reactive({ changeId: null, delta: 0, amount: 0, account: '', file: null, fileName: '' })
const form = reactive({ customer_id: null, item_code: '', qty: 1, customer_price: 0, margin: 0, due_at: null, description: '', scope: [], urgent: false, rush_fee: 0, worker_id: null })

const scopeLocked = computed(() => Boolean(detail.value?.scope?.locked_at))
const canChange = computed(() => (auth.isAdmin || auth.isCs) && detail.value && ['queued', 'demo', 'demo_review', 'scoping', 'producing', 'on_hold'].includes(detail.value.order.status))

const canDesignerAct = computed(() => !detail.value?.order?.worker_id || detail.value.order.worker_id === auth.user?.id || auth.isAdmin || auth.isCs)
const canCancel = computed(() => (auth.isAdmin || auth.isCs) && detail.value && ['pending_confirm', 'queued', 'demo', 'demo_review', 'scoping', 'producing', 'aftercare', 'on_hold'].includes(detail.value.order.status))
const canDispute = computed(() => detail.value && ['demo_review', 'scoping', 'producing', 'aftercare'].includes(detail.value.order.status)
  && (auth.isCs || auth.isAdmin || (auth.isWorker && detail.value.order.worker_id === auth.user?.id)))
const canRefund = computed(() => (auth.isAdmin || auth.isCs) && ['cancelled', 'refunded'].includes(detail.value?.order?.status))
const canEditEntries = computed(() => detail.value?.order?.status === 'scoping' && (auth.isAdmin || auth.isCs) && !entriesConfirmed.value)
const entriesConfirmed = computed(() => (detail.value?.entries || []).some((e) => e.conf_customer_at || e.conf_designer_at))

function isOverdue(row) {
  return ['demo', 'scoping', 'producing'].includes(row.status) && row.due_at && new Date(row.due_at) < new Date()
}

function queryParams() {
  const params = {}
  for (const [k, v] of Object.entries(filters)) {
    if (k === 'range') continue
    if (v !== '' && v != null) params[k] = v
  }
  if (filters.range?.length === 2) {
    params.from = filters.range[0] + ' 00:00:00'
    params.to = filters.range[1] + ' 23:59:59'
  }
  return params
}

async function load(p = page.value) {
  page.value = p
  loading.value = true
  try {
    const data = await api.get('/orders', { params: { page: p, pageSize, ...queryParams() } })
    rows.value = data.orders
    total.value = data.total
  } finally {
    loading.value = false
  }
}

function resetFilters() {
  Object.assign(filters, { q: '', status: '', worker_id: null, cs_id: null, range: null })
  load(1)
}

async function openDetail(row) {
  const data = await api.get(`/orders/${row.id}`)
  detail.value = data
  detailTab.value = localStorage.getItem('crm_detail_tab') || 'scope'
  detailVisible.value = true
  loadCustomerProfile(data.order.customer_id)
}

function copyText(text) {
  navigator.clipboard.writeText(text).then(() => ElMessage.success('已复制')).catch(() => ElMessage.warning('复制失败，请手动选择'))
}

function copyOrder(row) {
  copyText(`订单：${row.order_no}
客户：${row.customer_name}
服务：${row.item_name || row.item_code} × ${row.qty}
金额：¥${row.customer_price}
交期：${row.due_at ? formatDT(row.due_at) : '未定'}
状态：${STATUS_MAP[row.status]?.label || row.status}`)
}

function copyReminder(row) {
  copyText(`【御风设计】${row.customer_name}您好，订单 ${row.order_no}（${row.item_name || row.item_code} × ${row.qty}）待支付定金 ¥${row.customer_price}，付款后立即安排设计，谢谢！`)
}

async function quickAction(cmd, row) {
  if (cmd === 'copy') return copyOrder(row)
  if (cmd === 'remind') {
    const r = await api.post(`/orders/${row.id}/remind-deposit`).catch(() => null)
    if (!r) return
    ElMessageBox.alert(r.text + (r.wecomConfigured ? '\n\n已通过企微推送给客服。' : '\n\n企微未配置，已写入站内提醒；可先复制文案手动发送。'),
      '催定金', { confirmButtonText: '复制文案', cancelButtonText: '关闭', showCancelButton: true })
      .then(() => copyText(r.text)).catch(() => {})
    return
  }
  if (cmd === 'group') {
    const r = await api.post(`/orders/${row.id}/group-post`).catch(() => null)
    if (!r) return
    const lines = (r.results || []).map((x) => `${x.name}：${x.ok ? '成功' : '失败 ' + (x.errmsg || '')}`).join('\n')
    if (!r.results || !r.results.length) ElMessageBox.alert('未配置群机器人，请先到系统设置配置', '发送结果')
    else ElMessageBox.alert(lines, '发送结果')
    load()
    return
  }
  if (cmd === 'transfer') {
    transferOrder.value = row
    transferVisible.value = true
    transferCs.value = null
    const data = await api.get('/orders/meta/cs').catch(() => ({ users: [] }))
    csUsers.value = data.users || []
  }
}

async function submitTransfer() {
  if (!transferCs.value) return ElMessage.warning('请选择客服')
  await api.post(`/orders/${transferOrder.value.id}/transfer-cs`, { cs_id: transferCs.value })
  ElMessage.success('已转交')
  transferVisible.value = false
  load()
}

async function loadCustomerProfile(customerId) {
  if (!customerId) return
  const p = await api.get(`/customers/${customerId}`).catch(() => null)
  if (p && detail.value) detail.value.customerProfile = p
}

async function refreshDetail() {
  if (!detail.value) return
  const data = await api.get(`/orders/${detail.value.order.id}`)
  detail.value = data
  loadCustomerProfile(data.order.customer_id)
  load()
}

function openCreate() {
  Object.assign(form, {
    customer_id: null, item_code: '', qty: 1, customer_price: 0, margin: 0, due_at: null, description: '',
    scope: [{ name: '', qty: 1, unit: '张', spec: '', format: 'PSD/JPG', revisions: 1 }], urgent: false, rush_fee: 0, worker_id: null,
  })
  searchCustomers('')
  createVisible.value = true
}

function onUrgentChange(v) {
  form.rush_fee = v ? Number((form.customer_price * 0.3).toFixed(2)) : 0
}

function onItemChange() {
  const it = serviceItems.value.find((x) => x.code === form.item_code)
  if (!it) return
  form.customer_price = Number((it.base_price * form.qty).toFixed(2))
  form.margin = Number((it.default_margin * form.qty).toFixed(2))
  if (form.urgent) form.rush_fee = Number((form.customer_price * 0.3).toFixed(2))
  loadWorkers(form.item_code)
}

async function loadWorkers(itemCode) {
  const params = itemCode ? { item_code: itemCode } : {}
  const data = await api.get('/orders/meta/workers', { params }).catch(() => ({ workers: [] }))
  workers.value = data.workers || []
}

async function searchCustomers(q) {
  const data = await api.get('/customers', { params: { q } }).catch(() => ({ customers: [] }))
  customerOptions.value = data.customers
}

async function submitCreate() {
  if (!form.customer_id || !form.item_code) return ElMessage.warning('请选择客户和服务项')
  if (form.margin >= form.customer_price) return ElMessage.warning('毛利不能大于等于客户价')
  const scope = (form.scope || []).filter((s) => s.name && s.name.trim())
  if (!scope.length) return ElMessage.warning('请填写交付范围：做什么、做多少')
  if (scope.length !== (form.scope || []).length) return ElMessage.warning('交付物名称不能为空')
  submitting.value = true
  try {
    const data = await api.post('/orders', { ...form, scope })
    ElMessage.success(`订单 ${data.order.order_no} 已创建（草稿），客户确认范围后锁定再报价`)
    createVisible.value = false
    load(1)
  } finally {
    submitting.value = false
  }
}

function openQuote() {
  quoteForm.customer_price = detail.value.order.customer_price
  quoteForm.margin = detail.value.order.margin
  quoteVisible.value = true
}

async function submitQuote() {
  const pwd = await askPassword('修改报价会影响收款金额，请输入登录密码确认')
  if (!pwd) return
  submitting.value = true
  try {
    await api.put(`/orders/${detail.value.order.id}/quote`, { ...quoteForm, confirm_password: pwd })
    ElMessage.success('已改价')
    quoteVisible.value = false
    refreshDetail()
  } finally {
    submitting.value = false
  }
}

async function doAdvance(to, meta, label) {
  submitting.value = true
  try {
    await api.post(`/orders/${detail.value.order.id}/advance`, { to, meta })
    ElMessage.success(label || '已推进')
    refreshDetail()
  } finally {
    submitting.value = false
  }
}

async function onlinePay(kind, changeRow) {
  let amount = 0
  if (kind === 'deposit' && allocation.value) {
    amount = Math.round(detail.value.order.customer_price * allocation.value.deposit_ratio * 100) / 100
  } else if (kind === 'balance') {
    amount = Math.max(0, Math.round((detail.value.order.customer_price - (detail.value.refund?.net || 0)) * 100) / 100)
  } else if (kind === 'change' && changeRow) {
    amount = Number(changeRow.delta_amount) || 0
  }
  const { value } = await ElMessageBox.prompt('收款金额（元）', '在线收款', {
    inputValue: String(amount), inputPattern: /^\d+(\.\d{1,2})?$/, inputErrorMessage: '请输入正确金额',
  }).catch(() => ({}))
  if (value === undefined) return
  const body = { order_id: detail.value.order.id, kind, amount: Number(value) }
  if (kind === 'change') body.change_id = changeRow.id
  const data = await api.post('/payments', body)
  try {
    await navigator.clipboard.writeText(data.url)
    ElMessage.success('支付链接已复制：' + data.url)
  } catch {
    ElMessageBox.alert(data.url, '支付链接（复制发给客户）')
  }
}

function openPay(kind) {
  payKind.value = kind
  let amount = 0
  if (kind === 'deposit' && allocation.value) {
    amount = Math.round(detail.value.order.customer_price * allocation.value.deposit_ratio * 100) / 100
  } else if (kind === 'balance') {
    const paid = (detail.value.payments || [])
      .filter((p) => p.kind === 'deposit')
      .reduce((s, p) => s + p.amount, 0)
    amount = Math.round((detail.value.order.customer_price - paid) * 100) / 100
  }
  payForm.amount = Math.max(0, amount)
  payForm.account = (payAccounts.value.find((a) => a.enabled) || {}).name || ''
  payForm.file = null
  payForm.fileName = ''
  payForm.fileId = null
  payVisible.value = true
}

function onVoucherChange(e) {
  const f = e.target.files[0]
  payForm.file = f || null
  payForm.fileName = f ? f.name : ''
}

function fileToBase64(file) {
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.readAsDataURL(file)
  })
}

async function submitPay() {
  if (!(payForm.amount > 0)) return ElMessage.warning('请输入金额')
  if (!payForm.file) return ElMessage.warning('请上传凭证截图')
  submitting.value = true
  try {
    const data = await fileToBase64(payForm.file)
    const file = await api.post('/files', { name: payForm.file.name, mime: payForm.file.type, data })
    await api.post(`/orders/${detail.value.order.id}/${payKind.value}`, {
      amount: payForm.amount, account: payForm.account, file_id: file.file_id,
    })
    ElMessage.success(payKind.value === 'deposit' ? '定金已确认，订单已发单' : '尾款已登记')
    payVisible.value = false
    refreshDetail()
  } finally {
    submitting.value = false
  }
}

function openScopeEdit() {
  const items = (detail.value?.scope?.items || []).map((s) => ({ name: s.name, qty: s.qty, unit: s.unit || '', spec: s.spec || '', format: s.format || '', revisions: s.revisions ?? 1 }))
  scopeEditForm.items = items.length ? items : [{ name: '', qty: 1, unit: '张', spec: '', format: 'PSD/JPG', revisions: 1 }]
  scopeEditVisible.value = true
}

async function submitScopeEdit() {
  const items = scopeEditForm.items.filter((s) => s.name && s.name.trim())
  if (!items.length) return ElMessage.warning('至少填写一项交付物')
  submitting.value = true
  try {
    await api.put(`/orders/${detail.value.order.id}/scope`, { items })
    ElMessage.success('交付范围已保存，请让客户确认后锁定')
    scopeEditVisible.value = false
    refreshDetail()
  } finally {
    submitting.value = false
  }
}

function openLockScope() {
  if (scopeLocked.value) return ElMessage.info('交付范围已锁定')
  lockForm.note = ''
  lockForm.file = null
  lockForm.fileName = ''
  lockVisible.value = true
}

function onLockFile(e) {
  const f = e.target.files[0]
  lockForm.file = f || null
  lockForm.fileName = f ? f.name : ''
}

async function submitLockScope() {
  const items = detail.value?.scope?.items || []
  if (!items.length) return ElMessage.warning('请先填写交付范围')
  submitting.value = true
  try {
    let fileId = null
    if (lockForm.file) {
      const data = await fileToBase64(lockForm.file)
      const file = await api.post('/files', { name: lockForm.file.name, mime: lockForm.file.type, data })
      fileId = file.file_id
    }
    await api.post(`/orders/${detail.value.order.id}/scope/lock`, { note: lockForm.note, file_id: fileId })
    ElMessage.success('交付范围已锁定，现在可以报价')
    lockVisible.value = false
    refreshDetail()
  } finally {
    submitting.value = false
  }
}

function openChange() {
  changeForm.reason = ''
  changeForm.delta_amount = 0
  changeForm.note = ''
  changeForm.kind = 'scope'
  changeForm.due_shift_hours = 0
  changeForm.items = [{ category: '设计追加', name: '', amount: 0, basis: '', pass_through: false }]
  changeForm.evidenceFile = null
  changeForm.evidenceName = ''
  changeVisible.value = true
}

function onChangeEvidence(e) {
  const f = e.target.files[0]
  changeForm.evidenceFile = f || null
  changeForm.evidenceName = f ? f.name : ''
}

function openChangeDetail(row) {
  changeDetailRow.value = row
  changeDetailItems.value = row.items_json ? JSON.parse(row.items_json) : []
  changeDetailVisible.value = true
}

function onCostCatChange(it) {
  it.pass_through = ['打样', '印刷加工', '外地运费'].includes(it.category)
}

async function submitChange() {
  if (!changeForm.reason.trim()) return ElMessage.warning('请填写新增内容')
  const items = (changeForm.items || []).filter((it) => Number(it.amount) > 0 && it.name && it.name.trim())
  if (!items.length) return ElMessage.warning('请至少填写一项费用构成（说明 + 金额）')
  if (items.some((it) => !it.basis || !it.basis.trim())) return ElMessage.warning('每项费用必须填写依据/由头')
  submitting.value = true
  try {
    let evidenceFileId = null
    if (changeForm.evidenceFile) {
      const data = await fileToBase64(changeForm.evidenceFile)
      const f = await api.post('/files', { name: changeForm.evidenceFile.name, mime: changeForm.evidenceFile.type, data })
      evidenceFileId = f.file_id
    }
    await api.post(`/orders/${detail.value.order.id}/changes`, { ...changeForm, items, delta_amount: changeTotal.value, evidence_file_id: evidenceFileId })
    ElMessage.success('变更单已生成，待客户补差价')
    changeVisible.value = false
    refreshDetail()
  } finally {
    submitting.value = false
  }
}

function openChangePay(row) {
  changePayForm.changeId = row.id
  changePayForm.delta = row.delta_amount
  changePayForm.amount = row.delta_amount
  changePayForm.account = (payAccounts.value.find((a) => a.enabled) || {}).name || ''
  changePayForm.file = null
  changePayForm.fileName = ''
  changePayVisible.value = true
}

function onChangePayFile(e) {
  const f = e.target.files[0]
  changePayForm.file = f || null
  changePayForm.fileName = f ? f.name : ''
}

async function submitChangePay() {
  if (!(changePayForm.amount > 0)) return ElMessage.warning('请输入实收金额')
  if (!changePayForm.file) return ElMessage.warning('请上传凭证截图')
  submitting.value = true
  try {
    const data = await fileToBase64(changePayForm.file)
    const file = await api.post('/files', { name: changePayForm.file.name, mime: changePayForm.file.type, data })
    await api.post(`/orders/${detail.value.order.id}/changes/${changePayForm.changeId}/pay`, {
      amount: changePayForm.amount, account: changePayForm.account, file_id: file.file_id,
    })
    ElMessage.success('变更单已收款，订单金额已更新')
    changePayVisible.value = false
    refreshDetail()
  } finally {
    submitting.value = false
  }
}

async function rejectChange(row) {
  const { value } = await ElMessageBox.prompt('驳回原因（可选）', '驳回变更单', { inputPlaceholder: '如：客户取消' }).catch(() => ({}))
  if (value === undefined) return
  await api.post(`/orders/${detail.value.order.id}/changes/${row.id}/reject`, { reason: value })
  ElMessage.success('已驳回')
  refreshDetail()
}

function openSubmit(stage) {
  submitStage.value = stage
  submitForm.link = ''
  submitForm.note = ''
  submitVisible.value = true
}

async function submitWork() {
  submitting.value = true
  try {
    await api.post(`/orders/${detail.value.order.id}/submit`, { stage: submitStage.value, link: submitForm.link, note: submitForm.note })
    ElMessage.success('已提交')
    submitVisible.value = false
    refreshDetail()
  } finally {
    submitting.value = false
  }
}

function addEntry() {
  detail.value.entries.push({ key: `custom_${Date.now()}`, label: '', text: '' })
}

async function saveEntries() {
  submitting.value = true
  try {
    const entries = detail.value.entries.map((e) => ({ key: e.key, label: e.label, usage: 'requirement', text: e.text }))
    await api.put(`/orders/${detail.value.order.id}/entries`, { entries })
    ElMessage.success('条目已保存')
    refreshDetail()
  } finally {
    submitting.value = false
  }
}

async function confirmEntries(side) {
  try {
    await api.post(`/orders/${detail.value.order.id}/entries/confirm`, { side })
    ElMessage.success(side === 'customer' ? '客户侧已确认' : '设计师已确认')
    refreshDetail()
  } catch (e) { /* 已提示 */ }
}

async function doCancel() {
  const { value } = await ElMessageBox.prompt('取消原因（可选）', '取消订单', { inputPlaceholder: '如：客户不做了' }).catch(() => ({}))
  if (value === undefined) return
  const pwd = await askPassword('取消订单不可撤销，请输入登录密码确认')
  if (!pwd) return
  try {
    const r = await api.post(`/orders/${detail.value.order.id}/cancel`, { reason: value, confirm_password: pwd })
    ElMessage.success(`已取消，应退参考 ${money(r.refund.due)}`)
    refreshDetail()
  } catch (e) { /* 已提示 */ }
}

async function doHold() {
  const { value } = await ElMessageBox.prompt('挂起原因', '挂起订单', { inputPlaceholder: '如：等客户资料' }).catch(() => ({}))
  if (value === undefined) return
  await api.post(`/orders/${detail.value.order.id}/hold`, { reason: value })
  ElMessage.success('已挂起')
  refreshDetail()
}

async function doResume() {
  await api.post(`/orders/${detail.value.order.id}/resume`)
  ElMessage.success('已恢复')
  refreshDetail()
}

async function doResolve() {
  const { value } = await ElMessageBox.prompt('裁定结果：continue（继续）/ cancel（取消）/ refund（退款）', '裁定争议', { inputValue: 'continue' }).catch(() => ({}))
  if (!value) return
  try {
    await api.post(`/orders/${detail.value.order.id}/dispute/resolve`, { outcome: value })
    ElMessage.success('已裁定')
    refreshDetail()
  } catch (e) { /* 已提示 */ }
}

function openDispute() {
  disputeForm.demand = ''
  disputeForm.basis = ''
  disputeForm.expected = ''
  disputeVisible.value = true
}

async function submitDispute() {
  if (!disputeForm.demand || !disputeForm.basis || !disputeForm.expected) return ElMessage.warning('三项都要填写')
  submitting.value = true
  try {
    await api.post(`/orders/${detail.value.order.id}/dispute`, disputeForm)
    ElMessage.success('已发起争议')
    disputeVisible.value = false
    refreshDetail()
  } finally {
    submitting.value = false
  }
}

function openRefund() {
  refundForm.amount = detail.value?.refund?.due ?? 0
  refundForm.reason = ''
  refundForm.file = null
  refundForm.fileName = ''
  refundForm.allow_over_ratio = false
  refundVisible.value = true
}

function onRefundVoucherChange(e) {
  const f = e.target.files[0]
  refundForm.file = f || null
  refundForm.fileName = f ? f.name : ''
}

async function submitRefund() {
  if (!(refundForm.amount > 0) || !refundForm.reason) return ElMessage.warning('请填写金额和原因')
  if (!refundForm.file) return ElMessage.warning('请上传退款凭证')
  if (!refundForm.confirm_password) return ElMessage.warning('请输入登录密码完成二次确认')
  submitting.value = true
  try {
    const data = await fileToBase64(refundForm.file)
    const file = await api.post('/files', { name: refundForm.file.name, mime: refundForm.file.type, data })
    await api.post(`/orders/${detail.value.order.id}/refund`, {
      amount: refundForm.amount, reason: refundForm.reason, file_id: file.file_id,
      allow_over_ratio: refundForm.allow_over_ratio, confirm_password: refundForm.confirm_password,
    })
    ElMessage.success('退款已登记')
    refundVisible.value = false
    refreshDetail()
  } finally {
    submitting.value = false
  }
}

function openCheck() {
  checkForm.checkpoint = '定金确认'
  checkForm.result = ''
  checkVisible.value = true
}

async function submitCheck() {
  submitting.value = true
  try {
    await api.post(`/orders/${detail.value.order.id}/checks`, checkForm)
    ElMessage.success('卡点已登记')
    checkVisible.value = false
    refreshDetail()
  } finally {
    submitting.value = false
  }
}

async function postGroup() {
  const r = await api.post(`/orders/${detail.value.order.id}/group-post`)
  const lines = (r.results || []).map((x) => `${x.name}：${x.ok ? '成功' : '失败 ' + (x.errmsg || '')}`).join('\n')
  if (!r.results || !r.results.length) return ElMessageBox.alert('还没有配置群机器人，请到「系统设置」添加', '发送结果')
  ElMessageBox.alert(lines, '发送结果', { confirmButtonText: '知道了' })
}

async function openAssign() {
  assignVisible.value = true
  assignWorker.value = null
  const itemCode = detail.value?.order?.item_code || ''
  const data = await api.get('/orders/meta/workers', { params: itemCode ? { item_code: itemCode } : {} }).catch(() => ({ workers: [] }))
  workers.value = data.workers || []
}

async function submitAssign() {
  if (!assignWorker.value) return ElMessage.warning('请选择设计师')
  const tp = (detail.value.taskPosts || []).filter((t) => t.status === 'open').pop()
  if (!tp) return ElMessage.warning('没有可指定的任务单')
  submitting.value = true
  try {
    await api.post(`/tasks/${tp.id}/assign`, { user_id: assignWorker.value })
    ElMessage.success('已指定承接方')
    assignVisible.value = false
    refreshDetail()
  } finally {
    submitting.value = false
  }
}

function exportCsv() {
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries(queryParams())) params.set(k, v)
  fetch(`/api/orders/export?${params}`, { headers: { Authorization: `Bearer ${localStorage.getItem('crm_token')}` } })
    .then((r) => r.blob())
    .then((blob) => {
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `订单导出-${new Date().toLocaleDateString('sv-SE')}.csv`
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 1000)
    })
}

onMounted(async () => {
  if (route.query.status) filters.status = String(route.query.status)
  if (route.query.q) filters.q = String(route.query.q)
  api.get('/settings').then((s) => { payAccounts.value = s.payment_accounts || [] }).catch(() => {})
  load(1)
  const meta = await api.get('/orders/meta/workers').catch(() => ({ workers: [] }))
  workers.value = meta.workers || []
  if ((auth.isAdmin || auth.isCs)) {
    const cs = await api.get('/orders/meta/cs').catch(() => ({ users: [] }))
    csOptions.value = cs.users || []
  }
  api.get('/settings').then((s) => {
    serviceItems.value = s.service_items || []
    allocation.value = s.allocation || null
  })
  const orderNo = route.query.order_no
  if (orderNo) {
    const data = await api.get('/orders', { params: { q: orderNo, pageSize: 5 } })
    if (data.orders.length) openDetail(data.orders[0])
  }
})
</script>

<style scoped>
.drawer-actions { margin: 16px 0; display: flex; gap: 8px; flex-wrap: wrap; }
.cust-box { background:#f8fafc; border:1px solid #eef2f7; border-radius:8px; padding:12px 14px; margin-top:10px; }
.cust-line { font-size:13px; color:#606266; line-height:1.9; }
.scope-row { display: flex; gap: 6px; margin-bottom: 6px; align-items: center; flex-wrap: wrap; }
.dispute-item { background: #fef2f2; border: 1px solid #fecaca; border-radius: 6px; padding: 10px 12px; margin-bottom: 8px; font-size: 13px; }
</style>
