/**
 * 跨平台微信开发者工具 CLI 执行封装。
 *
 * 背景：Node.js >= 20.12 修复 CVE-2024-27980 后，Windows 上 child_process.spawn/execFile
 * 不再隐式用 cmd.exe 包装 .bat/.cmd 文件，直接执行会抛 spawn EINVAL（errno: -4071）。
 *
 * 方案选择：
 *   - shell: true 虽能规避 EINVAL，但参数不经过安全 quoting，含空格的路径会被错误拆分（实测）。
 *   - 因此改用 cmd.exe /c 包装（execFile 参数数组，shell 默认关闭）：Node 会对每个参数做
 *     Windows 引号转义，含空格/中文的路径也能完整传入，且不引入 shell 注入面。
 */
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

/** 是否为 Windows 批处理文件（需要用 cmd.exe 包装） */
export function isWindowsBatch(file: string): boolean {
  return process.platform === 'win32' && /\.(bat|cmd)$/i.test(file)
}

/**
 * 执行 CLI 文件，返回 stdout / stderr。
 * - .bat/.cmd（Windows）：用 cmd.exe /c 包装；
 * - 其他（/bin、.exe 等）：直接执行。
 */
export async function runCliFile(
  cli: string,
  args: string[],
  options: { timeout?: number; windowsHide?: boolean } = {}
): Promise<{ stdout: string; stderr: string }> {
  const baseOpts = { timeout: 120000, windowsHide: true, ...options }
  if (isWindowsBatch(cli)) {
    return execFileAsync('cmd.exe', ['/c', cli, ...args], baseOpts)
  }
  return execFileAsync(cli, args, baseOpts)
}