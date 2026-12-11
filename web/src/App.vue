<template>
  <router-view />
</template>

<style>
html, body, #app { height: 100%; margin: 0; }
body {
  font-family: "Microsoft YaHei", "PingFang SC", sans-serif;
  background: #f5f7fa;
  color: #303133;
  -webkit-font-smoothing: antialiased;
}
.el-card { border-radius: 10px; border-color: #ebeef5; }
.el-card__header { padding: 14px 18px; font-weight: 600; }
.el-table th.el-table__cell { background: #f7f8fa; color: #606266; font-weight: 600; }
.el-table .el-table__row:hover > td { background: #f5f9ff !important; }
.el-button { border-radius: 6px; }
.el-input__wrapper, .el-select__wrapper, .el-textarea__inner { border-radius: 6px; }
.el-form-item { margin-bottom: 14px; }
.el-drawer__header { margin-bottom: 12px; font-weight: 600; }
.el-tag { border-radius: 4px; }
.el-dialog { max-width: 94vw; }
.el-drawer { max-width: 100vw; }
@media (max-width: 768px) {
  .el-card__body { padding: 12px; }
  .el-form--inline .el-form-item { margin-right: 8px; }
}
</style>
