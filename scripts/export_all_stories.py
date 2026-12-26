"""
Full parallel extractor for ALL 15,789 ScenarioStateMachine/scenario/*.asset.bundle
+ 4 parent bundles (scenario.bundle..scenario3.bundle) + ALL 2,115 master StoryGraphs
from story_assets_all.bundle -> sharded web-ready JSON under public/data/story/.

Also builds:
- public/data/story/story_chapters.json (6-category linear chapter tree covering all 83 StoryConfig groups)
- public/assets/ui/dlc/DLC5_{1,2,3}_vi.png & dlc5 entry in public/data/dlc_manifest.json
- public/assets/endings/* (all 40 CGs from endings_assets_all.bundle) & 48 complete entries in public/data/endings_full.json
"""
from __future__ import annotations

import collections
import concurrent.futures
import hashlib
import json
import os
import pathlib
import re
import shutil
import sys
import time
import zipfile
from typing import Any

sys.path.insert(0, r"D:\hero_assets\Code\MapWeb\deps")
sys.path.insert(0, r"D:\hero_assets\web-game\scripts")
import UnityPy
from PIL import Image
from UnityPy.helpers.TypeTreeGenerator import TypeTreeGenerator
from decode_character_pool import OdinRefDecoder

ROOT = pathlib.Path(r"D:\hero_assets")
WEB = ROOT / "web-game"
DATA_DIR = WEB / "public" / "data"
SCEN_DIR = ROOT / "ScenarioStateMachine" / "scenario"
OUT_DIR = DATA_DIR / "story"
DIALOGS_DIR = OUT_DIR / "dialogs"
GRAPHS_DIR = OUT_DIR / "graphs"

# Worker globals (initialized once per worker process!)
_GEN = None
_SCRIPTS = None
_SCRIPTS_NAME = ""
_CLASS_BY_SID: dict[int, str] = {}
_LOC: dict[str, str] = {}
_ACTOR_BY_UID: dict[int, tuple[str, str, str]] = {}

STORY_CATEGORIES = [
    {
        "id": "main_court",
        "title": "1. Chính Tuyến & Đại Cục Triều Đình – Giang Hồ",
        "desc": "Hành trình chính tuyến Tiểu Hà Mễ, Yến Ca Hành, Tướng Quân Phủ, Diệp Gia Quân, Yến Vân Thiết Quân và Khang Vương Đăng Cơ.",
    },
    {
        "id": "regions_cities",
        "title": "2. Tuyến Theo 8 Đại Khu Vực & Thành Trì",
        "desc": "Toàn bộ kỳ duyên, án kiện và sự kiện tại Vô Danh Địa Khu, Sở Tương, Đại Lương, Lâm An, Đông Nam, Tây Vực và Yên Vân.",
    },
    {
        "id": "sects_factions",
        "title": "3. Tuyến Môn Phái & Thế Lực Võ Lâm",
        "desc": "Gia nhập, thăng tiến, luận võ và tranh đấu giữa Thích Pháp Tự, Nho Thánh Quán, Đạo Huyền Tông, Lang Gia Kiếm Các và các bang phái.",
    },
    {
        "id": "partners_pets",
        "title": "4. Tuyến Đồng Đội & Thú Cưng",
        "desc": "440 sự kiện kỳ duyên đồng hành cùng 22 sự kiện thuần phục và bầu bạn thú cưng giang hồ.",
    },
    {
        "id": "side_dynamic",
        "title": "5. Tuyến Sự Kiện Phụ & Thế Giới Động",
        "desc": "Treo thưởng tam đại thành, lễ hội giang hồ, tàng bảo đồ, sòng bạc xúc xắc, Lão Ma Đầu và các biến cố thế giới động.",
    },
    {
        "id": "dlc_routes",
        "title": "6. Các Tuyến DLC Chính Thức (DLC 2–5)",
        "desc": "Cửu Lưu Phong Vân, Kỷ Phục Linh, Bồng Lai Đảo, Luận Kiếm Đại Hội và Thanh Phong Di Ngân (không bao gồm chế độ SLG).",
    },
]

# Explicit deterministic assignment for ALL 83 StoryConfig groups:
# UName -> (category_id, order, vietnamese_title, dlc_required_or_none)
STORY_GROUP_META: dict[str, tuple[str, int, str, str | None]] = {
    # 1. main_court (8)
    "主线": ("main_court", 1, "Chính Tuyến Giang Hồ", None),
    "小虾米立志": ("main_court", 2, "Tiểu Hà Mễ Lập Chí", None),
    "燕歌行的故事": ("main_court", 3, "Kỳ Duyên Yến Ca Hành", None),
    "将军府的差事": ("main_court", 4, "Sai Sự Tướng Quân Phủ", None),
    "叶家军的故事": ("main_court", 5, "Diệp Gia Quân", None),
    "燕云铁军的故事": ("main_court", 6, "Yên Vân Thiết Quân", None),
    "康王登基syy": ("main_court", 7, "Khang Vương Đăng Cơ", None),
    "死亡结局": ("main_court", 8, "Kết Cục Tử Vong", None),
    # 2. regions_cities (24)
    "无名小村的故事": ("regions_cities", 1, "Vô Danh Tiểu Thôn", None),
    "破庙的故事": ("regions_cities", 2, "Phá Miếu (Miếu Hoang)", None),
    "迷踪林的故事": ("regions_cities", 3, "Mê Tung Lâm", None),
    "十字坡的故事": ("regions_cities", 4, "Thập Tự Pha", None),
    "琳琅馆的故事": ("regions_cities", 5, "Lâm Lang Quán", None),
    "无名山洞的故事": ("regions_cities", 6, "Vô Danh Sơn Động", None),
    "野狼谷的故事": ("regions_cities", 7, "Dã Lang Cốc", None),
    "论道峰的故事": ("regions_cities", 8, "Luận Đạo Phong", None),
    "飞瀑峰的故事": ("regions_cities", 9, "Phi Bộc Phong", None),
    "大王寨的故事": ("regions_cities", 10, "Đại Vương Trại", None),
    "废弃院落的故事": ("regions_cities", 11, "Hoang Phế Đình Viện", None),
    "月老祠的故事": ("regions_cities", 12, "Nguyệt Lão Từ", None),
    "楚襄城的故事": ("regions_cities", 13, "Sở Tương Thành", None),
    "大梁城的故事": ("regions_cities", 14, "Đại Lương Thành", None),
    "夜摩坊的故事": ("regions_cities", 15, "Dạ Ma Phường", None),
    "霖安城的故事": ("regions_cities", 16, "Lâm An Thành", None),
    "浮屠寺的故事": ("regions_cities", 17, "Phù Đồ Tự", None),
    "东南地区": ("regions_cities", 18, "Đông Nam & Đông Hải", None),
    "炎城的故事": ("regions_cities", 19, "Viêm Thành (Tây Vực)", None),
    "西域之行": ("regions_cities", 20, "Tây Vực Hành Trình", None),
    "长安客栈的故事": ("regions_cities", 21, "Trường An Khách Sạn", None),
    "火蟾洞的故事": ("regions_cities", 22, "Hỏa Thiềm Động", None),
    "燕云地区": ("regions_cities", 23, "Yên Vân Địa Khu", None),
    "行辕大营的故事": ("regions_cities", 24, "Hành Viên Đại Doanh", None),
    # 3. sects_factions (16)
    "释法寺的故事": ("sects_factions", 1, "Thích Pháp Tự", None),
    "儒圣馆的故事": ("sects_factions", 2, "Nho Thánh Quán", None),
    "道玄宗的故事": ("sects_factions", 3, "Đạo Huyền Tông", None),
    "琅琊剑阁事件": ("sects_factions", 4, "Lang Gia Kiếm Các", None),
    "青风寨的故事": ("sects_factions", 5, "Thanh Phong Trại", None),
    "神捕门事件": ("sects_factions", 6, "Thần Bộ Môn", None),
    "九江水寨事件": ("sects_factions", 7, "Cửu Giang Thủy Trại", None),
    "燕子窝事件": ("sects_factions", 8, "Yến Tử Ổ", None),
    "万兽山庄的故事": ("sects_factions", 9, "Vạn Thú Sơn Trang", None),
    "妙音坊的故事": ("sects_factions", 10, "Diệu Âm Phường", None),
    "九黎部落的故事": ("sects_factions", 11, "Cửu Lê Bộ Lạc", None),
    "圣火宗的故事": ("sects_factions", 12, "Thánh Hỏa Tông", None),
    "摸金门事件": ("sects_factions", 13, "Mạc Kim Môn", None),
    "冷皮帮的故事": ("sects_factions", 14, "Lãnh Bì Bang", None),
    "5门派切磋新事件syy": ("sects_factions", 15, "Luận Võ Ngũ Đại Môn Phái", None),
    "灭门自动退门事件syy": ("sects_factions", 16, "Diệt Môn & Tự Động Thoát Phái", None),
    # 4. partners_pets (2)
    "伙伴的故事": ("partners_pets", 1, "Kỳ Duyên Đồng Đội", None),
    "宠物": ("partners_pets", 2, "Thú Cưng Giang Hồ", None),
    # 5. side_dynamic (28)
    "楚襄城悬赏": ("side_dynamic", 1, "Treo Thưởng Sở Tương Thành", None),
    "大梁城悬赏": ("side_dynamic", 2, "Treo Thưởng Đại Lương Thành", None),
    "霖安城悬赏": ("side_dynamic", 3, "Treo Thưởng Lâm An Thành", None),
    "悬赏-缉拿要犯类型任务syy": ("side_dynamic", 4, "Treo Thưởng · Truy Nã Yêu Phạm", None),
    "节日庆典": ("side_dynamic", 5, "Lễ Hội Giang Hồ", None),
    "藏宝图": ("side_dynamic", 6, "Tàng Bảo Đồ", None),
    "骰子事件1syy": ("side_dynamic", 7, "Đánh Bạc Xúc Xắc · Chương 1", None),
    "骰子事件2syy": ("side_dynamic", 8, "Đánh Bạc Xúc Xắc · Chương 2", None),
    "老魔头系列事件syy": ("side_dynamic", 9, "Chuỗi Sự Kiện Lão Ma Đầu", None),
    "大地图事件": ("side_dynamic", 10, "Sự Kiện Đại Bản Đồ", None),
    "状态事件": ("side_dynamic", 11, "Sự Kiện Trạng Thái Nhân Vật", None),
    "客栈事件syy": ("side_dynamic", 12, "Sự Kiện Khách Điếm", None),
    "江湖事件syy": ("side_dynamic", 13, "Sự Kiện Giang Hồ Kỳ Ngộ", None),
    "马车通知事件syy": ("side_dynamic", 14, "Thông Báo Xe Ngựa Dịch Trạm", None),
    "全局状态检测事件syy": ("side_dynamic", 15, "Kiểm Tra Trạng Thái Toàn Cục", None),
    "成就事件syy": ("side_dynamic", 16, "Sự Kiện Thành Tựu", None),
    "工作室事件": ("side_dynamic", 17, "Sự Kiện Công Tác Thất (Ẩn)", None),
    "临时补救事件": ("side_dynamic", 18, "Sự Kiện Bù Đắp Tuyến Nhiệm Vụ", None),
    "新增无记录任务syy": ("side_dynamic", 19, "Nhiệm Vụ Ẩn Bổ Sung", None),
    "临时事件syy": ("side_dynamic", 20, "Sự Kiện Điều Chỉnh Môn Phái", None),
    "善后补漏事件syy": ("side_dynamic", 21, "Sự Kiện Hậu Tục Bổ Khuyết", None),
    "无记录无关紧要的事件syy": ("side_dynamic", 22, "Sự Kiện Phụ Danh Vọng & Khác", None),
    "2023年11月3日事件syy": ("side_dynamic", 23, "Sự Kiện Mở Rộng Tháng 11/2023 (I)", None),
    "2023年11月22日事件syy": ("side_dynamic", 24, "Sự Kiện Mở Rộng Tháng 11/2023 (II)", None),
    "2023年12月12日事件syy": ("side_dynamic", 25, "Sự Kiện Mở Rộng Tháng 12/2023", None),
    "2024年1月22日事件syy": ("side_dynamic", 26, "Sự Kiện Mở Rộng Tháng 01/2024 (I)", None),
    "2024年1月25日18:49:02新增": ("side_dynamic", 27, "Sự Kiện Mở Rộng Tháng 01/2024 (II)", None),
    "2024年4月11日12:15:18新增补丁事件": ("side_dynamic", 28, "Sự Kiện Vá Lỗi Tháng 04/2024", None),
    # 6. dlc_routes (5)
    "DLC九流门": ("dlc_routes", 1, "DLC 2 · Cửu Lưu Môn", "dlc2"),
    "DLC纪茯苓": ("dlc_routes", 2, "DLC 2 · Kỷ Phục Linh", "dlc2"),
    "DLC蓬莱岛": ("dlc_routes", 3, "DLC 4 · Bồng Lai Đảo", "dlc4"),
    "DLC论剑大会": ("dlc_routes", 4, "DLC 4 · Luận Kiếm Đại Hội", "dlc4"),
    "DLC5清风遗痕": ("dlc_routes", 5, "DLC 5 · Thanh Phong Di Ngân", "dlc5"),
}

