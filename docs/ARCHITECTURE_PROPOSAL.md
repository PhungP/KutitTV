# KutitTV — Đề xuất kiến trúc (dự thảo, chờ duyệt)

> **CẬP NHẬT 2026-12-02 (sau spike trên TV LG 75NANO76SQA, webOS 22):** nội dung dưới đây được viết **trước** khi có số đo. Nhiều mục "Chưa biết" đã có kết quả (UPnP/SSDP, listen, CORS, định dạng FLAC 24/192, hạn mức localStorage, nền) — xem `SPIKE_RESULTS_2026-12-02.md`. Các mục còn thật sự chưa biết: USB, standby, Magic Remote, các phiên bản webOS khác.


Ngày 2026-12-02 · Trạng thái: **đề xuất; các giả định ghi [CHƯA ĐO] phải qua spike S1–S6 trước khi chốt.** Không có mã ứng dụng nào được viết ở Phase 0.

## 1. Ràng buộc quyết định kiến trúc

| Ràng buộc | Nguồn | Hệ quả |
|---|---|---|
| Web app thuần (`type:"web"`), Chromium 53–132 tùy webOS, **không UDP/TCP thô** | L web-engine; không có API | Mọi mạng không-HTTP đi qua JS service hoặc bị loại |
| JS service "không chạy liên tục", Node 8–20, chỉ module thuần JS, **`dgram`/`net` chưa biết** | L js-service-* | Service là **tùy chọn**, không phải xương sống như Kutit |
| App ẩn → tạm dừng, có thể bị kill; **không có tài liệu nhạc nền** | L app-lifecycle; forum | Trạng thái phát phải **tự lưu liên tục** và khôi phục được |
| USB: không có API công khai; chỉ `mediaindexer`/`pdm` (OSE) hoặc `file://` chưa biết | forum LG, OSE | Lớp nguồn là **adapter**, không đặt USB làm giả định |
| Một `<audio>`, không `createMediaElementSource`, gapless chưa biết | L multi-sound-playback | AudioPlayer đơn giản, API trừu tượng cho phép thay engine |
| CORS bắt buộc | L FAQ | Nguồn HTTP phải có CORS hoặc đi qua service |
| Không chứng chỉ ký, Dev Mode có hạn | L developer-mode-app | Phân phối ban đầu bằng IPK cài tay |

## 2. Nguyên tắc

1. **Lõi thuần, không DOM/socket** (học từ Kutit): chạy test bằng Node trên Mac. `core/` không import `webOS`, không `window`.
2. **Mọi thứ phụ thuộc nền tảng sau một giao diện (port)** và một **bản ghi năng lực** do spike điền: `caps = {usbMediaIndexer, usbFileUrl, serviceDgram, serviceHttpClient, serviceListen, gapless, formats{...}}`. UI **chỉ hiện tính năng khi `caps` chứng minh** — không có giao diện UPnP giả.
3. Không viết dồn: AudioPlayer không biết UI; UI chỉ nghe sự kiện từ PlaybackController.
4. Tối thiểu hóa framework: HTML/CSS/JS thuần, `<div>` cửa sổ hóa; không bundler nặng (chỉ bước transpile nếu hạ xuống webOS < 22).
5. Mã nguồn tránh `?.`, `??`, `fs.promises` mặc định (để chạy được Chromium 79 / Node 8); kiểm tự động bằng test dạng `ui-guard` của Kutit.

> **Quyết định 2026-12-02:** không hỗ trợ USB (bỏ `MediaIndexerUsbSource`, `FileUrlUsbSource`, quét thư mục USB). Nguồn chính: DLNA/UPnP (duyệt SOAP từ app hoặc service), HTTP. Sơ đồ dưới giữ nguyên để tham khảo; các adapter USB sẽ không được cài đặt.

## 3. Sơ đồ module

```
UI (main thread, 1920×1080, D-pad + Magic Remote)
  screens/  Home Library Artists Albums Genres Folders Search Favorites Playlists NowPlaying Queue Settings
  focus/    FocusManager (5-way) + PointerMode (cursorStateChange)
  i18n/     vi, en
       │  events / commands (không gọi trực tiếp audio)
App layer (main thread)
  PlaybackController ─ AudioPlayer (port) ─┬─ HtmlAudioPlayer   [Mô hình A]
         │                                  └─ UpnpRendererPlayer [Mô hình B, nếu S2]
  QueueManager      (từ Kutit queue.js)
  LibraryManager    (từ Kutit library.js, tách lưu trữ + chỉ mục tăng dần)
  SearchEngine      (chỉ mục chuẩn hóa, tìm theo tiền tố/token)
  PlaylistManager   (playlist, yêu thích, lịch sử, danh sách thông minh có cache)
  ArtworkManager    (LRU nhỏ, giải mã ngoài luồng chính, giới hạn kích thước)
  MetadataReader    (từ Kutit tags.js, nguồn byte qua port)
  StorageManager    (port: IndexedDB | localStorage | DB8; có version + ghi nguyên tử)
  SourceManager     (port → nhiều Source adapter)
Platform adapters (webOS)
  WebOsKeys, WebOsLifecycle, WebOsNetwork(connectionmanager), WebOsAudioSystem(setMuted/volumeUp/Down)
  Source adapters:  MediaIndexerUsbSource [S1] | FileUrlUsbSource [S1] | HttpSource (CORS) | ServiceDlnaSource [S2]
  JS service "<appId>.net" (tùy chọn) : SSDP (dgram), SOAP/HTTP client, Range proxy      [S2]
```

## 4. Luồng chính

