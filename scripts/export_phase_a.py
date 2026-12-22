"""
Phase A Exporter:
1. Localization VI/EN (tu Localization/*.bundle) -> public/data/i18n/{vi,en}.json
2. Intro SRT (tu TextAsset/AfterCreatePlayer_vi.txt) -> public/data/intro_vi.json
3. Full Character Animation Manifest (tu D:\\hero_assets\\Sprite\\) -> public/data/characters_manifest.json
   (Quet toan bo Z<id>_<action>_<frame>.png va B<id>_<action>_<frame>.png)
4. Copy BGM mau tu AudioClip/ neu co
"""
from __future__ import annotations

import json
import os
import re
import shutil
import sys
from pathlib import Path

sys.path.insert(0, r"D:\hero_assets\Code\MapWeb\deps")
import UnityPy

ROOT = Path(r"D:\hero_assets")
PUBLIC = ROOT / "web-game" / "public"
DATA_OUT = PUBLIC / "data"
I18N_OUT = DATA_OUT / "i18n"
AUDIO_OUT = PUBLIC / "assets" / "audio"


def export_localization() -> None:
    I18N_OUT.mkdir(parents=True, exist_ok=True)
    for lang, fname in [
        ("vi", "localization-string-tables-vietnamese(vi)_assets_all.bundle"),
        ("en", "localization-string-tables-english(en)_assets_all.bundle"),
    ]:
        bundle_path = ROOT / "Localization" / fname
        table: dict[str, str] = {}
        if bundle_path.exists():
            env = UnityPy.load(str(bundle_path))
            for obj in env.objects:
                if obj.type.name == "MonoBehaviour":
                    t = obj.read_typetree()
                    for row in t.get("m_TableData", []):
                        table[str(row["m_Id"])] = row["m_Localized"]
        (I18N_OUT / f"{lang}.json").write_text(
            json.dumps(table, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        print(f"[OK] i18n/{lang}.json ({len(table)} entries)")


def srt_time_to_ms(s: str) -> int:
    h, m, rest = s.strip().split(":")
    sec, ms = rest.split(",")
    return (int(h) * 3600 + int(m) * 60 + int(sec)) * 1000 + int(ms)


def export_intro_srt() -> None:
    src = ROOT / "TextAsset" / "AfterCreatePlayer_vi.txt"
    txt = src.read_text(encoding="utf-8", errors="replace").strip()
    blocks = re.split(r"\r?\n\r?\n+", txt)
    cues = []
    for block in blocks:
        lines = [ln.strip() for ln in block.splitlines() if ln.strip()]
        if len(lines) < 3:
            continue
        m = re.match(r"(\d+:\d+:\d+,\d+)\s*-->\s*(\d+:\d+:\d+,\d+)", lines[1])
        if not m:
            continue
        cues.append(
            {
                "id": int(lines[0]) if lines[0].isdigit() else len(cues) + 1,
                "startMs": srt_time_to_ms(m.group(1)),
                "endMs": srt_time_to_ms(m.group(2)),
                "text": " ".join(lines[2:]),
            }
        )
    (DATA_OUT / "intro_vi.json").write_text(
        json.dumps(cues, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(f"[OK] intro_vi.json ({len(cues)} cues)")


def export_character_animations() -> None:
    sprite_dir = ROOT / "Sprite"
    pat = re.compile(r"^([ZB])([0-9]+(?:-[0-9]+)?)_([a-zA-Z0-9]+)_(\d+)\.png$")
    manifest: dict[str, dict[str, dict[str, list[str]]]] = {}

    with os.scandir(sprite_dir) as it:
        for entry in it:
            m = pat.match(entry.name)
            if not m:
                continue
            direction, cid, action, _frame = m.groups()
            manifest.setdefault(cid, {}).setdefault(direction, {}).setdefault(action, []).append(
                entry.name
            )

    # Sort frames naturally
    for cid in manifest:
        for d in manifest[cid]:
            for act in manifest[cid][d]:
                manifest[cid][d][act].sort()

    # Keep only characters that have at least stand1 or walk
    filtered = {
        cid: dirs
        for cid, dirs in sorted(manifest.items())
        if any("stand1" in acts or "walk" in acts for acts in dirs.values())
    }
    out = DATA_OUT / "characters_manifest.json"
    out.write_text(json.dumps(filtered, separators=(",", ":")), encoding="utf-8")
    print(f"[OK] characters_manifest.json ({len(filtered)} characters with animations)")


def list_audio_bgm() -> None:
    AUDIO_OUT.mkdir(parents=True, exist_ok=True)
    audio_dir = ROOT / "AudioClip"
    files = sorted(os.listdir(audio_dir))
    bgms = [f for f in files if any(k in f.lower() for k in ["bgm", "music", "main", "title", "village", "town", "theme"])]
    print(f"[INFO] Found {len(bgms)} BGM candidates in AudioClip/: {bgms[:10]}")
    for name in bgms[:2]:
        src = audio_dir / name
        dst = AUDIO_OUT / name
        if not dst.exists() and src.stat().st_size < 15_000_000:
            shutil.copy2(src, dst)
            print(f"[OK] copied BGM -> public/assets/audio/{name}")


def main() -> None:
    DATA_OUT.mkdir(parents=True, exist_ok=True)
    export_localization()
    export_intro_srt()
    export_character_animations()
    list_audio_bgm()


if __name__ == "__main__":
    main()
