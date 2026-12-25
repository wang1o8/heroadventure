"""
Export authentic combat configs from d:\\hero_assets\\Config\\json\\ -> public/data/combat/
and enrich public/data/kungfu_full.json (preserving all 614 entries).

Outputs:
- public/data/combat/battlefields.json (all 2,254 BattleFieldData records)
- public/data/combat/auras.json (all 69 BattleAuraData records)
- public/data/combat/sworn_combos.json (all 28 SwornComboConfig records)
- public/data/combat/buffs.json (compact lookup dictionary for all 4,410 BuffData records)
- public/data/kungfu_full.json (all 614 entries enriched with mpCost, cooldown, range, aoeShape, moves, auraIds, reqProps, damageType)
"""
from __future__ import annotations

import json
import pathlib
import re
import sys
from typing import Any

sys.path.insert(0, r"D:\hero_assets\web-game\scripts")
from decode_character_pool import OdinRefDecoder

ROOT = pathlib.Path(r"D:\hero_assets")
CFG = ROOT / "Config" / "json"
WEB = ROOT / "web-game"
DATA_DIR = WEB / "public" / "data"
COMBAT_DIR = DATA_DIR / "combat"


def decode_odin(name: str) -> tuple[Any, OdinRefDecoder]:
    raw = json.loads((CFG / f"{name}.json").read_text(encoding="utf-8"))
    dec = OdinRefDecoder(bytes(raw["serializationData"]["SerializedBytes"]))
    return dec.parse(), dec


def clean_vi(s: Any) -> str:
    if not s:
        return ""
    s = re.sub(r"<[^>]*>", "", str(s))
    s = re.sub(r"\s+", " ", s)
    return s.strip()


def extract_kv_list(node: Any) -> list[dict[str, Any]]:
    items = (node or {}).get("__items") or []
    out = []
    for it in items:
        if not isinstance(it, dict):
            continue
        k = str(it.get("key", "") or "")
        vals = (it.get("values") or {}).get("__items") or []
        if k or vals:
            out.append({"k": k, "v": [x for x in vals if x is not None]})
    return out


def extract_coords(area_node: Any) -> list[list[int]]:
    items = (area_node or {}).get("__items") or []
    coords = []
    for it in items:
        if not isinstance(it, dict):
            continue
        vals = (it.get("values") or {}).get("__items") or []
        if len(vals) >= 2 and vals[0] is not None and vals[1] is not None:
            coords.append([int(vals[0]), int(vals[1])])
    return coords


def infer_aoe_shape(area_name: str, cast_type: int) -> tuple[str, int]:
    """Read Config/json/<area_name>.json grid mask if present and classify AoE shape + radius."""
    if not area_name or area_name == "KongfuAreaDefault":
        return ("single", 0)
    p = CFG / f"{area_name}.json"
    if not p.exists():
        return ("single", 0)
    try:
        raw = json.loads(p.read_text(encoding="utf-8"))
        d = OdinRefDecoder(bytes(raw["serializationData"]["SerializedBytes"])).parse() if "serializationData" in raw else raw
        ax = int(d.get("anchorX", 10))
        ay = int(d.get("anchorY", 10))
        arr = (d.get("data") or {}).get("__items") or []
        if not arr or not isinstance(arr[0], str) or "|" not in arr[0]:
            return ("single", 0)
        w_s, h_s = arr[0].split("|", 1)
        w, h = int(w_s), int(h_s)
        flags = arr[1:]
        cells: list[tuple[int, int]] = []
        for idx, flag in enumerate(flags):
            if flag:
                x = idx % w
                y = idx // w
                cells.append((x - ax, y - ay))
        if len(cells) <= 1:
            return ("single", 0)
        max_r = max(abs(dx) + abs(dy) for dx, dy in cells)
        max_cheb = max(max(abs(dx), abs(dy)) for dx, dy in cells)
        same_x = all(dx == 0 for dx, _ in cells)
        same_y = all(dy == 0 for _, dy in cells)
        if same_x or same_y:
            return ("line", max(1, max_cheb))
        on_axes = all(dx == 0 or dy == 0 for dx, dy in cells)
        if on_axes:
            return ("cross", max(1, max_cheb))
        if len(cells) >= 20:
            return ("circle", min(3, max(1, max_cheb)))
        # Check diamond vs cone
        neg_x = sum(1 for dx, _ in cells if dx < 0)
        pos_x = sum(1 for dx, _ in cells if dx > 0)
        neg_y = sum(1 for _, dy in cells if dy < 0)
        pos_y = sum(1 for _, dy in cells if dy > 0)
        if (neg_x == 0 and pos_x > 0 and neg_y > 0 and pos_y > 0) or (neg_y == 0 and pos_y > 0 and neg_x > 0 and pos_x > 0):
            return ("cone", min(3, max(1, max_cheb)))
        return ("diamond", min(3, max(1, max_r)))
    except Exception:
        return ("single", 0)


