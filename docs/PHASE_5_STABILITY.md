# KutitTV — Phase 5: Hiệu năng và ổn định

Ngày 2026-12-02 · **Soak 8 giờ KHÔNG hoàn thành.** Chủ dự án quan sát thấy không lỗi và quyết định bỏ qua; harness bị dừng sau ≈20 phút. Mục này ghi đúng những gì đã đo và những gì chưa.

## 1. Đã đo trên TV (webOS 22, 6.453 bài)
| Phép thử | Kết quả |
|---|---|
| Khởi động | Thư viện sẵn sàng **1,66 s** sau khi JS chạy (IndexedDB 0,94 s + dựng lại 0,46 s). Thời gian webOS mở app **chưa đo** |
| 2.000 phím ngẫu nhiên qua 12 màn | 7,9 s, 0 lỗi JS, DOM 76 → 77 phần tử |
| 30 lần Tiếp có phát thật + 150 lần Tiếp dồn | Cuối vẫn `playing`, 0 lỗi |
| Khoảng lặng đổi bài | trung vị **432 ms**, tối đa 1,7 s (n = 30) |
| Mở màn hình lớn | "Bài hát" 88 ms, "Nghệ sĩ" 14 ms (Phase 2) |
| Soak 20 phút (41 mẫu/30 s) | 87,8 % mẫu đang phát; 0 lần app không phản hồi; 0 lỗi JS; 24 lần đổi bài; heap 8,3–9,5 MB không có xu hướng tăng rõ ràng **trong 20 phút** (chưa đủ để kết luận rò rỉ); DOM 60–107 |

## 2. Lỗi tìm thấy bởi soak và đã sửa
Một bài kẹt ở `loading` **≈87 s** không lỗi, không thử lại: watchdog treo chỉ bật khi có sự kiện `waiting`, nên một lần tải không phát sinh sự kiện nào thì chờ mãi. Sửa: `HtmlAudioPlayer` bật watchdog ngay khi `load()` (15 s) → `stalled` → cơ chế thử lại 1/2/4 s có resume. 2 test mới (49 đạt). **Chưa kiểm lại trên TV bằng soak dài**; chỉ có test Node và E2E ngắn.

Ngoài ra trong 20 phút: 4 lần `unsupported` (3 lần tự bỏ qua) với các file trong hàng đợi — chưa xác định file nào/định dạng gì.

## 3. CHƯA đo (không được coi là đạt)
- **Phát liên tục ≥ 8 giờ**: rò rỉ bộ nhớ theo giờ, ổn định kết nối với NAS, hành vi khi TV tự tắt (LG có thể tự tắt sau 4 giờ không thao tác), screensaver, standby, Quick Start+.
- Server khởi động lại giữa chừng; rời app (Home) khi phát ra loa; Wi-Fi.
- Heap sau GC theo thời gian (harness có ghi nhưng chưa đủ điểm).

Harness và công cụ phân tích còn đó (`spike/tools/soak.js`, `soak-analyze.js`) nếu muốn chạy sau; nhật ký 20 phút: `soak/`.
