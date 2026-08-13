/**
 * sui-mcp 工具注册
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { listTestFiles, runTestFile, runTestSuite, getSession, closeSession } from './runner/automator.js'
import { getProjectInfo, preview, upload, uploadLatest } from './runner/ci.js'
import { openProject, buildNpm, loginStatus } from './runner/devtools.js'
import { loadConfig } from './config.js'

export function registerTools(server: McpServer): void {
  /* ============ 自动化测试 ============ */

  server.tool(
    'test_list',
    { projectPath: z.string().describe('目标小程序项目绝对路径') },
    async ({ projectPath }) => {
      const files = listTestFiles(projectPath)
      return {
        content: [
          {
            type: 'text',
            text: files.length
              ? `找到 ${files.length} 个测试文件:\n${files.map((f) => '  - ' + f).join('\n')}`
              : `mcp-tests 目录不存在或无测试文件（${projectPath}/mcp-tests）`
          }
        ]
      }
    }
  )

  server.tool(
    'test_run_file',
    {
      projectPath: z.string().describe('目标小程序项目绝对路径'),
      file: z.string().describe('测试文件名（mcp-tests 下的 .test.js）'),
      timeoutMs: z.number().optional().describe('超时毫秒，默认 120000')
    },
    async ({ projectPath, file, timeoutMs }) => {
      const r = await runTestFile(projectPath, file, timeoutMs)
      return {
        content: [
          {
            type: 'text',
            text: `测试: ${r.file}\n结果: ${r.passed ? '✅ 通过' : '❌ 失败'}\n耗时: ${r.durationMs}ms${r.error ? '\n错误: ' + r.error : ''}${r.screenshots.length ? '\n截图:\n' + r.screenshots.map((s) => '  - ' + s).join('\n') : ''}`
          }
        ]
      }
    }
  )

  server.tool(
    'test_run_suite',
    {
      projectPath: z.string().describe('目标小程序项目绝对路径'),
      timeoutMs: z.number().optional().describe('单个测试超时毫秒，默认 120000')
    },
    async ({ projectPath, timeoutMs }) => {
      const suite = await runTestSuite(projectPath, timeoutMs)
      const lines = [
        `共 ${suite.total} 个测试，通过 ${suite.passed}，失败 ${suite.total - suite.passed}`,
        ...suite.results.map((r) => `  ${r.passed ? '✅' : '❌'} ${r.file} (${r.durationMs}ms)${r.error ? ' - ' + r.error : ''}`)
      ]
      return {
        content: [{ type: 'text', text: lines.join('\n') }],
        isError: suite.passed !== suite.total
      }
    }
  )

  server.tool(
    'test_screenshot',
    {
      projectPath: z.string().describe('目标小程序项目绝对路径'),
      name: z.string().optional().describe('截图文件名前缀，默认 current'),
      url: z.string().optional().describe('截图前先打开的页面路径，如 /pages/index/index')
    },
    async ({ projectPath, name, url }) => {
      const session = await getSession(projectPath)
      const page = url ? await session.miniProgram.reLaunch(url) : await session.miniProgram.currentPage()
      if (!page) throw new Error('当前没有可截图的页面')
      const ctx = {
        assert: () => {},
        text: async () => '',
        exists: async () => true,
        evaluate: async () => null,
        screenshot: async (p: unknown, n: string) => {
          const fs = await import('node:fs')
          const pathMod = await import('node:path')
          const dir = loadConfig().reportDir || pathMod.default.resolve(process.cwd(), 'reports')
          fs.default.mkdirSync(dir, { recursive: true })
          const file = pathMod.default.join(dir, `${Date.now()}-${n}.png`)
          await (p as { screenshot: (o: { path: string }) => Promise<void> }).screenshot({ path: file })
          return file
        },
        page: (u: string) => session.miniProgram.reLaunch(u)
      }
      const file = await ctx.screenshot(page, name || 'current')
      return { content: [{ type: 'text', text: `截图已保存: ${file}` }] }
    }
  )

  server.tool(
    'test_evaluate',
    {
      projectPath: z.string().describe('目标小程序项目绝对路径'),
      expression: z.string().describe('页面上下文执行的 JS 表达式，如 "document.title" 或函数体'),
      url: z.string().optional().describe('先打开的页面路径')
    },
    async ({ projectPath, expression, url }) => {
      const session = await getSession(projectPath)
      const page = url ? await session.miniProgram.reLaunch(url) : await session.miniProgram.currentPage()
      if (!page) throw new Error('当前没有页面可执行')
      // automator 的 evaluate 只接受函数；表达式包成箭头函数执行
      const fn = /^\s*(async\s+)?function\b/.test(expression)
        ? expression
        : `() => (${expression})`
      // eslint-disable-next-line no-new-func
      const result = await page.evaluate(new Function(`return ${fn}`)())
      return { content: [{ type: 'text', text: `执行结果: ${JSON.stringify(result)}` }] }
    }
  )

  server.tool(
    'test_session_close',
    { projectPath: z.string().describe('目标小程序项目绝对路径') },
    async () => {
      await closeSession()
      return { content: [{ type: 'text', text: '自动化会话已关闭' }] }
    }
  )

  /* ============ 开发者工具控制 ============ */

  server.tool(
    'devtools_open_project',
    { projectPath: z.string().describe('目标小程序项目绝对路径') },
    async ({ projectPath }) => {
      const r = await openProject(projectPath)
      return { content: [{ type: 'text', text: `已在开发者工具中打开项目\n${r.raw}` }] }
    }
  )

  server.tool(
    'devtools_build_npm',
    { projectPath: z.string().describe('目标小程序项目绝对路径') },
    async ({ projectPath }) => {
      const r = await buildNpm(projectPath)
      return { content: [{ type: 'text', text: `构建 npm 完成\n${r.raw}` }] }
    }
  )

  server.tool(
    'devtools_login_status',
    {},
    async () => {
      const r = await loginStatus()
      return {
        content: [{ type: 'text', text: `开发者工具登录状态: ${r.loggedIn ? '✅ 已登录' : '❌ 未登录'}\n${r.raw}` }]
      }
    }
  )

  /* ============ CICD 部署 ============ */

  server.tool(
    'ci_project_info',
    { projectPath: z.string().describe('目标小程序项目绝对路径') },
    async ({ projectPath }) => {
      const info = getProjectInfo(projectPath)
      return {
        content: [
          {
            type: 'text',
            text: [
              `项目: ${info.projectName}`,
              `appid: ${info.appid}`,
              `类型: ${info.compileType}`,
              `版本: ${info.version}`,
              `上传通道: ${info.hasUploadKey ? `miniprogram-ci（密钥: ${info.uploadKeyPath}）` : '开发者工具 CLI（未配置上传密钥）'}`
            ].join('\n')
          }
        ]
      }
    }
  )

  server.tool(
    'ci_preview',
    {
      projectPath: z.string().describe('目标小程序项目绝对路径'),
      desc: z.string().optional().describe('预览描述'),
      qrOutputPath: z.string().optional().describe('二维码图片输出路径')
    },
    async ({ projectPath, desc, qrOutputPath }) => {
      const r = await preview(projectPath, desc, qrOutputPath)
      return {
        content: [
          {
            type: 'text',
            text: `预览二维码已生成（通道: ${r.channel}）\n二维码图片: ${r.qrCodePath}`
          }
        ]
      }
    }
  )

  server.tool(
    'ci_upload',
    {
      projectPath: z.string().describe('目标小程序项目绝对路径'),
      version: z.string().describe('版本号，如 1.0.1'),
      desc: z.string().optional().describe('上传备注'),
      robot: z.number().optional().describe('CI 机器人编号 1-30')
    },
    async ({ projectPath, version, desc, robot }) => {
      const r = await upload(projectPath, version, desc, robot)
      return {
        content: [
          {
            type: 'text',
            text: `上传成功（通道: ${r.channel}）\n版本: ${r.version}\n备注: ${r.desc}`
          }
        ]
      }
    }
  )

  server.tool(
    'ci_upload_latest',
    {
      projectPath: z.string().describe('目标小程序项目绝对路径'),
      desc: z.string().optional().describe('上传备注')
    },
    async ({ projectPath, desc }) => {
      const r = await uploadLatest(projectPath, desc)
      return {
        content: [
          {
            type: 'text',
            text: `上传成功（通道: ${r.channel}）\n版本: ${r.version}（自动递增）\n备注: ${r.desc}`
          }
        ]
      }
    }
  )
}
