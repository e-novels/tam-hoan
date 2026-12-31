# Tầm Hoan (truyen.tamhoan.com) Extension

Extension nguồn truyện **Tầm Hoan (truyen.tamhoan.com)** dành cho ứng dụng E-Novel / Novel Reader, hỗ trợ tìm kiếm, lọc truyện, đọc truyện dịch, xem bình luận và tải truyện offline mượt mà.

---

## 📖 Hướng Dẫn Sử Dụng

Sau khi cài đặt thành công extension:

1. **Mở mục Đọc**: Nhấp vào biểu tượng **"Đọc"** trên thanh Activity Bar ở cạnh trái màn hình.
2. **Chọn Nguồn Tầm Hoan**: Tại danh sách nguồn ở sidebar bên trái, chọn **Tầm Hoan**.
3. **Trải nghiệm**:
   - Tìm kiếm theo tên truyện, tác giả hoặc duyệt danh sách theo thể loại, số chương, trạng thái và thứ tự sắp xếp.
   - Nhấn vào truyện để xem thông tin chi tiết, đánh giá, danh sách quyển/chương và giới thiệu nội dung.
   - Chọn chương bất kỳ để đọc trực tiếp hoặc tải truyện về máy đọc offline.

---

## ✨ Tính Năng Nổi Bật

- 🔍 **Tìm kiếm & Bộ lọc đầy đủ**: Hỗ trợ tìm theo tên truyện (`/tim-kiem?tr=...`), tìm theo tác giả (`/tim-kiem?tg=...`), và lọc nâng cao (`/loc-truyen`) theo nhiều thể loại, số lượng chương, trạng thái (**Đang ra**, **Hoàn thành**) và sắp xếp (**Xem nhiều**, **Mới nhất**).
- 📑 **Tải toàn bộ mục lục siêu tốc**: Tự động lấy danh sách đầy đủ toàn bộ chương qua endpoint tối ưu của Tầm Hoan, tự động phân nhóm theo **Quyển** (đối với truyện có phân quyển như `Q1`, `Q2`, `Quyển 1`...) hoặc chia cụm 100 chương/tập đối với truyện dài hàng nghìn chương.
- 🖼️ **Hỗ trợ định dạng văn bản & hình ảnh**: Bảo toàn định dạng chữ in đậm, in nghiêng, gạch chân và tự động xử lý ảnh bìa, ảnh minh họa trong chương (`@{url}`).
- 💬 **Bình luận & Phản hồi phân trang**: Hỗ trợ đọc bình luận của truyện cùng danh sách phản hồi (reply) nhiều trang.
- 📥 **Tải về Offline**: Hỗ trợ tải toàn bộ truyện hoặc tải riêng từng quyển/tập với cơ chế thử lại tự động, giới hạn tốc độ an toàn và báo tiến độ trực tiếp.

---

## ⚙️ Thiết Lập Tài Khoản (Tùy chọn)

> [!IMPORTANT]
> Một số chương mới trên Tầm Hoan yêu cầu đăng nhập tài khoản thành viên (chương có thu phí xu). Bạn có thể đăng nhập tài khoản **Tầm Hoan** của mình trong phần **Cài đặt (Settings)** của extension để đọc các chương mà tài khoản của bạn được phép truy cập.

1. Mở trang chi tiết Extension **Tầm Hoan** trong mục Quản lý Extension.
2. Tại phần **Cài đặt (Settings)**, nhập **Tài khoản Tầm Hoan** và **Mật khẩu Tầm Hoan**.
3. Nhấn **"Đăng nhập & Kiểm tra kết nối"** (hoặc **"Kiểm tra đăng nhập"** để xác nhận phiên làm việc).
4. Nhấn **"Đăng xuất & Xóa Session"** bất cứ lúc nào để đăng xuất và xóa phiên lưu trữ cục bộ.

> [!NOTE]
> - Phiên đăng nhập được lưu cục bộ trong `novel.storage` của ứng dụng và chỉ dùng để giao tiếp với `truyen.tamhoan.com`.
> - Extension hiện hỗ trợ đọc truyện, tải offline và xem bình luận; chưa hỗ trợ gửi bình luận hoặc tương tác mở khóa chương trực tiếp từ ứng dụng.
