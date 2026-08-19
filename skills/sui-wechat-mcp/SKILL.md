---
name: sui-wechat-mcp
description: 微信小程序自动化测试 + 自动部署 CICD 全流程。当用户需要测试/上传/预览微信小程序、连接微信开发者工具、写 mcp-tests 测试用例、跑 UI 自动化断言、或用 miniprogram-ci 上传体验版时使用。前提：已安装并配置 sui-wechat-mcp 这个 MCP server（npm 包 sui-wechat-mcp）。
---

# 微信小程序测试 + CICD 全流程

通过 MCP server `sui-wechat-mcp` 完成小程序的自动化测试与部署。本 skill 指导 agent：配置环境 → 写测试 → 跑测试 → 预览/上传。

## 前置条件（务必先检查）

1. 已在 MCP 客户端接入 `sui-wechat-mcp`（npm 包），工具集以 `test_*` / `devtools_*` / `ci_*` 开头。
2. 微信开发者工具已安装并登录，且**已开启「服务端口」**：设置 → 安全设置 → 服务端口（否则 CLI 与 automator 都不可用，报 `IDE service port disabled`）。
3. 环境变量 `DEVTOOLS_CLI_PATH` 指向 `cli.bat`（Windows）或 CLI 可执行文件（macOS/Linux）。
4. 目标小程序项目本地路径可访问，且存在 `project.config.json`。
5. （可选）若要走 miniprogram-ci 上传密钥通道，配置 `WX_UPLOAD_KEY_PATH`。

> 排查技巧：先用 `devtools_login_status` 确认工具登录 + 服务端口已开，再往下走。

## 工具总览

| 分类 | 工具 | 作用 |
|---|---|---|
| 测试 | `test_list` | 列出 `mcp-tests/` 下的测试文件 |
| 测试 | `test_run_file` | 运行单个测试文件 |
| 测试 | `test_run_suite` | 运行全部测试并汇总 |
| 测试 | `test_screenshot` | 当前页面截图 |
| 测试 | `test_evaluate` | 页面上下文执行 JS |
| 测试 | `test_session_close` | 关闭自动化会话 |
| 工具 | `devtools_open_project` | 开发者工具打开项目 |
| 工具 | `devtools_build_npm` | 构建 npm 依赖 |
| 工具 | `devtools_login_status` | 查询登录状态 |
| CICD | `ci_project_info` | 项目信息（appid/版本/上传通道） |
| CICD | `ci_preview` | 生成预览二维码 |
| CICD | `ci_upload` | 上传体验版（指定版本） |
| CICD | `ci_upload_latest` | 自动递增版本号并上传 |

## 标准流程

### 1. 摸清项目

```
ci_project_info(projectPath=<小程序绝对路径>)
```

确认 appid、版本号、上传通道（有密钥走 miniprogram-ci，无密钥降级开发者工具 CLI）。

### 2. 写测试用例

测试文件放 `<项目>/mcp-tests/*.test.js`，导出 `async ({ miniProgram, ctx }) => {}`：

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
  await ctx.screenshot(page, 'home-login')
}
```

`ctx` 可用方法：`assert(cond, msg)`、`text(page, sel)`、`exists(page, sel)`、`evaluate(page, fn)`、`screenshot(page, name)`、`page(url)`。

### 3. 跑测试

```
test_list(projectPath=...)
test_run_file(projectPath=..., file="home.test.js")
test_run_suite(projectPath=...)   # 全部测试，失败会整体报 isError
```

失败时用 `test_screenshot` / `test_evaluate` 留证排查。

### 4. 构建 npm（如果用 npm 依赖）

```
devtools_build_npm(projectPath=...)
```

### 5. 预览 / 上传体验版

```
ci_preview(projectPath=..., desc="...")          # 生成预览二维码
ci_upload(projectPath=..., version="1.0.1", desc="...")  # 指定版本上传
ci_upload_latest(projectPath=..., desc="...")    # 自动 bump（1.0.0 → 1.0.1）并上传
```

## 常见问题

- **`spawn EINVAL` / `errno -4071`（Windows + Node ≥ 20.12）**：本包已内置 `cmd.exe /c` 兼容处理，无需降级 Node。若仍报错，确认用的是最新版 `sui-wechat-mcp`。
- **`IDE service port disabled`**：开发者工具未开启「服务端口」，见前置条件 2。
- **`Failed to launch wechat web devTools`**：开发者工具未启动/未登录，或端口被占用；先跑 `devtools_login_status`。
- **上传通道显示「开发者工具 CLI」**：没配 `WX_UPLOAD_KEY_PATH`，属正常降级，需工具已扫码登录。

## 关键约定

- 版本号递增规则：`bumpVersion` 走末位 +1（`1.2.3 → 1.2.4`）。
- 测试通过标准：`test_run_suite` 要求全部通过，否则 `isError=true`。
- 截图默认输出到 `reports/`（可用 `SUI_REPORT_DIR` 覆盖）。