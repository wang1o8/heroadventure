"""
Extract all remaining missing assets and complete game data from D:\hero_assets and D:\hero\hero.zip:
- Exact UIMenuPanel sprites (nine-slice frames, rarity borders, meridian wheels, tabs, scroll edges)
- Map thumbnails from D:\hero\hero.zip (thumbnail_assets_all.bundle)
- Ending CG illustrations from endings_assets_all.bundle
- Kungfu icons + complete decoded data tables:
  kungfu_full.json, acupoints_full.json, traits_full.json, factions_full.json,
  recipes_full.json, pets_full.json, bounties_full.json, endings_full.json,
  bgm_map.json, and enhanced handbook.json (with rarity + category)
- Compressed BGM (.mp3 via ffmpeg) and UI/crafting/world SFX (.wav)
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path
from typing import Any

import UnityPy

ROOT = Path(r"D:\hero_assets")
ZIP_PATH = Path(r"D:\hero\hero.zip")
WEB = ROOT / "web-game"
PUBLIC = WEB / "public"
DATA_OUT = PUBLIC / "data"
MENU_OUT = PUBLIC / "assets" / "ui" / "menu"
KUNGFU_ICON_OUT = PUBLIC / "assets" / "ui" / "kungfu"
THUMB_OUT = PUBLIC / "assets" / "ui" / "thumbnails"
ENDING_OUT = PUBLIC / "assets" / "endings"
AUDIO_OUT = PUBLIC / "assets" / "audio"
BGM_OUT = AUDIO_OUT / "bgm"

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


def export_ui_sprites(env: UnityPy.Environment) -> None:
    MENU_OUT.mkdir(parents=True, exist_ok=True)
    # Map Unity sprite name -> clean ASCII output filename (without .png)
    sprite_map = {
        "menuBg": "menuBg",
        "Button 2": "Button_2",
        "Button 3": "Button_3",
        "Button 4": "Button_4",
        "Panel 15": "Panel_15",
        "Panel9": "Panel9",
        "Panel14": "Panel14",
        "Package21": "Package21",
        "Package23": "Package23",
        "Package33": "Package33",
        "Package37": "Package37",
        "Package38": "Package38",
        "Package39": "Package39",
        "Package40": "Package40",
        "Packline": "Packline",
        "side": "side",
        "side_deco": "side_deco",
        "jvxingBg": "jvxingBg",
        "circular1": "circular1",
        "circular2": "circular2",
        "equ1": "equ1",
        "equ2": "equ2",
        "equ3": "equ3",
        "Item_0": "Item_0",
        "Item_1": "Item_1",
        "Item_2": "Item_2",
        "Item_3": "Item_3",
        "Item_4": "Item_4",
        "kungfu_0": "kungfu_0",
        "kungfu_1": "kungfu_1",
        "kungfu_2": "kungfu_2",
        "kungfu_3": "kungfu_3",
        "kungfu_4": "kungfu_4",
        "kungfu_sb": "kungfu_sb",
        "kungfu_sb2": "kungfu_sb2",
        "miemen0": "miemen0",
        "textbg": "textbg",
        "ui_kuang": "ui_kuang",
        "btn_on": "btn_on",
        "btn_off": "btn_off",
        "button_bag8": "button_bag8",
        "select": "select",
        "select_1": "select_1",
        "jiantou": "jiantou",
        "Tip3": "Tip3",
        "bg_diabn": "bg_diabn",
        "line_grey": "line_grey",
        "line_light": "line_light",
        "line_bule": "line_bule",
        "Icon": "slot_icon_bg",
        "RedDot": "RedDot",
        "SelectionLock": "SelectionLock",
        "ActorFrameBg": "ActorFrameBg",
        "Barter1": "Barter1",
        "Barter4": "Barter4",
        "刻度条1": "ability_meter",
        "武功选择": "kungfu_select",
        "选择1": "check_off",
        "选择2": "check_on",
        "选择3": "subtab_bg",
        "矩形 1111121": "trait_pill",
        "ui_jiayuan": "ui_jiayuan",
        "ui_tuichu": "ui_tuichu",
    }
    saved = set()
    for o in env.objects:
        if o.type.name != "Sprite":
            continue
        name = o.peek_name()
        if name not in sprite_map:
            continue
        out_name = sprite_map[name]
        if out_name in saved:
            continue
        sp = o.read()
        sp.image.save(MENU_OUT / f"{out_name}.png")
        saved.add(out_name)
    print(f"[OK] UI menu sprites saved: {len(saved)}/{len(sprite_map)}")


def export_thumbnails_from_zip() -> dict[str, str]:
    THUMB_OUT.mkdir(parents=True, exist_ok=True)
    thumbs: dict[str, str] = {}
    if not ZIP_PATH.exists():
        print("[WARN] hero.zip not found")
        return thumbs
    with zipfile.ZipFile(ZIP_PATH) as z:
        bn = "assets/aa/Android/thumbnail_assets_all.bundle"
        if bn not in z.namelist():
            return thumbs
        env = UnityPy.load(z.read(bn))
        for o in env.objects:
            if o.type.name != "Sprite":
                continue
            name = o.peek_name()
            if not re.match(r"^[A-Za-z0-9_-]+$", name):
                continue
            if name in thumbs:
                continue
            sp = o.read()
            img = sp.image.convert("RGB")
            if img.width > 420:
                h = int(img.height * (420 / img.width))
                img = img.resize((420, h))
            out_path = THUMB_OUT / f"{name}.jpg"
            img.save(out_path, quality=82)
            thumbs[name] = f"./assets/ui/thumbnails/{name}.jpg"
    print(f"[OK] Map thumbnails exported from hero.zip: {len(thumbs)}")
    return thumbs


def export_endings(loc: dict[str, str]) -> None:
    ENDING_OUT.mkdir(parents=True, exist_ok=True)
    bundle = ROOT / "StoryAndVideo" / "endings_assets_all.bundle"
    cg_files: dict[str, str] = {}
    if bundle.exists():
        env = UnityPy.load(str(bundle))
        for o in env.objects:
            if o.type.name not in ("Sprite", "Texture2D"):
                continue
            name = o.peek_name()
            if not re.match(r"^Ending\d+$", name):
                continue
            if name in cg_files:
                continue
            asset = o.read()
            img = asset.image.convert("RGB")
            if img.width > 640:
                h = int(img.height * (640 / img.width))
                img = img.resize((640, h))
            out_path = ENDING_OUT / f"{name}.jpg"
            img.save(out_path, quality=82)
            cg_files[name] = f"./assets/endings/{name}.jpg"

    parsed, _ = decode_cfg("EndingConfig")
    endings = []
    for e in parsed["__items"]:
        k = e["$k"]
        v = e["$v"]
        uid = int(v.get("Uid", 0))
        cg_key = f"Ending{uid:03d}"
        title = clean(loc.get(k, k))
        desc = clean(loc.get(f"{k}_1", ""))
        endings.append({
            "id": k,
            "uid": uid,
            "title": title or f"Kết cục #{uid}",
            "desc": desc or "Kết cục giang hồ đang chờ thiếu hiệp khám phá.",
            "image": cg_files.get(cg_key),
        })
    endings.sort(key=lambda x: x["uid"])
    (DATA_OUT / "endings_full.json").write_text(
        json.dumps(endings, ensure_ascii=False, separators=(",", ":")), encoding="utf8"
    )
    print(f"[OK] Endings exported: {len(endings)} entries, {len(cg_files)} CGs")


def export_kungfu(env: UnityPy.Environment, loc: dict[str, str]) -> None:
    KUNGFU_ICON_OUT.mkdir(parents=True, exist_ok=True)
    _, dec = decode_cfg("KungfuData")
    kfs_raw = [
        v for v in dec.refs.values()
        if isinstance(v, dict) and "Uid" in v and "UName" in v and "KungfuType" in v
    ]
    # Deduplicate by Uid, keep localized & displayed ones (or valid KungfuType 0,1,2,4)
    seen_uid = set()
    wanted_icons = set()
    items = []
    for k in kfs_raw:
        uid = int(k.get("Uid", 0))
        if uid in seen_uid or uid <= 0:
            continue
        uname = str(k.get("UName", ""))
        ktype = int(k.get("KungfuType", 0))
        if ktype not in (0, 1, 2, 4):
            continue
        if uname.startswith("普通攻击") or uname.startswith("dlc"):
            continue
        vi_name = clean(loc.get("KunfuName_" + uname, ""))
        if not vi_name:
            continue
        seen_uid.add(uid)
        vi_desc = clean(loc.get("KungfuDesc_" + uname, "")) or clean(loc.get("BuffInfo_内功_" + uname, ""))
        rar = max(0, min(3, int(k.get("Rarity", 0))))
        icon = str(k.get("Icon", "") or "")
        if icon:
            wanted_icons.add(icon)
        cat = {0: "external", 1: "internal", 2: "ultimate", 4: "bond"}.get(ktype, "external")
        # Compute balanced per-level stat bonus from rarity & category
        tier = rar + 1
        if cat == "internal":
            bonus = {"maxHp": 16 * tier, "maxMp": 10 * tier, "def": 2 * tier}
        elif cat == "ultimate":
            bonus = {"atk": 5 * tier, "spd": tier, "maxMp": 6 * tier}
        elif cat == "bond":
            bonus = {"atk": 4 * tier, "maxHp": 12 * tier, "spd": tier}
        else:
            bonus = {"atk": 3 * tier, "spd": 1 if tier >= 2 else 0}
        items.append({
            "id": f"kf_{uid}",
            "uid": uid,
            "rawName": uname,
            "name": vi_name,
            "desc": vi_desc or "Võ học giang hồ tinh diệu.",
            "category": cat,
            "rarity": rar,
            "maxLevel": int(k.get("MaxLevel", 10) or 10),
            "baseCost": 45 * tier,
            "iconName": icon,
            "outerType": {
                "拳掌": "Quyền chưởng", "剑": "Kiếm pháp", "刀": "Đao pháp",
                "枪": "Thương pháp", "棍": "Côn pháp", "扇": "Phiến pháp",
                "匕首": "Đoản binh", "笔": "Bút pháp", "琴": "Âm luật",
                "箫": "Âm luật", "琵琶": "Âm luật", "暗器": "Ám khí",
            }.get(str(k.get("OuterForceType", "") or ""), str(k.get("OuterForceType", "") or "")),
            "bonusPerLevel": bonus,
        })

    # Export matching kungfu icons from defaultlocalgroup bundle
    icon_paths: dict[str, str] = {}
    for o in env.objects:
        if o.type.name != "Sprite":
            continue
        n = o.peek_name()
        if n in wanted_icons and n not in icon_paths:
            sp = o.read()
            safe = re.sub(r"[^A-Za-z0-9_-]", "_", n)
            out_p = KUNGFU_ICON_OUT / f"kf_{safe}.png"
            if not out_p.exists():
                sp.image.save(out_p)
            icon_paths[n] = f"./assets/ui/kungfu/kf_{safe}.png"

    for it in items:
        ic = it.pop("iconName", "")
        it["icon"] = icon_paths.get(ic)

    items.sort(key=lambda x: ({"internal": 0, "external": 1, "ultimate": 2, "bond": 3}[x["category"]], -x["rarity"], x["uid"]))
    (DATA_OUT / "kungfu_full.json").write_text(
        json.dumps(items, ensure_ascii=False, separators=(",", ":")), encoding="utf8"
    )
    print(f"[OK] Kungfu exported: {len(items)} skills, {len(icon_paths)} icons")


def parse_acupoint_bonus(desc: str, big: bool) -> dict[str, int]:
    bonus: dict[str, int] = {}
    low = desc.lower()
    if "tập khí" in low or "nhanh nhẹn" in low or "di động" in low or "tốc độ" in low:
        bonus["spd"] = 4 if big else 2
    if "công kích" in low or "tổn thương" in low or "bạo kích" in low or "liên kích" in low:
        bonus["atk"] = 8 if big else 3
    if "phòng ngự" in low or "đón đỡ" in low or "giảm thương" in low or "phản kích" in low:
        bonus["def"] = 6 if big else 2
    if "sinh mệnh" in low or "sinh lực" in low or "hồi phục" in low or "khí huyết" in low:
        bonus["maxHp"] = 45 if big else 20
    if "nội lực" in low or "nội tức" in low:
        bonus["maxMp"] = 25 if big else 12
    if not bonus:
        bonus = {"atk": 5, "maxHp": 25} if big else {"atk": 2, "def": 1}
    return bonus


def export_acupoints(loc: dict[str, str]) -> None:
    parsed, _ = decode_cfg("AcupointData")
    branch_meta = {
        "dong": {"zh": "动", "short": "Phong", "title": clean(loc.get("JingMaiTitle_动", "Nhanh như gió")), "desc": clean(loc.get("JingMaiDesc_动", "")), "color": "#6fc799"},
        "rou":  {"zh": "柔", "short": "Lâm",   "title": clean(loc.get("JingMaiTitle_柔", "Từ như rừng")),   "desc": clean(loc.get("JingMaiDesc_柔", "")), "color": "#58b4e3"},
        "gang": {"zh": "刚", "short": "Hỏa",   "title": clean(loc.get("JingMaiTitle_刚", "Xâm lược như lửa")), "desc": clean(loc.get("JingMaiDesc_刚", "")), "color": "#e06c50"},
        "jing": {"zh": "静", "short": "Sơn",   "title": clean(loc.get("JingMaiTitle_静", "Bất động như núi")), "desc": clean(loc.get("JingMaiDesc_静", "")), "color": "#d4a84f"},
        "xu":   {"zh": "虚", "short": "Âm",    "title": clean(loc.get("JingMaiTitle_虚", "Khó biết như âm")),  "desc": clean(loc.get("JingMaiDesc_虚", "")), "color": "#a882e0"},
        "shi":  {"zh": "实", "short": "Lôi",   "title": clean(loc.get("JingMaiTitle_实", "Động Như Lôi Đình")), "desc": clean(loc.get("JingMaiDesc_实", "")), "color": "#f0c858"},
    }
    branches = []
    for br in parsed["__items"]:
        cols = br.get("__items", [])
        nodes = []
        jm_key = None
        for ci, col in enumerate(cols):
            c_items = col.get("__items", [])
            for ri, n in enumerate(c_items):
                uname = str(n.get("UName", ""))
                jm = str(n.get("JMName", ""))
                if not jm_key:
                    jm_key = jm
                xw_type = str(n.get("XwType", "small"))
                big = xw_type == "big"
                v_name = clean(loc.get("BuffName_" + uname, "")) or (f"Đại Huyệt {uname[-2:].lstrip('abcdefghijklmnopqrstuvwxyz')}" if big else f"Huyệt {uname}")
                v_desc = clean(loc.get("BuffInfo_" + uname, "")) or "Tăng cường nội lực và căn cốt."
                last_xw = n.get("LastXw", {})
                parents = []
                if isinstance(last_xw, dict):
                    for pv in last_xw.get("__items", []) if "__items" in last_xw else last_xw.values():
                        if isinstance(pv, str) and pv:
                            parents.append(pv)
                nodes.append({
                    "id": uname,
                    "name": v_name,
                    "desc": v_desc,
                    "big": big,
                    "col": ci,
                    "row": ri,
                    "colCount": len(c_items),
                    "parents": parents,
                    "cost": 2 if big else 1,
                    "silverCost": 120 if big else 60,
                    "bonus": parse_acupoint_bonus(v_desc, big),
                })
        meta = branch_meta.get(jm_key or "dong", branch_meta["dong"])
        branches.append({
            "id": jm_key or "dong",
            **meta,
            "nodes": nodes,
        })
    (DATA_OUT / "acupoints_full.json").write_text(
        json.dumps(branches, ensure_ascii=False, separators=(",", ":")), encoding="utf8"
    )
    print(f"[OK] Acupoints exported: {len(branches)} branches, {sum(len(b['nodes']) for b in branches)} nodes")


def export_traits(loc: dict[str, str]) -> None:
    parsed, _ = decode_cfg("TraitData")
    traits = []
    for e in parsed["__items"]:
        k = e["$k"]
        v = e["$v"]
        name = clean(loc.get("TraitName_" + k, ""))
        if not name:
            continue
        desc = clean(loc.get("TraitDesc_" + k, "")) or clean(loc.get("BuffInfo_" + k, "")) or clean(loc.get("BuffInfo_特征_" + k, ""))
        traits.append({
            "id": k,
            "uid": int(v.get("Uid", 0) or 0),
            "name": name,
            "desc": desc or "Đặc tính thiên phú giang hồ.",
            "rarity": max(0, min(3, int(v.get("Rarity", 0) or 0))),
            "playerUse": bool(v.get("IsUseByPlayer", False)),
            "traitType": int(v.get("TraitType", 0) or 0),
        })
    (DATA_OUT / "traits_full.json").write_text(
        json.dumps(traits, ensure_ascii=False, separators=(",", ":")), encoding="utf8"
    )
    print(f"[OK] Traits exported: {len(traits)} traits")


def export_factions(loc: dict[str, str]) -> None:
    parsed, _ = decode_cfg("FactionData")
    factions = []
    for e in parsed["__items"]:
        k = e["$k"]
        v = e["$v"]
        name = clean(loc.get("FactionName_" + k, ""))
        if not name or name in ("Không", ""):
            continue
        uid = int(v.get("Uid", 0) or 0)
        ftype = int(v.get("FactionType", 0) or 0)
        if ftype == 0 and uid >= 150000:
            continue
        factions.append({
            "id": str(uid),
            "rawKey": k,
            "name": name,
            "factionType": ftype,
        })
    factions.sort(key=lambda x: int(x["id"]))
    (DATA_OUT / "factions_full.json").write_text(
        json.dumps(factions, ensure_ascii=False, separators=(",", ":")), encoding="utf8"
    )
    print(f"[OK] Factions exported: {len(factions)} factions")


def export_recipes(loc: dict[str, str], item_by_key: dict[str, dict], item_by_uid: dict[int, dict]) -> None:
    parsed, _ = decode_cfg("NewRecipeData")
    cat_map = {
        "能力_制造_兵器": {"id": "forge_weapon", "label": "Rèn vũ khí", "skillId": "forge_weapon"},
        "能力_制造_护甲": {"id": "forge_armor",  "label": "Chế phòng cụ", "skillId": "forge_armor"},
        "能力_制造_食物": {"id": "cooking",      "label": "Nấu ăn",      "skillId": "cooking"},
        "能力_制造_丹药": {"id": "alchemy",      "label": "Luyện đan",   "skillId": "alchemy"},
        "能力_制造_合成": {"id": "tool_craft",   "label": "Chế công cụ", "skillId": "tool_craft"},
    }
    out = []
    for e in parsed["__items"]:
        k = e["$k"]
        meta = cat_map.get(k)
        if not meta:
            continue
        recipes = []
        for r in e["$v"].get("__items", []):
            rk = str(r.get("UName", ""))
            it = item_by_key.get(rk)
            name = (it["name"] if it else clean(loc.get("ItemName_" + rk, ""))) or rk
            desc = (it["desc"] if it else clean(loc.get("ItemInfo_" + rk, ""))) or "Thành phẩm chế tạo."
            rarity = it["rarity"] if it else 0
            price = it["price"] if it else 100
            image = it["image"] if it else None
            need_lv = int(r.get("NeedAbilityLv", 0) or 0)
            ing = []
            for g in r.get("NeedGoods", {}).get("__items", []):
                gk = str(g.get("key", ""))
                qty = 1
                vals = g.get("values", {}).get("__items", [])
                if vals and isinstance(vals[0], (int, float)):
                    qty = int(vals[0])
                git = item_by_uid.get(int(gk)) if gk.isdigit() else item_by_key.get(gk)
                ing.append({
                    "id": str(git["id"]) if git else gk,
                    "name": git["name"] if git else gk,
                    "qty": qty,
                    "image": git["image"] if git else None,
                })
            recipes.append({
                "id": f"rec_{r.get('Uid', len(recipes))}",
                "itemId": str(it["id"]) if it else f"craft_{r.get('Uid', 0)}",
                "name": name,
                "desc": desc,
                "rarity": rarity,
                "price": price,
                "image": image,
                "needLevel": need_lv,
                "costSilver": max(20, int(price * 0.35)),
                "ingredients": ing,
            })
        out.append({**meta, "recipes": recipes})
    (DATA_OUT / "recipes_full.json").write_text(
        json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf8"
    )
    print(f"[OK] Recipes exported: {len(out)} categories, {sum(len(c['recipes']) for c in out)} recipes")


def export_pets(loc: dict[str, str]) -> None:
    parsed, _ = decode_cfg("CharacterPetExtendData")
    pool_map = json.loads((DATA_OUT / "character_pool_map.json").read_text(encoding="utf8"))
    # Map pet names to nice Vietnamese names & bonuses
    vi_fallback = {
        "共祭养的公鸡": "Đại Công Kê",
        "牛家村大公鸡": "Ty Thần (Đại Công Kê)",
        "野狼王啸月": "Khiếu Nguyệt (Dã Lang Vương)",
        "赤睛棕熊赤睛": "Xích Tình (Gấu Nâu Mắt Đỏ)",
        "野猪头目刚烈": "Cương Liệt (Dã Trư Vương)",
        "老虎山君": "Sơn Quân (Mãnh Hổ)",
        "白猿白首": "Bạch Thủ (Bạch Viên)",
        "熊猫玄霜": "Huyền Sương (Gấu Trúc)",
        "毒龙": "Độc Long",
        "异变毒龙": "Dị Biến Độc Long",
        "猴子追风": "Truy Phong (Linh Hầu)",
        "猫三花": "Tam Hoa (Mèo Tam Thể)",
        "狗王": "Cẩu Vương",
        "雪绒": "Tuyết Nhung",
        "白虎": "Bạch Hổ",
        "火蟾蜍": "Hỏa Thiềm Thừ",
        "千里马踏风": "Đạp Phong (Thiên Lý Mã)",
        "赤狐": "Xích Hồ",
        "木牛方角": "Phương Giác (Mộc Ngưu)",
        "琅琊剑阁后山黑猿": "Hắc Viên Kiếm Các",
    }
    pets = []
    for idx, e in enumerate(parsed["__items"]):
        k = e["$k"]
        v = e["$v"]
        uid = int(v.get("Uid", 0) or 0)
        pool = pool_map.get(k, {})
        name = clean(loc.get("NpcName_" + k, "")) or vi_fallback.get(k, k)
        foods = []
        ff = v.get("FavFood", {})
        if isinstance(ff, dict):
            foods = [clean(loc.get("ItemName_" + f, f)) for f in ff.get("refNames", {}).get("__items", [])[:6]]
        rar = 3 if any(w in k for w in ("虎", "龙", "马", "熊猫", "猴")) else (2 if any(w in k for w in ("狼", "熊", "猿", "狐")) else 1)
        pets.append({
            "id": f"pet_{uid}",
            "uid": uid,
            "name": name,
            "rawKey": k,
            "portraitId": str(pool.get("portrait") or pool.get("model") or "100"),
            "rarity": rar,
            "speedBonus": 15 + rar * 12,
            "atkBonus": 4 + rar * 4,
            "hpBonus": 25 + rar * 20,
            "favFoods": foods,
            "cost": 180 + rar * 140,
        })
    (DATA_OUT / "pets_full.json").write_text(
        json.dumps(pets, ensure_ascii=False, separators=(",", ":")), encoding="utf8"
    )
    print(f"[OK] Pets exported: {len(pets)} companions/mounts")


def export_bounties(loc: dict[str, str]) -> None:
    parsed, _ = decode_cfg("BountyHunterBaseTask")
    rank_label = {0: "Đinh", 1: "Bính", 2: "Ất", 3: "Giáp", 4: "Tuyệt"}
    bounties = []
    seen = set()
    for e in parsed["__items"]:
        k = e["$k"]
        v = e["$v"]
        uid = int(v.get("Uid", 0) or 0)
        if uid in seen:
            continue
        seen.add(uid)
        rar = max(0, min(3, int(v.get("Rarity", 0) or 0)))
        ttype = int(v.get("TaskType", 0) or 0)
        coin = int(v.get("RewardCoin", 100) or 100)
        fame = int(v.get("RewardFame", 10) or 10)
        rep = int(v.get("RewardRepExp", 20) or 20)
        # Clean readable Vietnamese title based on key parts
        parts = k.split("-")
        rank = parts[0] if parts else "Đinh"
        rank_vi = {"丁": "Cấp Đinh", "丙": "Cấp Bính", "乙": "Cấp Ất", "甲": "Cấp Giáp"}.get(rank, f"Cấp {rank_label.get(rar, 'Đinh')}")
        kind_vi = "Thu thập vật phẩm" if ttype == 3 else ("Tiêu diệt cường đạo" if ttype in (1, 2) else "Truy nã giang hồ")
        target_cn = parts[-1] if parts else k
        target_vi = clean(loc.get("ItemName_" + target_cn, "")) or clean(loc.get("NpcName_" + target_cn, "")) or target_cn
        target_map = {
            "食物": "Lương thực", "水果": "Hoa quả", "肉食": "Thịt tươi", "酒": "Rượu ngon",
            "茶": "Trà thơm", "药草": "Dược thảo", "矿石": "Khoáng thạch", "木材": "Gỗ tốt",
            "野猪": "Dã Trư", "野狼": "Dã Lang", "蛇": "Độc Xà", "马王爷": "Mã Vương Gia",
            "啸月": "Lang Vương Khiếu Nguyệt",
        }
        target_vi = target_map.get(target_vi, target_vi)
        bounties.append({
            "id": f"bounty_{uid}",
            "uid": uid,
            "rank": rank_vi,
            "rarity": rar,
            "title": f"[{rank_vi}] {kind_vi}: {target_vi}",
            "desc": f"Bảng treo thưởng quan phủ yêu cầu {kind_vi.lower()} ({target_vi}). Hoàn thành nhận thưởng hậu hĩnh.",
            "taskType": "battle" if ttype in (1, 2) else "deliver",
            "encounterId": ["bandit_ambush", "shadow_assassins", "sword_master_duel"][min(2, rar)],
            "rewardSilver": max(60, coin // 2),
            "rewardExp": max(50, rep * 2),
            "rewardFame": max(5, fame),
        })
        if len(bounties) >= 36:
            break
    (DATA_OUT / "bounties_full.json").write_text(
        json.dumps(bounties, ensure_ascii=False, separators=(",", ":")), encoding="utf8"
    )
    print(f"[OK] Bounties exported: {len(bounties)} tasks")


def enhance_handbook(loc: dict[str, str]) -> tuple[dict[str, dict], dict[int, dict]]:
    hb_path = DATA_OUT / "handbook.json"
    hb = json.loads(hb_path.read_text(encoding="utf8"))
    parsed, _ = decode_cfg("ItemData")
    meta_by_uid: dict[int, dict] = {}
    key_by_uid: dict[int, str] = {}
    for e in parsed["__items"]:
        k = e["$k"]
        v = e["$v"]
        uid = int(v.get("Uid", 0) or 0)
        t = int(v.get("Type", 0) or 0)
        rar = max(0, min(4, int(v.get("Rarity", 0) or 0)))
        # Classify ItemData Type bitmask into the exact 6 UIPack tabs:
        # Equipment, Consume, SecretBook, Material, Map, Other
        if uid >= 10000 and uid < 20000:
            cat = "equipment"
        elif t in (67108864, 16384, 32768, 65536, 131072, 262144, 524288, 1048576, 2097152, 4194304, 8388608, 16777216, 33554432):
            cat = "book"
        elif t in (134217728, 1073741824, 26250840113152, 268435456, 536870912):
            cat = "consumable"
        elif t in (8589934592, 17179869184, 34359738368, 68719476736, 137438953472, 274877906944, 70368744177664):
            cat = "material"
        elif "图" in k and ("地" in k or "宝" in k):
            cat = "map"
        elif t in (8192, 4096, 2048, 1024, 512, 256, 128, 64, 32, 16, 8, 4, 2, 1):
            cat = "equipment"
        else:
            cat = "other"
        meta_by_uid[uid] = {"rarity": rar, "category": cat, "rawKey": k}
        key_by_uid[uid] = k

    item_by_key: dict[str, dict] = {}
    item_by_uid: dict[int, dict] = {}
    for it in hb["items"]:
        uid = int(it["id"])
        m = meta_by_uid.get(uid, {"rarity": 0, "category": "other", "rawKey": ""})
        it["rarity"] = m["rarity"]
        it["category"] = m["category"]
        item_by_uid[uid] = it
        if m["rawKey"]:
            item_by_key[m["rawKey"]] = it

    hb_path.write_text(json.dumps(hb, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
    print(f"[OK] Enhanced handbook.json ({len(hb['items'])} items with rarity & category)")
    return item_by_key, item_by_uid


def export_audio() -> None:
    AUDIO_OUT.mkdir(parents=True, exist_ok=True)
    BGM_OUT.mkdir(parents=True, exist_ok=True)
    src_dir = ROOT / "AudioClip"

    # 1. Copy crisp UI & gameplay SFX wavs (small files, <150KB each)
    sfx_list = [
        "dianji1.wav",
        "guanbi1.wav",
        "qiehuan1.wav",
        "xuanzhong1.wav",
        "PageTurning.wav",
        "chuandaizhuangbei.wav",
        "xiaohaoshiwu.wav",
        "Forge1.wav",
        "Forge2.wav",
        "door.wav",
        "Win.wav",
        "Lose.wav",
        "Retreat_1.wav",
        "Whistle.wav",
    ]
    copied = 0
    for fn in sfx_list:
        p = src_dir / fn
        if p.exists():
            shutil.copy2(p, AUDIO_OUT / fn)
            copied += 1

    # 2. Decode BgmConfig and transcode top iconic BGM tracks to compact 96k MP3
    parsed, _ = decode_cfg("BgmConfig")
    bgm_map: dict[str, str] = {}
    track_counts: dict[str, int] = {}
    for e in parsed["__items"]:
        k = e["$k"]
        v = e["$v"]
        t0 = v.get("TimeSlot0", {}).get("__items", [])
        if t0 and isinstance(t0[0], str):
            mid = k.replace("Map_", "")
            bgm_map[mid] = t0[0]
            track_counts[t0[0]] = track_counts.get(t0[0], 0) + 1

    # Pick key map tracks (village 1100, Daliang 20200, Linan 20300, Chuxiang 20100, battle, title + top 8 most used)
    priority_tracks = []
    for mid in ("1100", "20200", "20300", "20100", "1000", "500"):
        if mid in bgm_map and bgm_map[mid] not in priority_tracks:
            priority_tracks.append(bgm_map[mid])
    for tr, _ in sorted(track_counts.items(), key=lambda x: -x[1]):
        if tr not in priority_tracks and len(priority_tracks) < 12:
            priority_tracks.append(tr)
    for extra in ("1001", "1002", "1005", "1012", "1020", "1030"):
        if extra not in priority_tracks and (src_dir / f"{extra}.wav").exists() and len(priority_tracks) < 14:
            priority_tracks.append(extra)

    converted = []
    for tr in priority_tracks:
        wav = src_dir / f"{tr}.wav"
        mp3 = BGM_OUT / f"{tr}.mp3"
        if not wav.exists():
            continue
        if not mp3.exists():
            subprocess.run(
                ["ffmpeg", "-y", "-loglevel", "error", "-i", str(wav), "-ac", "1", "-ar", "32000", "-b:a", "80k", str(mp3)],
                check=False,
            )
        if mp3.exists():
            converted.append(tr)

    # Filter bgm_map to tracks we actually exported, with fallback default
    default_bgm = converted[0] if converted else None
    clean_map = {mid: (tr if tr in converted else default_bgm) for mid, tr in bgm_map.items() if default_bgm}
    (DATA_OUT / "bgm_map.json").write_text(
        json.dumps({"tracks": converted, "default": default_bgm, "maps": clean_map}, ensure_ascii=False, separators=(",", ":")),
        encoding="utf8",
    )
    print(f"[OK] Audio exported: {copied} SFX wavs, {len(converted)} BGM mp3s ({converted})")


def main() -> None:
    loc = load_loc()
    env = UnityPy.load(str(ROOT / "UILayout" / "defaultlocalgroup_assets_all.bundle"))
    export_ui_sprites(env)
    thumbs = export_thumbnails_from_zip()
    (DATA_OUT / "map_thumbnails.json").write_text(json.dumps(thumbs, ensure_ascii=False), encoding="utf8")
    export_endings(loc)
    export_kungfu(env, loc)
    export_acupoints(loc)
    export_traits(loc)
    export_factions(loc)
    item_by_key, item_by_uid = enhance_handbook(loc)
    export_recipes(loc, item_by_key, item_by_uid)
    export_pets(loc)
    export_bounties(loc)
    export_audio()


if __name__ == "__main__":
    main()
