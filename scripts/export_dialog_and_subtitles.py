"""
Exports authentic Unity dialogue frame / emote / bubble UI textures to public/assets/ui/dialog/
and enriches public/data/video_manifest.json with synchronized Vietnamese SRT subtitles
(from AfterCreatePlayer_vi.txt & DLC1AfterCreatePlayer_vi.txt) plus poetic Vietnamese
intro captions & calligraphy city banners for all 10 city arrival cutscenes.
"""
from __future__ import annotations

import json
import pathlib
import re
import shutil

ROOT = pathlib.Path(r"D:\hero_assets")
WEB = ROOT / "web-game"
OUT_UI = WEB / "public" / "assets" / "ui" / "dialog"
OUT_UI.mkdir(parents=True, exist_ok=True)


def parse_srt(path: pathlib.Path) -> list[dict]:
    if not path.exists():
        return []
    raw = path.read_text(encoding="utf-8-sig", errors="ignore").replace("\r\n", "\n")
    blocks = re.split(r"\n\s*\n", raw.strip())
    cues: list[dict] = []
    time_rx = re.compile(r"(\d+):(\d+):(\d+)[,.](\d+)\s*-->\s*(\d+):(\d+):(\d+)[,.](\d+)")
    for b in blocks:
        lines = [ln.strip() for ln in b.split("\n") if ln.strip()]
        if len(lines) < 2:
            continue
        m = None
        t_idx = 0
        for i, ln in enumerate(lines):
            mm = time_rx.search(ln)
            if mm:
                m = mm
                t_idx = i
                break
        if not m:
            continue
        h1, m1, s1, ms1, h2, m2, s2, ms2 = [int(x) for x in m.groups()]
        start_ms = ((h1 * 3600 + m1 * 60 + s1) * 1000) + ms1
        end_ms = ((h2 * 3600 + m2 * 60 + s2) * 1000) + ms2
        text = " ".join(lines[t_idx + 1 :]).strip()
        if text:
            cues.append({"startMs": start_ms, "endMs": end_ms, "text": text})
    return cues


def copy_dialog_assets() -> list[str]:
    copied: list[str] = []
    candidates = [
        ("Texture2D/talk1.png", "talk1.png"),
        ("Texture2D/talk2.png", "talk2.png"),
        ("Texture2D/talk3.png", "talk3.png"),
        ("Texture2D/talk4.png", "talk4.png"),
        ("Sprite/NameBgBig.png", "NameBgBig.png"),
        ("Sprite/NameBgSmall.png", "NameBgSmall.png"),
        ("Sprite/Button_Option.png", "Button_Option.png"),
        ("Sprite/Bubble.png", "Bubble.png"),
        ("Sprite/MainStoryLog0.png", "MainStoryLog0.png"),
        ("Sprite/MainStoryTag0.png", "MainStoryTag0.png"),
        ("Texture2D/Atlas_chijing.png", "Atlas_chijing.png"),
        ("Texture2D/Atlas_fennu.png", "Atlas_fennu.png"),
        ("Texture2D/sactx-0-512x256-ASTC 5x5-EmojiAtlas-3f170d27.png", "EmojiAtlas.png"),
    ]
    for src_rel, dst_name in candidates:
        src = ROOT / src_rel
        if not src.exists():
            # Fallback to Texture2D if Sprite missing
            alt = ROOT / "Texture2D" / dst_name
            if alt.exists():
                src = alt
            else:
                print(f"  [WARN] Missing asset: {src_rel}")
                continue
        shutil.copy2(src, OUT_UI / dst_name)
        copied.append(dst_name)
    return copied