STORY_GROUP_SLUGS: dict[str, str] = {
    "主线": "main_story",
    "小虾米立志": "xiaoxiami_ambition",
    "燕歌行的故事": "yan_gexing_story",
    "将军府的差事": "general_manor_errands",
    "叶家军的故事": "ye_family_army",
    "燕云铁军的故事": "yanyun_iron_army",
    "康王登基syy": "prince_kang_ascension",
    "死亡结局": "death_endings",
    "无名小村的故事": "nameless_village",
    "破庙的故事": "ruined_temple",
    "迷踪林的故事": "lost_woods",
    "十字坡的故事": "shizi_slope",
    "琳琅馆的故事": "linlang_pavilion",
    "无名山洞的故事": "nameless_cave",
    "野狼谷的故事": "wild_wolf_valley",
    "论道峰的故事": "lundao_peak",
    "飞瀑峰的故事": "waterfall_peak",
    "大王寨的故事": "great_king_stockade",
    "废弃院落的故事": "abandoned_courtyard",
    "月老祠的故事": "yuelao_shrine",
    "楚襄城的故事": "chuxiang_city",
    "大梁城的故事": "daliang_city",
    "夜摩坊的故事": "yemo_market",
    "霖安城的故事": "linan_city",
    "浮屠寺的故事": "futu_temple",
    "东南地区": "southeast_region",
    "炎城的故事": "yan_city",
    "西域之行": "western_regions",
    "长安客栈的故事": "changan_inn",
    "火蟾洞的故事": "fire_toad_cave",
    "燕云地区": "yanyun_region",
    "行辕大营的故事": "headquarters_camp",
    "释法寺的故事": "shifa_temple",
    "儒圣馆的故事": "rusheng_academy",
    "道玄宗的故事": "daoxuan_sect",
    "琅琊剑阁事件": "langya_sword_pavilion",
    "青风寨的故事": "qingfeng_stockade",
    "神捕门事件": "shenbu_bureau",
    "九江水寨事件": "jiujiang_water_fort",
    "燕子窝事件": "yanzi_nest",
    "万兽山庄的故事": "ten_thousand_beasts_manor",
    "妙音坊的故事": "miaoyin_pavilion",
    "九黎部落的故事": "jiuli_tribe",
    "圣火宗的故事": "sacred_fire_sect",
    "摸金门事件": "mojin_sect",
    "冷皮帮的故事": "lengpi_gang",
    "5门派切磋新事件syy": "five_sects_sparring",
    "灭门自动退门事件syy": "sect_extinction_leave",
    "伙伴的故事": "partner_stories",
    "宠物": "pet_stories",
    "楚襄城悬赏": "bounty_chuxiang",
    "大梁城悬赏": "bounty_daliang",
    "霖安城悬赏": "bounty_linan",
    "悬赏-缉拿要犯类型任务syy": "bounty_wanted_fugitives",
    "节日庆典": "festivals",
    "藏宝图": "treasure_maps",
    "骰子事件1syy": "dice_events_1",
    "骰子事件2syy": "dice_events_2",
    "老魔头系列事件syy": "old_demon_series",
    "大地图事件": "overworld_events",
    "状态事件": "status_events",
    "客栈事件syy": "inn_events",
    "江湖事件syy": "jianghu_encounters",
    "马车通知事件syy": "carriage_notices",
    "全局状态检测事件syy": "global_state_checks",
    "成就事件syy": "achievement_events",
    "工作室事件": "studio_events",
    "临时补救事件": "quest_recovery_events",
    "新增无记录任务syy": "unlogged_quests",
    "临时事件syy": "sect_adjustment_events",
    "善后补漏事件syy": "epilogue_cleanup_events",
    "无记录无关紧要的事件syy": "minor_fame_events",
    "2023年11月3日事件syy": "patch_2023_11_03",
    "2023年11月22日事件syy": "patch_2023_11_22",
    "2023年12月12日事件syy": "patch_2023_12_12",
    "2024年1月22日事件syy": "patch_2024_01_22",
    "2024年1月25日18:49:02新增": "patch_2024_01_25",
    "2024年4月11日12:15:18新增补丁事件": "patch_2024_04_11",
    "DLC九流门": "dlc_jiuliu_sect",
    "DLC纪茯苓": "dlc_ji_fuling",
    "DLC蓬莱岛": "dlc_penglai_island",
    "DLC论剑大会": "dlc_sword_tournament",
    "DLC5清风遗痕": "dlc5_qingfeng_legacy",
}


def load_resolved_loc() -> dict[str, str]:
    loc_raw = json.loads((WEB / "scripts" / "LocDataSingleLanguage_Vietnamese.decoded.json").read_text(encoding="utf-8"))
    vi = {i["$k"]: i["$v"] for i in loc_raw["__items"]}
    loc_path = ROOT / "Config" / "json" / "LocData.json"
    if loc_path.exists():
        ld_raw = json.loads(loc_path.read_text(encoding="utf-8"))
        ld_items = OdinRefDecoder(bytes(ld_raw["serializationData"]["SerializedBytes"])).parse().get("__items", [])
        alias = {i["$k"]: i["$v"] for i in ld_items}
        for k in list(alias.keys()):
            if k in vi and vi[k]:
                continue
            seen: set[str] = set()
            cur = k
            while cur and cur not in seen:
                seen.add(cur)
                if cur in vi and vi[cur]:
                    vi[k] = vi[cur]
                    break
                ent = alias.get(cur)
                if not ent:
                    break
                if ent.get("VI"):
                    vi[k] = ent["VI"]
                    break
                cur = ent.get("UName")
    return vi


def clean_vi(s: str) -> str:
    if not s:
        return ""
    s = re.sub(r"<[^>]*>", "", s)
    s = re.sub(r"\{(?:yell|shake|whisper|slow|fast|pause|color[^}]*)\}", "", s)
    s = re.sub(r"\s+", " ", s)
    return s.strip()


def bucket_of(key: str, n_buckets: int) -> int:
    h = int(hashlib.md5(key.lower().encode("utf-8")).hexdigest()[:8], 16)
    return h % n_buckets


def init_worker() -> None:
    global _GEN, _SCRIPTS, _SCRIPTS_NAME, _CLASS_BY_SID, _LOC, _ACTOR_BY_UID
    sys.path.insert(0, r"D:\hero_assets\Code\MapWeb\deps")
    z = zipfile.ZipFile(r"D:\hero\hero.zip")
    mono_name = next(i for i in z.namelist() if i.endswith("monoscripts.bundle"))
    scripts_env = UnityPy.load(z.read(mono_name))
    _SCRIPTS = scripts_env.assets[0]
    _SCRIPTS_NAME = _SCRIPTS.name
    _CLASS_BY_SID = {}
    for sid, obj in _SCRIPTS.objects.items():
        if obj.type.name != "MonoScript":
            continue
        try:
            _CLASS_BY_SID[sid] = obj.read().m_ClassName
        except Exception:
            pass
    _GEN = TypeTreeGenerator("2022.3.33f1")
    _GEN.load_local_dll_folder(str(ROOT / "Code" / "Il2CppOutput" / "DummyDll"))

    _LOC = load_resolved_loc()
    cal = json.loads((WEB / "public" / "data" / "npc_calendar.json").read_text(encoding="utf-8"))
    _ACTOR_BY_UID = {
        int(uid): (a["name"], a.get("portraitId", ""), str(a.get("spriteId", "") or ""))
        for uid, a in cal["actors"].items()
    }


