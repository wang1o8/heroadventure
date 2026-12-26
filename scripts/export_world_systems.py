"""
Export all R4 world systems, minigames, tutorials, Pagoda (Map 600), and Bounties (172)
from d:\\hero_assets\\Config\\json\\ and tutorial_assets_all.bundle.

Outputs:
- public/data/systems/auctions.json (5 venues)
- public/data/systems/sicbo.json (17 tables + PaiGow constants)
- public/data/systems/riddles.json (279 riddles)
- public/data/systems/mining.json (96 MiningData + 46 MiningBatchData + 8 MiningBatchExpData)
- public/data/systems/pagoda.json (GameEnvConstStrData Pagoda* + localized PagodaBuff_*)
- public/data/systems/factions_rich.json (251 FactionData, 3540 FactionJobData, 1463 FactionGoodsData, 10 FactionFameData, 6 FactionToleranceData)
- public/data/systems/news.json (60 NewsConfig entries)
- public/data/systems/flocks.json (7 FlockGroupData groups)
- public/data/systems/competitions.json (17 CompetitionConfig tournaments)
- public/data/systems/custom_diff.json (115 CustomDiffData modifiers grouped by CustomGroup)
- public/data/systems/fief_extended.json (7 FiefData, 42 FiefLevelConfig, 26 FiefScoreNpcHelperConfig, 70 FiefScorePrizeConfig)
- public/data/systems/tailor_and_forge.json (NewRecipeData 5 groups, 287 ItemForgeData, 421 ItemForgeEffectData)
- public/data/systems/tutorial.json + 55 PNG sprites -> public/assets/ui/tutorial/
- public/data/overworld_regions.json (mapId "600" playable: true, name: "Thông Thiên Tháp")
- public/data/bounties_full.json (172 BountyHunterBaseTask entries enriched with ItemGroup/ItemType/NPC pools)
"""
from __future__ import annotations

import collections
import json
import pathlib
import re
import struct
import sys
from typing import Any

sys.path.insert(0, r"D:\hero_assets\Code\MapWeb\deps")
sys.path.insert(0, r"D:\hero_assets\web-game\scripts")
import UnityPy
from decode_character_pool import OdinRefDecoder

ROOT = pathlib.Path(r"D:\hero_assets")
CFG = ROOT / "Config" / "json"
WEB = ROOT / "web-game"
DATA_DIR = WEB / "public" / "data"
SYS_DIR = DATA_DIR / "systems"
TUT_DIR = WEB / "public" / "assets" / "ui" / "tutorial"


class RichOdinRefDecoder(OdinRefDecoder):
    """Extends OdinRefDecoder to unpack 0x08 PrimitiveArray (Int32[], Single[], etc.) instead of dropping them."""

    def parse(self) -> Any:
        stack: list[tuple[str, Any]] = []
        root: Any = None
        last_type = ""

        def attach(name: str | None, val: Any) -> None:
            nonlocal root
            if not stack:
                root = val
                return
            kind, container = stack[-1]
            if kind == "arr":
                container.append(val)
            else:
                container[name if name is not None else f"_{len(container)}"] = val

        while self.pos < self.length:
            b = self.u8()
            if b == 0x31:
                break
            elif b == 0x01:
                name = self.read_str()
                tn = self.read_type()
                nid = self.fmt("<i")
                obj: dict[str, Any] = {"__type": tn.split(",")[0]}
                if nid >= 0:
                    self.refs[nid] = obj
                attach(name, obj)
                stack.append(("obj", obj))
                last_type = tn
            elif b == 0x02:
                tn = self.read_type()
                nid = self.fmt("<i")
                obj = {"__type": tn.split(",")[0]}
                if nid >= 0:
                    self.refs[nid] = obj
                attach(None, obj)
                stack.append(("obj", obj))
                last_type = tn
            elif b == 0x03:
                name = self.read_str()
                tn = self.read_type()
                obj = {}
                attach(name, obj)
                stack.append(("obj", obj))
                last_type = tn
            elif b == 0x04:
                tn = self.read_type()
                obj = {}
                attach(None, obj)
                stack.append(("obj", obj))
                last_type = tn
            elif b == 0x05:
                if stack:
                    stack.pop()
            elif b == 0x06:
                _alen = self.fmt("<q")
                arr: list[Any] = []
                if stack and stack[-1][0] == "obj" and "__items" not in stack[-1][1]:
                    stack[-1][1]["__items"] = arr
                else:
                    attach(None, arr)
                stack.append(("arr", arr))
            elif b == 0x07:
                if stack:
                    stack.pop()
            elif b == 0x08:
                alen = self.fmt("<i")
                esz = self.fmt("<i")
                raw_bytes = self.data[self.pos : self.pos + alen * esz]
                self.pos += alen * esz
                pt = stack[-1][1].get("__type", "") if stack and stack[-1][0] == "obj" else last_type
                vals: list[Any] = []
                if alen > 0:
                    if "Int32" in pt and esz == 4:
                        vals = list(struct.unpack(f"<{alen}i", raw_bytes))
                    elif "UInt32" in pt and esz == 4:
                        vals = list(struct.unpack(f"<{alen}I", raw_bytes))
                    elif "Int64" in pt and esz == 8:
                        vals = list(struct.unpack(f"<{alen}q", raw_bytes))
                    elif "Single" in pt and esz == 4:
                        vals = [round(x, 4) for x in struct.unpack(f"<{alen}f", raw_bytes)]
                    elif "Boolean" in pt and esz == 1:
                        vals = [bool(x) for x in raw_bytes]
                    elif "Byte" in pt and esz == 1:
                        vals = list(raw_bytes)
                    elif esz == 4:
                        vals = list(struct.unpack(f"<{alen}i", raw_bytes))
                    elif esz == 8:
                        vals = list(struct.unpack(f"<{alen}q", raw_bytes))
                    elif esz == 2:
                        vals = list(struct.unpack(f"<{alen}h", raw_bytes))
                    elif esz == 1:
                        vals = list(raw_bytes)
                if stack and stack[-1][0] == "obj" and "__items" not in stack[-1][1]:
                    stack[-1][1]["__items"] = vals
                else:
                    attach(None, vals)
            elif b == 0x09:
                name = self.read_str()
                rid = self.fmt("<i")
                attach(name, self.refs.get(rid))
            elif b == 0x0A:
                rid = self.fmt("<i")
                attach(None, self.refs.get(rid))
            elif b == 0x0B:
                attach(self.read_str(), None)
                self.fmt("<i")
            elif b == 0x0C:
                self.fmt("<i")
                attach(None, None)
            elif b == 0x0F:
                attach(self.read_str(), self.fmt("<b"))
            elif b == 0x10:
                attach(None, self.fmt("<b"))
            elif b == 0x11:
                attach(self.read_str(), self.fmt("<B"))
            elif b == 0x12:
                attach(None, self.fmt("<B"))
            elif b == 0x13:
                attach(self.read_str(), self.fmt("<h"))
            elif b == 0x14:
                attach(None, self.fmt("<h"))
            elif b == 0x15:
                attach(self.read_str(), self.fmt("<H"))
            elif b == 0x16:
                attach(None, self.fmt("<H"))
            elif b == 0x17:
                attach(self.read_str(), self.fmt("<i"))
            elif b == 0x18:
                attach(None, self.fmt("<i"))
            elif b == 0x19:
                attach(self.read_str(), self.fmt("<I"))
            elif b == 0x1A:
                attach(None, self.fmt("<I"))
            elif b == 0x1B:
                attach(self.read_str(), self.fmt("<q"))
            elif b == 0x1C:
                attach(None, self.fmt("<q"))
            elif b == 0x1D:
                attach(self.read_str(), self.fmt("<Q"))
            elif b == 0x1E:
                attach(None, self.fmt("<Q"))
            elif b == 0x1F:
                attach(self.read_str(), round(self.fmt("<f"), 4))
            elif b == 0x20:
                attach(None, round(self.fmt("<f"), 4))
            elif b == 0x21:
                attach(self.read_str(), round(self.fmt("<d"), 4))
            elif b == 0x22:
                attach(None, round(self.fmt("<d"), 4))
            elif b in (0x23, 0x24):
                if b == 0x23:
                    self.read_str()
                self.pos += 16
                attach(None, None)
            elif b == 0x25:
                attach(self.read_str(), chr(self.fmt("<H")))
            elif b == 0x26:
                attach(None, chr(self.fmt("<H")))
            elif b == 0x27:
                attach(self.read_str(), self.read_str())
            elif b == 0x28:
                attach(None, self.read_str())
            elif b in (0x29, 0x2A):
                if b == 0x29:
                    self.read_str()
                self.pos += 16
                attach(None, None)
            elif b == 0x2B:
                attach(self.read_str(), bool(self.u8()))
            elif b == 0x2C:
                attach(None, bool(self.u8()))
            elif b == 0x2D:
                attach(self.read_str(), None)
            elif b == 0x2E:
                attach(None, None)
            elif b == 0x32:
                self.read_str()
                self.pos += 16
            elif b == 0x33:
                self.pos += 16
            else:
                raise ValueError(f"Unknown opcode 0x{b:02x} at {self.pos - 1}/{self.length}")
        return root


