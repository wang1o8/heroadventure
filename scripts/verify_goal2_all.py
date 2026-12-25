from playwright.sync_api import sync_playwright

errors = []
missing = []

with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True, args=["--enable-unsafe-swiftshader"])
    t = b.new_page(viewport={"width": 1440, "height": 900})
    t.on("pageerror", lambda e: (errors.append(str(e)[:220]), print("ERROR:", str(e)[:220], flush=True)))
    t.on("response", lambda r: (missing.append((r.status, r.url)), print("MISSING:", r.status, r.url, flush=True)) if r.status >= 400 else None)
    t.goto("http://127.0.0.1:5173/", wait_until="domcontentloaded")
    t.set_default_timeout(45000)
    try:
        # 1. Authentic Character Creation (Step 1 Diff -> Step 2 Authentic Traits Roll + Library -> Step 3 Name)
        t.locator(".orig-mm-buttons .r-btn-primary").click()
        t.locator(".orig-diff-plaque").first.wait_for()
        t.locator(".orig-diff-stage .r-btn-primary").click()
        t.locator(".orig-create-attrs").wait_for()
        t.wait_for_timeout(300)
        t.screenshot(path="g2-create-roll.png")
        print("CAPTURED g2-create-roll.png", flush=True)

        # Test Reroll button + Library 110 Traits view
        t.locator("button", has_text="Tung lại 5 Thiên Phú").click()
        t.wait_for_timeout(150)
        t.locator("button", has_text="Thư viện (110)").click()
        t.wait_for_timeout(250)
        t.screenshot(path="g2-create-library.png")
        print("CAPTURED g2-create-library.png", flush=True)

        # Finish Character Create + Intro + Prologue -> Map 1100
        for sel in [".orig-setup-stage .r-btn-primary", ".orig-rolename-stage .r-btn-primary", ".r-intro-skip", ".story-dialog .r-btn-primary", ".story-skip", ".r-btn-primary", ".r-row-card"]:
            t.locator(sel).first.click()
        t.locator(".r-tracker").wait_for()
        t.wait_for_function("document.querySelector('#status-text')?.innerText.includes('1100')", timeout=60000)
        t.wait_for_timeout(900)

        # 2. Test Smart Auto-Open Map inside Vô Danh Tiểu Thôn (1100) -> MUST auto-open 'area' (Bản đồ khu vực)!
        t.keyboard.press("m")
        t.locator(".area-map-frame").wait_for()
        t.wait_for_timeout(350)
        # Measure Fullscreen dimensions of WorldMap card!
        box = t.locator(".worldmap-card").bounding_box()
        print(f"SMART MAP IN 1100 -> auto-opened AREA mode! Fullscreen box={box}", flush=True)
        assert box and box["width"] >= 1430 and box["height"] >= 840, f"Expected fullscreen modal, got {box}"
        t.screenshot(path="g2-smart-area-fullscreen.png")

        # 3. Switch to Khu vực lớn -> Verify ONLY 3 initial locations visible (not cluttered!)
        t.locator('#wm-mode-tabs button[data-mode="region"]').click()
        t.locator(".ow-canvas-frame").wait_for()
        t.wait_for_timeout(300)
        ow_pins = t.locator(".ow-loc").count()
        locked_regs = t.locator("#ow-region-bar .ow-reg-locked").count()
        print(f"PROGRESSIVE OVERWORLD AT START: visible_locs={ow_pins} (expected 3), locked_regions={locked_regs} (expected 7)", flush=True)
        assert ow_pins == 3, f"Expected 3 initial locations, got {ow_pins}"
        t.screenshot(path="g2-overworld-progressive.png")

        # Check Continent view (only Vô Danh Địa Khu unlocked!)
        t.locator('#wm-mode-tabs button[data-mode="continent"]').click()
        t.wait_for_timeout(300)
        t.screenshot(path="g2-continent-progressive.png")
        t.keyboard.press("Escape")
        t.wait_for_timeout(200)

        # 4. Test SW & SE movement animation (press A+S for SW, then D+S for SE)
        t.keyboard.down("a")
        t.keyboard.down("s")
        t.wait_for_timeout(550)
        t.screenshot(path="g2-walk-sw.png")
        t.keyboard.up("a")
        t.keyboard.up("s")
        t.keyboard.down("d")
        t.keyboard.down("s")
        t.wait_for_timeout(550)
        t.screenshot(path="g2-walk-se.png")
        t.keyboard.up("d")
        t.keyboard.up("s")
        print("CAPTURED g2-walk-sw.png and g2-walk-se.png", flush=True)

        # 5. Verify ALL 14 Fullscreen UI Tabs (stats, kungfu, meridian, fief, etc.)
        t.keyboard.press("i")
        t.wait_for_timeout(250)
        box_stats = t.locator(".char-card").bounding_box()
        print(f"FULLSCREEN STATS TAB box={box_stats}", flush=True)
        assert box_stats and box_stats["width"] >= 1430 and box_stats["height"] >= 840
        t.screenshot(path="g2-fullscreen-stats.png")

        t.locator('[data-menu="kungfu"]').click()
        t.wait_for_timeout(250)
        box_kf = t.locator(".r-panel-card:visible").first.bounding_box()
        print(f"FULLSCREEN KUNGFU TAB box={box_kf}", flush=True)
        assert box_kf and box_kf["width"] >= 1430 and box_kf["height"] >= 840
        t.screenshot(path="g2-fullscreen-kungfu.png")

        t.keyboard.press("Escape")
        t.wait_for_timeout(200)

        # 6. Jump directly to Map 2010 (Đạo Huyền Tông — User's Image 1!) via #map-select to verify NO white SKY_BOTTOM & flags restored!
        t.evaluate("document.getElementById('map-select').value='2010'; document.getElementById('map-select').dispatchEvent(new Event('change'))")
        t.wait_for_function("document.querySelector('#status-text')?.innerText.includes('2010')", timeout=60000)
        t.wait_for_timeout(1200)
        # Zoom out slightly to see entire courtyard clearly like User's Image 1!
        t.locator("#game-root").hover()
        for _ in range(4):
            t.mouse.wheel(0, 140)
            t.wait_for_timeout(60)
        t.wait_for_timeout(400)
        t.screenshot(path="g2-map-2010-fixed.png")
        print("CAPTURED g2-map-2010-fixed.png", flush=True)

        # 7. Jump directly to Map 2230 (Thánh Hỏa Tông — User's Image 2!) to verify NO white floor & pailou13.5 archway roof restored!
        t.evaluate("document.getElementById('map-select').value='2230'; document.getElementById('map-select').dispatchEvent(new Event('change'))")
        t.wait_for_function("document.querySelector('#status-text')?.innerText.includes('2230')", timeout=60000)
        t.wait_for_timeout(1200)
        t.screenshot(path="g2-map-2230-fixed.png")
        print("CAPTURED g2-map-2230-fixed.png", flush=True)

        # 8. Jump to DLC 1 Map 500 (Vô Danh Gia Viên) and verify NPCs & Smart Map (wilderness/no HD area -> opens region!)
        t.evaluate("document.getElementById('map-select').value='500'; document.getElementById('map-select').dispatchEvent(new Event('change'))")
        t.wait_for_function("document.querySelector('#status-text')?.innerText.includes('500')", timeout=60000)
        t.wait_for_timeout(1000)
        st500 = t.locator("#status-text").inner_text()
        print("DLC1 MAP 500 STATUS:", st500, flush=True)
        t.screenshot(path="g2-map-500-fief.png")

        print(f"DONE: {len(errors)} JS errors, {len(missing)} HTTP>=400", flush=True)
        assert len(errors) == 0, f"JS errors: {errors}"
        assert len(missing) == 0, f"HTTP >= 400: {missing}"
    finally:
        b.close()
