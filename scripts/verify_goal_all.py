from playwright.sync_api import sync_playwright

errors = []
missing = []

with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True, args=["--enable-unsafe-swiftshader"])
    t = b.new_page(viewport={"width": 1440, "height": 900})
    t.on("pageerror", lambda e: (errors.append(str(e)[:200]), print("ERROR:", str(e)[:200], flush=True)))
    t.on("response", lambda r: (missing.append((r.status, r.url)), print("MISSING:", r.status, r.url, flush=True)) if r.status >= 400 else None)
    t.goto("http://127.0.0.1:5173/", wait_until="domcontentloaded")
    t.set_default_timeout(45000)
    try:
        # 1. Title Screen (MainMenuUI)
        t.locator(".orig-mm-logo").wait_for()
        t.wait_for_timeout(500)
        t.screenshot(path="goal-title.png")
        print("CAPTURED goal-title.png", flush=True)

        # 2. DLC Showcase Modal on Title Screen
        t.locator(".orig-mm-chip.dlc-on").click()
        t.locator(".orig-dlc-poster").first.wait_for()
        t.wait_for_timeout(300)
        t.screenshot(path="goal-dlc.png")
        print("CAPTURED goal-dlc.png", flush=True)
        t.locator(".orig-dlc-modal .btn-icon").click()

        # 3. Character Create Step 1: Difficulty Select (Diff0_vi..Diff100_vi)
        t.locator(".orig-mm-buttons .r-btn-primary").click()
        t.locator(".orig-diff-plaque").first.wait_for()
        t.wait_for_timeout(350)
        t.screenshot(path="goal-create-diff.png")
        print("CAPTURED goal-create-diff.png", flush=True)

        # 4. Character Create Step 2: Appearance + DLC3 + 5 Attrs + 3 Traits
        t.locator(".orig-diff-stage .r-btn-primary").click()
        t.locator(".orig-create-attrs").wait_for()
        t.wait_for_timeout(350)
        t.screenshot(path="goal-create-setup.png")
        print("CAPTURED goal-create-setup.png", flush=True)

        # 5. Character Create Step 3: RoleName
        t.locator(".orig-setup-stage .r-btn-primary").click()
        t.locator(".orig-rolename-inputs").wait_for()
        t.wait_for_timeout(300)
        t.screenshot(path="goal-create-name.png")
        print("CAPTURED goal-create-name.png", flush=True)

        # Proceed through Intro & Prologue into Map 1100
        for sel in [".orig-rolename-stage .r-btn-primary", ".r-intro-skip", ".story-dialog .r-btn-primary", ".story-skip", ".r-btn-primary", ".r-row-card"]:
            t.locator(sel).first.click()
        t.locator(".r-tracker").wait_for()
        t.wait_for_function("document.querySelector('#status-text')?.innerText.includes('1100')", timeout=60000)
        t.wait_for_timeout(1200)

        # Verify spawn position in 1100 is at entrance gate (around 4..7, 15..18)
        coord_1100 = t.locator("#coord-badge").text_content()
        print("SPAWN 1100 (near gate 4,16):", coord_1100, flush=True)

        # Open Minimap widget (colored preview + radar)
        t.locator("#mini-toggle").click()
        t.wait_for_timeout(300)
        t.screenshot(path="goal-play-minimap.png")
        print("CAPTURED goal-play-minimap.png", flush=True)

        # 6. Overworld Region Map (Image 1!)
        t.locator("#btn-worldmap").click()
        t.locator(".ow-canvas-frame").wait_for()
        t.wait_for_timeout(450)
        t.screenshot(path="goal-overworld.png")
        print("CAPTURED goal-overworld.png", flush=True)

        # 7. Colored Area Minimap (1100 — Image 2 with color & pins!)
        t.locator('#wm-mode-tabs button[data-mode="area"]').click()
        t.locator(".area-map-frame").wait_for()
        t.wait_for_timeout(450)
        t.screenshot(path="goal-area-minimap.png")
        print("CAPTURED goal-area-minimap.png", flush=True)

        # 8. Colored Area Minimap (20200 Đại Lương Thành — 23 pins!)
        t.locator('#area-select-bar button[data-aid="20200"]').click()
        t.wait_for_timeout(400)
        t.screenshot(path="goal-area-daliang.png")
        print("CAPTURED goal-area-daliang.png", flush=True)

        # 9. Continent Overview Map (bg_3.jpg)
        t.locator('#wm-mode-tabs button[data-mode="continent"]').click()
        t.wait_for_timeout(400)
        t.screenshot(path="goal-continent.png")
        print("CAPTURED goal-continent.png", flush=True)

        # 10. Test Gateway Spawn when entering Đại Lương Thành (20200) from Trung Châu Overworld!
        t.locator('.continent-pin', has_text='Trung Châu').click()
        t.wait_for_timeout(350)
        t.screenshot(path="goal-overworld-zhongzhou.png")
        print("CAPTURED goal-overworld-zhongzhou.png", flush=True)
        # Click Đại Lương Thành pin then click Tiến vào!
        t.locator('.ow-loc-hit', has_text='Đại Lương Thành').click()
        t.wait_for_timeout(250)
        t.locator('.ow-enter-btn').click()
        t.wait_for_function("document.querySelector('#status-text')?.innerText.includes('20200')", timeout=60000)
        t.wait_for_timeout(800)
        coord_20200 = t.locator("#coord-badge").text_content()
        print("SPAWN 20200 (near gate 90,28):", coord_20200, flush=True)
        t.screenshot(path="goal-daliang-gate-spawn.png")

        # Test indoor map spawn (1104 Nhà trưởng thôn from 1100 via Area Map!)
        t.locator("#btn-worldmap").click()
        t.locator('#wm-mode-tabs button[data-mode="area"]').click()
        t.locator('#area-select-bar button[data-aid="1100"]').click()
        t.wait_for_timeout(300)
        t.locator('.area-pin', has_text='Nhà trưởng thôn').click()
        t.wait_for_function("document.querySelector('#status-text')?.innerText.includes('1104')", timeout=60000)
        t.wait_for_timeout(600)
        coord_1104 = t.locator("#coord-badge").text_content()
        print("SPAWN 1104 (near doorway 0,4):", coord_1104, flush=True)

        # 11. Open Gia Viên (DLC1 Fief) Modal via top-right HUD button
        t.locator('.journal-tools button[title*="Gia Viên"]').click()
        t.locator(".panel-fief").wait_for()
        t.wait_for_timeout(350)
        t.screenshot(path="goal-fief.png")
        print("CAPTURED goal-fief.png", flush=True)

        print(f"DONE: {len(errors)} JS errors, {len(missing)} HTTP>=400", flush=True)
    finally:
        b.close()
