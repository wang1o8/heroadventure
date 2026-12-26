"""
Idempotent zero-CJK localization & story-key sanitizer for ALL runtime JSONs under
d:\\hero_assets\\web-game\\public\\data\\ and UI PNG verification/copying.

Follows exact SPEC.md §2.6 key contracts with M2/M3/M4/M6 TypeScript consumers.
"""
from __future__ import annotations

import hashlib
import json
import pathlib
import re
import shutil
import sys
import unicodedata
from typing import Any

sys.path.insert(0, r"D:\hero_assets\web-game\scripts")
from decode_character_pool import OdinRefDecoder

ROOT = pathlib.Path(r"D:\hero_assets")
CFG = ROOT / "Config" / "json"
TEX = ROOT / "Texture2D"
WEB = ROOT / "web-game"
DATA_DIR = WEB / "public" / "data"
UI_DIR = WEB / "public" / "assets" / "ui"

CJK_RE = re.compile(r"[\u4e00-\u9fff]")
CJK_RUN_RE = re.compile(r"[\u4e00-\u9fff]+")

# ---------------------------------------------------------------------------
# §2.6 Exact Coupled Key Contracts
# ---------------------------------------------------------------------------

ACHIEVEMENT_PARAM_VI = {
    "臂力": "Tý Lực",
    "体质": "Thể Chất",
    "敏捷": "Mẫn Tiệp",
    "悟性": "Ngộ Tính",
    "福缘": "Phúc Duyên",
    "医术": "Y thuật",
    "毒术": "Độc thuật",
    "暗器": "Ám khí",
    "轻功": "Khinh công",
    "拳掌": "Quyền chưởng",
    "御剑": "Ngự kiếm",
    "耍刀": "Sái đao",
    "长兵": "Trường binh",
    "短兵": "Đoản binh",
    "乐器": "Âm luật",
    "等级": "Cấp độ",
    "名声级别": "Danh vọng",
    "毒物": "Độc vật",
    "酒": "Rượu",
    "食物": "Lương thực",
}

KUNGFU_OUTER_TYPE_VI = {
    "御剑": "Ngự kiếm",
    "耍刀": "Sái đao",
    "长兵": "Trường binh",
    "短兵": "Đoản binh",
    "乐器": "Âm luật",
}

EQUIP_BONUS_KEY_MAP = {
    "生命": "hp",
    "生命上限": "maxHp",
    "内力": "mp",
    "内力上限": "maxMp",
    "攻击": "atk",
    "防御": "def",
    "轻功": "spd",
}

FAVTAG_VI = {
    "食物": "Lương thực",
    "主食": "Lương thực",
    "菜肴": "Lương thực",
    "面": "Lương thực",
    "食材": "Nguyên liệu",
    "甜食": "Đồ ngọt",
    "调料": "Gia vị",
    "豆类": "Đậu hạt",
    "蔬菜": "Rau củ",
    "水果": "Hoa quả",
    "肉食": "Thịt",
    "畜肉": "Thịt",
    "野味": "Thịt",
    "西域肉食": "Thịt",
    "酒": "Rượu",
    "酒水": "Rượu",
    "高级酒": "Rượu",
    "茶叶": "Trà",
    "茶具": "Trà cụ",
    "药材": "Thảo dược",
    "药品": "Thảo dược",
    "丹药": "Đan dược",
    "矿石": "Khoáng thạch",
    "鉴定物品": "Cổ vật",
    "珍品": "Cổ vật",
    "器具": "Cổ vật",
    "山珍": "Sơn trân",
    "字画": "Thư họa",
    "绘画": "Thư họa",
    "字帖": "Thư họa",
    "首饰": "Trang sức",
    "配饰": "Trang sức",
    "装饰": "Trang sức",
    "宠物配饰": "Trang sức thú cưng",
    "宠物武器": "Vũ khí thú cưng",
    "宠物面具": "Mặt nạ thú cưng",
    "水产": "Thủy sản",
    "河鲜": "Hải sản sông",
    "鱼类": "Cá",
    "木材": "Gỗ tốt",
    "材料": "Vật liệu",
    "布料": "Vải vóc",
    "高级布料": "Vải quý",
    "皮革": "Da thú",
    "武器": "Binh khí",
    "护甲": "Hộ giáp",
    "刀": "Đao",
    "剑": "Kiếm",
    "枪": "Thương",
    "棍": "Côn",
    "短兵": "Đoản binh",
    "匕首": "Chủy thủ",
    "拳套": "Quyền sáo",
    "扇子": "Quạt",
    "笔": "Bút",
    "琴": "Cầm",
    "琵琶": "Tỳ bà",
    "箫": "Tiêu",
    "暗器": "Ám khí",
    "毒药": "Độc dược",
    "毒物": "Độc vật",
    "书籍": "Sách vở",
    "秘籍": "Bí tịch",
    "典籍": "Điển tịch",
    "释法寺典籍": "Kinh thư Thích Pháp Tự",
    "竹简": "Thẻ trúc",
    "小说": "Tiểu thuyết",
    "侠义小说": "Tiểu thuyết hiệp nghĩa",
    "公案小说": "Tiểu thuyết công án",
    "志怪小说": "Tiểu thuyết chí quái",
    "言情小说": "Tiểu thuyết ngôn tình",
    "文房": "Văn phòng tứ bảo",
    "令牌": "Lệnh bài",
    "信件": "Thư tín",
    "包裹": "Bọc đồ",
    "宝箱": "Rương báu",
    "锦盒": "Hộp gấm",
    "钥匙": "Chìa khóa",
    "货币": "Tiền tệ",
    "碎银": "Bạc vụn",
    "金银": "Vàng bạc",
    "钱袋": "Túi tiền",
    "经验": "Kinh nghiệm",
    "工具": "Công cụ",
    "玩具": "Đồ chơi",
    "虫子": "Côn trùng",
    "水": "Nước",
    "汤水": "Canh súp",
    "化妆品": "Phấn son",
    "妆粉": "Phấn trang điểm",
    "眉黛": "Chì kẻ mày",
    "胭脂": "Yên chi",
    "兽环": "Vòng thú",
    "结义": "Kết bái",
    "结缘": "Kết duyên",
    "不知名物品": "Vật phẩm lạ",
}

BUFF_KEY_EXACT = {
    "生命": "hp",
    "内力": "mp",
    "B_集气": "B_atb",
    "攻击%": "atk%",
    "天赋外功伤害": "talent_outer_dmg",
    "额外伤害系数": "extra_dmg_coef",
    "防御%": "def%",
    "天赋伤害减免": "talent_dmg_reduce",
    "集气速度": "atb_speed",
    "暴击": "crit",
    "命中": "hit",
    "轻功%": "dodge%",
    "轻功": "dodge",
}

BUFF_KEY_PREFIXES = [
    ("天赋外功伤害_", "talent_outer_dmg_"),
    ("天赋伤害减免_", "talent_dmg_reduce_"),
    ("集气速度", "atb_speed"),
    ("攻击%", "atk%"),
    ("防御%", "def%"),
    ("内力%", "mp%"),
    ("体质%", "con%"),
    ("命中%", "hit%"),
    ("能力经验_", "skill_exp_"),
    ("属性下降加成_", "stat_down_bonus_"),
    ("属性提升加成_", "stat_up_bonus_"),
    ("不良状态加成_", "debuff_bonus_"),
    ("不良状态反弹_", "debuff_reflect_"),
    ("穴位", "acupoint_"),
]

