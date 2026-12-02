# KutitTV — Phase 4: Mạng (SSDP, chọn server, loa UPnP)

Ngày 2026-12-02 · Gói `build/vn.kutit.tv_0.4.2_all.ipk` (app + JS service `vn.kutit.tv.svc`) đã cài trên TV. 47 test Node đạt.

## 1. Đã làm
| Thành phần | Chi tiết |
|---|---|
| **JS service `vn.kutit.tv.svc`** | `discover`: SSDP M-SEARCH (MediaServer + MediaRenderer, 2 lượt vì UDP mất gói). `range`: đọc byte HTTP Range, **chỉ tới địa chỉ LAN riêng** (RFC1918/link-local), tối đa 1 MB/lần, để không thành proxy web. Gọi một lần, không dựa vào việc service sống lâu |
| **NetworkDiscovery** | Service → SSDP → app tự tải `device.xml` → phân loại **server** (ContentDirectory) / **loa** (AVTransport), bỏ thiết bị khác (máy in…) |
| **Chọn server bằng remote** | Cài đặt → "Máy chủ nhạc" → danh sách tìm thấy → OK: lưu, xóa thư viện cũ, nạp lại, quét. Không cần `localStorage` nữa |
| **MetadataReader qua service** | Đọc tag từ server **không có CORS** (trước đó không đọc được). Nối vào luồng phát: bài thiếu bit/tần số/codec thì bổ sung từ tag |
| **UpnpRendererPlayer (mô hình B)** | Cùng giao diện audio với `HtmlAudioPlayer`: SetAVTransportURI(+DIDL) → Play, hỏi trạng thái mỗi giây, nhận ra hết bài, lỗi (renderer từ chối = `unsupported`, im lặng = `network`), lệnh xếp hàng **tuần tự** |
| **OutputRouter** | Một cổng audio trước nhiều đầu ra (TV / loa). Chuyển đầu ra: dừng thiết bị cũ (không bao giờ phát đồng thời), `reload` đúng vị trí. Cài đặt → "Phát tới" |

Mã Kutit dùng lại nguyên văn: `ssdp.js`, `avtransport.js` (vendor). Không sửa Kutit.

## 2. Đo trên TV thật
| Thử | Kết quả |
|---|---|
| Tìm thiết bị từ app (qua service) | **4 thiết bị trong 8,3 s**: MinimServer (192.168.x.17), Windows Media Sharing (192.168.x.22), **Yamaha WXC-50** (192.168.x.25), và chính TV (renderer) |
| Chọn server trong UI, Back | Danh sách "Đang tìm…" → 2 server; Back về Cài đặt đúng |
| Đọc tag qua service | FLAC 24/192: `FLAC 24-bit 192000 Hz, 359 s` (khớp DIDL) — lần đầu **4,3 s** (service khởi động nguội), sau đó 75–96 ms; WAV 16/44.1 đúng. Các file thử **không có tag văn bản** (artist/album trống) |
| Đọc trạng thái loa WXC-50 (chỉ đọc) | `STOPPED`, vị trí 0, volume 50; có `AVTransport` + `RenderingControl`; hành động: Stop, Pause, Seek, Next, Previous |
| **Phát thật tới WXC-50** (bạn cho phép) | `PLAYING`, vị trí tăng đều (0→8 s trong 10 s), `PAUSED_PLAYBACK` khi tạm dừng, tiếp tục đúng, **đổi bài** đúng (311 s), chuyển về TV → loa `STOPPED` |
| Crawl focus 12 màn, dữ liệu thật | 0 lỗi (trước khi thêm báo "tua bị bỏ qua") |

Đo bằng inspector + hỏi trạng thái loa; **không ai nghe** — "PLAYING" là loa báo vậy, không biết chất lượng.

## 3. Phát hiện từ thiết bị thật
1. **Yamaha WXC-50 trả `ok` cho Seek nhưng bỏ qua** (thử REL_TIME, ABS_TIME, 3 định dạng thời gian; dù `SeekModes` khai báo REL_TIME). Không có cách chắc chắn để biết trước. App nay **phát hiện** (sau 3 s vị trí không tới đích) và hiện "Thiết bị phát không thực hiện tua". Có thể nguyên nhân là DIDL tự tạo thiếu cờ DLNA gốc của server (chưa kiểm).
2. **Hai lệnh tải chồng nhau làm loa phát sai bài** (đã gặp thật). Sửa: lệnh gửi tuần tự, lệnh tải bị thay thế không bao giờ tới loa. Có test.
3. Khởi động nguội của service tốn ~4 s ở lần gọi đầu.
4. Tìm thiết bị mất ~8 s (chờ SSDP 3,5 s + tải device.xml từng thiết bị, thiết bị không trả lời chờ tối đa 5 s).

## 4. Giới hạn / chưa làm
- **Chỉ thử một loa** (Yamaha WXC-50) và một server (MinimServer); loa khác (ví dụ JBL L75ms của Kutit) hành vi có thể khác. Không có hồ sơ loa, không tuyên bố bit-perfect/gapless.
- Chưa có điều khiển âm lượng loa trong UI (client có `getVolume/setVolume`, chưa nối).
- Chưa lắng nghe NOTIFY (thiết bị đến/đi) — chỉ tìm khi mở màn chọn. Không nhớ loa đã chọn giữa các lần mở app (luôn bắt đầu ở TV, cố ý).
- Khi phát ra loa, loa kéo thẳng từ server; **app trên TV vẫn là nguồn sự thật** (hàng đợi, vị trí). Nếu rời app (Home), webOS tạm dừng JS và **ngừng cập nhật trạng thái** trong khi loa có thể vẫn phát; chưa thử/chưa xử lý.
- Chưa thử Wi-Fi, server khác, standby/Quick Start+, Magic Remote/IR, soak 8 giờ (Phase 5).
- Service chỉ cài cùng app (`ares-package app services/vn.kutit.tv.svc`).

## 5. Đề xuất tiếp
**Phase 5 — hiệu năng và ổn định:** soak ≥ 8 giờ trên TV (phát liên tục, đo heap/kết nối/lỗi), kịch bản server khởi động lại, rời app khi đang phát ra loa, standby; tối ưu thời gian tìm thiết bị. Cần bạn: để TV chạy dài, và cho phép tôi đọc trạng thái định kỳ qua inspector.