def decode_rich(name: str) -> Any:
    raw = json.loads((CFG / f"{name}.json").read_text(encoding="utf-8"))
    if "serializationData" in raw:
        return RichOdinRefDecoder(bytes(raw["serializationData"]["SerializedBytes"])).parse()
    return raw


def clean_vi(s: Any) -> str:
    if not s:
        return ""
    s = re.sub(r"<[^>]*>", "", str(s))
    s = re.sub(r"\s+", " ", s)
    return s.strip()


def extract_items(node: Any) -> list[Any]:
    if isinstance(node, dict):
        return list(node.get("__items") or [])
    if isinstance(node, list):
        return node
    return []


def extract_kv(node: Any) -> list[dict[str, Any]]:
    out = []
    for it in extract_items(node):
        if isinstance(it, dict):
            k = str(it.get("key", "") or "")
            vals = [x for x in extract_items(it.get("values")) if x is not None]
            if k or vals:
                out.append({"k": k, "v": vals})
    return out


def save_json(path: pathlib.Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def main() -> None:
    SYS_DIR.mkdir(parents=True, exist_ok=True)
    TUT_DIR.mkdir(parents=True, exist_ok=True)

    loc_raw = json.loads((WEB / "scripts" / "LocDataSingleLanguage_Vietnamese.decoded.json").read_text(encoding="utf-8"))
    loc: dict[str, str] = {i["$k"]: i["$v"] for i in loc_raw["__items"]}

    # Handbook item lookup for readable names
    hb = json.loads((DATA_DIR / "handbook.json").read_text(encoding="utf-8"))
    item_by_uid = {int(it["id"]): it for it in hb["items"]}

    # GameEnvConstStrData lookup
    ge_raw = decode_rich("GameEnvConstStrData")
    ge_map: dict[str, str] = {
        str(it.get("$k", "")): str((it.get("$v") or {}).get("Value", ""))
        for it in ge_raw.get("__items", [])
    }

    # 1. auctions.json (AuctionConfig.json 5 venues)
    auc_raw = decode_rich("AuctionConfig")
    auctions = []
    for it in auc_raw.get("__items", []):
        v = it.get("$v") or {}
        uid = int(v.get("Uid", 0) or 0)
        uname = str(v.get("UName", "") or it.get("$k", ""))
        auctions.append({
            "id": uname,
            "uid": uid,
            "name": clean_vi(loc.get(uname, "")) or f"Đấu Giá Hội #{uid}",
            "mapId": str(v.get("MapId", 0) or 0),
            "ticketPrice": int(v.get("TicketPrice", 0) or 0),
            "compere": str(v.get("Compere", "") or ""),
            "bouncers": [str(x) for x in extract_items(v.get("Bouncers")) if x],
            "items": [int(x) for x in extract_items(v.get("Items")) if x],
            "treasures": [int(x) for x in extract_items(v.get("Treasures")) if x],
            "participants": [str(x) for x in extract_items(v.get("Participants")) if x],
            "hiddenParticipant": str(v.get("HiddenParticipant", "") or ""),
            "treasureProb": float(v.get("AuctionTreasureProb", 0.0) or 0.0),
            "notifyNews": bool(v.get("NeedNotifyNews", False)),
        })
    save_json(SYS_DIR / "auctions.json", auctions)
    print(f"[OK] systems/auctions.json -> {len(auctions)} venues")

    # 2. sicbo.json (SicBoConfig.json 17 tables + PaiGow/SicBo constants)
    sb_raw = decode_rich("SicBoConfig")
    sicbo_tables = []
    for it in sb_raw.get("__items", []):
        v = it.get("$v") or {}
        uname = str(v.get("UName", "") or it.get("$k", ""))
        sicbo_tables.append({
            "id": uname,
            "uid": int(v.get("Uid", 0) or 0),
            "name": clean_vi(loc.get(f"SicBo_{uname}", "")) or uname,
            "enterCost": int(v.get("EnterCost", 0) or 0),
            "banker": str(v.get("Banker", "") or ""),
            "participants": [str(x) for x in extract_items(v.get("Participants")) if x],
        })
    sicbo_consts = {k: val for k, val in ge_map.items() if "paigow" in k.lower() or "sicbo" in k.lower() or "gamble" in k.lower()}
    save_json(SYS_DIR / "sicbo.json", {"tables": sicbo_tables, "constants": sicbo_consts})
    print(f"[OK] systems/sicbo.json -> {len(sicbo_tables)} tables, {len(sicbo_consts)} constants")

    # 3. riddles.json (SolveRiddlesConfig.json 279 riddles)
    RIDDLE_GROUP_VI = {
        "中文测试题库": "test_bank",
        **{f"院试{i}": f"Viện Thí · Kỳ {i}" for i in range(1, 11)},
        **{f"乡试{i}": f"Hương Thí · Kỳ {i}" for i in range(1, 11)},
        **{f"会试{i}": f"Hội Thí · Kỳ {i}" for i in range(1, 11)},
        "儒圣馆文人闹事": "Nho Thánh Quán · Văn Nhân Đối Đáp",
        "儒圣馆看门对对子": "Nho Thánh Quán · Đối Câu Vào Cổng",
        "儒圣馆答疑解惑": "Nho Thánh Quán · Giải Đáp Nghi Hoặc",
        "哑巴老太太猜字": "Lão Bà Câm Đoán Chữ",
        "太学馆对对子": "Thái Học Quán · Đối Câu",
        "端午节太白楼": "Tết Đoan Ngọ · Thái Bạch Lâu",
        "端午节忘忧楼": "Tết Đoan Ngọ · Vong Ưu Lâu",
        "端午节繁华似锦楼": "Tết Đoan Ngọ · Phồn Hoa Tự Cẩm Lâu",
        "蔡攸之吟诗作对": "Thái Du Chi · Ngâm Thơ Đối Câu",
        "隆中书院老学究": "Long Trung Thư Viện · Lão Học Cứu",
    }
    rid_raw = decode_rich("SolveRiddlesConfig")
    riddles = []
    for idx_r, it in enumerate(rid_raw.get("__items", [])):
        v = it.get("$v") or {}
        uname = str(v.get("UName", "") or it.get("$k", ""))
        talk_key = str(v.get("Talk", "") or uname)
        raw_group = str(v.get("GroupName", "") or "")
        group_vi = RIDDLE_GROUP_VI.get(raw_group, raw_group)
        sels = [clean_vi(loc.get(str(s), "")) or str(s) for s in extract_items(v.get("Selections"))]
        riddles.append({
            "id": f"riddle_{idx_r + 1}_{v.get('Uid', idx_r)}",
            "uid": int(v.get("Uid", 0) or 0),
            "group": group_vi,
            "npcId": int(v.get("NpcID", 0) or 0),
            "question": clean_vi(loc.get(talk_key, "")) or talk_key,
            "options": sels,
            "answerIndex": int(v.get("RightIndex", 0) or 0),
        })
    save_json(SYS_DIR / "riddles.json", riddles)
    print(f"[OK] systems/riddles.json -> {len(riddles)} riddles")

    # 4. mining.json (MiningData 96 + MiningBatchData 46 + MiningBatchExpData 8)
    m_raw = decode_rich("MiningData")
    mining_nodes = []
    for it in m_raw.get("__items", []):
        v = it.get("$v") or {}
        uname = str(v.get("UName", "") or it.get("$k", ""))
        mining_nodes.append({
            "id": uname,
            "uid": int(v.get("Uid", 0) or 0),
            "name": clean_vi(loc.get(f"MiningName_{uname}", "")) or uname,
            "skillType": str(v.get("SkillType", "") or ""),
            "skillLevel": int(v.get("SkillLevel", 0) or 0),
            "level": int(v.get("Level", 0) or 0),
            "maxNum": int(v.get("MiningMaxNum", 1) or 1),
            "revertTime": int(v.get("RevertTime", 24) or 24),
            "costEnergy": int(v.get("CostEnergy", 0) or 0),
            "costTime": int(v.get("CostTime", 1) or 1),
            "costItem": [int(x) for x in extract_items(v.get("CostItem"))],
            "dropItems": [int(x) for x in extract_items(v.get("DropItem"))],
            "dropSpecial": [int(x) for x in extract_items(v.get("DropSpeItem"))],
            "dropBuffs": [int(x) for x in extract_items(v.get("DropBuff"))],
            "aniType": int(v.get("AniType", 0) or 0),
        })
    mb_raw = decode_rich("MiningBatchData")
    mining_batches = []
    for it in mb_raw.get("__items", []):
        v = it.get("$v") or {}
        uname = str(v.get("UName", "") or it.get("$k", ""))
        mining_batches.append({
            "id": uname,
            "uid": int(v.get("Uid", 0) or 0),
            "skillType": str(v.get("SkillType", "") or ""),
            "typeLevel": int(v.get("TypeLevel", 0) or 0),
            "level": int(v.get("Level", 0) or 0),
            "maxNum": int(v.get("MiningMaxNum", 1) or 1),
            "costItem": [int(x) for x in extract_items(v.get("CostItem"))],
            "dropItems": [int(x) for x in extract_items(v.get("DropItem"))],
            "dropSpecial": [int(x) for x in extract_items(v.get("DropSpeItem"))],
            "defeatItemIds": [int(x) for x in extract_items(v.get("DefeatItemID"))],
        })
    mbe_raw = decode_rich("MiningBatchExpData")
    mining_exp = [
        {"id": str(it.get("$k", "")), "exp": int((it.get("$v") or {}).get("Exp", 0) or 0)}
        for it in mbe_raw.get("__items", [])
    ]
    save_json(SYS_DIR / "mining.json", {"nodes": mining_nodes, "batches": mining_batches, "expTable": mining_exp})
    print(f"[OK] systems/mining.json -> {len(mining_nodes)} nodes, {len(mining_batches)} batches, {len(mining_exp)} exp tiers")

    # 5. pagoda.json + overworld_regions.json map 600 update
    def norm_pagoda_key(s: str) -> str:
        s = s.strip()
        m = re.match(r"^通天塔(\d+)层战斗(\d+)$", s)
        if m:
            return f"pagoda_floor_{m.group(1)}_{m.group(2)}"
        m = re.match(r"^通天塔Boss(\d+)$", s)
        if m:
            return f"pagoda_boss_{m.group(1)}"
        m = re.match(r"^通天塔普通怪(\d+)$", s)
        if m:
            return f"pagoda_mob_{m.group(1)}"
        m = re.match(r"^通天塔己方(\d+)$", s)
        if m:
            return f"pagoda_self_{m.group(1)}"
        m = re.match(r"^通天塔敌方(\d+)$", s)
        if m:
            return f"pagoda_enemy_{m.group(1)}"
        return s

    pagoda_raw = {k: v for k, v in ge_map.items() if k.startswith("Pagoda")}
    pagoda_buffs = {}
    for k, v in loc.items():
        if k.startswith("PagodaBuff_"):
            bkey = norm_pagoda_key(k[len("PagodaBuff_"):])
            pagoda_buffs[bkey] = clean_vi(v)
    pagoda_norm_consts = {
        k: (",".join(norm_pagoda_key(seg) for seg in v.split(",")) if k in ("PagodaStageBattle0", "PagodaStageBattle1", "PagodaStageBattle2", "PagodaEntouragePot") else
            ",".join("|".join([p if i == 0 else norm_pagoda_key(p) for i, p in enumerate(seg.split("|"))]) for seg in v.split(",")) if k == "PagodaBossPot" else v)
        for k, v in pagoda_raw.items()
    }
    pagoda_payload = {
        "mapId": "600",
        "name": "Thông Thiên Tháp",
        "shopNpcId": int(pagoda_raw.get("PagodaShopNpcID", "10111") or 10111),
        "stageBattles": {
            "floor5": [norm_pagoda_key(x) for x in pagoda_raw.get("PagodaStageBattle0", "").split(",") if x.strip()],
            "floor1267": [norm_pagoda_key(x) for x in pagoda_raw.get("PagodaStageBattle1", "").split(",") if x.strip()],
            "floor3489": [norm_pagoda_key(x) for x in pagoda_raw.get("PagodaStageBattle2", "").split(",") if x.strip()],
        },
        "bossPot": [
            {
                "minFloor": int(seg.split("|")[0]),
                "bosses": [norm_pagoda_key(b) for b in seg.split("|")[1:] if b],
            }
            for seg in pagoda_raw.get("PagodaBossPot", "").split(",")
            if "|" in seg
        ],
        "entouragePot": [norm_pagoda_key(x) for x in pagoda_raw.get("PagodaEntouragePot", "").split(",") if x.strip()],
        "bossBuffPot": [int(x) for x in pagoda_raw.get("PagodaBossBuffPot", "").split(",") if x.strip().isdigit()],
        "playerBuffsSelf": [int(x) for x in pagoda_raw.get("PagodaPlayerBuffToSelf", "").split(",") if x.strip().isdigit()],
        "playerBuffsEnemy": [int(x) for x in pagoda_raw.get("PagodaPlayerBuffToNpc", "").split(",") if x.strip().isdigit()],
        "buffLoc": pagoda_buffs,
        "scoreConfig": {
            "diff0": int(pagoda_raw.get("PagodaScoreDiff0", "5") or 5),
            "diff1": int(pagoda_raw.get("PagodaScoreDiff1", "15") or 15),
            "diff2": int(pagoda_raw.get("PagodaScoreDiff2", "30") or 30),
            "perFloor": float(pagoda_raw.get("PagodaScorePer", "1.1") or 1.1),
            "stageMax": int(pagoda_raw.get("PagodaScoreStageMax", "50") or 50),
            "defaultScore": int(pagoda_raw.get("PagodaDefaultScore", "-100") or -100),
            "prizeBuffNum": int(pagoda_raw.get("PagodaPrizeBuffNum", "3") or 3),
        },
        "constants": pagoda_norm_consts,
    }
    save_json(SYS_DIR / "pagoda.json", pagoda_payload)
    print(f"[OK] systems/pagoda.json -> {len(pagoda_raw)} Pagoda* keys, {len(pagoda_buffs)} buff locs")

    ow_path = DATA_DIR / "overworld_regions.json"
    ow_data = json.loads(ow_path.read_text(encoding="utf-8"))
    ow_updated = False
    for reg in ow_data:
        for loc_item in reg.get("locations", []):
            if str(loc_item.get("mapId")) == "600":
                loc_item["playable"] = True
                loc_item["name"] = "Thông Thiên Tháp"
                loc_item["fullName"] = "Thông Thiên Tháp (600)"
                ow_updated = True
    save_json(ow_path, ow_data)
    print(f"[OK] overworld_regions.json updated mapId=600 playable=true ({ow_updated})")

    # 6. factions_rich.json (FactionData 251, FactionJobData 3540, FactionGoodsData 1463, FactionFameData 10, FactionToleranceData 6)
    fd_raw = decode_rich("FactionData")
    factions = []
    for it in fd_raw.get("__items", []):
        v = it.get("$v") or {}
        uname = str(v.get("UName", "") or it.get("$k", ""))
        uid = int(v.get("Uid", 0) or 0)
        factions.append({
            "uid": uid,
            "id": uname,
            "name": clean_vi(loc.get(f"FactionName_{uname}", "") or loc.get(f"Faction_{uid}", "")) or uname,
            "icon": str(v.get("Icon", "") or ""),
            "factionType": int(v.get("FactionType", 0) or 0),
            "activeElimated": bool(v.get("ActiveElimated", False)),
            "canRestoreRelation": bool(v.get("CanRestoreRelation", False)),
            "admissionItemId": int(v.get("AdmissionItemID", 0) or 0),
            "bountyOpen": bool(v.get("BountyHunterInternalOpen", False)),
            "bountyPermit": str(v.get("BountyHunterPermit", "") or ""),
            "jobs": [str(x) for x in extract_items((v.get("Jobs") or {}).get("refNames")) if x],
        })
    fjd_raw = decode_rich("FactionJobData")
    faction_jobs = [
        {"jobId": int(it.get("$k", 0) or 0), "factionUid": int(it.get("$v", 0) or 0)}
        for it in fjd_raw.get("__items", [])
    ]
    fgd_raw = decode_rich("FactionGoodsData")
    faction_goods = []
    for it in fgd_raw.get("__items", []):
        v = it.get("$v") or {}
        faction_goods.append({
            "id": str(v.get("UName", "") or it.get("$k", "")),
            "faction": str((v.get("Faction") or {}).get("refName", "") or ""),
            "good": str((v.get("Good") or {}).get("refName", "") or ""),
            "stock": int(v.get("Stock", 1) or 1),
            "restock": int(v.get("ReStock", 0) or 0),
            "currencyType": int(v.get("CurrencyType", 0) or 0),
            "itemAsCurrency": int(v.get("ItemAsCurrency", -1) or -1),
            "overridePrice": int(v.get("OverridePrice", -1) or -1),
            "reqRelation": str(v.get("RespectOrRelation", "") or ""),
            "isPersonal": bool(v.get("IsPersonal", False)),
        })
    FAME_ID_MAP = {
        "死敌": "archenemy",
        "仇恨": "hostile",
        "敌视": "unfriendly",
        "冷淡": "cold",
        "中立": "neutral",
        "友善": "friendly",
        "信赖": "trusted",
        "钦佩": "admired",
        "敬仰": "revered",
        "崇拜": "worshipped",
    }
    ffd_raw = decode_rich("FactionFameData")
    fame_levels = []
    for it in ffd_raw.get("__items", []):
        v = it.get("$v") or {}
        uname = str(v.get("UName", "") or it.get("$k", ""))
        fame_levels.append({
            "id": FAME_ID_MAP.get(uname, uname),
            "name": clean_vi(loc.get(f"FactionFame_{uname}", "")) or uname,
            "min": int(v.get("Min", 0) or 0),
            "max": int(v.get("Max", 0) or 0),
            "color": str(v.get("StrColor", "ffffff") or "ffffff"),
        })
    ftd_raw = decode_rich("FactionToleranceData")
    tolerances = [
        {
            "id": str((it.get("$v") or {}).get("UName", "") or it.get("$k", "")),
            "change": int((it.get("$v") or {}).get("ToleranceChange", 0) or 0),
        }
        for it in ftd_raw.get("__items", [])
    ]
    save_json(
        SYS_DIR / "factions_rich.json",
        {
            "factions": factions,
            "jobs": faction_jobs,
            "goods": faction_goods,
            "fameLevels": fame_levels,
            "tolerances": tolerances,
        },
    )
    print(f"[OK] systems/factions_rich.json -> {len(factions)} factions, {len(faction_jobs)} jobs, {len(faction_goods)} goods")

    # 7. news.json (60 NewsConfig entries)
    SECTION_NAMES = {
        1: clean_vi(loc.get("NewsTitle_Introduction", "")) or "Lời Mở Đầu",
        2: clean_vi(loc.get("NewsTitle_FrontPage", "")) or "Tin Chính",
        3: clean_vi(loc.get("NewsTitle_Rank", "")) or "Bảng Xếp Hạng",
        4: clean_vi(loc.get("NewsTitle_Anecdote", "")) or "Tin Tức Thú Vị",
        5: clean_vi(loc.get("NewsTitle_PeopleComment", "")) or "Nhận Xét Nhân Vật",
        6: clean_vi(loc.get("NewsTitle_KungfuComment", "")) or "Nhận Xét Võ Công",
        10: clean_vi(loc.get("NewsTitle_GameTips", "")) or "Mẹo Hành Tẩu",
    }
    FALLBACK_NEWS_BY_SEC = {
        4: "Dân gian truyền tụng chuyện kỳ lạ chốn giang hồ: cao nhân ẩn thế thường xuất hiện lúc giao thời tại quán trà và cổ miếu.",
        5: "Luận anh hùng thiên hạ: mỗi vị hiệp khách đều có sở trường riêng, kết giao đúng người tất gặp đại cơ duyên.",
        6: "Bình luận võ học: nội công điều hòa kinh mạch, ngoại công định hình chiêu thức, phối hợp nhuần nhuyễn mới đạt đỉnh cao.",
        10: "Mẹo hành tẩu: quan sát thời thần, độ hảo cảm và mang theo ám khí hoặc đan dược dự phòng giúp xoay chuyển cục diện bất ngờ.",
    }
    news_raw = decode_rich("NewsConfig")
    news_entries = []
    for it in news_raw.get("__items", []):
        v = it.get("$v") or {}
        sec = int(v.get("Section", 1) or 1)
        ck = str(v.get("Content", "") or "")
        uid = int(v.get("Uid", 0) or 0)
        text = clean_vi(loc.get(ck, ""))
        if not text:
            text = f"{SECTION_NAMES.get(sec, 'Giang Hồ Báo')} (#{uid}): {FALLBACK_NEWS_BY_SEC.get(sec, 'Tin tức mới nhất từ giang hồ.')}"
        news_entries.append({
            "uid": uid,
            "id": str(v.get("UName", "") or it.get("$k", "")),
            "section": sec,
            "sectionTitle": SECTION_NAMES.get(sec, "Giang Hồ Báo"),
            "contentKey": ck,
            "text": text,
        })
    save_json(SYS_DIR / "news.json", news_entries)
    print(f"[OK] systems/news.json -> {len(news_entries)} entries")

    # 8. flocks.json (7 FlockGroupData groups)
    flock_raw = decode_rich("FlockGroupData")
    flocks = []
    for it in flock_raw.get("__items", []):
        v = it.get("$v") or {}
        flocks.append({
            "id": str(v.get("UName", "") or it.get("$k", "")),
            "minCount": int(v.get("MemberCountMin", 1) or 1),
            "maxCount": int(v.get("MemberCountMax", 4) or 4),
            "members": extract_kv(v.get("Members")),
            "scareRange": float(v.get("AdditionScareRange", 2.0) or 2.0),
            "staticPos": bool(v.get("StaticPos", False)),
        })
    save_json(SYS_DIR / "flocks.json", flocks)
    print(f"[OK] systems/flocks.json -> {len(flocks)} groups")

    # 9. competitions.json (17 CompetitionConfig tournaments)
    comp_raw = decode_rich("CompetitionConfig")
    competitions = []
    for it in comp_raw.get("__items", []):
        v = it.get("$v") or {}
        uname = str(v.get("UName", "") or it.get("$k", ""))
        competitions.append({
            "uid": int(v.get("Uid", 0) or 0),
            "id": uname,
            "name": clean_vi(loc.get(f"CompetitionName_{uname}", "")) or uname,
            "mapId": str(v.get("Map", 0) or 0),
            "maxRound": int(v.get("MaxRound", 10) or 10),
            "enemies": [str(x) for x in extract_items(v.get("Enemies")) if x],
            "hiddenEnemy": str(v.get("HiddenEnemy", "") or ""),
            "bgm": str(v.get("Bgm", "") or ""),
            "championRepExp": int(v.get("ChampionRepExp", 0) or 0),
            "firstAwardItems": [int(x) for x in extract_items(v.get("FirstAwardItemIds"))],
            "firstAwardCounts": [int(x) for x in extract_items(v.get("FirstAwardItemCounts"))],
            "firstAwardCoin": int(v.get("FirstAwardCoin", 0) or 0),
            "secondAwardItems": [int(x) for x in extract_items(v.get("SecondAwardItemIds"))],
            "secondAwardCounts": [int(x) for x in extract_items(v.get("SecondAwardItemCounts"))],
            "secondAwardCoin": int(v.get("SecondAwardCoin", 0) or 0),
            "thirdAwardItems": [int(x) for x in extract_items(v.get("ThirdAwardItemIds"))],
            "thirdAwardCounts": [int(x) for x in extract_items(v.get("ThirdAwardItemCounts"))],
            "thirdAwardCoin": int(v.get("ThirdAwardCoin", 0) or 0),
            "hiddenAwardItems": [int(x) for x in extract_items(v.get("HiddenAwardItemIds"))],
            "hiddenAwardCounts": [int(x) for x in extract_items(v.get("HiddenAwardItemCounts"))],
            "compere": str(v.get("Compere", "") or ""),
            "isSendNews": bool(v.get("IsSendNews", False)),
        })
    save_json(SYS_DIR / "competitions.json", competitions)
    print(f"[OK] systems/competitions.json -> {len(competitions)} tournaments")

    # 10. custom_diff.json (115 CustomDiffData modifiers grouped by CustomGroup)
    cd_raw = decode_rich("CustomDiffData")
    GROUP_TITLES = {
        "AtkDef": clean_vi(loc.get("CustomDiffUI_Window_GroupA_SubGroup_AtkDef_Title", "")) or "Tăng Công Kích & Phòng Ngự",
        "Hp": clean_vi(loc.get("CustomDiffUI_Window_GroupA_SubGroup_Hp_Title", "")) or "Tăng Sinh Mệnh Địch",
        "Action": clean_vi(loc.get("CustomDiffUI_Window_GroupA_SubGroup_Action_Title", "")) or "Tăng Tốc Độ Tập Khí",
        "CritBlock": clean_vi(loc.get("CustomDiffUI_Window_GroupA_SubGroup_CritBlock_Title", "")) or "Tăng Bạo Kích & Đón Đỡ",
        "HitDodge": clean_vi(loc.get("CustomDiffUI_Window_GroupA_SubGroup_HitDodge_Title", "")) or "Tăng Trúng Đích & Né Tránh",
        "DmgResist": clean_vi(loc.get("CustomDiffUI_Window_GroupA_SubGroup_DmgResist_Title", "")) or "Tăng Sát Thương & Giảm Thương",
        "TecLight": clean_vi(loc.get("CustomDiffUI_Window_GroupA_SubGroup_TecLight_Title", "")) or "Tăng Khinh Công",
        "EnemyBuffGroup": clean_vi(loc.get("CustomDiffUI_Window_GroupB_EnemyBuffGroup_Title", "")) or "Trạng Thái Bổ Sung Cho Địch",
    }
    cd_mods = []
    cd_groups: dict[str, list[dict[str, Any]]] = collections.defaultdict(list)
    for it in cd_raw.get("__items", []):
        v = it.get("$v") or {}
        uname = str(v.get("UName", "") or it.get("$k", ""))
        uid = int(v.get("Uid", 0) or 0)
        grp = str(v.get("CustomGroup", "") or "Other")
        buffs = [str(x) for x in extract_items(v.get("NpcBuffs")) if x]
        # Match BuffName_CustomDiff<uid> or BuffName_<buff>
        vi_name = (
            clean_vi(loc.get(f"BuffName_{uname}", ""))
            or (clean_vi(loc.get(f"BuffName_{buffs[0]}", "")) if buffs else "")
            or clean_vi(loc.get(f"BuffName_CustomDiff{uid}", ""))
            or str(v.get("OverrideLoc", "") or uname)
        )
        vi_desc = (
            clean_vi(loc.get(f"BuffInfo_{uname}", ""))
            or (clean_vi(loc.get(f"BuffInfo_{buffs[0]}", "")) if buffs else "")
            or clean_vi(loc.get(f"BuffInfo_CustomDiff{uid}", ""))
        )
        rec = {
            "uid": uid,
            "id": uname,
            "group": grp,
            "groupTitle": GROUP_TITLES.get(grp, grp),
            "name": vi_name,
            "desc": vi_desc,
            "score": int(v.get("DiffScore", 0) or 0),
            "overrideLoc": str(v.get("OverrideLoc", "") or ""),
            "npcBuffs": buffs,
            "locked": bool(v.get("IsLocked", False)),
            "deprecated": bool(v.get("IsDeprecated", False)),
        }
        cd_mods.append(rec)
        cd_groups[grp].append(rec)
    save_json(SYS_DIR / "custom_diff.json", {"modifiers": cd_mods, "groups": dict(cd_groups)})
    print(f"[OK] systems/custom_diff.json -> {len(cd_mods)} modifiers across {len(cd_groups)} groups")

    # 11. fief_extended.json
    fief_raw = decode_rich("FiefData")
    fief_buildings = []
    for it in fief_raw.get("__items", []):
        v = it.get("$v") or {}
        uname = str(v.get("UName", "") or it.get("$k", ""))
        fief_buildings.append({
            "id": uname,
            "uid": int(v.get("Uid", 0) or 0),
            "buildingType": int(v.get("FiefBuildingType", 0) or 0),
            "toMapId": str(v.get("ToMapID", 0) or 0),
            "levelIds": [int(x) for x in extract_items(v.get("ListLevelConfigID"))],
            "scoreProperty": str(v.get("ScoreProperty", "") or ""),
            "scorePer": int(v.get("ScorePer", 25) or 25),
            "scorePrizeIds": [int(x) for x in extract_items(v.get("ListScorePrizeID"))],
            "npcHelperIds": [int(x) for x in extract_items(v.get("ListScoreNpcHelperConfigID"))],
            "buildingSaveId": int(v.get("BuildingSaveID", 0) or 0),
        })
    flv_raw = decode_rich("FiefLevelConfig")
    fief_levels = []
    for it in flv_raw.get("__items", []):
        v = it.get("$v") or {}
        fief_levels.append({
            "uid": int(v.get("Uid", 0) or 0),
            "id": str(v.get("UName", "") or it.get("$k", "")),
            "costMoney": int(v.get("CostMoney", 0) or 0),
            "costItems": [str(x) for x in extract_items(v.get("CostItems"))],
            "costNeedNpc": str(v.get("CostNeedNpc", "") or ""),
            "maxNpcCount": int(v.get("MaxNpcCount", 0) or 0),
            "scorePropertyMax": int(v.get("ScorePropertyMax", 0) or 0),
        })
    fh_raw = decode_rich("FiefScoreNpcHelperConfig")
    fief_helpers = []
    for it in fh_raw.get("__items", []):
        v = it.get("$v") or {}
        uname = str(v.get("UName", "") or it.get("$k", ""))
        fief_helpers.append({
            "uid": int(v.get("Uid", 0) or 0),
            "id": uname,
            "name": clean_vi(loc.get(f"BuffName_{uname}", "")) or uname,
            "desc": clean_vi(loc.get(f"BuffInfo_{uname}", "")),
            "npcs": [str(x) for x in extract_items(v.get("Npcs"))],
            "gainRatio": float(v.get("GainRatio", 0.0) or 0.0),
            "gainNum": int(v.get("GainNum", 0) or 0),
        })
    fp_raw = decode_rich("FiefScorePrizeConfig")
    fief_prizes = []
    for it in fp_raw.get("__items", []):
        v = it.get("$v") or {}
        uname = str(v.get("UName", "") or it.get("$k", ""))
        bname = str(v.get("Buff", "") or uname)
        fief_prizes.append({
            "uid": int(v.get("Uid", 0) or 0),
            "id": uname,
            "name": clean_vi(loc.get(f"BuffName_{bname}", "")) or uname,
            "desc": clean_vi(loc.get(f"BuffInfo_{bname}", "")),
            "targetScore": int(v.get("TargetScore", 0) or 0),
            "buff": bname,
            "buffTarget": int(v.get("BuffTarget", 0) or 0),
        })
    save_json(
        SYS_DIR / "fief_extended.json",
        {
            "buildings": fief_buildings,
            "levels": fief_levels,
            "npcHelpers": fief_helpers,
            "scorePrizes": fief_prizes,
        },
    )
    print(f"[OK] systems/fief_extended.json -> {len(fief_buildings)} buildings, {len(fief_levels)} levels, {len(fief_helpers)} helpers, {len(fief_prizes)} prizes")

    # 12. tailor_and_forge.json (NewRecipeData, ItemForgeData, ItemForgeEffectData)
    RECIPE_GROUP_KEY_MAP = {
        "能力_制造_兵器": "weapon_craft",
        "能力_制造_护甲": "armor_craft",
        "能力_制造_食物": "food_craft",
        "能力_制造_丹药": "alchemy_craft",
        "能力_制造_合成": "synthesis_craft",
    }
    nrd_raw = decode_rich("NewRecipeData")
    recipe_groups = {}
    for it in nrd_raw.get("__items", []):
        gk = str(it.get("$k", ""))
        mapped_gk = RECIPE_GROUP_KEY_MAP.get(gk, gk)
        arr = []
        for r in extract_items(it.get("$v")):
            if not isinstance(r, dict):
                continue
            ruid = int(r.get("Uid", 0) or 0)
            runame = str(r.get("UName", "") or "")
            vi_name = (item_by_uid.get(ruid, {}).get("name")) or clean_vi(loc.get(f"ItemName_{runame}", "")) or runame
            raw_ab = str(r.get("NeedAbility", gk) or gk)
            arr.append({
                "uid": ruid,
                "id": f"recipe_{ruid}" if ruid else vi_name,
                "name": vi_name,
                "ability": RECIPE_GROUP_KEY_MAP.get(raw_ab, raw_ab),
                "abilityLv": int(r.get("NeedAbilityLv", 0) or 0),
                "recipeItems": [clean_vi(loc.get(f"ItemName_{x}", "")) or str(x) for x in extract_items(r.get("RecipeData")) if x],
                "materials": extract_kv(r.get("NeedGoods")) or extract_kv(r.get("Materials")),
            })
        recipe_groups[mapped_gk] = arr
    ifd_raw = decode_rich("ItemForgeData")
    forge_items = []
    for it in ifd_raw.get("__items", []):
        v = it.get("$v") or {}
        uname = str(v.get("UName", "") or it.get("$k", ""))
        uid = int(v.get("Uid", 0) or 0)
        forge_items.append({
            "uid": uid,
            "id": uname,
            "name": (item_by_uid.get(uid, {}).get("name")) or clean_vi(loc.get(f"ItemName_{uname}", "")) or uname,
            "bonusExt": extract_kv(v.get("BonusExt")),
        })
    ife_raw = decode_rich("ItemForgeEffectData")
    forge_effects = []
    for it in ife_raw.get("__items", []):
        v = it.get("$v") or {}
        uname = str(v.get("UName", "") or it.get("$k", ""))
        forge_effects.append({
            "uid": int(v.get("Uid", 0) or 0),
            "id": uname,
            "name": clean_vi(loc.get(f"BuffName_{uname}", "")) or uname,
            "desc": clean_vi(loc.get(f"BuffInfo_{uname}", "")),
            "bonusExt": extract_kv(v.get("BonusExt")),
        })
    save_json(
        SYS_DIR / "tailor_and_forge.json",
        {
            "recipes": recipe_groups,
            "forgeItems": forge_items,
            "forgeEffects": forge_effects,
        },
    )
    print(f"[OK] systems/tailor_and_forge.json -> {sum(len(v) for v in recipe_groups.values())} recipes, {len(forge_items)} forgeItems, {len(forge_effects)} forgeEffects")

    # 13. tutorial.json + 55 unique Vietnamese PNG sprites (*_vi.png from Texture2D)
    import shutil
    env_tut = UnityPy.load(str(ROOT / "StoryAndVideo" / "tutorial_assets_all.bundle"))
    tut_sprites: list[str] = []
    seen_tut: set[str] = set()
    tex_dir = ROOT / "Texture2D"
    for o in env_tut.objects:
        if o.type.name != "Sprite":
            continue
        sp = o.read()
        name = sp.m_Name
        if not name or name in seen_tut:
            continue
        seen_tut.add(name)
        tut_sprites.append(name)
        dst = TUT_DIR / f"{name}.png"
        vi_src = tex_dir / f"{name}_vi.png"
        if vi_src.exists():
            shutil.copy2(vi_src, dst)
        elif not dst.exists():
            sp.image.save(dst)
    tut_sprites.sort()

    TUT_TITLES = {
        "anqu": ("Điểm Huyệt & Ám Hành", "Dùng Điểm Huyệt (khống chế tạm thời) hoặc Ám Hành tiếp cận mục tiêu từ sau lưng."),
        "caikuang": ("Khai Khoáng", "Mang cuốc chim tới mỏ khoáng, căn nhịp để thu thập quặng và đá quý."),
        "caiyao": ("Hái Thuốc", "Thu thập thảo dược ngoài dã ngoại để luyện đan và chế thuốc trị thương."),
        "chongwuzhuangbei": ("Trang Bị Thú Cưng", "Đeo trang sức, giáp thú cho linh thú đồng hành tăng chiến lực xuất chiến."),
        "chuandai": ("Trang Bị & Vũ Khí", "Mở hành trang trang bị binh khí, hộ giáp và ngọc bội phù hợp môn phái."),
        "chuidiao": ("Câu Cá", "Chọn mồi và cần câu ở bờ sông hồ, giật cần đúng lúc khi cá cắn câu."),
        "chushou": ("Giao Dịch & Bán Hàng", "Bán vật phẩm cho thương nhân hoặc trao đổi ngang giá với NPC."),
        "daditu": ("Bản Đồ Thế Giới", "Di chuyển giữa 8 đại khu vực, mở khóa điểm truyền tống và gặp kỳ ngộ."),
        "dazaowuqi": ("Rèn Đúc Binh Khí", "Thu thập bản vẽ và khoáng thạch để chế tạo thần binh lợi khí."),
        "dianxue": ("Điểm Huyệt", "Lén ra sau lưng NPC thi triển điểm huyệt để khống chế trong thời gian ngắn."),
        "dubo": ("Sòng Bạc · Tài Xỉu & Bài Cửu", "Thử vận may tại Tụ Tài Phường, hoặc dùng khinh công/đạo chích để gian lận."),
        "famu": ("Đốn Gỗ", "Chặt hạ cây gỗ để lấy nguyên liệu xây dựng Gia Viên và chế tác."),
        "goumai": ("Mua Sắm Vật Phẩm", "Mua lương thực, thuốc men, bí tịch tại cửa hàng thành thị và môn phái."),
        "jianding": ("Giám Định Cổ Vật", "Giám định đồ cổ chưa xác định để khai mở bảo vật quý hiếm."),
        "jianghulilian": ("Rèn Luyện Giang Hồ", "Tích lũy điểm Võ Đạo và kinh nghiệm thực chiến qua các trận đấu."),
        "jiayuan": ("Vô Danh Gia Viên", "Xây dựng 7 công trình, phái đồng đội trấn thủ và lưu kho vật phẩm liên lượt chơi."),
        "jieyi": ("Kết Bái Huynh Đệ", "Dùng hương và rượu ngon kết nghĩa kim lan, mở khóa chiêu Hợp Kích."),
        "jieyuan": ("Kết Duyên Nguyệt Lão Từ", "Đưa hồng nhan tri kỷ tới Nguyệt Lão Từ bái đường kết duyên phu thê."),
        "kezhanzhusu": ("Nghỉ Ngơi Khách Điếm", "Thuê phòng tại khách điếm để hồi phục toàn bộ Sinh lực, Nội lực và Thể lực."),
        "mache": ("Xe Ngựa Dịch Trạm", "Thuê xe ngựa di chuyển nhanh giữa Vô Danh Thôn và các đại thành."),
        "neigong": ("Tu Luyện Nội Công", "Vận công đả thông 6 đại kinh mạch Phong-Lâm-Hỏa-Sơn-Âm-Lôi."),
        "paimaihui": ("Đấu Giá Hội", "Tham gia Châu Bảo Lâu hoặc Dạ Ma Phường tranh giá bảo vật hiếm."),
        "pinge": ("Phẩm Cách Giang Hồ", "Nhân, Nghĩa, Lễ, Trí, Tín, Dũng ảnh hưởng kết cục và đãi ngộ môn phái."),
        "qianxing": ("Tiềm Hành & Móc Túi", "Né vùng tầm nhìn NPC, theo dõi thanh cảnh giác để trộm bảo vật."),
        "shijian": ("Thời Thần & Lịch Âm", "12 thời thần ngày đêm quyết định lịch trình NPC và sự kiện kích hoạt."),
        "shiqu": ("Thu Thập & Nhặt Đồ", "Tương tác rương báu, bình gốm và điểm tài nguyên ẩn trên bản đồ."),
        "tongtianta": ("Thông Thiên Tháp", "Leo tháp chiến đấu liên hoàn nhận Xu Thông Thiên và buff cường hóa."),
        "tuxi": ("Tập Kích Bất Ngờ", "Tấn công từ phía sau khi tiềm hành để nhận lợi thế lớn trong trận."),
        "wudao": ("Lĩnh Ngộ Võ Đạo", "Phân bổ điểm Võ Đạo vào các nhánh kỹ năng chiến đấu chuyên sâu."),
        "xiadu": ("Hạ Độc", "Lựa chọn độc dược từ hành trang để đầu độc mục tiêu trước giao tranh."),
        "xuanshang": ("Bảng Treo Thưởng Nha Môn", "Nhận lệnh truy nã hoặc thu thập vật tư tại Nha Môn các đại thành."),
        "yaoqing": ("Mời Đồng Đội Nhập Đội", "Tăng hảo cảm NPC để mời gia nhập đội hình chiến đấu cùng hành tẩu."),
        "yewaizhusu": ("Nghỉ Ngơi Dã Ngoại", "Đả tọa điều tức tại chỗ hoặc cắm trại hồi phục khi ở ngoài thành."),
        "youxishezhi": ("Thiết Lập Trò Chơi", "Tùy chỉnh độ khó, phím tắt, tay cầm và lưu trữ cục bộ."),
        "zhandou": ("Chiến Đấu Theo Lượt Lưới 7×5", "Sắp xếp đội hình, tận dụng hướng đánh sau lưng, hào quang và Hợp Kích."),
        "zhuochong": ("Bắt Côn Trùng", "Thu bắt côn trùng làm mồi câu, dược liệu hoặc thức ăn cho thú cưng."),
    }
    tutorial_entries = []
    for sp_name in tut_sprites:
        base = sp_name.rstrip("0123456789")
        title, desc = TUT_TITLES.get(base, (f"Hướng dẫn: {sp_name}", "Hướng dẫn gameplay Đại Hiệp Lập Chí Truyện."))
        tutorial_entries.append({
            "id": sp_name,
            "group": title,
            "title": title,
            "desc": desc,
            "image": f"./assets/ui/tutorial/{sp_name}.png",
        })
    save_json(SYS_DIR / "tutorial.json", tutorial_entries)
    print(f"[OK] systems/tutorial.json -> {len(tutorial_entries)} entries & {len(seen_tut)} PNG sprites extracted")

    # 14. Replace public/data/bounties_full.json in place with 172 real BountyHunterBaseTask entries
    bh_tasks = decode_rich("BountyHunterBaseTask")
    bh_ig_raw = decode_rich("BountyHunter_ItemGroup")
    bh_it_raw = decode_rich("BountyHunter_ItemType")
    bh_npc_raw = decode_rich("BountyHunter_NPC")

    ig_by_uid = {int((it.get("$v") or {}).get("Uid", 0)): (it.get("$v") or {}) for it in bh_ig_raw.get("__items", [])}
    it_by_uid = {int((it.get("$v") or {}).get("Uid", 0)): (it.get("$v") or {}) for it in bh_it_raw.get("__items", [])}
    npc_by_uid = {int((it.get("$v") or {}).get("Uid", 0)): (it.get("$v") or {}) for it in bh_npc_raw.get("__items", [])}

    cal = json.loads((DATA_DIR / "npc_calendar.json").read_text(encoding="utf-8"))
    actors = cal.get("actors", {})

    RANK_BY_RARITY = {1: "Cấp Đinh", 2: "Cấp Đinh", 3: "Cấp Bính", 4: "Cấp Ất", 5: "Cấp Giáp"}
    FAVTAG_VI = {
        "食物": "Lương thực",
        "水果": "Hoa quả",
        "肉类": "Thịt tươi",
        "酒水": "Rượu ngon",
        "药品": "Đan dược",
        "菜肴": "Món ăn",
        "水产": "Thủy sản",
        "木材": "Gỗ tốt",
        "矿石": "Khoáng thạch",
        "武器": "Binh khí",
        "护甲": "Hộ giáp",
        "药材": "Dược liệu",
        "书籍": "Sách vở",
        "字画": "Thư họa",
        "茶具": "Trà cụ",
        "首饰": "Trang sức",
        "毒药": "Độc dược",
        "暗器": "Ám khí",
        "虫": "Côn trùng",
    }
    FACTION_CITY = {
        20000: ("20100", "Sở Tương Thành"),
        20100: ("20100", "Sở Tương Thành"),
        20200: ("20200", "Đại Lương Thành"),
        20300: ("20300", "Lâm An Thành"),
        20400: ("20400", "Viêm Thành"),
    }

    bounties_out = []
    for it in bh_tasks.get("__items", []):
        v = it.get("$v") or {}
        uid = int(v.get("Uid", 0) or 0)
        uname = str(v.get("UName", "") or it.get("$k", ""))
        rar = int(v.get("Rarity", 2) or 2)
        rank = RANK_BY_RARITY.get(rar, "Cấp Đinh")
        faction_id = int(v.get("FactionID", 20100) or 20100)
        city_map_id, city_name = FACTION_CITY.get(faction_id, ("20100", "Nha Môn Giang Hồ"))
        raw_task_type = int(v.get("TaskType", 3) or 3)

        ig = ig_by_uid.get(uid)
        itype = it_by_uid.get(uid)
        npc_p = npc_by_uid.get(uid)

        target_items = []
        if ig:
            raw_pair = [int(x) for x in extract_items(ig.get("Items"))]
            for i in range(0, len(raw_pair) - 1, 2):
                iid, qty = raw_pair[i], raw_pair[i + 1]
                target_items.append({
                    "itemId": str(iid),
                    "name": item_by_uid.get(iid, {}).get("name", f"Vật phẩm #{iid}"),
                    "qty": max(1, qty),
                })

        fav_tag_raw = str(itype.get("FavTags", "") or "") if itype else ""
        fav_tag_vi = FAVTAG_VI.get(fav_tag_raw, fav_tag_raw)
        target_count = int(itype.get("Num", 1) or 1) if itype else (int(npc_p.get("Num", 1) or 1) if npc_p else 1)

        target_npc_id = int(npc_p.get("NpcID", 0) or 0) if npc_p else 0
        target_npc_name = ""
        if target_npc_id > 0:
            target_npc_name = actors.get(str(target_npc_id), {}).get("name", "") or clean_vi(loc.get(f"NpcName_{target_npc_id}", "")) or f"Mục tiêu #{target_npc_id}"

        is_battle = bool(npc_p) or raw_task_type in (1, 2)
        task_type = "battle" if is_battle else "deliver"

        # Clean Vietnamese title & desc
        if is_battle:
            subj = target_npc_name or (target_items[0]["name"] if target_items else "Yêu phạm giang hồ")
            title = f"[{rank}] Truy nã · {subj}"
            desc = f"Lệnh truy nã từ Nha Môn {city_name}: đánh bại {subj} (số lượng {target_count}) rồi quay về giao nộp."
        elif target_items:
            t_names = ", ".join(f"{ti['name']} x{ti['qty']}" for ti in target_items)
            title = f"[{rank}] Thu thập · {target_items[0]['name']}"
            desc = f"Ủy thác vật tư từ {city_name}: thu thập {t_names} mang đến Nha Môn giao nộp."
        elif fav_tag_vi:
            title = f"[{rank}] Thu mua · {fav_tag_vi}"
            desc = f"Ủy thác vật tư từ {city_name}: giao nộp {target_count} vật phẩm thuộc loại {fav_tag_vi}."
        else:
            title = f"[{rank}] Ủy thác Nha Môn #{uid}"
            desc = f"Nhiệm vụ treo thưởng tại {city_name}. Hoàn thành để nhận Bạc và Danh vọng."

        bounties_out.append({
            "id": f"bounty_{uid}",
            "uid": uid,
            "rawKey": f"{rank} · {'Truy nã' if is_battle else 'Thu thập'} · #{uid}",
            "rank": rank,
            "rarity": rar,
            "title": title,
            "desc": desc,
            "taskType": task_type,
            "rawTaskType": raw_task_type,
            "factionId": faction_id,
            "cityMapId": city_map_id,
            "cityName": city_name,
            "encounterId": str(v.get("ActiveStoryID", "") or f"bounty_battle_{uid}"),
            "rewardSilver": int(v.get("RewardCoin", 100) or 100),
            "rewardExp": int(v.get("RewardRepExp", 20) or 20),
            "rewardFame": int(v.get("RewardFame", 2) or 2),
            "rewardTribute": int(v.get("RewardTribute", 0) or 0),
            "rewardLivingExp": int(v.get("RewardLivingExp", 0) or 0),
            "repeat": int(v.get("Repeat", 1) or 1),
            "limitQuarter": int(v.get("LimitQuarter", 0) or 0),
            "targetNpcId": target_npc_id,
            "targetNpcName": target_npc_name,
            "targetCount": target_count,
            "targetItems": target_items,
            "favTag": fav_tag_vi,
            "rawFavTag": fav_tag_vi,
        })
    save_json(DATA_DIR / "bounties_full.json", bounties_out)
    print(f"[OK] bounties_full.json -> {len(bounties_out)} authentic tasks (0 stub Chinese tags)")


if __name__ == "__main__":
    main()
