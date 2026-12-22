"""
Chuyen doi du lieu tu D:\\hero_assets\\ sang dinh dang Web-ready JSON cho web-game.

Nguon su dung:
- Code/MapWeb/web/report.json       : Thong ke 449 map
- Code/MapWeb/web/offsets.js        : [dx, dy, pngW, pngH] cho 6.610 sprite
- Code/MapWeb/web/maps/<id>.js      : [layers, refs, rows]
- Code/MapWeb/mono/<id>.jsonl.gz    : CameraFollowBorder, GatewayObject, DoorObject, InteractiveObject

Dau ra:
- web-game/public/data/offsets.json
- web-game/public/data/maps_index.json
- web-game/public/data/maps/<id>.json  (cho danh sach map duoc chon hoac --all)
"""
from __future__ import annotations

import argparse
import gzip
import json
import shutil
import sys
from pathlib import Path

ROOT = Path(r"D:\hero_assets")
MAPWEB = ROOT / "Code" / "MapWeb"
WEB_SRC = MAPWEB / "web"
MONO_SRC = MAPWEB / "mono"

OUT = ROOT / "web-game" / "public"
DATA_OUT = OUT / "data"
MAPS_OUT = DATA_OUT / "maps"

# Danh sach map uu tien cho Phase 1 (co the mo rong voi --all)
DEFAULT_MAPS = [
    "20200",  # Thanh tran lon (nha cua, cay cao, cong chuyen canh)
    "10030",  # Lang / Thanh co day du BuildingStatic + Wall + _Block
    "10010",  # Canh nho nhanh de test
    "2033",   # Noi that / phong
    "20510",  # Noi that / gian nha
    "20220",  # Dich cua tu 20200
    "20300",  # Canh lon thu 3
]

# Ten than thien (tam gan nhan tieng Viet cho ban do thu nghiem)
FRIENDLY_NAMES: dict[str, str] = {
    "20200": "Đại Lương Thành (20200)",
    "20220": "Sân Nội 20220",
    "1100": "Vô Danh Tiểu Thôn (1100)",
    "10030": "Ngoại ô Sở Tương (10030)",
    "10010": "Mật Thất Nhỏ (10010)",
    "2033": "Gian Phòng 2033",
    "20510": "Gian Phòng 20510",
    "20300": "Lâm An Thành (20300)",
}


def load_js_assignment(path: Path) -> dict | list:
    txt = path.read_text(encoding="utf-8")
    idx = txt.index("=")
    return json.loads(txt[idx + 1 :].strip().rstrip(";"))


def load_map_js(path: Path) -> list:
    txt = path.read_text(encoding="utf-8")
    return json.loads(txt[txt.index("(") + 1 : txt.rindex(")")])


def parse_mono(map_id: str) -> dict:
    mono_path = MONO_SRC / f"{map_id}.jsonl.gz"
    camera = None
    gateways = []
    doors = []
    blockers = []

    if not mono_path.exists():
        return {"camera": camera, "gateways": gateways, "doors": doors, "blockers": blockers}

    origins = {}
    seen_gates = set()
    with gzip.open(mono_path, "rt", encoding="utf-8") as f:
        for line in f:
            if not any(
                k in line
                for k in (
                    "CameraFollowBorder",
                    "GatewayObject",
                    "DoorObject",
                    '"InteractiveObject"',
                )
            ):
                continue
            _pid, cls, fields = json.loads(line)
            go = fields.get("m_GameObject", {}).get("m_PathID")
            if cls == "InteractiveObject" and go:
                origins[go] = fields.get("m_pos")
            if cls == "CameraFollowBorder":
                camera = {
                    "xMin": fields.get("xMin", 0),
                    "yMin": fields.get("yMin", 0),
                    "xMax": fields.get("xMax", 0),
                    "yMax": fields.get("yMax", 0),
                    "noScrolling": bool(fields.get("noScrolling", 0)),
                    "anchorTile": fields.get("anchorTile", {"x": 0, "y": 0}),
                    "mMapWidth": fields.get("mMapWidth", 0),
                    "mMapHeight": fields.get("mMapHeight", 0),
                }
            elif cls == "GatewayObject":
                p = fields.get("m_pos") or {"x": 0, "y": 0}
                q = fields.get("TargetCellPos") or {"x": 0, "y": 0}
                target_id = str(fields.get("TargetMapID", "0"))
                key = (p["x"], p["y"], target_id, q["x"], q["y"])
                if key in seen_gates:
                    continue
                seen_gates.add(key)
                gateways.append(
                    {
                        "x": int(p["x"]),
                        "y": int(p["y"]),
                        "targetMapId": target_id,
                        "targetX": int(q["x"]),
                        "targetY": int(q["y"]),
                        "saveId": fields.get("SaveID", 0),
                        "enabled": bool(fields.get("m_Enabled", 1)),
                    }
                )
            elif cls == "DoorObject":
                pass_pos = fields.get("passPos") or []
                doors.append(
                    {
                        "saveId": fields.get("SaveID", 0),
                        "go": go,
                        "open": bool(fields.get("bOpen", 0)),
                        "passPos": [
                            {"x": int(pt["x"]), "y": int(pt["y"])}
                            for pt in pass_pos
                            if isinstance(pt, dict) and "x" in pt and "y" in pt
                        ],
                    }
                )
            elif cls == "InteractiveObject" and fields.get("mCanBlock"):
                p = fields.get("m_pos") or {"x": 0, "y": 0}
                blockers.append(
                    {
                        "x": int(p["x"]),
                        "y": int(p["y"]),
                        "passPos": [{"x": pt["x"], "y": pt["y"]} for pt in fields.get("passPos") or []],
                        "w": max(1, int(fields.get("blockwidth", 1))),
                        "h": max(1, int(fields.get("blockheight", 1))),
                        "saveId": fields.get("SaveID", 0),
                    }
                )

    for door in doors:
        origin = origins.get(door.pop("go"))
        if origin:
            for point in door["passPos"]:
                point["x"] += origin["x"]
                point["y"] += origin["y"]
        else:
            door["passPos"] = []
    return {
        "camera": camera,
        "gateways": gateways,
        "doors": doors,
        "blockers": blockers,
    }


