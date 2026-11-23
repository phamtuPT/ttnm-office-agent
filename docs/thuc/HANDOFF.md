# Bàn giao phần việc của Thức

Đợt hoàn thiện ngày 23/11/2026 ưu tiên mã nguồn và kiểm thử theo yêu cầu. Ứng dụng được nhập từ repo nguồn ghi trong SOURCE.md, bổ sung sửa lỗi Excel, bộ xuất tệp mẫu, kiểm thử hồi quy và hồ sơ tác vụ.

| Nhánh | Nội dung | Commit nội dung |
|---|---|---|
| codex/thuc-app-foundation | Cấu hình, runtime, backend/agent, PowerPoint và frontend để chạy công cụ Office | 5 |
| codex/thuc-office-tests | Kiểm thử dịch vụ, Excel/Word, công thức, PowerPoint và frontend | 5 |
| codex/thuc-evaluation | Bộ đánh giá và dữ liệu nguồn, ghi nhận nguồn nhập | 5 |
| codex/thuc-task-analysis | Tác vụ, HTA, GOMS/KLM và ma trận nghiệm thu | 5 |
| codex/thuc-office-completion | Xuất mẫu, sửa lỗi toàn vẹn Excel, cấu hình E2E, kết quả và bàn giao | 5 |

Các nhánh được xây nối tiếp theo phụ thuộc. Mỗi PR vào main đưa thêm 5 commit nội dung sau khi PR trước đã merge. Merge commit giữ lịch sử các nhánh.

## Tài liệu sử dụng

- TASKS.md đối chiếu phân công theo 6 tuần với sản phẩm trong repo.
- HTA_EXCEL.md và HTA_DOCUMENTS.md mô tả tác vụ, kế hoạch và nhánh xử lý lỗi.
- GOMS_KLM.md ghi phép tính dự đoán với giả định cụ thể.
- OFFICE_TOOLS.md hướng dẫn chạy ứng dụng, nhóm tool và xuất mẫu.
- TEST_MATRIX.md ánh xạ tiêu chí nghiệm thu với bài kiểm thử.
- VALIDATION.md ghi kết quả chạy tại repo này và giới hạn kiểm chứng.

## Phần mã nguồn đã hoàn thiện

Excel/Word được nối vào executor, API và giao diện của ứng dụng nguồn. PowerPoint có tạo/sửa slide, mẫu 16:9, ghi chú, bảng, biểu đồ, hình khối, công thức và kiểm tra bố cục. Định dạng từ khóa hỗ trợ cả ba định dạng. Sắp xếp Excel bảo toàn ghi chú/liên kết và từ chối vùng ô gộp bằng thông báo rõ ràng.

Bộ xuất mẫu tạo thư mục chứa 9 tệp Office và manifest gồm 101 yêu cầu cùng tiêu chí kỳ vọng. Việc xuất chỉ công bố thư mục sau khi tạo xong, bảo toàn thư mục đích đã có. Bộ kiểm thử mới chạy qua luồng thực thi tool và kiểm tra hoàn tác, tính toàn vẹn tệp và kết quả khi thao tác lỗi.

Phần đo baseline và thử nghiệm người dùng được hoãn theo yêu cầu. Khi nghiệm thu cuối, nhóm bổ sung số đo thực tế và kiểm tra trực tiếp bằng Microsoft Office theo TEST_MATRIX.md. Báo cáo hiện tại ghi kết quả kiểm thử tự động đã thực hiện.
