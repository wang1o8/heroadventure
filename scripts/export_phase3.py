"""
Chuan bi du lieu cho Phase 3 (He thong chien dau, SFX, animation, skills & enemies).

Dau ra:
- public/assets/audio/*.wav        (SFX chien dau that tu AudioClip/)
- public/data/skills.json          (Danh sach 5 chieu thuc vo cong + buff/debuff)
- public/data/encounters.json      (3 tran chien mau: Son Tac, Sat Thu, Luan Kiem)
"""
from __future__ import annotations

import json
import shutil
from pathlib import Path

ROOT = Path(r"D:\hero_assets")
PUBLIC = ROOT / "web-game" / "public"
AUDIO_OUT = PUBLIC / "assets" / "audio"
DATA_OUT = PUBLIC / "data"

AUDIO_FILES = [
    "skill101.wav",
    "skill102.wav",
    "skill103.wav",
    "skill105.wav",
    "battleWin.wav",
    "battleFailed.wav",
]

def copy_audio() -> None:
    AUDIO_OUT.mkdir(parents=True, exist_ok=True)
    src = ROOT / "AudioClip"
    count = 0
    for name in AUDIO_FILES:
        p = src / name
        if p.exists():
            shutil.copy2(p, AUDIO_OUT / name)
            count += 1
        else:
            print(f"[WARN] Missing audio {p}")
    print(f"[OK] copied {count} audio files -> public/assets/audio/")


def write_skills() -> None:
    skills = [
        {
            "id": "basic_slash",
            "name": "Thanh Phong Kiếm",
            "type": "attack",
            "desc": "Kiếm chiêu căn bản, tấn công đơn mục tiêu trong tầm 1.",
            "mpCost": 0,
            "cooldown": 0,
            "range": 1,
            "aoe": 0,
            "power": 1.0,
            "critBonus": 0.1,
            "sfx": "skill101.wav",
            "vfx": "slash",
            "anim": "attack",
        },
        {
            "id": "break_armor",
            "name": "Phá Giáp Thức",
            "type": "attack",
            "desc": "Chém mạnh vào yếu huyệt, gây sát thương và giảm 30% Phòng ngự trong 2 lượt.",
            "mpCost": 18,
            "cooldown": 2,
            "range": 2,
            "aoe": 0,
            "power": 1.25,
            "critBonus": 0.15,
            "sfx": "skill102.wav",
            "vfx": "crimson",
            "anim": "attack",
            "applyDebuff": {"id": "armor_break", "name": "Phá Giáp", "turns": 2, "value": 0.3},
        },
        {
            "id": "sword_wave",
            "name": "Kiếm Khí Tung Hoành",
            "type": "attack",
            "desc": "Phóng kiếm khí diện rộng (ô chữ thập bán kính 1), gây Xuất Huyết 2 lượt.",
            "mpCost": 28,
            "cooldown": 3,
            "range": 3,
            "aoe": 1,
            "power": 1.05,
            "critBonus": 0.12,
            "sfx": "skill103.wav",
            "vfx": "wave",
            "anim": "skill",
            "applyDebuff": {"id": "bleed", "name": "Xuất Huyết", "turns": 2, "value": 12},
        },
        {
            "id": "iron_body",
            "name": "Kim Chung Tráo",
            "type": "buff",
            "desc": "Vận nội công hộ thể, nhận lá chắn 45 sát thương & Tăng 25% Công trong 2 lượt.",
            "mpCost": 20,
            "cooldown": 3,
            "range": 0,
            "aoe": 0,
            "power": 0,
            "critBonus": 0,
            "sfx": "skill105.wav",
            "vfx": "shield",
            "anim": "skill",
            "applyBuff": {"id": "atk_up", "name": "Tăng Công", "turns": 2, "value": 0.25},
            "shieldAmount": 45,
        },
        {
            "id": "inner_heal",
            "name": "Hồi Xuân Tâm Pháp",
            "type": "heal",
            "desc": "Điều tức kinh mạch, hồi phục 65 HP cho bản thân.",
            "mpCost": 22,
            "cooldown": 3,
            "range": 0,
            "aoe": 0,
            "power": 0,
            "critBonus": 0,
            "sfx": "skill105.wav",
            "vfx": "heal",
            "anim": "skill",
            "healAmount": 65,
        },
    ]
    (DATA_OUT / "skills.json").write_text(json.dumps(skills, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[OK] skills.json ({len(skills)} skills)")


def write_encounters() -> None:
    encounters = [
        {
            "id": "bandit_ambush",
            "name": "Sơn Tặc Rừng Trúc",
            "desc": "Nhóm sơn tặc chặn đường ngoài Vô Danh Tiểu Thôn.",
            "rewardExp": 120,
            "rewardSilver": 80,
            "enemies": [
                {
                    "id": "e_bandit_1",
                    "name": "Sơn Tặc Đao Thủ",
                    "sprite": "./assets/sprites/Z317_stand1_01.png",
                    "maxHp": 110,
                    "atk": 24,
                    "def": 8,
                    "spd": 11,
                    "moveRange": 2,
                    "attackRange": 1,
                    "gx": 5,
                    "gy": 1,
                },
                {
                    "id": "e_bandit_2",
                    "name": "Sơn Tặc Lâu La",
                    "sprite": "./assets/sprites/Z317_stand1_01.png",
                    "maxHp": 90,
                    "atk": 20,
                    "def": 6,
                    "spd": 10,
                    "moveRange": 2,
                    "attackRange": 2,
                    "gx": 5,
                    "gy": 3,
                },
            ],
        },
        {
            "id": "shadow_assassins",
            "name": "Hắc Y Sát Thủ",
            "desc": "Hai thích khách áo đen phục kích trong hẻm Đại Lương.",
            "rewardExp": 220,
            "rewardSilver": 150,
            "enemies": [
                {
                    "id": "e_ass_1",
                    "name": "Ảnh Sát Thủ",
                    "sprite": "./assets/sprites/Z136_stand1_01.png",
                    "maxHp": 130,
                    "atk": 32,
                    "def": 10,
                    "spd": 15,
                    "moveRange": 3,
                    "attackRange": 1,
                    "gx": 5,
                    "gy": 0,
                },
                {
                    "id": "e_ass_2",
                    "name": "Độc Châm Thủ",
                    "sprite": "./assets/sprites/Z136_stand1_01.png",
                    "maxHp": 115,
                    "atk": 27,
                    "def": 9,
                    "spd": 13,
                    "moveRange": 2,
                    "attackRange": 3,
                    "gx": 6,
                    "gy": 2,
                },
            ],
        },
        {
            "id": "sword_master_duel",
            "name": "Luận Kiếm · Vân Kiếm Thu",
            "desc": "So tài kiếm pháp với lãng khách kỳ cựu tại Đại Lương Thành.",
            "rewardExp": 350,
            "rewardSilver": 260,
            "enemies": [
                {
                    "id": "e_boss_van",
                    "name": "Vân Kiếm Thu",
                    "sprite": "./assets/sprites/Z103_stand1_01.png",
                    "maxHp": 240,
                    "atk": 38,
                    "def": 14,
                    "spd": 16,
                    "moveRange": 3,
                    "attackRange": 2,
                    "gx": 5,
                    "gy": 2,
                },
            ],
        },
    ]
    (DATA_OUT / "encounters.json").write_text(json.dumps(encounters, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[OK] encounters.json ({len(encounters)} encounters)")


def main() -> None:
    copy_audio()
    write_skills()
    write_encounters()


if __name__ == "__main__":
    main()
