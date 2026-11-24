# Phân tích Cognitive Walkthrough

Đánh giá khả năng tự khám phá giao diện với nhóm người dùng mục tiêu: sinh viên và nhân viên văn phòng quen dùng Word/Excel cơ bản nhưng lần đầu sử dụng trợ lý chỉnh sửa tệp trực tiếp. Mỗi bước trả lời 4 câu hỏi chuẩn của Wharton et al. (1994): **(Q1)** Người dùng có hình thành đúng mục tiêu thao tác không? **(Q2)** Có nhận ra thành phần điều khiển không? **(Q3)** Có liên kết được thành phần đó với mục tiêu không? **(Q4)** Sau khi thao tác có hiểu phản hồi của hệ thống không?

## Tác vụ CW1 — Tạo bảng doanh thu từ đầu và kiểm tra công thức tổng

| Bước | Thao tác chuẩn | Đánh giá Q1–Q4 | Ghi chú / Cải tiến |
|---|---|---|---|
| 1 | Bấm ô **Bảng tính** tại Trang chủ | **Đạt cả Q1–Q4.** Ô đầu trang có hình minh hoạ bảng và mô tả *"Bảng số liệu, công thức, biểu đồ (.xlsx)"*; chuyển trang mở ngay phiên mới kèm tệp trống | Không phát sinh vướng mắc |
| 2 | Gõ yêu cầu *"Tạo bảng doanh thu 12 tháng và tính tổng"* rồi nhấn `Enter` | **Q1–Q3 đạt; Q4 cần rõ hơn ở giây đầu.** Ô nhập có gợi ý `Enter gửi`; khi chờ model suy nghĩ cần báo rõ bước lập kế hoạch | Bổ sung thông báo `"Đang lập kế hoạch…"` ở Tuần 6 |
| 3 | Nhấp vào ô kết quả tổng trên lưới xem trước để kiểm tra công thức | **Đạt cả Q1–Q4.** Lưới hiển thị con số kết quả và tô cam nhạt các ô mới; khi nhấp vào ô tổng, thanh `fx` phía trên hiện rõ `=SUM(B2:B13)` | Khớp hoàn toàn mô hình tinh thần của người dùng Excel |

## Tác vụ CW2 — Giới hạn chỉ sửa một vùng dữ liệu và hoàn tác khi chưa ưng ý

| Bước | Thao tác chuẩn | Đánh giá Q1–Q4 | Ghi chú / Cải tiến |
|---|---|---|---|
| 1 | Kéo chuột (hoặc `Shift + Mũi tên`) chọn vùng `B2:D10` trên khung xem trước | **Đạt cả Q1–Q4.** Vùng chọn tô nền xanh nhạt, đồng thời bên trên ô chat xuất hiện chip **Chỉ sửa trong: `tệp › Sheet!B2:D10`** | Nếu người dùng chỉ bấm 1 ô, chip hiện **Ô đang chọn** kèm chú thích kéo nhiều ô để giới hạn vùng |
| 2 | Gửi yêu cầu sửa định dạng cho vùng đã chọn | **Đạt cả Q1–Q4.** Khối công cụ ghi nhận bước định dạng, khung xem trước chỉ cập nhật trong vùng đã khoá | — |
| 3 | Bấm **Hoàn tác yêu cầu** trên thanh trên cùng (hoặc **Hoàn tác** trên đầu khung xem trước) | **Đạt cả Q1–Q4.** Nút đặt cố định ở thanh trên cùng và thanh công cụ tệp; số phiên bản và lưới dữ liệu quay về trạng thái cũ ngay lập tức | Có thêm nút **Lịch sử** khi cần xem chi tiết từng dòng thay đổi trước khi khôi phục |

## Tác vụ CW3 — Giao việc bằng giọng nói tiếng Việt và sửa từ nhận dạng nhầm

| Bước | Thao tác chuẩn | Đánh giá Q1–Q4 | Ghi chú / Cải tiến |
|---|---|---|---|
| 1 | Bấm biểu tượng Micro cạnh ô đính kèm ảnh | **Đạt cả Q1–Q4.** Nút đổi sang màu đỏ nhấp nháy và trạng thái `aria-pressed="true"` báo hiệu đang thu âm | — |
| 2 | Đọc câu lệnh và bấm dừng micro | **Đạt cả Q1–Q4.** Chữ đang nói hiện tạm ngay trên thanh công cụ; khi chốt câu, văn bản điền vào ô soạn thảo và đặt con trỏ sẵn để sửa lại các từ dễ nhầm (*"ô B2"*, *"hoàn tác"*) trước khi gửi | Tránh hoàn toàn lỗi tự động gửi lệnh sai lên AI |
