# KutitPlay

Trình phát nhạc cao cấp, độc lập cho **LG webOS TV** — giao diện chữ là chính, tối, tối giản, điều khiển hoàn toàn bằng remote ở 1920×1080. Nhạc đến từ máy chủ **DLNA/UPnP** trong mạng LAN (ví dụ MinimServer, Synology, Windows Media Sharing). Dự án anh em của [Kutit](https://github.com/PhungP/Kutit) (Samsung Tizen).

<img src="assets/logo-512.png" width="128" alt="KutitPlay">

## Tính năng
- Thư viện từ DLNA/UPnP: quét 6.453 bài trong ~18 giây (đo trên TV thật), Album / Nghệ sĩ / Bài hát / Thể loại / Thư mục, tìm kiếm có dấu tiếng Việt.
- Phát FLAC tới 24-bit/192 kHz, WAV, MP3, AAC, Vorbis, Opus bằng `<audio>` của TV; hàng đợi, ngẫu nhiên, lặp, yêu thích, danh sách phát, nghe gần đây, khôi phục phiên.
- Phát tới loa/renderer UPnP trong mạng (đã thử với một Yamaha WXC-50).
- Thư viện mặc định là cây **Thư mục** (lưới/danh sách, ảnh bìa, thư mục mở gần đây); có thể đổi sang mục lục trong Cài đặt.
- Màn Đang phát dùng biểu tượng, hiện định dạng (FLAC/bit/kHz/kbps), chọn nhanh thiết bị phát.
- Tuỳ chọn (mặc định tắt) tải ảnh bìa còn thiếu từ iTunes Search / MusicBrainz + Cover Art Archive: chỉ gửi chữ "nghệ sĩ + tên album".
- Hai giao diện: **Tối giản** (mặc định) và **Liquid Glass** (Cài đặt → Giao diện).
- **Cập nhật OTA** phần web, có ký số ECDSA P-256 + SHA-256, tự khôi phục nếu bản mới lỗi (Cài đặt → Cập nhật).
- Tiếng Việt / English.

## Cài đặt
Cần TV LG bật **Developer Mode** và [webOS CLI](https://webostv.developer.lge.com/develop/tools/cli-installation).

```bash
ares-setup-device            # thêm TV của bạn (tên: tv)
ares-install -d tv vn.kutit.tv_<phiên bản>_all.ipk
ares-launch -d tv vn.kutit.tv
```

Tải file `.ipk` ở trang [Releases](../../releases). Gói chưa ký bởi LG (chỉ chạy ở Developer Mode, phiên Developer Mode phải gia hạn định kỳ).

## Giới hạn (đã đo, không né tránh)
- **Không gapless** (khoảng lặng ≈ 0,4 s khi đổi bài); **không phát nền** khi rời app; một luồng âm thanh một lúc.
- DSD, ALAC, AIFF, WMA **không phát được** trên `<audio>` của webOS 22.
- Không tuyên bố bit-perfect: không biết TV xuất tín hiệu gì ra loa/ARC.
- Đã thử trên **một** TV (LG 75NANO76SQA, webOS 22) với một số máy chủ/loa. Chưa thử: webOS khác, standby/Quick Start+, Magic Remote, soak 8 giờ.
- OTA chỉ cập nhật phần web (JS/CSS). JS service và vỏ ứng dụng (`index.html`, `shell/`) cần cài lại IPK.
- Không hỗ trợ USB.

## Phát triển
```bash
node --test tests                 # kiểm thử (Node ≥ 18)
node tools/release.js manifest    # tạo app/web-manifest.js
node tools/release.js sign        # tạo dist/kutittv-web-<ver>.json (ký bằng ~/.kutittv/ota-private.pem)
node tools/make-icons.js          # vẽ lại icon
ares-package app services/vn.kutit.tv.svc -o build
```
Tài liệu: thư mục [docs/](docs) (tiếng Việt), bắt đầu từ `PHASE_7_COMPLETION.md` và `OTA.md`.

## Giấy phép
Bản quyền © 2026 Phan Kim Phụng. Bảo lưu mọi quyền (xem [LICENSE](LICENSE)).
