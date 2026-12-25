"""
Extract all assets for the /goal restoration:
1. Overworld Region Maps (Map_1000..Map_1007): backgrounds (1000..1007.png), full-continent bg_3.jpg,
   exact CityIcon building sprites, IconType_1..4 diamond emblems, titlebg.png, headbg.png, btnbg.png,
   and overworld_regions.json with exact Unity coordinates & Vietnamese names.
2. Full-color Area Minimaps (all 108 Map_Normal_*.png -> public/assets/maps_color/*.jpg) + map_color_index.json.
3. Official Vietnamese Region Entry Calligraphy Banners (title_*_vi.png -> public/assets/ui/titles/*.png).
4. MainMenuUI & PlayerCreateUI artwork: Bg_1.jpg, bg_9.jpg, Title_vi.png, TitleButton.png, TitleButtonHover.png,
   Diff0_vi..Diff3_vi, Diff100_vi, DiffSelect.png, Panel1.png, Panel5.png.
5. All 4 DLC banners (DLC1..4_1_vi.jpg), DLC3 bonus portraits (dlc3_portrait_assets_all.bundle),
   DLC Kungfu + DLC Traits merged into kungfu_full.json & traits_full.json, and fief_full.json (7 Gia Vien buildings).
"""
from __future__ import annotations

import json
import re
import shutil
import sys
from pathlib import Path
from typing import Any

import UnityPy
from PIL import Image

ROOT = Path(r"D:\hero_assets")
TEX_DIR = ROOT / "Texture2D"
SP_DIR = ROOT / "Sprite"
WEB = ROOT / "web-game"
PUBLIC = WEB / "public"
DATA_OUT = PUBLIC / "data"

OW_OUT = PUBLIC / "assets" / "overworld"
OW_ICONS = OW_OUT / "icons"
COLOR_MAP_OUT = PUBLIC / "assets" / "maps_color"
TITLES_OUT = PUBLIC / "assets" / "ui" / "titles"
SCREEN_OUT = PUBLIC / "assets" / "ui" / "screens"
DLC_OUT = PUBLIC / "assets" / "ui" / "dlc"
DLC3_PORT_OUT = PUBLIC / "assets" / "portraits_dlc3"

sys.path.insert(0, str(WEB / "scripts"))
from decode_character_pool import OdinRefDecoder


def clean(s: Any) -> str:
    if not s:
        return ""
    return re.sub(r"<[^>]+>", "", str(s)).replace("\\n", "\n").strip()


def decode_cfg(name: str) -> tuple[Any, OdinRefDecoder]:
    p = ROOT / "Config" / "json" / f"{name}.json"
    raw = json.loads(p.read_text(encoding="utf8"))
    dec = OdinRefDecoder(bytes(raw["serializationData"]["SerializedBytes"]))
    return dec.parse(), dec


def load_loc() -> dict[str, str]:
    parsed, _ = decode_cfg("LocDataSingleLanguage_Vietnamese")
    return {e["$k"]: e["$v"] for e in parsed["__items"]}


def save_jpg(src: Path, dst: Path, max_w: int | None = None, quality: int = 86) -> bool:
    if not src.exists():
        return False
    dst.parent.mkdir(parents=True, exist_ok=True)
    im = Image.open(src).convert("RGB")
    if max_w and im.width > max_w:
        h = int(im.height * (max_w / im.width))
        im = im.resize((max_w, h), Image.LANCZOS)
    im.save(dst, quality=quality)
    return True


def find_sprite_file(name: str) -> Path | None:
    for d in (SP_DIR, TEX_DIR):
        p = d / f"{name}.png"
        if p.exists():
            return p
    return None


