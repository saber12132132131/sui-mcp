const automator = require('miniprogram-automator')

async function main() {
  const miniProgram = await automator.launch({
    projectPath: 'D:/work/claude_code_projects/sui-components/examples',
    cliPath: 'D:/dev_tools/Tencent/微信web开发者工具-稳定版/cli.bat',
    port: 9420
  })
  console.log('launch ok')

  miniProgram.on('console', (msg) => {
    console.log('[console]', msg.type, ':', msg.args ? msg.args.map((a) => a.value || a).join(' ') : '')
  })

  const page = await miniProgram.reLaunch('/pages/index/index')
  console.log('reLaunch ok, page:', page.path)
  await page.waitFor(1500)

  const info = await page.evaluate(() => {
    const root = document.querySelector('.demo-home')
    return {
      hasRoot: !!root,
      htmlLen: root ? root.innerHTML.length : 0,
      bodyLen: document.body ? document.body.innerHTML.length : -1
    }
  })
  console.log('页面内容:', JSON.stringify(info))

  const fs = require('fs')
  fs.mkdirSync('reports', { recursive: true })
  await page.screenshot({ path: 'reports/demo-home.png' })
  console.log('截图已保存: reports/demo-home.png')

  await miniProgram.close()
}
main().catch((e) => {
  console.error('FAIL:', e.message)
  process.exit(1)
})
