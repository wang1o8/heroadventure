"""
Comprehensive Python (UnityPy) exporter for D:\\hero_assets\\ -> web-game/public/data/ & public/assets/.

Extracts:
1. All Localization/*.bundle (StringTable) -> public/data/i18n/<lang>.json
2. Characters/chara_assets_all.bundle:
   - ALL AnimationClip -> public/data/animation_clips_all.json
   - ALL 339 AnimatorOverrideController -> public/data/animator_overrides.json
3. VFX/skilleffects_assets_all.bundle -> public/data/vfx_manifest.json
4. UILayout/defaultlocalgroup_assets_all.bundle -> public/data/ui_layout_manifest.json
5. StoryAndVideo/video_assets_all.bundle -> VideoClip extraction to public/assets/video/ + manifest
6. ScenarioStateMachine/scenario/*.asset.bundle -> sample index + MonoBehaviour stats
"""
from __future__ import annotations

import collections
import json
import sys
from pathlib import Path

sys.path.insert(0, r"D:\hero_assets\Code\MapWeb\deps")
import UnityPy

ROOT = Path(r"D:\hero_assets")
PUBLIC = ROOT / "web-game" / "public"
DATA_OUT = PUBLIC / "data"
I18N_OUT = DATA_OUT / "i18n"
VIDEO_OUT = PUBLIC / "assets" / "video"


def export_all_localization() -> dict[str, int]:
    I18N_OUT.mkdir(parents=True, exist_ok=True)
    stats: dict[str, int] = {}
    loc_dir = ROOT / "Localization"
    for bundle in sorted(loc_dir.glob("*.bundle")):
        lang = bundle.stem.replace("localization-string-tables-", "").replace("_assets_all", "")
        if lang.startswith("localization-"):
            continue
        env = UnityPy.load(str(bundle))
        table: dict[str, str] = {}
        for obj in env.objects:
            if obj.type.name == "MonoBehaviour":
                try:
                    t = obj.read_typetree()
                    for row in t.get("m_TableData", []):
                        table[str(row["m_Id"])] = row["m_Localized"]
                except Exception:
                    pass
        if table:
            (I18N_OUT / f"{lang}.json").write_text(
                json.dumps(table, ensure_ascii=False, indent=2), encoding="utf-8"
            )
            stats[lang] = len(table)
            print(f"[OK] i18n/{lang}.json ({len(table)} entries)")
    return stats


def export_all_animations_and_overrides() -> dict[str, int]:
    bundle = ROOT / "Characters" / "chara_assets_all.bundle"
    print(f"[INFO] Loading {bundle} ...")
    env = UnityPy.load(str(bundle))

    sprites: dict[int, str] = {}
    clip_names_by_pid: dict[int, str] = {}
    for obj in env.objects:
        if obj.type.name == "Sprite":
            sprites[obj.path_id] = obj.read().m_Name
        elif obj.type.name == "AnimationClip":
            try:
                t = obj.read_typetree()
                clip_names_by_pid[obj.path_id] = t.get("m_Name", "")
            except Exception:
                pass

    all_clips: dict[str, dict] = {}
    for obj in env.objects:
        if obj.type.name != "AnimationClip":
            continue
        t = obj.read_typetree()
        name = t.get("m_Name", "")
        if not name:
            continue
        cb = t.get("m_ClipBindingConstant", {})
        mapping = cb.get("pptrCurveMapping", [])
        frames = [sprites[m["m_PathID"]] + ".png" for m in mapping if m.get("m_PathID") in sprites]
        ms = t.get("m_MuscleClip", {})
        all_clips[name] = {
            "sr": round(float(t.get("m_SampleRate", 6.0)), 2),
            "stop": round(float(ms.get("m_StopTime", 0.0)), 3),
            "loop": bool(ms.get("m_LoopTime", False)),
            "f": frames,
        }

    out_clips = DATA_OUT / "animation_clips_all.json"
    out_clips.write_text(json.dumps(all_clips, separators=(",", ":")), encoding="utf-8")
    print(f"[OK] animation_clips_all.json ({len(all_clips)} clips, {out_clips.stat().st_size // 1024} KB)")

    overrides: dict[str, dict[str, str]] = {}
    for obj in env.objects:
        if obj.type.name != "AnimatorOverrideController":
            continue
        t = obj.read_typetree()
        cname = t.get("m_Name", str(obj.path_id))
        m_clips: dict[str, str] = {}
        for pair in t.get("m_Clips", []):
            orig_pid = pair.get("m_OriginalClip", {}).get("m_PathID", 0)
            over_pid = pair.get("m_OverrideClip", {}).get("m_PathID", 0)
            orig_name = clip_names_by_pid.get(orig_pid, "")
            over_name = clip_names_by_pid.get(over_pid, "")
            if orig_name and over_name:
                m_clips[orig_name] = over_name
        overrides[cname] = m_clips

    out_over = DATA_OUT / "animator_overrides.json"
    out_over.write_text(json.dumps(overrides, separators=(",", ":")), encoding="utf-8")
    print(f"[OK] animator_overrides.json ({len(overrides)} controllers, {out_over.stat().st_size // 1024} KB)")
    return {"clips": len(all_clips), "overrides": len(overrides)}


