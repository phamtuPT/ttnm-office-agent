# Phân tích tác vụ và tiêu chí nghiệm thu của Thức

Phạm vi theo bảng phân công 6 tuần được xác nhận ngày 23/11/2026. Người dùng mục tiêu là sinh viên hoặc nhân viên cần chỉnh tài liệu Office, kiểm tra kết quả và sửa lại khi AI hiểu sai. Các tác vụ dưới đây được phân tích từ đề xuất dự án và chức năng ứng dụng. Nhóm cần đối chiếu với dữ liệu khảo sát của Minh khi có.

| Mã | Mục tiêu và đầu vào | Kết quả chấp nhận | Lỗi cần xử lý |
|---|---|---|---|
| T1 | Tổng hợp doanh thu từ bảng Excel có sẵn | Công thức SUM đúng vùng, giữ dữ liệu gốc, biểu đồ gắn dữ liệu | Sai sheet, sai vùng, công thức không hợp lệ |
| T2 | Sửa một vùng Excel đã chọn | Chỉ các ô trong vùng đổi, định dạng và dữ liệu ngoài vùng được giữ | Yêu cầu vượt vùng, chọn nhầm sheet |
| T3 | Rà soát hợp đồng Word | Nhận xét và đề xuất sửa có thể xem lại, giữ số tiền/ngày/công thức | AI đổi số hoặc làm mất công thức |
| T4 | Tạo bài trình chiếu từ dàn ý | Tệp 16:9, đủ slide, ghi chú, bảng/biểu đồ và bố cục đọc được | Tràn chữ, chồng lấn, sai chỉ số slide |
| T5 | Khôi phục sau một yêu cầu sai | Nội dung về đúng phiên bản trước, có thể kiểm tra lại | Lỗi ghi tệp, yêu cầu gồm nhiều tool |

Mỗi tác vụ bắt đầu khi tài liệu và yêu cầu đã sẵn sàng. Người dùng kiểm tra bản xem trước, tải tệp và xác nhận kết quả trong Office khi nghiệm thu tính tương thích.

| Tuần | Sản phẩm của Thức | Bằng chứng trong repo |
|---|---|---|
| 1 | Phân tích tác vụ, HTA có nhánh lỗi | TASKS.md, HTA_EXCEL.md, HTA_DOCUMENTS.md |
| 2 | GOMS/KLM và phạm vi đo baseline | GOMS_KLM.md. Đo người dùng được hoãn theo yêu cầu ngày 23/11/2026 |
| 3 | Công cụ Excel và Word | backend/app/tools/excel.py, word.py, xlsx_util.py, omml.py |
| 4 | Công cụ PowerPoint | pptx.py, pptx_design.py, pptx_math.py, layout_check.py, app/resources |
| 5 | Tệp mẫu, kiểm thử công thức/định dạng/toàn vẹn | backend/eval/office_samples.py, backend/tests, VALIDATION.md |
| 6 | Tài liệu công cụ và tổng hợp kết quả | OFFICE_TOOLS.md, HANDOFF.md, VALIDATION.md |

Các phép đo người dùng cần dữ liệu quan sát của buổi thử nghiệm. Thời gian dự đoán KLM, thời gian chạy test và thời gian thao tác thực tế được ghi kèm phương pháp đo trong từng tài liệu.