def main() -> None:
    COMBAT_DIR.mkdir(parents=True, exist_ok=True)
    loc_raw = json.loads((WEB / "scripts" / "LocDataSingleLanguage_Vietnamese.decoded.json").read_text(encoding="utf-8"))
    loc: dict[str, str] = {i["$k"]: i["$v"] for i in loc_raw["__items"]}

    # 1. BattleFieldData.json -> public/data/combat/battlefields.json (2,254 entries)
    bf_raw, _ = decode_odin("BattleFieldData")
    battlefields: dict[str, dict[str, Any]] = {}
    for it in bf_raw.get("__items", []):
        key = str(it.get("$k", "") or "")
        v = it.get("$v") or {}
        bid = str(v.get("UName", "") or key)
        if not bid:
            continue
        battlefields[bid] = {
            "id": bid,
            "uid": int(v.get("Uid", 0) or 0),
            "mapId": str(v.get("Map", 0) or 0),
            "playerArea": extract_coords(v.get("PlayerFormationArea")),
            "forceMembers": [str(x) for x in ((v.get("PlayerForceMembers") or {}).get("__items") or []) if x],
            "selectionMembers": [str(x) for x in ((v.get("PlayerSelectionMembers") or {}).get("__items") or []) if x],
            "minSelect": int(v.get("PlayerSelectionMembersMin", 1) or 1),
            "maxMembers": int(v.get("PlayerMembersMax", 6) or 6),
            "allyArea": extract_coords(v.get("AllieFormationArea")),
            "allies": [str(x) for x in ((v.get("Allies") or {}).get("__items") or []) if x],
            "alliesControlable": bool(v.get("AlliesControlable", False)),
            "enemyArea": extract_coords(v.get("EnemyFormationArea")),
            "enemies": [str(x) for x in ((v.get("Enemies") or {}).get("__items") or []) if x],
            "victoryConds": [str(x) for x in ((v.get("CustomVictoryConditions") or {}).get("__items") or []) if x],
            "loseConds": [str(x) for x in ((v.get("CustomLoseConditions") or {}).get("__items") or []) if x],
            "expBonus": int(v.get("ExpBonus", 0) or 0),
            "kfExpBonus": int(v.get("KungfuExpBonus", 0) or 0),
            "couldRetreat": bool(v.get("CouldRetreat", False)),
            "bgm": str(v.get("Bgm", "") or ""),
            "loots": [{"id": x["k"], "count": int(x["v"][0]) if x["v"] else 1} for x in extract_kv_list(v.get("Loots"))],
            "randomLoots": [{"id": x["k"], "count": int(x["v"][0]) if x["v"] else 1} for x in extract_kv_list(v.get("RandomLoots"))],
            "randomLootChance": float(v.get("ChanceOfRandomLoot", 0.0) or 0.0),
        }
    (COMBAT_DIR / "battlefields.json").write_text(
        json.dumps(battlefields, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
    print(f"[OK] battlefields.json -> {len(battlefields)} entries")

    # 2. BattleAuraData.json -> public/data/combat/auras.json (69 entries)
    aura_raw, _ = decode_odin("BattleAuraData")
    auras: list[dict[str, Any]] = []
    aura_names: set[str] = set()
    for it in aura_raw.get("__items", []):
        v = it.get("$v") or {}
        aid = str(v.get("UName", "") or it.get("$k", ""))
        aura_names.add(aid)
        auras.append({
            "id": aid,
            "uid": int(v.get("Uid", 0) or 0),
            "name": clean_vi(loc.get(f"BuffName_{aid}", "") or loc.get(f"AuraName_{aid}", "")) or aid,
            "range": int(v.get("Range", 1) or 1),
            "isActive": bool(v.get("IsActive", False)),
            "affectSelf": bool(v.get("IsAffetcSelf", False)),
            "target": int(v.get("AruaTarget", 0) or 0),
            "faction": int(v.get("AruaFaction", 0) or 0),
            "buffIds": [str(x) for x in ((v.get("AruaBuffs") or {}).get("__items") or []) if x],
        })
    (COMBAT_DIR / "auras.json").write_text(
        json.dumps(auras, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
    print(f"[OK] auras.json -> {len(auras)} entries")

    # 3. SwornComboConfig.json -> public/data/combat/sworn_combos.json (28 entries)
    sworn_raw, _ = decode_odin("SwornComboConfig")
    sworn_combos: list[dict[str, Any]] = []
    for it in sworn_raw.get("__items", []):
        v = it.get("$v") or {}
        sid = str(v.get("UName", "") or it.get("$k", ""))
        sworn_combos.append({
            "id": sid,
            "uid": int(v.get("Uid", 0) or 0),
            "name": clean_vi(loc.get(f"SwornComboName_{sid}", "") or loc.get(f"KunfuName_{sid}", "")) or sid,
            "desc": clean_vi(loc.get(f"SwornComboDesc_{sid}", "") or loc.get(f"KungfuDesc_{sid}", "")),
            "actorIds": [str(x) for x in ((v.get("Ids") or {}).get("__items") or []) if x],
            "comboBuffs": [str(x) for x in ((v.get("ComboBuffs") or {}).get("__items") or []) if x],
        })
    (COMBAT_DIR / "sworn_combos.json").write_text(
        json.dumps(sworn_combos, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
    print(f"[OK] sworn_combos.json -> {len(sworn_combos)} entries")

    # 4. BuffData.json -> public/data/combat/buffs.json (all 4,410 entries in compact dict + uid index)
    buff_raw, _ = decode_odin("BuffData")
    by_name: dict[str, dict[str, Any]] = {}
    uid_to_name: dict[str, str] = {}
    for it in buff_raw.get("__items", []):
        v = it.get("$v") or {}
        uname = str(v.get("UName", "") or it.get("$k", ""))
        if not uname:
            continue
        uid = int(v.get("Uid", 0) or 0)
        lkey = str(v.get("LocKey", "") or uname)
        vi_name = clean_vi(loc.get(f"BuffName_{lkey}", "") or loc.get(f"BuffName_{uname}", "")) or uname
        vi_desc = clean_vi(loc.get(f"BuffInfo_{lkey}", "") or loc.get(f"BuffInfo_{uname}", ""))
        rec: dict[str, Any] = {
            "uid": uid,
            "id": uname,
            "name": vi_name,
            "positive": bool(v.get("IsPositive", False)),
            "rarity": int(v.get("Rarity", 0) or 0),
            "tickType": int(v.get("TickType", 0) or 0),
            "lifeTime": int(v.get("LifeTime", 0) or 0),
        }
        if vi_desc:
            rec["desc"] = vi_desc
        cont = extract_kv_list(v.get("ContinousEffect"))
        inst = extract_kv_list(v.get("InstantEffect"))
        dyn = extract_kv_list(v.get("DynamicModifier"))
        aur = [str(x) for x in ((v.get("BattleAruas") or {}).get("__items") or []) if x]
        tags = [str(x) for x in ((v.get("Tags") or {}).get("__items") or []) if x]
        clear_tags = [str(x) for x in ((v.get("ClearTags") or {}).get("__items") or []) if x]
        if cont:
            rec["cont"] = cont
        if inst:
            rec["inst"] = inst
        if dyn:
            rec["dyn"] = dyn
        if aur:
            rec["auras"] = aur
        if tags:
            rec["tags"] = tags
        if clear_tags:
            rec["clearTags"] = clear_tags
        by_name[uname] = rec
        if uid > 0:
            uid_to_name[str(uid)] = uname

    buffs_payload = {
        "total": len(by_name),
        "byName": by_name,
        "uidToName": uid_to_name,
    }
    (COMBAT_DIR / "buffs.json").write_text(
        json.dumps(buffs_payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
    print(f"[OK] buffs.json -> {len(by_name)} entries ({len(uid_to_name)} uid mappings)")

    # 5. Enrich public/data/kungfu_full.json (preserving ALL 614 entries!)
    _, kf_dec = decode_odin("KungfuData")
    kf_by_uname: dict[str, dict[str, Any]] = {}
    kf_by_uid: dict[int, dict[str, Any]] = {}
    for k in kf_dec.refs.values():
        if isinstance(k, dict) and "Uid" in k and "UName" in k and "KungfuType" in k:
            uname = str(k.get("UName", ""))
            uid = int(k.get("Uid", 0) or 0)
            if uname:
                kf_by_uname[uname] = k
            if uid > 0:
                kf_by_uid[uid] = k

    kld_raw, _ = decode_odin("KungfuLevelData")
    kld_map: dict[str, dict[str, Any]] = {}
    for it in kld_raw.get("__items", []):
        kld_map[str(it.get("$k", ""))] = it.get("$v") or {}

    kmd_raw, _ = decode_odin("KungfuMoveData")
    kmd_map: dict[str, dict[str, Any]] = {}
    for it in kmd_raw.get("__items", []):
        v = it.get("$v") or {}
        kmd_map[str(it.get("$k", ""))] = {
            "id": str(it.get("$k", "")),
            "uid": int(v.get("Uid", 0) or 0),
            "name": clean_vi(loc.get(f"MoveName_{it.get('$k', '')}", "")) or str(it.get("$k", "")),
            "unlockLv": int(v.get("UlkReq", 1) or 1),
            "debuffs": [str(x) for x in ((v.get("DebuffEffect") or {}).get("__items") or []) if x],
        }

    # Check Juezhao_DefaultKungfu / Juezhao_<uid> for damageType
    juezhao_def_raw, _ = decode_odin("Juezhao_DefaultKungfu")
    default_dmg_type = 0
    for it in (juezhao_def_raw.get("__items") or []):
        if isinstance(it, dict) and "damageType" in it:
            default_dmg_type = int(it["damageType"])
            break

    kf_path = DATA_DIR / "kungfu_full.json"
    kf_list = json.loads(kf_path.read_text(encoding="utf-8"))
    area_cache: dict[str, tuple[str, int]] = {}
    enriched_count = 0

    for entry in kf_list:
        uid = int(entry.get("uid", 0) or 0)
        uname = str(entry.get("rawName", "") or "")
        src = kf_by_uid.get(uid) or kf_by_uname.get(uname) or {}
        cat = entry.get("category", "external")
        rar = int(entry.get("rarity", 1) or 1)

        # Find highest or level-1 KungfuLevelData entry for this kungfu
        lv_data = (
            kld_map.get(f"{uname}_1")
            or kld_map.get(uname)
            or kld_map.get(f"{uname}_10")
            or {}
        )
        # Try highest level too for max range/area
        max_lv_data = lv_data
        for lv_i in range(10, 0, -1):
            cand = kld_map.get(f"{uname}_{lv_i}")
            if cand:
                max_lv_data = cand
                break

        ep_cost = int(lv_data.get("EpCost", 0) or 0)
        unique_cost = int(lv_data.get("UniqueCost", 0) or 0)
        mp_cost = ep_cost if ep_cost > 0 else (unique_cost // 4 if unique_cost > 0 else (0 if cat == "internal" else (12 + rar * 8)))

        cd = int(src.get("CoolDown", 0) or 0)
        if cd <= 0 and cat == "ultimate":
            cd = 3

        cast_range = int(max_lv_data.get("KungfuCastRange", 0) or 0)
        if cast_range <= 0:
            if cat == "internal":
                cast_range = 0
            elif "Ám khí" in entry.get("outerType", "") or "Ám Khí" in entry.get("outerType", ""):
                cast_range = 4
            elif "Âm" in entry.get("outerType", "") or "Trường" in entry.get("outerType", ""):
                cast_range = 2
            else:
                cast_range = 1

        areas = (max_lv_data.get("KungfuAffectArea") or {}).get("__items") or []
        area_name = str(areas[0]) if areas else ""
        if area_name not in area_cache:
            area_cache[area_name] = infer_aoe_shape(area_name, int(max_lv_data.get("KungfuCastType", 0) or 0))
        aoe_shape, aoe_radius = area_cache[area_name]

        # SpMoves
        sp_moves_raw = (src.get("KungfuSpMoves") or {}).get("__items") or []
        moves = [kmd_map[m] for m in sp_moves_raw if m in kmd_map]

        # Auras & Buffs
        aura_ids: list[str] = []
        for fld in ("ActiveInternalEffect", "ActiveInternalBuffs", "CastBuffs"):
            for bname in ((src.get(fld) or {}).get("__items") or []):
                if not bname:
                    continue
                if bname in aura_names:
                    aura_ids.append(bname)
                elif bname in by_name:
                    for a in by_name[bname].get("auras", []):
                        if a not in aura_ids:
                            aura_ids.append(a)
        if src.get("LearntBuff") and str(src["LearntBuff"]) in by_name:
            for a in by_name[str(src["LearntBuff"])].get("auras", []):
                if a not in aura_ids:
                    aura_ids.append(a)

        req_props = extract_kv_list(src.get("CharacterPropNeed"))

        # Damage type
        dmg_type = "internal" if cat == "internal" else "physical"
        ev_list = str(src.get("KungfuEventList", "") or "")
        if ev_list:
            ev_file = CFG / (ev_list.split("/")[-1] + ".json")
            if ev_file.exists():
                try:
                    ev_raw = json.loads(ev_file.read_text(encoding="utf-8"))
                    ev_dec = OdinRefDecoder(bytes(ev_raw["serializationData"]["SerializedBytes"])).parse() if "serializationData" in ev_raw else ev_raw
                    for item in (ev_dec.get("__items") or []):
                        if isinstance(item, dict) and "damageType" in item:
                            dt_val = int(item["damageType"])
                            dmg_type = {0: "physical", 1: "internal", 2: "mixed"}.get(dt_val, "physical")
                            break
                except Exception:
                    pass
        elif cat == "ultimate":
            dmg_type = {0: "physical", 1: "internal"}.get(default_dmg_type, "physical")

        power = int(max_lv_data.get("Power", 0) or 0)
        entry["mpCost"] = mp_cost
        entry["cooldown"] = cd
        entry["range"] = cast_range
        entry["aoeShape"] = aoe_shape
        entry["aoeRadius"] = aoe_radius
        if power > 0:
            entry["power"] = power
        entry["moves"] = moves
        entry["auraIds"] = aura_ids
        entry["reqProps"] = req_props
        entry["damageType"] = dmg_type
        enriched_count += 1

    kf_path.write_text(json.dumps(kf_list, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"[OK] kungfu_full.json enriched -> {enriched_count}/{len(kf_list)} entries")


if __name__ == "__main__":
    main()