CITY_CAPTIONS: dict[tuple[str, str], list[dict]] = {
    ("20100", "day"): [
        {"startMs": 600, "endMs": 4200, "text": "Sở Tương Thành — Trọng trấn biên thùy Trung Nguyên, xe ngựa tấp nập, hào kiệt hội tụ."},
        {"startMs": 4600, "endMs": 9500, "text": "Nơi đây nổi danh Tướng Quân Phủ uy nghiêm, Võ Quán Anh Hùng Hội và những bí ẩn chốn giang hồ."},
    ],
    ("20100", "night"): [
        {"startMs": 600, "endMs": 4500, "text": "Sở Tương Thành về đêm — Đèn lồng đỏ rực phố phường, ánh kiếm ẩn hiện sau màn sương."},
        {"startMs": 4900, "endMs": 9500, "text": "Chốn tửu lâu ca múa không ngớt, nhưng ngoài thành sóng gió giang hồ chưa từng lắng dịu."},
    ],
    ("20200", "day"): [
        {"startMs": 600, "endMs": 4500, "text": "Đại Lương Thành — Trung Châu phồn hoa đệ nhất thiên hạ, thương cổ vân tập từ bốn phương."},
        {"startMs": 4900, "endMs": 9800, "text": "Đấu giá Châu Bảo Lâu, Tỷ Võ Chiêu Thân, Nho Thánh Quán — mọi cơ duyên lớn đều khởi nguồn từ đây."},
    ],
    ("20200", "night"): [
        {"startMs": 600, "endMs": 4500, "text": "Đại Lương Thành về đêm — Phồn hoa bất dạ thành, hoa đăng rực sáng bên bờ kênh Biện Hà."},
        {"startMs": 4900, "endMs": 9500, "text": "Đằng sau vẻ huy hoàng là thế cục tranh đoạt ngầm giữa các đại thế lực võ lâm."},
    ],
    ("20300", "day"): [
        {"startMs": 600, "endMs": 4500, "text": "Lâm An Thành — Kinh đô phồn thịnh chốn Giang Nam, sơn thủy hữu tình, văn nhân mặc khách tụ hội."},
        {"startMs": 4900, "endMs": 9800, "text": "Nơi Khang Vương trấn thủ, Đạo Huyền Tông uy chấn và trăm mối ân oán triều đình giao thoa."},
    ],
    ("20300", "night"): [
        {"startMs": 600, "endMs": 4500, "text": "Lâm An Thành về đêm — Gió mát Tây Hồ, tiếng đàn tỳ bà vang vọng từ Quần Phương Các."},
        {"startMs": 4900, "endMs": 9500, "text": "Màn đêm Giang Nam dịu êm mà ẩn chứa muôn vàn cơ mưu chốn hoàng thành."},
    ],
    ("20400", "day"): [
        {"startMs": 600, "endMs": 4500, "text": "Viêm Thành — Yết hầu Tây Vực giữa bão cát sa mạc, thương đoàn lạc đà nối đuôi qua cửa ải."},
        {"startMs": 4900, "endMs": 9800, "text": "Thánh Hỏa Tông hừng hực khí thế, thảo nguyên bao la đón bước chân hào hiệp phương xa."},
    ],
    ("20400", "night"): [
        {"startMs": 600, "endMs": 4500, "text": "Viêm Thành về đêm — Lửa trại bập bùng giữa đại mạc, sao trời Tây Vực sáng rực trên tường thành."},
        {"startMs": 4900, "endMs": 9500, "text": "Tiếng trống sa trường vọng lại, báo hiệu biến cố mới đang rình rập biên ải."},
    ],
    ("20500", "day"): [
        {"startMs": 600, "endMs": 4500, "text": "Hoàng Mộc Cảng — Hải cảng Đông Nam sầm uất, buồm lớn vượt sóng tiến ra Đông Hải Quần Đảo."},
        {"startMs": 4900, "endMs": 9800, "text": "Huyền thoại Bồng Lai Đảo, hải tặc đại dương và bí bảo thất lạc đang chờ người khám phá."},
    ],
    ("20500", "night"): [
        {"startMs": 600, "endMs": 4500, "text": "Hoàng Mộc Cảng về đêm — Hải đăng rọi sóng bạc, thuyền buôn neo đậu dưới ánh trăng biển Đông."},
        {"startMs": 4900, "endMs": 9500, "text": "Gió biển mặn nồng mang theo lời đồn về những cao thủ ẩn cư ngoài khơi xa."},
    ],
}


def main() -> None:
    copied = copy_dialog_assets()
    print(f"Copied {len(copied)} authentic dialogue & emote assets -> {OUT_UI}")

    # Parse authentic official SRT Vietnamese subtitles
    intro_cues = parse_srt(ROOT / "TextAsset" / "AfterCreatePlayer_vi.txt")
    dlc1_cues = parse_srt(ROOT / "TextAsset" / "DLC1AfterCreatePlayer_vi.txt")
    print(f"Parsed SRT cues: AfterCreatePlayer={len(intro_cues)}, DLC1AfterCreatePlayer={len(dlc1_cues)}")

    title_banners = {}
    tb_path = WEB / "public" / "data" / "map_title_banners.json"
    if tb_path.exists():
        title_banners = json.loads(tb_path.read_text(encoding="utf-8"))

    vm_path = WEB / "public" / "data" / "video_manifest.json"
    vm = json.loads(vm_path.read_text(encoding="utf-8"))
    for v in vm.get("videos", []):
        vid = v.get("id", "")
        mid = str(v.get("mapId", "") or "")
        t = str(v.get("time", "") or "")
        if vid == "AfterCreatePlayer":
            v["cues"] = intro_cues
        elif vid == "DLC1AfterCreatePlayer":
            v["cues"] = dlc1_cues
        elif (mid, t) in CITY_CAPTIONS:
            v["cues"] = CITY_CAPTIONS[(mid, t)]
        if mid and mid in title_banners:
            v["bannerUrl"] = title_banners[mid]

    vm_path.write_text(json.dumps(vm, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Updated {vm_path} with synchronized Vietnamese subtitles & city banners for all {len(vm.get('videos', []))} videos!")


if __name__ == "__main__":
    main()
