# KutitTV — Bảng phân loại tính năng Kutit → webOS

> **CẬP NHẬT 2026-12-02 (sau spike trên TV LG 75NANO76SQA, webOS 22):** nội dung dưới đây được viết **trước** khi có số đo. Nhiều mục "Chưa biết" đã có kết quả (UPnP/SSDP, listen, CORS, định dạng FLAC 24/192, hạn mức localStorage, nền) — xem `SPIKE_RESULTS_2026-12-02.md`. Các mục còn thật sự chưa biết: USB, standby, Magic Remote, các phiên bản webOS khác.


Ngày 2026-12-02 · nguồn: đọc source `ref/Kutit` @ `560d1ed` (v1.9.1) và tài liệu của Kutit; nền tảng webOS theo `PLATFORM_COMPATIBILITY.md`.

**Nhóm:** **1** dùng lại trực tiếp · **2** chuyển đổi sang JS/webOS (đổi lớp tích hợp, giữ logic) · **3** viết lại bằng API webOS · **4** webOS không hỗ trợ / chưa đủ bằng chứng · **5** cần phương án thay thế.
**Trạng thái Kutit** lấy đúng nhãn trong `docs/FEATURE_IMPLEMENTATION_STATUS.md` của Kutit: *TV VERIFIED* = chủ Kutit xác nhận trên Samsung S95B; *NODE TESTED* = chỉ test Node; *MOCKED*. **Không** có mục nào đã chạy trên LG.
Kutit chạy Node/Chromium 85; webOS 6 là Chromium 79 / Node 8 → "dùng lại trực tiếp" nghĩa là **cú pháp tương thích**, vẫn phải chạy lại test trên đúng Node (Phase 2).

## A. Lõi logic thuần (`src/core`, UMD, không DOM/socket)

| Module Kutit | Chức năng | Nhóm | Ghi chú / lý do | Trạng thái Kutit |
|---|---|---|---|---|
| `xml.js` | Parser XML không DOM (tránh `DOMParser`) | **1** | Thuần; cần cho SOAP/DIDL nếu có UPnP | NODE TESTED |
| `queue.js` | Hàng đợi, lặp off/all/one, xáo, prev (>3 s restart) | **1** | Thuần, có 58 dòng test; lưu/khôi phục là việc của StorageManager | TV VERIFIED |
| `library.js` | Chỉ mục, nghệ sĩ/album/thể loại, tìm kiếm, yêu thích, lịch sử, thói quen, danh sách thông minh, playlist | **2** | Logic thuần nhưng ràng buộc `localStorage` sync + trần 4,5 MB; cần thay lớp lưu và tách chỉ mục tăng dần (brief §6). Bộ nhớ đệm `norm()` hợp lý | TV VERIFIED (6.450 bài) |
| `idbstore.js` | Lưu chỉ mục lớn trong IndexedDB, giữ API sync | **2** | IndexedDB trên webOS **chưa biết** quota/độ bền (S5) | NODE TESTED |
| `scanner.js` | Quét qua fs adapter `list/open/read`, chỉ đọc header | **2** | Adapter là điểm cắm; adapter USB webOS phụ thuộc S1 | TV VERIFIED (USB Samsung) |
| `tags.js` | ID3, FLAC, WAV, DSF, DFF, M4A (ALAC/AAC), Ogg Vorbis/Opus, lời, ảnh nhúng — đọc theo `read(offset,len)` | **1** | Thuần byte. Rất giá trị vì webOS không có API đọc tag. Cần nguồn byte (S1) | MP3/FLAC/WAV/DSF TV VERIFIED; M4A/Ogg/Opus/DFF NODE TESTED |
| `covers.js`, `artsearch.js` | Ảnh bìa do người dùng chọn; tìm MusicBrainz/CAA/Deezer/iTunes (builder + parser) | **2** | Logic thuần; phần HTTP hiện do service làm → trên webOS gặp CORS (xem nhóm 5). Điều khoản dùng ảnh Deezer/iTunes mơ hồ (Kutit tự ghi) | TV VERIFIED một phần |
| `lyrics.js` | LRC/txt, giải mã, dòng hiện tại | **1** | Thuần | NODE TESTED |
| `settings.js`, `applog.js`, `perf.js`, `updates.js` (so sánh version, SHA-256) | Cài đặt, nhật ký che bí mật, số đo | **1** | `updates.js` kiểm cập nhật GitHub: **không áp dụng** (xem D) | TV VERIFIED |
| `backup.js`, `qr.js` | Sao lưu qua điện thoại + QR | **4** (mặc định) | Cần máy chủ cục bộ nhận kết nối từ điện thoại (nhóm D) và **đi ngược** mục tiêu "không phụ thuộc điện thoại". Không đưa vào MVP | NODE TESTED |
| `profiles.js`, `registry.js` | Hồ sơ tương thích loa, 6 mức xác minh, registry theo UDN | **1** (nếu có Mô hình B) | Dữ liệu + logic thuần. Chỉ có hồ sơ JBL L75ms; không suy cho loa khác | TV VERIFIED (1 loa) |
| `playback.js` | Máy trạng thái "Playing chỉ khi renderer báo" | **2** | Mô hình B: giữ. Mô hình A: nguồn sự thật là sự kiện của `<audio>` — cần viết lại nguồn trạng thái, giữ ý tưởng | TV VERIFIED |
| `range.js`, `netguard.js` | Parser Range, chặn chuyển hướng loopback | **1** nhưng chỉ dùng nếu TV host server | Hết dùng nếu không có server trên TV | NODE TESTED |

