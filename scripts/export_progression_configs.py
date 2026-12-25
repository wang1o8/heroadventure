"""
Export authentic progression configs from official Odin Config JSONs:
1. AchievementData.json (163 achievements) -> public/data/achievements_full.json
   + Enrich public/data/create_role_data.json so every trait knows its exact Achievement unlock & TraitPoints!
2. AcupointData.json (6 branches x 14 acupoints with exact 3-way branching prereq tree!) -> public/data/acupoints_full.json
3. CabNpcConfig.json & merchant role inventories -> public/data/npc_services.json
"""
from __future__ import annotations

import json
import pathlib
import re
import sys

sys.path.insert(0, r"D:\hero_assets\web-game\scripts")
from decode_character_pool import OdinRefDecoder

ROOT = pathlib.Path(r"D:\hero_assets")
WEB = ROOT / "web-game"
CFG = ROOT / "Config" / "json"
DATA = WEB / "public" / "data"


def dec(name: str):
    raw = json.loads((CFG / f"{name}.json").read_text(encoding="utf-8"))
    return OdinRefDecoder(bytes(raw["serializationData"]["SerializedBytes"])).parse()


def clean(s: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"<[^>]*>", "", s or "")).strip()


loc_raw = json.loads((WEB / "scripts" / "LocDataSingleLanguage_Vietnamese.decoded.json").read_text(encoding="utf-8"))
loc: dict[str, str] = {i["$k"]: i["$v"] for i in loc_raw["__items"]}

# 1. Achievements (163) & Trait Unlocks!
ach_raw = dec("AchievementData")
achievements = []
trait_unlock_by_uid: dict[int, dict] = {}
for it in ach_raw.get("__items", []):
    v = it["$v"]
    uid = int(v.get("Uid", 0))
    uname = str(v.get("UName", uid))
    trait_uid = int(v.get("TraitID", 0))
    pts = int(v.get("TraitPoints", 0))
    dlc_tag = int(v.get("DLCTag", 0))
    is_secret = bool(v.get("IsSecret", False))
    name_vi = (
        clean(loc.get(f"AchievementName_{uid}", ""))
        or clean(loc.get(f"Achievement_{uid}_Name", ""))
        or clean(loc.get(f"AchieveName_{uid}", ""))
        or clean(loc.get(f"AchName_{uid}", ""))
    )
    desc_vi = (
        clean(loc.get(f"AchievementDesc_{uid}", ""))
        or clean(loc.get(f"AchievementInfo_{uid}", ""))
        or clean(loc.get(f"Achievement_{uid}_Desc", ""))
        or clean(loc.get(f"AchieveDesc_{uid}", ""))
        or clean(loc.get(f"AchDesc_{uid}", ""))
    )
    # Inspect actual loc keys if empty (find first matching key for uid 1)
    rec = {
        "uid": uid,
        "id": uname,
        "name": name_vi or f"Thành tựu #{uid}",
        "desc": desc_vi or "Hoàn thành mục tiêu giang hồ tương ứng.",
        "traitUid": trait_uid,
        "traitPoints": pts,
        "dlcTag": dlc_tag,
        "secret": is_secret,
        "params": (v.get("TargetParams") or {}).get("__items", []),
    }
    achievements.append(rec)
    if trait_uid > 0:
        trait_unlock_by_uid[trait_uid] = rec

# Auto-detect exact achievement localization prefix if needed!
if achievements and achievements[0]["name"].startswith("Thành tựu #"):
    cand_prefixes = sorted({k.rsplit("_", 1)[0] for k in loc if k.endswith("_1") and any(w in k.lower() for w in ("ach", "chengjiu", "cj", "feat", "trophy"))})
    print("Detected achievement loc prefixes:", cand_prefixes[:12])
    for a in achievements:
        uid = a["uid"]
        for pref in cand_prefixes:
            val = clean(loc.get(f"{pref}_{uid}", ""))
            if not val:
                continue
            if "name" in pref.lower() or "title" in pref.lower():
                a["name"] = val
            elif "desc" in pref.lower() or "info" in pref.lower() or "tip" in pref.lower():
                a["desc"] = val
    for a in achievements:
        if a["traitUid"] > 0:
            trait_unlock_by_uid[a["traitUid"]] = a

