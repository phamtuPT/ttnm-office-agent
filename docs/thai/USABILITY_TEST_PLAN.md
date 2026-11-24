# Kế hoạch thử nghiệm người dùng và thu thập SUS

Tài liệu quy định quy trình tổ chức buổi thử nghiệm khả dụng thực tế và cách vận hành mô-đun thu thập điểm SUS đã tích hợp trong ứng dụng (`#/sus` và `#/sus/ket-qua`).

## 1. Đối tượng và thiết lập buổi thử nghiệm

- **Số lượng mục tiêu:** 8–12 người tham gia (sinh viên và nhân viên văn phòng thường xuyên thao tác với bảng tính, báo cáo và slide; theo ngưỡng phát hiện > 85% vấn đề khả dụng của Nielsen & Landauer).
- **Môi trường chạy:** Khởi động ứng dụng với mô hình AI cấu hình sẵn, dữ liệu mẫu gồm bảng doanh thu `.xlsx`, hợp đồng `.docx`, dàn ý trình chiếu `.pptx` và ảnh chụp bảng số liệu.
- **Chỉ tiêu đề xuất (mục 8.2):** Điểm SUS trung bình đạt **≥ 70 / 100**.

## 2. Kịch bản 4 nhiệm vụ thực hành (15–20 phút / người)

1. **Nhiệm vụ U1 (Excel + kiểm chứng công thức):** Mở phiên bảng tính mới, yêu cầu trợ lý tạo bảng doanh thu và biểu đồ, kiểm tra công thức trên thanh `fx` và thử sửa trực tiếp một con số trên lưới để quan sát công thức tự tính lại.
2. **Nhiệm vụ U2 (Chọn vùng sửa & hoàn tác):** Trên tệp hợp đồng hoặc bảng tính có sẵn, chọn một vùng cụ thể để yêu cầu trợ lý chỉnh sửa, sau đó dùng **Hoàn tác** hoặc hộp thoại **Lịch sử** để khôi phục phiên bản trước.
3. **Nhiệm vụ U3 (Đa phương thức — giọng nói & ảnh):** Dùng nút Micro đọc một yêu cầu chỉnh sửa tiếng Việt, kiểm tra/sửa câu nhận dạng trong ô soạn rồi gửi; đính kèm một ảnh bảng số liệu để chuyển thành tệp Office.
4. **Nhiệm vụ U4 (PowerPoint):** Yêu cầu tạo bài trình chiếu 5 slide từ dàn ý ngắn và kiểm tra bố cục trên khung xem trước.

## 3. Thu thập và tổng hợp điểm SUS ngay trong ứng dụng

1. Ngay sau khi hoàn thành 4 nhiệm vụ, người tham gia mở đường dẫn `#/sus`, nhập mã ẩn danh (`P01`, `P02`…), trả lời đủ 10 câu thang Likert 1–5 chuẩn Brooke (1996) và ghi nhận xét định tính nếu có.
2. Hệ thống tự động quy đổi điểm theo công thức chuẩn: câu lẻ tính `(điểm - 1)`, câu chẵn tính `(5 - điểm)`, cộng tổng nhân `2,5` ra thang `0–100` (`backend/app/api/sus.py`).
3. Điều phối viên mở `#/sus/ket-qua` để xem trực tiếp số phiếu `n`, điểm trung bình, độ lệch chuẩn, trạng thái so với mốc `≥ 70`, biểu đồ thanh từng câu và bấm **Xuất CSV** (có UTF-8 BOM để mở đúng tiếng Việt trong Excel) phục vụ báo cáo cuối kỳ.

*Lưu ý hiện trạng:* Công cụ thu thập, tính điểm và xuất CSV đã hoàn thiện và được kiểm thử tự động; số liệu người dùng thực tế sẽ được điền sau buổi chạy thử trực tiếp của nhóm.
