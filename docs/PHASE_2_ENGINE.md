# KutitTV — Phase 2: Music Engine

Ngày 2026-12-02 · Trạng thái: **engine đã viết, 36 test Node đạt, và đã kiểm chứng trên TV LG 75NANO76SQA (webOS 22) với MinimServer thật của chủ dự án.** Phần chưa kiểm chứng ghi rõ ở mục 6.

## 1. Việc đã làm
- **Rail gọn 12 → 6 mục** (xem PHASE_1_DESIGN.md). Crawl focus: 0 lỗi trong trình duyệt **và trên TV với 6.453 bài thật**.
- **Các module engine** (`app/js/engine/`, UMD, không DOM, chạy được bằng Node):

| Module | Vai trò | Ghi chú |
|---|---|---|
| `HtmlAudioPlayer` (AudioPlayer) | MỘT `<audio>`, factory tiêm vào; phân loại `MediaError` (network/decode/unsupported), watchdog treo 15 s, resume ở vị trí cũ | Không gapless, không bit-perfect (không tuyên bố) |
| `PlaybackController` | Cùng hợp đồng với `StubPlayer` + `status/error/dur`; "playing" **chỉ** đặt khi `<audio>` báo `playing`; retry 1/2/4 s có resume; bỏ qua bài lỗi (tối đa 5 liên tiếp); lưu phiên mỗi 5 s + khi tạm dừng/ẩn app; `restore()` mở lại **ở trạng thái tạm dừng** | `probe` phân biệt server chết với file hỏng (mục 3) |
| `Queue` (QueueManager) | **Bản sao nguyên văn** `queue.js` của Kutit (`js/vendor/`, có tiêu đề nguồn) | Không sửa Kutit; bản sao nằm trong KutitTV |
| `StorageManager` | Envelope có version, backend tiêm được: memory / localStorage / IndexedDB; không bao giờ ném lỗi | Thư viện → IndexedDB; phiên/yêu thích → localStorage |
| `LibraryManager` | Nguồn → `{tracks, albums, artists, genres, byId, rev}`; id ổn định theo URL; thêm tăng dần, idempotent; mảng được cập nhật **tại chỗ** | Metadata thiếu thì để trống/0, không bịa |
| `PlaylistManager` | Yêu thích, gần đây (giới hạn), danh sách người dùng; `view()` bỏ id không còn | Lưu bền |
| `ArtworkManager` | Giới hạn song song (3), dedup, LRU 200, negative cache 20 s | Mới dùng ở màn Đang phát |
| `MetadataReader` | Đọc tag qua HTTP `Range` bằng `tags.js` của Kutit | Có test; **chưa nối vào UI** |
| `NetworkSource` | `describe` (device.xml) + `scan` (Browse + crawl của Kutit `dlna.js`), transport XHR/fetch tiêm vào | **SSDP và UPnPController thuộc Phase 4** |
| `SearchEngine` | `core/search.js` từ Phase 1 (bỏ dấu, tiền tố) | Dựng lại khi `lib.rev` đổi |

- **Mã Kutit dùng lại không sửa:** `xml.js`, `upnp.js`, `dlna.js`, `tags.js`, `queue.js` (sao vào `app/js/vendor/`).
- **Chế độ thật:** đặt `server` (URL device.xml của UPnP MediaServer) trong `localStorage['kutittv.settings.v1']`. Chưa đặt → chế độ **mẫu** như Phase 1 (nhãn "DỮ LIỆU MẪU"). **Chưa có UI nhập địa chỉ** (Phase 4: SSDP tự tìm).

## 2. Bằng chứng trên TV thật (webOS 22, Ethernet, MinimServer 192.168.x.17)
| Thử | Kết quả đo |
|---|---|
| Quét thư viện qua SOAP từ app | **6.453 bài trong 18,5 s**, 0 lỗi; lưu IndexedDB; mở lại app: thư viện nạp từ IndexedDB |
| Phát FLAC **24-bit/192 kHz** | `<audio>` báo playing, vị trí tăng (2,7 s sau 4 s), dur đúng |
| Seek, tạm dừng/tiếp tục, Tiếp, Trước (<3 s → bài trước) | Đúng (seek 60 → 62 s) |
| Khôi phục phiên: phát bài, seek 40 s, tạm dừng, **tải lại app** | Mở lại: `paused`, đúng bài, `pos 42`, hàng đợi 2, **không tự phát** |
| `.dff` (DSD) | `unsupported` → tự **bỏ qua** sang bài kế và phát |
| File không có trên server (404) | `unsupported` → bỏ qua, phát bài kế |
| **Server chết** (cổng đóng) | retry đúng **1 s, 2 s, 4 s** → báo `Mất kết nối tới nguồn nhạc`; **không nhảy bài** |
| Hiệu năng UI, 6.453 bài | Mở "Bài hát" **88 ms** (trước tối ưu 2.536 ms); cuộn 200 dòng 190 ms; tìm "nguyen" 1 ms (dựng chỉ mục 188 ms); DOM 72 nút; heap JS 13 MB |
| Crawl focus 12 màn × 8 chuỗi phím trên TV, dữ liệu thật | **0 lỗi** |

