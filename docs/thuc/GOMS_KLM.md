# GOMS/KLM cho tác vụ tô đậm vùng Excel

Mục tiêu là tô đậm B2:D6 trong một workbook đã mở. Cả hai phương pháp bắt đầu khi đúng sheet đang hiển thị, tay ở chuột và dữ liệu chưa được tô đậm. Kết thúc phần mô hình khi định dạng đã hiển thị. Kiểm tra kết quả và xử lý lỗi được ghi thêm khi đo thực nghiệm.

## GOMS

| Thành phần | Phân tích |
|---|---|
| Goal | Tô đậm chính xác B2:D6 |
| Operators | Chuẩn bị thao tác, trỏ chuột, nhấn phím/nút chuột, chuyển tay, chờ phản hồi |
| Method thủ công | Chọn Name Box, nhập vùng, xác nhận, dùng Ctrl+B |
| Method qua agent | Chọn ô chat, nhập lệnh xác định sheet/vùng, gửi, chờ kết quả |
| Selection rules | Dùng thao tác thủ công khi định dạng đơn giản và đã biết lệnh. Dùng agent khi yêu cầu cần diễn đạt bằng ngôn ngữ hoặc kết hợp nhiều bước. Luôn kiểm tra vùng đích trước khi lưu |

## Giả định và phép tính

KLM dùng để dự đoán một chuỗi thao tác đã thành thạo, thực hiện không lỗi. Hệ số chọn cho phép tính này là K = 0,20 giây, P = 1,10 giây, H = 0,40 giây và M = 1,35 giây. Nhấn chuột được tính như một K. R là thời gian phản hồi đo riêng. Người dùng thực tế và bộ gõ tiếng Việt có thể cho số đo khác. Phương pháp tham khảo Card, Moran và Newell (1980). [Bài báo gốc](https://iiif.library.cmu.edu/file/Newell_box00072_fld05107_doc0001/Newell_box00072_fld05107_doc0001.pdf)

| Phương pháp | Chuỗi thao tác | Tổng dự đoán |
|---|---|---|
| Excel thủ công | M + P + K để chọn Name Box, H, 5K nhập B2:D6, K Enter, M, 2K cho Ctrl+B | 6,00 giây + R_excel |
| Agent | M + P + K chọn ô chat, H, nK nhập lệnh, K gửi | 3,25 + 0,20n giây + R_agent |

Ví dụ lệnh ASCII `Bold B2:D6 in sheet Sales` có 25 ký tự, tương ứng 25K trong mô hình gõ từng ký tự. Thời gian dự đoán là 8,25 giây + R_agent. Cần xác nhận tên sheet là Sales trước khi dùng ví dụ. Lệnh tiếng Việt phải đếm phím bộ gõ thực tế hoặc lấy thời gian gõ đo được.

Kết quả này chỉ mô tả tác vụ đơn giản đã chọn. Tác vụ tổng hợp bảng, biểu đồ hoặc rà soát nhiều đoạn cần mô hình riêng. Thời gian đọc và xác nhận kết quả, sửa lỗi, thời gian tải tệp và độ trễ model phải có cột riêng trong báo cáo đo thực nghiệm.

## Liên kết với baseline

Dùng task_id T2-bold cho hai điều kiện manual và agent. Ghi thời gian từ lúc bắt đầu thao tác đến khi người dùng xác nhận định dạng đúng. Độ trễ R được thu riêng nếu có công cụ đo. So sánh trung vị thời gian hoàn thành, tỷ lệ đạt, số lần sửa lỗi và giá trị dự đoán trên cùng thiết bị. Phần thu số đo người dùng được hoãn theo yêu cầu ngày 23/11/2026 để ưu tiên hoàn thiện code.
