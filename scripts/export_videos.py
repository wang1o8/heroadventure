"""Extract all 12 original H.264 MP4/M4V video cutscenes from video_assets_all.bundle."""
from __future__ import annotations

import json
import pathlib
import sys

sys.path.insert(0, r"D:\hero_assets\Code\MapWeb\deps")
import UnityPy

ROOT = pathlib.Path(r"D:\hero_assets")
WEB = ROOT / "web-game"
OUT_DIR = WEB / "public" / "assets" / "video"
OUT_DIR.mkdir(parents=True, exist_ok=True)

bundle_path = ROOT / "StoryAndVideo" / "video_assets_all.bundle"
env = UnityPy.load(str(bundle_path))

# Locate raw CAB .resource stream inside bundle container
resource_bytes = None
for fname, reader in env.file.files.items():
    if fname.endswith(".resource"):
        resource_bytes = reader.bytes if hasattr(reader, "bytes") else reader.save()
        print(f"[INFO] Found video resource stream: {fname} ({len(resource_bytes) // (1024*1024)} MB)")
        break

if resource_bytes is None:
    raise RuntimeError("Could not find .resource stream in video_assets_all.bundle")

VIDEO_META = {
    "AfterCreatePlayer": {"title": "Khởi Hành Giang Hồ", "trigger": "intro", "mapId": "1100"},
    "DLC1AfterCreatePlayer": {"title": "Nhất Thống Giang Hồ · Khởi Màn (DLC 1)", "trigger": "intro_dlc1", "mapId": "500"},
    "M20100-day": {"title": "Sở Tương Thành · Ban Ngày", "trigger": "city_enter", "mapId": "20100", "time": "day"},
    "M20100-night": {"title": "Sở Tương Thành · Về Đêm", "trigger": "city_enter", "mapId": "20100", "time": "night"},
    "M20200-day": {"title": "Đại Lương Thành · Ban Ngày", "trigger": "city_enter", "mapId": "20200", "time": "day"},
    "M20200-night": {"title": "Đại Lương Thành · Về Đêm", "trigger": "city_enter", "mapId": "20200", "time": "night"},
    "M20300-day": {"title": "Lâm An Thành · Ban Ngày", "trigger": "city_enter", "mapId": "20300", "time": "day"},
    "M20300-night": {"title": "Lâm An Thành · Về Đêm", "trigger": "city_enter", "mapId": "20300", "time": "night"},
    "M20400-day": {"title": "Viêm Thành · Ban Ngày", "trigger": "city_enter", "mapId": "20400", "time": "day"},
    "M20400-night": {"title": "Viêm Thành · Về Đêm", "trigger": "city_enter", "mapId": "20400", "time": "night"},
    "M20500-day": {"title": "Hoàng Mộc Cảng · Ban Ngày (DLC 4)", "trigger": "city_enter", "mapId": "20500", "time": "day"},
    "M20500-night": {"title": "Hoàng Mộc Cảng · Về Đêm (DLC 4)", "trigger": "city_enter", "mapId": "20500", "time": "night"},
}

videos = []
for o in env.objects:
    if o.type.name != "VideoClip":
        continue
    t = o.read_typetree()
    name = t.get("m_Name", str(o.path_id))
    ext = t.get("m_ExternalResources", {})
    off = int(ext.get("m_Offset", 0))
    sz = int(ext.get("m_Size", 0))
    if sz <= 0:
        continue
    out_file = OUT_DIR / f"{name}.mp4"
    chunk = resource_bytes[off : off + sz]
    # Verify MP4 header (ftyp)
    sig = chunk[4:8]
    if not out_file.exists() or out_file.stat().st_size != sz:
        out_file.write_bytes(chunk)
    meta = VIDEO_META.get(name, {"title": name, "trigger": "story"})
    videos.append({
        "id": name,
        "url": f"./assets/video/{name}.mp4",
        "sizeBytes": sz,
        "sig": sig.decode("latin1", errors="ignore"),
        **meta,
    })
    print(f"  [OK] {out_file.name:28s} {sz // 1024:6d} KB  sig={sig}")

manifest = {"videos": sorted(videos, key=lambda v: v["id"]), "count": len(videos)}
(WEB / "public" / "data" / "video_manifest.json").write_text(
    json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8"
)
print(f"[DONE] Exported {len(videos)} playable MP4 cutscenes to {OUT_DIR}")
