# 双后端接口一致性防复发记录（API Parity Rule）

## 事故记录（2026-12-28）
- **现象**：本地预览（`http://localhost:5173/`）点击汇总表中的「通过」「退回」按钮时弹窗报错：`Unexpected token 'N', "Not Found" is not valid JSON`。
- **根因**：
  1. 本项目同时维护两套后端：公网云端 `netlify/functions/api.mts` 与本地开发服务 `server/render-server.mjs`。
  2. 此前新增 `PUT /api/admin/tasks/:id/submissions/:subId`（行内改错 + 审核通过/退回）和 `DELETE /api/admin/tasks/:id` 时，仅写入了 `netlify/functions/api.mts`，未同步补齐 `server/render-server.mjs`。
  3. `server/render-server.mjs` 末尾 404 兜底返回了纯文本 `"Not Found"`，导致前端 `res.json()` 解析崩溃。

## 强制防复发规范
1. **双端同步铁律**：今后凡在 `netlify/functions/api.mts` 新增、修改或删除任何 `/api/*` 路由或字段（如 `closed`、`reviewStatus`、`strictIdentity`、`reads`、`bindings`），**必须在同一轮提交内同步更新 `server/render-server.mjs`**。
2. **全 JSON 响应铁律**：`server/render-server.mjs` 与 `netlify/functions/api.mts` 的所有 `/api/*` 路由（含 404/403/500 兜底分支）一律必须返回合法 JSON `{ ok: false, error: '...' }`，严禁返回纯文本。
3. **发版前双端冒烟检查**：新增接口后需验证本地服务（`:3456`）与云端函数（`api.mts`）均可返回预期状态码与 JSON。
