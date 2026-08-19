# sui-wechat-mcp

微信小程序 **自动化测试** + **自动部署 CICD** 的 MCP server（TypeScript）。

> npm 包名 `sui-wechat-mcp`；源码目录仍叫 `sui-mcp`。

## 能力总览

| 分类 | 工具 | 说明 |
|---|---|---|
| 自动化测试 | `test_list` | 列出目标项目 `mcp-tests/` 下的测试文件 |
| | `test_run_file` | 运行单个测试文件（miniprogram-automator 真机/模拟器 UI 测试） |
| | `test_run_suite` | 运行全部测试，汇总报告 |
| | `test_screenshot` | 当前页面截图（失败留证） |
| | `test_evaluate` | 页面上下文执行 JS 表达式 |
| | `test_session_close` | 关闭自动化会话 |
| 工具控制 | `devtools_open_project` | 开发者工具打开项目 |
| | `devtools_build_npm` | 构建 npm |
| | `devtools_login_status` | 查询工具登录状态 |
| CICD | `ci_project_info` | 项目信息（appid/版本/上传通道） |
| | `ci_preview` | 生成预览二维码 |
| | `ci_upload` | 上传体验版（指定版本） |
| | `ci_upload_latest` | 自动递增版本号并上传 |

## 安装与配置

**方式一：npm 全局安装（免 git、免克隆源码）**

```bash
npm install -g sui-wechat-mcp
# 之后可直接执行
sui-wechat-mcp
```

**方式二：npx 临时运行**

```bash
npx sui-wechat-mcp
```

**方式三：从源码构建**

```bash
npm install && npm run build
cp .env.example .env   # 按需填写
```

关键配置（`.env`）：

```ini
# 微信开发者工具 CLI 路径（自动化测试 + CLI 通道必需）
DEVTOOLS_CLI_PATH=D:/dev_tools/Tencent/微信web开发者工具-稳定版/cli.bat
# 上传密钥（微信公众平台下载 .key）；不配置则 CICD 自动降级走开发者工具 CLI
WX_UPLOAD_KEY_PATH=D:/keys/my-miniprogram.key
```

## 接入 MCP 客户端

```json
{
  "mcpServers": {
    "sui-mcp": {
      "command": "node",
      "args": ["D:/work/claude_code_projects/sui-mcp/dist/index.js"],
      "env": {
        "DEVTOOLS_CLI_PATH": "D:/dev_tools/Tencent/微信web开发者工具-稳定版/cli.bat",
        "WX_UPLOAD_KEY_PATH": "D:/keys/my-miniprogram.key"
      }
    }
  }
}
```

> 环境变量可以直接在 MCP 客户端配置（推荐），也可以放 `.env` 文件。

## 自动化测试

### 测试用例组织

测试文件放在**目标小程序项目**的 `mcp-tests/` 目录：

```
drift_bottle/
├── app.json
├── mcp-tests/
│   ├── home.test.js
│   └── checkout.test.js
```

### 用例写法

```js
// mcp-tests/home.test.js
module.exports = async ({ miniProgram, ctx }) => {
  const page = await miniProgram.reLaunch('/pages/index/index')
  await page.waitFor(800)
  ctx.assert(await ctx.exists(page, '.home-title'), '首页应包含 .home-title')
  const btn = await page.$('.login-btn')
  await btn.tap()
  await page.waitFor(500)
  ctx.assert(await ctx.exists(page, '.login-success'), '登录后应显示成功状态')
  await ctx.screenshot(page, 'home-login')   // 截图留证
}
```

### 运行前提

1. 微信开发者工具已安装（`DEVTOOLS_CLI_PATH` 指向 `cli.bat`）
2. 工具已登录（`devtools_login_status` 可查）
3. 首次运行工具会**自动启动**开发者工具并建立自动化连接（端口默认 9420）
4. **必须开启开发者工具的「服务端口」**（见下方「Windows 前置」），否则 CLI 与自动化连接都不可用

## Windows 前置（重要）

在 Windows 上使用前，请务必完成以下两步，否则 `devtools_*` 系列和自动化测试都会失败：

1. **开启「服务端口」**：微信开发者工具 → 设置 → 安全设置 → 开启「服务端口」
   （或首次 CLI 调用时按提示在 IDE 里输入 `y` 确认）。不开启会报
   `[error] IDE service port disabled ... set Service Port On`，CLI 命令和
   miniprogram-automator（依赖 9420 端口）都无法工作。

2. **Node ≥ 20.12 的 `.bat` 兼容**：Node 20.12+ 修复 CVE-2024-27980 后不再隐式用
   `cmd.exe` 包装 `.bat/.cmd`。本包已内置该兼容处理（CLI 执行统一走 `cmd.exe /c`，
   并对上游 miniprogram-automator 的 `spawn` 做了补丁），因此推荐直接用 Node 20.12+，
   无需降级 Node。

## CICD 部署

双通道自动降级：

| 通道 | 条件 | 说明 |
|---|---|---|
| `miniprogram-ci` | 配置了 `WX_UPLOAD_KEY_PATH` | 官方 CI 库，适合 CI/CD 服务器 |
| 开发者工具 CLI | 未配置密钥 / ci 不可用 | 需要工具已扫码登录 |

```text
ci_upload_latest(projectPath) → 自动 bump 版本（1.0.0 → 1.0.1）并上传体验版
```

## 通过 npx 安装 Agent Skill（搭配本 MCP）

本仓库附带一份 `skills/sui-wechat-mcp/SKILL.md`，可当作 AI agent 的 playbook 安装，让 agent 自动掌握「配置 → 写测试 → 跑测试 → 预览/上传」全流程。

```bash
# 默认装到当前项目
npx skills add saber12132132131/sui-mcp --skill sui-wechat-mcp

# 装到指定 agent 平台（Claude Code / Cursor / Codex 等 78 个平台可选）
npx skills add saber12132132131/sui-mcp --skill sui-wechat-mcp -a claude-code -a cursor

# 装全局（所有项目可用）
npx skills add saber12132132131/sui-mcp --skill sui-wechat-mcp -g -a claude-code
```

> 此命令来自 Vercel 开源的 Agent Skills CLI（skills.sh）。`-a/--agent` 选择目标平台，`-g` 装全局，`--skill` 指定安装的 skill，`-y` 跳过交互确认。

## 目录结构

```
sui-mcp/
├── src/
│   ├── index.ts           # MCP server 入口（stdio）
│   ├── config.ts          # 配置加载（env + .env）
│   ├── tools.ts           # 12 个工具注册
│   └── runner/
│       ├── automator.ts   # 自动化测试执行器（会话管理/测试运行/报告）
│       ├── ci.ts          # CICD 执行器（双通道降级）
│       ├── devtools.ts    # 开发者工具 CLI 封装
│       └── exec-cli.ts    # 跨平台 CLI 执行封装（Windows .bat/.cmd 兼容）
├── examples/sample-test.test.js  # 测试用例模板
├── skills/
│   └── sui-wechat-mcp/
│       └── SKILL.md          # Agent Skill（可 npx skills add 安装）
└── .env.example
```

## License

MIT
