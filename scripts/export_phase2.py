"""
Chuan bi du lieu cho Phase 2 (World Map, NPC, Portraits, Routes, Dialogues).

Dau ra:
- public/assets/worldmap.jpg         (Tu Map_Combined_Preview.png 4096x2048 -> 1600x800)
- public/assets/npcs/<id>.png        (Sprite idle Z<id>_stand1_01.png tu Sprite/)
- public/assets/portraits/<id>.png   (Chan dung that tu portraits_assets_all.bundle)
- public/data/routes.json            (Graph chuyen map 449 canh tu Code/MapWeb/web/routes.js)
- public/data/npcs.json              (Danh sach NPC, vi tri, hoi thoai phan nhanh & diem hao cam)
- Export them cac map noi that ket noi truc tiep voi 20200 (20211, 20209, 20218)
"""
from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

from PIL import Image

sys.path.insert(0, r"D:\hero_assets\Code\MapWeb\deps")
import UnityPy

ROOT = Path(r"D:\hero_assets")
WEB_GAME = ROOT / "web-game"
PUBLIC = WEB_GAME / "public"
NPC_IMG_OUT = PUBLIC / "assets" / "npcs"
PORTRAIT_OUT = PUBLIC / "assets" / "portraits"
DATA_OUT = PUBLIC / "data"

# Chon cac ID nhan vat that ton tai trong ca Sprite/Z<id>_stand1_01.png & portraits_assets_all.bundle
CHARACTER_IDS = ["100", "103", "104", "105", "128", "176", "187", "204", "215", "234"]


def export_worldmap() -> None:
    src = ROOT / "Map_Combined_Preview.png"
    dst = PUBLIC / "assets" / "worldmap.jpg"
    dst.parent.mkdir(parents=True, exist_ok=True)
    im = Image.open(src).convert("RGB")
    im = im.resize((1600, 800), Image.Resampling.LANCZOS)
    im.save(dst, "JPEG", quality=88, optimize=True)
    print(f"[OK] worldmap.jpg ({dst.stat().st_size // 1024} KB)")


def export_routes() -> None:
    src = ROOT / "Code" / "MapWeb" / "web" / "routes.js"
    txt = src.read_text(encoding="utf-8")
    routes = json.loads(txt[txt.index("=") + 1 :].strip().rstrip(";"))
    compact = {}
    for mid, val in routes.items():
        doors = val[0] if len(val) > 0 else []
        compact[mid] = [[d[0], d[1], str(d[2]), d[3], d[4]] for d in doors]
    out = DATA_OUT / "routes.json"
    out.write_text(json.dumps(compact, separators=(",", ":")), encoding="utf-8")
    print(f"[OK] routes.json ({len(compact)} maps)")


def export_npc_sprites() -> list[str]:
    NPC_IMG_OUT.mkdir(parents=True, exist_ok=True)
    src_dir = ROOT / "Sprite"
    exported = []
    for cid in CHARACTER_IDS:
        src = src_dir / f"Z{cid}_stand1_01.png"
        if src.exists():
            shutil.copy2(src, NPC_IMG_OUT / f"{cid}.png")
            exported.append(cid)
        else:
            print(f"[WARN] Missing sprite {src}")
    print(f"[OK] copied {len(exported)} NPC sprites -> public/assets/npcs/")
    return exported


def export_portraits(target_ids: list[str]) -> list[str]:
    PORTRAIT_OUT.mkdir(parents=True, exist_ok=True)
    bundle = ROOT / "Characters" / "portraits_assets_all.bundle"
    env = UnityPy.load(str(bundle))
    want = set(target_ids)
    found: set[str] = set()
    for obj in env.objects:
        if obj.type.name != "Sprite":
            continue
        sp = obj.read()
        name = sp.m_Name
        if name in want and name not in found:
            img = sp.image
            # Gioi han kich thuoc de load nhanh tren web
            if max(img.size) > 420:
                img.thumbnail((420, 420), Image.Resampling.LANCZOS)
            img.save(PORTRAIT_OUT / f"{name}.png", optimize=True)
            found.add(name)
            if len(found) == len(want):
                break
    print(f"[OK] extracted {len(found)} portraits -> public/assets/portraits/ ({sorted(found)})")
    return sorted(found)


