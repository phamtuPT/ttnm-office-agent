# Kết quả kiểm tra ngày 23/11/2026

Môi trường Windows, Python 3.12.10, các dependency được cài từ requirements-dev.txt và package-lock.json. Backend dùng SQLite tạm và provider mock. Các kết quả dưới đây được chạy tại repo office-ai-system sau khi nhập nguồn và bổ sung phần việc của Thức.

| Hạng mục | Lệnh | Kết quả |
|---|---|---|
| Backend, gồm kiểm thử Office mới | `python -m pytest -q --junitxml=eval/results/backend-final.xml` trong backend | 127 passed, 40,02 giây |
| Frontend | `npm test` trong frontend | 31 passed, 7 tệp test |
| Build frontend | `npm run build` | TypeScript và Vite build thành công |
| End-to-end | `npm run e2e` với E2E_PYTHON trỏ đến Python của dự án | 4 passed, 24,3 giây, Edge |
| Bố cục PowerPoint | `python -m eval.layout_eval` trong backend | Phát hiện 66/66 slide cài lỗi, báo nhầm 0/36 slide sạch |
| Tệp mẫu | `python -m eval.office_samples --output eval/results/office-samples` | Xuất 9 tệp và manifest 101 đặc tả tác vụ |

## Lỗi đã tái hiện và sửa

Sắp xếp Excel trước đây chỉ chuyển giá trị và style, khiến ghi chú và hyperlink ở lại dòng cũ. Bài kiểm thử qua ToolExecutor đã thất bại với dữ liệu có ghi chú/liên kết. Mã sửa chụp và di chuyển cả metadata, cập nhật tham chiếu hyperlink theo ô đích và kiểm tra lại qua thao tác undo.

Vùng sắp xếp có ô gộp trước đây trả AttributeError từ openpyxl. Mã sửa phát hiện giao với vùng gộp và trả ToolError rõ ràng trước khi thay đổi tệp. Bài kiểm thử đối chiếu byte của tệp trước và sau yêu cầu bị từ chối.

Bổ sung 7 bài kiểm thử gồm metadata khi sắp xếp, vùng ô gộp, hai trường hợp công thức sai trong lô ghi, tính đọc được của bộ mẫu, bảo toàn thư mục đích có sẵn và dọn kết quả xuất dở khi tạo mẫu lỗi.

## Phạm vi kết quả

Kiểm tra tự động bao phủ việc mở lại tệp bằng openpyxl, python-docx và python-pptx, kiểm tra cấu trúc ZIP/XML, công thức, định dạng, ghi chú, Track Changes, vùng chọn và hoàn tác. Đánh giá bố cục dùng bộ slide tổng hợp. Các luồng trình duyệt chạy với model mock.

Chưa chạy lại 101 yêu cầu qua LLM thật, đo người dùng, hoặc nghiệm thu trực tiếp trong Microsoft Office. Các số liệu LLM/OCR/giọng nói ở docs/EVAL.md thuộc lượt đánh giá của repo nguồn. Đo người dùng được hoãn theo yêu cầu hiện tại.

Build có cảnh báo bundle lớn hơn 500 kB. npm ci báo 4 cảnh báo bảo mật mức low từ cây dependency nguồn. Các kiểm tra nêu trên đều hoàn thành thành công.

Khi chạy pytest trong sandbox Windows, asyncio bị kẹt ở socketpair nội bộ. Lượt kết quả cuối được chạy ngoài sandbox, không cần thay đổi mã ứng dụng để khắc phục hạn chế môi trường này.