**Phát (Mô hình A):** UI → `PlaybackController.play(trackId)` → `QueueManager` chọn bài → `HtmlAudioPlayer.load(url)` (URL từ Source: `file://…` hoặc `http(s)://…`) → sự kiện `playing/timeupdate/ended/error` → PlaybackController phát lại bản trạng thái duy nhất cho UI. Trạng thái "Playing" chỉ đặt khi `<audio>` phát sự kiện `playing` (không đặt từ lệnh). Hết bài → bài kế (tải ngay `src` kế tiếp; **chưa gapless**, đo khoảng lặng ở S3).

**Trạng thái bền:** ghi `{queue ids, index, position, repeat, shuffle}` mỗi N giây và khi `visibilitychange`/`webOSRelaunch`; mở lại → khôi phục **ở trạng thái tạm dừng** (không tự phát).

**Quét thư viện (không treo UI):** `Scanner` chạy theo lô nhỏ (`await` nhường luồng chính mỗi ~20 ms), hủy được, có tiến độ thật, ghi tăng dần vào chỉ mục. Với `MediaIndexerUsbSource` thì dùng danh sách có tag sẵn, chỉ đọc thêm khi thiếu (ảnh, codec, bit depth).

**Danh sách lớn:** cửa sổ hóa (số phần tử DOM cố định ~ 30–60), index theo artist/album/genre dựng một lần và cập nhật tăng dần; danh sách thông minh dùng bộ đếm phiên bản để chỉ tính lại khi thư viện đổi.

**Hình thức lưu:** chỉ mục thư viện → IndexedDB nếu S5 đạt, nếu không localStorage (≤ 16 MB, cắt/nén như `idbstore.js` của Kutit); cài đặt/playlist/yêu thích nhỏ → localStorage; **mất khi cập nhật/gỡ app** (packaged) → phải thông báo và có xuất/nhập tay (không qua điện thoại).

## 5. Mô hình B (UPnP) — chỉ khi S2 đạt

- JS service `<appId>.net`: SSDP `M-SEARCH` bằng `dgram`; SOAP Browse/AVTransport bằng `http`; trả kết quả cho app qua Luna (`webOS.service.request`). Ưu tiên **không host server trên TV**: loa kéo URL của NAS (đường `direct` của Kutit). Chỉ khi nguồn là USB mới cần `net.listen` (chưa biết, nghiêng không).
- Tái dùng nguyên `upnp.js`, `avtransport.js`, `dlna.js`, `registry.js`, `profiles.js` (transport inject). Chỉ viết adapter `http`/`dgram` và máy theo dõi renderer (học từ `session.js`).
- Vì service có thể bị dừng: **app** giữ hàng đợi + phiên (nguồn sự thật), service chỉ là cầu nối; hồi phục theo backoff của Kutit (1/2/4/8/15 s, tối đa 5 lần).
- Hồ sơ loa: chỉ có JBL L75ms (từ Kutit, trên Samsung). Loa khác = `unverified`. Không tuyên bố bit-perfect.

## 6. Giao diện (định hướng Phase 1, chưa thiết kế chi tiết)

- Typography-first, tối, khoảng trống lớn; canvas **1920×1080** (giới hạn web app LG); chữ ≥ 20 px, mục chọn ≥ 75 px; artwork là điểm nhấn ở Now Playing.
- Lề an toàn tự đặt (LG không tài liệu overscan); chống lưu ảnh OLED (từ Kutit `oled.js`, đánh giá lại).
- Focus: `FocusManager` 5-way (37–40/13/461), phím media 415/19/413/417/412 chỉ khi có (remote thường); Magic Remote: `cursorStateChange`, con trỏ OK = hoạt động như `Enter`. Back ở màn gốc theo checklist webOS 23–25. Không đòi chuột/bàn phím cho chức năng cơ bản (nhập tìm kiếm: bàn phím hệ thống/ảo có dấu Việt — cần xác minh).
- Không dùng animation nặng; chỉ `opacity`/`transform` ngắn.

## 7. Kế hoạch theo giai đoạn (dự kiến)

| Phase | Nội dung | Cổng |
|---|---|---|
| **P0 (hiện tại)** | Báo cáo + kiến trúc | **Chủ dự án duyệt** |
| **P0.5 — Spike** | S1–S6 trên TV thật (app thử tối giản, Dev Mode) | **Cần phép cài lên TV**; kết quả → cập nhật `caps` và các tài liệu này |
| P1 | Thiết kế UI/kiến trúc chi tiết, prototype màn hình bằng dữ liệu giả trong Simulator | duyệt thiết kế |
| P2 | Music Engine + test Node (chạy cả Node 8/12 nếu hỗ trợ) | test xanh |
| P3 | Thư viện theo nguồn **đã chứng minh** | thử TV thật |
| P4 | UPnP (chỉ khi S2) | thử TV thật |
| P5–P6 | Hiệu năng, soak ≥ 8 giờ, IPK, tài liệu | báo cáo trung thực |

## 8. Rủi ro còn mở (xếp theo mức nghiêm trọng)
1. **USB không đọc được** → mất tính năng trọng tâm "TV tự đọc USB".
2. **Service không có `dgram`/`http`/`listen`** → mất UPnP Control Point.
3. Không nhạc nền/standby → nhạc dừng khi rời app (đối lập kỳ vọng nhạc nền).
4. 24-bit/hi-res không giải mã được qua `<audio>` → "Hi-Res" chỉ ghi nhận, không phát.
5. IndexedDB/localStorage quota thấp hoặc không bền → thư viện lớn phải quét lại.
6. webOS 4/5 (Chromium 53/68, Node 0.12/8) cần transpile → tăng chi phí/test.
7. Yêu cầu `requiredACG` từ webOS 27, nhóm quyền cho USB/mạng chưa rõ → có thể chặn phát hành store.