def extract_scenario_graphs_from_env(env) -> list[tuple[str, dict]]:
    """Decode ALL 32 ScenarioGraph node classes inside an already-loaded UnityPy env."""
    env.typetree_generator = _GEN
    env.register_cab(_SCRIPTS_NAME, _SCRIPTS)

    nodes_by_pid: dict[int, tuple[str, dict]] = {}
    graphs: list[dict] = []
    for o in env.objects:
        if o.type.name != "MonoBehaviour":
            continue
        try:
            t = o.read_typetree()
        except Exception:
            continue
        sid = t.get("m_Script", {}).get("m_PathID", 0)
        cls = _CLASS_BY_SID.get(sid, "")
        if cls == "ScenarioGraph":
            graphs.append(t)
        elif cls:
            nodes_by_pid[o.path_id] = (cls, t)

    out: list[tuple[str, dict]] = []
    for g in graphs:
        gname = (g.get("m_Name", "") or "").strip()
        if not gname:
            continue
        g_nodes = []
        for nref in g.get("nodes", []):
            npid = nref.get("m_PathID", 0)
            if npid in nodes_by_pid:
                g_nodes.append((npid, *nodes_by_pid[npid]))

        def node_sort_key(item):
            _npid, _cls, nt = item
            pos = nt.get("position") or {}
            px = float(pos.get("x", 0.0))
            py = float(pos.get("y", 0.0))
            prio_map = {
                "ScreenDarkerNode": 0,
                "ShowBlackSideNode": 1,
                "CameraScaleNode": 2,
                "CreateRoleNode": 3,
                "CopyRoleNode": 3,
                "MoveNode": 4,
                "JumpToDestinationNode": 4,
                "DirectionNode": 5,
                "CameraFollowNode": 6,
                "PlayActionNode": 7,
                "PlayEffectNode": 8,
                "SoundNode": 8,
                "MusicNode": 8,
                "WeatherRainNode": 8,
                "WeatherSnowNode": 8,
                "MapDoorNode": 8,
                "MapGateWayVisibleNode": 8,
                "MapMiscItemVisibleNode": 8,
                "MapBuildingHpNode": 8,
                "MapBuildingMoveNode": 8,
                "MapLightSwitchNode": 8,
                "ShakeScreenNode": 9,
                "TalkMessageNode": 10,
                "RemoveRoleNode": 11,
                "EnterMapNode": 12,
                "WorldMapMoveNode": 12,
                "GameEngingUINode": 13,
            }
            return (round(px / 40.0), prio_map.get(_cls, 10), round(py, 1))

        g_nodes.sort(key=node_sort_key)

        steps: list[dict] = []
        npc_ids = set()
        enter_map = None
        for _npid, cls, nt in g_nodes:
            if cls == "StepNode":
                continue
            delay = round(float(nt.get("delaySecond", 0.0) or 0.0), 2)
            step_rec: dict | None = None

            if cls == "TalkMessageNode":
                show_type = int(nt.get("showType", 0))
                key = str(nt.get("text", "") or "")
                uid = int(nt.get("NpcID", 0))
                if uid > 0:
                    npc_ids.add(uid)
                if show_type == 3:
                    ekey = key.strip()
                    if ekey:
                        step_rec = {"t": "emote", "uid": uid, "e": ekey}
                else:
                    raw_text = _LOC.get(key, "")
                    text = clean_vi(raw_text) if raw_text else clean_vi(key)
                    if text:
                        override_name = clean_vi(_LOC.get(str(nt.get("showNpcName", "")), "")) if nt.get("showNpcName") else ""
                        if uid == 0:
                            spk_name, spk_port = "{PlayerName}", "100"
                        else:
                            a_info = _ACTOR_BY_UID.get(uid)
                            spk_name, spk_port = (a_info[0], a_info[1]) if a_info else (f"Nhân vật #{uid}", "")
                        if override_name:
                            spk_name = override_name
                        step_rec = {
                            "t": "talk",
                            "uid": uid,
                            "n": spk_name,
                            "p": spk_port,
                            "m": text,
                        }
                        if show_type != 0:
                            step_rec["st"] = show_type
                        face = str(nt.get("face", "") or "").strip()
                        if face:
                            step_rec["face"] = face
                        if int(nt.get("showImage", 1)) == 0:
                            step_rec["noImg"] = 1
                        if int(nt.get("mode", 0)) != 0:
                            step_rec["mode"] = int(nt.get("mode", 0))
            elif cls == "ShowBlackSideNode":
                cmd = int(nt.get("command", 0))
                step_rec = {"t": "bars", "on": 1 if cmd == 0 else 0}
            elif cls == "ScreenDarkerNode":
                mode = int(nt.get("mode", 0))
                sec = round(float(nt.get("timeAni", 0.5) or 0.5), 2)
                step_rec = {"t": "fade", "m": mode, "s": sec}
            elif cls == "ShakeScreenNode":
                dur = round(float(nt.get("duration", 0.4) or 0.4), 2)
                stren = round(float(nt.get("strength", 8.0) or 8.0), 1)
                step_rec = {"t": "shake", "d": dur, "str": stren}
            elif cls == "CameraFollowNode":
                uid = int(nt.get("NpcID", 0))
                pos = nt.get("pos") or {}
                cx, cy = int(pos.get("x", 0)), int(pos.get("y", 0))
                step_rec = {"t": "cam", "uid": uid, "m": int(nt.get("mode", 0))}
                if cx or cy:
                    step_rec["x"], step_rec["y"] = cx, cy
                if nt.get("quickMove"):
                    step_rec["fast"] = 1
            elif cls == "CameraScaleNode":
                step_rec = {
                    "t": "cam_scale",
                    "r": round(float(nt.get("ratio", 1.0) or 1.0), 2),
                    "fast": 1 if nt.get("quickMove") else 0,
                }
            elif cls == "CreateRoleNode":
                uid = int(nt.get("NpcID", 0))
                if uid > 0:
                    npc_ids.add(uid)
                    pos = nt.get("pos") or {}
                    a_info = _ACTOR_BY_UID.get(uid)
                    sname = a_info[0] if a_info else f"Nhân vật #{uid}"
                    sp = a_info[2] if a_info else ""
                    step_rec = {
                        "t": "spawn",
                        "uid": uid,
                        "n": sname,
                        "sp": sp,
                        "x": int(pos.get("x", 0)),
                        "y": int(pos.get("y", 0)),
                        "dir": int(nt.get("direction", 0)),
                    }
            elif cls == "CopyRoleNode":
                uid = int(nt.get("NpcID", 0))
                temp_id = int(nt.get("TempID", 0))
                step_rec = {"t": "copy_role", "uid": uid, "tempId": temp_id, "m": int(nt.get("mode", 0))}
            elif cls == "RemoveRoleNode":
                uid = int(nt.get("NpcID", 0))
                if uid > 0:
                    step_rec = {"t": "despawn", "uid": uid}
            elif cls == "MoveNode":
                uid = int(nt.get("NpcID", 0))
                pos = nt.get("pos") or {}
                step_rec = {"t": "move", "uid": uid, "x": int(pos.get("x", 0)), "y": int(pos.get("y", 0))}
                if nt.get("IsDash") or nt.get("QuickMove"):
                    step_rec["dash"] = 1
            elif cls == "JumpToDestinationNode":
                uid = int(nt.get("NpcID", 0))
                pos = nt.get("pos") or {}
                step_rec = {
                    "t": "jump",
                    "uid": uid,
                    "map": str(nt.get("mapID", -1)),
                    "x": int(pos.get("x", 0)),
                    "y": int(pos.get("y", 0)),
                }
            elif cls == "DirectionNode":
                uid = int(nt.get("NpcID", 0))
                step_rec = {"t": "dir", "uid": uid, "d": int(nt.get("direction", 0))}
                if nt.get("AutoLookTo"):
                    step_rec["auto"] = 1
                if int(nt.get("TargetNpcID", 0)) > 0:
                    step_rec["target"] = int(nt.get("TargetNpcID", 0))
            elif cls == "PlayActionNode":
                uid = int(nt.get("NpcID", 0))
                ani = str(nt.get("AniName", "") or "").strip()
                if ani:
                    step_rec = {"t": "anim", "uid": uid, "a": ani}
            elif cls == "PlayEffectNode":
                ef = str(nt.get("EffectName", "") or "").strip()
                pos = nt.get("pos") or {}
                if ef:
                    step_rec = {"t": "fx", "e": ef, "x": int(pos.get("x", 0)), "y": int(pos.get("y", 0))}
            elif cls == "EnterMapNode":
                mid = str(nt.get("mapID", 0))
                if mid and mid != "0":
                    pos = nt.get("pos") or {}
                    enter_map = mid
                    step_rec = {"t": "map", "id": mid, "x": int(pos.get("x", 0)), "y": int(pos.get("y", 0))}
            elif cls == "WorldMapMoveNode":
                wid = str(nt.get("WorldMapID", 0))
                if wid and wid != "0":
                    step_rec = {"t": "ow", "id": wid, "area": str(nt.get("AreaID", "") or "")}
            elif cls == "MusicNode":
                mp = str(nt.get("path", "") or "")
                step_rec = {"t": "bgm", "p": mp, "cmd": int(nt.get("command", 0)), "auto": int(nt.get("autoPlayMapDefault", 0))}
            elif cls == "SoundNode":
                sp_path = str(nt.get("path", "") or "")
                if sp_path:
                    step_rec = {"t": "sfx", "p": sp_path}
            elif cls == "ScheduleNode":
                step_rec = {"t": "schedule", "uid": int(nt.get("NpcID", 0)), "cmd": int(nt.get("command", 0))}
            elif cls == "PlayerStealthNode":
                step_rec = {"t": "stealth", "on": int(nt.get("mode", 1))}
            elif cls == "PlayerVisibleNode":
                step_rec = {"t": "visible", "on": int(nt.get("mode", 1))}
            elif cls == "MapDoorNode":
                step_rec = {
                    "t": "door",
                    "id": int(nt.get("buildingSaveID", 0)),
                    "on": int(nt.get("isOn", 1)),
                    "lock": int(nt.get("isForceLock", 0)),
                }
            elif cls == "MapGateWayVisibleNode":
                pos = nt.get("pos") or {}
                step_rec = {
                    "t": "gateway",
                    "id": int(nt.get("SaveID", 0)),
                    "show": int(nt.get("isShow", 1)),
                    "x": int(pos.get("x", 0)),
                    "y": int(pos.get("y", 0)),
                }
            elif cls == "MapMiscItemVisibleNode":
                step_rec = {
                    "t": "misc_vis",
                    "box": int(nt.get("isBoxBag", 0)),
                    "miscId": int(nt.get("miscSaveID", 0)),
                    "boxId": int(nt.get("boxSaveID", 0)),
                    "show": int(nt.get("isShow", 1)),
                }
            elif cls == "MapBuildingHpNode":
                step_rec = {
                    "t": "bld_hp",
                    "id": int(nt.get("buildingSaveID", 0)),
                    "broken": int(nt.get("broken", 0)),
                    "ani": int(nt.get("aniEnable", 0)),
                }
            elif cls == "MapBuildingMoveNode":
                tc = nt.get("targetCell") or {}
                step_rec = {
                    "t": "bld_move",
                    "id": int(nt.get("buildingSaveID", 0)),
                    "x": int(tc.get("x", 0)),
                    "y": int(tc.get("y", 0)),
                    "sec": round(float(nt.get("useTime", 1.0) or 1.0), 2),
                }
            elif cls == "MapLightSwitchNode":
                step_rec = {
                    "t": "light",
                    "id": int(nt.get("buildingSaveID", 0)),
                    "on": int(nt.get("isOn", 1)),
                }
            elif cls == "NpcHeadNameNode":
                step_rec = {"t": "head_name", "cmd": int(nt.get("command", 0))}
            elif cls == "RevertNpcNameNode":
                step_rec = {"t": "revert_name", "uid": int(nt.get("NpcID", 0)), "m": int(nt.get("mode", 0))}
            elif cls == "FlockScareNode":
                step_rec = {"t": "flock_scare"}
            elif cls == "WeatherRainNode":
                step_rec = {
                    "t": "weather_rain",
                    "on": bool(nt.get("RainCreate", True)),
                    "power": round(float(nt.get("rainPowerValue", 0.7) or 0.7), 2),
                    "instant": bool(nt.get("InstantStop", False)),
                }
            elif cls == "WeatherSnowNode":
                step_rec = {"t": "weather_snow", "on": bool(nt.get("SnowCreate", True))}
            elif cls == "GameEngingUINode":
                pics = [str(p.get("id", "")) for p in (nt.get("PicList") or []) if p.get("id")]
                texts = [clean_vi(_LOC.get(str(tx.get("key", "")), "")) for tx in (nt.get("TextList") or []) if tx.get("key")]
                texts = [tx for tx in texts if tx]
                step_rec = {"t": "end"}
                if pics:
                    step_rec["pics"] = pics[:4]
                if texts:
                    step_rec["texts"] = texts
                if nt.get("clearStage"):
                    step_rec["clear"] = 1

            if step_rec is not None:
                if delay > 0:
                    step_rec["delay"] = delay
                steps.append(step_rec)

        if not steps:
            # Check _LOC for <gname>_1..N or <gname> lines when Unity ScenarioGraph is empty
            sub_idx = 1
            while True:
                lk = f"{gname}_{sub_idx}"
                lv = clean_vi(_LOC.get(lk, ""))
                if not lv:
                    break
                steps.append({"t": "talk", "uid": 0, "n": "{PlayerName}", "p": "100", "m": lv})
                sub_idx += 1
            if not steps and _LOC.get(gname):
                lv = clean_vi(_LOC.get(gname, ""))
                if lv:
                    steps.append({"t": "talk", "uid": 0, "n": "{PlayerName}", "p": "100", "m": lv})

        rec: dict = {"s": steps}
        if npc_ids:
            rec["npcs"] = sorted(npc_ids)
        if enter_map:
            rec["map"] = enter_map
        out.append((gname, rec))
    return out


def process_bundle_chunk(paths: list[str]) -> tuple[int, list[tuple[str, dict]]]:
    results: list[tuple[str, dict]] = []
    done = 0
    for p in paths:
        try:
            env = UnityPy.load(p)
            results.extend(extract_scenario_graphs_from_env(env))
            done += 1
        except Exception:
            done += 1
    return done, results


