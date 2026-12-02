# KutitTV — Phase 6: Kiểm thử và đóng gói

> **Cập nhật:** gói hiện hành là **0.7.1** — xem `PHASE_7_COMPLETION.md` (SHA-256 mới trong `build/vn.kutit.tv_0.7.1_all.ipk.sha256`); số liệu 0.6.0 dưới đây giữ làm lịch sử.

Ngày 2026-12-02 · Ứng viên phát hành **0.6.0** (chưa commit/tag/release — chờ bạn).

## 1. Gói
| | |
|---|---|
| Tệp | `build/vn.kutit.tv_0.6.0_all.ipk` (41.180 byte) |
| SHA-256 | `fbbef4407bc2ea1e7a51e6f1164085ba5b96b9dfb20bdd89e4f362c490e9ef99` (`build/*.sha256`) |
| Nội dung (đã mở kiểm) | app `vn.kutit.tv` (HTML/CSS/JS, 7 tệp vendor Kutit nguyên văn có tiêu đề nguồn) + JS service `vn.kutit.tv.svc` (SSDP, Range LAN-only). **Không** có mã spike, test, ref |
| `appinfo.json` | `requiredACG: []`, `disableBackHistoryAPI: true` (bắt buộc cho phím Back), 1920×1080 |
| Chữ ký | **Không ký** — cài bằng Developer Mode (`ares-install`); không phải gói cho LG Content Store |

## 2. Cài đặt
```bash
ares-setup-device            # thêm TV (Developer Mode bật), ví dụ tên "tv"
ares-install -d tv build/vn.kutit.tv_0.6.0_all.ipk
ares-launch  -d tv vn.kutit.tv
```
Lần đầu: app ở chế độ **dữ liệu mẫu** → Cài đặt → "Máy chủ nhạc" → chọn server → app nạp lại và tự quét. Gỡ: `ares-install -d tv --remove vn.kutit.tv` (xóa luôn thư viện/cài đặt lưu trong app).

## 3. Kết quả kiểm thử
| Lớp | Kết quả |
|---|---|
| Test Node (`node --test tests/`) | **49 đạt, 0 lỗi**: điều hướng, tìm kiếm, i18n, cấm `?.`/`??`, Storage, AudioPlayer, PlaybackController (retry/bỏ qua/khôi phục/probe/stall), Library (10.000 bài), Playlist, Artwork, Metadata, NetworkSource (server DLNA giả), Discovery, UpnpRendererPlayer, OutputRouter |
| Cài sạch trên TV (gỡ rồi cài 0.6.0) | Thành công |
| **E2E lần đầu bằng phím** | Demo → Cài đặt → Máy chủ nhạc → tìm thấy 2 server → chọn MinimServer → tự nạp lại và quét → 6.453 bài; OK trên "Bài hát" → phát hàng đợi 6.453 bài; Play/Pause/FF (415/19/417) đúng; Back |
| Crawl focus 12 màn × 8 chuỗi phím, bản 0.6.0, dữ liệu thật | 0 lỗi |
| Phát thật: FLAC tới 24/192, WAV; seek; khôi phục phiên; DSD bị bỏ qua; server chết → retry 1/2/4 s | Đạt (Phase 2) |
| Loa UPnP (Yamaha WXC-50): phát, tạm dừng, đổi bài, chuyển về TV | Đạt; **tua không hoạt động trên loa này** (app báo) |

## 4. Giới hạn đã biết (tổng hợp, không che giấu)
**Nền tảng:** không nhạc nền khi rời app; không gapless (≈0,43 s); chỉ một luồng audio; DSD/ALAC/AIFF/WMA không phát được qua `<audio>`; USB không hỗ trợ (phạm vi); canvas 1080p.
**Chưa kiểm chứng:** soak ≥ 8 giờ (**bỏ qua theo quyết định của bạn**), standby/Quick Start+, Magic Remote và phím IR thật (chỉ đã thử phím giả lập và Back/Play/Pause qua sự kiện), webOS khác 22 (chỉ một TV 75NANO76SQA), server DLNA khác MinimServer, loa khác Yamaha, Wi-Fi, độ đọc/thẩm mỹ trên màn hình thật **do người xem**, âm thanh **chưa ai nghe kiểm** (không tuyên bố bit-perfect).
**Chức năng thiếu:** nhập địa chỉ server thủ công; điều khiển âm lượng loa trong UI; đổi tên/sắp xếp danh sách phát; quét tăng dần/định kỳ; album/nghệ sĩ dựa vào DIDL + tên thư mục (577 album một bài chưa phân biệt).
**Đã biết rủi ro vận hành:** nếu server media không gửi CORS, ảnh bìa vẫn hiện (thẻ `<img>`) nhưng đọc tag phải qua service; service khởi động nguội mất ≈4 s ở lần gọi đầu.

## 5. Việc còn lại cho chủ dự án
1. Quyết định giữ/đổi: ID gói `vn.kutit.tv`, webOS tối thiểu 6, mô hình A trước.
2. Gỡ app thử `vn.kutit.spike` khỏi TV (đang còn cài): `ares-install -d tv --remove vn.kutit.spike`.
3. Commit/tag/release **chưa làm** (thư mục chưa là repo git); khi bạn muốn, tôi sẽ chuẩn bị theo yêu cầu.
4. Nếu muốn độ tin cậy dài hạn: chạy soak ≥ 8 giờ (harness sẵn sàng).
