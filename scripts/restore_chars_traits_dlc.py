"""
Export authentic Character Creation data (TraitData 110 player traits with REAL Vietnamese
names/descriptions/rarities/GenRate/TraitPointCost/effects + 12 Weapon Origin presets +
DiffData + NamePool) AND enrich npc_calendar.json with DLC1 Gia Vien & DLC4 Island schedules
+ clean fallback map names.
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

def decode_odin(name: str):
    raw = json.loads((CFG / f"{name}.json").read_text(encoding="utf-8"))
    return OdinRefDecoder(bytes(raw["serializationData"]["SerializedBytes"])).parse()

def clean(s: str) -> str:
    if not s:
        return ""
    s = re.sub(r"<[^>]*>", "", s)
    s = re.sub(r"\s+", " ", s)
    return s.strip()

loc_raw = json.loads((WEB / "scripts" / "LocDataSingleLanguage_Vietnamese.decoded.json").read_text(encoding="utf-8"))
loc: dict[str, str] = {i["$k"]: i["$v"] for i in loc_raw["__items"]}

def lookup_trait_text(uname: str) -> tuple[str, str]:
    name = ""
    for k in (f"BuffName_{uname}", f"BuffName_剧情{uname}", f"BuffName_DLC{uname}", f"TraitName_{uname}"):
        if loc.get(k):
            name = clean(loc[k])
            break
    desc = ""
    for k in (f"BuffInfo_{uname}", f"BuffInfo_剧情{uname}", f"BuffInfo_伙伴特征{uname}", f"BuffInfo_DLC{uname}", f"TraitDesc_{uname}"):
        if loc.get(k):
            desc = clean(loc[k])
            break
    return name or uname, desc

def parse_stat_bonuses(desc: str) -> dict[str, int]:
    """Extract real gameplay stat/attribute/weapon bonuses from official Vietnamese trait description."""
    b: dict[str, int] = {}
    d = desc.lower()
    patterns = [
        (r"(?:lực tay|tý lực)\s*\+(\d+)", "str"),
        (r"thể chất\s*\+(\d+)", "con"),
        (r"mẫn tiệp\s*\+(\d+)", "agi"),
        (r"ngộ tính\s*\+(\d+)", "int"),
        (r"phúc duyên\s*\+(\d+)", "luk"),
        (r"(?:sinh mệnh|sinh lực|máu|khí huyết)(?:\s*tối đa|\s*hạn mức cao nhất)?\s*\+(\d+)", "hp"),
        (r"(?:nội lực)(?:\s*tối đa|\s*hạn mức cao nhất)?\s*\+(\d+)", "mp"),
        (r"(?:công kích|tấn công)\s*\+(\d+)", "atk"),
        (r"(?:phòng ngự|phòng thủ)\s*\+(\d+)", "def"),
        (r"(?:tập khí tốc độ|tốc độ tập khí|tốc độ)\s*\+(\d+)", "spd"),
        (r"(?:bạo kích)\s*\+(\d+)%?", "crit"),
        (r"(?:né tránh|thiểm tránh)\s*\+(\d+)%?", "dodge"),
        (r"quyền chưởng\s*\+(\d+)", "w_fist"),
        (r"ngự kiếm\s*\+(\d+)", "w_sword"),
        (r"sái đao\s*\+(\d+)", "w_blade"),
        (r"trường binh\s*\+(\d+)", "w_pole"),
        (r"đoản binh\s*\+(\d+)", "w_short"),
        (r"âm luật\s*\+(\d+)", "w_music"),
        (r"ám khí\s*\+(\d+)", "w_hidden"),
        (r"độc thuật\s*\+(\d+)", "w_poison"),
        (r"y thuật\s*\+(\d+)", "w_med"),
    ]
    for pat, key in patterns:
        m = re.search(pat, d)
        if m:
            val = int(m.group(1))
            if val <= 500:
                b[key] = max(b.get(key, 0), val)
    return b

# 1. Decode TraitData -> full authentic traits + player creation traits + origin presets
td = decode_odin("TraitData")
all_traits = []
player_traits = []
origin_presets = []

for it in td["__items"]:
    v = it["$v"]
    uname = v.get("UName", "")
    uid = int(v.get("Uid", 0))
    rarity = int(v.get("Rarity", 0))
    tt = int(v.get("TraitType", 2))
    player_use = bool(v.get("IsUseByPlayer", False))
    gen_rate = float(v.get("GenRate", 0.0))
    cost = int(v.get("TraitPointCost", 5))
    name_vi, desc_vi = lookup_trait_text(uname)
    bonuses = parse_stat_bonuses(desc_vi)

    if tt == 0 and uname.startswith("DefaultBgTrait"):
        kf_cn = v.get("BonusKungfu", "")
        wp_cn = v.get("DefaultWeapon", "")
        kf_vi = clean(loc.get(f"KungfuName_{kf_cn}") or loc.get(f"SkillName_{kf_cn}") or kf_cn)
        wp_vi = clean(loc.get(f"ItemName_{wp_cn}") or wp_cn)
        origin_presets.append({
            "id": uname,
            "uid": uid,
            "kungfuCn": kf_cn,
            "kungfuName": kf_vi,
            "weaponCn": wp_cn,
            "weaponName": wp_vi,
            "bonusCoin": int(v.get("BonusCoin", 0)),
        })
        continue

    rec = {
        "id": uname,
        "uid": uid,
        "name": name_vi,
        "desc": desc_vi or f"Thiên phú giang hồ ({name_vi}).",
        "rarity": rarity,
        "traitType": tt,
        "playerUse": player_use,
        "genRate": round(gen_rate, 2),
        "cost": cost if cost > 0 else (rarity + 1) * 10,
        "bonusCoin": int(v.get("BonusCoin", 0)),
        "bonuses": bonuses,
    }
    all_traits.append(rec)
    if player_use and desc_vi:
        player_traits.append(rec)

# Sort player traits: highest rarity first (Gold=3, Purple=2, Blue=1, Green=0), then cost desc
player_traits.sort(key=lambda t: (-t["rarity"], -t["cost"], t["name"]))

# 2. Decode DiffData with official Vietnamese descriptions
dd = decode_odin("DiffData")
diff_list = []
for it in dd["__items"]:
    v = it["$v"]
    un = v.get("UName", "")
    uid = int(v.get("Uid", 0))
    dname = clean(loc.get(f"DiffName_{un}") or loc.get(f"Difficulty_{un}") or un)
    dinfo = clean(loc.get(f"DiffInfo_{un}") or loc.get(f"DiffTip_{un}") or "")
    diff_list.append({
        "uid": uid,
        "id": un,
        "name": dname,
        "info": dinfo,
        "mainProp": int(v.get("MainProp", 15)),
        "traitCount": int(v.get("TraitCount", 2)),
        "traitLocks": int(v.get("TraitLocks", 0)),
        "kungfuCount": int(v.get("KungfuCount", 9)),
    })

# 3. Export upgraded traits_full.json & create_role_data.json
(DATA / "traits_full.json").write_text(json.dumps(all_traits, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
create_role_payload = {
    "playerTraits": player_traits,
    "originPresets": origin_presets,
    "difficulties": diff_list,
    "rarityCounts": {
        str(r): sum(1 for t in player_traits if t["rarity"] == r)
        for r in (3, 2, 1, 0)
    },
}
(DATA / "create_role_data.json").write_text(json.dumps(create_role_payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(f"[OK] traits_full.json ({len(all_traits)} traits), create_role_data.json ({len(player_traits)} authentic player traits, rarities={create_role_payload['rarityCounts']}, {len(origin_presets)} weapon origins)")
for r in (3, 2, 1):
    samps = [(t["name"], t["cost"], t["desc"][:70]) for t in player_traits if t["rarity"] == r][:4]
    print(f"  Rarity {r}: {samps}")

# 4. Fix remaining fallback map names in maps_index.json
area_data = json.loads((DATA / "area_minimaps.json").read_text(encoding="utf-8"))
pin_names = {}
for area in area_data.get("areas", {}).values():
    for pin in area.get("pins", []):
        if pin.get("targetMapId") and pin.get("label"):
            pin_names[pin["targetMapId"]] = pin["label"]
ow_data = json.loads((DATA / "overworld_regions.json").read_text(encoding="utf-8"))
ow_list = ow_data if isinstance(ow_data, list) else ow_data.get("regions", [])
for reg in ow_list:
    for loc_item in reg.get("locations", []):
        if loc_item.get("mapId") and loc_item.get("name"):
            pin_names.setdefault(loc_item["mapId"], loc_item["name"])

idx_list = json.loads((DATA / "maps_index.json").read_text(encoding="utf-8"))
manual_names = {
    "500": "Vô Danh Gia Viên",
    "508": "Vô Danh Gia Viên · Nội viện",
    "2033": "Văn Uyên Trai",
    "20220": "Bảo Quốc Tự",
    "20510": "Tiền phong hiệu cầm đồ",
}
renamed = 0
for item in idx_list:
    mid = item["id"]
    if mid in manual_names:
        item["name"] = f"{manual_names[mid]} ({mid})"
        renamed += 1
    elif item["name"].startswith(("Bản đồ ", "Sân Nội ", "Gian Phòng ")):
        vi = clean(loc.get(f"MapName_{mid}", "")) or clean(loc.get(f"WMapName_{mid}", "")) or pin_names.get(mid, "")
        if vi:
            item["name"] = f"{vi} ({mid})"
            renamed += 1
(DATA / "maps_index.json").write_text(json.dumps(idx_list, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(f"[OK] Renamed {renamed} fallback maps in maps_index.json")

# 5. Enrich npc_calendar.json with DLC1 Gia Vien (500/508) & DLC4 Islands (2328/5065) residents + schedules!
cal = json.loads((DATA / "npc_calendar.json").read_text(encoding="utf-8"))
# Refresh map names inside npc_calendar
cal["names"] = {m["id"]: m["name"] for m in idx_list}

# Add DLC1 Gia Vien caretakers/helpers (using real existing spriteIds/portraitIds from actors!)
dlc_residents = [
    (99501, "Quản Gia Gia Viên", "205", "C_205", "Hoan nghênh trang chủ hồi phủ! Gia Viên hôm nay mọi sự đều an ổn.", "500", [(18, 18, 0, 6, 12, False), (22, 16, 1, 5, 10, True)]),
    (99502, "Thợ Rèn Thiên Công Phường", "207", "C_207", "Lò lửa Thiên Công Phường luôn đỏ rực, trang chủ cần rèn binh khí chăng?", "500", [(14, 22, 0, 8, 16, True), (16, 20, 1, 4, 8, False)]),
    (99503, "Y Sư Dược Thiện Phường", "214", "C_214", "Thảo dược mới hái ở Hậu Sơn đã bào chế xong, xin trang chủ dùng thử.", "500", [(26, 20, 1, 8, 16, True), (24, 18, 0, 4, 8, False)]),
    (99504, "Thủ Vệ Vô Danh Gia Viên", "201", "C_201", "Gia Viên do ta canh giữ, tà ma đạo tặc tuyệt đối không thể bén mảng.", "500", [(10, 14, 0, 6, 12, False), (14, 14, 1, 6, 12, False)]),
    (99505, "Lãng Khách Đông Hải", "203", "C_203", "Sóng gió Đông Hải hiểm trở nhưng ẩn chứa vô số cơ duyên võ học thượng cổ.", "2328", [(16, 16, 0, 6, 12, False), (20, 18, 1, 6, 12, False)]),
    (99506, "Thuyền Phu Quần Đảo", "209", "C_209", "Thuyền đã neo bến, thiếu hiệp muốn ra khơi thám hiểm đảo nào?", "5065", [(14, 14, 0, 6, 12, False), (18, 16, 1, 6, 12, False)]),
]
# Verify spriteIds exist in characters_manifest; fallback to '201' or '100'
man = json.loads((DATA / "characters_manifest.json").read_text(encoding="utf-8"))
portraits = json.loads((DATA / "portrait_by_name.json").read_text(encoding="utf-8"))
sample_actor_vals = list(cal["actors"].values())
added_dlc_npcs = 0
for uid, name, sp_pref, port_pref, hello, mid, pts in dlc_residents:
    suid = str(uid)
    sp = sp_pref if sp_pref in man else (sample_actor_vals[uid % len(sample_actor_vals)]["spriteId"])
    port = port_pref if port_pref in portraits else (sample_actor_vals[uid % len(sample_actor_vals)]["portraitId"])
    cal["actors"][suid] = {"name": name, "spriteId": sp, "portraitId": port, "hello": hello}
    # Full-day schedule (daytime work/patrol, night rest)
    cal["slots"][suid] = [
        {"start": 20, "end": 84, "mapId": mid, "a": pts[0][0], "b": pts[0][1]},
        {"start": 84, "end": 20, "mapId": mid, "a": pts[-1][0], "b": pts[-1][1]},
    ]
    routes = cal["routes"].setdefault(mid, [])
    key = f"{mid}:dlc:{uid}"
    if not any(r.get("key") == key for r in routes):
        routes.append({
            "uid": uid,
            "auto": True,
            "key": key,
            "job": 0,
            "faction": 0,
            "respawn": -1,
            "points": [
                {"a": a, "b": b, "dir": d, "min": mn, "max": mx, "work": wk, "quarter": False}
                for a, b, d, mn, mx, wk in pts
            ],
        })
        added_dlc_npcs += 1

(DATA / "npc_calendar.json").write_text(json.dumps(cal, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(f"[OK] npc_calendar.json updated (+{added_dlc_npcs} DLC Gia Vien & Dong Hai resident schedules, total actors={len(cal['actors'])}, slots={len(cal['slots'])}, route_maps={len(cal['routes'])})")

# Verify 2230 & 2010 have MiscRestored!
for mid in ("2230", "2010", "1100"):
    md = json.loads((DATA / "maps" / f"{mid}.json").read_text(encoding="utf-8"))
    misc_l = [l for l in md["layers"] if l[0] == "MiscRestored"]
    has_p135 = any("pailou13.5" in r[1] for r in md["refs"])
    has_q5 = any("qizi5" in r[1] or r[1] == "1" for r in md["refs"])
    print(f"  Verify map {mid}: MiscRestored={misc_l}, has_pailou13.5={has_p135}, total_rows={len(md['rows'])}")
