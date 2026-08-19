/**
 * miniprogram-automator 会话管理 + 测试执行器
 *
 * 测试文件约定（放在目标小程序项目的 mcp-tests/ 目录）：
 *   module.exports = async ({ miniProgram, ctx }) => { ... }
 *
 * ctx 提供：
 *   ctx.assert(condition, message)     断言，失败抛错
 *   ctx.text(page, selector)           获取元素文本
 *   ctx.exists(page, selector)         元素是否存在
 *   ctx.evaluate(page, fn)             页面上下文执行
 *   ctx.screenshot(page, name)         截图保存到报告目录
 *   ctx.page(url)                      打开页面并返回
 */
import path from 'node:path'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import { loadConfig } from '../config.js'

const require = createRequire(import.meta.url)

/**
 * Windows + Node >= 20.12 下，miniprogram-automator 的 Launcher 硬编码
 * child_process.spawn(cliPath)，而官方已移除对 .bat/.cmd 的隐式 cmd.exe 包装，
 * 直接 spawn 会抛 EINVAL。这里在 require 上游库前对 spawn 做一层薄补丁：
 * 当 target 是 .bat/.cmd 时改走 cmd.exe /c（execFile 风格 args 数组由 Node 转义）。
 *
 * 补丁保持与原 API 签名一致，且只对 Windows 批处理文件生效，其余行为不变。
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function patchSpawnForWindowsBatch(): void {
  if (process.platform !== 'win32') return
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const cp = require('node:child_process') as any
  if (!cp || typeof cp.spawn !== 'function') return
  const original = cp.spawn
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  cp.spawn = function (command: string, args?: readonly string[], options?: any): any {
    if (typeof command === 'string' && /\.(bat|cmd)$/i.test(command)) {
      const wrappedArgs = ['/c', command, ...(Array.isArray(args) ? args : [])]
      return original.call(this, 'cmd.exe', wrappedArgs, options)
    }
    return original.call(this, command, args as never, options)
  }
}

patchSpawnForWindowsBatch()

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let automator: any = null
try {
  automator = require('miniprogram-automator')
} catch {
  automator = null
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type MiniProgram = any

interface Session {
  projectPath: string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  miniProgram: MiniProgram
  connectedAt: number
}

let session: Session | null = null

function ensureAutomator(): void {
  if (!automator) {
    throw new Error('miniprogram-automator 未安装，请先 npm install')
  }
}

function reportDir(): string {
  const cfg = loadConfig()
  const dir = cfg.reportDir || path.resolve(process.cwd(), 'reports')
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

/** 获取（或创建）automator 会话 */
export async function getSession(projectPath: string): Promise<Session> {
  ensureAutomator()
  const cfg = loadConfig()
  const resolved = path.resolve(projectPath)
  if (session && session.projectPath === resolved) {
    return session
  }
  await closeSession()
  const launchOptions: Record<string, unknown> = {
    projectPath: resolved,
    port: cfg.devtoolsPort
  }
  if (cfg.devtoolsCliPath) {
    launchOptions.cliPath = cfg.devtoolsCliPath
  }
  const miniProgram = await automator.launch(launchOptions)
  session = { projectPath: resolved, miniProgram, connectedAt: Date.now() }
  return session
}

/** 关闭当前会话 */
export async function closeSession(): Promise<void> {
  if (session) {
    try {
      await session.miniProgram.close()
    } catch {
      // 忽略关闭错误
    }
    session = null
  }
}

/** 列出项目下的测试文件 */
export function listTestFiles(projectPath: string): string[] {
  const testsDir = path.resolve(projectPath, 'mcp-tests')
  if (!fs.existsSync(testsDir)) return []
  return fs
    .readdirSync(testsDir)
    .filter((f) => f.endsWith('.test.js') || f.endsWith('.test.cjs'))
    .sort()
}

interface TestResult {
  file: string
  passed: boolean
  durationMs: number
  error?: string
  screenshots: string[]
}

/** 运行单个测试文件 */
export async function runTestFile(
  projectPath: string,
  fileName: string,
  timeoutMs = 120000
): Promise<TestResult> {
  const testsDir = path.resolve(projectPath, 'mcp-tests')
  const filePath = path.resolve(testsDir, fileName)
  if (!fs.existsSync(filePath)) {
    throw new Error(`测试文件不存在: ${fileName}（mcp-tests 目录: ${testsDir}）`)
  }
  const session = await getSession(projectPath)
  const screenshots: string[] = []
  const started = Date.now()

  const ctx = {
    assert(condition: unknown, message: string): void {
      if (!condition) throw new Error(`断言失败: ${message}`)
    },
    async text(page: MiniProgram, selector: string): Promise<string> {
      const el = await page.$(selector)
      if (!el) throw new Error(`元素不存在: ${selector}`)
      return el.text()
    },
    async exists(page: MiniProgram, selector: string): Promise<boolean> {
      const el = await page.$(selector)
      return !!el
    },
    async evaluate(page: MiniProgram, fn: string | (() => unknown)): Promise<unknown> {
      return page.evaluate(fn as never)
    },
    async screenshot(page: MiniProgram, name: string): Promise<string> {
      const dir = reportDir()
      const safe = name.replace(/[^\w-]/g, '_')
      const file = path.join(dir, `${Date.now()}-${safe}.png`)
      await page.screenshot({ path: file })
      screenshots.push(file)
      return file
    },
    page(url: string): Promise<MiniProgram> {
      return session.miniProgram.reLaunch(url)
    }
  }

  let passed = false
  let error: string | undefined
  try {
    // 动态加载测试文件（esm 项目用 import，cjs 用 require）
    const mod = await loadTestModule(filePath)
    const fn = mod.default || mod
    if (typeof fn !== 'function') {
      throw new Error(`测试文件必须导出 async ({ miniProgram, ctx }) => {...} 函数`)
    }
    await withTimeout(fn({ miniProgram: session.miniProgram, ctx }), timeoutMs)
    passed = true
  } catch (e) {
    error = e instanceof Error ? e.message : String(e)
  }

  return {
    file: fileName,
    passed,
    durationMs: Date.now() - started,
    error,
    screenshots
  }
}

/** 运行全部测试 */
export async function runTestSuite(
  projectPath: string,
  timeoutMs = 120000
): Promise<{ total: number; passed: number; results: TestResult[] }> {
  const files = listTestFiles(projectPath)
  const results: TestResult[] = []
  for (const file of files) {
    const r = await runTestFile(projectPath, file, timeoutMs)
    results.push(r)
  }
  return {
    total: results.length,
    passed: results.filter((r) => r.passed).length,
    results
  }
}

async function loadTestModule(filePath: string): Promise<Record<string, unknown>> {
  const ext = path.extname(filePath)
  if (ext === '.cjs') {
    delete require.cache[filePath]
    return require(filePath)
  }
  // .js 文件：优先按 ESM 加载，失败回退 CJS
  try {
    const mod = await import(`${filePath}?t=${Date.now()}`)
    return mod as Record<string, unknown>
  } catch {
    delete require.cache[filePath]
    return require(filePath)
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`测试超时（${ms}ms）`)),
      ms
    )
    promise.then(
      (v) => {
        clearTimeout(timer)
        resolve(v)
      },
      (e) => {
        clearTimeout(timer)
        reject(e)
      }
    )
  })
}
