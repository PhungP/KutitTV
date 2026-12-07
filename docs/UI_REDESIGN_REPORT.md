# Báo cáo thiết kế lại giao diện (0.12.0)

Hướng: "Premium Editorial Minimal + Cinematic Listening". Kiểm tra bằng Edge headless/khung trình duyệt ở 1920×1080 với dữ liệu mẫu; **chưa chụp trên màn hình TV thật**.

## Đã làm
- Hệ token mới (`tokens.css`), CSS viết lại (`app.css`), không dùng blur/backdrop-filter; điều hướng bằng remote, lề an toàn 5%.
- Trang chủ: ảnh bìa trái + khối chữ căn giữa, 1 hàng gợi ý 6 ô, thống kê chân trang.
- Đang phát: bìa 800 px, chữ căn giữa theo chiều dọc, điều khiển căn giữa, tên dài bị cắt gọn.
- Cài đặt/Danh sách phát/Đám mây theo nhóm; thư mục gốc theo nguồn (NAS / Google Drive / OneDrive) với Lưới/Danh sách.
- Ảnh bìa từ mạng: chỉ đề xuất, người dùng xác nhận từng album (nguồn, kích thước, độ khớp), có thể chọn ảnh khác.

## Kiểm thử
`node --test tests` = 101/101. Chưa kiểm: đăng nhập Google/OneDrive thật trên TV, phát quá 1 giờ, nền tảng nền (không có phát nền), screensaver.

## Không thay đổi
Engine, PlaybackController, Library, UPnP, Cast, OTA, Storage; package ID `vn.kutit.tv`.