## B. Mạng UPnP/DLNA (phụ thuộc spike S2)

| Module Kutit | Chức năng | Nhóm | Ghi chú | Trạng thái Kutit |
|---|---|---|---|---|
| `ssdp.js` (dựng/đọc gói) | M-SEARCH, phản hồi | **1** (phần thuần) | Gửi/nhận gói là việc khác | TV VERIFIED (qua Tizen socket) |
| `app/workers/net.js` | SSDP qua `tizentvwasm.SocketsManager` | **3** → có thể **4** | API Tizen. Trên webOS cần `dgram` trong JS service; **không có tài liệu** → nếu S2 hỏng thì **không có UPnP discovery** | TV VERIFIED (Tizen) |
| `upnp.js`, `avtransport.js` | Mô tả thiết bị, SOAP engine, AVTransport/RenderingControl, DIDL | **1** nếu SOAP chạy được ở service (`http`) hoặc web app (CORS) | Transport được inject → dễ thay | TV VERIFIED (JBL) |
| `dlna.js` | ContentDirectory Browse + DIDL, crawl có hủy | **1** (+ transport) | Chưa chạy trên webOS; đã chạy với MinimServer 6.453 bài trên Tizen | TV VERIFIED |
| `webdav.js`, `cloud.js`, `sources.js` | WebDAV, Google Drive/OneDrive, danh sách nguồn | **2** | Cần HTTP không CORS (service) hoặc server cho phép CORS. OAuth device flow qua QR trên điện thoại là phụ thuộc điện thoại | WebDAV MOCKED; cloud MOCKED + NOT VERIFIED |

## C. Phát nhạc và service

| Module Kutit | Chức năng | Nhóm | Ghi chú |
|---|---|---|---|
| `app/service/session.js` | Hàng đợi + giám sát loa + phục hồi (backoff 1–15 s, tối đa 5 lần), sang bài tự động | **3** | Sống trong service Node nền (Tizen: sống khi app ẩn). webOS: service "không chạy liên tục" → không giả định. Giữ **thuật toán phục hồi** làm tham chiếu |
| `app/service/mediaserver.js` | Máy chủ HTTP GET/HEAD/Range từ USB, token 12 byte, cùng /24 | **4** (cho app store) | Chưa có tài liệu `net.listen` trên service; nguồn USB chưa chắc đọc được. Với nguồn DLNA, **không cần**: renderer kéo thẳng URL nguồn |
| Đường `direct` URL (trường `direct` ở `queueops`) | Cho loa kéo thẳng từ DLNA/NAS, TV không host | **1** | Cách duy nhất bỏ được server trên TV |
| `app/workers/media.js` | TCP server trong Worker Tizen | **4** | Tizen-only |
| (không có trong Kutit) | **Phát trên chính TV bằng `<audio>`** | **3 — mới hoàn toàn** | Kutit không giải mã. `AudioPlayer` KutitTV là module mới; không có mã nào để port |
| (không có) | Gapless, ReplayGain, EQ, crossfade | **4** | Kutit cố ý không làm; webOS: gapless không có tài liệu, một `<audio>`, không `createMediaElementSource` |
| `speakerops.js`, `queueops.js` | UI chọn loa, thao tác hàng đợi | **2** | Logic tách khỏi UI một phần; kiểm tra khi viết lại UI |

