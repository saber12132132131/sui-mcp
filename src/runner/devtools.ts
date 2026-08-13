/**
 * 微信开发者工具 CLI 封装（open / build-npm / islogin 等）
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { loadConfig } from '../config.js'

const execFileAsync = promisify(execFile)

export interface LoginStatus {
  loggedIn: boolean
  raw: string
}

export interface OpenResult {
  opened: boolean
  raw: string
}

export interface BuildNpmResult {
  built: boolean
  raw: string
}

function cliPath(): string {
  const cfg = loadConfig()
  if (cfg.devtoolsCliPath && fs.existsSync(cfg.devtoolsCliPath)) {
    return cfg.devtoolsCliPath
  }
  throw new Error('未找到微信开发者工具 CLI（DEVTOOLS_CLI_PATH 未配置或路径不存在）')
}

async function runCli(args: string[]): Promise<string> {
  const cli = cliPath()
  return execFileAsync(cli, args, { timeout: 120000, windowsHide: true }).then(
    (r) => r.stdout + r.stderr,
    (e) => {
      throw new Error(`开发者工具 CLI 执行失败: ${e.message}`)
    }
  )
}

/** 在开发者工具中打开项目 */
export async function openProject(projectPath: string): Promise<OpenResult> {
  const resolved = path.resolve(projectPath)
  if (!fs.existsSync(path.join(resolved, 'project.config.json'))) {
    throw new Error(`不是有效的小程序项目（缺少 project.config.json）: ${resolved}`)
  }
  const raw = await runCli(['open', '--project', resolved])
  return { opened: true, raw }
}

/** 构建 npm */
export async function buildNpm(projectPath: string): Promise<BuildNpmResult> {
  const resolved = path.resolve(projectPath)
  const raw = await runCli(['build-npm', '--project', resolved])
  return { built: true, raw }
}

/** 查询工具登录状态 */
export async function loginStatus(): Promise<LoginStatus> {
  const raw = await runCli(['islogin'])
  return { loggedIn: raw.includes('true') || raw.includes('yes'), raw }
}
