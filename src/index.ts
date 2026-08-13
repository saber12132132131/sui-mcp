#!/usr/bin/env node
/**
 * sui-mcp — 微信小程序自动化测试 + 自动部署 CICD 的 MCP server
 *
 * 用法：
 *   1. npm run build
 *   2. 配置 .env（复制 .env.example，配置 DEVTOOLS_CLI_PATH 等）
 *   3. 在 MCP 客户端（Claude Desktop / Cursor 等）配置：
 *      {
 *        "mcpServers": {
 *          "sui-mcp": {
 *            "command": "node",
 *            "args": ["D:/work/claude_code_projects/sui-mcp/dist/index.js"]
 *          }
 *        }
 *      }
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { registerTools } from './tools.js'
import { loadConfig } from './config.js'

async function main(): Promise<void> {
  const config = loadConfig()
  const server = new McpServer({
    name: 'sui-mcp',
    version: '0.1.0'
  })

  registerTools(server)

  // 启动日志（stderr，避免污染 stdio 协议）
  console.error(`[sui-mcp] 启动完成`)
  console.error(
    `[sui-mcp] 开发者工具 CLI: ${config.devtoolsCliPath || '（未找到，测试/CICD 降级功能将受限）'}`
  )
  console.error(
    `[sui-mcp] CICD 通道: ${config.uploadKeyPath ? 'miniprogram-ci + CLI 降级' : '开发者工具 CLI（未配置上传密钥）'}`
  )

  const transport = new StdioServerTransport()
  await server.connect(transport)
}

main().catch((e) => {
  console.error(`[sui-mcp] 启动失败: ${e instanceof Error ? e.message : String(e)}`)
  process.exit(1)
})
