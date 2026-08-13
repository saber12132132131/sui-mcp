/**
 * sui-mcp 配置：环境变量 + 项目目录 .env 文件（简易解析，不依赖 dotenv）
 */
import fs from 'node:fs'
import path from 'node:path'

export interface SuiConfig {
  /** 微信开发者工具 CLI 路径 */
  devtoolsCliPath: string
  /** 自动化服务端口 */
  devtoolsPort: number
  /** 上传密钥路径（可选） */
  uploadKeyPath: string
  /** 私钥密码（可选） */
  uploadKeyPassword: string
  /** 默认 CI 机器人编号 */
  ciRobot: number
  /** 报告输出目录 */
  reportDir: string
}

const DEFAULTS: SuiConfig = {
  devtoolsCliPath: '',
  devtoolsPort: 9420,
  uploadKeyPath: '',
  uploadKeyPassword: '',
  ciRobot: 1,
  reportDir: ''
}

/** 常见开发者工具 CLI 安装路径（Windows） */
const COMMON_CLI_PATHS = [
  'D:/dev_tools/Tencent/微信web开发者工具-稳定版/cli.bat',
  'C:/Program Files (x86)/Tencent/微信web开发者工具/cli.bat',
  'C:/Program Files/Tencent/微信开发者工具/cli.bat',
  'C:/Program Files (x86)/Tencent/微信开发者工具/cli.bat'
]

/** 探测可用的开发者工具 CLI */
export function detectDevtoolsCli(): string {
  for (const p of COMMON_CLI_PATHS) {
    try {
      fs.accessSync(p, fs.constants.X_OK)
      return p
    } catch {
      // continue
    }
  }
  return ''
}

/** 解析 .env 文件内容（KEY=VALUE，支持 # 注释与引号） */
function parseEnvFile(content: string): Record<string, string> {
  const result: Record<string, string> = {}
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq <= 0) continue
    const key = line.slice(0, eq).trim()
    let value = line.slice(eq + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    result[key] = value
  }
  return result
}

let cached: SuiConfig | null = null

/** 加载配置（带缓存） */
export function loadConfig(): SuiConfig {
  if (cached) return cached
  const env: Record<string, string> = {}
  const envPath = path.resolve(process.cwd(), '.env')
  if (fs.existsSync(envPath)) {
    Object.assign(env, parseEnvFile(fs.readFileSync(envPath, 'utf8')))
  }
  const pick = (key: string): string =>
    process.env[key] ?? env[key] ?? ''

  const config: SuiConfig = {
    devtoolsCliPath: pick('DEVTOOLS_CLI_PATH') || detectDevtoolsCli(),
    devtoolsPort: parseInt(pick('DEVTOOLS_PORT') || String(DEFAULTS.devtoolsPort), 10) || DEFAULTS.devtoolsPort,
    uploadKeyPath: pick('WX_UPLOAD_KEY_PATH'),
    uploadKeyPassword: pick('WX_UPLOAD_KEY_PASSWORD'),
    ciRobot: parseInt(pick('WX_CI_ROBOT') || String(DEFAULTS.ciRobot), 10) || DEFAULTS.ciRobot,
    reportDir: pick('SUI_REPORT_DIR') || DEFAULTS.reportDir
  }
  cached = config
  return config
}

/** 重置缓存（测试用） */
export function resetConfigCache(): void {
  cached = null
}
