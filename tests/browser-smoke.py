"""Isolated UI regression; run after npm run build and npm run preview -- --port 4173.
No production requests. Requires Python Playwright plus Chromium."""
from playwright.sync_api import sync_playwright
import os, json

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'), headless=True, args=['--no-sandbox'])
    ctx=browser.new_context(viewport={'width':1365,'height':900}, timezone_id='Asia/Shanghai')
    writes=[]; errors=[]
    page=ctx.new_page()
    page.on('pageerror',lambda exc: errors.append(str(exc)))
    def api(route):
        if route.request.method != 'GET': writes.append(route.request.url)
        route.fulfill(status=200,content_type='application/json',body=json.dumps({'ok':True,'tasks':[],'ips':[]}))
    page.route('**/api/**',api)
    page.goto('http://127.0.0.1:4173/')
    page.get_by_role('button',name='填入示例').click()
    original=page.locator('textarea').first.input_value()
    page.get_by_role('button',name='下一步：核对内容').click()
    page.get_by_text('同学需要填写的项',exact=False).wait_for()
    inputs=lambda: page.locator('input').evaluate_all('(els)=>els.map(x=>x.value)')
    vals=inputs()
    assert '获奖等级' in vals and '学号' in vals
    assert not any('证书照片' in v or '联系电话' in v for v in vals),vals
    assert page.get_by_text('原文明确列出',exact=False).count() > 0
    page.get_by_role('button',name='返回上一步').click()
    page.get_by_role('button',name='收图片/照片').click()
    page.get_by_role('button',name='下一步：核对内容').click()
    assert '请上传要求的图片/照片' in inputs()
    page.get_by_role('button',name='返回上一步').click()
    page.get_by_role('button',name='Word 表格填报').click()
    page.get_by_role('button',name='下一步：核对内容').click()
    assert '请上传要求的图片/照片' not in inputs()
    page.get_by_role('button',name='返回上一步').click()
    page.get_by_role('button',name='发通知/填表').click()
    assert page.locator('textarea').first.input_value()== original
    page.get_by_role('button',name='下一步：核对内容').click()
    assert '获奖等级' in inputs() and '请上传要求的图片/照片' not in inputs()
    page.get_by_role('button',name='同学端预览').click()
    page.get_by_role('dialog',name='同学端手机预览').wait_for()
    page.get_by_text('正在预览同学端',exact=False).wait_for()
    assert not writes, writes
    page.screenshot(path='/tmp/nv-preview.png')
    page.get_by_role('button',name='关闭预览').click()
    page.get_by_text('草稿已保存',exact=False).wait_for()
    page.reload()
    assert '获奖等级' in inputs()
    assert page.get_by_text('草稿已保存',exact=False).count()
    assert not writes and not errors,(writes,errors)
    ctx.close()
    browser.close()
    print('PASS: source retained, mode isolation, no fabricated certificate/phone, source badge, student preview read-only, draft refresh, zero network writes')
