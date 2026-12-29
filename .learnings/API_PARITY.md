# 双后端接口一致性防复发记录（API Parity Rule）

## 事故记录（2026-12-28）
- **现象**：本地预览（`http://localhost:5173/`）点击汇总表中的「通过」「退回」按钮时弹窗报错：`Unexpected token 'N', "Not Found" is not valid JSON`。
- **根因**：
  1. 本项目同时维护两套后端：公网云端 `netlify/functions/api.mts` 与本地开发服务 `server/render-server.mjs`。
  2. 此前新增 `PUT /api/admin/tasks/:id/submissions/:subId`（行内改错 + 审核通过/退回）和 `DELETE /api/admin/tasks/:id` 时，仅写入了 `netlify/functions/api.mts`，未同步补齐 `server/render-server.mjs`。
  3. `server/render-server.mjs` 末尾 404 兜底返回了纯文本 `"Not Found"`，导致前端 `res.json()` 解析崩溃。

## 强制防复发规范
1. **三端同步铁律**：今后凡新增、修改或删除任何 `/api/*` 路由或字段（如 `closed`、`reviewStatus`、`strictIdentity`、`reads`、`bindings`），**必须在同一轮提交内同步更新主公网后端 `worker/index.ts`（Cloudflare Workers + KV）、`server/render-server.mjs`（本地开发）以及 `netlify/functions/api.mts`**。
2. **全 JSON 响应铁律**：所有 `/api/*` 路由（含 404/403/500 兜底分支）一律必须返回合法 JSON `{ ok: false, error: '...' }`，严禁返回纯文本。
3. **发版前双端冒烟检查**：新增接口后需验证本地服务（`:3456`）与公网 Cloudflare Workers 均可返回预期状态码与 JSON。

---

## 事故记录（2026-12-28 #2：已发记录缺失）
- **现象**：用户已登录全局口令（如 `万总`），发布完新通知后，「已发记录」里看不到刚发的那条通知。
- **根因**：
  1. `globalWorkspace.passcode`（用于拉取已发记录）与第 2 步底部发布栏的 `adminPasscode` 输入框是两套独立状态；
  2. 如果用户在第 2 步底部无意中修改或残留了另一个口令，新任务会归档到另一个口令哈希名下，导致当前全局工作空间的「已发记录」查不到它。
- **防复发铁律（单一信源原则）**：
  - 凡已登录全局工作空间，发布与更新任务必须统一强制使用 `globalWorkspace.passcode`（UI 显示为已绑定全局口令状态条，禁止手改失配），且发布后立即以该同一口令刷新 `refreshTaskList(effectivePasscode)`。