def write_npcs_data(available_ids: list[str]) -> None:
    def pick(cid: str, fallback: str = "100") -> str:
        return cid if cid in available_ids else fallback

    npcs = [
        {
            "id": "npc_ly_su_su",
            "name": "Lý Sư Sư",
            "title": "Quán chủ Tửu Lâu",
            "faction": "Đại Lương Thành",
            "mapId": "20200",
            "a": 110,
            "b": 103,
            "spriteId": pick("104"),
            "portraitId": pick("104"),
            "initialFavor": 15,
            "greetingNode": "start",
            "dialogues": {
                "start": {
                    "text": "Chào vị thiếu hiệp! Đường xa gió bụi, có muốn dừng chân uống chén trà ấm nghe chuyện giang hồ không?",
                    "choices": [
                        {
                            "label": "Đa tạ cô nương, tại hạ muốn nghe tin tức gần đây.",
                            "next": "rumor",
                            "favorDelta": 8,
                            "setFlag": "met_lysusu",
                        },
                        {
                            "label": "Chỉ đi ngang qua, làm phiền rồi.",
                            "next": "cold",
                            "favorDelta": -5,
                        },
                        {
                            "label": "Tửu lâu này có vẻ thanh nhã, tại hạ rất thích.",
                            "next": "flatter",
                            "favorDelta": 15,
                        },
                    ],
                },
                "rumor": {
                    "text": "Nghe nói ở phía Bắc thành có lối dẫn sang Sân Nội (20220). Còn nếu thiếu hiệp muốn tìm người cũ, hãy ghé Vô Danh Tiểu Thôn (10030) xem sao.",
                    "choices": [
                        {"label": "Đa tạ tin tức quý báu!", "next": None, "favorDelta": 5},
                        {
                            "label": "Có chuyện bí mật nào chưa kể không? (Cần Hảo cảm ≥ 30)",
                            "next": "secret",
                            "minFavor": 30,
                            "favorDelta": 10,
                        },
                    ],
                },
                "flatter": {
                    "text": "Thiếu hiệp khéo ăn nói thật! Nếu sau này cần giúp đỡ ở Đại Lương Thành, cứ tìm đến ta.",
                    "choices": [{"label": "Hẹn gặp lại cô nương.", "next": None}],
                },
                "cold": {
                    "text": "Vậy xin mời thiếu hiệp tự nhiên. Khi nào đổi ý cứ quay lại.",
                    "choices": [{"label": "Rời đi.", "next": None}],
                },
                "secret": {
                    "text": "Đã là người tin cẩn... Ta tiết lộ cho ngươi: lão kiếm khách gần cổng phía Đông đang tìm truyền nhân đấy. Hãy đến trò chuyện với ông ấy!",
                    "choices": [{"label": "Tại hạ ghi nhớ rồi, đa tạ!", "next": None, "setFlag": "secret_swordmaster"}],
                },
            },
        },
        {
            "id": "npc_van_kiem_thu",
            "name": "Vân Kiếm Thu",
            "title": "Lãng khách giang hồ",
            "faction": "Tự do",
            "mapId": "20200",
            "a": 102,
            "b": 98,
            "spriteId": pick("103"),
            "portraitId": pick("103"),
            "initialFavor": 5,
            "greetingNode": "start",
            "dialogues": {
                "start": {
                    "text": "Thanh kiếm này đã theo ta đi qua mười tám châu phủ. Ngươi nhìn thần thái cũng không tệ, có học võ công chưa?",
                    "choices": [
                        {
                            "label": "Tại hạ mới nhập môn, mong tiền bối chỉ giáo!",
                            "next": "teach",
                            "favorDelta": 12,
                        },
                        {
                            "label": "Chiêu thức chỉ là hình thức, tâm pháp mới là gốc.",
                            "next": "dao",
                            "favorDelta": 18,
                        },
                        {
                            "label": "Ta không hứng thú với kiếm pháp.",
                            "next": "dismiss",
                            "favorDelta": -8,
                        },
                    ],
                },
                "teach": {
                    "text": "Khiêm tốn là đức tính tốt. Hành tẩu giang hồ trước tiên phải học quan sát địa hình, sau đó mới tính chuyện xuất chiêu.",
                    "choices": [{"label": "Đệ tử xin lĩnh giáo.", "next": None}],
                },
                "dao": {
                    "text": "Khá lắm! Hiếm có người trẻ nào hiểu được câu ấy. Khi nào có dịp, ta với ngươi nhất định phải luận kiếm một phen!",
                    "choices": [{"label": "Nhất ngôn vi định!", "next": None, "favorDelta": 6}],
                },
                "dismiss": {
                    "text": "Hừ, mỗi người một chí hướng vậy.",
                    "choices": [{"label": "Cáo từ.", "next": None}],
                },
            },
        },
        {
            "id": "npc_tran_hoa_su",
            "name": "Trần Dược Sư",
            "title": "Đại phu Y quán",
            "faction": "Dược Vương Cốc",
            "mapId": "20200",
            "a": 114,
            "b": 95,
            "spriteId": pick("105"),
            "portraitId": pick("105"),
            "initialFavor": 20,
            "greetingNode": "start",
            "dialogues": {
                "start": {
                    "text": "Khí sắc của thiếu hiệp khá tốt, nhưng gió đêm Đại Lương rất độc. Nhớ giữ gìn kinh mạch nhé.",
                    "choices": [
                        {"label": "Đa tạ đại phu quan tâm!", "next": "thanks", "favorDelta": 10},
                        {"label": "Ở đây có bán đan dược trị thương không?", "next": "shop", "favorDelta": 4},
                    ],
                },
                "thanks": {
                    "text": "Người luyện võ đừng nên quá nóng vội. Lúc nào bị nội thương cứ đến tìm lão phu.",
                    "choices": [{"label": "Vâng, tại hạ cáo từ.", "next": None}],
                },
                "shop": {
                    "text": "Lão phu đang tinh chế Kim Sang Dược cho đợt sau (Phase 4 sẽ mở cửa hàng giao dịch & túi đồ hoàn chỉnh!).",
                    "choices": [{"label": "Tại hạ sẽ quay lại sau.", "next": None}],
                },
            },
        },
        {
            "id": "npc_thiet_huan",
            "name": "Thiết Hổ",
            "title": "Thủ vệ cửa thành",
            "faction": "Cấm Quân",
            "mapId": "20200",
            "a": 106,
            "b": 108,
            "spriteId": pick("128"),
            "portraitId": pick("128"),
            "initialFavor": 0,
            "greetingNode": "start",
            "dialogues": {
                "start": {
                    "text": "Đứng lại! Giờ này trong thành đông người, giữ gìn trật tự cho tốt đấy.",
                    "choices": [
                        {"label": "Tuân lệnh đại ca, tại hạ luôn giữ lễ.", "next": "respect", "favorDelta": 12},
                        {"label": "Đừng chắn đường bổn thiếu hiệp!", "next": "angry", "favorDelta": -15},
                    ],
                },
                "respect": {
                    "text": "Được! Có phép tắc như vậy thì đi lại trong thành không ai làm khó ngươi đâu.",
                    "choices": [{"label": "Đa tạ!", "next": None}],
                },
                "angry": {
                    "text": "Hừ! Lần này ta bỏ qua, nhưng chớ có gây sự trong thành!",
                    "choices": [{"label": "Rời đi.", "next": None}],
                },
            },
        },
        {
            "id": "npc_thon_truong",
            "name": "Lý Trưởng Thôn",
            "title": "Trưởng thôn",
            "faction": "Vô Danh Tiểu Thôn",
            "mapId": "10030",
            "a": 65,
            "b": 65,
            "spriteId": pick("100"),
            "portraitId": pick("100"),
            "initialFavor": 25,
            "greetingNode": "start",
            "dialogues": {
                "start": {
                    "text": "Chào người anh em trở về Vô Danh Tiểu Thôn! Mấy ngày nay sơn tặc lảng vảng quanh rừng, mọi người lo lắm.",
                    "choices": [
                        {"label": "Trưởng thôn yên tâm, có chuyện gì tại hạ sẽ giúp!", "next": "help", "favorDelta": 15},
                        {"label": "Nơi này thanh bình thật, rất hợp nghỉ ngơi.", "next": "peace", "favorDelta": 8},
                    ],
                },
                "help": {
                    "text": "Thật may quá! Khi hệ thống chiến đấu sẵn sàng ở Phase 3, nhờ thiếu hiệp ra tay tương trợ nhé.",
                    "choices": [{"label": "Nhất định!", "next": None}],
                },
                "peace": {
                    "text": "Phải rồi, đi xa mệt mỏi thì cứ mở Bản đồ thế giới (phím M) quay về đây bất cứ lúc nào.",
                    "choices": [{"label": "Đa tạ trưởng thôn.", "next": None}],
                },
            },
        },
        {
            "id": "npc_moc_tieu_nu",
            "name": "Mộc Tiểu Vũ",
            "title": "Thiếu nữ hái thuốc",
            "faction": "Vô Danh Tiểu Thôn",
            "mapId": "10030",
            "a": 72,
            "b": 62,
            "spriteId": pick("176"),
            "portraitId": pick("176"),
            "initialFavor": 10,
            "greetingNode": "start",
            "dialogues": {
                "start": {
                    "text": "A, huynh đi cẩn thận đừng giẫm vào bụi thảo dược của muội nha!",
                    "choices": [
                        {"label": "Xin lỗi muội, để huynh giúp muội thu dọn.", "next": "nice", "favorDelta": 16},
                        {"label": "Thảo dược này dùng để làm gì vậy?", "next": "ask", "favorDelta": 8},
                    ],
                },
                "nice": {
                    "text": "Hì hì, huynh tốt bụng quá! Lần sau muội tặng huynh túi hương thảo nhé.",
                    "choices": [{"label": "Đa tạ Tiểu Vũ!", "next": None}],
                },
                "ask": {
                    "text": "Dùng để pha trà an thần và làm thuốc cầm máu đấy. Đại phu Trần ở Đại Lương Thành rất thích loại này!",
                    "choices": [{"label": "Ồ, thật thú vị.", "next": None}],
                },
            },
        },
        {
            "id": "npc_tuong_duong_su",
            "name": "Triệu Hành Giả",
            "title": "Tiêu sư",
            "faction": "Tương Dương Thành",
            "mapId": "20300",
            "a": 95,
            "b": 95,
            "spriteId": pick("187"),
            "portraitId": pick("187"),
            "initialFavor": 10,
            "greetingNode": "start",
            "dialogues": {
                "start": {
                    "text": "Tương Dương Thành là đầu mối giao thương lớn nhất vùng Trung Nguyên. Thiếu hiệp đi chuyến này có mang hàng hóa gì không?",
                    "choices": [
                        {"label": "Tại hạ chỉ du ngoạn tìm hiểu phong thổ.", "next": "travel", "favorDelta": 10},
                        {"label": "Nghe nói tiêu cục đang tuyển người?", "next": "job", "favorDelta": 14},
                    ],
                },
                "travel": {
                    "text": "Đi một ngày đàng học một sàng khôn! Chúc thiếu hiệp thượng lộ bình an.",
                    "choices": [{"label": "Đa tạ!", "next": None}],
                },
                "job": {
                    "text": "Đúng vậy! Khi hoàn thiện nhiệm vụ và chiến đấu, ta sẽ mời thiếu hiệp áp tiêu một chuyến.",
                    "choices": [{"label": "Tại hạ chờ tin!", "next": None}],
                },
            },
        },
    ]

    out = DATA_OUT / "npcs.json"
    out.write_text(json.dumps(npcs, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[OK] npcs.json ({len(npcs)} NPCs)")


def main() -> None:
    export_worldmap()
    export_routes()
    sprite_ids = export_npc_sprites()
    portrait_ids = export_portraits(sprite_ids)
    # Giu cac ID co ca sprite va portrait
    valid_ids = [i for i in sprite_ids if i in portrait_ids]
    write_npcs_data(valid_ids or sprite_ids)


if __name__ == "__main__":
    main()
