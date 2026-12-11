import { ElMessageBox } from 'element-plus'

// 重要操作二次确认：要求输入当前登录密码，后端校验
export async function askPassword(message = '该操作不可撤销，请输入登录密码确认') {
  const { value } = await ElMessageBox.prompt(message, '二次确认', {
    inputType: 'password',
    inputPlaceholder: '登录密码',
    inputPattern: /\S+/,
    inputErrorMessage: '请输入登录密码',
    confirmButtonText: '确认执行',
    cancelButtonText: '取消',
  }).catch(() => ({}))
  return value || null
}
