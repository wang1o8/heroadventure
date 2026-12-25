"""
Restore ALL missing runtime-sliced MiscItem & MiscAnimation objects across all 449 maps
(archway roofs like pailou13.5, fluttering banners qizi5, braziers huopen, distant mountains
yuanshan, stairs louti, lanterns, carpets, stones, etc.) from hero.zip + mono/*.jsonl.gz.

Also cleans up fallback generic map names in maps_index.json using Vietnamese localization.
"""
from __future__ import annotations

import collections
import gzip
import json
import pathlib
import re
import sys
import zipfile

sys.path.insert(0, r"D:\hero_assets\Code\MapWeb\deps")
import UnityPy

ROOT = pathlib.Path(r"D:\hero_assets")
WEB = ROOT / "web-game"
MONO_DIR = ROOT / "Code" / "MapWeb" / "mono"
MAPS_DIR = WEB / "public" / "data" / "maps"
IMG_DIR = WEB / "public" / "assets" / "img"
OFFSETS_PATH = WEB / "public" / "data" / "offsets.json"
INDEX_PATH = WEB / "public" / "data" / "maps_index.json"


def get_world_active_and_sr(env, allowed_gos: set[int] | None = None):
    """Map GameObject path_id -> (world_active, child_sr_list, world_xy)."""
    gos = {}
    trs = {}
    srs_by_go = {}
    for o in env.objects:
        t = o.type.name
        if t == "GameObject":
            gos[o.path_id] = o.read()
        elif t == "Transform":
            trs[o.path_id] = o.read()
        elif t == "SpriteRenderer":
            sr = o.read()
            srs_by_go[sr.m_GameObject.path_id] = sr

    tr_by_go = {tr.m_GameObject.path_id: tr for tr in trs.values()}
    active_cache: dict[int, bool] = {}

    def is_world_active(tr_pid: int) -> bool:
        if not tr_pid:
            return True
        if tr_pid in active_cache:
            return active_cache[tr_pid]
        tr = trs.get(tr_pid)
        if not tr:
            return True
        g = gos.get(tr.m_GameObject.path_id)
        on = bool(g.m_IsActive) if g else True
        if on and tr.m_Father.path_id:
            on = is_world_active(tr.m_Father.path_id)
        active_cache[tr_pid] = on
        return on

    info = {}
    for go_pid, tr in tr_by_go.items():
        if allowed_gos is not None and go_pid not in allowed_gos:
            continue
        child_srs = []
        for ch in tr.m_Children:
            ch_tr = trs.get(ch.path_id)
            if ch_tr and ch_tr.m_GameObject.path_id in srs_by_go:
                child_srs.append(srs_by_go[ch_tr.m_GameObject.path_id])
        if child_srs:
            tr_pid = next((k for k, v in trs.items() if v is tr), 0)
            info[go_pid] = (is_world_active(tr_pid), child_srs)
    return info