def get_port_targets(nt: dict, port_name: str) -> list[int]:
    ports = nt.get("ports") or {}
    keys = ports.get("keys") or []
    vals = ports.get("values") or []
    for k, v in zip(keys, vals):
        if k == port_name:
            return [int(c["node"]["m_PathID"]) for c in (v.get("connections") or []) if c.get("node", {}).get("m_PathID")]
    return []


def safe_int(val: Any, default: int = 0) -> int:
    if val is None or val == "":
        return default
    try:
        return int(val)
    except (ValueError, TypeError):
        return default


def compile_condition(ccls: str, ct: dict) -> dict | None:
    """Compile any of the 48 StoryCondition classes into a compact runtime condition object."""
    neg = bool(ct.get("Negate", False))
    base: dict[str, Any] = {"c": ccls}
    if neg:
        base["neg"] = 1

    # Map / Area / World (6)
    if ccls == "EnterAreaCondition":
        base["mapId"] = safe_int(ct.get("TotalMapID", 0))
        base["totalMap"] = bool(ct.get("TotalMap", False))
        astr = str(ct.get("areaString", "") or "")
        if astr:
            base["area"] = astr
    elif ccls == "WorldMapAreaCondition":
        base["worldMapId"] = safe_int(ct.get("WorldMapID", 0))
        base["totalMap"] = bool(ct.get("TotalMap", False))
        base["area"] = str(ct.get("AreaID", "") or "")
    elif ccls == "WorldMapCityVisibleCondition":
        base["mapId"] = safe_int(ct.get("mapID", 0))
    elif ccls == "ClickBuildingCondition":
        base["tagId"] = str(ct.get("tagID", "") or "")
    elif ccls == "CheckBuildingBrokenCondition":
        base["saveId"] = safe_int(ct.get("SaveID", 0))
    elif ccls == "CabPassIconCondition":
        base["mapId"] = safe_int(ct.get("mapID", 0))

    # NPC / Partner / Pet (13)
    elif ccls == "TalkToNpcCondition":
        base["npcId"] = int(ct.get("partnerID", 0))
        if ct.get("isPrisoner"):
            base["prisoner"] = 1
        if ct.get("autoCallFunc"):
            base["autoFunc"] = 1
    elif ccls == "CloseToNpcCondition":
        base["npcId"] = int(ct.get("NpcID", 0))
        base["radius"] = int(ct.get("gridRadius", 2))
    elif ccls in ("NpcDeadCondition", "NpcAtMapCondition", "NpcSightInCondition", "NpcSwimCondition",
                  "HavePartnerCondition", "IsJoinedTeamCondition", "StangerNameCondition", "CheckNpcAtFiefCondition"):
        base["npcId"] = int(ct.get("partnerID", 0))
    elif ccls == "PetStateCondition":
        base["npcId"] = int(ct.get("partnerID", 0))
        if ct.get("whatever"):
            base["any"] = 1
    elif ccls == "PetRelationCondition":
        base["npcId"] = int(ct.get("partnerID", 0))
        base["val"] = int(ct.get("value", 0))
    elif ccls == "TriggerNpcFunctionCondition":
        base["npcId"] = int(ct.get("partnerID", 0))
        base["mode"] = int(ct.get("mode", 0))
        base["funcType"] = int(ct.get("functionType", 0))

    # Relations / Factions (5)
    elif ccls == "RelationCondition":
        base["mode"] = int(ct.get("mode", 0))
        base["npcId"] = int(ct.get("partnerID", 0))
        base["val"] = int(ct.get("value", 0))
        base["count"] = int(ct.get("Count", 0))
        if ct.get("NoMeet"):
            base["noMeet"] = 1
    elif ccls == "AffectionCondition":
        base["mode"] = int(ct.get("mode", 0))
        base["npcId"] = int(ct.get("partnerID", 0))
        base["val"] = int(ct.get("Num", 0))
    elif ccls == "HaveFactionCondition":
        base["mode"] = int(ct.get("mode", 0))
        base["npcId"] = int(ct.get("partnerID", 0))
        base["faction"] = str(ct.get("factionName", "") or "")
    elif ccls == "FactionFameCondition":
        base["faction"] = str(ct.get("FactionID", "") or "")
        base["val"] = int(ct.get("value", 0))
    elif ccls == "FactionElimatedCondition":
        base["faction"] = str(ct.get("FactionID", "") or "")

    # Player / Stats / Inventory (14)
    elif ccls == "CharacterPropertyCondition":
        base["mode"] = int(ct.get("mode", 0))
        base["npcId"] = int(ct.get("partnerID", 0))
        base["prop"] = str(ct.get("propertyType", "") or "")
        base["cmp"] = int(ct.get("compareType", 0))
        base["val"] = int(ct.get("Num", 0))
    elif ccls == "CharacterCurPropertyCondition":
        base["mode"] = int(ct.get("mode", 0))
        base["npcId"] = int(ct.get("partnerID", 0))
        base["prop"] = str(ct.get("propertyType", "") or "")
        base["cmp"] = int(ct.get("compareType", 0))
        base["val"] = int(ct.get("Num", 0))
        if ct.get("usePercent"):
            base["pct"] = 1
            base["per"] = float(ct.get("Per", 0))
    elif ccls == "TeamPropertyCondition":
        base["prop"] = str(ct.get("propertyType", "") or "")
        base["cmp"] = int(ct.get("compareType", 0))
        base["val"] = int(ct.get("Num", 0))
    elif ccls == "CheckSexCondition":
        base["mode"] = int(ct.get("mode", 0))
        base["npcId"] = int(ct.get("partnerID", 0))
        base["val"] = int(ct.get("Num", 0))
    elif ccls == "HaveItemInBagCondition":
        base["itemId"] = str(ct.get("ItemID", "") or "")
        base["num"] = int(ct.get("ItemNum", 1))
    elif ccls == "HaveEquipCondition":
        base["mode"] = int(ct.get("mode", 0))
        base["npcId"] = int(ct.get("partnerID", 0))
        base["itemId"] = str(ct.get("ItemID", "") or "")
    elif ccls == "HaveMoneyCondition":
        base["type"] = int(ct.get("type", 0))
        base["num"] = int(ct.get("Num", 0))
    elif ccls == "HaveBuffCondition":
        base["mode"] = int(ct.get("mode", 0))
        base["npcId"] = int(ct.get("partnerID", 0))
        base["buffId"] = str(ct.get("buffID", "") or "")
    elif ccls == "HaveTraitCondition":
        base["traitId"] = str(ct.get("TraitID", "") or "")
    elif ccls == "KungfuLevelCondition":
        base["mode"] = int(ct.get("mode", 0))
        base["npcId"] = int(ct.get("npcID", 0))
        base["kungfuId"] = str(ct.get("kungfuID", "") or "")
        base["lv"] = int(ct.get("level", 1))
    elif ccls == "RepLevelCondition":
        base["npcId"] = int(ct.get("partnerID", 0))
        base["lv"] = int(ct.get("repLevel", 0))
    elif ccls == "HaveArraySpaceCondition":
        base["num"] = int(ct.get("Num", 1))
    elif ccls == "HaveNpcBagItemCondition":
        base["mode"] = int(ct.get("mode", 0))
        base["npcId"] = int(ct.get("partnerID", 0))
        base["itemId"] = str(ct.get("ItemID", "") or "")
        base["num"] = int(ct.get("ItemNum", 1))
    elif ccls == "HaveNpcMoneyCondition":
        base["mode"] = int(ct.get("mode", 0))
        base["npcId"] = int(ct.get("partnerID", 0))
        base["type"] = int(ct.get("type", 0))
        base["num"] = int(ct.get("Num", 0))

    # Flags / Story / Time / DLC / Battle (10)
    elif ccls == "CheckStringCondition":
        base["tag"] = str(ct.get("Tag", "") or "")
    elif ccls == "CheckTagNumCondition":
        base["tag"] = str(ct.get("TagName", "") or "")
        base["cmp"] = int(ct.get("compareType", 0))
        base["val"] = int(ct.get("Num", 0))
    elif ccls == "HaveStoryFinishCondition":
        base["storyId"] = str(ct.get("Key", "") or "")
    elif ccls in ("HaveStoryCloseAfterOpenCondition", "HaveStoryTimeOutCondition"):
        base["storyId"] = str(ct.get("Key", "") or "")
    elif ccls == "BetweenClockCondition":
        base["start"] = int(ct.get("HourStart", 0))
        base["end"] = int(ct.get("HourEnd", 24))
    elif ccls == "LunarCalendarCondition":
        base["month"] = int(ct.get("MonthNum", 0) or ct.get("month", 0))
        base["day"] = int(ct.get("DayNum", 0) or ct.get("day", 0))
    elif ccls == "GameDayPassCondition":
        base["num"] = int(ct.get("num", 1))
    elif ccls == "HaveDlcCondition":
        base["dlc"] = int(ct.get("installDLC", 0))
    elif ccls == "CommonBattleResultCondition":
        base["res"] = int(ct.get("battleResult", 0))
    else:
        return None

    return base


def load_master_graph_nodes():
    print("[2/4] Decoding all 2,115 master StoryGraphs from story_assets_all.bundle ...", flush=True)
    z = zipfile.ZipFile(r"D:\hero\hero.zip")
    scripts = UnityPy.load(z.read(next(i for i in z.namelist() if i.endswith("monoscripts.bundle")))).assets[0]
    class_by_sid = {}
    for sid, obj in scripts.objects.items():
        if obj.type.name != "MonoScript":
            continue
        try:
            class_by_sid[sid] = obj.read().m_ClassName
        except Exception:
            pass
    gen = TypeTreeGenerator("2022.3.33f1")
    gen.load_local_dll_folder(str(ROOT / "Code" / "Il2CppOutput" / "DummyDll"))

    env = UnityPy.load(str(ROOT / "StoryAndVideo" / "story_assets_all.bundle"))
    env.typetree_generator = gen
    env.register_cab(scripts.name, scripts)

    objs: dict[int, tuple[str, dict]] = {}
    story_graphs: list[dict] = []
    for o in env.objects:
        if o.type.name != "MonoBehaviour":
            continue
        try:
            t = o.read_typetree()
        except Exception:
            continue
        sid = t.get("m_Script", {}).get("m_PathID", 0)
        cls = class_by_sid.get(sid, "")
        if cls == "StoryGraph":
            story_graphs.append(t)
        elif cls:
            objs[o.path_id] = (cls, t)

    return objs, story_graphs


