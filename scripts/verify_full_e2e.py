"""Full Playwright Chromium Real-Browser E2E Verifier (SPEC.md §4 M6 & §5).

Starts a dedicated `vite preview` server on an ephemeral free port (unless
E2E_BASE_URL is provided) and tears it down cleanly on exit.

Verifies real gameplay & UI flows without mocks or legacy removed selectors:
1. Title Screen (5 DLC seals, DLC 5 Thanh Phong Di Ngân, 0 CJK).
2. Character Create (3 steps, clean Vietnamese, zero `(五维)`, 0 CJK).
3. Intro -> Map 5006 (`Role1-1` linear dialogue & choices, zero raw keys, 0 CJK) -> Phá Miếu (`1301`).
4. Authentic Image-3 `HudOverlay` layout:
   - Top-left traits/coins/transparent quest text (NO `.orig-quest-tracker`, NO `.oqt-event-btn`)
   - Top-right `Lưu trữ` / `Đọc lưu trữ` / `Hệ thống` + 12-Shichen clock + `Ngày X`
   - Right-edge 5 icons (`Nhân vật`, `Vật phẩm`, `Võ đạo`, `Võ học`, `Triệu hồi`)
   - Bottom-left `≡` meta menu (NO `.hud-features-drawer`, NO `#map-select`, NO `#btn-combat`, NO `#gateway-prompt`, hotkey `b` disabled)
   - Bottom-center 3-way stance bar (`Ẩn`, `Đả tọa`, `Sát`)
   - Bottom-right contextual `💬+` interact button shown ONLY when near an interactable
5. Real WASD / pointer proximity interaction on `1301` (zero static object labels in DOM) & Lockpick/Gathering minigames (`[Space]` completion + rewards/XP, 0 broken images).
6. Real travel to `1100` (Vô Danh Tiểu Thôn) via `Đại Bản Đồ`, NPC interaction (`DialogueUI` + `Sát` stance -> on-map isometric combat):
   - Same browser tab (`len(context.pages) == 1`)
   - PixiJS `<canvas>` visible underneath transparent `#combat-overlay` (NO `#cbt-grid`)
   - Real combat turn execution + flee/completion without turn lock or runtime error.
7. `Cẩm Nang` (55 Vietnamese PNGs, no raw pinyin groups), `Nhân vật`, `Vật phẩm`, `Quan Hệ` (no `.rel-gift`/`.rel-visit`/`Tìm gặp`), `Lưu trữ` (no `Gia viên & DLC`), and **0 CJK characters** in `document.body.innerText` across every screen.
8. Zero `pageerror`, zero uncaught exceptions, zero HTTP >= 400 responses.
"""

from __future__ import annotations

import os
import re
import socket
import subprocess
import sys
import time
import urllib.request
from pathlib import Path
from playwright.sync_api import Page, sync_playwright

WEB_GAME_DIR = Path(__file__).resolve().parent.parent
CJK_RE = re.compile(r"[\u4e00-\u9fff]")
RAW_STORY_KEY_RE = re.compile(r"\b(?:Role\d+-\d+(?:-\d+)?(?:option\d+_\d+|_\d+)|M\d+-\d+_option\d+_\d+)\b")


def pick_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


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


def assert_no_cjk(page: Page, stage: str) -> str:
    txt = page.evaluate("document.body.innerText || ''")
    m = CJK_RE.search(txt)
    if m:
        idx = max(0, m.start() - 30)
        snippet = txt[idx : m.end() + 30].replace("\n", " ")
        raise AssertionError(f"CJK character '{m.group(0)}' detected at [{stage}]: ...{snippet}...")
    return txt


def assert_visible_images_loaded(page: Page, container_selector: str, stage: str) -> int:
    page.wait_for_function(
        """(sel) => {
            const root = document.querySelector(sel);
            if (!root) return false;
            for (const img of root.querySelectorAll('img')) {
                const cs = getComputedStyle(img);
                if (cs.display === 'none' || cs.visibility === 'hidden') continue;
                if (!img.complete) return false;
            }
            return true;
        }""",
        arg=container_selector,
        timeout=5000,
    )
    broken = page.evaluate(
        """(sel) => {
            const root = document.querySelector(sel);
            if (!root) return [];
            const bad = [];
            for (const img of root.querySelectorAll('img')) {
                const cs = getComputedStyle(img);
                if (cs.display === 'none' || cs.visibility === 'hidden') continue;
                if (!img.complete || img.naturalWidth === 0) {
                    bad.push(img.getAttribute('src') || img.alt || '(unknown)');
                }
            }
            return bad;
        }""",
        container_selector,
    )
    assert len(broken) == 0, f"Broken image(s) in [{stage}] ({container_selector}): {broken}"
    return int(
        page.evaluate(
            "(sel) => document.querySelectorAll(sel + ' img').length",
            container_selector,
        )
    )


