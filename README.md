# 日报小工具

本地优先的工作日报工具。每天记录工作内容，AI 润色日报，按模板生成周报和月报。所有数据保存在浏览器本地，无后端、无账号、无追踪。

在线试用：https://scriptgeeker.github.io/dai-report/dist/

<p align="center">
  <img src="docs/screenshot.png" alt="日报小工具界面" width="900" />
</p>

## 功能

- **按日期记录**：日历切换日期，每天独立记录，可自由增删模块、调整顺序。
- **图钉自动带入**：开启后，没有填写内容的日期会自动沿用之前最近一次填写的内容，每个日期仍可单独修改。
- **预览与复制**：将当天所有模块合并为纯文本，可临时修改后复制，不写回记录；文本框高度会被记住。
- **AI 润色**：参考最近三天的记录改写当天日报，可直接回填到各模块；回填前的原文会保留，可随时还原。
- **周报 / 月报**：多选日期后生成，直接使用所选日期中的实际内容（手填、AI 回填、修改后的都算）。
- **模板与提示词**：日报、周报、月报均可设置格式样例；三者共用一个可编辑的语言风格提示词，统一输出风格。
- **多服务商**：DeepSeek、Kimi、MiniMax、OpenAI、Anthropic Claude、Google Gemini、本地 Ollama，以及任意 OpenAI 兼容接口。支持获取模型列表和测试连接。
- **自动归档**：周报、月报生成后自动归档，可继续编辑和复制。
- **全文搜索**：`Ctrl/Cmd + K` 搜索历史记录。
- **单文件构建**：`npm run build` 产出单个 `dist/index.html`，可离线双击打开或部署到任意静态托管。

## 快速开始

需要 Node.js 18 及以上。

```bash
npm install
npm run dev
```

构建：

```bash
npm run build
```

构建结果是 `dist/index.html` 单文件，样式和脚本均已内联。仓库中也提交了构建好的 `dist/`，可直接下载离线使用。

## AI 配置

在右上角打开「AI 设置」：

1. 选择服务商，填写接口地址、模型名称和 API Key；
2. 点击「测试连接」确认可用（可选「获取可用模型」拉取模型列表）；
3. 在「语言风格提示词」中按需调整统一的写作风格；留空则使用默认提示词。

API Key、接口地址和模型名称都按服务商分别保存；切换服务商时会自动带出该服务商上次填写的内容，未手动修改的仍使用默认值。密钥只保存在本机浏览器 localStorage 中，只会发送给你选择的服务商。部分服务商不允许浏览器直接调用（CORS），遇到网络错误时可以更换服务商、使用兼容代理，或改用本地 Ollama。

## 数据与隐私

- 记录、设置、密钥都保存在当前浏览器的 `localStorage`（键名 `daily-report.v2`），不会上传到任何服务器。
- 本项目没有后端、统计或第三方追踪。
- 清理浏览器数据、使用无痕模式或更换浏览器会导致记录丢失，重要内容建议另行备份。

## 项目结构

```text
├─ dist/                 构建产物（已提交，可离线使用）
├─ docs/                  README 截图
├─ src/
│  ├─ components/         界面组件（日历、编辑器、各类弹窗）
│  ├─ lib/
│  │  ├─ ai.ts            AI 服务商调用（OpenAI / Anthropic / Gemini）
│  │  ├─ content.ts       每日内容读取与 AI 回填解析
│  │  ├─ date.ts          日期工具
│  │  ├─ prompts.ts       提示词组装
│  │  ├─ search.ts        历史搜索
│  │  ├─ storage.ts       localStorage 读写与旧数据迁移
│  │  ├─ text.ts          复制与文本清洗
│  │  └─ useRememberedHeight.ts  输入框高度记忆
│  ├─ App.tsx             应用状态与页面组装
│  ├─ defaults.ts         默认模块、服务商、提示词
│  ├─ styles.css          全局样式
│  └─ types.ts            类型定义
├─ index.html
├─ vite.config.ts
└─ package.json
```

## 技术栈

React 18 · TypeScript · Vite 5 · lucide-react · vite-plugin-singlefile

## 已知限制

- 面向桌面端设计，移动端仅做了基础适配。
- 依赖浏览器 localStorage，容量有限，不适合存放大量长文本。
- 浏览器直连 AI 服务商可能受 CORS 限制，这取决于服务商策略。

## License

[MIT](LICENSE)