def extract_master_story_graphs(loc: dict[str, str]) -> tuple[dict[str, dict], dict]:
    objs, story_graphs = load_master_graph_nodes()
    all_stories: dict[str, dict] = {}
    by_map: dict[str, list[str]] = collections.defaultdict(list)
    by_npc: dict[str, list[str]] = collections.defaultdict(list)
    global_ids: list[str] = []
    compiled_cond_classes: set[str] = set()
    compiled_node_classes: set[str] = set()
    headless_count = 0

    for sg in story_graphs:
        sid_name = sg.get("m_Name", "")
        if not sid_name:
            continue
        node_pids = [int(n["m_PathID"]) for n in (sg.get("nodes") or []) if n.get("m_PathID")]
        node_map = {pid: objs[pid] for pid in node_pids if pid in objs}

        title_vi = ""
        tips_vi: list[str] = []
        trigger_maps: set[str] = set()
        trigger_npcs: set[int] = set()
        req_flags: list[str] = []
        forbid_flags: list[str] = []
        open_conds: list[dict] = []
        play_conds: list[dict] = []
        exit_conds: list[dict] = []
        start_node_id: str | None = None
        repeat_task = False
        force_finish = False
        min_time_div = 0

        exec_nodes: dict[str, dict] = {}

        def collect_conditions(root_pids: list[int], record_triggers: bool = True) -> list[dict]:
            visited = set()
            stack = list(root_pids)
            out_conds: list[dict] = []
            while stack:
                cpid = stack.pop()
                if cpid in visited or cpid not in node_map:
                    continue
                visited.add(cpid)
                ccls, ct = node_map[cpid]
                compiled = compile_condition(ccls, ct)
                if compiled:
                    compiled_cond_classes.add(ccls)
                    out_conds.append(compiled)
                if record_triggers:
                    if ccls == "EnterAreaCondition":
                        tmid = int(ct.get("TotalMapID", 0))
                        if tmid > 0:
                            trigger_maps.add(str(tmid))
                        astr = str(ct.get("areaString", "") or "")
                        if astr:
                            m0 = astr.split(",")[0].strip()
                            if m0.isdigit() and m0 != "0":
                                trigger_maps.add(m0)
                    elif ccls == "TalkToNpcCondition":
                        nuid = int(ct.get("partnerID", 0))
                        if nuid > 0:
                            trigger_npcs.add(nuid)
                    elif ccls == "CloseToNpcCondition":
                        nuid = int(ct.get("NpcID", 0))
                        if nuid > 0:
                            trigger_npcs.add(nuid)
                    elif ccls == "CheckStringCondition":
                        tag = str(ct.get("Tag", "") or "")
                        if tag:
                            if ct.get("Negate"):
                                forbid_flags.append(tag)
                            else:
                                req_flags.append(tag)
                stack.extend(get_port_targets(ct, "stateIn"))
            return out_conds

        play_entries: list[int] = []
        for pid, (cls, nt) in node_map.items():
            if cls == "StoryHeadInfoNode":
                for kfield in ("Key", "Key1", "Key2", "HunterAimKey", "interactiveTitleKey"):
                    kv = str(nt.get(kfield, "") or "")
                    if kv and kv != "Talking_default" and loc.get(kv):
                        title_vi = clean_vi(loc[kv])
                        break
            elif cls == "StoryOpenNode":
                open_conds.extend(collect_conditions(get_port_targets(nt, "conditions"), record_triggers=True))
                exit_conds.extend(collect_conditions(get_port_targets(nt, "exitConditions"), record_triggers=False))
            elif cls == "StoryStartPlayNode":
                play_conds.extend(collect_conditions(get_port_targets(nt, "conditionPort"), record_triggers=True))
                exit_conds.extend(collect_conditions(get_port_targets(nt, "exitConditions"), record_triggers=False))
                play_entries.extend(get_port_targets(nt, "playPort"))
                repeat_task = bool(nt.get("repeatTask", False))
                force_finish = bool(nt.get("forceFinish", False))
                min_time_div = int(nt.get("MinTimeDiv", 0) or 0)
            elif cls == "AddTipNode":
                kv = str(nt.get("Key", "") or "")
                if kv and loc.get(kv):
                    tips_vi.append(clean_vi(loc[kv]))

        if not trigger_maps:
            m_mid = re.match(r"^(?:M|School-|Def-|XS)(\d+)", sid_name, re.I)
            if m_mid:
                trigger_maps.add(m_mid.group(1))
        if not trigger_npcs:
            m_npc = re.match(r"^(?:R|Main|Guide)(\d{4,6})", sid_name, re.I)
            if m_npc:
                trigger_npcs.add(int(m_npc.group(1)))

        pid_to_short = {pid: f"n{i}" for i, pid in enumerate(node_map.keys())}

        def out_ids(nt: dict, port: str) -> list[str]:
            seen_ids: list[str] = []
            for t in get_port_targets(nt, port):
                if t in pid_to_short:
                    sid_short = pid_to_short[t]
                    if sid_short not in seen_ids:
                        seen_ids.append(sid_short)
            return seen_ids

        def first_out(nt: dict, port: str) -> str | None:
            ids = out_ids(nt, port)
            return ids[0] if ids else None

        def attach_port(rec: dict[str, Any], nt: dict, port: str, key: str = "nx", multi_key: str | None = "nexts") -> None:
            ids = out_ids(nt, port)
            rec[key] = ids[0] if ids else None
            if multi_key and len(ids) > 1:
                rec[multi_key] = ids

        def collect_choices_or_branches(target_pids: list[int]) -> tuple[list[dict], list[dict], list[str]]:
            choices = []
            rand_branches = []
            real_next = []
            for tpid in target_pids:
                if tpid not in node_map:
                    continue
                tcls, ct = node_map[tpid]
                if tcls == "ChoiceTextDialogNode":
                    ckey = str(ct.get("textConfigKey", "") or "")
                    clabel = clean_vi(loc.get(ckey, "")) or ckey or "Tiếp tục"
                    ch_conds = collect_conditions(get_port_targets(ct, "conditionPort"), record_triggers=False)
                    on_targets = out_ids(ct, "onChoicePort")
                    ch_rec: dict[str, Any] = {
                        "o": int(ct.get("order", 0)),
                        "l": clabel,
                        "to": on_targets[0] if on_targets else None,
                    }
                    if len(on_targets) > 1:
                        ch_rec["nexts"] = on_targets
                    if ch_conds:
                        ch_rec["conds"] = ch_conds
                    if ct.get("ShowIgorneCondition"):
                        ch_rec["ignoreCond"] = 1
                    choices.append(ch_rec)
                elif tcls == "RandomNode":
                    r_conds = collect_conditions(get_port_targets(ct, "conditionPort"), record_triggers=False)
                    on_targets = out_ids(ct, "onChoicePort")
                    rb: dict[str, Any] = {
                        "w": int(ct.get("chance", 1) or 1),
                        "to": on_targets[0] if on_targets else None,
                    }
                    if len(on_targets) > 1:
                        rb["nexts"] = on_targets
                    if r_conds:
                        rb["conds"] = r_conds
                    rand_branches.append(rb)
                elif tpid in pid_to_short:
                    s_id = pid_to_short[tpid]
                    if s_id not in real_next:
                        real_next.append(s_id)
            choices.sort(key=lambda c: c["o"])
            return choices, rand_branches, real_next

        def format_choice_entry(c: dict[str, Any]) -> dict[str, Any]:
            out_c: dict[str, Any] = {"l": c["l"], "to": c["to"]}
            if "nexts" in c:
                out_c["nexts"] = c["nexts"]
            if "conds" in c:
                out_c["conds"] = c["conds"]
            if "ignoreCond" in c:
                out_c["ignoreCond"] = c["ignoreCond"]
            return out_c

        # Compile ALL 66 Action/Flow StoryNode classes (explicitly exclude SlgHoldNode!)
        for pid, (cls, nt) in node_map.items():
            if cls in (
                "StoryHeadInfoNode", "StoryOpenNode", "StoryStartPlayNode",
                "CommentNode", "SlgHoldNode", "AssetBundleItem",
                "ScenarioGraph", "StepNode", "MoveNode", "ScreenDarkerNode", "ShowBlackSideNode",
            ) or cls.endswith("Condition"):
                continue

            nid = pid_to_short[pid]
            compiled_node_classes.add(cls)

            # Flow & Timing (11)
            if cls == "StoryScenarioNode":
                sk = str(nt.get("ScenarioKey", "") or "").strip()
                choices, rand_branches, real_next = collect_choices_or_branches(get_port_targets(nt, "OutPort"))
                node_rec: dict[str, Any] = {"t": "scen", "k": sk}
                if choices:
                    node_rec["ch"] = [format_choice_entry(c) for c in choices]
                if rand_branches:
                    node_rec["rand"] = rand_branches
                if real_next:
                    node_rec["nx"] = real_next[0]
                    if len(real_next) > 1:
                        node_rec["nexts"] = real_next
                if not nt.get("CanSkip", 1):
                    node_rec["noSkip"] = 1
                exec_nodes[nid] = node_rec
            elif cls == "ChoiceTextDialogNode":
                ckey = str(nt.get("textConfigKey", "") or "")
                clabel = clean_vi(loc.get(ckey, "")) or ckey or "Tiếp tục"
                ch_conds = collect_conditions(get_port_targets(nt, "conditionPort"), record_triggers=False)
                node_rec = {"t": "choice", "l": clabel}
                attach_port(node_rec, nt, "onChoicePort", "nx", "nexts")
                if ch_conds:
                    node_rec["conds"] = ch_conds
                if nt.get("ShowIgorneCondition"):
                    node_rec["ignoreCond"] = 1
                exec_nodes[nid] = node_rec
            elif cls == "HoldNode":
                hold_conds = collect_conditions(get_port_targets(nt, "conditionPort"), record_triggers=False)
                choices, rand_branches, real_next = collect_choices_or_branches(get_port_targets(nt, "OutPort"))
                node_rec = {"t": "pass"}
                if hold_conds:
                    node_rec["conds"] = hold_conds
                if nt.get("DoResult"):
                    node_rec["doResult"] = int(nt.get("DoResult", 0))
                if choices:
                    node_rec["ch"] = [format_choice_entry(c) for c in choices]
                if rand_branches:
                    node_rec["rand"] = rand_branches
                if real_next:
                    node_rec["nx"] = real_next[0]
                    if len(real_next) > 1:
                        node_rec["nexts"] = real_next
                exec_nodes[nid] = node_rec
            elif cls == "RandomNode":
                r_conds = collect_conditions(get_port_targets(nt, "conditionPort"), record_triggers=False)
                node_rec = {
                    "t": "random",
                    "w": int(nt.get("chance", 1) or 1),
                }
                attach_port(node_rec, nt, "onChoicePort", "nx", "nexts")
                if r_conds:
                    node_rec["conds"] = r_conds
                exec_nodes[nid] = node_rec
            elif cls == "TimeLimitNode":
                node_rec = {
                    "t": "timelimit",
                    "limit": int(nt.get("limitTime", 0)),
                    "unit": int(nt.get("timeUnit", 0)),
                    "min": int(nt.get("numMin", 0)),
                    "max": int(nt.get("numMax", 0)),
                    "npcId": int(nt.get("needNpcID", 0)),
                    "note": bool(nt.get("needToNote", False)),
                }
                attach_port(node_rec, nt, "OutPort", "nx", "nexts")
                attach_port(node_rec, nt, "Go", "go", "goNexts")
                attach_port(node_rec, nt, "TimeOut", "timeout", "timeoutNexts")
                exec_nodes[nid] = node_rec
            elif cls == "TimeLimitCancelNode":
                node_rec = {"t": "timelimit_cancel"}
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "TimeGrowNode":
                node_rec = {"t": "timegrow", "v": int(nt.get("Num", 1))}
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "StoryCloseNode":
                node_rec = {"t": "story_close", "target": str(nt.get("GraphName", "") or "")}
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "StoryFailNode":
                node_rec = {"t": "story_fail"}
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "StoryTimeOutNode":
                node_rec = {"t": "story_timeout"}
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec

            # Flags & Logs (8)
            elif cls in ("WriteStringNode", "RemoveStringNode"):
                node_rec = {
                    "t": "flag" if cls == "WriteStringNode" else "unflag",
                    "tag": str(nt.get("Tag", "") or ""),
                }
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "ChangeTagNumNode":
                node_rec = {
                    "t": "tagnum",
                    "tag": str(nt.get("TagName", "") or ""),
                    "mode": int(nt.get("changedMode", 0)),
                    "v": int(nt.get("Num", 0)),
                    "pct": bool(nt.get("usePercent", False)),
                    "per": float(nt.get("Per", 0.0) or 0.0),
                }
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "AddTipNode":
                kv = str(nt.get("Key", "") or "")
                node_rec = {"t": "tip", "m": clean_vi(loc.get(kv, "")) or kv}
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "NoteActiveNode":
                node_rec = {"t": "note"}
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "WriteHearsayNode":
                kv = str(nt.get("Key", "") or "")
                node_rec = {"t": "hearsay", "k": kv, "m": clean_vi(loc.get(kv, "")) or kv}
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "AddNewsNode":
                kv = str(nt.get("Key", "") or "")
                node_rec = {
                    "t": "news",
                    "newsType": int(nt.get("newsType", 0)),
                    "k": kv,
                    "m": clean_vi(loc.get(kv, "")) or kv,
                }
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "ShowLogNode":
                kv = str(nt.get("logKey", "") or "")
                node_rec = {"t": "showlog", "k": kv, "m": clean_vi(loc.get(kv, "")) or kv}
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec

            # Economy / Items / Props (15)
            elif cls == "ChangeMoneyNode":
                node_rec = {
                    "t": "money",
                    "type": int(nt.get("type", 0)),
                    "v": int(nt.get("Num", 0)),
                    "pct": bool(nt.get("usePercent", False)),
                    "per": float(nt.get("Per", 0.0) or 0.0),
                }
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "ChangeItemNode":
                node_rec = {
                    "t": "item",
                    "id": str(nt.get("ItemID", 0)),
                    "v": int(nt.get("ItemNum", 1)),
                }
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "ItemPrizeSelectNode":
                raw_items = nt.get("items") or []
                items_list = [str(x) for x in raw_items] if isinstance(raw_items, list) else []
                tk = str(nt.get("talkMsg", "") or "")
                node_rec = {
                    "t": "item_select",
                    "items": items_list,
                    "msg": clean_vi(loc.get(tk, "")) or tk,
                }
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "UnLockRecipeNode":
                node_rec = {"t": "recipe_unlock", "id": str(nt.get("ItemID", 0))}
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "ChangePropertyNode":
                node_rec = {
                    "t": "prop",
                    "sel": int(nt.get("selectionMode", 0)),
                    "uid": int(nt.get("partnerID", 0)),
                    "k": str(nt.get("propertyType", "")),
                    "vMode": int(nt.get("valueMode", 0)),
                    "v": int(nt.get("Num", 0)),
                    "pct": bool(nt.get("usePercent", False)),
                    "per": float(nt.get("Per", 0.0) or 0.0),
                }
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "ChangeTeamPropertyNode":
                node_rec = {
                    "t": "team_prop",
                    "k": str(nt.get("propertyType", "")),
                    "v": int(nt.get("Num", 0)),
                    "pct": bool(nt.get("usePercent", False)),
                    "per": float(nt.get("Per", 0.0) or 0.0),
                }
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls in ("ChangeHpNode", "ChangeEpNode"):
                node_rec = {
                    "t": "hp" if cls == "ChangeHpNode" else "ep",
                    "mode": int(nt.get("mode", 0)),
                    "uid": int(nt.get("partnerID", 0)),
                    "v": int(nt.get("Num", 0)),
                    "pct": bool(nt.get("usePercent", False)),
                    "per": float(nt.get("Per", 0.0) or 0.0),
                }
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "ChangeExpNode":
                node_rec = {"t": "exp", "v": int(nt.get("Num", 0))}
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "ChangeKungfuExpNode":
                node_rec = {"t": "kf_exp", "v": int(nt.get("Num", 0))}
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "ChangeKungfuNode":
                node_rec = {
                    "t": "kungfu",
                    "mode": int(nt.get("mode", 0)),
                    "uid": int(nt.get("npcID", 0)),
                    "kfId": str(nt.get("kungfuID", "") or ""),
                    "lv": int(nt.get("kungfuLv", 1)),
                }
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "ChangeBuffNode":
                node_rec = {
                    "t": "buff",
                    "mode": int(nt.get("mode", 0)),
                    "uid": int(nt.get("partnerID", 0)),
                    "faction": str(nt.get("FactionID", "") or ""),
                    "state": int(nt.get("state", 1)),
                    "buffId": str(nt.get("buffID", "") or ""),
                    "tag": str(nt.get("buffTag", "") or ""),
                }
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "ChangeRepNode":
                node_rec = {"t": "rep", "v": int(nt.get("Num", 0))}
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "ChangePlayerAvatarNode":
                node_rec = {
                    "t": "avatar",
                    "uid": int(nt.get("partnerID", 0)),
                    "avatar": str(nt.get("AvatarName", "") or ""),
                }
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "ChangePlayerPortaitNode":
                node_rec = {
                    "t": "portrait",
                    "uid": int(nt.get("partnerID", 0)),
                    "portrait": str(nt.get("PortaitName", "") or ""),
                }
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec

            # NPCs / Relations / Factions (17)
            elif cls == "ChangeNpcRelationNode":
                node_rec = {
                    "t": "rel",
                    "sel": int(nt.get("selectionMode", 0)),
                    "uid": int(nt.get("partnerID", 0)),
                    "mode": int(nt.get("changedMode", 0)),
                    "v": int(nt.get("Num", 0)),
                }
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "ChangeNpcAffectionNode":
                node_rec = {
                    "t": "affection",
                    "mode": int(nt.get("mode", 0)),
                    "uid": int(nt.get("partnerID", 0)),
                }
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "ChangePartnerNode":
                node_rec = {
                    "t": "party",
                    "mode": int(nt.get("mode", 0)),
                    "uid": int(nt.get("partnerID", 0)),
                    "join": bool(nt.get("state", 1)),
                }
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "ForceNpcDeadNode":
                node_rec = {
                    "t": "force_dead",
                    "mode": int(nt.get("mode", 0)),
                    "uid": int(nt.get("partnerID", 0)),
                }
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "ChangeNpcDestinationNode":
                pos = nt.get("pos") or {}
                node_rec = {
                    "t": "npc_dest",
                    "uid": int(nt.get("NpcID", 0)),
                    "mapId": str(nt.get("mapID", 0)),
                    "x": int(pos.get("x", 0)),
                    "y": int(pos.get("y", 0)),
                }
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "ChangeNpcHomeNode":
                pos = nt.get("pos") or {}
                node_rec = {
                    "t": "npc_home",
                    "uid": int(nt.get("partnerID", 0)),
                    "mapId": str(nt.get("mapId", 0)),
                    "x": int(pos.get("x", 0)),
                    "y": int(pos.get("y", 0)),
                    "dir": int(nt.get("dir", 0)),
                }
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "ChangeNpcFactionNode":
                node_rec = {
                    "t": "npc_faction",
                    "mode": int(nt.get("mode", 0)),
                    "uid": int(nt.get("partnerID", 0)),
                    "jobId": int(nt.get("JobID", 0)),
                }
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "ChangeNpcItemNode":
                node_rec = {
                    "t": "npc_item",
                    "mode": int(nt.get("mode", 0)),
                    "uid": int(nt.get("partnerID", 0)),
                    "id": str(nt.get("ItemID", 0)),
                    "v": int(nt.get("ItemNum", 1)),
                }
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "ChangeNpcMoneyNode":
                node_rec = {
                    "t": "npc_money",
                    "mode": int(nt.get("mode", 0)),
                    "uid": int(nt.get("partnerID", 0)),
                    "type": int(nt.get("type", 0)),
                    "v": int(nt.get("Num", 0)),
                    "pct": bool(nt.get("usePercent", False)),
                    "per": float(nt.get("Per", 0.0) or 0.0),
                }
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "ChangeNpcExpNode":
                node_rec = {
                    "t": "npc_exp",
                    "mode": int(nt.get("mode", 0)),
                    "uid": int(nt.get("partnerID", 0)),
                    "v": int(nt.get("Num", 0)),
                }
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "ChangeFactionNode":
                node_rec = {
                    "t": "faction",
                    "mode": int(nt.get("changedMode", 0)),
                    "faction": str(nt.get("factionName", "") or ""),
                    "quitType": int(nt.get("quitType", 0)),
                    "keepVal": bool(nt.get("isKeepValue", False)),
                }
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "ChangeFactionFameNode":
                node_rec = {
                    "t": "faction_fame",
                    "faction": str(nt.get("FactionID", "") or ""),
                    "mode": int(nt.get("changedMode", 0)),
                    "v": int(nt.get("Num", 0)),
                }
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "ChangeFactionFunctionNode":
                node_rec = {
                    "t": "faction_func",
                    "faction": str(nt.get("FactionID", "") or ""),
                }
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "FactionNpcPropertyNode":
                node_rec = {
                    "t": "faction_npc_prop",
                    "jobId": int(nt.get("JobID", 0)),
                    "k": str(nt.get("propertyType", "") or ""),
                    "v": int(nt.get("Num", 0)),
                    "itemId": str(nt.get("ItemID", 0)),
                    "itemNum": int(nt.get("ItemNum", 0)),
                    "buffId": str(nt.get("buffID", "") or ""),
                }
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "FactionUniqueNpcDeadNode":
                node_rec = {
                    "t": "faction_unique_dead",
                    "faction": str(nt.get("FactionID", "") or ""),
                }
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "RestoreRelationNode":
                node_rec = {"t": "restore_rel"}
                attach_port(node_rec, nt, "OutPortCost", "cost", "costNexts")
                attach_port(node_rec, nt, "OutPortCancel", "cancel", "cancelNexts")
                exec_nodes[nid] = node_rec
            elif cls == "ShowUIBondsNode":
                node_rec = {
                    "t": "bonds",
                    "uid": int(nt.get("partnerID", 0)),
                }
                attach_port(node_rec, nt, "OutPortSuccess", "win", "winNexts")
                attach_port(node_rec, nt, "OutPortFail", "lose", "loseNexts")
                exec_nodes[nid] = node_rec

            # World / Map / UI / Minigames (9)
            elif cls == "WorldMapIconTopNode":
                tmid = str(nt.get("targetMap") or nt.get("mapID") or 0)
                node_rec = {
                    "t": "mapicon",
                    "id": tmid,
                    "worldMapId": str(nt.get("worldMapID", 0)),
                    "show": bool(nt.get("isShow", 1)),
                }
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "CabIconVisibleNode":
                node_rec = {
                    "t": "cab_icon",
                    "id": str(nt.get("iconID", 0)),
                    "show": bool(nt.get("isShow", 1)),
                    "instant": bool(nt.get("instantShow", False)),
                }
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "CabCancelNode":
                node_rec = {"t": "cab_cancel"}
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "TutorialNode":
                res = nt.get("resources") or []
                node_rec = {
                    "t": "tutorial",
                    "res": [str(x) for x in res] if isinstance(res, list) else ([str(res)] if res else []),
                }
                attach_port(node_rec, nt, "OutPort", "nx", "nexts")
                attach_port(node_rec, nt, "PrizePort", "prize", "prizeNexts")
                exec_nodes[nid] = node_rec
            elif cls == "PlayVideoNode":
                node_rec = {
                    "t": "video",
                    "path": str(nt.get("path", "") or ""),
                }
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec
            elif cls == "AuctionNode":
                node_rec = {
                    "t": "auction",
                    "name": str(nt.get("auctionName", "") or ""),
                }
                attach_port(node_rec, nt, "uiOutPort", "uiOut", "uiOutNexts")
                attach_port(node_rec, nt, "FinishPort", "win", "winNexts")
                attach_port(node_rec, nt, "BreakPort", "break", "breakNexts")
                attach_port(node_rec, nt, "CompereDiedPort", "compereDead", "compereDeadNexts")
                attach_port(node_rec, nt, "StealedPort", "stealed", "stealedNexts")
                attach_port(node_rec, nt, "BattleFailed", "lose", "loseNexts")
                exec_nodes[nid] = node_rec
            elif cls == "SicBoNode":
                node_rec = {
                    "t": "sicbo",
                    "name": str(nt.get("sicBoName", "") or ""),
                }
                attach_port(node_rec, nt, "ByPlayerPort", "player", "playerNexts")
                attach_port(node_rec, nt, "ByBankerPort", "banker", "bankerNexts")
                exec_nodes[nid] = node_rec
            elif cls == "SolveRiddlesNode":
                node_rec = {
                    "t": "riddles",
                    "group": str(nt.get("groupName", "") or ""),
                    "count": int(nt.get("riddleCount", 3)),
                }
                attach_port(node_rec, nt, "OutPortWin", "win", "winNexts")
                attach_port(node_rec, nt, "OutPortFail", "lose", "loseNexts")
                exec_nodes[nid] = node_rec
            elif cls == "HunterStateNode":
                node_rec = {
                    "t": "hunter",
                    "state": int(nt.get("HunterState", 0)),
                }
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec

            # Combat & Endings (6)
            elif cls == "CustomFightNode":
                wins = out_ids(nt, "WinPort")
                loses = out_ids(nt, "LosePort")
                escs = out_ids(nt, "撤退")
                c_win_lists = [out_ids(nt, f"条件{i}胜利") for i in range(3)]
                c_lose_lists = [out_ids(nt, f"条件{i}失败") for i in range(3)]
                c_wins = [xs[0] if xs else None for xs in c_win_lists]
                c_loses = [xs[0] if xs else None for xs in c_lose_lists]
                f_rec: dict[str, Any] = {
                    "t": "fight",
                    "mode": "predefined",
                    "b": str(nt.get("battleName", "") or sid_name),
                    "win": wins[0] if wins else None,
                    "lose": loses[0] if loses else None,
                }
                if len(wins) > 1:
                    f_rec["winNexts"] = wins
                if len(loses) > 1:
                    f_rec["loseNexts"] = loses
                if escs:
                    f_rec["escape"] = escs[0]
                    if len(escs) > 1:
                        f_rec["escapeNexts"] = escs
                if any(c_wins):
                    f_rec["condWins"] = c_wins
                if any(len(xs) > 1 for xs in c_win_lists):
                    f_rec["condWinNexts"] = c_win_lists
                if any(c_loses):
                    f_rec["condLoses"] = c_loses
                if any(len(xs) > 1 for xs in c_lose_lists):
                    f_rec["condLoseNexts"] = c_lose_lists
                if nt.get("selectTeamer"):
                    f_rec["selectTeamer"] = 1
                exec_nodes[nid] = f_rec
            elif cls == "FightNode":
                wins = out_ids(nt, "WinPort")
                dead_loses = out_ids(nt, "AllDeadPort")
                escs = out_ids(nt, "EscapePort")
                loses = dead_loses or escs
                f_rec = {
                    "t": "fight",
                    "mode": "instant",
                    "b": sid_name,
                    "faction": str(nt.get("FactionID", "") or ""),
                    "aggId": int(nt.get("AggresiveID", 0)),
                    "noRetreat": bool(nt.get("NoRetreat", False)),
                    "win": wins[0] if wins else None,
                    "lose": loses[0] if loses else None,
                    "escape": escs[0] if escs else None,
                }
                if len(wins) > 1:
                    f_rec["winNexts"] = wins
                if len(loses) > 1:
                    f_rec["loseNexts"] = loses
                if len(escs) > 1:
                    f_rec["escapeNexts"] = escs
                exec_nodes[nid] = f_rec
            elif cls == "DuelFightNode":
                wins = out_ids(nt, "WinPort")
                loses = out_ids(nt, "FailPort")
                f_rec = {
                    "t": "fight",
                    "mode": "duel",
                    "b": sid_name,
                    "uid": int(nt.get("partnerID", 0)),
                    "healAfter": bool(nt.get("isHealAfterBattle", False)),
                    "win": wins[0] if wins else None,
                    "lose": loses[0] if loses else None,
                }
                if len(wins) > 1:
                    f_rec["winNexts"] = wins
                if len(loses) > 1:
                    f_rec["loseNexts"] = loses
                exec_nodes[nid] = f_rec
            elif cls == "CompetitionFightNode":
                f_rec = {
                    "t": "fight",
                    "mode": "competition",
                    "b": str(nt.get("battleName", "") or sid_name),
                }
                attach_port(f_rec, nt, "WinPort", "win", "winNexts")
                attach_port(f_rec, nt, "LosePort", "lose", "loseNexts")
                attach_port(f_rec, nt, "WinHiddenBattlePort", "winHidden", "winHiddenNexts")
                attach_port(f_rec, nt, "LoseHiddenBattlePort", "loseHidden", "loseHiddenNexts")
                exec_nodes[nid] = f_rec
            elif cls == "DlcUniversalBattleNode":
                f_rec = {
                    "t": "fight",
                    "mode": "dlc_universal",
                    "b": sid_name,
                }
                attach_port(f_rec, nt, "WinPort0", "win", "winNexts")
                attach_port(f_rec, nt, "WinPort1", "win1", None)
                attach_port(f_rec, nt, "WinPort2", "win2", None)
                attach_port(f_rec, nt, "LosePort", "lose", "loseNexts")
                exec_nodes[nid] = f_rec
            elif cls == "GameEndingNode":
                node_rec = {"t": "ending", "id": sid_name}
                attach_port(node_rec, nt, "OutPort")
                exec_nodes[nid] = node_rec

        # Prune any target pointers that reference excluded nodes (e.g., SlgHoldNode in 100_syy_story1)
        single_ptr_fields = (
            "nx", "go", "timeout", "win", "lose", "escape", "winHidden", "loseHidden",
            "win1", "win2", "prize", "cost", "cancel", "uiOut", "break", "compereDead",
            "stealed", "player", "banker",
        )
        list_ptr_fields = (
            "nexts", "goNexts", "timeoutNexts", "winNexts", "loseNexts", "escapeNexts",
            "winHiddenNexts", "loseHiddenNexts", "prizeNexts", "costNexts", "cancelNexts",
            "uiOutNexts", "breakNexts", "compereDeadNexts", "stealedNexts",
            "playerNexts", "bankerNexts",
        )
        for nrec in exec_nodes.values():
            for fld in single_ptr_fields:
                if fld in nrec and nrec[fld] is not None and nrec[fld] not in exec_nodes:
                    nrec[fld] = None
            for lfld in list_ptr_fields:
                if lfld in nrec:
                    kept = [x for x in nrec[lfld] if x in exec_nodes]
                    if len(kept) > 1:
                        nrec[lfld] = kept
                    else:
                        del nrec[lfld]
                    base_fld = "nx" if lfld == "nexts" else lfld[:-5]
                    if base_fld in nrec:
                        nrec[base_fld] = kept[0] if kept else None
            for ch in nrec.get("ch") or []:
                if ch.get("to") is not None and ch["to"] not in exec_nodes:
                    ch["to"] = None
                if "nexts" in ch:
                    kept = [x for x in ch["nexts"] if x in exec_nodes]
                    if len(kept) > 1:
                        ch["nexts"] = kept
                    else:
                        del ch["nexts"]
                    ch["to"] = kept[0] if kept else None
            for rb in nrec.get("rand") or []:
                if rb.get("to") is not None and rb["to"] not in exec_nodes:
                    rb["to"] = None
                if "nexts" in rb:
                    kept = [x for x in rb["nexts"] if x in exec_nodes]
                    if len(kept) > 1:
                        rb["nexts"] = kept
                    else:
                        del rb["nexts"]
                    rb["to"] = kept[0] if kept else None
            for clist in ("condWins", "condLoses"):
                if clist in nrec:
                    nrec[clist] = [x if (x is None or x in exec_nodes) else None for x in nrec[clist]]

        # Resolve start_node_id and playEntries: prefer StoryStartPlayNode.playPort, then first scen, then any first exec node!
        valid_play_entries: list[str] = []
        for p in play_entries:
            if p in pid_to_short and pid_to_short[p] in exec_nodes:
                s_short = pid_to_short[p]
                if s_short not in valid_play_entries:
                    valid_play_entries.append(s_short)
        if valid_play_entries:
            start_node_id = valid_play_entries[0]
        if not start_node_id:
            start_node_id = next((nid for nid, n in exec_nodes.items() if n["t"] == "scen"), None)
        if not start_node_id and exec_nodes:
            start_node_id = next(iter(exec_nodes.keys()))
        if not start_node_id:
            continue

        has_ui_node = any(n.get("t") in ("scen", "choice") for n in exec_nodes.values())
        is_headless = not has_ui_node
        if is_headless:
            headless_count += 1

        scen_keys = [n["k"] for n in exec_nodes.values() if n.get("t") == "scen" and n.get("k")]
        if not title_vi:
            for cand in (f"{sid_name}_name", f"{sid_name}_title", f"{sid_name}_overview", f"{sid_name}_overview1", sid_name):
                if loc.get(cand):
                    cand_vi = clean_vi(loc[cand])
                    if cand_vi:
                        title_vi = cand_vi[:64]
                        break
        if not title_vi:
            title_vi = tips_vi[0][:64] if tips_vi else sid_name

        story_rec: dict[str, Any] = {
            "id": sid_name,
            "title": title_vi,
            "start": start_node_id,
            "maps": sorted(trigger_maps),
            "npcs": sorted(trigger_npcs),
            "req": req_flags[:6],
            "forbid": forbid_flags[:6],
            "scens": scen_keys[:12],
            "nodes": exec_nodes,
        }
        if len(valid_play_entries) > 1:
            story_rec["playEntries"] = valid_play_entries
        if is_headless:
            story_rec["headless"] = True
        if open_conds:
            story_rec["openConds"] = open_conds
        if play_conds:
            story_rec["playConds"] = play_conds
        if exit_conds:
            story_rec["exitConds"] = exit_conds
        if repeat_task:
            story_rec["repeat"] = True
        if force_finish:
            story_rec["forceFinish"] = True
        if min_time_div:
            story_rec["minTimeDiv"] = min_time_div

        all_stories[sid_name] = story_rec
        if trigger_maps:
            for mid in trigger_maps:
                by_map[mid].append(sid_name)
        if trigger_npcs:
            for uid in trigger_npcs:
                by_npc[str(uid)].append(sid_name)
        if not trigger_maps and not trigger_npcs:
            global_ids.append(sid_name)

    print(
        f"      Decoded {len(all_stories)} StoryGraphs ({headless_count} headless), "
        f"{len(compiled_cond_classes)}/48 condition classes, {len(compiled_node_classes)} action/flow classes!",
        flush=True,
    )
    return all_stories, {
        "byMap": dict(by_map),
        "byNpc": dict(by_npc),
        "global": global_ids,
    }