def export_overworld(env: UnityPy.Environment, loc: dict[str, str]) -> None:
    OW_OUT.mkdir(parents=True, exist_ok=True)
    OW_ICONS.mkdir(parents=True, exist_ok=True)

    # 1. Export continent map (bg_3) + 8 region green pixel-art maps (1000..1007)
    save_jpg(TEX_DIR / "bg_3.png", OW_OUT / "continent.jpg", max_w=1600, quality=86)
    for rid in range(1000, 1008):
        src = TEX_DIR / f"{rid}.png"
        if src.exists():
            shutil.copy2(src, OW_OUT / f"region_{rid}.png")

    # 2. Export UIWorldMapIcon & StandTag sprites
    for sp_name in ("titlebg", "headbg", "btnbg", "IconType_0", "IconType_1", "IconType_2", "IconType_3", "IconType_4", "battle0_0", "task_0", "task_1"):
        p = find_sprite_file(sp_name)
        if p:
            shutil.copy2(p, OW_ICONS / f"{sp_name}.png")

    # Also grab from bundle if any missed
    for o in env.objects:
        if o.type.name == "Sprite":
            n = o.peek_name()
            if n in ("titlebg", "headbg", "btnbg", "IconType_0", "IconType_1", "IconType_2", "IconType_3", "IconType_4", "battle0_0", "task_0", "task_1"):
                dst = OW_ICONS / f"{n}.png"
                if not dst.exists():
                    o.read().image.save(dst)

    # 3. Extract ALL Map_1000..Map_1007 CityIcon entries + building sprites from defaultlocalgroup + worldmap_cities.json
    maps_index = json.loads((DATA_OUT / "maps_index.json").read_text(encoding="utf8"))
    map_names = {m["id"]: m["name"] for m in maps_index}
    wm_cities = json.loads((DATA_OUT / "worldmap_cities.json").read_text(encoding="utf8"))

    # Parse UIWorldMapManager rect transforms to get iconType (IconType_1..4) and exact positions
    sprites_by_id, gos, rts, imgs = {}, {}, {}, {}
    for o in env.objects:
        tn = o.type.name
        if tn == "Sprite":
            sprites_by_id[o.path_id] = o.peek_name()
        elif tn == "GameObject":
            gos[o.path_id] = o.peek_name()
        elif tn == "RectTransform":
            t = o.read_typetree()
            rts[o.path_id] = (
                t["m_GameObject"]["m_PathID"],
                t["m_Father"]["m_PathID"],
                (float(t["m_AnchoredPosition"]["x"]), float(t["m_AnchoredPosition"]["y"])),
                (float(t["m_SizeDelta"]["x"]), float(t["m_SizeDelta"]["y"])),
            )
        elif tn == "MonoBehaviour":
            t = o.read_typetree()
            go = t.get("m_GameObject", {}).get("m_PathID", 0)
            if t.get("m_Sprite", {}).get("m_PathID"):
                imgs[go] = sprites_by_id.get(t["m_Sprite"]["m_PathID"], "")

    children: dict[int, list[int]] = {}
    roots: dict[str, int] = {}
    for pid, (go, father, *_) in rts.items():
        if father == 0:
            roots[gos.get(go, "")] = pid
        else:
            children.setdefault(father, []).append(pid)

    def collect_sprites(pid: int) -> list[str]:
        out: list[str] = []
        go = rts[pid][0]
        if go in imgs and imgs[go]:
            out.append(imgs[go])
        for c in children.get(pid, []):
            out.extend(collect_sprites(c))
        return out

    # Region metadata & continent coordinates on bg_3.jpg
    region_meta = {
        "1000": {"name": "Vô Danh Địa Khu", "continentX": 46, "continentY": 47, "dlc": None, "desc": "Nơi khởi đầu hành trình giang hồ: Vô Danh Tiểu Thôn, Phá Miếu, Mê Tung Lâm, Thanh Phong Trại."},
        "1001": {"name": "Sở Tương Địa Khu", "continentX": 43, "continentY": 67, "dlc": None, "desc": "Miền nam Trung Nguyên với Sở Tương Thành, Đạo Huyền Tông, Hắc Phong Trại và Diệp Gia Quân."},
        "1002": {"name": "Trung Châu Địa Khu", "continentX": 52, "continentY": 26, "dlc": None, "desc": "Kinh đô phồn hoa Đại Lương Thành, Thích Pháp Tự, Nho Thánh Quán và Cửu Lưu Môn."},
        "1003": {"name": "Đông Nam Địa Khu", "continentX": 69, "continentY": 57, "dlc": None, "desc": "Vùng Giang Nam trù phú với Lâm An Thành, Lang Gia Kiếm Các, Diệu Âm Phường và Bản Thảo Môn."},
        "1004": {"name": "Nam Cương Địa Khu", "continentX": 30, "continentY": 78, "dlc": None, "desc": "Rừng sâu Nam Cương huyền bí với Vu Cổ, Miêu Cương và Hoa Hải."},
        "1005": {"name": "Tây Vực Địa Khu", "continentX": 17, "continentY": 38, "dlc": None, "desc": "Sa mạc biên ải Tây Vực với Viêm Thành, Thánh Hỏa Tông, Trường An Khách Sạn và Ngọc Môn Quan."},
        "1006": {"name": "Bắc Cương Tuyết Nguyên", "continentX": 73, "continentY": 16, "dlc": None, "desc": "Miền tuyết phủ phương Bắc với Từ Gia Truân, Lăng Tuyết Trang và Long Mạch Bảo Tàng."},
        "1007": {"name": "Đông Hải Quần Đảo (DLC)", "continentX": 88, "continentY": 44, "dlc": "dlc4", "desc": "Hải ngoại quần đảo với Hoàng Mộc Cảng, Vạn Trúc Khê và Càng Man Doanh Địa."},
    }

    # Build sprite cache from defaultlocalgroup for any missing building sprites
    bundle_sprites = {}
    for o in env.objects:
        if o.type.name == "Sprite":
            n = o.peek_name()
            if n not in bundle_sprites:
                bundle_sprites[n] = o

    wm_pid = roots.get("UIWorldMapManager")
    regions_out = []
    exported_bldg = set()

    for rid in [str(x) for x in range(1000, 1008)]:
        key = f"Map_{rid}"
        meta = region_meta[rid]
        # Combine wm_cities sprite hints + UIWorldMapManager exact nodes
        city_hint = {c["mapId"]: c for c in wm_cities.get(key, [])}
        locs = []
        if wm_pid:
            for c in children.get(wm_pid, []):
                if gos.get(rts[c][0], "") != key:
                    continue
                q = [c]
                city_pid = None
                while q:
                    cur = q.pop(0)
                    if gos.get(rts[cur][0], "") == "CityIcon":
                        city_pid = cur
                        break
                    q.extend(children.get(cur, []))
                if not city_pid:
                    continue
                for gc in children.get(city_pid, []):
                    ggo, _, (gx, gy), (gw, gh) = rts[gc]
                    mid = gos.get(ggo, "").strip()
                    if not mid or not mid.isdigit():
                        continue
                    all_s = collect_sprites(gc)
                    hint = city_hint.get(mid, {})
                    bldg_sp = hint.get("sprite", "")
                    if not bldg_sp:
                        for s in all_s:
                            if not s.startswith(("IconType_", "task_", "titlebg", "battle")):
                                bldg_sp = s
                                break
                    icon_type = next((s for s in all_s if s.startswith("IconType_")), "IconType_1")
                    # Save building sprite PNG if found
                    bldg_url = None
                    if bldg_sp:
                        safe = re.sub(r"[^A-Za-z0-9_-]", "_", bldg_sp)
                        dst = OW_ICONS / f"bldg_{safe}.png"
                        if not dst.exists():
                            pf = find_sprite_file(bldg_sp)
                            if pf:
                                shutil.copy2(pf, dst)
                            elif bldg_sp in bundle_sprites:
                                bundle_sprites[bldg_sp].read().image.save(dst)
                        if dst.exists():
                            bldg_url = f"./assets/overworld/icons/bldg_{safe}.png"
                            exported_bldg.add(safe)
                    # Unity UIWorldMapManager uses 1920x1080 bottom-left origin (0..1920, 0..1080)
                    x_pct = round(max(5.0, min(95.0, (gx / 1920.0) * 100.0)), 2)
                    y_pct = round(max(8.0, min(92.0, (1.0 - gy / 1080.0) * 100.0)), 2)
                    raw_name = map_names.get(mid, f"Địa điểm {mid}")
                    short_name = re.sub(r"\s*\(\d+\)\s*$", "", raw_name).strip()
                    locs.append({
                        "mapId": mid,
                        "name": short_name,
                        "fullName": raw_name,
                        "xPct": x_pct,
                        "yPct": y_pct,
                        "w": round(gw),
                        "h": round(gh),
                        "buildingSprite": bldg_url,
                        "iconType": icon_type,
                        "playable": mid in map_names,
                        "dlc": "dlc2" if bldg_sp == "jiuliumen" else ("dlc4" if rid == "1007" else None),
                    })
        regions_out.append({
            "id": rid,
            "name": meta["name"],
            "desc": meta["desc"],
            "continentX": meta["continentX"],
            "continentY": meta["continentY"],
            "dlc": meta["dlc"],
            "bg": f"./assets/overworld/region_{rid}.png",
            "locations": locs,
        })

    (DATA_OUT / "overworld_regions.json").write_text(
        json.dumps(regions_out, ensure_ascii=False, separators=(",", ":")), encoding="utf8"
    )
    print(f"[OK] Overworld regions exported: {len(regions_out)} regions, {sum(len(r['locations']) for r in regions_out)} locations, {len(exported_bldg)} building sprites")