def export_map(map_id: str, report: dict) -> dict | None:
    js_path = WEB_SRC / "maps" / f"{map_id}.js"
    if not js_path.exists():
        print(f"[SKIP] Missing {js_path}", file=sys.stderr)
        return None
    layers, refs, rows = load_map_js(js_path)
    mono = parse_mono(map_id)

    payload = {
        "id": map_id,
        "name": FRIENDLY_NAMES.get(map_id, f"Bản đồ {map_id}"),
        "layers": layers,
        "refs": refs,
        "rows": rows,
        "camera": mono["camera"],
        "gateways": mono["gateways"],
        "doors": mono["doors"],
        "blockers": mono["blockers"],
    }
    out_file = MAPS_OUT / f"{map_id}.json"
    out_file.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    info = report.get(map_id, {})
    return {
        "id": map_id,
        "name": payload["name"],
        "tiles": info.get("tiles", 0),
        "sprites": info.get("sprites", 0),
        "draw": len(rows),
        "gateways": len(mono["gateways"]),
        "blockers": len(mono["blockers"]),
        "exported": True,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Convert hero_assets maps to Web-ready JSON")
    parser.add_argument("--all", action="store_true", help="Export all 449 maps (takes ~60s)")
    parser.add_argument("--maps", nargs="*", help="Specific map IDs to export")
    args = parser.parse_args()

    DATA_OUT.mkdir(parents=True, exist_ok=True)
    MAPS_OUT.mkdir(parents=True, exist_ok=True)

    # 1. offsets.json
    offsets = load_js_assignment(WEB_SRC / "offsets.js")
    (DATA_OUT / "offsets.json").write_text(json.dumps(offsets, separators=(",", ":")), encoding="utf-8")
    print(f"[OK] offsets.json ({len(offsets)} sprites)")

    # 3. report.json
    report = json.loads((WEB_SRC / "report.json").read_text(encoding="utf-8"))

    # 4. export maps
    if args.all:
        target_ids = sorted(
            [k for k, v in report.items() if k != "shared" and v.get("draw", 0) > 0],
            key=lambda x: int(x) if x.isdigit() else 999999,
        )
    elif args.maps:
        target_ids = args.maps
    else:
        target_ids = DEFAULT_MAPS

    index_list = []
    for mid in target_ids:
        meta = export_map(mid, report)
        if meta:
            index_list.append(meta)
            print(
                f"  [MAP] {mid} -> {meta['draw']:,} rows, {meta['gateways']} gateways, {meta['blockers']} blockers"
            )

    (DATA_OUT / "maps_index.json").write_text(
        json.dumps(index_list, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(f"[OK] maps_index.json ({len(index_list)} maps ready)")


if __name__ == "__main__":
    main()
