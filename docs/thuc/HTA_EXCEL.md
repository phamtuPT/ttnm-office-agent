# HTA cho Excel

## HTA 1 — Tổng hợp doanh thu và biểu đồ

Mục tiêu 0 là tạo bảng tổng hợp chính xác và biểu đồ từ tệp doanh thu đã tải lên.

1. Xác định dữ liệu đầu vào.
   1. Chọn đúng tệp và sheet.
   2. Xem tên cột, phạm vi dữ liệu, ô trống và kiểu số.
2. Xác định kết quả.
   1. Chỉ định ô tổng và công thức cần dùng.
   2. Chọn loại biểu đồ, vùng nhãn và vùng giá trị.
3. Thực hiện yêu cầu.
   1. Gửi yêu cầu rõ tên sheet và vùng.
   2. Theo dõi tiến trình và phản hồi lỗi.
4. Kiểm tra kết quả.
   1. Đọc công thức ở ô tổng, đối chiếu vùng dữ liệu.
   2. Kiểm tra biểu đồ, nhãn, định dạng và dữ liệu gốc.
   3. Tải tệp và mở bằng Excel để kiểm tra giá trị tính lại.
5. Xử lý sai lệch.
   1. Đọc thông báo, sửa tên sheet/vùng/công thức và gửi lại.
   2. Nếu tệp đã thay đổi sai, hoàn tác yêu cầu rồi quay lại bước 2.
6. Lưu kết quả đã xác nhận.

Kế hoạch 0 thực hiện 1 → 2 → 3 → 4 → 6. Khi bước 1 thiếu dữ liệu, yêu cầu người dùng bổ sung trước bước 2. Khi bước 3 báo lỗi, chuyển 5.1 rồi lặp 3. Khi bước 4 không đạt, chuyển 5.2 rồi lặp từ 2. Mỗi vòng kiểm tra được tính vào thời gian hoàn thành thực tế.

Ánh xạ công cụ gồm excel_inspect, excel_read_range, excel_write_cells, excel_add_chart và undo_last_request. Công thức được lưu trong tệp, giá trị tính lại phụ thuộc Excel hoặc LibreOffice.

## HTA 2 — Định dạng đúng vùng đã chọn

Mục tiêu 0 là tô màu các giá trị âm trong vùng B2:D6 mà vẫn giữ dữ liệu ngoài vùng.

1. Mở tệp và chọn đúng sheet.
2. Kéo chọn B2:D6, kiểm tra chỉ báo vùng trên giao diện.
3. Gửi yêu cầu định dạng có điều kiện với ngưỡng 0 và màu đỏ.
4. Kiểm tra phạm vi quy tắc, ô âm và ô ngoài vùng.
5. Nếu sai vùng, hoàn tác, chọn lại rồi gửi lại.
6. Lưu kết quả.

Kế hoạch 0 thực hiện 1 → 2 → 3 → 4 → 6. Khi tool từ chối vì vượt vùng, quay lại 2 để xác nhận phạm vi dự định. Khi kết quả sai, thực hiện 5 rồi lặp 4. Một ô được chọn riêng là điểm neo theo hành vi hiện có của ứng dụng, nên tác vụ này yêu cầu chọn nhiều ô.

Bằng chứng kiểm thử nằm trong test_tools.py cho giới hạn vùng chọn, định dạng có điều kiện và hoàn tác theo yêu cầu. Bộ dữ liệu loi-nhuan.xlsx trong bộ mẫu có cả giá trị âm và dương để kiểm tra bằng mắt.
