"""
Trich xuat du lieu AnimationClip that tu D:\\hero_assets\\Characters\\chara_assets_all.bundle:
- sampleRate (sr)
- stopTime (stop)
- loop (m_LoopTime)
- danh sach frame sprite dung thu tu (m_ClipBindingConstant.pptrCurveMapping)

Dau ra:
- public/data/animation_clips.json
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, r"D:\hero_assets\Code\MapWeb\deps")
import UnityPy

ROOT = Path(r"D:\hero_assets")
OUT = ROOT / "web-game" / "public" / "data" / "animation_clips.json"

KEEP_ACTIONS = {
    "stand1",
    "stand2",
    "walk",
    "attack",
    "skill",
    "hit",
    "parry",
    "die",
    "sit",
    "spe1",
    "spe2",
    "spe3",
}


def main() -> None:
    bundle = ROOT / "Characters" / "chara_assets_all.bundle"
    print(f"[INFO] Loading {bundle} ...")
    env = UnityPy.load(str(bundle))

    # Map PathID -> Sprite name
    sprites: dict[int, str] = {}
    for obj in env.objects:
        if obj.type.name == "Sprite":
            sprites[obj.path_id] = obj.read().m_Name
    print(f"[OK] Indexed {len(sprites):,} sprites")

    clips: dict[str, dict] = {}
    total_seen = 0
    for obj in env.objects:
        if obj.type.name != "AnimationClip":
            continue
        total_seen += 1
        t = obj.read_typetree()
        name = t.get("m_Name", "")
        if not name or "_" not in name:
            continue
        prefix, action = name.rsplit("_", 1)
        if action not in KEEP_ACTIONS:
            continue
        cb = t.get("m_ClipBindingConstant", {})
        mapping = cb.get("pptrCurveMapping", [])
        if not mapping:
            continue
        frames = [sprites[m["m_PathID"]] + ".png" for m in mapping if m.get("m_PathID") in sprites]
        if not frames:
            continue
        ms = t.get("m_MuscleClip", {})
        clips[name] = {
            "sr": round(float(t.get("m_SampleRate", 6.0)), 2),
            "stop": round(float(ms.get("m_StopTime", 1.0)), 3),
            "loop": bool(ms.get("m_LoopTime", False)),
            "f": frames,
        }

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(clips, separators=(",", ":")), encoding="utf-8")
    print(f"[OK] Exported {len(clips):,} clips (from {total_seen:,} total) -> {OUT} ({OUT.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
