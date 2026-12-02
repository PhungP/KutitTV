# Đám mây: OneDrive và Google Drive

Trạng thái: **mã đã viết và có test bằng dữ liệu giả; chưa thử với tài khoản thật** (cần client ID / API key của chủ TV). Chỉ phát các định dạng TV phát được: FLAC, MP3, M4A/AAC, OGG/Opus, WAV.

## Cấu hình
Sao chép `app/cloud-config.local.js.example` thành `app/cloud-config.local.js` (file này bị git bỏ qua, nằm trong IPK của bạn) rồi điền giá trị, build lại IPK.

## OneDrive
Đăng nhập bằng mã (device code) trên điện thoại. Cần đăng ký app trong Microsoft Entra: loại tài khoản "any org + personal", bật *Allow public client flows*, quyền Graph `Files.Read` + `offline_access`. Lấy *Application (client) ID* → `onedriveClientId`.
Link phát (`@microsoft.graph.downloadUrl`) hết hạn sau khoảng 1 giờ: mở lại thư mục để lấy link mới nếu hàng đợi cũ không phát.

## Google Drive
Đăng nhập kiểu TV của Google **không** cấp được quyền đọc Drive (`drive.readonly` không nằm trong danh sách được phép của luồng thiết bị), nên dùng thư mục chia sẻ "Anyone with the link" + API key (giới hạn cho Drive API). Điền `gdriveApiKey` và `gdriveRoots`. Đổi lại: thư mục phải công khai theo liên kết; Google có thể giới hạn lượt tải.

## Cài đặt từ điện thoại (QR) — 0.11.0
Đám mây → "Cài đặt từ điện thoại" hiện mã QR. Điện thoại (cùng LAN) quét, mở biểu mẫu do JS service phục vụ (`setupOpen`: cổng ngẫu nhiên, mã một lần dùng, tự đóng sau khi gửi/10 phút/khi thoát màn hình), nhập OneDrive Client ID, Google API key, thư mục Drive (mỗi dòng `Tên | liên kết`). Giá trị lưu ở `localStorage` (`kutittv.cloudcfg`) và ưu tiên hơn `cloud-config*.js`. **Gửi qua HTTP thường trong LAN, không mã hóa.** Màn hình đăng nhập OneDrive cũng có QR của địa chỉ xác minh (mã vẫn phải gõ). Chưa thử với tài khoản thật.