Tất cả đo bằng `ares-inspect` + DevTools; **không ai nghe/xem màn hình TV** trong các phép thử này.

## 3. Phát hiện quan trọng (đều từ TV thật)
1. **webOS báo "server chết / từ chối kết nối" là `MEDIA_ERR_SRC_NOT_SUPPORTED` (code 4)**, giống hệt định dạng không hỗ trợ. Nếu bỏ qua bài khi gặp lỗi này, mất mạng sẽ nhảy hết hàng đợi. Cách xử lý: trước khi bỏ qua, `probe` bằng `fetch(mode:'no-cors')` (server trả lời = reachable; reject/timeout = mất mạng).
2. **Server media (:9790) không gửi CORS** → phản hồi opaque, **không đọc được status HTTP**; XHR-probe bị nhầm thành "mất mạng". Vì vậy không phân biệt được 404 với định dạng hỏng (cả hai bị bỏ qua). Nếu cần đọc tag/Range trực tiếp từ server này, sẽ phải qua JS service (Phase 4) — `MetadataReader` chưa dùng được với server kiểu này.
3. Lỗi muộn của bài cũ và `play()` bị reject (`NotSupportedError`) từng làm bài **mới** bị tải lại; đã sửa và có test.
4. `localeCompare('vi')` trên 6.453 bài chậm 2,5 s trên TV; thay bằng một `Intl.Collator` dùng chung + cache theo `rev`.
5. Album gộp theo `nghệ sĩ|album`: server báo 1.093 album nhưng app ra **1.705** (tuyển tập nhiều nghệ sĩ bị tách). DIDL không có AlbumArtist; cần cải thiện ở Phase 3 (đọc tag hoặc dùng cây thư mục).

## 4. Test
`node --test tests/` → **36 đạt, 0 lỗi**: điều hướng/tìm kiếm/i18n/StubPlayer (Phase 1), cấm `?.`/`??`, và mới: Storage, AudioPlayer (phân loại lỗi, watchdog, lỗi muộn), PlaybackController (kết thúc bài/lặp/trước/bỏ qua/retry/khôi phục/probe/giới hạn bỏ qua), Library (10.000 bài < 3 s, snapshot), PlaylistManager, ArtworkManager, MetadataReader (STREAMINFO tổng hợp), NetworkSource (server DLNA giả: device.xml + Browse có phân trang + DIDL, chỉ lấy audio).

## 5. Gói
`build/vn.kutit.tv_0.2.3_all.ipk` đã cài lên TV (cập nhật bản 0.1.0; bạn đã đồng ý). Chưa commit/push gì; thư mục dự án chưa là repo git.

## 6. Chưa kiểm chứng / giới hạn (không che giấu)
- **Soak ≥ 8 giờ chưa làm** (Phase 5): chưa biết rò bộ nhớ, ổn định kết nối dài, hành vi khi server khởi động lại giữa chừng.
- **Chưa nghe âm thanh**, chưa biết TV xuất gì ra loa/ARC; "phát 24/192" nghĩa là `<audio>` chạy, không phải chất lượng/bit-perfect.
- Chưa thử: standby/Quick Start+, Magic Remote và phím IR thật, webOS khác, server DLNA khác MinimServer (CORS/DIDL có thể khác), Wi-Fi, danh sách phát do người dùng tạo (engine có, **chưa có UI**), nhập địa chỉ server bằng remote.
- Ảnh bìa mới hiện ở màn Đang phát (lưới album vẫn là gradient); chưa kiểm ảnh bìa thật trên TV.
- Không gapless (khoảng lặng ≈0,36 s đã đo ở Phase 0), không nhạc nền khi rời app.
- Bản thử `vn.kutit.spike` vẫn đang cài trên TV (chưa gỡ).
- Quét thư viện chạy trên luồng chính (UI vẫn nhận phím, nhưng chưa đo độ giật khi quét).

## 7. Đề xuất bước tiếp (chờ duyệt)
1. **Phase 3:** thư viện thực sự dùng được: album đúng (không tách tuyển tập), ảnh bìa trong lưới, danh sách phát người dùng (UI), quét tăng dần/hủy, đọc tag khi cần.
2. **Phase 4:** SSDP tự tìm server (JS service giữ sống), nhập/chọn server bằng remote, UPnPController (mô hình B) nếu bạn muốn.
3. Bạn **nhìn màn hình TV** và nghe thử để xác nhận bố cục/độ đọc với thư viện thật.