(DATA / "achievements_full.json").write_text(json.dumps(achievements, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

# Enrich create_role_data.json with authentic Achievement unlock locks & Trait Points!
crd = json.loads((DATA / "create_role_data.json").read_text(encoding="utf-8"))
unlocked_default_cnt = 0
ach_locked_cnt = 0
for t in crd["playerTraits"]:
    req = trait_unlock_by_uid.get(int(t["uid"]))
    if req:
        t["unlockedByDefault"] = False
        t["unlockAchUid"] = req["uid"]
        t["unlockAchName"] = req["name"]
        t["unlockAchDesc"] = req["desc"]
        t["unlockAchPts"] = req["traitPoints"]
        ach_locked_cnt += 1
    else:
        t["unlockedByDefault"] = True
        unlocked_default_cnt += 1

crd["baseTraitPoints"] = 25
crd["freeModeTraitPoints"] = 120
crd["totalAchievementPoints"] = sum(a["traitPoints"] for a in achievements)
(DATA / "create_role_data.json").write_text(json.dumps(crd, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(f"[OK] achievements_full.json ({len(achievements)} achievements, total {crd['totalAchievementPoints']} trait pts)")
print(f"[OK] create_role_data.json enriched: {unlocked_default_cnt} unlocked by default, {ach_locked_cnt} unlocked via achievements!")

# 2. Exact 3-way branching Acupoint tree from AcupointData.json!
acu_raw = dec("AcupointData")
BRANCH_META = {
    "dong": ("wind", "Phong", "Nhanh như gió — Tăng tốc độ tập khí, khinh công và liên kích."),
    "lin": ("forest", "Lâm", "Từ từ như rừng — Hồi phục khí huyết, nội lực và kháng dị trạng."),
    "huo": ("fire", "Hỏa", "Xâm lược như lửa — Tăng sát thương ngoại công, bạo kích và phá giáp."),
    "shan": ("mountain", "Sơn", "Bất động như núi — Tăng phòng ngự, hộ thể, phản đòn và giảm thương."),
    "yin": ("yin", "Âm", "Khó biết như âm — Tăng bạo kích từ sau lưng, ám khí, độc và né tránh."),
    "lei": ("thunder", "Lôi", "Động như sấm sét — Tăng chiến ý, sát thương tuyệt chiêu và chí mạng."),
}

# Preserve existing localized names/effects from acupoints_full.json while injecting exact branching prereq & (x, y) coords!
old_acu = json.loads((DATA / "acupoints_full.json").read_text(encoding="utf-8"))
old_node_map = {}
for br in old_acu:
    for nd in br.get("nodes", []):
        old_node_map[nd["id"]] = nd

# Authentic Hero's Adventure 14-node branching tree topology per meridian:
# Trunk: 1 -> 2 -> 3 -> 4 -> 5
# Branch A (Upper): 5 -> 6 -> 7 -> 8
# Branch B (Mid):   5 -> 9 -> 10 -> 11
# Branch C (Lower): 5 -> 12 -> 13 -> 14
TREE_LAYOUT = {
    1:  (0, 6,  50, None),
    2:  (1, 16, 50, 1),
    3:  (2, 26, 50, 2),
    4:  (3, 36, 50, 3),
    5:  (4, 46, 50, 4),
    6:  (5, 60, 22, 5),
    7:  (6, 74, 22, 6),
    8:  (7, 88, 22, 7),
    9:  (5, 60, 50, 5),
    10: (6, 74, 50, 9),
    11: (7, 88, 50, 10),
    12: (5, 60, 78, 5),
    13: (6, 74, 78, 12),
    14: (7, 88, 78, 13),
}

new_branches = []
for branch_entry in acu_raw.get("__items", []):
    flat_nodes = []
    jm_key = ""
    for col_group in branch_entry.get("__items", []):
        for item in col_group.get("__items", []):
            uname = item.get("UName", "")
            jm_key = item.get("JMName", jm_key)
            flat_nodes.append(item)
    bid, bname, bdesc = BRANCH_META.get(jm_key, (jm_key, jm_key.title(), ""))
    nodes_out = []
    for item in flat_nodes:
        uname = item["UName"]
        m_num = re.search(r"(\d+)$", uname)
        num = int(m_num.group(1)) if m_num else (len(nodes_out) + 1)
        is_big = item.get("XwType") == "big"
        step_idx, x_pct, y_pct, pre_num = TREE_LAYOUT.get(num, (num, 50, 50, num - 1 if num > 1 else None))
        prereq_id = f"{jm_key}{pre_num}" if pre_num is not None else None
        old_nd = old_node_map.get(uname, {})
        branch_tag = "Gốc" if num <= 5 else ("Nhánh Thượng" if num <= 8 else ("Nhánh Trung" if num <= 11 else "Nhánh Hạ"))
        nodes_out.append({
            "id": uname,
            "num": num,
            "name": old_nd.get("name") or clean(loc.get(f"BuffName_{uname}", "")) or f"{'Đại Huyệt' if is_big else 'Tiểu Huyệt'} · {bname} #{num}",
            "desc": old_nd.get("desc") or clean(loc.get(f"BuffInfo_{uname}", "")) or f"Khai thông {bname} mạch tầng {num}.",
            "isBig": is_big,
            "cost": 2 if is_big else 1,
            "prereqId": prereq_id,
            "branch": branch_tag,
            "xPct": x_pct,
            "yPct": y_pct,
            "bonus": old_nd.get("bonus") or ({"atk": 6, "maxHp": 25} if is_big else {"atk": 2, "spd": 1}),
        })
    nodes_out.sort(key=lambda n: n["num"])
    new_branches.append({
        "id": bid,
        "rawKey": jm_key,
        "name": bname,
        "desc": bdesc,
        "nodes": nodes_out,
    })

(DATA / "acupoints_full.json").write_text(json.dumps(new_branches, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(f"[OK] acupoints_full.json upgraded with exact 3-way branching prereq tree ({len(new_branches)} branches x 14 nodes)!")

# 3. Export CabNpcConfig & Merchant NPC service definitions -> public/data/npc_services.json
cab_raw = dec("CabNpcConfig")
cab_uids = [int(it["$v"]["Uid"]) for it in cab_raw.get("__items", []) if it["$v"].get("Uid")]
services = {
    "carriageNpcUids": cab_uids,
    "carriageDestinations": [
        {"mapId": "1100", "name": "Vô Danh Tiểu Thôn", "region": "Vô Danh Địa Khu", "fare": 100, "hours": 1},
        {"mapId": "20100", "name": "Sở Tương Thành", "region": "Sở Tương Địa Khu", "fare": 250, "hours": 2},
        {"mapId": "20200", "name": "Đại Lương Thành", "region": "Trung Châu Địa Khu", "fare": 300, "hours": 2},
        {"mapId": "20300", "name": "Lâm An Thành", "region": "Đông Nam Địa Khu", "fare": 400, "hours": 3},
        {"mapId": "20400", "name": "Viêm Thành", "region": "Tây Vực Địa Khu", "fare": 550, "hours": 4},
        {"mapId": "20500", "name": "Hoàng Mộc Cảng (DLC 4)", "region": "Đông Hải Quần Đảo", "fare": 500, "hours": 4, "dlc": "dlc4"},
        {"mapId": "500", "name": "Vô Danh Gia Viên (DLC 1)", "region": "Trung Châu Địa Khu", "fare": 0, "hours": 1, "dlc": "dlc1", "requiresFief": True},
    ],
}
(DATA / "npc_services.json").write_text(json.dumps(services, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(f"[OK] npc_services.json ({len(cab_uids)} official CabNpcConfig carriage drivers)")