def export_color_minimaps() -> None:
    COLOR_MAP_OUT.mkdir(parents=True, exist_ok=True)
    index: dict[str, str] = {}
    for p in sorted(TEX_DIR.glob("Map_Normal_*.png")):
        mid = p.stem.replace("Map_Normal_", "")
        dst = COLOR_MAP_OUT / f"{mid}.jpg"
        if save_jpg(p, dst, max_w=520, quality=86):
            index[mid] = f"./assets/maps_color/{mid}.jpg"
    (DATA_OUT / "map_color_index.json").write_text(
        json.dumps(index, ensure_ascii=False), encoding="utf8"
    )
    print(f"[OK] Colored area minimaps exported: {len(index)}")


def export_region_titles() -> None:
    TITLES_OUT.mkdir(parents=True, exist_ok=True)
    index: dict[str, str] = {}
    for p in sorted(TEX_DIR.glob("title_*_vi.png")):
        mid = p.stem.replace("title_", "").replace("_vi", "")
        if not mid.isdigit():
            continue
        dst = TITLES_OUT / f"title_{mid}_vi.png"
        shutil.copy2(p, dst)
        index[mid] = f"./assets/ui/titles/title_{mid}_vi.png"
    (DATA_OUT / "map_title_banners.json").write_text(
        json.dumps(index, ensure_ascii=False), encoding="utf8"
    )
    print(f"[OK] Vietnamese map calligraphy banners exported: {len(index)}")


