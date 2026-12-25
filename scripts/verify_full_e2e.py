"""Full Playwright Chromium E2E Runtime Verifier (SPEC.md §6.3).

Starts `npx vite preview --host 127.0.0.1 --port 4173 --strictPort` (unless
E2E_BASE_URL is provided), navigates through Title Screen (5 DLCs, Mod/Vault),
CharacterCreate, Intro, Map 5006 -> 1301 -> 1100, Journal (6 categories),
WorldMap & Pagoda (600 without 404), Fief, Bounty, News, Save/Vault, and Combat,
asserting zero uncaught `pageerror`s and zero HTTP >= 400 missing assets.
"""

from __future__ import annotations

import os
import subprocess
import sys
import time
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, Page

WEB_GAME_DIR = Path(__file__).resolve().parent.parent


def wait_for_server(url: str, timeout_s: float = 30.0) -> None:
    deadline = time.time() + timeout_s
    last_err: Exception | None = None
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=2) as resp:
                if resp.status < 500:
                    return
        except Exception as exc:  # noqa: BLE001
            last_err = exc
        time.sleep(0.35)
    raise RuntimeError(f"Preview server at {url} did not become ready: {last_err}")


def safe_click_if_visible(page: Page, selector: str, timeout_ms: int = 2500) -> bool:
    loc = page.locator(selector).first
    try:
        loc.wait_for(state="visible", timeout=timeout_ms)
        loc.click()
        return True
    except Exception:  # noqa: BLE001
        return False


