> **Cập nhật 2026-12-02:** danh sách giới hạn hiện hành và đã kiểm chứng nằm ở `PHASE_6_RELEASE.md` §4; nội dung dưới đây là bản Phase 0.

# KutitTV — Giới hạn đã biết và điều chưa chứng minh (Phase 0)

> **CẬP NHẬT 2026-12-02 (sau spike trên TV LG 75NANO76SQA, webOS 22):** nội dung dưới đây được viết **trước** khi có số đo. Nhiều mục "Chưa biết" đã có kết quả (UPnP/SSDP, listen, CORS, định dạng FLAC 24/192, hạn mức localStorage, nền) — xem `SPIKE_RESULTS_2026-12-02.md`. Các mục còn thật sự chưa biết: USB, standby, Magic Remote, các phiên bản webOS khác.


Ngày 2026-12-02. Mỗi dòng: **giới hạn** · nguồn · phiên bản · chắc chắn · cách kiểm chứng. Nhãn: **GIỚI HẠN** = có bằng chứng/tài liệu; **CHƯA BIẾT** = phải thử trên TV thật; **KHÔNG TUYÊN BỐ** = tuyên bố này bị cấm cho tới khi có bằng chứng.
Chưa có phép đo nào trên TV LG. Simulator không thay được TV thật cho USB/mạng/service/âm thanh.

## Giới hạn nền tảng (có tài liệu)

| # | Giới hạn | Nguồn | Phiên bản | Chắc chắn | Kiểm chứng |
|---|---|---|---|---|---|
| 1 | Web app đồ họa tối đa 1920×1080; "4K UI" không hỗ trợ (brief nêu 3840×2160) | L app-resolution | tất cả | Cao | đọc `innerWidth/innerHeight` trên TV 4K |
| 2 | Chỉ một `<audio>` mỗi app; không crossfade bằng 2 phần tử | L multi-sound-playback, FAQ | tất cả | Cao | tạo 2 phần tử, thử phát |
| 3 | `createMediaElementSource()` không hỗ trợ → không EQ/phổ tần trên luồng `<audio>` | L multi-sound-playback | tất cả | Cao | gọi và bắt lỗi |
| 4 | Volume chỉ `setMuted/volumeUp/volumeDown`; không đọc được mức/mute | L audio | tất cả | Cao | gọi trên TV |
| 5 | Phím Play/Pause/Stop/FF/RW không có trên Magic Remote; Channel ± không dành cho app; không có API đăng ký phím media | L magic-remote | tất cả | Cao | log `keyCode` |
| 6 | App ở nền có thể bị kill khi thiếu RAM, không có API ngăn | forum LG 3958 | tất cả | Cao | phát → Home → quan sát |
| 7 | CORS áp dụng; SOAP POST có `SOAPAction` bị preflight; đa số DLNA server không hỗ trợ | L FAQ CORS | tất cả | Cao (nguyên tắc) | `fetch` SOAP tới LAN |
| 8 | Không có API SSDP/UPnP/DLNA cho app bên thứ ba | L luna-service-introduction | tất cả | Cao | — |
| 9 | Không có API USB chính thức; LG nói app không truy cập USB (2023, 2025, 2026) | forum LG 2820, 27902, 28132 | mọi | Cao (lập trường) | spike S1 |
| 10 | Bảng LG không liệt kê ALAC, AIFF, DSD/DSF/DFF; Opus chỉ trong MKV; AAC chỉ trong container; FLAC ≤ 96 kHz/2 kênh; WAV ≤ 96 kHz; bit depth không nêu | L video-audio-* | 4.0–26 | Cao (bảng) | S3 |
| 11 | JS service: module native không dùng được; không giữ chạy liên tục; Node 0.12 (3–4.x, không ES6), 8 (5–6) | L js-service-basics/usage | theo bảng | Cao/Vừa | chạy trên TV |
| 12 | Mất dữ liệu `localStorage` khi cập nhật/gỡ app đóng gói hoặc factory reset | README mẫu WebStorage | — | Vừa | S5 |
| 13 | Dev Mode có hạn; hết hạn → app bị gỡ; con số giờ chưa xác nhận từ LG | L developer-mode-app | — | Cao (có hạn) / Thấp (số) | đọc "Remain Session" trên TV |
| 14 | `requiredACG` bắt buộc từ webOS 27; nhóm cho USB/socket chưa rõ | L acg-guide (qua tìm kiếm) | 26 / 27+ | Vừa | đọc lại tài liệu; thử trên TV 26/27 |
| 15 | Simulator: không có webOS 4/5; không Luna Audio; USB/mạng không có tài liệu; Luna service có báo cáo lỗi | L simulator-*, forum 11711 | — | Cao | — |

