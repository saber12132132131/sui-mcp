/**
 * CICD 执行器：miniprogram-ci（有上传密钥）与开发者工具 CLI（无密钥）双通道自动降级
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createRequire } from 'node:module'
import { loadConfig } from '../config.js'

const require = createRequire(import.meta.url)
const execFileAsync = promisify(execFile)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let miniprogramCi: any = null
try {
  miniprogramCi = require('miniprogram-ci')
} catch {
  miniprogramCi = null
}

export interface ProjectInfo {
  appid: string
  projectName: string
  compileType: string
  miniprogramRoot: string
  hasUploadKey: boolean
  uploadKeyPath: string
  version: string
}

export interface UploadResult {
  channel: 'miniprogram-ci' | 'devtools-cli'
  version: string
  desc: string
  output?: string
  qrCodePath?: string
}

/** 读取小程序项目信息 */
export function getProjectInfo(projectPath: string): ProjectInfo {
  const resolved = path.resolve(projectPath)
  const configPath = path.join(resolved, 'project.config.json')
  if (!fs.existsSync(configPath)) {
    throw new Error(`project.config.json 不存在: ${configPath}`)
  }
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'))
  const cfg = loadConfig()
  return {
    appid: config.appid || '',
    projectName: config.projectname || path.basename(resolved),
    compileType: config.compileType || 'miniprogram',
    miniprogramRoot: path.join(resolved, config.miniprogramRoot || ''),
    hasUploadKey: !!cfg.uploadKeyPath && fs.existsSync(cfg.uploadKeyPath),
    uploadKeyPath: cfg.uploadKeyPath,
    version: config.version || '1.0.0'
  }
}

/** 自动递增版本号：1.2.3 -> 1.2.4 */
export function bumpVersion(version: string): string {
  const parts = version.split('.').map((n) => parseInt(n, 10) || 0)
  while (parts.length < 3) parts.push(0)
  parts[2] += 1
  return parts.join('.')
}

/** 判断是否有可用的开发者工具 CLI */
function cliPath(): string {
  const cfg = loadConfig()
  if (cfg.devtoolsCliPath && fs.existsSync(cfg.devtoolsCliPath)) {
    return cfg.devtoolsCliPath
  }
  return ''
}

function runCli(args: string[]): Promise<string> {
  const cli = cliPath()
  if (!cli) {
    throw new Error('未找到微信开发者工具 CLI（DEVTOOLS_CLI_PATH 未配置或路径不存在）')
  }
  return execFileAsync(cli, args, { timeout: 120000, windowsHide: true }).then(
    (r) => r.stdout + r.stderr,
    (e) => {
      throw new Error(`开发者工具 CLI 执行失败: ${e.message}`)
    }
  )
}

/** 生成预览二维码（miniprogram-ci 优先，降级开发者工具 CLI） */
export async function preview(
  projectPath: string,
  desc = 'sui-mcp 预览',
  qrOutputPath?: string
): Promise<UploadResult> {
  const info = getProjectInfo(projectPath)
  const cfg = loadConfig()
  const qrPath = qrOutputPath || path.resolve(process.cwd(), 'reports', `preview-${Date.now()}.png`)
  fs.mkdirSync(path.dirname(qrPath), { recursive: true })

  if (info.hasUploadKey && miniprogramCi) {
    const project = new miniprogramCi.Project({
      appid: info.appid,
      type: info.compileType === 'game' ? 'game' : 'miniProgram',
      projectPath,
      privateKeyPath: info.uploadKeyPath,
      ignores: ['node_modules/**', 'dist/**', 'reports/**']
    })
    await miniprogramCi.preview({
      project,
      desc,
      qrFormat: 'image',
      qrOutputDest: qrPath,
      robot: cfg.ciRobot,
      setting: { es6: true, minify: true }
    })
    return { channel: 'miniprogram-ci', version: info.version, desc, qrCodePath: qrPath }
  }

  // 降级：开发者工具 CLI auto-preview
  await runCli([
    'auto-preview',
    '--project', path.resolve(projectPath),
    '--qr-output', qrPath,
    '--desc', desc
  ])
  return { channel: 'devtools-cli', version: info.version, desc, qrCodePath: qrPath }
}

/** 上传代码（miniprogram-ci 优先，降级开发者工具 CLI） */
export async function upload(
  projectPath: string,
  version: string,
  desc = 'sui-mcp 自动上传',
  robot?: number
): Promise<UploadResult> {
  const info = getProjectInfo(projectPath)
  const cfg = loadConfig()
  const finalRobot = robot ?? cfg.ciRobot

  if (info.hasUploadKey && miniprogramCi) {
    const project = new miniprogramCi.Project({
      appid: info.appid,
      type: info.compileType === 'game' ? 'game' : 'miniProgram',
      projectPath,
      privateKeyPath: info.uploadKeyPath,
      ignores: ['node_modules/**', 'dist/**', 'reports/**']
    })
    await miniprogramCi.upload({
      project,
      version,
      desc,
      robot: finalRobot,
      setting: { es6: true, minify: true }
    })
    return { channel: 'miniprogram-ci', version, desc }
  }

  // 降级：开发者工具 CLI upload（需要工具已扫码登录）
  const output = await runCli([
    'upload',
    '--project', path.resolve(projectPath),
    '-v', version,
    '-d', desc
  ])
  return { channel: 'devtools-cli', version, desc, output }
}

/** 自动 bump 版本并上传 */
export async function uploadLatest(projectPath: string, desc?: string): Promise<UploadResult> {
  const info = getProjectInfo(projectPath)
  const nextVersion = bumpVersion(info.version)
  return upload(projectPath, nextVersion, desc || `sui-mcp v${nextVersion}`)
}
