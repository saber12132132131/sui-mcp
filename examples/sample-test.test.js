/**
 * sui-mcp 测试用例模板
 * 复制到目标小程序项目的 mcp-tests/ 目录下，命名 <名称>.test.js
 *
 * 导出函数签名：
 *   module.exports = async ({ miniProgram, ctx }) => { ... }
 *
 * miniProgram: miniprogram-automator 的 MiniProgram 实例
 *   - await miniProgram.reLaunch('/pages/index/index') 打开页面并返回 page
 *   - await miniProgram.currentPage() 获取当前页面
 *   - page.$('.selector') 查找元素（支持标准 CSS 选择器）
 *   - el.tap() / el.input('text') / el.text() / el.attribute('x') ...
 *   - page.waitFor(ms) 等待
 *
 * ctx 工具：
 *   - ctx.assert(condition, message) 断言，失败则测试失败
 *   - ctx.text(page, selector) 获取元素文本
 *   - ctx.exists(page, selector) 元素是否存在
 *   - ctx.evaluate(page, fn) 页面上下文执行
 *   - ctx.screenshot(page, name) 截图（保存到报告目录）
 *   - ctx.page('/pages/...') 打开页面
 *
 * 测试失败/断言失败会在报告中体现，可用 test_screenshot 留证。
 */

module.exports = async ({ miniProgram, ctx }) => {
  // 1. 打开首页
  const page = await miniProgram.reLaunch('/pages/index/index')
  await page.waitFor(800)

  // 2. 断言页面元素
  ctx.assert(
    await ctx.exists(page, '.home-title'),
    '首页应包含 .home-title 元素'
  )

  // 3. 交互：点击按钮后断言反馈
  const btn = await page.$('.login-btn')
  ctx.assert(btn, '应存在登录按钮 .login-btn')
  await btn.tap()
  await page.waitFor(500)
  ctx.assert(
    await ctx.exists(page, '.login-success'),
    '点击登录后应显示成功状态'
  )

  // 4. 截图留证
  await ctx.screenshot(page, 'home-login')
}