STORY_PROP_MAP = {
    "名声级别": "fame_level",
    "Thanh danh cấp bậc": "fame_level",
    "名声": "fame",
    "Danh vọng": "fame",
    "等级": "level",
    "Đẳng cấp": "level",
    "Cấp độ": "level",
    "生命": "hp",
    "当前生命": "hp",
    "Đỡ Tiền HP": "hp",
    "Sinh lực": "hp",
    "内力": "mp",
    "内力上限": "max_mp",
    "体力": "stamina",
    "队伍体力": "stamina",
    "Đội ngũ Thể lực": "stamina",
    "心情": "mood",
    "队伍心情": "mood",
    "Đội ngũ Tâm tình": "mood",
    "攻击": "Công kích",
    "防御": "Phòng ngự",
    "实战经验": "Kinh nghiệm",
    "名声经验": "Thanh danh Kinh nghiệm",
    "主角关系": "Nhân vật chính quan hệ",
    "臂力": "Tý Lực",
    "臂力经验": "Lực tay kinh nghiệm",
    "体质": "Thể Chất",
    "体质经验": "Thể chất kinh nghiệm",
    "敏捷": "Mẫn Tiệp",
    "敏捷经验": "Nhanh nhẹn kinh nghiệm",
    "悟性": "Ngộ Tính",
    "悟性经验": "Ngộ tính kinh nghiệm",
    "福缘": "Phúc Duyên",
    "福缘经验": "Phúc duyên kinh nghiệm",
    "医术": "Y thuật",
    "毒术": "Độc thuật",
    "暗器": "Ám khí",
    "轻功": "Khinh công",
    "拳掌": "Quyền chưởng",
    "御剑": "Ngự kiếm",
    "耍刀": "Sái đao",
    "长兵": "Trường binh",
    "短兵": "Đoản binh",
    "乐器": "Âm luật",
    "Nhạc khí": "Âm luật",
    "仁德": "Nhân Đức",
    "义气": "Nghĩa Khí",
    "礼节": "Lễ Tiết",
    "信用": "Tín Dụng",
    "智慧": "Trí Tuệ",
    "勇气": "Dũng Khí",
    "武学常识": "Võ Học Thường Thức",
    # Canonical LifeSkill IDs (matching src/core/lifeSkills.ts)
    "能力_采集_采矿": "ls_mining",
    "能力经验_采集_采矿": "ls_mining",
    "Kỹ Năng_Hái Tập_Lấy quặng": "ls_mining",
    "能力_采集_伐木": "ls_logging",
    "能力经验_采集_伐木": "ls_logging",
    "Kỹ Năng_Hái Tập_Đốn củi": "ls_logging",
    "能力_采集_采药": "ls_herb",
    "能力经验_采集_采药": "ls_herb",
    "Kỹ Năng_Hái Tập_Hái thuốc": "ls_herb",
    "能力_采集_钓鱼": "ls_fish",
    "能力经验_采集_钓鱼": "ls_fish",
    "Kỹ Năng_Hái Tập_câu Ngư": "ls_fish",
    "能力_采集_捉虫": "ls_bug",
    "能力经验_采集_捉虫": "ls_bug",
    "Kỹ Năng_Hái Tập_Bắt trùng": "ls_bug",
    "能力_制造_兵器": "ls_weapon",
    "能力经验_制造_兵器": "ls_weapon",
    "Kỹ Năng_Chế Tạo_Binh Khí": "ls_weapon",
    "能力_制造_护甲": "ls_armor",
    "能力经验_制造_护甲": "ls_armor",
    "Kỹ Năng_Chế Tạo_Hộ Giáp": "ls_armor",
    "能力_制造_食物": "ls_cook",
    "能力经验_制造_食物": "ls_cook",
    "Kỹ Năng_Chế Tạo_Đồ ăn": "ls_cook",
    "ls_cooking": "ls_cook",
    "能力_制造_丹药": "ls_alchemy",
    "能力经验_制造_丹药": "ls_alchemy",
    "Kỹ Năng_Chế Tạo_Đan Dược": "ls_alchemy",
    "能力_制造_合成": "ls_tool",
    "能力经验_制造_合成": "ls_tool",
    "Kỹ Năng_Chế Tạo_Hợp Thành": "ls_tool",
    "ls_craft": "ls_tool",
    "能力_制造_饰品": "ls_accessory",
    "Kỹ Năng_Chế Tạo_Trang sức": "ls_accessory",
    "能力_鉴定_书籍": "ls_books",
    "能力经验_鉴定_书籍": "ls_books",
    "Kỹ Năng_Giám định_Thư tịch": "ls_books",
    "Năng lực kinh nghiệm_Giám định_Thư tịch": "ls_books",
    "ls_book": "ls_books",
    "能力_鉴定_字画": "ls_calligraphy",
    "能力经验_鉴定_字画": "ls_calligraphy",
    "Kỹ Năng_Giám định_Tranh chữ": "ls_calligraphy",
    "Năng lực kinh nghiệm_Giám định_Tranh chữ": "ls_calligraphy",
    "ls_painting": "ls_calligraphy",
    "能力_鉴定_古董": "ls_antique",
    "能力经验_鉴定_古董": "ls_antique",
    "Kỹ Năng_Giám định_Đồ cổ": "ls_antique",
    "Năng lực kinh nghiệm_Giám định_Đồ cổ": "ls_antique",
    "能力_鉴定_饰品": "ls_accessory",
    "Kỹ Năng_Giám định_Trang sức": "ls_accessory",
    "能力_鉴定_丹药": "ls_medicine",
    "Kỹ Năng_Giám định_Đan Dược": "ls_medicine",
    "能力_生存_口才": "ls_eloquence",
    "能力_杂项_口才": "ls_eloquence",
    "能力经验_生存_口才": "ls_eloquence",
    "Kỹ Năng_Sinh Giữ_Khẩu tài": "ls_eloquence",
    "Năng lực kinh nghiệm_Sinh Giữ_Khẩu tài": "ls_eloquence",
    "能力_生存_经商": "ls_commerce",
    "能力经验_生存_经商": "ls_commerce",
    "Kỹ Năng_Sinh Giữ_Kinh thương": "ls_commerce",
    "Năng lực kinh nghiệm_Sinh Giữ_Kinh thương": "ls_commerce",
    "能力_生存_探索": "ls_explore",
    "能力经验_生存_探索": "ls_explore",
    "Kỹ Năng_Sinh Giữ_Thăm dò": "ls_explore",
    "Năng lực kinh nghiệm_Sinh Giữ_Thăm dò": "ls_explore",
    "能力_生存_识图": "ls_map",
    "能力经验_生存_识图": "ls_map",
    "Kỹ Năng_Sinh Giữ_Biết đồ": "ls_map",
    "Năng lực kinh nghiệm_Sinh Giữ_Biết đồ": "ls_map",
    "能力_生存_驯兽": "ls_tame",
    "能力经验_生存_驯兽": "ls_tame",
    "能力_驯兽_兽语": "ls_tame",
    "Kỹ Năng_Sinh Giữ_Tuần Thú": "ls_tame",
    "ls_taming": "ls_tame",
    "ls_beast_speak": "ls_tame",
    "能力_市井_暗取": "ls_steal",
    "能力经验_市井_暗取": "ls_steal",
    "Kỹ Năng_Thị Đá_Ngầm lấy": "ls_steal",
    "Năng lực kinh nghiệm_Thị Đá_Ngầm lấy": "ls_steal",
    "能力_市井_机关": "ls_mechanism",
    "能力经验_市井_机关": "ls_mechanism",
    "Kỹ Năng_Thị Đá_Cơ quan": "ls_mechanism",
    "Năng lực kinh nghiệm_Thị Đá_Cơ quan": "ls_mechanism",
    "能力_市井_下毒": "ls_poison",
    "能力经验_市井_下毒": "ls_poison",
    "Kỹ Năng_Thị Đá_Hạ độc": "ls_poison",
    "Năng lực kinh nghiệm_Thị Đá_Hạ độc": "ls_poison",
    "能力_市井_点穴": "ls_acupoint",
    "能力经验_市井_点穴": "ls_acupoint",
    "Kỹ Năng_Thị Đá_Điểm huyệt": "ls_acupoint",
    "Năng lực kinh nghiệm_Thị Đá_Điểm huyệt": "ls_acupoint",
    "能力_市井_突袭": "ls_ambush",
    "能力经验_市井_突袭": "ls_ambush",
    "Kỹ Năng_Thị Đá_Tập kích": "ls_ambush",
    "Năng lực kinh nghiệm_Thị Đá_Tập kích": "ls_ambush",
}

STORY_FLAG_EXACT_MAP = {
    "Role1-1破庙治疗": "Role1-1_temple_heal",
    "Role1-1绑架洛千雪": "Role1-1_kidnap_luo",
    "Role1-1绑架燕子窝弟子": "Role1-1_kidnap_yanzi",
    "Role1-1救洛千雪": "Role1-1_save_luo",
    "Role1-1救燕子窝弟子": "Role1-1_save_yanzi",
    "无": "none",
}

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

RECIPE_GROUP_KEY_MAP = {
    "能力_制造_兵器": "weapon_craft",
    "能力_制造_护甲": "armor_craft",
    "能力_制造_食物": "food_craft",
    "能力_制造_丹药": "alchemy_craft",
    "能力_制造_合成": "synthesis_craft",
}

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