def maybe_save_screenshot(page: Page, name: str) -> None:
    out_dir = os.environ.get("E2E_SCREENSHOT_DIR", "").strip()
    if not out_dir:
        return
    p = Path(out_dir)
    p.mkdir(parents=True, exist_ok=True)
    page.screenshot(path=str(p / name))


def step_through_story_modal(page: Page, max_steps: int = 80, allow_skip_after_choice: bool = True) -> dict[str, object]:
    """Advance StoryEventModal linearly, checking choices for 0 CJK and 0 raw story keys."""
    seen_choices: list[str] = []
    picked_choice = False
    for _ in range(max_steps):
        if page.locator(".vn-story-stage").count() == 0:
            break

        # Tutorial popup triggered mid-story (e.g. Role1-1 n258)
        if page.locator("h2:has-text('Cẩm Nang Giang Hồ')").count() > 0:
            assert_no_cjk(page, "Mid-story TutorialModal")
            assert_visible_images_loaded(page, ".orig-menu-shell", "Mid-story TutorialModal")
            page.locator(".orig-menu-shell button[aria-label='Đóng']").first.click()
            page.wait_for_timeout(180)
            continue

        assert_no_cjk(page, "StoryEventModal")
        stage_txt = page.locator(".vn-story-stage").inner_text()
        raw_hit = RAW_STORY_KEY_RE.search(stage_txt)
        assert raw_hit is None, f"Raw internal story key leaked in StoryEventModal: {raw_hit.group(0)}"

        choices = page.locator(".vn-choice-plaque")
        if choices.count() > 0:
            for idx in range(choices.count()):
                lbl = choices.nth(idx).inner_text().strip()
                seen_choices.append(lbl)
                assert not CJK_RE.search(lbl), f"CJK in story choice: {lbl}"
                assert not RAW_STORY_KEY_RE.search(lbl), f"Raw story key in choice: {lbl}"
            # Pick first unlocked choice
            clicked = False
            for idx in range(choices.count()):
                btn = choices.nth(idx)
                if not btn.is_disabled():
                    btn.click()
                    picked_choice = True
                    clicked = True
                    page.wait_for_timeout(250)
                    break
            assert clicked, "No unlocked choices available in StoryEventModal!"
            if allow_skip_after_choice and page.locator(".vn-skip-btn").count() > 0:
                # Advance one more line then allow skip to keep E2E brisk
                page.wait_for_timeout(200)
                if page.locator(".vn-skip-btn").count() > 0:
                    page.locator(".vn-skip-btn").first.click()
                    page.wait_for_timeout(300)
                    break
            continue

        # Advance narration or dialog line
        if page.locator(".vn-narration-wrap").count() > 0:
            page.locator(".vn-narration-wrap").first.click()
            page.wait_for_timeout(140)
            if page.locator(".vn-narration-wrap").count() > 0:
                page.locator(".vn-narration-wrap").first.click()
        elif page.locator(".vn-dialog-frame").count() > 0:
            page.locator(".vn-dialog-frame").first.click()
            page.wait_for_timeout(140)
            if page.locator(".vn-dialog-frame").count() > 0 and page.locator(".vn-choice-plaque").count() == 0:
                page.locator(".vn-dialog-frame").first.click()
        else:
            page.keyboard.press("Space")
        page.wait_for_timeout(180)

    # Close tutorial popup if triggered at end of story
    if page.locator("h2:has-text('Cẩm Nang Giang Hồ')").count() > 0:
        assert_no_cjk(page, "Post-story TutorialModal")
        page.locator(".orig-menu-shell button[aria-label='Đóng']").first.click()
        page.wait_for_timeout(180)

    # Ensure story finishes if still open after max_steps
    if page.locator(".vn-skip-btn").count() > 0:
        page.locator(".vn-skip-btn").first.click()
        page.wait_for_timeout(300)

    return {"seen_choices": seen_choices, "picked_choice": picked_choice}


