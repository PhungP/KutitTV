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

## 0.12.0 — thay đổi
- **Google Drive đăng nhập OAuth (như GRAPE2Play):** nhập *Client ID + Client secret* của OAuth client loại **Desktop app** (Google Cloud Console → bật Drive API → Credentials). Đăng nhập trên điện thoại qua mã QR (PKCE, scope `drive.readonly`); trình duyệt kết thúc ở `127.0.0.1?code=…` (không mở được, là bình thường), dán lại đường dẫn đó vào trang điện thoại. Duyệt toàn bộ Drive, không cần liên kết thư mục. Nếu màn hình đồng ý OAuth đang ở chế độ Testing, thêm email của bạn vào *Test users*. Link phát mang `access_token` (hết hạn khoảng 1 giờ). Chế độ API key + thư mục chia sẻ cũ vẫn còn.
- **Hai form QR riêng** (OneDrive / Google); lưu bên này không xoá cấu hình bên kia.
- **OneDrive nhiều tài khoản**; chọn một *thư mục nhạc* làm gốc cho từng tài khoản.
- **Màn nguồn nhạc** (NAS / Google Drive / OneDrive) có Lưới/Danh sách; thư mục đám mây có ảnh bìa (file ảnh trong thư mục, ảnh thu nhỏ của dịch vụ, hoặc ảnh nhúng trong file nhạc đầu tiên).
- Chưa kiểm chứng: phát nhạc Drive quá 1 giờ, ảnh bìa nhúng với mọi định dạng.

## 0.12.1 — thay đổi
- **Được chia sẻ với tôi:** thư mục và bài được chia sẻ nằm chung danh sách gốc của Google Drive (OAuth) và OneDrive, có nhãn "Được chia sẻ". OneDrive cần quyền `Files.Read.All`: tài khoản đăng nhập từ trước phải "Thêm tài khoản OneDrive" lại một lần. Microsoft có thể trả danh sách trống với một số tài khoản.
- **Phát nhạc Google Drive qua proxy loopback** trong JS service (`gproxy.js`, lệnh `gdriveProxy`): thẻ audio của TV không phát được link `access_token` trên URL. Proxy chỉ nghe `127.0.0.1`, có mã bí mật trong đường dẫn, tự làm mới token và chuyển tiếp Range. Đã xác nhận nhạc chạy trên TV (thư mục riêng và thư mục chia sẻ).
- Trước khi phát, app thử đọc 1 byte của file và báo lý do nếu Drive từ chối (chủ chặn tải, không có quyền, 404).
- Cần cài lại IPK (service đổi); OTA không đủ.
