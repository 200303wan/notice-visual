# 简明见微 · WW Studio（NoticeVisual）

> 校园通知与任务收集工作台：从群通知、资料导入和表单识别，到预览、分发、填报、催交、审核、汇总归档。
> 免 API Key、免注册，手机/电脑联网即用。

**在线体验：** https://notice-visual-xiaogongju.netlify.app

## 功能

- **发通知 / 填表**：粘贴通知正文，或直接拖入 PDF / Word(.docx/.doc/.wps) / Excel / 图片（支持多文件同拖、Ctrl+V 粘贴），自动提取重点与填报项（Excel 下拉选项原样还原）。通知原文一字不改。
- **群接龙、投票（匿名/实名、防冒名）、群约时间**：自动统计，实时看谁没交。
- **收图片 / 文件**：图片、PDF、Word 等附件，ZIP 按「学号_姓名」命名打包。
- **条件显示字段、报名名额上限、Webhook 提醒（企微/钉钉/飞书）**。
- **汇总表点击即改**、一键导出 Excel / ZIP / Word 汇总包、复制群发话术。
- **本地 OCR**（tesseract.js）：截图、扫描版 PDF 在浏览器内识别，不上传第三方。
- 同学端严格只读，仅发起人凭管理口令可改和查看汇总。

## 技术栈

React 18 + Vite + Tailwind 4 + TypeScript；后端为单个 Netlify Function + Netlify Blobs；Remotion 视频渲染（可选，本地）。

## 本地运行

```bash
npm install
npm run dev:web      # 仅前端开发及发布前预览（不能保证跨设备发布）
npm run dev          # 含本地普通表单服务（Remotion 渲染）；投票/接龙/约时间用 Netlify
```

## 部署到 Netlify

```bash
npm install -g netlify-cli
netlify login && netlify init
netlify deploy --prod --build
```

数据存储在 Netlify Blobs，无需额外数据库。

## 隐私说明

匿名模式将选民签到与选票分库存储，普通发起人汇总不展示个人选票。不要用于要求严格密码学匿名的正式选举；管理员可能通过时间和人数推测小样本中的选票。

## 许可证

MIT © WW Studio

## V2 升级说明（独立分支；未自动部署生产）
- 按类型隔离字段与导入模板，保留原文，提供新建确认、撤销删除/排序、会话草稿恢复及可选本机长期草稿。草稿不保存口令、API Key、花名册、Webhook 和原始附件；恢复时重新导入原模板。
- 识别字段显示原文依据和建议标记；关键词推测默认非必填。绝对日期建议需人工确认，自动锁单使用北京时间。
- 七个任务入口、Word 模式明确化、常用模板、真实同学端无网络预览、复选/数字/多行文本及显隐条件校验。
- 汇总支持精确姓名匹配、待审核/已通过/待补填/格式异常筛选、复制补填提醒、最近十次修改摘要。退回后由发起人手动发送提醒；过期需先延长截止时间，学生凭原回执号再次提交。
- 服务端校验必填项、字段类型、显示条件、名单投票与候选项，限制 Webhook 为官方 HTTPS 机器人，云端掉线不会伪造成功回执；普通提交采用每任务写入租约处理并发容量和重复校验，投票使用条件写入防重复。
- 保留原有任务接口和 Excel/Word/图片导出代码，未进行生产数据迁移；真实模板与存量任务仍需验收。历史中旧回执号可用；新回执号更长，请学生妥善保存。

### 验证
Node 22.18+（建议 Node 24）：
```bash
npm ci
npm run build
npm test
npm run test:dom
```
测试包含纯逻辑、无真实数据的模拟 Netlify Blobs API、React DOM 交互（文件导入/OCR/视频路径模拟；无真实外部写入）。另有 `tests/browser-smoke.py`，可在 Chromium + Python Playwright 环境下跑真实浏览器回归。生产 Netlify 部署前建议另行验证跨设备提交、真实 Blobs 条件写入、导出原 Excel 模板、多文件/OCR、真实手机样式；客户端改造不等同于这些线上测试已通过。多人同名身份核验、投票写入部分失败的恢复、批量任务生成、完整历史回滚、跨设备草稿同步仍是后续事项。