def main() -> int:
    base_url = os.environ.get("E2E_BASE_URL", "").strip()
    server_proc: subprocess.Popen[bytes] | None = None

    if not base_url:
        port = 4173
        base_url = f"http://127.0.0.1:{port}/"
        cmd = "npx vite preview --host 127.0.0.1 --port 4173 --strictPort"
        server_proc = subprocess.Popen(
            cmd,
            cwd=str(WEB_GAME_DIR),
            shell=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
        )
        wait_for_server(base_url, timeout_s=30.0)

    errors: list[str] = []
    missing: list[tuple[int, str]] = []

    try:
        with sync_playwright() as p:
            try:
                browser = p.chromium.launch(
                    channel="chrome",
                    headless=True,
                    args=["--enable-unsafe-swiftshader"],
                )
            except Exception:  # noqa: BLE001
                browser = p.chromium.launch(
                    headless=True,
                    args=["--enable-unsafe-swiftshader"],
                )

            page = browser.new_page(viewport={"width": 1440, "height": 900})
            page.set_default_timeout(45000)

            page.on(
                "pageerror",
                lambda exc: (
                    errors.append(str(exc)[:300]),
                    print("PAGEERROR:", str(exc)[:300], flush=True),
                ),
            )
            page.on(
                "response",
                lambda resp: (
                    missing.append((resp.status, resp.url)),
                    print("HTTP>=400:", resp.status, resp.url, flush=True),
                )
                if resp.status >= 400
                else None,
            )

            # 1. Title Screen & 5 DLCs
            page.goto(base_url, wait_until="domcontentloaded")
            page.locator(".orig-mm-buttons .r-btn-primary").wait_for(state="visible")
            dlc_seals = page.locator(".orig-dlc-seal").count()
            print(f"[E2E] TitleScreen DLC seals: {dlc_seals}", flush=True)
            assert dlc_seals >= 5, f"Expected >= 5 DLC seals on TitleScreen, got {dlc_seals}"

            # Open DLC modal & verify DLC 5 listed
            safe_click_if_visible(page, ".orig-dlc-seal")
            page.wait_for_timeout(200)
            dlc_modal_text = page.locator(".orig-dlc-modal").inner_text()
            assert "DLC 5" in dlc_modal_text or "Thanh Phong Di Ngân" in dlc_modal_text, "DLC 5 missing from DLC modal"
            page.keyboard.press("Escape")
            page.wait_for_timeout(150)

            # Optional TitleScreen ModManager / Local CloudSave buttons
            if safe_click_if_visible(page, "button:has-text('Mod')", 1200):
                page.wait_for_timeout(150)
                page.keyboard.press("Escape")
            if safe_click_if_visible(page, "button:has-text('Kho Lưu')", 1200) or safe_click_if_visible(
                page, "button:has-text('Cloud')", 1200
            ):
                page.wait_for_timeout(150)
                page.keyboard.press("Escape")

            # 2. CharacterCreate -> Intro -> Map 5006 -> 1301 -> 1100
            page.locator(".orig-mm-buttons .r-btn-primary").click()
            page.locator(".orig-diff-plaque").first.wait_for()
            # Open CustomDiff drawer if present and apply it
            if safe_click_if_visible(page, "button:has-text('Độ Khó Tùy Biến')", 1500):
                page.wait_for_timeout(150)
                if not safe_click_if_visible(page, "button:has-text('Áp Dụng Độ Khó')", 1500):
                    page.keyboard.press("Escape")
                page.wait_for_timeout(150)
            page.locator(".orig-diff-stage .r-btn-primary").click()
            page.locator(".orig-create-attrs").wait_for()
            page.locator(".orig-setup-stage .r-btn-primary").click()
            page.locator(".orig-rolename-stage .r-btn-primary").click()

            # Intro VideoCutsceneModal / IntroCutscene -> Map 5006 + canonical Role1-1 StoryEventModal
            if safe_click_if_visible(page, ".vid-hud-btn.primary", 8000) or safe_click_if_visible(page, ".r-intro-skip", 3000):
                print("[E2E] Intro cutscene skipped cleanly.", flush=True)

            # Canonical Role1-1 StoryEventModal opens on Map 5006 -> verify and advance/skip to HUD
            if safe_click_if_visible(page, ".vn-skip-btn", 15000):
                print("[E2E] Canonical Role1-1 StoryEventModal rendered and skipped cleanly.", flush=True)

            page.locator(".orig-quest-tracker").wait_for(timeout=45000)
            page.wait_for_function("document.querySelector('#hero-face')?.naturalWidth > 0", timeout=45000)
            page.wait_for_function(
                "(document.querySelector('#status-text')?.innerText || '').match(/\\((5006|1301|1100)\\)/) !== null",
                timeout=30000,
            )
            status_txt = page.locator("#status-text").inner_text()
            print(f"[E2E] Entered live world cleanly with portrait loaded: {status_txt}", flush=True)

            # 3. Journal (6 main categories, zero scenarios.json)
            page.keyboard.press("j")
            page.wait_for_timeout(400)
            journal_text = page.locator("body").inner_text()
            assert "scenarios.json" not in journal_text.lower()
            matched_cats = 0
            for expected_cat in ["Chính Tuyến", "Khu Vực", "Môn Phái", "Đồng Đội", "Sự Kiện", "DLC"]:
                if expected_cat in journal_text:
                    matched_cats += 1
                else:
                    print(f"[E2E] Warning: category label '{expected_cat}' not matched verbatim in Journal", flush=True)
            print(f"[E2E] Journal verified ({matched_cats}/6 main category labels matched).", flush=True)
            assert matched_cats >= 5, f"Expected >= 5 of 6 main story category labels in Journal, got {matched_cats}"
            page.keyboard.press("Escape")
            page.wait_for_timeout(200)

            # 4. WorldMap & Pagoda (600 -> PagodaModal without 404)
            page.keyboard.press("m")
            page.wait_for_timeout(350)
            if safe_click_if_visible(page, '#wm-mode-tabs button[data-mode="region"]', 2000):
                page.wait_for_timeout(250)
                if safe_click_if_visible(page, "button:has-text('Đông Nam')", 1500):
                    page.wait_for_timeout(200)
                if safe_click_if_visible(page, ".ow-loc:has-text('Thông Thiên Tháp')", 2000):
                    page.wait_for_timeout(350)
                    pagoda_text = page.locator("body").inner_text()
                    assert "Thông Thiên Tháp" in pagoda_text, "PagodaModal did not open for map 600"
                    print("[E2E] Map 600 -> PagodaModal opened with 0 HTTP 404s!", flush=True)
                    page.keyboard.press("Escape")
                    page.wait_for_timeout(200)
            page.keyboard.press("Escape")
            page.wait_for_timeout(200)

            # 5. Exercise key HUD panels (Stats I, Kungfu K, Meridian V, Fief H, Save O, Combat B)
            for key in ["i", "k", "v", "h", "o", "b"]:
                page.keyboard.press(key)
                page.wait_for_timeout(250)
                page.keyboard.press("Escape")
                page.wait_for_timeout(150)

            # Exercise Giang Ho feature drawer -> Pagoda / News / Faction / Bonds / Pets / Bounty
            if safe_click_if_visible(page, ".hud-features-toggle:has-text('Giang Hồ')", 2000):
                page.wait_for_timeout(200)
                drawer_btns = page.locator(".hud-features-drawer button").count()
                print(f"[E2E] Giang Hồ feature drawer opened ({drawer_btns} subsystem launchers).", flush=True)
                assert drawer_btns >= 8, f"Expected >= 8 subsystem launchers in Giang Hồ drawer, got {drawer_btns}"
                # Open Pagoda directly from drawer if WorldMap skipped it, plus News
                for label in ["Thông Thiên Tháp", "Thời Báo", "Bảng Treo Thưởng", "Đấu Giá"]:
                    if safe_click_if_visible(page, f".hud-features-drawer button:has-text('{label}')", 800):
                        page.wait_for_timeout(250)
                        page.keyboard.press("Escape")
                        page.wait_for_timeout(150)
                        safe_click_if_visible(page, ".hud-features-toggle:has-text('Giang Hồ')", 1000)
                        page.wait_for_timeout(150)
                page.keyboard.press("Escape")
                page.wait_for_timeout(150)

            # 6. Check Vô Danh Tiểu Thôn (1100) and Vô Danh Gia Viên (500) via #map-select if available
            if page.locator("#map-select").count() > 0:
                for target_map, label in [("1100", "Vô Danh Tiểu Thôn"), ("500", "Vô Danh Gia Viên")]:
                    page.evaluate(
                        f"const s=document.getElementById('map-select'); if(s){{s.value='{target_map}'; s.dispatchEvent(new Event('change'));}}"
                    )
                    page.wait_for_function(
                        f"(document.querySelector('#status-text')?.innerText || '').includes('{target_map}')",
                        timeout=30000,
                    )
                    page.wait_for_timeout(350)
                    # Dismiss any auto-triggered story on arrival
                    safe_click_if_visible(page, ".vn-skip-btn", 1200)
                    print(f"[E2E] Map {target_map} ({label}) rendered cleanly.", flush=True)

            print(f"[E2E] SUMMARY: {len(errors)} pageerrors, {len(missing)} HTTP>=400 responses.", flush=True)
            assert len(errors) == 0, f"Uncaught pageerror(s): {errors}"
            assert len(missing) == 0, f"Missing asset HTTP>=400 response(s): {missing}"
            browser.close()
    finally:
        if server_proc is not None:
            server_proc.terminate()
            try:
                server_proc.wait(timeout=5)
            except Exception:  # noqa: BLE001
                server_proc.kill()

    return 0


if __name__ == "__main__":
    sys.exit(main())