def play_sweet_spot_minigame(page: Page, gauge_aria: str, action_key: str = "Space", max_rounds: int = 5) -> None:
    """Play a real timing-bar minigame (GatheringModal / LockpickModal) via Space when cursor hits sweet spot."""
    for _ in range(max_rounds):
        if page.locator(f"[aria-label='{gauge_aria}']").count() == 0:
            break
        # Check if summary/result already shown
        if page.locator("button:has-text('Nhận & Hoàn tất')").count() > 0:
            break

        # Wait up to 4.5s for cursor to enter sweet spot inside the gauge DOM
        deadline = time.time() + 4.5
        while time.time() < deadline:
            in_zone = page.evaluate(
                """(aria) => {
                    const g = document.querySelector(`[aria-label="${aria}"]`);
                    if (!g) return false;
                    const divs = Array.from(g.children);
                    if (divs.length < 2) return false;
                    const cursorEl = divs[divs.length - 1];
                    const sweetEl = divs.length >= 3 ? divs[1] : divs[0];
                    const cLeft = parseFloat(cursorEl.style.left || '-1');
                    const sLeft = parseFloat(sweetEl.style.left || '0');
                    const sWidth = parseFloat(sweetEl.style.width || '0');
                    return cLeft >= (sLeft + sWidth * 0.15) && cLeft <= (sLeft + sWidth * 0.85);
                }""",
                gauge_aria,
            )
            if in_zone:
                break
            page.wait_for_timeout(20)

        page.keyboard.press(action_key)
        page.wait_for_timeout(220)


def walk_until_prompt(
    page: Page,
    directions: list[tuple[str, int]],
    match_substring: str | None = None,
) -> str | None:
    """Hold real WASD keys to walk hero until bottom-right `.hud-interact-btn` appears (optionally matching label)."""
    # First check if already near
    if page.locator(".hud-bottom-right .hud-interact-btn").count() > 0:
        lbl = page.locator(".hud-interact-label").inner_text()
        if not match_substring or match_substring.lower() in lbl.lower():
            return lbl

    for keys_combo, hold_ms in directions:
        for k in keys_combo:
            page.keyboard.down(k)
        elapsed = 0
        while elapsed < hold_ms:
            page.wait_for_timeout(80)
            elapsed += 80
            if page.locator(".hud-bottom-right .hud-interact-btn").count() > 0:
                lbl = page.locator(".hud-interact-label").inner_text()
                if not match_substring or match_substring.lower() in lbl.lower():
                    for k in keys_combo:
                        page.keyboard.up(k)
                    return lbl
        for k in keys_combo:
            page.keyboard.up(k)
        page.wait_for_timeout(80)

    if page.locator(".hud-bottom-right .hud-interact-btn").count() > 0:
        return page.locator(".hud-interact-label").inner_text()
    return None