def export_vfx_manifest() -> dict:
    bundle = ROOT / "VFX" / "skilleffects_assets_all.bundle"
    env = UnityPy.load(str(bundle))
    counts = collections.Counter(o.type.name for o in env.objects)
    particles: list[dict] = []
    sprite_names: list[str] = []
    for obj in env.objects:
        if obj.type.name == "ParticleSystem":
            try:
                t = obj.read_typetree()
                particles.append(
                    {
                        "pathId": str(obj.path_id),
                        "duration": round(float(t.get("lengthInSec", 0.0)), 3),
                        "looping": bool(t.get("looping", False)),
                        "startDelay": round(float(t.get("startDelay", {}).get("scalar", 0.0)), 3)
                        if isinstance(t.get("startDelay"), dict)
                        else 0.0,
                    }
                )
            except Exception:
                pass
        elif obj.type.name == "Sprite":
            try:
                sprite_names.append(obj.read().m_Name)
            except Exception:
                pass
    manifest = {
        "bundle": str(bundle.name),
        "objectCounts": dict(counts),
        "particleSystemsCount": len(particles),
        "sampleParticleSystems": particles[:50],
        "spriteCount": len(sprite_names),
        "sampleSprites": sprite_names[:60],
    }
    (DATA_OUT / "vfx_manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(f"[OK] vfx_manifest.json ({len(particles)} ParticleSystems, {len(sprite_names)} Sprites)")
    return manifest


def export_ui_manifest() -> dict:
    bundle = ROOT / "UILayout" / "defaultlocalgroup_assets_all.bundle"
    env = UnityPy.load(str(bundle))
    counts = collections.Counter(o.type.name for o in env.objects)
    go_names: list[str] = []
    for obj in env.objects:
        if obj.type.name == "GameObject" and len(go_names) < 200:
            try:
                go_names.append(obj.read().m_Name)
            except Exception:
                pass
    manifest = {
        "bundle": str(bundle.name),
        "objectCounts": dict(counts),
        "sampleGameObjects": go_names,
    }
    (DATA_OUT / "ui_layout_manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(f"[OK] ui_layout_manifest.json ({sum(counts.values())} objects)")
    return manifest


def export_videos() -> dict:
    VIDEO_OUT.mkdir(parents=True, exist_ok=True)
    bundle = ROOT / "StoryAndVideo" / "video_assets_all.bundle"
    env = UnityPy.load(str(bundle))
    counts = collections.Counter(o.type.name for o in env.objects)
    videos: list[dict] = []
    for obj in env.objects:
        if obj.type.name == "VideoClip":
            try:
                t = obj.read_typetree()
                nm = t.get("m_Name", str(obj.path_id))
                orig = t.get("m_OriginalPath", "")
                res = t.get("m_ExternalResources", {})
                videos.append(
                    {
                        "name": nm,
                        "originalPath": orig,
                        "width": t.get("m_Width", 0),
                        "height": t.get("m_Height", 0),
                        "duration": round(float(t.get("m_FrameCount", 0)) / max(1.0, float(t.get("m_FrameRate", 30.0))), 2),
                        "hasExternal": bool(res.get("m_Source")),
                    }
                )
            except Exception:
                pass
    manifest = {
        "bundle": str(bundle.name),
        "objectCounts": dict(counts),
        "videos": videos,
    }
    (DATA_OUT / "video_manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(f"[OK] video_manifest.json ({len(videos)} VideoClips)")
    return manifest


def export_scenario_index() -> dict:
    scen_dir = ROOT / "ScenarioStateMachine" / "scenario"
    files = sorted(scen_dir.glob("*.asset.bundle"))
    groups: dict[str, int] = collections.Counter()
    for f in files:
        prefix = f.stem.split("_")[0]
        groups[prefix] += 1
    manifest = {
        "totalBundles": len(files),
        "uniqueScenarioGroups": len(groups),
        "topGroups": groups.most_common(40),
        "sampleFiles": [f.name for f in files[:30]],
    }
    (DATA_OUT / "scenario_index.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(f"[OK] scenario_index.json ({len(files)} bundles across {len(groups)} scenario groups)")
    return manifest


def main() -> None:
    DATA_OUT.mkdir(parents=True, exist_ok=True)
    export_all_localization()
    export_all_animations_and_overrides()
    export_vfx_manifest()
    export_ui_manifest()
    export_videos()
    export_scenario_index()
    print("[DONE] All bundle exports completed.")


if __name__ == "__main__":
    main()
