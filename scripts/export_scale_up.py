"""
Scale-up exporter for R5:
1. public/data/items_full.json: All 2,228 items from handbook.json merged with ItemData.json metadata
   (useableInBattle, useableInRoaming, hidWepKungfu, consumeEffect, equipBonus, equipBuff, favTags, typeFlags, rarity, price, slot).
2. public/data/npcs_full.json: All 8,342 NPCs from character_pool_map.json + CharacterPoolData.json merged with
   CharacterTeamMemberExtendData.json (92), npc_calendar.json, CharacterPetExtendData.json (19),
   SwornWineData, and UIBondsPot.
3. public/data/systems/bonds.json: SwornIncense, SwornWineData (17 wines), SwornForbiddenList, UIBondsPot (21 UIDs), BondDeadBuff.
"""
from __future__ import annotations

import json
import pathlib
import re
import sys
from typing import Any

sys.path.insert(0, r"D:\hero_assets\web-game\scripts")
from export_world_systems import decode_rich, clean_vi, extract_items, extract_kv, save_json

ROOT = pathlib.Path(r"D:\hero_assets")
CFG = ROOT / "Config" / "json"
WEB = ROOT / "web-game"
DATA_DIR = WEB / "public" / "data"
SYS_DIR = DATA_DIR / "systems"

TIER_TO_RARITY = ["common", "common", "rare", "epic", "legendary"]


def decode_slot_and_type(type_flags: int, hid_wep: str, fav_tags: list[str]) -> tuple[str, str, str | None]:
    """Map WuLin.ItemType ulong bitmask to web ItemDef type, category, and equip slot."""
    is_pet_equip = (type_flags & 126100789566373888) != 0
    is_weapon = (type_flags & 4063) != 0
    is_armor = (type_flags & 4096) != 0
    is_amulet = (type_flags & 8192) != 0
    is_book = (type_flags & 133677056) != 0
    is_consumable = (type_flags & 1744830496) != 0 or (type_flags & 35184372088832) != 0 or (type_flags & 70368744177664) != 0
    is_poison = (type_flags & 2251799813685248) != 0 or ("毒药" in fav_tags)
    is_hidwep = (type_flags & 140737488355328) != 0 or bool(hid_wep)
    is_material = (type_flags & 4512531012386816) != 0
    is_map = (type_flags & 1125900175278080) != 0

    if is_pet_equip:
        slot = "pet_weapon" if (type_flags & 18014398509481984) else ("pet_armor" if (type_flags & 36028797018963968) else "pet_amulet")
        return "equipment", "equipment", slot
    if is_weapon:
        return "equipment", "equipment", "weapon"
    if is_armor:
        return "equipment", "equipment", "armor"
    if is_amulet:
        return "equipment", "equipment", "accessory"
    if is_book:
        return "book", "book", None
    if is_consumable or is_poison or is_hidwep:
        return "consumable", "consumable", None
    if is_material:
        return "material", "material", None
    if is_map:
        return "map", "map", None
    return "other", "other", None


