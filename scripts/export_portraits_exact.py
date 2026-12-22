"""
Xuat chinh xac portraits & sprite_index truc tiep tu bundle goc theo <PathID>.png
(KHONG lay tu D:\\hero_assets\\Sprite\\ vi thu muc do bi doi ten _1, _2 khi trung ten!).

Dau ra:
- public/assets/portraits_exact/<PathID>.png  (tu portraits_assets_all.bundle)
- public/data/portrait_index.json             (PathID -> { name, w, h, pivotX, pivotY, ppu })
- public/data/portrait_by_name.json           (ten goc -> danh sach PathID theo dung thu tu)
- public/data/sprite_index.json               (PathID -> { name, w, h, pivotX, pivotY, ppu } tu chara_assets_all.bundle)
- public/data/worldmap_cities.json            (toa do chinh xac cua tung CityIcon tu UIWorldMapManager trong defaultlocalgroup_assets_all.bundle)
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

from PIL import Image

sys.path.insert(0, r"D:\hero_assets\Code\MapWeb\deps")
import UnityPy

ROOT = Path(r"D:\hero_assets")
PUBLIC = ROOT / "web-game" / "public"
DATA_OUT = PUBLIC / "data"
PORT_OUT = PUBLIC / "assets" / "portraits_exact"


def export_portraits_by_pathid() -> None:
    PORT_OUT.mkdir(parents=True, exist_ok=True)
    bundle = ROOT / "Characters" / "portraits_assets_all.bundle"
    print(f"[INFO] Loading {bundle} ...")
    env = UnityPy.load(str(bundle))

    index: dict[str, dict] = {}
    by_name: dict[str, list[str]] = {}
    count = 0

    for obj in env.objects:
        if obj.type.name != "Sprite":
            continue
        sp = obj.read()
        pid = str(obj.path_id)
        name = sp.m_Name
        r = sp.m_Rect
        pv = sp.m_Pivot

        index[pid] = {
            "name": name,
            "w": round(float(r.width), 1),
            "h": round(float(r.height), 1),
            "pivotX": round(float(pv.x), 4),
            "pivotY": round(float(pv.y), 4),
            "ppu": round(float(sp.m_PixelsToUnits), 2),
        }
        by_name.setdefault(name, []).append(pid)

        # Save PNG named by exact PathID (zero collision!)
        dst = PORT_OUT / f"{pid}.png"
        if not dst.exists():
            try:
                img = sp.image
                if max(img.size) > 420:
                    img.thumbnail((420, 420), Image.Resampling.LANCZOS)
                img.save(dst, optimize=True)
            except Exception as ex:
                print(f"  [WARN] failed {pid} ({name}): {ex}")
        count += 1

    (DATA_OUT / "portrait_index.json").write_text(
        json.dumps(index, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
    for ids in by_name.values():
        ids.sort(key=lambda i: abs(index[i]["w"] - 710))
    (DATA_OUT / "portrait_by_name.json").write_text(
        json.dumps(by_name, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
    dups = {k: v for k, v in by_name.items() if len(v) > 1}
    print(f"[OK] Exported {count} portraits by PathID ({len(dups)} duplicate names cleanly separated!)")


def export_chara_sprite_index() -> None:
    bundle = ROOT / "Characters" / "chara_assets_all.bundle"
    print(f"[INFO] Indexing sprites from {bundle} ...")
    env = UnityPy.load(str(bundle))

    index: dict[str, dict] = {}
    for obj in env.objects:
        if obj.type.name != "Sprite":
            continue
        sp = obj.read()
        r = sp.m_Rect
        pv = sp.m_Pivot
        index[str(obj.path_id)] = {
            "name": sp.m_Name,
            "w": round(float(r.width), 1),
            "h": round(float(r.height), 1),
            "pivotX": round(float(pv.x), 4),
            "pivotY": round(float(pv.y), 4),
            "ppu": round(float(sp.m_PixelsToUnits), 2),
        }

    out = DATA_OUT / "sprite_index.json"
    out.write_text(json.dumps(index, separators=(",", ":")), encoding="utf-8")
    print(f"[OK] sprite_index.json ({len(index):,} sprites, {out.stat().st_size // 1024} KB)")


def export_worldmap_cities() -> None:
    bundle = ROOT / "UILayout" / "defaultlocalgroup_assets_all.bundle"
    print(f"[INFO] Reading UIWorldMapManager from {bundle} ...")
    env = UnityPy.load(str(bundle))

    go: dict[int, str] = {}
    rt: dict[int, dict] = {}
    go_to_rt: dict[int, int] = {}
    sprites: dict[int, str] = {}
    img_by_go: dict[int, int] = {}

    for o in env.objects:
        tn = o.type.name
        if tn == "GameObject":
            try:
                go[o.path_id] = o.read().m_Name
            except Exception:
                pass
        elif tn == "RectTransform":
            try:
                t = o.read_typetree()
                rt[o.path_id] = t
                go_to_rt[t["m_GameObject"]["m_PathID"]] = o.path_id
            except Exception:
                pass
        elif tn == "Sprite":
            try:
                sprites[o.path_id] = o.read().m_Name
            except Exception:
                pass
        elif tn == "MonoBehaviour":
            try:
                t = o.read_typetree()
                if "m_Sprite" in t and isinstance(t["m_Sprite"], dict):
                    pid = t["m_Sprite"].get("m_PathID", 0)
                    if pid:
                        img_by_go[t["m_GameObject"]["m_PathID"]] = pid
            except Exception:
                pass

    world_maps: dict[str, list[dict]] = {}
    for gid, nm in go.items():
        if not nm.startswith("Map_100"):
            continue
        root_rt = rt.get(go_to_rt.get(gid, 0))
        if not root_rt:
            continue
        cities: list[dict] = []
        # Walk down to find CityIcon
        stack = [c["m_PathID"] for c in root_rt.get("m_Children", [])]
        while stack:
            rid = stack.pop()
            node = rt.get(rid)
            if not node:
                continue
            ngid = node["m_GameObject"]["m_PathID"]
            if go.get(ngid) == "CityIcon":
                for ch in node.get("m_Children", []):
                    crt = rt.get(ch["m_PathID"])
                    if not crt:
                        continue
                    cgid = crt["m_GameObject"]["m_PathID"]
                    pos = crt.get("m_AnchoredPosition", {})
                    sz = crt.get("m_SizeDelta", {})
                    sp_name = sprites.get(img_by_go.get(cgid, 0), "")
                    cities.append(
                        {
                            "mapId": go.get(cgid, ""),
                            "sprite": sp_name,
                            "x": round(float(pos.get("x", 0.0)), 2),
                            "y": round(float(pos.get("y", 0.0)), 2),
                            "w": round(float(sz.get("x", 0.0)), 2),
                            "h": round(float(sz.get("y", 0.0)), 2),
                            # Normalize to 1920x1080 percentage (UI y is up -> CSS top is inverted)
                            "xPct": round((float(pos.get("x", 0.0)) + float(sz.get("x", 0.0)) / 2) / 1920.0 * 100.0, 2),
                            "yPct": round((1080.0 - float(pos.get("y", 0.0))) / 1080.0 * 100.0, 2),
                        }
                    )
            else:
                stack.extend(c["m_PathID"] for c in node.get("m_Children", []))
        if cities:
            world_maps[nm] = cities

    out = DATA_OUT / "worldmap_cities.json"
    out.write_text(json.dumps(world_maps, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[OK] worldmap_cities.json ({len(world_maps)} worldmap regions)")


def main() -> None:
    DATA_OUT.mkdir(parents=True, exist_ok=True)
    export_portraits_by_pathid()
    export_chara_sprite_index()
    export_worldmap_cities()


if __name__ == "__main__":
    main()
