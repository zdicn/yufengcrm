# 御风 CRM 资料库 AI 工具

客服在「问一问」里发现内容或价格错误时，AI 通过本工具精准修改，而不是猜。

## 认证

- Header：`X-AI-Token: <AI_TOOL_TOKEN>`
- Token 在服务器 `/opt/wecom-crm/.env` 的 `AI_TOOL_TOKEN`
- 只放行 `/api/kb/ai/*`，其余接口仍需登录

## 接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/kb/ai/search?q=` | 搜索资料（返回 id/标题/摘要） |
| GET | `/api/kb/ai/item/:id` | 读取完整资料 |
| POST | `/api/kb/ai/kb` | 新增/修改资料（有 id 即修改） |
| GET | `/api/kb/ai/prices` | 服务项价格列表 |
| POST | `/api/kb/ai/price` | 修改服务项起价 |
| GET | `/api/kb/ai/logs` | 修改审计（含 before/after，可回滚） |

## 硬规则

1. 先搜索、再读全文、最后改；禁止猜 ID。
2. 一次只改一条，不删除、不批量覆盖。
3. 改价必须同步更新「价格速查」资料条目。
4. 客服发起的改价需管理员确认（除非已授权）。
5. 每次修改写 `note` 说明来源。
6. 改完回读验证，并回复“旧值 → 新值”。

## 示例

```bash
curl -H "X-AI-Token: $AI_TOOL_TOKEN" \
  "https://io.yfdesigns.cc/api/kb/ai/search?q=菜单"

curl -X POST -H "X-AI-Token: $AI_TOOL_TOKEN" -H "Content-Type: application/json" \
  -d '{"code":"MENU","base_price":130,"note":"客服反馈，管理员确认"}' \
  "https://io.yfdesigns.cc/api/kb/ai/price"
```

## 数据表

- `kb_items`：静态资料条目
- `service_items`：服务项价格
- `ai_change_logs`：AI 修改审计（before_json / after_json）
