# 简明见微 · WW Studio（NoticeVisual）

> 把又长又难读的群通知，变成同学 3 秒看懂、一键填报的页面；老师自动汇总，不用再手工收表。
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
npm run dev:web      # 仅前端，数据存浏览器本地
npm run dev          # 含本地服务（Remotion 渲染）
```

## 部署到 Netlify

```bash
npm install -g netlify-cli
netlify login && netlify init
netlify deploy --prod --build
```

数据存储在 Netlify Blobs，无需额外数据库。

## 隐私说明

匿名投票时，选民签到与选票存储物理分离，发起人也无法得知谁投了谁。

## 许可证

MIT © WW Studio
