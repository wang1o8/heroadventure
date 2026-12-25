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
        for selector in [
            ".orig-mm-buttons .r-btn-primary",
            ".orig-diff-stage .r-btn-primary",
            ".orig-setup-stage .r-btn-primary",
            ".orig-rolename-stage .r-btn-primary",
            ".r-intro-skip",
            ".story-dialog .r-btn-primary",
            ".story-skip",
            ".r-btn-primary",
            ".r-row-card",
        ]:
            t.locator(selector).first.click()
            print("click", selector, flush=True)
        t.locator(".r-tracker").wait_for()
        t.wait_for_function("document.querySelector('#hero-face').naturalWidth>0")
        t.wait_for_function("document.querySelector('#status-text')?.innerText.includes('1100')", timeout=60000)
        t.wait_for_timeout(1000)
        t.screenshot(path="play.png")
        t.keyboard.press("i")
        t.set_default_timeout(8000)

        pages = [
            "stats", "bag", "kungfu", "meridian", "life",
            "relations", "journal", "map", "save",
        ]
        for page in pages:
            t.locator(f'[data-menu="{page}"]').click()
            t.locator(f'[data-menu="{page}"][aria-pressed=true]').wait_for()
            t.wait_for_timeout(300)
            h2 = t.locator(".modal-backdrop:visible h2").first.inner_text()
            print(f"TAB {page:13s} -> {h2}", flush=True)
            assert t.locator(".modal-backdrop:visible").count() == 1, f"Expected 1 modal for {page}"
            t.screenshot(path=f"menu-{page}.png")

            # Capture key restored sub-tabs as well
            if page == "handbook":
                t.locator(".panel-book .rel-tools button", has_text="Kết cục").click()
                t.wait_for_timeout(350)
                t.screenshot(path="menu-handbook-endings.png")
            elif page == "appearance":
                t.locator(".panel-book .rel-tools button", has_text="Thú cưng").click()
                t.wait_for_timeout(300)
                t.screenshot(path="menu-pets.png")
            elif page == "shop":
                t.locator(".panel-shop .rel-tools button", has_text="Chế tạo").click()
                t.wait_for_timeout(300)
                t.screenshot(path="menu-craft.png")
            elif page == "journal":
                t.locator(".panel-journal .orig-note-toggle", has_text="Treo thưởng").click()
                t.wait_for_timeout(250)
                t.screenshot(path="menu-bounty.png")

        t.keyboard.press("Escape")
        t.wait_for_timeout(200)
        print(f"DONE: {len(errors)} JS errors, {len(missing)} HTTP>=400", flush=True)
    finally:
        b.close()
