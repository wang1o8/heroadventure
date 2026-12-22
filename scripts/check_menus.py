from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(channel="chrome",headless=True,args=["--enable-unsafe-swiftshader"])
 t=b.new_page(viewport={"width":1440,"height":900})
 t.on('pageerror',lambda e: print('error',str(e)[:160]))
 t.on('response',lambda r: print('missing',r.status,r.url) if r.status>=400 else None)
 t.goto('http://127.0.0.1:5173/',wait_until='domcontentloaded')
 t.set_default_timeout(45000)
 try:
  for selector in ['.r-btn-primary','.r-btn-primary','.r-intro-skip','.story-dialog .r-btn-primary','.story-skip','.r-btn-primary','.r-row-card']:
   t.locator(selector).first.click()
   print(selector,flush=True)
  t.locator('.r-tracker').wait_for()
  t.wait_for_function("document.querySelector('#hero-face').naturalWidth>0")
  t.wait_for_function("document.querySelector('#status-text')?.innerText.includes('(1100)')", timeout=60000)
  t.wait_for_timeout(1200)
  print(t.locator('body').inner_text()[:650])
  t.screenshot(path='play.png')
  t.keyboard.press('i')
  t.set_default_timeout(6500)
  for page in ['stats','bag','quests','kungfu','life','relations','map','journal','shop','appearance','achievements','handbook','save']:
   t.locator('[data-menu="'+page+'"]').click()
   t.locator('[data-menu="'+page+'"][aria-pressed=true]').wait_for()
   t.wait_for_timeout(200)
   print(page,t.locator('.modal-backdrop:visible h2').first.inner_text())
   assert t.locator('.modal-backdrop:visible').count()==1
   if page=='relations':
    t.locator('[data-filter=calendar]').click()
    print(t.locator('#rel-count').inner_text())
    t.locator('#rel-search').fill('thon truong')
    print(t.locator('#rel-list').inner_text()[:270])
   if page=='life':
    for i in [1,2]:
     t.locator('.panel-lifeskills .char-tab').nth(i).click()
     t.wait_for_timeout(200)
     t.screenshot(path='menu-life'+str(i)+'.png')
   t.screenshot(path='menu-'+page+'.png')
  t.keyboard.press('Escape')
  t.keyboard.press('e')
  t.locator('.dlg-choice').first.wait_for()
  print(t.locator('#dlg-name').inner_text())
 finally:
  t.screenshot(path='menu-end.png')
  b.close()
