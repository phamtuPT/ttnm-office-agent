# Ma trận kiểm thử công cụ Office

| Yêu cầu | Kiểm tra tự động | Tiêu chí đạt |
|---|---|---|
| Tạo và đọc Excel | test_tools.py | Workbook mở lại được, tên sheet và ô đúng |
| Công thức Excel | test_features.py, test_office_integrity.py | Công thức hợp lệ được giữ, công thức sai bị từ chối, cả lô ghi lỗi giữ tệp gốc |
| Định dạng và biểu đồ | test_tools.py, test_features.py | Màu/font/quy tắc và biểu đồ gốc tồn tại trong tệp |
| Sắp xếp bảo toàn dữ liệu | test_office_integrity.py | Giá trị, style, ghi chú và liên kết cùng chuyển dòng, ô ngoài vùng giữ nguyên |
| Giới hạn vùng sửa | test_tools.py | Ghi ngoài vùng bị từ chối, một ô đơn hoạt động như điểm neo |
| Word cơ bản và nâng cao | test_tools.py, test_features.py, test_copy_style.py | Đọc/tạo/chèn/sửa, bảng, nhận xét, Track Changes và style đúng |
| Công thức Word/PowerPoint | test_math.py | Chuyển đổi qua lại ổn định, công thức giữ khả năng chỉnh sửa |
| PowerPoint | test_features.py, test_design.py | Slide, mẫu 16:9, hình khối, bảng, biểu đồ và ghi chú đúng |
| Bố cục PowerPoint | test_layout_check.py, eval/layout_eval.py | Phát hiện lỗi được cài sẵn và đếm báo nhầm trên slide sạch |
| Tính toàn vẹn và hoàn tác | test_tools.py, test_office_integrity.py | Lỗi ghi không đổi tệp, undo phục hồi nội dung và metadata |
| Tệp mẫu | test_office_samples.py | ZIP/XML hợp lệ, mở lại được bằng thư viện đúng định dạng, manifest có hash và yêu cầu kỳ vọng |

Lệnh chạy từ thư mục backend với môi trường đã cài requirements-dev.txt.

```powershell
python -m pytest -q
python -m eval.layout_eval
python -m eval.office_samples --output eval/results/office-samples
```

Bộ mẫu tái sử dụng dữ liệu đầu vào và tiêu chí trong eval/run_eval.py, eval/cases.json. Các bài kiểm thử tool gọi qua ToolExecutor để bao phủ kiểm tra tham số, vùng chọn, ghi tệp và lịch sử phiên.

Khi nghiệm thu với Microsoft Office, mở tệp Excel/Word/PowerPoint, tính lại công thức, kiểm tra font và bố cục, thử sửa dữ liệu biểu đồ và chấp nhận/từ chối Track Changes. Kết quả tự động hiện có được ghi trong VALIDATION.md. Phần đo người dùng được hoãn theo yêu cầu.