def export_screens_and_dlc(loc: dict[str, str]) -> None:
    SCREEN_OUT.mkdir(parents=True, exist_ok=True)
    DLC_OUT.mkdir(parents=True, exist_ok=True)
    DLC3_PORT_OUT.mkdir(parents=True, exist_ok=True)

    # MainMenuUI & PlayerCreateUI backgrounds & logo & difficulty plaques
    save_jpg(TEX_DIR / "Bg_1.png", SCREEN_OUT / "main_bg.jpg", max_w=1600, quality=86)
    save_jpg(TEX_DIR / "bg_9.png", SCREEN_OUT / "create_bg.jpg", max_w=1600, quality=85)
    for fn in ("Title_vi.png", "Title.png", "TitleButton.png", "TitleButtonHover.png", "DiffSelect.png", "DiffLock.png",
               "Diff0_vi.png", "Diff1_vi.png", "Diff2_vi.png", "Diff3_vi.png", "Diff100_vi.png", "Panel1.png", "Panel5.png"):
        p = find_sprite_file(fn.replace(".png", ""))
        if p:
            shutil.copy2(p, SCREEN_OUT / fn)

    # All 4 DLC Vietnamese showcase banners
    for dlc_i in range(1, 5):
        for sub_i in range(1, 4):
            src = TEX_DIR / f"DLC{dlc_i}_{sub_i}_vi.png"
            if src.exists():
                save_jpg(src, DLC_OUT / f"DLC{dlc_i}_{sub_i}_vi.jpg", max_w=460, quality=85)

    # Export curated DLC3 bonus portraits from dlc3_portrait_assets_all.bundle
    dlc3_bundle = ROOT / "Characters" / "dlc3_portrait_assets_all.bundle"
    dlc3_portraits = []
    if dlc3_bundle.exists():
        e3 = UnityPy.load(str(dlc3_bundle))
        seen = set()
        for o in e3.objects:
            if o.type.name != "Sprite":
                continue
            n = o.peek_name()
            if not re.match(r"^[A-Za-z0-9_-]+$", n) or n in seen:
                continue
            sp = o.read()
            im = sp.image
            if im.width < 120 or im.height < 120:
                continue
            seen.add(n)
            dst = DLC3_PORT_OUT / f"dlc3_{n}.png"
            if not dst.exists():
                if im.width > 360:
                    h = int(im.height * (360 / im.width))
                    im = im.resize((360, h), Image.LANCZOS)
                im.save(dst)
            dlc3_portraits.append({"id": f"dlc3_{n}", "name": f"Chân dung DLC3 #{len(dlc3_portraits)+1}", "image": f"./assets/portraits_dlc3/dlc3_{n}.png"})
            if len(dlc3_portraits) >= 16:
                break

    # Export Fief (DLC1 Gia Vien / Homestead) 7 buildings from FiefData.json
    fief_names = {
        "正房": ("Chính Phòng", "Trung tâm Gia Viên — nghỉ ngơi miễn phí, hồi đầy Thể lực & Tâm tình, tăng Điểm Tiềm Năng."),
        "华清泉": ("Hoa Thanh Tuyền", "Suối nước nóng dưỡng sinh — tăng giới hạn Sinh lực & Nội lực tối đa cho toàn đội."),
        "天工坊": ("Thiên Công Phường", "Xưởng rèn đúc tinh xảo — tăng Công kích, mở khóa rèn trang bị cao cấp và giảm phí cường hóa."),
        "药膳坊": ("Dược Thiện Phường", "Phòng luyện đan & nấu ăn — sản xuất Bạc mỗi ngày, tăng EXP nghề nấu ăn & luyện đan."),
        "后山": ("Hậu Sơn Linh Địa", "Khu khai khoáng, hái thuốc, chăn nuôi linh thú — thu hoạch tài nguyên và tăng tốc thuần thú."),
        "悟道碑": ("Ngộ Đạo Bi", "Bia đá khắc võ học cổ — lĩnh ngộ Điểm Võ Đạo và tăng tốc độ tu luyện võ công."),
        "珍宝阁": ("Trân Bảo Các", "Kho tàng lưu giữ kỳ trân dị bảo — chia sẻ trang bị & thưởng điểm danh vọng giang hồ."),
    }
    fief_parsed, _ = decode_cfg("FiefData")
    fief_buildings = []
    for idx, e in enumerate(fief_parsed["__items"]):
        k = e["$k"]
        v = e["$v"]
        vi_name, vi_desc = fief_names.get(k, (k, "Công trình Gia Viên."))
        fief_buildings.append({
            "id": f"fief_{idx+1}",
            "rawKey": k,
            "name": vi_name,
            "desc": vi_desc,
            "toMapId": str(v.get("ToMapID", "") or ""),
            "maxLevel": 5,
            "baseCost": 180 + idx * 45,
            "bonusType": ["stamina", "maxHp", "atk", "silver", "pet", "dao", "fame"][idx % 7],
        })

    # Also unlock DLC Kungfu entries into kungfu_full.json (merge dlc* Kungfu we skipped earlier!)
    kf_path = DATA_OUT / "kungfu_full.json"
    kf_list = json.loads(kf_path.read_text(encoding="utf8"))
    existing_ids = {k["id"] for k in kf_list}
    _, kf_dec = decode_cfg("KungfuData")
    dlc_kf_added = 0
    for k in kf_dec.refs.values():
        if not (isinstance(k, dict) and "Uid" in k and "UName" in k and "KungfuType" in k):
            continue
        uname = str(k.get("UName", ""))
        uid = int(k.get("Uid", 0) or 0)
        if uid <= 0 or f"kf_{uid}" in existing_ids:
            continue
        if not ("dlc" in uname.lower() or "DLC" in uname):
            continue
        ktype = int(k.get("KungfuType", 0))
        if ktype not in (0, 1, 2, 4):
            continue
        vi_name = clean(loc.get("KunfuName_" + uname, ""))
        if not vi_name:
            continue
        existing_ids.add(f"kf_{uid}")
        rar = max(1, min(3, int(k.get("Rarity", 2) or 2)))
        tier = rar + 1
        cat = {0: "external", 1: "internal", 2: "ultimate", 4: "bond"}.get(ktype, "external")
        bonus = {"maxHp": 18 * tier, "maxMp": 12 * tier, "def": 2 * tier} if cat == "internal" else {"atk": 4 * tier, "spd": tier}
        kf_list.append({
            "id": f"kf_{uid}",
            "uid": uid,
            "rawName": uname,
            "name": f"[DLC] {vi_name}",
            "desc": clean(loc.get("KungfuDesc_" + uname, "")) or clean(loc.get("BuffInfo_内功_" + uname, "")) or "Võ học tuyệt kỹ mở khóa từ gói mở rộng DLC.",
            "category": cat,
            "rarity": rar,
            "maxLevel": int(k.get("MaxLevel", 10) or 10),
            "baseCost": 50 * tier,
            "outerType": "DLC Võ Học",
            "bonusPerLevel": bonus,
            "icon": None,
            "dlc": True,
        })
        dlc_kf_added += 1
    if dlc_kf_added > 0:
        kf_path.write_text(json.dumps(kf_list, ensure_ascii=False, separators=(",", ":")), encoding="utf8")

    # Build DLC manifest JSON
    dlc_manifest = {
        "dlcs": [
            {
                "id": "dlc1",
                "code": "DLC 1",
                "name": "Nhất Thống Giang Hồ · Gia Viên",
                "subtitle": "Kinh doanh môn phái & xây dựng Vô Danh Gia Viên",
                "desc": "Mở khóa hoàn toàn hệ thống Gia Viên (7 công trình nâng cấp), nhận điểm Võ Đạo, Bạc hằng ngày và chế độ Quản lý Môn phái.",
                "banners": ["./assets/ui/dlc/DLC1_1_vi.jpg", "./assets/ui/dlc/DLC1_2_vi.jpg", "./assets/ui/dlc/DLC1_3_vi.jpg"],
                "defaultEnabled": True,
            },
            {
                "id": "dlc2",
                "code": "DLC 2",
                "name": "Cửu Lưu Phong Vân",
                "subtitle": "Thế lực Cửu Lưu Môn, võ học bí truyền & đồng hành mới",
                "desc": "Kích hoạt bản đồ & cứ điểm Cửu Lưu Môn tại Trung Châu / Đông Nam, hàng loạt võ học & thiên phú DLC2.",
                "banners": ["./assets/ui/dlc/DLC2_1_vi.jpg", "./assets/ui/dlc/DLC2_2_vi.jpg", "./assets/ui/dlc/DLC2_3_vi.jpg"],
                "defaultEnabled": True,
            },
            {
                "id": "dlc3",
                "code": "DLC 3",
                "name": "Họa Quyển Mỹ Nhân · Chân Dung Mở Rộng",
                "subtitle": "Bộ chân dung độ phân giải cao & ngoại hình đặc biệt",
                "desc": f"Mở khóa {len(dlc3_portraits)} chân dung DLC3 mới cho màn Tạo nhân vật và Dịch dung, cùng trang bị & đặc tính bẩm sinh mới.",
                "banners": ["./assets/ui/dlc/DLC3_1_vi.jpg", "./assets/ui/dlc/DLC3_2_vi.jpg", "./assets/ui/dlc/DLC3_3_vi.jpg"],
                "defaultEnabled": True,
            },
            {
                "id": "dlc4",
                "code": "DLC 4",
                "name": "Đông Hải Phong Ba · Quần Đảo Hải Ngoại",
                "subtitle": "Khu vực Đông Hải (Map 1007), Hoàng Mộc Cảng & tuyệt kỹ mới",
                "desc": "Kích hoạt bản đồ khu vực lớn Đông Hải Quần Đảo (Hoàng Mộc Cảng, Vạn Trúc Khê, Càng Man Doanh Địa) và võ học hải ngoại.",
                "banners": ["./assets/ui/dlc/DLC4_1_vi.jpg", "./assets/ui/dlc/DLC4_2_vi.jpg", "./assets/ui/dlc/DLC4_3_vi.jpg"],
                "defaultEnabled": True,
            },
        ],
        "fiefBuildings": fief_buildings,
        "dlc3Portraits": dlc3_portraits,
        "difficulties": [
            {"id": "diff0", "name": "Hưu Nhàn", "image": "./assets/ui/screens/Diff0_vi.png", "desc": "Phù hợp trải nghiệm cốt truyện nhẹ nhàng. Kẻ địch yếu hơn 25%, thưởng EXP & Bạc +30%.", "expMult": 1.3, "enemyMult": 0.75, "bonusSilver": 200},
            {"id": "diff1", "name": "Bình Thường", "image": "./assets/ui/screens/Diff1_vi.png", "desc": "Cân bằng chuẩn theo bản gốc Đại Hiệp Lập Chí Truyện. Khuyên dùng cho lần đầu hành tẩu.", "expMult": 1.0, "enemyMult": 1.0, "bonusSilver": 100},
            {"id": "diff2", "name": "Khó", "image": "./assets/ui/screens/Diff2_vi.png", "desc": "Kẻ địch mạnh hơn 30%, đòi hỏi phối hợp nội công, kinh mạch và đồng đội hợp lý.", "expMult": 1.15, "enemyMult": 1.3, "bonusSilver": 60},
            {"id": "diff3", "name": "Tu La", "image": "./assets/ui/screens/Diff3_vi.png", "desc": "Thử thách cao nhất dành cho cao thủ giang hồ. Kẻ địch +65% chiến lực, thưởng điểm thành tựu gấp đôi.", "expMult": 1.35, "enemyMult": 1.65, "bonusSilver": 0},
            {"id": "diff100", "name": "Tự Do", "image": "./assets/ui/screens/Diff100_vi.png", "desc": "Mở toàn bộ thiên phú DLC, khởi đầu dư dả điểm tiềm năng & điểm Võ Đạo để tự do thử nghiệm build.", "expMult": 1.5, "enemyMult": 0.9, "bonusSilver": 500},
        ],
    }
    (DATA_OUT / "dlc_manifest.json").write_text(
        json.dumps(dlc_manifest, ensure_ascii=False, separators=(",", ":")), encoding="utf8"
    )
    print(f"[OK] Screens, DLC manifest ({len(dlc_manifest['dlcs'])} DLCs), {len(fief_buildings)} Fief buildings, {len(dlc3_portraits)} DLC3 portraits, +{dlc_kf_added} DLC kungfu exported!")


def main() -> None:
    loc = load_loc()
    env = UnityPy.load(str(ROOT / "UILayout" / "defaultlocalgroup_assets_all.bundle"))
    export_overworld(env, loc)
    export_color_minimaps()
    export_region_titles()
    export_screens_and_dlc(loc)


if __name__ == "__main__":
    main()