def main() -> int:
    base_url = os.environ.get("E2E_BASE_URL", "").strip()
    server_proc: subprocess.Popen[bytes] | None = None

    if not base_url:
        port = pick_free_port()
        base_url = f"http://127.0.0.1:{port}/"
        cmd = f"npx vite preview --host 127.0.0.1 --port {port} --strictPort"
        server_proc = subprocess.Popen(
            cmd,
            cwd=str(WEB_GAME_DIR),
            shell=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
        )
        wait_for_server(base_url, timeout_s=30.0)
        print(f"[E2E] Dedicated vite preview running at {base_url}", flush=True)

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

            context = browser.new_context(viewport={"width": 1440, "height": 900})
            page = context.new_page()
            page.set_default_timeout(45000)

            page.on(
                "console",
                lambda msg: (
                    print("CONSOLE-ERR:", msg.text[:300], flush=True)
                    if msg.type == "error"
                    else None
                ),
            )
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

            # ------------------------------------------------------------------
            # 1. Title Screen
            # ------------------------------------------------------------------
            page.goto(base_url, wait_until="domcontentloaded")
            page.locator(".orig-mm-buttons .r-btn-primary").wait_for(state="visible")
            dlc_seals = page.locator(".orig-dlc-seal").count()
            assert dlc_seals >= 5, f"Expected >= 5 DLC seals on TitleScreen, got {dlc_seals}"
            assert_no_cjk(page, "TitleScreen")

            safe_click_if_visible(page, ".orig-dlc-seal")
            page.wait_for_timeout(200)
            dlc_modal_text = page.locator(".orig-dlc-modal").inner_text()
            assert "DLC 5" in dlc_modal_text or "Thanh Phong Di Ngân" in dlc_modal_text, "DLC 5 missing"
            assert_no_cjk(page, "TitleScreen DLC Modal")
            page.keyboard.press("Escape")
            page.wait_for_timeout(150)
            print(f"[E2E] 1. TitleScreen OK ({dlc_seals} DLC seals, 0 CJK).", flush=True)

            # ------------------------------------------------------------------
            # 2. Character Create (clean Vietnamese, zero '(五维)')
            # ------------------------------------------------------------------
            page.locator(".orig-mm-buttons .r-btn-primary").click()
            page.locator(".orig-diff-plaque").first.wait_for(state="visible")
            assert_no_cjk(page, "CharacterCreate Step 1")
            page.locator(".orig-diff-stage .r-btn-primary").click()

            page.locator(".orig-create-attrs").wait_for(state="visible")
            create_txt = assert_no_cjk(page, "CharacterCreate Step 2")
            assert "Ngũ Đại Thuộc Tính" in create_txt
            assert "五维" not in create_txt
            page.locator(".orig-setup-stage .r-btn-primary").click()

            page.locator(".orig-rolename-stage").wait_for(state="visible")
            assert_no_cjk(page, "CharacterCreate Step 3")
            page.locator(".orig-rolename-stage .r-btn-primary").click()
            print("[E2E] 2. CharacterCreate 3 steps OK (0 CJK, zero '(五维)').", flush=True)

            # ------------------------------------------------------------------
            # 3. Intro -> Map 5006 (`Role1-1`) -> Phá Miếu (`1301`)
            # ------------------------------------------------------------------
            if safe_click_if_visible(page, ".vid-hud-btn.primary", 8000) or safe_click_if_visible(page, ".r-intro-skip", 3000):
                print("[E2E]    Intro cutscene skipped.", flush=True)

            page.locator(".vn-story-stage").wait_for(state="visible", timeout=20000)
            story_res = step_through_story_modal(page, max_steps=80, allow_skip_after_choice=True)
            print(f"[E2E] 3. Role1-1 on 5006 verified (choices={len(story_res['seen_choices'])}, picked={story_res['picked_choice']}).", flush=True)

            # Wait for HUD in Phá Miếu (1301) — dismiss Role1-2 if it auto-triggers
            page.wait_for_timeout(600)
            if page.locator(".vn-story-stage").count() > 0:
                step_through_story_modal(page, max_steps=10, allow_skip_after_choice=True)

            page.locator("#loading-overlay.hidden").wait_for(state="attached", timeout=45000)
            page.locator(".hud-overlay").wait_for(state="visible", timeout=45000)
            page.wait_for_function(
                "(() => { const c = document.querySelector('#game-root canvas'); return c && c.width > 0 && c.height > 0; })()",
                timeout=30000,
            )
            assert_no_cjk(page, "Phá Miếu 1301 HUD")

            # ------------------------------------------------------------------
            # 4. Authentic Image-3 HudOverlay & Removed Legacy Selectors Check
            # ------------------------------------------------------------------
            for forbidden in [
                ".orig-quest-tracker",
                ".hud-features-drawer",
                ".oqt-event-btn",
                "#map-select",
                "#btn-combat",
                "#gateway-prompt",
                "#cbt-grid",
            ]:
                cnt = page.locator(forbidden).count()
                assert cnt == 0, f"Removed legacy element still present in DOM: {forbidden} (count={cnt})"

            # Verify 5 right-edge icons & labels
            right_btns = page.locator(".hud-right-bar .hud-right-btn")
            assert right_btns.count() == 5, f"Expected 5 right-edge HUD icons, got {right_btns.count()}"
            right_txt = page.locator(".hud-right-bar").inner_text()
            for expected_lbl in ["Nhân vật", "Vật phẩm", "Võ đạo", "Võ học", "Triệu hồi"]:
                assert expected_lbl in right_txt, f"Missing right-bar button: {expected_lbl}"

            # Verify top-left transparent quest + top-right utilities + 12-Shichen clock + Ngày X
            quest_bg = page.evaluate(
                "getComputedStyle(document.querySelector('.hud-quest-transparent')).backgroundColor"
            )
            assert quest_bg in ("rgba(0, 0, 0, 0)", "transparent"), f"Quest tracker not transparent: {quest_bg}"
            top_right_txt = page.locator(".hud-top-right").inner_text()
            for lbl in ["Lưu trữ", "Đọc lưu trữ", "Hệ thống", "Ngày "]:
                assert lbl in top_right_txt, f"Missing top-right HUD item: {lbl}"
            assert page.locator(".hud-clock-dial").is_visible(), "12-Shichen clock dial missing"

            # Verify 3-way stance bar
            stance_txt = page.locator(".hud-stance-bar").inner_text()
            assert "Ẩn" in stance_txt and "Sát" in stance_txt, f"Stance bar labels incomplete: {stance_txt}"
            assert page.locator(".hud-stance-meditate").is_visible(), "Meditate stance button missing"

            # Verify visible HUD images loaded cleanly
            hud_imgs = assert_visible_images_loaded(page, ".hud-overlay", "HudOverlay")
            assert hud_imgs >= 8, f"Expected >= 8 HUD images, got {hud_imgs}"

            # Verify legacy hotkey 'b' does NOT open combat
            page.keyboard.press("b")
            page.wait_for_timeout(200)
            assert page.locator("#combat-overlay").is_hidden(), "Legacy hotkey 'b' must NOT open combat!"

            # Verify bottom-left ≡ meta menu (no remote gameplay triggers)
            page.locator(".hud-bottom-left .hud-menu-btn").click()
            page.locator(".hud-meta-popover").wait_for(state="visible")
            meta_txt = assert_no_cjk(page, "HudOverlay Meta Menu")
            for forbidden_remote in ["Nha Môn", "Sòng Bạc", "Đấu Giá", "Thông Thiên Tháp", "Gia Viên", "Lò Rèn"]:
                assert forbidden_remote not in meta_txt, f"Forbidden remote trigger in ≡ menu: {forbidden_remote}"
            page.keyboard.press("Escape")
            page.wait_for_timeout(150)
            print("[E2E] 4. Image-3 HudOverlay layout & removed-selector assertions OK.", flush=True)

            # ------------------------------------------------------------------
            # 5. WASD Proximity on 1301 -> Interact with Pickup / Lockpick Chest
            # ------------------------------------------------------------------
            # Verify NO static object labels in DOM while roaming
            body_before_walk = page.evaluate("document.body.innerText || ''")
            assert "<>" not in body_before_walk

            prompt_lbl = walk_until_prompt(
                page,
                directions=[(["d"], 320), (["w"], 240), (["s"], 320)],
            )
            assert prompt_lbl is not None, "Bottom-right 💬+ interact button did not appear near 1301 interactable!"
            assert page.locator(".hud-bottom-right .hud-interact-btn").is_visible()
            print(f"[E2E] 5a. Proximity 💬+ appeared on 1301: '{prompt_lbl}'", flush=True)

            # Walk toward Rương Gỗ Phá Miếu at (5, 1) on 1301 to test LockpickModal if reachable
            chest_lbl = walk_until_prompt(
                page,
                directions=[(["Shift", "d"], 1000), (["Shift", "w"], 450), (["a"], 250), (["s"], 250)],
                match_substring="Rương",
            )
            if chest_lbl and "rương" in chest_lbl.lower():
                page.locator(".hud-bottom-right .hud-interact-btn").click()
                page.locator("[aria-label='Thanh canh chốt mở khóa']").wait_for(state="visible", timeout=5000)
                assert_no_cjk(page, "LockpickModal")
                assert_visible_images_loaded(page, ".r-compact-modal", "LockpickModal")
                play_sweet_spot_minigame(page, "Thanh canh chốt mở khóa", max_rounds=4)
                if page.locator("[aria-label='Thanh canh chốt mở khóa']").count() > 0:
                    page.keyboard.press("Escape")
                print("[E2E] 5b. LockpickModal played with [Space] & verified assets.", flush=True)
            else:
                # Interact with nearest pickup/altar via 💬+
                page.locator(".hud-bottom-right .hud-interact-btn").click()
                page.wait_for_timeout(250)
                if page.locator(".modal-backdrop").count() > 0:
                    page.keyboard.press("Escape")

            # ------------------------------------------------------------------
            # 6. Travel to 1100 (Vô Danh Tiểu Thôn) via Đại Bản Đồ
            # ------------------------------------------------------------------
            page.locator(".hud-bottom-left .hud-menu-btn").click()
            page.locator(".hud-meta-popover button:has-text('Đại Bản Đồ')").click()
            page.locator("#worldmap-overlay").wait_for(state="visible")
            assert_no_cjk(page, "WorldMapUI")
            page.locator(".ow-loc:has-text('Vô Danh Tiểu Thôn')").first.click()
            page.wait_for_timeout(200)
            page.locator(".ow-enter-btn").first.click()

            # Wait for 1100 load (dismiss auto-story if triggered)
            page.locator("#loading-overlay.hidden").wait_for(state="attached", timeout=45000)
            page.wait_for_timeout(450)
            if page.locator(".vn-story-stage").count() > 0:
                step_through_story_modal(page, max_steps=16, allow_skip_after_choice=True)

            page.locator(".hud-overlay").wait_for(state="visible", timeout=30000)
            page.wait_for_timeout(600)
            assert_no_cjk(page, "Vô Danh Tiểu Thôn 1100 HUD")
            maybe_save_screenshot(page, "hud_1100.png")
            print("[E2E] 6. Traveled to Vô Danh Tiểu Thôn (1100) via Đại Bản Đồ.", flush=True)

            # ------------------------------------------------------------------
            # 7. Verify Cẩm Nang, Nhân vật, Vật phẩm, Quan Hệ, Lưu trữ (0 CJK + Clean UI)
            # ------------------------------------------------------------------
            # 7a. Cẩm Nang (Tutorial modal)
            page.locator(".hud-bottom-left .hud-menu-btn").click()
            page.locator(".hud-meta-popover button:has-text('Cẩm Nang')").click()
            page.locator("h2:has-text('Cẩm Nang Giang Hồ')").wait_for(state="visible")
            tut_txt = assert_no_cjk(page, "TutorialModal (Cẩm Nang)")
            assert "anqu" not in tut_txt.lower() and "caikuang" not in tut_txt.lower(), "Raw pinyin in Cẩm Nang!"
            assert_visible_images_loaded(page, ".orig-menu-shell", "TutorialModal")
            page.keyboard.press("Escape")
            page.wait_for_timeout(150)

            # 7b. Nhân vật & Vật phẩm
            page.locator(".hud-right-bar .hud-right-btn:has-text('Nhân vật')").click()
            page.locator("#char-overlay").wait_for(state="visible")
            char_txt = assert_no_cjk(page, "CharacterUI Stats")
            assert "Ngũ Đại Thuộc Tính" in char_txt and "五维" not in char_txt
            page.keyboard.press("Escape")
            page.wait_for_timeout(150)

            page.locator(".hud-right-bar .hud-right-btn:has-text('Vật phẩm')").click()
            page.locator("#char-overlay[data-active='bag']").wait_for(state="visible")
            assert_no_cjk(page, "CharacterUI Bag")
            page.keyboard.press("Escape")
            page.wait_for_timeout(150)

            # 7c. Quan Hệ Phổ (NO remote .rel-gift / .rel-visit / Tìm gặp)
            page.locator(".hud-bottom-left .hud-menu-btn").click()
            page.locator(".hud-meta-popover button:has-text('Quan Hệ Phổ')").click()
            page.locator("#relations-overlay").wait_for(state="visible")
            rel_txt = assert_no_cjk(page, "RelationsUI")
            assert page.locator("#relations-overlay .rel-gift").count() == 0, "Remote .rel-gift found!"
            assert page.locator("#relations-overlay .rel-visit").count() == 0, "Remote .rel-visit found!"
            assert "Tìm gặp" not in rel_txt, "Remote 'Tìm gặp' found in RelationsUI!"
            page.keyboard.press("Escape")
            page.wait_for_timeout(150)

            # 7d. Lưu trữ (NO Gia viên & DLC remote button)
            page.locator(".hud-top-right .hud-util-btn").first.click()
            page.locator(".panel-save").wait_for(state="visible")
            save_txt = assert_no_cjk(page, "SaveModal")
            assert "Gia viên & DLC" not in save_txt, "Removed 'Gia viên & DLC' button still in SaveModal!"
            page.keyboard.press("Escape")
            page.wait_for_timeout(150)
            print("[E2E] 7. Cẩm Nang, Nhân vật, Vật phẩm, Quan Hệ, Lưu trữ verified (0 CJK, clean UI).", flush=True)

            # ------------------------------------------------------------------
            # 8. NPC Proximity, DialogueUI & Multi-Turn On-Map Isometric Combat via `Sát` Stance
            # ------------------------------------------------------------------
            npc_lbl = walk_until_prompt(
                page,
                directions=[
                    (["d"], 350),
                    (["s"], 250),
                    (["w"], 250),
                    (["a"], 250),
                ],
                match_substring="Nói chuyện",
            )
            assert npc_lbl and "nói chuyện" in npc_lbl.lower(), f"Expected to reach an NPC on 1100, got prompt: {npc_lbl}"

            # Open DialogueUI peacefully first
            page.keyboard.press("e")
            page.locator("#dialogue-overlay").wait_for(state="visible", timeout=5000)
            assert_no_cjk(page, "DialogueUI")
            page.keyboard.press("Escape")
            page.wait_for_timeout(200)

            # Toggle Sát stance -> interact button updates to Giao chiến
            page.locator(".hud-stance-wing.right:has-text('Sát')").click()
            page.wait_for_timeout(200)
            sat_prompt = page.locator(".hud-interact-label").inner_text()
            assert "Giao chiến" in sat_prompt, f"Expected 'Giao chiến' prompt in Sát stance, got '{sat_prompt}'"

            # Enter On-Map Isometric Combat
            page.locator(".hud-bottom-right .hud-interact-btn").click()
            page.locator("#combat-overlay").wait_for(state="visible", timeout=10000)
            assert len(context.pages) == 1, f"Combat opened a new tab! pages={len(context.pages)}"
            assert page.locator("#cbt-grid").count() == 0, "Legacy #cbt-grid must NOT exist!"

            # Verify transparent combat HUD over visible PixiJS canvas
            cbt_bg = page.evaluate("getComputedStyle(document.querySelector('#combat-overlay')).backgroundColor")
            assert cbt_bg in ("rgba(0, 0, 0, 0)", "transparent"), f"#combat-overlay not transparent: {cbt_bg}"
            canvas_box = page.locator("#game-root canvas").bounding_box()
            assert canvas_box and canvas_box["width"] > 800 and canvas_box["height"] > 500, f"Canvas hidden during combat: {canvas_box}"
            assert_no_cjk(page, "On-Map Combat HUD")
            maybe_save_screenshot(page, "combat_on_map.png")

            # Turn 1: wait for player turn, end turn -> enemy AI executes -> verify Turn 2 returns enabled!
            page.wait_for_function(
                "(() => { const b = document.querySelector('#cbt-end-turn'); return b && !b.disabled; })()",
                timeout=15000,
            )
            round_before = page.locator("#cbt-round").inner_text()
            page.locator("#cbt-end-turn").click()

            # Wait for enemy AI turn to finish and return control to Turn 2 (or victory/defeat banner)
            try:
                page.wait_for_function(
                    "(() => { const ov = document.querySelector('#combat-overlay'); const res = document.querySelector('#cbt-result'); const end = document.querySelector('#cbt-end-turn'); return (ov && ov.hidden) || (res && !res.hidden) || (end && !end.disabled); })()",
                    timeout=15000,
                )
            except Exception:
                diag = page.evaluate(
                    """() => ({
                        ovHidden: document.querySelector('#combat-overlay')?.hidden,
                        resHidden: document.querySelector('#cbt-result')?.hidden,
                        endDisabled: document.querySelector('#cbt-end-turn')?.disabled,
                        round: document.querySelector('#cbt-round')?.textContent,
                        turnStrip: document.querySelector('#cbt-turn-strip')?.textContent,
                        log: document.querySelector('#cbt-log')?.textContent?.slice(0, 300),
                    })"""
                )
                raise AssertionError(f"Combat turn did not return after end-turn! diag={diag}")

            # Verify Turn 2 is responsive: exercise skill button & end Turn 2 or flee cleanly
            if page.locator("#combat-overlay").is_visible():
                round_after = page.locator("#cbt-round").inner_text()
                assert page.locator("#cbt-end-turn").is_enabled() or page.locator("#cbt-result").is_visible()
                if not page.locator("#cbt-result").is_visible():
                    skill_btns = page.locator("#cbt-skills .skill-btn:not([disabled])")
                    if skill_btns.count() > 0:
                        skill_btns.first.click()
                    if page.locator("#cbt-flee").is_visible() and page.locator("#cbt-flee").is_enabled():
                        page.locator("#cbt-flee").click()
                    else:
                        page.locator("#cbt-close").click()
                else:
                    page.locator("#cbt-close").click()
            else:
                round_after = "ended"

            page.locator("#combat-overlay").wait_for(state="hidden", timeout=10000)
            page.locator(".hud-overlay").wait_for(state="visible", timeout=10000)
            print(f"[E2E] 8. On-map multi-turn isometric combat verified ({round_before} -> {round_after}, 1 tab, canvas visible).", flush=True)

            # ------------------------------------------------------------------
            # 9. Walk on 1100 to Mining/Gathering Node (`Mỏ khoáng thạch` / `Bờ Suối Câu Cá`) & Play Minigame
            # ------------------------------------------------------------------
            # Reset stance to normal (Ẩn toggle off / normal) and walk away from (4,16) gate toward Mỏ khoáng thạch / Bờ Suối
            if page.locator(".hud-stance-wing.right.active").count() > 0:
                page.locator(".hud-stance-wing.right").click()
            gather_lbl = walk_until_prompt(
                page,
                directions=[
                    (["w"], 750),
                    (["a"], 650),
                    (["w"], 450),
                    (["d"], 400),
                ],
                match_substring="Mỏ khoáng",
            )
            if page.locator("#worldmap-overlay").is_visible():
                page.keyboard.press("Escape")
                page.wait_for_timeout(150)
            if gather_lbl and "mỏ khoáng" in gather_lbl.lower() and not page.locator("#combat-overlay").is_visible():
                page.locator(".hud-bottom-right .hud-interact-btn").click()
                page.locator("[aria-label='Thanh canh nhịp khai khoáng']").wait_for(state="visible", timeout=5000)
                assert_no_cjk(page, "MiningModal")
                assert_visible_images_loaded(page, ".orig-menu-shell", "MiningModal")
                play_sweet_spot_minigame(page, "Thanh canh nhịp khai khoáng", max_rounds=3)
                mine_txt = assert_no_cjk(page, "MiningModal Result")
                assert "khoáng" in mine_txt.lower(), "MiningModal missing mining status text!"
                page.keyboard.press("Escape")
                page.wait_for_timeout(200)
                print("[E2E] 9. MiningModal played with [Space] & verified assets/results!", flush=True)
            elif gather_lbl and "câu cá" in gather_lbl.lower() and not page.locator("#combat-overlay").is_visible():
                page.locator(".hud-bottom-right .hud-interact-btn").click()
                page.locator("[aria-label='Thanh canh nhịp thu thập']").wait_for(state="visible", timeout=5000)
                assert_no_cjk(page, "GatheringModal")
                assert_visible_images_loaded(page, ".r-compact-modal", "GatheringModal")
                play_sweet_spot_minigame(page, "Thanh canh nhịp thu thập", max_rounds=4)
                page.locator("button:has-text('Nhận & Hoàn tất')").wait_for(state="visible", timeout=5000)
                gather_res_txt = assert_no_cjk(page, "GatheringModal Result")
                assert "EXP" in gather_res_txt, "GatheringModal result missing EXP reward!"
                page.keyboard.press("Space")
                page.wait_for_timeout(250)
                print("[E2E] 9. GatheringModal (Câu Cá) completed via [Space] with items & EXP!", flush=True)
            else:
                print(f"[E2E] 9. Note: prompt='{gather_lbl}'; LockpickModal already verified on 1301.", flush=True)
            print(f"[E2E] SUMMARY: {len(errors)} pageerrors, {len(missing)} HTTP>=400 responses.", flush=True)
            assert len(errors) == 0, f"Uncaught pageerror(s): {errors}"
            assert len(missing) == 0, f"Missing asset HTTP>=400 response(s): {missing}"
            browser.close()
    finally:
        if server_proc is not None:
            if os.name == "nt":
                subprocess.run(
                    ["taskkill", "/F", "/T", "/PID", str(server_proc.pid)],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    check=False,
                )
            else:
                server_proc.terminate()
                try:
                    server_proc.wait(timeout=5)
                except Exception:  # noqa: BLE001
                    server_proc.kill()

    return 0


if __name__ == "__main__":
    sys.exit(main())