## D. Nền tảng/hệ thống Tizen

| Chức năng Kutit | Nhóm | Ghi chú |
|---|---|---|
| `tizen.filesystem` đọc USB, `addStorageStateChangeListener`, `.device_info_<uuid>` nhận diện ổ | **3** → có thể **4** | Thay bằng `mediaindexer`/`pdm`/`file://` **nếu** S1 đạt; nếu không, **không có USB** |
| `tizen.application.launchAppControl`, `tvinputdevice.registerKeyBatch` | **3** | Phím: webOS dùng `keyCode`; không có API đăng ký phím media (Magic Remote không có phím media) |
| `config.xml`, `tizen:service`, ký chứng chỉ | **3** | → `appinfo.json`, `services.json`, `ares-package`; không cần chứng chỉ |
| Kiểm cập nhật OTA / tự cài | **4** | Phân phối webOS: Dev Mode hoặc LG Content Store; không tự cập nhật |
| Chạy khi Home/standby (nhạc nền do service) | **5** | webOS: không có tài liệu; nhiều khả năng app ẩn bị tạm dừng. Phương án: giữ app foreground; hiển thị "Đang phát" toàn màn hình |
| Điều khiển volume, tắt tiếng loa | **2** | Mô hình B: RenderingControl của **loa** (không phụ thuộc TV). Mô hình A: chỉ `setMuted/volumeUp/volumeDown`, không đọc được mức |
| `webapis.network` lấy IP | **3** | `connectionmanager/getStatus` (một số firmware không trả IP) |

## E. Giao diện

| Chức năng | Nhóm | Ghi chú |
|---|---|---|
| Màn hình Home, Library (Album/Nghệ sĩ/Bài/Thư mục/Thể loại/Yêu thích/Lịch sử/Thói quen/Tìm), Playlist, Queue, Now Playing, Settings (`libui.js`, `nowplaying.js`, `screens.js`, `settingsui.js`) | **2** (logic) / **UI viết lại** | Brief: **không bê giao diện Android/Kutit sang**, thiết kế typography-first riêng. Tham khảo cách làm: cửa sổ hóa danh sách (7 dòng/trang), lưới bìa 5×2, chữ chạy khi chọn, tránh `inset` (Chromium cũ) |
| 3 kiểu giao diện (Gốc/Typography/Gallery), vinyl SVG | **4** (không mang sang) | KutitTV chỉ một phong cách |
| Focus D-pad (13 trạng thái được "bò" tự động, 0 ngõ cụt) | **2** | Ý tưởng + bộ kiểm "bò focus" tái dùng được; thêm chế độ con trỏ Magic Remote (Kutit không có) |
| Bàn phím ảo (chỉ Latin/số, không dấu tiếng Việt) | **5** | Dùng bàn phím hệ thống webOS (`webOS.keyboard`, chưa xác minh) hoặc tự vẽ, cần hỗ trợ dấu Việt |
| i18n vi/en (`lang/*.json`) | **1** | Dữ liệu chuỗi dùng lại được |
| Chống lưu ảnh OLED (`oled.js`) | **2** | Hữu ích cho TV OLED LG; làm tối nửa màn hình chưa kiểm được trên Kutit |
| Độ phân giải cố định 1920×1080 | **1** | Khớp giới hạn web app LG; brief 4K UI **không đạt được** ở web app |

## F. Thử nghiệm và đóng gói
- Bộ test Node (`node --test`, 277 test: 271 đạt/2 lỗi thiếu file mẫu/4 bỏ qua) → **1** cho phần core/ops; test service (`service*.test.js`, `session*.test.js`, `mediaserver`) gắn Tizen/Node 12 → **3**.
- `scripts/build-release.sh` (Tizen CLI, ký) → **3** (`ares-package`).

## Tổng hợp rủi ro theo nhóm
- Dùng lại được nhiều nhất: tags, queue, library (sau tách lưu trữ), lyrics, covers builder, upnp/dlna/avtransport (nếu có transport).
- Viết lại hoàn toàn: **AudioPlayer trên TV**, lớp nguồn (USB), lớp mạng (SSDP), service, UI, focus Magic Remote.
- Không làm được hoặc không đủ bằng chứng: server HTTP trên TV, gapless/ReplayGain/DSD/ALAC, nhạc nền/standby, sao lưu qua điện thoại, OTA.
