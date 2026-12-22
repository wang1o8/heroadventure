# Giang Hồ Ký — Web RPG 2.5D/Isometric (Hoàn chỉnh Phase 1 → Phase 4)

Phiên bản Web Game RPG 2.5D/Isometric dựng lại từ bộ tài nguyên tại `D:\hero_assets\` bằng **TypeScript + Vite + PixiJS 8 (WebGL)**.

## Tổng quan 4 giai đoạn đã hoàn thành

- **Phase 1 — Engine Bản đồ, Camera & Di chuyển**:
  - PixiJS 8 WebGL, pre-bake lớp `Ground` vào offscreen chunk cache `1024×1024`.
  - Y-sort động chuẩn xác cho tường, nhà, cây, nhân vật chính & NPC; không cắt cụt vật thể cao nhờ công thức `pivot` + `offsets.json` + AABB culling dư biên `+256px` + fade xuyên vật che khuất.
  - Lưới va chạm kết hợp `Ground*`, `_Block`, `Wall*`, `Building*`, `InteractiveObject`, `DoorObject` & `GatewayObject` (có chế độ Debug `C`).
  - Tìm đường **A\*** 8 hướng + Camera `CameraFollowTarget` / `CameraFollowBorder` có zoom quanh con trỏ.
- **Phase 2 — Chuyển Map, World Map, NPC, Hội thoại & Quan hệ**:
  - Bản đồ thế giới (`M`) dùng `Map_Combined_Preview.png` + tra tuyến **BFS** trên toàn bộ 449 map (`routes.json`).
  - Spawn NPC với **sprite thật** (`Sprite/Z*_stand1_01.png`) và **chân dung thật** (`portraits_assets_all.bundle`).
  - Hội thoại phân nhánh có hiệu ứng gõ chữ, khóa/mở theo điểm hảo cảm, bảng Quan Hệ (`P`) lưu tự động qua `localStorage`.
- **Phase 3 — Chiến đấu (Combat) theo lượt, Võ công, Buff/Debuff, VFX & Âm thanh**:
  - Đấu trường lưới chiến thuật `7×5` (`B`), AI kẻ địch, thứ tự lượt theo Tốc độ.
  - 5 chiêu thức võ công, hiệu ứng **Phá Giáp**, **Xuất Huyết (DoT)**, **Tăng Công**, **Lá chắn**, **Hồi HP**, **Bạo kích**.
  - Hoạt ảnh thật `Z126_attack_*` / `Z126_skill_*`, VFX vòng năng lượng, rung màn hình, số sát thương bay và SFX `.wav` thật từ `AudioClip/`.
- **Phase 4 — Nhân vật, Túi đồ, Trang bị, Nhiệm vụ & Save/Load**:
  - Bảng Hành Nang & Nhiệm Vụ (`I`) với 3 tab: **Nhân vật & Trang bị**, **Túi đồ**, **Nhiệm vụ**.
  - Chỉ số trang bị cộng trực tiếp vào **Đấu trường Phase 3**; lên cấp tự động khi nhận đủ EXP.
  - Nhiệm vụ liên kết tự động với **hội thoại NPC** và **chiến thắng Combat**; thưởng EXP, Bạc và trang bị hiếm.
  - Tự động & thủ công **Save/Load** (cấp độ, chỉ số, túi đồ, trang bị, nhiệm vụ, hảo cảm, vị trí map hiện tại) qua `localStorage`.

## Cách chạy

```powershell
cd D:\hero_assets\web-game
npm run dev
```

Mở trình duyệt tại `http://localhost:5173`.

## Phím điều khiển

| Phím | Chức năng |
|------|-----------|
| `WASD` / `↑↓←→` | Di chuyển (`Shift` chạy nhanh) |
| `Click chuột` | Tìm đường A\* / Click NPC để lại gần trò chuyện |
| `E` | Tương tác NPC / Qua cổng chuyển map |
| `M` | Bản đồ thế giới & Tra tuyến BFS |
| `P` | Bảng Quan Hệ NPC |
| `B` | Vào Đấu trường Chiến đấu (`1`–`5` chọn skill, `Space` qua lượt) |
| `I` | Nhân vật, Trang bị, Túi đồ, Nhiệm vụ & Save/Load |
| `C` | Bật/tắt lưới va chạm Debug |
| `G` | Bật/tắt Xuyên vật |
| `F` / `R` | Bám camera / Xem toàn cảnh |
| `Esc` | Đóng cửa sổ hiện tại |

## Export thêm bản đồ

```powershell
python scripts/convert_data.py --maps 10020 10040 20100
python scripts/convert_data.py --all
```