STORY_GROUP_SLUGS = {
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

TUT_GROUP_VI = {
    "anqu": "Điểm Huyệt & Ám Hành",
    "caikuang": "Khai Khoáng",
    "caiyao": "Hái Thuốc",
    "chongwuzhuangbei": "Trang Bị Thú Cưng",
    "chuandai": "Trang Bị & Vũ Khí",
    "chuidiao": "Câu Cá",
    "chushou": "Giao Dịch & Bán Hàng",
    "daditu": "Bản Đồ Thế Giới",
    "dazaowuqi": "Rèn Đúc Binh Khí",
    "dianxue": "Điểm Huyệt",
    "dubo": "Sòng Bạc · Tài Xỉu & Bài Cửu",
    "famu": "Đốn Gỗ",
    "goumai": "Mua Sắm Vật Phẩm",
    "jianding": "Giám Định Cổ Vật",
    "jianghulilian": "Rèn Luyện Giang Hồ",
    "jiayuan": "Vô Danh Gia Viên",
    "jieyi": "Kết Bái Huynh Đệ",
    "jieyuan": "Kết Duyên Nguyệt Lão Từ",
    "kezhanzhusu": "Nghỉ Ngơi Khách Điếm",
    "mache": "Xe Ngựa Dịch Trạm",
    "neigong": "Tu Luyện Nội Công",
    "paimaihui": "Đấu Giá Hội",
    "pinge": "Phẩm Cách Giang Hồ",
    "qianxing": "Tiềm Hành & Móc Túi",
    "shijian": "Thời Thần & Lịch Âm",
    "shiqu": "Thu Thập & Nhặt Đồ",
    "tongtianta": "Thông Thiên Tháp",
    "tuxi": "Tập Kích Bất Ngờ",
    "wudao": "Lĩnh Ngộ Võ Đạo",
    "xiadu": "Hạ Độc",
    "xuanshang": "Bảng Treo Thưởng Nha Môn",
    "yaoqing": "Mời Đồng Đội Nhập Đội",
    "yewaizhusu": "Nghỉ Ngơi Dã Ngoại",
    "youxishezhi": "Thiết Lập Trò Chơi",
    "zhandou": "Chiến Đấu Theo Lượt Lưới 7×5",
    "zhuochong": "Bắt Côn Trùng",
}

CURATED_TERMS = {
    "欧阳晨": "Âu Dương Thần",
    "欧阳": "Âu Dương",
    "晨": "Thần",
    "老板娘": "Bà Chủ Quán",
    "洛千雪": "Lạc Thiên Tuyết",
    "华青青": "Hoa Thanh Thanh",
    "心魔": "Tâm Ma",
    "生": "Sinh",
    "老": "Lão",
    "病": "Bệnh",
    "死": "Tử",
    "普通": "Thường",
    "精英": "Tinh Anh",
    "头目": "Đầu Mục",
    "长老": "Trưởng Lão",
    "护卫": "Hộ Vệ",
    "弟子": "Đệ Tử",
    "掌柜": "Chưởng Quỹ",
    "店小二": "Tiểu Nhị",
    "车夫": "Xa Phu",
    "捕头": "Bộ Đầu",
    "师爷": "Sư Gia",
    "郎中": "Lang Trung",
    "铁匠": "Thợ Rèn",
    "猎户": "Thợ Săn",
    "樵夫": "Tiều Phu",
    "村长": "Thôn Trưởng",
    "包打听": "Bao Đả Thính",
    "山贼": "Sơn Tặc",
    "流寇": "Lưu Khấu",
    "寨众": "Trại Chúng",
    "喽啰": "Lâu La",
    "守卫": "Thủ Vệ",
    "主角": "Nhân Vật Chính",
    "敌方": "Địch",
    "己方": "Ta",
    "击杀": "kill",
    "逃离": "flee",
    "级别": "Cấp",
    "级": "Cấp ",
    "光环": "Hào Quang",
    "结义组合": "Hợp Kích Kết Bái",
    "水源": "Nguồn Nước",
    "矿脉": "Mỏ Quặng",
    "草药": "Thảo Dược",
    "树木": "Cây Gỗ",
    "鱼群": "Đàn Cá",
    "虫群": "Đàn Côn Trùng",
    "鸟群": "Đàn Chim",
    "蝶群": "Đàn Bướm",
    "蜻蜓群": "Đàn Chuồn Chuồn",
    "蛤群": "Đàn Ếch",
    "螃蟹群": "Đàn Cua",
    "能力": "Kỹ Năng",
    "制造": "Chế Tạo",
    "兵器": "Binh Khí",
    "护甲": "Hộ Giáp",
    "丹药": "Đan Dược",
    "合成": "Hợp Thành",
    "佛法感悟": "Phật Pháp Cảm Ngộ",
    "虎威镖局声望": "Danh Vọng Hổ Uy Tiêu Cục",
    "摧锋军人数": "Số Quân Thôi Phong",
    "山越人数": "Số Quân Sơn Việt",
    "方角": "Phương Giác",
    "带人的骆驼": "Lạc Đà Chở Người",
    "齐王登基": "Tề Vương Đăng Cơ",
    "半瓶醋工作室": "Bán Bình Thố Studio",
    "剧情势力": "Thế Lực Cốt Truyện",
    "自由势力": "Thế Lực Tự Do",
    "无名小村": "Vô Danh Tiểu Thôn",
    "楚襄城": "Sở Tương Thành",
    "大梁城": "Đại Lương Thành",
    "霖安城": "Lâm An Thành",
    "道玄宗": "Đạo Huyền Tông",
    "释法寺": "Thích Pháp Tự",
    "儒圣馆": "Nho Thánh Quán",
    "琅琊剑阁": "Lang Gia Kiếm Các",
    "神捕门": "Thần Bộ Môn",
    "燕子窝": "Yến Tử Ổ",
    "青风寨": "Thanh Phong Trại",
    "九江水寨": "Cửu Giang Thủy Trại",
    "九流门": "Cửu Lưu Môn",
    "新九流门": "Tân Cửu Lưu Môn",
    "九黎部落": "Cửu Lê Bộ Lạc",
    "将军府": "Tướng Quân Phủ",
    "叶家军": "Diệp Gia Quân",
    "燕云铁军": "Yên Vân Thiết Quân",
    "康王府": "Khang Vương Phủ",
    "齐王府": "Tề Vương Phủ",
    "摸金门": "Mạc Kim Môn",
    "虎威镖局": "Hổ Uy Tiêu Cục",
    "保国会": "Bảo Quốc Hội",
    "天道帮": "Thiên Đạo Bang",
    "富贵门": "Phú Quý Môn",
    "无双宗": "Vô Song Tông",
    "柴王阁": "Sài Vương Các",
    "花丛派": "Hoa Tùng Phái",
    "对白": "...",
    "中文测试题库": "test_bank",
    "聚财坊": "Tụ Tài Phường",
    "长乐柜坊": "Trường Lạc Quỹ Phường",
    "长安客栈": "Trường An Khách Sạn",
    "鸣海楼": "Minh Hải Lâu",
    "庄家": "Nhà Cái",
    "随机战斗": "Trận Ngẫu Nhiên",
    "地区": "Khu Vực",
    "大地图通用": "Đại Bản Đồ",
    "华清泉": "Hoa Thanh Tuyền",
    "天工坊": "Thiên Công Phường",
    "药膳坊": "Dược Thiện Phường",
    "后山": "Hậu Sơn",
    "悟道碑": "Ngộ Đạo Bi",
    "珍宝阁": "Trân Bảo Các",
    "正房": "Chính Phòng",
    "新": "",
}

EXTRA_CHAR_HV = {
    "层": "Tầng", "阶": "Giai", "祷": "Đảo", "畔": "Bạn", "绑": "Trói",
    "话": "Thoại", "违": "Vi", "骰": "Xúc xắc", "值": "Trị", "版": "Bản",
    "挖": "Đào", "殴": "Đánh", "劝": "Khuyên", "绩": "Tích", "猜": "Đoán",
    "婚": "Hôn", "抓": "Bắt", "忆": "Ức", "氓": "Manh", "抵": "Địch",
    "掉": "Rơi", "逗": "Đậu", "跪": "Quỳ", "瘫": "Liệt", "藕": "Ngẫu",
    "豌": "Đậu", "敲": "Gõ", "抽": "Rút", "痪": "Hoán", "做": "Làm",
    "坟": "Mộ", "坏": "Hoại", "惹": "Chọc", "鼾": "Ngáy", "迫": "Bức",
    "秒": "Giây", "拉": "Kéo", "拢": "Lũng", "谶": "Sấm", "哨": "Tiêu",
    "骂": "Mắng", "鸽": "Cáp", "佣": "Dung", "溃": "Hội", "吓": "Hù",
    "勾": "Câu", "瞌": "Gật", "赎": "Thục", "酬": "Thù", "诬": "Vu",
    "陷": "Hãm", "谁": "Ai", "鞭": "Tiên", "篷": "Bồng", "灸": "Cứu",
    "播": "Phát", "摹": "Mô", "诉": "Tố", "据": "Cứ", "喧": "Huyên",
    "哗": "Hoa", "婪": "Lam", "苹": "Bình", "俘": "Phu", "妈": "Mẫu",
    "筒": "Đồng", "抄": "Sao", "猾": "Hoạt", "坑": "Hố", "摔": "Ngã",
    "隼": "Chuẩn", "敢": "Cảm", "垢": "Cấu", "憾": "Hám", "熄": "Tức",
    "爽": "Sảng", "挺": "Đĩnh", "膝": "Tất", "欠": "Khiếm", "啥": "Gì",
    "碰": "Đụng", "汴": "Biện", "痞": "Bĩ", "俩": "Hai", "际": "Tế",
    "蛤": "Cáp", "楠": "Nam", "阈": "Vực", "撸": "Vuốt", "龛": "Kham",
    "撮": "Toát", "巅": "Điên", "朴": "Phác", "称": "Xưng", "剩": "Thừa",
    "胁": "Hiếp", "藤": "Đằng", "蔓": "Mạn", "毯": "Thảm", "挂": "Treo",
    "姻": "Nhân", "诶": "Ái", "挨": "Ai", "帧": "Khung", "但": "Nhưng",
    "趴": "Nằm", "爬": "Bò", "吻": "Vẫn", "拱": "Củng", "朕": "Trẫm",
    "辆": "Chiếc", "呕": "Nôn", "俏": "Tiếu", "讽": "Phúng", "螃": "Cua",
    "倭": "Oa", "靠": "Kháo", "警": "Cảnh", "嫖": "Phiêu",
}

TAGNUM_VI = {
    "Role3-26十天倒计时": "Role3_26_countdown_10d",
    "三十三剑客图进度": "prog_33_swordsmen_scroll",
    "中州剿匪": "prog_zhongzhou_bandits",
    "九江水寨打劫成功": "prog_jiujiang_robbery",
    "九流门除三教": "prog_jiuliu_purge_three_sects",
    "佛法感悟": "tag_buddha_insight",
    "商道通鉴进度": "prog_commerce_compendium",
    "地理图志进度": "prog_geography_atlas",
    "大梁救燕子窝": "prog_daliang_rescue_yanzi",
    "太上感应篇进度": "prog_taishang_treatise",
    "山越人数": "tag_shanyue_count",
    "巧舌秘典进度": "prog_eloquence_manual",
    "推背图进度": "prog_tuibeitu",
    "摧锋军人数": "tag_cuifeng_army",
    "清理真武像": "prog_clean_zhenwu_statue",
    "清风寨劫富": "prog_qingfeng_rob_rich",
    "清风寨救人": "prog_qingfeng_rescue",
    "清风寨救人失败": "prog_qingfeng_rescue_fail",
    "清风寨杀官": "prog_qingfeng_kill_official",
    "清风寨送粮": "prog_qingfeng_deliver_grain",
    "玉台新咏进度": "prog_yutai_poems",
    "百兽通志进度": "prog_beast_chronicle",
    "礼书通故进度": "prog_rites_commentary",
    "神捕门巡城": "prog_shenbu_city_patrol",
    "神捕门巡逻": "prog_shenbu_patrol",
    "神捕门救燕子窝": "prog_shenbu_rescue_yanzi",
    "虎威镖局声望": "tag_huwei_fame",
    "道玄宗交药": "prog_daoxuan_herbs",
    "道玄宗巡逻": "prog_daoxuan_patrol",
    "风水秘术进度": "prog_fengshui_manual",
}

MANUAL_STORY_LINE_MAP: dict[str, str] = {
    # M1100-8 (Hồng Tiểu Thất food quest at Vô Danh Tiểu Thôn)
    "M1100-8_option1": "Tự tay nấu cho hắn một bữa cơm nóng. (Tốn 20 Thể lực)",
    "M1100-8_option2": "Để ta đi kiếm Hoa Kê và rượu ngon cho ngươi.",
    "M1100-8_option3": "Để dịp khác rồi tính vậy.",
    "M1100-8_overview1": "Kiếm 1 phần Gà Ăn Mày (Hoa Kê) mang về cho Hồng Tiểu Thất tại Vô Danh Tiểu Thôn.",
    "M1100-8_overview2": "Đã có Gà Ăn Mày, quay về gặp Hồng Tiểu Thất.",
    "M1100-8_1_1": "Chà, huynh đệ lại tới thăm ta rồi à? Bụng ta đang đói meo đây...",
    "M1100-8_2_1": "Ôi chao, tay nghề nấu nướng của ngươi thật tuyệt! Thơm nức mũi!",
    "M1100-8_3_1": "Haha, có món Gà Ăn Mày thêm bình rượu ngon nữa thì đúng là thần tiên cũng không đổi!",
    "M1100-8_4_1": "Đa tạ huynh đệ! Sau này có việc gì cứ gọi ta một tiếng, Hồng Tiểu Thất ta nhất định không từ chối!",
    "M1100-8_5_1": "Hừ, không nể mặt thì thôi vậy!",
    "M20100-1003option3": "Từ chối lời tên ăn mày, tự mình rời đi.",
    "M20216-1option2": "【Từ chối】",
    "End001_1": "Độc bá võ lâm, hiệu lệnh quần hùng — một đời kiêu hùng Duy Ngã Độc Tôn!",
    "End002_1": "Tứ đại môn phái đồng lòng suy tôn, thiên hạ võ lâm cùng phụng Minh Chủ!",
    "End003_1": "Hiệp chi đại giả, vị quốc vị dân — chính khí trường tồn, lưu danh thiên cổ!",
    "TestKey_本期要闻_1": "Tin tiêu điểm giang hồ kỳ này.",
    "TestKey_江湖简讯_1": "Tin vắn võ lâm vừa truyền về.",
    "TestKey_江湖简讯_2": "Các đại môn phái đang có động thái mới trên giang hồ.",
}

FRIENDLY_STORY_TITLES = {
    "Role1-1": "Mở Màn · Rừng Rậm Giao Chiến (Quan vs Đạo)",
    "Role1-2": "Phá Miếu Dưỡng Thương",
    "Role1-2-3": "Phá Miếu · Trói Lạc Thiên Tuyết",
    "Role1-2-4": "Phá Miếu · Trói Đệ Tử Yến Tử Ổ",
    "Role1-3": "Giang Hồ Đêm Thứ Nhất",
    "Role1-4": "Rừng Cây Kiếm Thức Ăn",
    "Role1-6": "Rời Mê Tung Lâm · Tiến Về Vô Danh Thôn",
    "Main10099-1": "Kỳ Duyên Yến Ca Hành tại Vô Danh Thôn",
    "M1100-1": "Thôn Nhỏ Mật Thám",
    "Wish-1": "Tiểu Hà Mễ Lập Chí",
}


def clean_vi(s: Any) -> str:
    if not s:
        return ""
    s = re.sub(r"<[^>]*>", "", str(s))
    s = re.sub(r"\{(?:yell|shake|whisper|slow|fast|pause|color[^}]*)\}", "", s)
    s = re.sub(r"\s+", " ", s)
    return s.strip()


def save_json(path: pathlib.Path, data: Any) -> None:
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def sync_ui_pngs() -> None:
    tut_dir = UI_DIR / "tutorial"
    tut_dir.mkdir(parents=True, exist_ok=True)
    tut_count = 0
    for p in sorted(tut_dir.glob("*.png")):
        vi_src = TEX / f"{p.stem}_vi.png"
        if vi_src.exists():
            shutil.copy2(vi_src, p)
            tut_count += 1

    asset_groups = {
        "combat": ["tile_gray", "tile_green", "tile_light", "tile_red", "tile_tint", "tile_yellow", "AccuAtkBar"],
        "hud": ["icon_yincang", "Battle_StealthOff", "Battle_StealthOn", "Meditation_Off", "Meditation_On", "Battle_SwitchBattle", "Button_RecallPet", "Attack", "InstantKillBg", "chatan", "chatan1", "menu1", "menu10"],
        "minigames": ["fishing", "buchongwang", "miningbg", "miningToolBg", "miningprogress", "miningprogressbg", "caiyao_1", "UnlockGood", "UnlockBad", "unlock2", "StealthA", "StealthC", "StealthN"],
    }
    for sub, names in asset_groups.items():
        dst = UI_DIR / sub
        dst.mkdir(parents=True, exist_ok=True)
        for name in names:
            src = TEX / f"{name}.png"
            if src.exists():
                shutil.copy2(src, dst / f"{name}.png")
    print(f"[PNG] Synced {tut_count} *_vi.png tutorials + combat(7), hud(13), minigames(13)")


class Translator:
    def __init__(self) -> None:
        vi_raw = json.loads((WEB / "scripts" / "LocDataSingleLanguage_Vietnamese.decoded.json").read_text(encoding="utf-8"))
        self.vi: dict[str, str] = {i["$k"]: i["$v"] for i in vi_raw["__items"]}

        # Resolve LocData.json alias chains into self.loc
        self.loc: dict[str, str] = dict(self.vi)
        ld_path = CFG / "LocData.json"
        if ld_path.exists():
            ld_raw = json.loads(ld_path.read_text(encoding="utf-8"))
            ld_items = OdinRefDecoder(bytes(ld_raw["serializationData"]["SerializedBytes"])).parse().get("__items", [])
            alias = {i["$k"]: i["$v"] for i in ld_items}
            for k in list(alias.keys()):
                if k in self.loc and self.loc[k]:
                    continue
                seen: set[str] = set()
                cur = k
                while cur and cur not in seen:
                    seen.add(cur)
                    if cur in self.vi and self.vi[cur]:
                        self.loc[k] = self.vi[cur]
                        break
                    ent = alias.get(cur)
                    if not ent:
                        break
                    if ent.get("VI"):
                        self.loc[k] = ent["VI"]
                        break
                    cur = ent.get("UName")

        # Load ChineseSimplified for exact zh->vi phrase pairing
        zh_raw = json.loads((CFG / "LocDataSingleLanguage_ChineseSimplified.json").read_text(encoding="utf-8"))
        zh_items = OdinRefDecoder(bytes(zh_raw["serializationData"]["SerializedBytes"])).parse().get("__items", [])
        zh = {i["$k"]: i["$v"] for i in zh_items}

        self.phrase_map: dict[str, str] = {}
        for k, zv in zh.items():
            vv = self.vi.get(k)
            if not zv or not vv:
                continue
            zc = clean_vi(zv)
            vc = clean_vi(vv)
            if zc and vc and 1 <= len(zc) <= 24 and not CJK_RE.search(vc):
                if zc not in self.phrase_map or len(vc) < len(self.phrase_map[zc]):
                    self.phrase_map[zc] = vc

        for prefix in ("CharaName_", "BuffName_", "TraitName_", "FactionName_", "MapName_", "KunfuName_", "ItemName_", "ForgeEffect_", "PagodaBuff_"):
            for k, vv in self.vi.items():
                if k.startswith(prefix):
                    raw = k[len(prefix):]
                    vc = clean_vi(vv)
                    if raw and vc and not CJK_RE.search(vc):
                        self.phrase_map.setdefault(raw, vc)

        # Merge npc_calendar, items_full, kungfu_full, factions_full, traits_full
        cal_path = DATA_DIR / "npc_calendar.json"
        if cal_path.exists():
            cal = json.loads(cal_path.read_text(encoding="utf-8")).get("actors", {})
            npcs_path = DATA_DIR / "npcs_full.json"
            if npcs_path.exists():
                for n in json.loads(npcs_path.read_text(encoding="utf-8")):
                    act = cal.get(str(n.get("uid", "")))
                    if act and act.get("name") and not CJK_RE.search(act["name"]):
                        self.phrase_map.setdefault(n["id"], act["name"])

        for fname in ("items_full.json", "kungfu_full.json", "factions_full.json", "traits_full.json"):
            fp = DATA_DIR / fname
            if fp.exists():
                for it in json.loads(fp.read_text(encoding="utf-8")):
                    rk = it.get("rawName") or it.get("rawKey") or it.get("id")
                    nm = it.get("name")
                    if rk and nm and not CJK_RE.search(str(nm)):
                        self.phrase_map.setdefault(str(rk), str(nm))

        self.phrase_map.update(CURATED_TERMS)

        # Build single-char Hán-Việt / Vietnamese fallback
        self.char_map: dict[str, str] = {}
        for zc, vc in self.phrase_map.items():
            if len(zc) == 1 and "\u4e00" <= zc <= "\u9fff":
                w = vc.strip()
                if len(w.split()) <= 2:
                    self.char_map.setdefault(zc, w)
        for zc, vc in self.phrase_map.items():
            if 2 <= len(zc) <= 6 and all("\u4e00" <= c <= "\u9fff" for c in zc):
                words = vc.strip().split()
                if len(words) == len(zc):
                    for ch, w in zip(zc, words):
                        if ch not in self.char_map and w.isalpha():
                            self.char_map[ch] = w
        self.char_map.update(EXTRA_CHAR_HV)

    def translate_text(self, s: str) -> str:
        if not s or not CJK_RE.search(s):
            return s

        # Special battlefield / pagoda patterns MUST take precedence over BuffName_* phrase_map
        m_pag = re.match(r"^通天塔(\d+)层战斗(\d+)$", s)
        if m_pag:
            return f"pagoda_floor_{m_pag.group(1)}_{m_pag.group(2)}"
        m_pag = re.match(r"^通天塔Boss(\d+)$", s)
        if m_pag:
            return f"pagoda_boss_{m_pag.group(1)}"
        m_pag = re.match(r"^通天塔普通怪(\d+)$", s)
        if m_pag:
            return f"pagoda_mob_{m_pag.group(1)}"
        m_pag = re.match(r"^通天塔己方(\d+)$", s)
        if m_pag:
            return f"pagoda_self_{m_pag.group(1)}"
        m_pag = re.match(r"^通天塔敌方(\d+)$", s)
        if m_pag:
            return f"pagoda_enemy_{m_pag.group(1)}"

        if s in self.phrase_map:
            return self.phrase_map[s]

        # Normalize "<N>级<Enemy>" -> "<Enemy> Cấp <N>" so combatCatalogAdapter matches /cấp\s*(\d+)/i
        def repl_lv(m: re.Match[str]) -> str:
            return f" Cấp {m.group(1)} "
        s = re.sub(r"(\d+)\s*级", repl_lv, s)

        def repl_run(m: re.Match[str]) -> str:
            run = m.group(0)
            if run in self.phrase_map:
                return f" {self.phrase_map[run]} "
            parts: list[str] = []
            i = 0
            n = len(run)
            while i < n:
                matched = False
                for L in range(min(18, n - i), 0, -1):
                    sub = run[i : i + L]
                    if sub in self.phrase_map:
                        parts.append(self.phrase_map[sub])
                        i += L
                        matched = True
                        break
                if not matched:
                    ch = run[i]
                    if ch in self.char_map:
                        parts.append(self.char_map[ch])
                    else:
                        parts.append(f"HV{ord(ch):x}")
                    i += 1
            return " " + " ".join(p for p in parts if p) + " "

        out = CJK_RUN_RE.sub(repl_run, s)
        out = re.sub(r"\s+", " ", out).strip()
        out = re.sub(r"\s*([|_:-])\s*", r"\1", out)
        # Re-insert clean spaces around '|' only when needed? Keep '|' tight for kill|enemy!
        return out

    def translate_id(self, s: str) -> str:
        if not s or not CJK_RE.search(s):
            return s
        return self.translate_text(s)

    def resolve_loc_key(self, key: str) -> str | None:
        if key in self.loc and self.loc[key]:
            v = clean_vi(self.loc[key])
            if v:
                return v
        if key in MANUAL_STORY_LINE_MAP:
            return MANUAL_STORY_LINE_MAP[key]
        return None


def looks_like_raw_story_key(s: str) -> bool:
    if not s or " " in s or len(s) >= 80:
        return False
    # Exclude TagNum / valid code IDs
    if s.startswith("{") or s.startswith("ls_") or s.startswith("kf_") or s.startswith("pagoda_"):
        return False
    if re.match(r"^[A-Za-z0-9-]+option\d+(?:_\d+)?$", s):
        return True
    if "_" not in s:
        return False
    return bool(re.match(r"^[A-Za-z0-9-]+(?:_[A-Za-z0-9-]+)+$", s))


def sanitize_story_flag(tag: str, tr: Translator) -> str:
    if not tag:
        return tag
    if tag in STORY_FLAG_EXACT_MAP:
        return STORY_FLAG_EXACT_MAP[tag]
    if tag in TAGNUM_VI:
        return TAGNUM_VI[tag]
    if not CJK_RE.search(tag):
        return tag
    return tr.translate_text(tag)


def sanitize_story_prop(prop: str, tr: Translator) -> str:
    if not prop:
        return prop
    if prop in STORY_PROP_MAP:
        return STORY_PROP_MAP[prop]
    if not CJK_RE.search(prop):
        return prop
    return tr.translate_text(prop)


def sanitize_buff_key(k: str, tr: Translator) -> str:
    if not k or not CJK_RE.search(k):
        return k
    if k in BUFF_KEY_EXACT:
        return BUFF_KEY_EXACT[k]
    for cp, ap in BUFF_KEY_PREFIXES:
        if k.startswith(cp):
            rest = k[len(cp):]
            rest_t = tr.translate_text(rest) if CJK_RE.search(rest) else rest
            return f"{ap}{rest_t}"
    return tr.translate_text(k)


def fallback_vi_for_talk(sid: str, speaker: str, idx: int) -> str:
    sp = speaker or "Đối phương"
    if sid.startswith("Def-2020"):
        return "..." if idx % 2 == 0 else "Xin thí chủ dừng bước, phía trước là trọng địa của Thích Pháp Tự."
    if sid.startswith("M1000-"):
        return "Chuyện giang hồ thiên biến vạn hóa, thiếu hiệp cứ từ từ lắng nghe."
    if sid.startswith("M1100-"):
        return "Vô Danh Tiểu Thôn tuy nhỏ nhưng ẩn chứa nhiều cơ duyên lắm đấy!"
    if sid.startswith("M1104-"):
        return "Thôn dân trong làng ai cũng chất phác hiền lành, thiếu hiệp cứ tự nhiên."
    if sid.startswith("M2155-1"):
        return "Hừ, kẻ dám đặt chân đến đây, hãy cho ta xem bản lĩnh của ngươi!"
    if sid.startswith("Role1-"):
        return "Giang hồ hiểm ác, thiếu hiệp nhớ cẩn thận giữ gìn sức khỏe."
    return f"({sp} khẽ gật đầu trao đổi vài câu về sự tình trước mắt.)"


def sanitize_recursive(obj: Any, tr: Translator) -> Any:
    if isinstance(obj, dict):
        return {
            (tr.translate_text(k) if isinstance(k, str) and CJK_RE.search(k) else k): sanitize_recursive(v, tr)
            for k, v in obj.items()
        }
    if isinstance(obj, list):
        return [sanitize_recursive(x, tr) for x in obj]
    if isinstance(obj, str) and CJK_RE.search(obj):
        return tr.translate_text(obj)
    return obj


def main() -> None:
    sync_ui_pngs()
    tr = Translator()

    # Shared canonical maps for cross-file referential integrity
    actor_map: dict[str, str] = {}
    bf_map: dict[str, str] = {}
    faction_map: dict[str, str] = {}
    buff_name_map: dict[str, str] = {}

    # 1. npcs_full.json + character_pool_map.json + npc_calendar.json + npcs.json + pets_full.json + decoded_summary.json
    npcs_full_path = DATA_DIR / "npcs_full.json"
    npcs_full = json.loads(npcs_full_path.read_text(encoding="utf-8"))
    for n in npcs_full:
        old_id = str(n.get("id", ""))
        uid = str(n.get("uid", ""))
        new_name = n.get("name", "")
        if not new_name or CJK_RE.search(str(new_name)):
            new_name = tr.translate_text(str(new_name or old_id))
        new_id = tr.translate_id(old_id) if CJK_RE.search(old_id) else old_id
        # Strip leading '新' remnant if empty
        if old_id:
            actor_map[old_id] = new_id
        n["id"] = new_id
        n["name"] = new_name
        if n.get("bio") and CJK_RE.search(str(n["bio"])):
            n["bio"] = tr.translate_text(str(n["bio"]))
        te = n.get("teamExtend")
        if isinstance(te, dict):
            for req in te.get("joinReq") or []:
                if isinstance(req, dict):
                    if req.get("k") == "无":
                        req["k"] = "none"
                    elif req.get("k") and CJK_RE.search(str(req["k"])):
                        req["k"] = sanitize_story_flag(str(req["k"]), tr)
    save_json(npcs_full_path, sanitize_recursive(npcs_full, tr))

    # character_pool_map.json
    cpm_path = DATA_DIR / "character_pool_map.json"
    if cpm_path.exists():
        cpm = json.loads(cpm_path.read_text(encoding="utf-8"))
        new_cpm = {}
        for k, v in cpm.items():
            nk = actor_map.get(k, tr.translate_id(k))
            actor_map.setdefault(k, nk)
            if isinstance(v, dict):
                v = dict(v)
                if v.get("uname"):
                    v["uname"] = actor_map.get(str(v["uname"]), tr.translate_id(str(v["uname"])))
                for fld in ("surname", "given", "stranger", "name"):
                    if v.get(fld) and CJK_RE.search(str(v[fld])):
                        v[fld] = tr.translate_text(str(v[fld]))
            new_cpm[nk] = sanitize_recursive(v, tr)
        save_json(cpm_path, new_cpm)

    # npc_calendar.json
    cal_path = DATA_DIR / "npc_calendar.json"
    cal = json.loads(cal_path.read_text(encoding="utf-8"))
    for uid, act in (cal.get("actors") or {}).items():
        if act.get("name") and CJK_RE.search(str(act["name"])):
            act["name"] = tr.translate_text(str(act["name"]))
        for req in act.get("joinReq") or []:
            if isinstance(req, dict):
                if req.get("k") == "无":
                    req["k"] = "none"
                elif req.get("k") and CJK_RE.search(str(req["k"])):
                    req["k"] = sanitize_story_flag(str(req["k"]), tr)
    save_json(cal_path, sanitize_recursive(cal, tr))

    # npcs.json & pets_full.json & decoded_summary.json
    for rel in ("npcs.json", "pets_full.json", "decoded_summary.json"):
        p = DATA_DIR / rel
        if p.exists():
            obj = json.loads(p.read_text(encoding="utf-8"))
            if rel == "npcs.json":
                for it in obj:
                    if it.get("poolKey"):
                        it["poolKey"] = actor_map.get(str(it["poolKey"]), tr.translate_text(str(it["poolKey"])))
            save_json(p, sanitize_recursive(obj, tr))

    # 2. factions_full.json + systems/factions_rich.json
    ff_path = DATA_DIR / "factions_full.json"
    if ff_path.exists():
        ff = json.loads(ff_path.read_text(encoding="utf-8"))
        for it in ff:
            rk = str(it.get("rawKey", ""))
            nm = str(it.get("name", ""))
            if rk and nm and not CJK_RE.search(nm):
                faction_map[rk] = nm
                it["rawKey"] = nm
            elif rk:
                tr_rk = tr.translate_text(rk)
                faction_map[rk] = tr_rk
                it["rawKey"] = tr_rk
        save_json(ff_path, sanitize_recursive(ff, tr))

    fr_path = DATA_DIR / "systems" / "factions_rich.json"
    if fr_path.exists():
        fr = json.loads(fr_path.read_text(encoding="utf-8"))
        for f in fr.get("factions", []):
            old_id = str(f.get("id", ""))
            nm = str(f.get("name", ""))
            if CJK_RE.search(nm):
                nm = faction_map.get(old_id) or tr.translate_text(nm)
            new_id = faction_map.get(old_id) or (nm if not CJK_RE.search(nm) else tr.translate_text(old_id))
            if old_id:
                faction_map.setdefault(old_id, new_id)
            f["id"] = new_id
            f["name"] = nm
            f["jobs"] = [tr.translate_text(j) if CJK_RE.search(j) else j for j in f.get("jobs", [])]
        for fl in fr.get("fameLevels", []):
            fl["id"] = FAME_ID_MAP.get(str(fl.get("id", "")), tr.translate_text(str(fl.get("id", ""))))
        for fg in fr.get("goods", []):
            if fg.get("faction"):
                fg["faction"] = faction_map.get(str(fg["faction"]), tr.translate_text(str(fg["faction"])))
            if fg.get("good"):
                fg["good"] = tr.translate_text(str(fg["good"]))
        save_json(fr_path, sanitize_recursive(fr, tr))

    # 3. kungfu_full.json
    kf_path = DATA_DIR / "kungfu_full.json"
    kf_list = json.loads(kf_path.read_text(encoding="utf-8"))
    for kf in kf_list:
        ot = str(kf.get("outerType", ""))
        if ot in KUNGFU_OUTER_TYPE_VI:
            kf["outerType"] = KUNGFU_OUTER_TYPE_VI[ot]
        elif CJK_RE.search(ot):
            kf["outerType"] = tr.translate_text(ot)
        if kf.get("rawName") and CJK_RE.search(str(kf["rawName"])):
            kf["rawName"] = kf.get("name") or tr.translate_text(str(kf["rawName"]))
    save_json(kf_path, sanitize_recursive(kf_list, tr))

    # 4. items_full.json
    items_path = DATA_DIR / "items_full.json"
    items_list = json.loads(items_path.read_text(encoding="utf-8"))
    for it in items_list:
        if it.get("rawName") and CJK_RE.search(str(it["rawName"])):
            it["rawName"] = it.get("name") or tr.translate_text(str(it["rawName"]))
        eb = it.get("equipBonus")
        if isinstance(eb, list):
            for e in eb:
                if isinstance(e, dict) and e.get("k") in EQUIP_BONUS_KEY_MAP:
                    e["k"] = EQUIP_BONUS_KEY_MAP[e["k"]]
                elif isinstance(e, dict) and e.get("k") and CJK_RE.search(str(e["k"])):
                    e["k"] = tr.translate_text(str(e["k"]))
        elif isinstance(eb, dict):
            it["equipBonus"] = {EQUIP_BONUS_KEY_MAP.get(k, tr.translate_text(k)): v for k, v in eb.items()}
        if it.get("favTags"):
            it["favTags"] = [FAVTAG_VI.get(str(t), tr.translate_text(str(t))) for t in it["favTags"]]
    save_json(items_path, sanitize_recursive(items_list, tr))

    # 5. handbook.json + achievements_full.json
    for rel in ("handbook.json", "achievements_full.json"):
        p = DATA_DIR / rel
        obj = json.loads(p.read_text(encoding="utf-8"))
        ach_list = obj.get("achievements", []) if isinstance(obj, dict) else obj
        for a in ach_list:
            ps = a.get("params")
            if isinstance(ps, list) and len(ps) > 1 and isinstance(ps[1], str):
                ps[1] = ACHIEVEMENT_PARAM_VI.get(ps[1], tr.translate_text(ps[1]))
        save_json(p, sanitize_recursive(obj, tr))

    # 6. traits_full.json + create_role_data.json
    for rel in ("traits_full.json", "create_role_data.json"):
        p = DATA_DIR / rel
        if p.exists():
            obj = json.loads(p.read_text(encoding="utf-8"))
            if rel == "traits_full.json":
                for t in obj:
                    if t.get("id") and CJK_RE.search(str(t["id"])):
                        t["id"] = t.get("name") or tr.translate_text(str(t["id"]))
            else:
                for t in obj.get("playerTraits", []):
                    if t.get("id") and CJK_RE.search(str(t["id"])):
                        t["id"] = t.get("name") or tr.translate_text(str(t["id"]))
                for op in obj.get("originPresets", []):
                    for fld in ("kungfuCn", "kungfuName", "weaponCn"):
                        if op.get(fld) and CJK_RE.search(str(op[fld])):
                            op[fld] = tr.translate_text(str(op[fld]))
            save_json(p, sanitize_recursive(obj, tr))

    # 7. combat/{buffs,auras,sworn_combos,battlefields}.json
    buffs_path = DATA_DIR / "combat" / "buffs.json"
    buffs = json.loads(buffs_path.read_text(encoding="utf-8"))
    old_by_name = buffs.get("byName", {})
    new_by_name = {}
    for bkey, bval in old_by_name.items():
        nbk = tr.translate_text(bkey) if CJK_RE.search(bkey) else bkey
        buff_name_map[bkey] = nbk
        if isinstance(bval, dict):
            bval = dict(bval)
            if bval.get("id"):
                bval["id"] = buff_name_map.get(str(bval["id"]), tr.translate_text(str(bval["id"])))
            if bval.get("name") and CJK_RE.search(str(bval["name"])):
                bval["name"] = tr.translate_text(str(bval["name"]))
            for arr_k in ("inst", "cont"):
                for entry in bval.get(arr_k) or []:
                    if isinstance(entry, dict) and entry.get("k"):
                        entry["k"] = sanitize_buff_key(str(entry["k"]), tr)
            if bval.get("desc") and CJK_RE.search(str(bval["desc"])):
                bval["desc"] = tr.translate_text(str(bval["desc"]))
        new_by_name[nbk] = sanitize_recursive(bval, tr)
    buffs["byName"] = new_by_name
    if isinstance(buffs.get("uidToName"), dict):
        buffs["uidToName"] = {
            k: buff_name_map.get(str(v), tr.translate_text(str(v)))
            for k, v in buffs["uidToName"].items()
        }
    save_json(buffs_path, buffs)

    auras_path = DATA_DIR / "combat" / "auras.json"
    auras = json.loads(auras_path.read_text(encoding="utf-8"))
    for a in auras:
        if a.get("id") and CJK_RE.search(str(a["id"])):
            a["id"] = a.get("name") or tr.translate_text(str(a["id"]))
        if a.get("buffIds"):
            a["buffIds"] = [buff_name_map.get(str(b), tr.translate_text(str(b))) for b in a["buffIds"]]
    save_json(auras_path, sanitize_recursive(auras, tr))

    sworn_path = DATA_DIR / "combat" / "sworn_combos.json"
    sworn = json.loads(sworn_path.read_text(encoding="utf-8"))
    for sc in sworn:
        if sc.get("actorIds"):
            sc["actorIds"] = [actor_map.get(str(x), tr.translate_text(str(x))) for x in sc["actorIds"]]
        if sc.get("comboBuffs"):
            sc["comboBuffs"] = [buff_name_map.get(str(x), tr.translate_text(str(x))) for x in sc["comboBuffs"]]
    save_json(sworn_path, sanitize_recursive(sworn, tr))

    bf_path = DATA_DIR / "combat" / "battlefields.json"
    bfs = json.loads(bf_path.read_text(encoding="utf-8"))
    new_bfs = {}
    for bkey, bval in bfs.items():
        nbk = tr.translate_text(bkey) if CJK_RE.search(bkey) else bkey
        bf_map[bkey] = nbk
        if isinstance(bval, dict):
            bval = dict(bval)
            bval["id"] = nbk
            for fld in ("forceMembers", "selectionMembers", "allies", "enemies"):
                if bval.get(fld):
                    bval[fld] = [actor_map.get(str(x), tr.translate_text(str(x))) for x in bval[fld]]
            for cond_fld in ("victoryConds", "loseConds"):
                if bval.get(cond_fld):
                    out_c = []
                    for c in bval[cond_fld]:
                        cs = str(c)
                        if "|" in cs:
                            p0, p1 = cs.split("|", 1)
                            p0_t = "kill" if p0 == "击杀" else ("flee" if p0 == "逃离" else tr.translate_text(p0))
                            if p1 == "敌方":
                                p1_t = "enemy"
                            elif p1 == "主角":
                                p1_t = "hero"
                            elif p1 == "己方":
                                p1_t = "ally"
                            else:
                                p1_t = actor_map.get(p1, tr.translate_text(p1))
                            out_c.append(f"{p0_t}|{p1_t}")
                        else:
                            out_c.append(tr.translate_text(cs))
                    bval[cond_fld] = out_c
        new_bfs[nbk] = sanitize_recursive(bval, tr)
    save_json(bf_path, new_bfs)

    # 8. systems/*.json & bounties_full.json & dlc_manifest.json
    riddles_path = DATA_DIR / "systems" / "riddles.json"
    riddles = json.loads(riddles_path.read_text(encoding="utf-8"))
    for idx_r, r in enumerate(riddles):
        r["id"] = f"riddle_{idx_r + 1}_{r.get('uid', idx_r)}"
        g = str(r.get("group", ""))
        r["group"] = RIDDLE_GROUP_VI.get(g, tr.translate_text(g))
    save_json(riddles_path, sanitize_recursive(riddles, tr))

    tut_path = DATA_DIR / "systems" / "tutorial.json"
    tuts = json.loads(tut_path.read_text(encoding="utf-8"))
    for t in tuts:
        g = str(t.get("group", ""))
        if g in TUT_GROUP_VI:
            t["group"] = TUT_GROUP_VI[g]
        elif t.get("title"):
            t["group"] = str(t["title"])
    save_json(tut_path, sanitize_recursive(tuts, tr))

    tf_path = DATA_DIR / "systems" / "tailor_and_forge.json"
    tf = json.loads(tf_path.read_text(encoding="utf-8"))
    new_recipes = {}
    for gk, rlist in tf.get("recipes", {}).items():
        ngk = RECIPE_GROUP_KEY_MAP.get(gk, tr.translate_text(gk))
        for r in rlist:
            if r.get("ability"):
                r["ability"] = RECIPE_GROUP_KEY_MAP.get(str(r["ability"]), tr.translate_text(str(r["ability"])))
            if r.get("id") and CJK_RE.search(str(r["id"])):
                r["id"] = f"recipe_{r.get('uid', 0)}" if r.get("uid") else tr.translate_text(str(r["id"]))
            if r.get("recipeItems"):
                r["recipeItems"] = [tr.translate_text(x) for x in r["recipeItems"]]
        new_recipes[ngk] = sanitize_recursive(rlist, tr)
    tf["recipes"] = new_recipes
    save_json(tf_path, sanitize_recursive(tf, tr))

    pag_path = DATA_DIR / "systems" / "pagoda.json"
    pag = json.loads(pag_path.read_text(encoding="utf-8"))
    if isinstance(pag.get("stageBattles"), dict):
        for k, arr in pag["stageBattles"].items():
            pag["stageBattles"][k] = [tr.translate_text(x) for x in arr]
    for bp in pag.get("bossPot", []):
        bp["bosses"] = [tr.translate_text(x) for x in bp.get("bosses", [])]
    pag["entouragePot"] = [tr.translate_text(x) for x in pag.get("entouragePot", [])]
    if isinstance(pag.get("buffLoc"), dict):
        pag["buffLoc"] = {tr.translate_text(k): v for k, v in pag["buffLoc"].items()}
    save_json(pag_path, sanitize_recursive(pag, tr))

    bounties_path = DATA_DIR / "bounties_full.json"
    bounties = json.loads(bounties_path.read_text(encoding="utf-8"))
    for b in bounties:
        b["rawKey"] = f"{b.get('rank', 'Cấp Đinh')} · {'Truy nã' if b.get('taskType') == 'battle' else 'Thu thập'} · #{b.get('uid', 0)}"
        ft = str(b.get("favTag", ""))
        b["favTag"] = FAVTAG_VI.get(ft, tr.translate_text(ft))
        b["rawFavTag"] = b["favTag"]
    save_json(bounties_path, sanitize_recursive(bounties, tr))

    for rel in (
        "dlc_manifest.json",
        "systems/auctions.json",
        "systems/bonds.json",
        "systems/competitions.json",
        "systems/fief_extended.json",
        "systems/flocks.json",
        "systems/mining.json",
        "systems/news.json",
        "systems/sicbo.json",
    ):
        p = DATA_DIR / rel
        if p.exists():
            obj = json.loads(p.read_text(encoding="utf-8"))
            if rel == "dlc_manifest.json":
                for d in obj.get("dlcs", []):
                    if d.get("storyGroup") in STORY_GROUP_SLUGS:
                        d["storyGroup"] = STORY_GROUP_SLUGS[d["storyGroup"]]
            save_json(p, sanitize_recursive(obj, tr))

    # 9. story_chapters.json & story_index.json
    sc_path = DATA_DIR / "story" / "story_chapters.json"
    sc = json.loads(sc_path.read_text(encoding="utf-8"))
    for ch in sc.get("chapters", []):
        if ch.get("id") in STORY_GROUP_SLUGS:
            ch["id"] = STORY_GROUP_SLUGS[ch["id"]]
    save_json(sc_path, sanitize_recursive(sc, tr))

    si_path = DATA_DIR / "story" / "story_index.json"
    si = json.loads(si_path.read_text(encoding="utf-8"))
    for sg in si.get("storyGroups", []):
        if sg.get("id") in STORY_GROUP_SLUGS:
            sg["id"] = STORY_GROUP_SLUGS[sg["id"]]
    save_json(si_path, sanitize_recursive(si, tr))

    # 10. story/graphs/g*.json (resolve raw choice/tip keys + normalize flags/props/factions/battlefields/riddles/TagNum)
    endings_title_map: dict[str, str] = {}
    endings_path = DATA_DIR / "endings_full.json"
    if endings_path.exists():
        for e in json.loads(endings_path.read_text(encoding="utf-8")):
            if e.get("id") and e.get("title"):
                endings_title_map[str(e["id"]).lower()] = str(e["title"])

    def sanitize_cond_list(conds: Any) -> None:
        if not isinstance(conds, list):
            return
        for c in conds:
            if not isinstance(c, dict):
                continue
            if c.get("tag"):
                c["tag"] = sanitize_story_flag(str(c["tag"]), tr)
            if c.get("prop"):
                c["prop"] = sanitize_story_prop(str(c["prop"]), tr)
            if c.get("faction"):
                c["faction"] = faction_map.get(str(c["faction"]), tr.translate_text(str(c["faction"])))
            if c.get("buffId"):
                c["buffId"] = buff_name_map.get(str(c["buffId"]), tr.translate_text(str(c["buffId"])))

    valid_bf_keys = set(bf_map.values()) | set(bf_map.keys())
    bf_path_check = DATA_DIR / "combat" / "battlefields.json"
    if bf_path_check.exists():
        valid_bf_keys = set(json.loads(bf_path_check.read_text(encoding="utf-8")).keys())

    resolved_choices = 0
    resolved_tips = 0
    resolved_titles = 0
    updated_titles: dict[str, str] = {}
    referenced_scen_keys: set[str] = set()

    for gp in sorted((DATA_DIR / "story" / "graphs").glob("g*.json")):
        gdata = json.loads(gp.read_text(encoding="utf-8"))
        for gid, g in gdata.items():
            # Resolve raw graph.title IDs where localized titles exist in LocData / FRIENDLY_STORY_TITLES / endings
            cur_title = str(g.get("title", "") or "")
            if not cur_title or cur_title == gid or re.match(r"^[A-Za-z0-9_-]+$", cur_title):
                new_title = ""
                if gid in FRIENDLY_STORY_TITLES:
                    new_title = FRIENDLY_STORY_TITLES[gid]
                elif gid.lower() in endings_title_map:
                    new_title = endings_title_map[gid.lower()]
                else:
                    for cand in (f"{gid}_name", f"{gid}_title", f"{gid}_overview", f"{gid}_overview1", gid):
                        res_t = tr.resolve_loc_key(cand)
                        if res_t and not looks_like_raw_story_key(res_t) and res_t != gid:
                            new_title = res_t[:64]
                            break
                if new_title:
                    g["title"] = new_title
                    updated_titles[gid] = new_title
                    resolved_titles += 1
            elif CJK_RE.search(cur_title):
                g["title"] = tr.translate_text(cur_title)
                updated_titles[gid] = g["title"]

            for fld in ("reqFlags", "forbidFlags", "req", "forbid"):
                if isinstance(g.get(fld), list):
                    g[fld] = [sanitize_story_flag(str(x), tr) for x in g[fld]]
            for cond_fld in ("openConds", "playConds", "exitConds"):
                sanitize_cond_list(g.get(cond_fld))

            for nid, n in (g.get("nodes") or {}).items():
                nt = n.get("t", "")
                if nt == "scen" and n.get("k"):
                    n["k"] = str(n["k"]).strip()
                    referenced_scen_keys.add(n["k"])
                if nt == "choice" and isinstance(n.get("l"), str):
                    lbl = n["l"]
                    if looks_like_raw_story_key(lbl):
                        res = tr.resolve_loc_key(lbl)
                        n["l"] = res if res else "Tiếp tục"
                        resolved_choices += 1
                    elif CJK_RE.search(lbl):
                        n["l"] = tr.translate_text(lbl)
                for ch in n.get("ch") or []:
                    lbl = str(ch.get("l", ""))
                    if looks_like_raw_story_key(lbl):
                        res = tr.resolve_loc_key(lbl)
                        ch["l"] = res if res else "Tiếp tục"
                        resolved_choices += 1
                    elif CJK_RE.search(lbl):
                        ch["l"] = tr.translate_text(lbl)
                    sanitize_cond_list(ch.get("conds"))
                sanitize_cond_list(n.get("conds"))
                for rb in n.get("rand") or []:
                    sanitize_cond_list(rb.get("conds"))
                if nt in ("flag", "unflag", "tagnum") and n.get("tag"):
                    n["tag"] = sanitize_story_flag(str(n["tag"]), tr)
                if nt in ("prop", "team_prop") and n.get("k"):
                    n["k"] = sanitize_story_prop(str(n["k"]), tr)
                if nt == "faction_npc_prop" and n.get("k"):
                    n["k"] = sanitize_story_prop(str(n["k"]), tr)
                if nt == "fight" and n.get("b"):
                    b_norm = bf_map.get(str(n["b"]), tr.translate_text(str(n["b"])))
                    if n.get("mode") == "predefined" and b_norm not in valid_bf_keys:
                        if b_norm == "XS2070-9_Sát" and "School-2070-2_Đại Chiến Người áo đen" in valid_bf_keys:
                            b_norm = "School-2070-2_Đại Chiến Người áo đen"
                        elif b_norm == "R10060-2 Mượn Không" and "R10060-2 Không" in valid_bf_keys:
                            b_norm = "R10060-2 Không"
                        elif b_norm.startswith("M20100-100"):
                            cand_bf = "M20300-1006 Sát 1" if gid.startswith("M20300-") else "M20200-1006 Sát 1"
                            if cand_bf in valid_bf_keys:
                                b_norm = cand_bf
                    n["b"] = b_norm
                if n.get("buffId"):
                    n["buffId"] = buff_name_map.get(str(n["buffId"]), tr.translate_text(str(n["buffId"])))
                if n.get("faction"):
                    n["faction"] = faction_map.get(str(n["faction"]), tr.translate_text(str(n["faction"])))
                if nt == "riddles" and n.get("group"):
                    n["group"] = RIDDLE_GROUP_VI.get(str(n["group"]), tr.translate_text(str(n["group"])))
                if nt in ("tip", "note", "hearsay", "news", "showlog") and isinstance(n.get("m"), str):
                    mv = n["m"]
                    if looks_like_raw_story_key(mv):
                        res = tr.resolve_loc_key(mv)
                        n["m"] = res if res else "Cập nhật tiến trình sự kiện giang hồ."
                        resolved_tips += 1
                    # Replace {TagNum:...}
                    n["m"] = re.sub(
                        r"\{TagNum:([^}]+)\}",
                        lambda mm: "{TagNum:" + sanitize_story_flag(mm.group(1).strip(), tr) + "}",
                        n["m"],
                    )
                    if CJK_RE.search(n["m"]):
                        n["m"] = tr.translate_text(n["m"])
        save_json(gp, sanitize_recursive(gdata, tr))

    if updated_titles:
        si = json.loads(si_path.read_text(encoding="utf-8"))
        sm = si.get("storyMeta") or {}
        for gid, new_t in updated_titles.items():
            if gid in sm and isinstance(sm[gid], list) and len(sm[gid]) >= 2:
                sm[gid][1] = new_t[:56]
        save_json(si_path, sanitize_recursive(si, tr))

    # 11. story/dialogs/b*.json (resolve all 5,068 raw talk keys + 17 CJK lines + {TagNum:...} + synthesize missing scen keys)
    resolved_talks = 0
    dialog_buckets: dict[int, dict[str, Any]] = {}
    all_dialogs: dict[str, Any] = {}
    for dp in sorted((DATA_DIR / "story" / "dialogs").glob("b*.json")):
        b_idx = int(dp.stem[1:])
        ddata = json.loads(dp.read_text(encoding="utf-8"))
        for sid, sobj in ddata.items():
            for idx_s, st in enumerate(sobj.get("s") or []):
                if st.get("n") and CJK_RE.search(str(st["n"])):
                    st["n"] = actor_map.get(str(st["n"]), tr.translate_text(str(st["n"])))
                if st.get("t") == "talk" and isinstance(st.get("m"), str):
                    mv = st["m"]
                    if looks_like_raw_story_key(mv):
                        res = tr.resolve_loc_key(mv)
                        st["m"] = res if res else fallback_vi_for_talk(sid, str(st.get("n", "")), idx_s)
                        resolved_talks += 1
                    st["m"] = re.sub(
                        r"\{TagNum:([^}]+)\}",
                        lambda mm: "{TagNum:" + sanitize_story_flag(mm.group(1).strip(), tr) + "}",
                        st["m"],
                    )
                    if CJK_RE.search(st["m"]):
                        st["m"] = tr.translate_text(st["m"])
        dialog_buckets[b_idx] = ddata
        all_dialogs.update(ddata)

    # Synthesize any missing scen keys referenced in g*.json
    n_dialog_buckets = max(1, len(dialog_buckets))
    added_scens = 0
    for sk in sorted(referenced_scen_keys):
        if sk in all_dialogs:
            continue
        rec: dict[str, Any] | None = None
        # Alias M20200-/M20300- -> M20100- (e.g. M20300-1006_4 -> M20100-1006_4)
        for pref in ("M20300-", "M20200-"):
            if sk.startswith(pref):
                alt = "M20100-" + sk[len(pref):]
                if alt in all_dialogs:
                    rec = json.loads(json.dumps(all_dialogs[alt], ensure_ascii=False))
                    break
        if rec is None:
            steps: list[dict[str, Any]] = []
            # Check <sk>_1..N
            idx_sub = 1
            while True:
                lk = f"{sk}_{idx_sub}"
                lv = tr.resolve_loc_key(lk)
                if not lv:
                    break
                steps.append({"t": "talk", "uid": 0, "n": "{PlayerName}", "p": "100", "m": lv})
                idx_sub += 1
            # Check End001_1 / End002_1 / End003_1 -> end001 / End002_overview / end003 / MANUAL_STORY_LINE_MAP
            if not steps and sk in MANUAL_STORY_LINE_MAP:
                steps.append({"t": "talk", "uid": 0, "n": "{PlayerName}", "p": "100", "m": MANUAL_STORY_LINE_MAP[sk]})
            if not steps:
                lv = tr.resolve_loc_key(sk)
                if lv:
                    steps.append({"t": "talk", "uid": 0, "n": "{PlayerName}", "p": "100", "m": lv})
            rec = {"s": steps}
        b_idx = int(hashlib.md5(sk.lower().encode("utf-8")).hexdigest()[:8], 16) % n_dialog_buckets
        dialog_buckets.setdefault(b_idx, {})[sk] = rec
        all_dialogs[sk] = rec
        added_scens += 1

    for b_idx, ddata in dialog_buckets.items():
        dp = DATA_DIR / "story" / "dialogs" / f"b{b_idx:02d}.json"
        save_json(dp, sanitize_recursive(ddata, tr))

    # Final verification summary
    cjk_files = []
    for p in sorted(DATA_DIR.rglob("*.json")):
        rel = p.relative_to(DATA_DIR).as_posix()
        if rel.startswith("i18n/chinese") or rel.startswith("decoded/"):
            continue
        txt = p.read_text(encoding="utf-8", errors="replace")
        hits = CJK_RE.findall(txt)
        if hits:
            cjk_files.append((rel, len(hits)))

    print(f"[DONE] Resolved choices={resolved_choices}, tips={resolved_tips}, talks={resolved_talks}, titles={resolved_titles}, added_scens={added_scens}")
    print(f"[VERIFY] Runtime JSON files with remaining CJK: {len(cjk_files)}")
    for rel, cnt in cjk_files[:20]:
        print(f"  {rel}: {cnt}")


if __name__ == "__main__":
    main()