def main() -> None:
    z = zipfile.ZipFile(r"D:\hero\hero.zip")
    zip_names = set(z.namelist())

    print("[1/4] Loading map_assets_all.bundle Texture2D index ...", flush=True)
    e_assets = UnityPy.load(z.read("assets/aa/Android/map_assets_all.bundle"))
    tex_objs: dict[int, object] = {}
    for o in e_assets.objects:
        if o.type.name == "Texture2D":
            tex_objs[o.path_id] = o
    print(f"      Indexed {len(tex_objs)} Texture2D objects in map_assets_all.bundle", flush=True)

    # Also load shared prefab.bundle once for the 32 shared maps
    shared_bundle_name = "assets/aa/Android/prefabs_map_assets_assets/_artwork/map/prefab.bundle"
    e_shared = UnityPy.load(z.read(shared_bundle_name))
    shared_info = get_world_active_and_sr(e_shared)

    offsets = json.loads(OFFSETS_PATH.read_text(encoding="utf-8"))
    tex_size_cache: dict[int, tuple[int, int, str]] = {}

    def ensure_texture(tex_pid: int, fallback_name: str) -> tuple[str, int, int, str] | None:
        key = f"tex_{tex_pid}"
        if tex_pid in tex_size_cache:
            w, h, nm = tex_size_cache[tex_pid]
            return key, w, h, nm
        out_png = IMG_DIR / f"{key}.png"
        obj = tex_objs.get(tex_pid)
        if obj is None:
            return None
        try:
            tex = obj.read()
            w, h = int(tex.m_Width), int(tex.m_Height)
            nm = tex.m_Name or fallback_name
            if not out_png.exists():
                tex.image.save(out_png, compress_level=1)
            offsets[key] = [0, 0, w, h]
            tex_size_cache[tex_pid] = (w, h, nm)
            return key, w, h, nm
        except Exception:
            return None

    print("[2/4] Scanning mono/*.jsonl.gz and restoring missing MiscItem / MiscAnimation ...", flush=True)
    maps_updated = 0
    total_added = 0
    total_exported_tex = 0
    skipped_missing_tex = 0

    for map_path in sorted(MAPS_DIR.glob("*.json")):
        mid = map_path.stem
        mono_gz = MONO_DIR / f"{mid}.jsonl.gz"
        if not mono_gz.exists():
            continue

        # Collect MiscItem / MiscAnimation entries from mono
        misc_entries = []
        with gzip.open(mono_gz, "rt", encoding="utf-8") as f:
            for line in f:
                if "src_texture" not in line:
                    continue
                _pid, cls, fields = json.loads(line)
                if cls not in ("MiscItem", "MiscAnimation"):
                    continue
                if not fields.get("m_Enabled", 1):
                    continue
                tex_pid = (fields.get("src_texture") or {}).get("m_PathID", 0)
                if not tex_pid:
                    continue
                misc_entries.append((cls, fields))

        if not misc_entries:
            continue

        # Load prefab bundle for sortingLayer/sortingOrder/m_IsActive & empty-sprite verification
        bname = f"assets/aa/Android/prefabs_map_assets_assets/_artwork/map/prefab/map_{mid}.prefab.bundle"
        if bname in zip_names:
            go_sr_info = get_world_active_and_sr(UnityPy.load(z.read(bname)))
        else:
            go_sr_info = shared_info

        map_data = json.loads(map_path.read_text(encoding="utf-8"))

        # Strip any previous MiscRestored layer if re-running idempotently
        existing_misc_idx = [i for i, ly in enumerate(map_data["layers"]) if ly[0] == "MiscRestored"]
        if existing_misc_idx:
            bad = set(existing_misc_idx)
            map_data["rows"] = [r for r in map_data["rows"] if r[1] not in bad]
            for idx in sorted(existing_misc_idx, reverse=True):
                map_data["layers"].pop(idx)
                for r in map_data["rows"]:
                    if r[1] > idx:
                        r[1] -= 1

        ref_map = {r[0]: i for i, r in enumerate(map_data["refs"])}
        new_rows = []

        for cls, fields in misc_entries:
            go_pid = fields["m_GameObject"]["m_PathID"]
            entry = go_sr_info.get(go_pid)
            if not entry:
                continue
            world_active, child_srs = entry
            if not world_active:
                continue
            # Only restore when child SpriteRenderers had empty sprite (not already exported by export.py!)
            if not all(sr.m_Sprite.path_id == 0 for sr in child_srs):
                continue
            if not any(sr.m_Enabled for sr in child_srs):
                continue

            sr0 = next(sr for sr in child_srs if sr.m_Enabled)
            tex_pid = fields["src_texture"]["m_PathID"]
            tex_path_str = fields.get("texturePath") or ""
            # Skip subtle invisible helper flash if empty or broken
            was_cached = tex_pid in tex_size_cache
            res = ensure_texture(tex_pid, pathlib.Path(tex_path_str).stem or f"misc_{tex_pid}")
            if res is None:
                skipped_missing_tex += 1
                continue
            if not was_cached:
                total_exported_tex += 1

            key, w, h, nm = res
            if w <= 0 or h <= 0:
                continue

            piv = fields.get("src_texturePivot") or {"x": w * 0.5, "y": 0.0}
            wpos = fields.get("src_worldpos") or {"x": 0.0, "y": 0.0}
            slices = fields.get("listSliceData") or []
            flipx = bool(slices[0].get("flipx", 0)) if slices else False

            px = float(piv.get("x", w * 0.5)) / float(w)
            py = float(piv.get("y", 0.0)) / float(h)

            # Unique ref per (texture, pivot) so pivot is always 100% exact
            ref_key = key
            # Check if existing ref has different pivot; if so, append a new ref entry
            ref_idx = None
            if ref_key in ref_map:
                cand = map_data["refs"][ref_map[ref_key]]
                if abs(cand[2] - px) < 1e-4 and abs(cand[3] - py) < 1e-4:
                    ref_idx = ref_map[ref_key]
            if ref_idx is None:
                ref_idx = len(map_data["refs"])
                map_data["refs"].append([key, nm, round(px, 6), round(py, 6), 64.0, float(w), float(h), 0.0, 0.0])
                if ref_key not in ref_map:
                    ref_map[ref_key] = ref_idx

            wx = round(float(wpos.get("x", 0.0)) * 64.0, 3)
            wy = round(-float(wpos.get("y", 0.0)) * 64.0, 3)
            a = -1.0 if flipx else 1.0
            sl = int(sr0.m_SortingLayer)
            so = int(sr0.m_SortingOrder)
            alpha = round(float(sr0.m_Color.a), 3)
            if alpha <= 0.01:
                continue

            new_rows.append([ref_idx, -1, wx, wy, a, 0.0, 0.0, 1.0, sl, so, alpha])

        if new_rows:
            layer_idx = len(map_data["layers"])
            map_data["layers"].append(["MiscRestored", True, len(new_rows)])
            for row in new_rows:
                row[1] = layer_idx
            map_data["rows"].extend(new_rows)
            map_data["rows"].sort(key=lambda r: (r[8], r[9], r[3]))
            map_path.write_text(json.dumps(map_data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
            maps_updated += 1
            total_added += len(new_rows)

    print(f"[3/4] Writing updated offsets.json ({len(offsets)} entries) ...", flush=True)
    OFFSETS_PATH.write_text(json.dumps(offsets, separators=(",", ":")), encoding="utf-8")

    print("[4/4] Cleaning fallback map names in maps_index.json ...", flush=True)
    loc_raw = json.loads((WEB / "scripts" / "LocDataSingleLanguage_Vietnamese.decoded.json").read_text(encoding="utf-8"))
    loc = {i["$k"]: i["$v"] for i in loc_raw["__items"]}
    area_data = json.loads((WEB / "public" / "data" / "area_minimaps.json").read_text(encoding="utf-8"))
    pin_names = {}
    for area in area_data.get("areas", {}).values():
        for pin in area.get("pins", []):
            if pin.get("targetMapId") and pin.get("label"):
                pin_names[pin["targetMapId"]] = pin["label"]
    ow_data = json.loads((WEB / "public" / "data" / "overworld_regions.json").read_text(encoding="utf-8"))
    ow_list = ow_data if isinstance(ow_data, list) else ow_data.get("regions", [])
    for reg in ow_list:
        for loc_item in reg.get("locations", []):
            if loc_item.get("mapId") and loc_item.get("name"):
                pin_names.setdefault(loc_item["mapId"], loc_item["name"])

    def clean(s: str) -> str:
        return re.sub(r"<[^>]*>", "", s or "").strip()

    idx_list = json.loads(INDEX_PATH.read_text(encoding="utf-8"))
    renamed = 0
    manual_names = {
        "500": "Vô Danh Gia Viên",
        "508": "Vô Danh Gia Viên · Nội viện",
        "2033": "Văn Uyên Trai",
        "20220": "Bảo Quốc Tự",
        "20510": "Tiền phong hiệu cầm đồ",
    }
    for item in idx_list:
        mid = item["id"]
        if mid in manual_names:
            item["name"] = f"{manual_names[mid]} ({mid})"
            renamed += 1
            continue
        if item["name"].startswith(("Bản đồ ", "Sân Nội ", "Gian Phòng ")):
            vi = clean(loc.get(f"MapName_{mid}", "")) or clean(loc.get(f"WMapName_{mid}", "")) or pin_names.get(mid, "")
            if vi:
                item["name"] = f"{vi} ({mid})"
                renamed += 1
    INDEX_PATH.write_text(json.dumps(idx_list, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    print(
        f"[DONE] Updated {maps_updated} maps, restored {total_added} MiscItem/MiscAnimation props, "
        f"exported {total_exported_tex} new Texture2D PNGs (skipped {skipped_missing_tex}), renamed {renamed} maps.",
        flush=True,
    )


if __name__ == "__main__":
    main()