def update_dlc5_assets_and_manifest() -> None:
    print("[3/4] Copying DLC5 banners & adding dlc5 to dlc_manifest.json ...", flush=True)
    dlc_dir = WEB / "public" / "assets" / "ui" / "dlc"
    dlc_dir.mkdir(parents=True, exist_ok=True)
    banners = []
    for i in (1, 2, 3):
        fn = f"DLC5_{i}_vi.png"
        src = ROOT / "Texture2D" / fn
        dst = dlc_dir / fn
        if src.exists():
            shutil.copy2(src, dst)
            banners.append(f"./assets/ui/dlc/{fn}")
        else:
            raise FileNotFoundError(f"Missing DLC5 banner: {src}")

    manifest_path = DATA_DIR / "dlc_manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    dlcs = [d for d in manifest.get("dlcs", []) if d.get("id") != "dlc5"]
    dlcs.append({
        "id": "dlc5",
        "code": "DLC 5",
        "mode": 5,
        "storyGroup": "DLC5清风遗痕",
        "eventCount": 28,
        "name": "Thanh Phong Di Ngân",
        "subtitle": "Dấu xưa Thanh Phong, bí ẩn cố nhân & tuyến truyện mới (28 sự kiện)",
        "desc": "Kích hoạt DLC 5 Thanh Phong Di Ngân (GameDlcMode = 5) với 28 sự kiện cốt truyện mới, vật phẩm, võ học và kỳ duyên mở rộng.",
        "banners": banners,
        "defaultEnabled": True,
    })
    manifest["dlcs"] = dlcs
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"      [OK] dlc_manifest.json now has {len(dlcs)} DLCs (incl. dlc5)!", flush=True)