def map_equip_bonus(kv_list: list[dict[str, Any]]) -> dict[str, int]:
    """Convert Unity KeyWithValues equip bonuses into web StatBonus fields."""
    out: dict[str, int] = {}
    for entry in kv_list:
        k = entry["k"]
        vals = entry.get("v") or []
        val = int(vals[0]) if vals else 0
        if not val:
            continue
        if k in ("攻击", "攻击力"):
            out["atk"] = out.get("atk", 0) + max(1, val // 10 if val >= 50 else val)
        elif k in ("防御", "防御力"):
            out["def"] = out.get("def", 0) + max(1, val // 10 if val >= 50 else val)
        elif k in ("生命", "生命上限", "气血"):
            out["maxHp"] = out.get("maxHp", 0) + val
        elif k in ("内力", "内力上限"):
            out["maxMp"] = out.get("maxMp", 0) + val
        elif k in ("集气速度", "轻功", "速度"):
            out["spd"] = out.get("spd", 0) + max(1, val // 10 if val >= 20 else val)
    return out


def main() -> None:
    loc_raw = json.loads((WEB / "scripts" / "LocDataSingleLanguage_Vietnamese.decoded.json").read_text(encoding="utf-8"))
    loc: dict[str, str] = {i["$k"]: i["$v"] for i in loc_raw["__items"]}

    # =========================================================================
    # 1. items_full.json (all 2,228 handbook.json items merged with ItemData)
    # =========================================================================
    hb = json.loads((DATA_DIR / "handbook.json").read_text(encoding="utf-8"))
    hb_items = hb["items"]
    it_raw = decode_rich("ItemData")
    item_by_uid: dict[int, dict[str, Any]] = {}
    item_by_uname: dict[str, dict[str, Any]] = {}
    for it in it_raw.get("__items", []):
        v = it.get("$v") or {}
        uid = int(v.get("Uid", 0) or 0)
        uname = str(v.get("UName", "") or it.get("$k", ""))
        if uid > 0:
            item_by_uid[uid] = v
        if uname:
            item_by_uname[uname] = v

    items_full: list[dict[str, Any]] = []
    for h in hb_items:
        uid = int(h["id"])
        src = item_by_uid.get(uid) or {}
        uname = str(src.get("UName", "") or "")
        type_flags = int(src.get("Type", 0) or 0)
        rarity_tier = max(0, min(4, int(src.get("Rarity", h.get("rarity", 0)) or 0)))
        price = int(src.get("Price", h.get("price", 0)) or 0)
        hid_wep = str(src.get("HidWepKungfu", "") or "")
        fav_tags = [str(x) for x in extract_items(src.get("FavTags")) if x]
        eq_bonus_raw = extract_kv(src.get("EquipBonus"))
        eq_bonus_ext = extract_kv(src.get("EquipBonusExt"))
        eq_buffs = [str(x) for x in extract_items(src.get("EquipBuff")) if x]
        eq_req = extract_kv(src.get("EquipRequire"))
        consume_eff = [str(x) for x in extract_items((src.get("ConsumeEffect") or {}).get("refNames")) if x]
        item_type, cat, slot = decode_slot_and_type(type_flags, hid_wep, fav_tags)

        rec: dict[str, Any] = {
            "id": str(uid),
            "uid": uid,
            "rawName": uname,
            "name": h.get("name", uname or f"Vật phẩm #{uid}"),
            "desc": h.get("desc", ""),
            "type": item_type,
            "category": cat,
            "rarity": TIER_TO_RARITY[rarity_tier],
            "rarityTier": rarity_tier,
            "price": price,
            "icon": h.get("icon", str(uid)),
            "image": h.get("image"),
            "stackable": bool(src.get("IsStackable", True)),
            "unitName": str(src.get("UnitName", "") or ""),
            "typeFlags": type_flags,
            "useableInBattle": bool(src.get("UseableInBattle", False)) or bool(hid_wep),
            "useableInRoaming": bool(src.get("UseableInRoaming", False)),
            "bonus": map_equip_bonus(eq_bonus_raw),
        }
        if slot:
            rec["slot"] = slot
        if hid_wep:
            rec["hidWepKungfu"] = hid_wep
        if consume_eff:
            rec["consumeEffect"] = consume_eff
        if eq_bonus_raw:
            rec["equipBonus"] = eq_bonus_raw
        if eq_bonus_ext:
            rec["equipBonusExt"] = eq_bonus_ext
        if eq_buffs:
            rec["equipBuff"] = eq_buffs
        if eq_req:
            rec["equipRequire"] = eq_req
        if fav_tags:
            rec["favTags"] = fav_tags
        if src.get("KungfuLearn"):
            rec["kungfuLearn"] = str(src["KungfuLearn"])
        if (type_flags & 2251799813685248) != 0 or ("毒药" in fav_tags):
            rec["isPoison"] = True
        if (type_flags & 140737488355328) != 0 or bool(hid_wep):
            rec["isHiddenWeapon"] = True
        items_full.append(rec)

    save_json(DATA_DIR / "items_full.json", items_full)
    print(f"[OK] items_full.json -> {len(items_full)} items")

    # =========================================================================
    # 2. npcs_full.json (8,342 NPCs) + systems/bonds.json
    # =========================================================================
    cpm = json.loads((DATA_DIR / "character_pool_map.json").read_text(encoding="utf-8"))
    cal = json.loads((DATA_DIR / "npc_calendar.json").read_text(encoding="utf-8"))
    cal_actors = cal.get("actors", {})
    cal_slots = cal.get("slots", {})

    cp_raw = decode_rich("CharacterPoolData")
    cp_by_uname: dict[str, dict[str, Any]] = {}
    for it in cp_raw.get("__items", []):
        if isinstance(it, dict) and isinstance(it.get("$v"), dict):
            cp_by_uname[str(it.get("$k", ""))] = it["$v"]

    team_ext_raw = decode_rich("CharacterTeamMemberExtendData")
    team_ext_by_uname: dict[str, dict[str, Any]] = {}
    team_ext_by_uid: dict[int, dict[str, Any]] = {}
    for it in team_ext_raw.get("__items", []):
        v = it.get("$v") or {}
        un = str(v.get("UName", "") or it.get("$k", ""))
        uid = int(v.get("Uid", 0) or 0)
        entry = {
            "overrideRelation": int(v.get("OverrideRelation", 60) or 60),
            "joinReq": extract_kv(v.get("JoinTeamAddReq")),
            "joinBonus": extract_kv(v.get("JoinTeamBonus")),
            "leaveMap": str(v.get("LeaveTeamRtnMap", "") or ""),
            "leavePos": v.get("LeaveTeamRtnPos") or None,
            "moralFondness": clean_vi(loc.get(f"MoralFondness_{un}", "")) or str(v.get("MoralFondness", "") or ""),
            "couldBackToFief": bool(v.get("CouldBackToFief", False)),
        }
        team_ext_by_uname[un] = entry
        if uid > 0:
            team_ext_by_uid[uid] = entry

    pet_ext_raw = decode_rich("CharacterPetExtendData")
    pet_ext_by_uname: dict[str, dict[str, Any]] = {}
    pet_ext_by_uid: dict[int, dict[str, Any]] = {}
    for it in pet_ext_raw.get("__items", []):
        v = it.get("$v") or {}
        un = str(v.get("UName", "") or it.get("$k", ""))
        uid = int(v.get("Uid", 0) or 0)
        entry = {
            "favFoods": [str(x) for x in extract_items((v.get("FavFood") or {}).get("refNames")) if x],
            "interactiveLevel": int(v.get("InteractiveLevel", 1) or 1),
            "leaveMap": str(v.get("LeaveTeamRtnMap", "") or ""),
            "couldBackToFief": bool(v.get("CouldBackToFief", False)),
            "abilityBuffs": [str(x) for x in extract_items(v.get("AbilityBuffs")) if x],
        }
        pet_ext_by_uname[un] = entry
        if uid > 0:
            pet_ext_by_uid[uid] = entry

    ge_raw = decode_rich("GameEnvConstStrData")
    ge_map = {str(it.get("$k", "")): str((it.get("$v") or {}).get("Value", "")) for it in ge_raw.get("__items", [])}

    bond_pot_uids = {int(x) for x in ge_map.get("UIBondsPot", "").split(",") if x.strip().isdigit()}
    sworn_forbidden = {x.strip() for x in ge_map.get("SwornForbiddenList", "").split(",") if x.strip()}
    sworn_wines = []
    for seg in ge_map.get("SwornWineData", "").split(","):
        if "|" in seg:
            wine_name, buff_id = seg.split("|", 1)
            wine_item = item_by_uname.get(wine_name, {})
            wine_uid = int(wine_item.get("Uid", 0) or 0)
            sworn_wines.append({
                "rawName": wine_name,
                "itemId": str(wine_uid) if wine_uid > 0 else wine_name,
                "name": clean_vi(loc.get(f"ItemName_{wine_name}", "")) or wine_name,
                "buffId": buff_id,
                "buffName": clean_vi(loc.get(f"BuffName_{buff_id}", "")) or buff_id,
                "buffDesc": clean_vi(loc.get(f"BuffInfo_{buff_id}", "")),
            })

    bonds_payload = {
        "swornIncenseId": ge_map.get("SwornIncense", "15327"),
        "swornIncenseCosts": [int(x) for x in ge_map.get("SwornIncenseCostByCount", "1,1,1,1,1").split(",") if x.strip().isdigit()],
        "swornWines": sworn_wines,
        "swornForbidden": sorted(sworn_forbidden),
        "bondPotUids": sorted(bond_pot_uids),
        "bondDeadBuffs": {
            "wife": [int(x) for x in ge_map.get("BondDeadBuff_Wife", "").split(",") if x.strip().isdigit()],
            "husband": [int(x) for x in ge_map.get("BondDeadBuff_Husband", "").split(",") if x.strip().isdigit()],
        },
    }
    save_json(SYS_DIR / "bonds.json", bonds_payload)
    print(f"[OK] systems/bonds.json -> {len(sworn_wines)} sworn wines, {len(bond_pot_uids)} UIBondsPot UIDs")

    npcs_full: list[dict[str, Any]] = []
    for key_uname, cpm_rec in cpm.items():
        uid = int(cpm_rec.get("uid") or 0)
        uname = str(cpm_rec.get("uname") or key_uname)
        cp = cp_by_uname.get(uname) or cp_by_uname.get(key_uname) or {}
        ca = cal_actors.get(str(uid)) or {}
        slots = cal_slots.get(str(uid)) or []
        default_map = str(slots[0]["mapId"]) if slots else ""

        vi_name = (
            ca.get("name")
            or clean_vi(loc.get(f"NpcName_{uname}", ""))
            or clean_vi(loc.get(f"CharacterName_{uname}", ""))
            or uname
        )
        bio = clean_vi(loc.get(f"CharacterInfo_{uname}", ""))
        portrait = str(ca.get("portraitId") or cpm_rec.get("portrait") or cp.get("Portait") or "100")
        sprite_id = str(ca.get("spriteId") or cpm_rec.get("model") or "100")

        lv = int(cp.get("Level", 1) or 1)
        hp_r = extract_items(cp.get("HpR"))
        ep_r = extract_items(cp.get("EpR"))
        ap_r = extract_items(cp.get("ApAddR"))
        dp_r = extract_items(cp.get("DpAddR"))
        money_r = extract_items(cp.get("MoneyR"))

        kungfu_list = extract_kv(cp.get("Kungfu"))
        traits_list = [str(x) for x in extract_items(cp.get("Traits")) if x]
        bag_items = extract_kv(cp.get("Items"))
        steal_pool = extract_kv(cp.get("StealPool"))
        drop_items = extract_kv(cp.get("ItemsDropOnKill"))

        rec: dict[str, Any] = {
            "id": uname,
            "uid": uid,
            "name": vi_name,
            "sex": int(cpm_rec.get("sex") if cpm_rec.get("sex") is not None else cp.get("Sex", 1)),
            "portrait": portrait,
            "spriteId": sprite_id,
            "level": lv,
            "stats": {
                "con": int(cp.get("ChaCon", 1) or 1),
                "str": int(cp.get("ChaStr", 1) or 1),
                "int": int(cp.get("ChaInt", 1) or 1),
                "dex": int(cp.get("ChaDex", 1) or 1),
                "luk": int(cp.get("ChaLuc", 1) or 1),
                "hpMult": int(hp_r[0]) if hp_r else 100,
                "mpMult": int(ep_r[0]) if ep_r else 100,
                "atkMult": int(ap_r[0]) if ap_r else 100,
                "defMult": int(dp_r[0]) if dp_r else 100,
            },
            "silver": int(money_r[0]) if money_r else 0,
            "sight": str(cp.get("ViewOfSight", "Common") or "Common"),
            "perception": int(cp.get("PerceptionThreshold", 100) or 100),
            "boss": bool(cp.get("HasBossIndicator", False)),
        }
        if default_map:
            rec["mapId"] = default_map
        if bio:
            rec["bio"] = bio
        if ca.get("hello"):
            rec["hello"] = ca["hello"]
        if cp.get("EqpWeapon"):
            rec["weapon"] = str(cp["EqpWeapon"])
        if cp.get("EqpArmor"):
            rec["armor"] = str(cp["EqpArmor"])
        if cp.get("EqpProp"):
            rec["accessory"] = str(cp["EqpProp"])
        if kungfu_list:
            rec["kungfus"] = kungfu_list
        if traits_list:
            rec["traits"] = traits_list
        if bag_items:
            rec["items"] = bag_items
        if steal_pool:
            rec["stealPool"] = steal_pool
        if drop_items:
            rec["dropItems"] = drop_items
        if uid in bond_pot_uids:
            rec["bondEligible"] = True
        if uname in sworn_forbidden:
            rec["swornForbidden"] = True

        te = team_ext_by_uid.get(uid) or team_ext_by_uname.get(uname)
        if te:
            rec["teamExtend"] = te
        pe = pet_ext_by_uid.get(uid) or pet_ext_by_uname.get(uname)
        if pe:
            rec["petExtend"] = pe
            rec["isPet"] = True

        npcs_full.append(rec)

    save_json(DATA_DIR / "npcs_full.json", npcs_full)
    print(f"[OK] npcs_full.json -> {len(npcs_full)} NPCs")


if __name__ == "__main__":
    main()
