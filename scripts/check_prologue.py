"""Run against the built game with Python Playwright and Chromium installed."""
import os
import subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
server = subprocess.Popen(
    ['node', 'node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1',
     '--port', '5291', '--strictPort'], cwd=root, stdout=subprocess.PIPE,
)
try:
    assert server.stdout.readline(), 'Preview server failed to start'
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=os.environ.get('CHROMIUM_PATH'),
            args=['--enable-unsafe-swiftshader'],
        )
        page = browser.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto('http://127.0.0.1:5291/')
        for _ in range(4):
            page.locator('.r-btn-primary:visible').first.click()
        page.locator('.vid-hud-btn.primary').click()
        # No keyboard input or interaction with the NPCs during the prologue.
        stage = page.locator('.vn-story-stage')
        expect(stage).to_contain_text('Cuộc giao đấu trong rừng', timeout=25000)
        choices = stage.locator('.vn-choice-label:visible')
        expect(choices).to_have_count(4, timeout=180000)
        expect(choices.nth(0)).to_contain_text('Lạc Thiên Tuyết')
        expect(choices.nth(1)).to_contain_text('Hoa Thanh Thanh')
        choices.nth(1).click()
        expect(stage).not_to_contain_text('Bạn sẽ giúp ai?', timeout=10000)
        take_captive = choices.filter(has_text='Được, chúng ta đưa nàng đi cùng.')
        expect(take_captive).to_be_visible(timeout=180000)
        expect(choices).to_have_count(2)
        take_captive.click()
        expect(choices.filter(has_text='Phá Giáp Kình')).to_be_visible(timeout=180000)
        expect(choices).to_have_count(4)
        assert not errors, errors
finally:
    server.terminate()
    server.wait()