## Ngoài phạm vi theo quyết định chủ dự án
- **USB/ổ cứng gắn TV: không hỗ trợ** (2026-12-02). Hai mục A, B bên dưới được giữ lại chỉ để ghi nhận, không còn chặn MVP. Đã biết: `mediaindexer` không tồn tại, `pdm` bị từ chối trên webOS 22.

## Chưa biết (có thể làm hỏng phạm vi)

| # | Điều chưa biết | Nếu hỏng thì | Spike |
|---|---|---|---|
| A | `mediaindexer`/`pdm` có gọi được từ app Dev Mode/store? ACG cần? | Không có USB Library | S1 |
| B | `file:///tmp/usb/...` đọc được qua `<audio>`/`fetch`/Node `fs`? | Không có tag/ảnh/duyệt thư mục | S1 |
| C | JS service có `dgram` multicast, `http` client, `net.listen`? Vòng đời? | Không có UPnP; TV không host được | S2 |
| D | FLAC 24-bit, 24/96, 24/192, ALAC, AIFF, DSF, Opus, `.m4a` phát được? | Giảm danh sách định dạng hỗ trợ | S3 |
| E | Gapless giữa hai `<audio src>` liên tiếp? | Có khoảng lặng giữa bài | S3 |
| F | Autoplay khi chưa có tương tác? | Cần nút "Phát" ban đầu | S3 |
| G | Nhạc sống khi Home/đổi app/standby/Quick Start+? | Nhạc dừng khi rời app | S4 |
| H | Quota/độ bền IndexedDB; localStorage qua rút điện | Giới hạn kích thước thư viện | S5 |
| I | Đường ghi bền vững của JS service trên TV store | Service không lưu được | S5 |
| J | Phản hồi `getStatus` có `ipAddress` trên từng firmware | Không biết IP TV | S2/S6 |
| K | Mã `keyCode` thực trên Magic Remote vs remote IR (Simulator có thể khác) | Điều khiển sai | S6 |
| L | Bộ nhớ khả dụng thật cho app; ảnh hưởng với 10.000+ bài | Giảm cache/cửa sổ DOM | S5 |
| M | Nhập chữ: bàn phím hệ thống có dấu Việt? | Phải tự vẽ bàn phím | S6 |

## KHÔNG TUYÊN BỐ (cho tới khi có bằng chứng)

- **Bit-perfect**, "âm thanh gốc", "Hi-Res đúng bit" — đường giải mã/đầu ra là của TV, không đọc được, không chọn được.
- Hỗ trợ DSD/ALAC/AIFF; gapless; ReplayGain; phát nền; phát khi standby; điều khiển volume phần cứng.
- Mọi tính năng "hoạt động trên webOS": **hiện 0 bằng chứng thiết bị.** Kutit có bằng chứng Samsung S95B + JBL L75ms; không được chuyển sang LG.
- "Đã kiểm thử trên TV thật" — chưa và sẽ chỉ nói sau khi có kết quả từ TV LG, ghi model và phiên bản webOS.

## Giới hạn của chính báo cáo này

- Nội dung LG được thu thập bằng công cụ tóm tắt tự động; các bảng (Node/Chromium, định dạng, ACG) cần được đọc lại trực tiếp một lần.
- Một số trang LG (release history, FAQ web-storage) trả 404 hoặc không đọc được; số liệu bộ nhớ (~250 MB) và Dev Mode (50/1000 giờ) chỉ từ diễn đàn/cộng đồng.
- Không có số liệu thị phần phiên bản webOS → chưa thể kết luận phiên bản tối thiểu một cách có căn cứ.
- Test Kutit: 271/277 đạt, 2 lỗi thiếu file mẫu bị gitignore (`server/track.flac`, `playtest/track.mp3`), chạy trên Node 26, chưa chạy trên Node 8/12.
- Kutit chỉ có bằng chứng thiết bị cho Samsung S95B + một loa JBL; nhiều chức năng của Kutit mang nhãn NODE TESTED/MOCKED.