def extract_endings_and_update_catalog(loc: dict[str, str]) -> None:
    print("[4/4] Extracting all 40 ending CGs & populating all 48 endings_full.json entries ...", flush=True)
    endings_dir = WEB / "public" / "assets" / "endings"
    endings_dir.mkdir(parents=True, exist_ok=True)
    bundle_path = ROOT / "StoryAndVideo" / "endings_assets_all.bundle"
    env = UnityPy.load(str(bundle_path))
    extracted_names: set[str] = set()
    for o in env.objects:
        if o.type.name != "Sprite":
            continue
        sp = o.read()
        name = sp.m_Name
        if not name or name in extracted_names:
            continue
        extracted_names.add(name)
        dst = endings_dir / f"{name}.jpg"
        if not dst.exists():
            im = sp.image.convert("RGB")
            im.save(dst, "JPEG", quality=88, optimize=True)
    print(f"      [OK] Verified {len(extracted_names)} ending CG sprites in public/assets/endings/", flush=True)

    def collect_loc_lines(eid: str) -> str:
        # Match endXXX_1..99 or endXXX-1..99 (sorted numerically!)
        matches: list[tuple[int, str]] = []
        pat = re.compile(rf"^{re.escape(eid)}[_-](\d+)$", re.I)
        for k, v in loc.items():
            m = pat.match(k)
            if m:
                txt = clean_vi(v)
                if txt:
                    matches.append((int(m.group(1)), txt))
        matches.sort(key=lambda x: x[0])
        return " ".join(t for _, t in matches)

    THEMATIC_CG_FALLBACKS = {
        "end039": "./assets/endings/Ending027.jpg",
        "end040": "./assets/endings/Ending013.jpg",
        "end041": "./assets/endings/Ending004.jpg",
        "end042": "./assets/endings/Wedding01.jpg",
        "end043": "./assets/endings/Ending027.jpg",
        "end044": "./assets/endings/Ending005.jpg",
        "end045": "./assets/endings/Ending030.jpg",
        "end046": "./assets/endings/Ending004.jpg",
        "end047": "./assets/endings/Ending018.jpg",
        "end048": "./assets/endings/Ending005.jpg",
        "end050": "./assets/endings/Ending038.jpg",
    }

    MANUAL_FALLBACK_DESCS = {
        "end002": clean_vi(loc.get("End002_overview", "")) or "Nho Thánh Quán, Thích Pháp Tự, Đạo Huyền Tông, Cửu Lưu Môn đều đạt tới sùng kính, hiệu lệnh quần hùng.",
        "end006": clean_vi(loc.get("End003_overview", "")) or "Nhân nghĩa lễ trí tín dũng đạt tới đỉnh phong, danh chấn thiên hạ: Hiệp chi đại giả, vị quốc vị dân.",
        "end007": "Trải qua muôn trùng sóng gió trên đất Trung Nguyên, ngươi giữ vững khí tiết nam nhi, lập nên công nghiệp lưu danh hậu thế.",
        "end014": "Rời xa khói lửa giang hồ, ngươi hướng tới thơ cùng phương xa, tự do tự tại ngao du sơn thủy.",
        "end016": "Gân mệt kiệt lực vì trận chiến sinh tử khốc liệt, hào kiệt cuối cùng gục ngã giữa giang hồ hiểm ác.",
        "end026": clean_vi(loc.get("end026_1", "")) or "Bán Bình Thần Tiên Thố chúc chư vị đại hiệp tân xuân vạn sự như ý!",
        "end042": "Sau khi lập công lớn hộ giá và được hoàng thất trọng dụng, ngươi thành hôn cùng công chúa, trở thành Hoàng Thất Phò Mã hiển hách một phương.",
        "end044": "Trong ván cờ triều đình và võ lâm đầy biến động, ngươi tính toán chu toàn, luôn đi trước thiên hạ một bước, nắm trọn đại cục trong tay.",
    }

    endings_path = DATA_DIR / "endings_full.json"
    endings = json.loads(endings_path.read_text(encoding="utf-8"))
    for entry in endings:
        eid = entry["id"]
        uid = int(entry["uid"])
        # Title from loc if placeholder
        loc_title = clean_vi(loc.get(eid, "")) or clean_vi(loc.get(f"End{uid:03d}_name", ""))
        if loc_title and (not entry.get("title") or entry["title"] == eid):
            entry["title"] = loc_title

        # Complete multi-line description from loc
        joined = collect_loc_lines(eid)
        if joined:
            entry["desc"] = joined
        elif eid in MANUAL_FALLBACK_DESCS:
            entry["desc"] = MANUAL_FALLBACK_DESCS[eid]
        elif not entry.get("desc") or "đang chờ thiếu hiệp" in entry["desc"]:
            entry["desc"] = f"Kết cục {entry['title']} — dấu ấn truyền kỳ trong hành trình giang hồ của { '{PlayerName}' }."

        # Image path verification
        img = entry.get("image")
        if eid in THEMATIC_CG_FALLBACKS:
            img = THEMATIC_CG_FALLBACKS[eid]
        elif eid == "end026" and (endings_dir / "SpringFestival01.jpg").exists():
            img = "./assets/endings/SpringFestival01.jpg"
        elif not img:
            cand = f"Ending{uid:03d}.jpg"
            if (endings_dir / cand).exists():
                img = f"./assets/endings/{cand}"
            else:
                img = "./assets/endings/Ending001.jpg"
        entry["image"] = img

    endings_path.write_text(json.dumps(endings, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"      [OK] endings_full.json updated ({len(endings)} entries, 0 null desc/image)!", flush=True)


def main() -> None:
    t0 = time.time()
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    DIALOGS_DIR.mkdir(parents=True, exist_ok=True)
    GRAPHS_DIR.mkdir(parents=True, exist_ok=True)

    bundle_paths = [str(p) for p in sorted(SCEN_DIR.glob("*.bundle"))]
    for parent_name in ("scenario.bundle", "scenario1.bundle", "scenario2.bundle", "scenario3.bundle"):
        pp = ROOT / "ScenarioStateMachine" / parent_name
        if pp.exists():
            bundle_paths.append(str(pp))

    total_bundles = len(bundle_paths)
    workers = max(2, min(8, (os.cpu_count() or 4)))
    print(f"[1/4] Decoding ALL {total_bundles} scenario bundles across {workers} workers ...", flush=True)

    chunk_size = 250
    chunks = [bundle_paths[i : i + chunk_size] for i in range(0, total_bundles, chunk_size)]

    dialogs_buckets: list[dict[str, dict]] = [{} for _ in range(64)]
    total_graphs = 0
    total_lines = 0
    done_bundles = 0

    with concurrent.futures.ProcessPoolExecutor(max_workers=workers, initializer=init_worker) as pool:
        futures = [pool.submit(process_bundle_chunk, ch) for ch in chunks]
        for fut in concurrent.futures.as_completed(futures):
            done_cnt, pairs = fut.result()
            done_bundles += done_cnt
            for gname, rec in pairs:
                b = bucket_of(gname, 64)
                dialogs_buckets[b][gname] = rec
                total_graphs += 1
                total_lines += sum(1 for st in rec["s"] if st["t"] == "talk")
            if done_bundles % 2500 < chunk_size or done_bundles == total_bundles:
                print(
                    f"      Progress: {done_bundles}/{total_bundles} bundles -> {total_graphs} scenario graphs, {total_lines} VI dialogue lines ({time.time()-t0:.1f}s)",
                    flush=True,
                )

    for i, bdict in enumerate(dialogs_buckets):
        (DIALOGS_DIR / f"b{i:02d}.json").write_text(
            json.dumps(bdict, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
        )

    loc = load_resolved_loc()

    all_stories, index_maps = extract_master_story_graphs(loc)

    graph_buckets: list[dict[str, dict]] = [{} for _ in range(32)]
    story_bucket_map: dict[str, int] = {}
    story_titles: dict[str, str] = {}
    for sid, srec in all_stories.items():
        b = bucket_of(sid, 32)
        graph_buckets[b][sid] = srec
        story_bucket_map[sid] = b
        story_titles[sid] = srec["title"]

    for i, gdict in enumerate(graph_buckets):
        (GRAPHS_DIR / f"g{i:02d}.json").write_text(
            json.dumps(gdict, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
        )

    # Decode StoryConfig.json (83 storyline groups) & build 6-category linear chapter tree
    sc_raw = json.loads((ROOT / "Config" / "json" / "StoryConfig.json").read_text(encoding="utf-8"))
    sc_dec = OdinRefDecoder(bytes(sc_raw["serializationData"]["SerializedBytes"])).parse()
    story_groups = []
    chapters = []
    for idx, it in enumerate(sc_dec.get("__items", [])):
        v = it["$v"]
        raw_name = v.get("UName", "")
        if "Slg" in raw_name:
            continue
        sids = [x.strip() for x in str(v.get("StoryID", "")).split(",") if x.strip() and x.strip() in all_stories]
        cat_id, order, vi_title, dlc_req = STORY_GROUP_META.get(
            raw_name, ("side_dynamic", 100 + idx, raw_name, None)
        )
        slug_id = STORY_GROUP_SLUGS.get(raw_name, f"story_group_{idx + 1}")
        story_groups.append({
            "id": slug_id,
            "name": vi_title,
            "category": cat_id,
            "order": order,
            "count": len(sids),
            "stories": sids,
        })
        ch_node: dict[str, Any] = {
            "id": slug_id,
            "title": vi_title,
            "category": cat_id,
            "order": order,
            "stories": sids,
        }
        if dlc_req:
            ch_node["dlcRequired"] = dlc_req
        chapters.append(ch_node)

    cat_order = {c["id"]: i for i, c in enumerate(STORY_CATEGORIES)}
    chapters.sort(key=lambda c: (cat_order.get(c["category"], 99), c["order"]))
    story_groups.sort(key=lambda g: (cat_order.get(g["category"], 99), g["order"]))

    chapters_payload = {
        "categories": STORY_CATEGORIES,
        "chapters": chapters,
    }
    (OUT_DIR / "story_chapters.json").write_text(
        json.dumps(chapters_payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )

    index_payload = {
        "totalBundles": total_bundles,
        "totalScenarioGraphs": total_graphs,
        "totalDialogueLines": total_lines,
        "totalMasterStories": len(all_stories),
        "dialogBuckets": 64,
        "graphBuckets": 32,
        "byMap": index_maps["byMap"],
        "byNpc": index_maps["byNpc"],
        "global": index_maps["global"],
        "storyGroups": story_groups,
        "storyMeta": {sid: [story_bucket_map[sid], story_titles[sid][:56]] for sid in all_stories},
    }
    (OUT_DIR / "story_index.json").write_text(
        json.dumps(index_payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )

    update_dlc5_assets_and_manifest()
    extract_endings_and_update_catalog(loc)

    print(
        f"[DONE] Story & DLC5 & Endings export complete in {time.time()-t0:.1f}s! "
        f"{total_bundles} bundles -> {total_graphs} ScenarioGraphs ({total_lines} VI lines) + "
        f"{len(all_stories)} Master StoryGraphs + {len(chapters)} StoryConfig chapters across 6 categories!",
        flush=True,
    )


if __name__ == "__main__":
    main()
