# Kết quả kiểm thử Office AI Agent · 22/11/2026

Lượt chạy dùng mã đang chỉnh sửa trên nền commit `1248e7c`, Windows với NTFS, Python 3.14.7, Node 24.18.0, PostgreSQL 17, Edge và Chrome. Tất cả dữ liệu, tài khoản, workspace và kho phiên dùng fixture. Các lượt chạy tự động dùng provider mock hoặc máy chủ giả lập OpenAI-compatible. [Kế hoạch kiểm thử](2026-11-22-kiem-thu-toan-dien.md)

## Bộ kiểm thử và lỗi đã sửa

| Bộ kiểm thử | Kết quả |
| --- | --- |
| Pytest trên SQLite | 142/142 đạt, bao phủ backend 85% so với mục tiêu 70% |
| Pytest trên PostgreSQL 17 trong Docker | 142/142 đạt |
| Vitest | 38/38 đạt với 2 worker. Lượt đầu chạy đồng thời nhiều bộ test bị timeout khi khởi động worker |
| Playwright, Edge | 13/13 ca ứng dụng và 4/4 ca Native đạt |
| Playwright, Chrome | 13/13 ca ứng dụng và 4/4 ca Native đạt |
| TypeScript và Vite | Build thành công. Vite báo gói JavaScript chính vượt 500 kB sau minify |
| Docker | Nginx, FastAPI, PostgreSQL, LibreOffice và sandbox khởi chạy. Hai tài khoản thử được cách ly. Ba phiên và tệp đọc lại được sau khi tạo lại container backend |
| Bộ đánh giá bố cục PowerPoint | Phát hiện 66/66 slide cài lỗi, 0/36 slide sạch bị báo nhầm |

- PowerPoint báo lỗi khi tạo sơ đồ có công thức và khi kiểm tra kích thước chữ. Cùng một nguyên nhân là một số thành phần công thức có `run.font` rỗng. Đã sửa và chạy lại hai ca từng trượt.
- Excel mất vùng chọn khi lưu bản nháp. Ca Native tái hiện mất chip `B1:D4`, sau khi sửa xác nhận WebSocket gửi đúng `Subfolder/Native Excel.xlsx` và `B1:D4`. Ca PowerPoint xác nhận thao tác lưu vẫn giữ slide 2, với chỉ số `[1]` trong request.
- Đã kiểm tra ba tệp Native trên đĩa bằng thư viện Office và kiểm tra ZIP. Word giữ hai dòng Unicode, Excel giữ số 25 ở B1 và A1 trống, PowerPoint mở lại đủ hai slide.

## Ma trận thực thi

**Đạt** ghi nhận phạm vi trong cột bằng chứng. **Chưa xác minh** ghi nhận phần còn thiếu để kết luận cho cả kịch bản.

| Mã | Trạng thái | Bằng chứng và phần còn thiếu |
| --- | --- | --- |
| WS-01 | Đạt | Chọn và hủy trong hộp thoại Windows thật bằng thư mục tạm. UI mở workspace lồng nhau, đóng tab, mở lại mục đã lưu và đọc được workbook sau khi khởi động lại backend. |
| WS-02 | Đạt | Bốn quyền backend, kế thừa thư mục cha, ngoại lệ tệp, lưu quyền và giữ định danh khi đổi tên. |
| WS-03 | Đạt | Từ chối truy cập sai cấu hình hoặc sai chủ, kiểm tra junction, tệp bị khóa và danh sách phần mở rộng. |
| WS-04 | Đạt | Hủy xóa giữ tệp. Backend kiểm tra lại quyền và đối tượng khi xác nhận. |
| FILE-01 | Đạt | Kiểm tra lưu DOCX/XLSX/PPTX vào NTFS, Ctrl+S, thư mục con, mở lại và đối chiếu đầu ra. |
| FILE-02 | Đạt | Backend đổi tên, chống ghi đè và cập nhật phiên liên quan. Playwright MCP kiểm tra Hủy giữ nội dung, Không lưu đóng bản nháp và Lưu rồi đóng giữ tệp trên đĩa. |
| FILE-03 | Đạt | Tải lên, thumbnail, mở lại phiên và kéo thả Native. Workbook sát 20 MiB được lưu nguyên byte và mở lại đủ 12 sheet. Tệp hỏng, quá hạn mức và mẫu chứa mục VBA đều bị từ chối. |
| FILE-04 | Đạt | Kiểm tra hoàn tác, làm lại, khôi phục, xung đột phiên bản và giữ nguyên bản gốc khi ghi lỗi. |
| DOC-01 | Đạt | Lưu hai dòng Unicode, dùng Backspace nối đoạn, giữ con trỏ tại chỗ nối, giữ định dạng và ranh giới bảng theo ca backend. |
| DOC-02 | Đạt | Kiểm tra bảng, ảnh, công thức, nhận xét, từng đề xuất, bảo toàn số khi viết lại và sao chép phong cách bằng ca xác định. |
| XLS-01 | Đạt | Gõ và sửa ô, Enter, Delete, công thức và số lưu đúng kiểu trong tệp. |
| XLS-02 | Đạt | Kéo ngược, viền ngoài hiện sau khi thả, ba điểm lấy mẫu đường kẻ trong vẫn đủ màu và scope WebSocket giữ đúng sau khi lưu. |
| XLS-03 | Đạt | Công thức liên sheet, định dạng có điều kiện, sắp xếp, lọc, biểu đồ và kiểm chứng round-trip. |
| PPT-01 | Đạt | Thêm và chọn slide, giữ slide qua lưu, gửi đúng scope và thấy slide mới khi tải lại. |
| PPT-02 | Đạt | Công cụ tạo slide, mẫu, bảng, biểu đồ, ghi chú và công thức. Docker sinh ảnh PNG thật từ LibreOffice cho Word và PowerPoint. Nhánh suy giảm khi thiếu LibreOffice đã chạy. |
| CHAT-01 | Đạt | Stream, bước công cụ, kết nối lại giữ yêu cầu đang soạn và mở lịch sử theo phiên. |
| CHAT-02 | Đạt | Lệnh nhanh Word, nguồn trỏ vào ô Excel sau reload và API kiểm tra revision nguồn. |
| MEDIA-01 | Chưa xác minh | Playwright MCP chọn ảnh thật qua file chooser, ghi audio tổng hợp qua MediaRecorder, gọi API chép lời mock, giữ ảnh và bản chép lời qua Save. Mic vật lý và WER thực tế còn chờ. |
| AI-01 | Chưa xác minh toàn bộ | Danh mục model, khóa giả hợp lệ/sai, định dạng API và đổi provider đã kiểm thử tự động. Backend gọi được 9Router thật và chạy đạt một ca Excel. Chưa chạy đủ bộ tác vụ với model phát hành. |
| AI-02 | Đạt | Import, thay, bật/tắt, xóa và agent tự chọn theo metadata từ các skill hợp lệ. |
| USER-01 | Đạt | Kiểm tra chế độ một người dùng, đăng nhập và cách ly phiên cùng tệp giữa hai tài khoản thử. Docker xác nhận tài khoản khác bị từ chối đọc ba tệp và phiên đăng nhập mất hiệu lực sau khi đăng xuất. |
| UI-01 | Đạt | Ngôn ngữ, giao diện, tùy chỉnh phản hồi, màn hẹp và lưu cài đặt qua reload. Độ lệch giữa nút Back to workspace và cột Permissions là 0 px tại 849 và 390 px. |
| UI-02 | Chưa xác minh | Đã kiểm tra phím chọn vùng, focus, nhãn icon. Playwright MCP xác nhận có thể đổi pane bằng bàn phím ở 390 px và thao tác với ô chat, nút gửi, nút lưu. Cần kiểm tra toàn bộ bằng trình đọc màn hình. |
| SUS-01 | Chưa xác minh | Điểm mẫu, tổng hợp và kiểm tra endpoint CSV đạt. Chưa có người tham gia để đo điểm SUS thực tế. |
| OPS-01 | Đạt | Lên schema mới trên SQLite và PostgreSQL. Nâng SQLite mẫu từ 0002 lên 0008 giữ phiên, tin nhắn, con trỏ tệp và cài đặt. Dữ liệu qua lần tạo lại container backend. |
| OPS-02 | Đạt | Backend kiểm tra che PII, lọc log, yêu cầu xác nhận và tình huống thiếu sandbox. Container sandbox chạy dữ liệu CSV, trả đúng kết quả và dừng tác vụ khi quá thời gian. |
| PERF-01 | Đạt trong bộ dữ liệu thử | Đã đo 5–10 lượt với 503 mục được liệt kê, workbook 24 sheet sát 20 MiB, deck 45 slide và phiên chứa 12 tab, 300 tin nhắn. Duyệt được tới mục cuối, chuyển tệp và tải lại đúng nội dung. |

## Đánh giá AI và điều kiện nghiệm thu

Bộ đánh giá đã chạy 97/101 yêu cầu với mock, bỏ qua 4 yêu cầu cần sandbox trong cấu hình lượt chạy đó. Mock xử lý một số luồng cố định và đạt 6/97 yêu cầu, đọc lại được 100% tệp kiểm tra. Phản hồi đầu tiên trung bình 39 ms, trung vị 34 ms và p90 53 ms. Tổng thời gian trung bình 51 ms, trung vị 39 ms và p90 67 ms, với 2,02 bước trung bình.

Trong lượt thử 9Router, API lấy model của ứng dụng trả 48 model và phản hồi không chứa khóa. Ca `xlsx-03-dong-tong` chạy bằng `cx/gpt-6-luna` đạt, gọi thành công cả hai công cụ, Excel đầu ra có dòng tổng và công thức, phản hồi đầu tiên sau 4,33 giây, hoàn tất sau 10,74 giây. Lượt này dùng cấu hình tạm trên kho phiên cô lập.

### OCR cục bộ

Mốc ban đầu với Tesseract 5.5.0 cho CER ảnh rõ 43,1%, toàn bộ 43,2% và 2/10 ảnh rõ đạt ngưỡng. Đường kẻ làm Tesseract bỏ nhiều hàng và ô. OCR đã nhận diện đường kẻ, chỉnh nghiêng nhẹ khi nhận ra lưới và dùng tọa độ từ Tesseract để gán từ vào ô. Công cụ `ocr_image` trả `table` khi nhận ra lưới và kết quả vừa giới hạn. Ảnh văn bản thông thường dùng luồng nhận dạng văn bản hiện có. [Tài liệu Tesseract về tiền xử lý và nhận dạng bảng](https://tesseract-ocr.github.io/tessdoc/ImproveQuality.html)

| Chỉ số trên cùng bộ ảnh tổng hợp | Kết quả lần chạy lại trong Docker |
| --- | --- |
| CER trên 10 ảnh rõ, mục tiêu ≤ 5% | 1,43%, đủ 10/10 ảnh đạt ngưỡng |
| CER trên toàn bộ 50 ảnh | 1,22% |
| Độ chính xác ô trên 40 ảnh có bảng, mục tiêu ≥ 90% | 91,86%, tính bảng bỏ sót là 0% |
| Độ chính xác ô trên 8 ảnh bảng rõ | 89,44% |

Ba ca hồi quy chạy bằng Tesseract thật trong Docker đạt. Hai ca từng trượt kiểm tra hàng bị bỏ sót trong bảng tính và đối chiếu giá trị từng ô hóa đơn. Ca còn lại kiểm tra công văn. Pytest trên Windows đạt 142 ca, bỏ qua 3 ca OCR do máy host thiếu Tesseract.

Trên bộ riêng gồm 6 ảnh cắt từ bản scan công khai, Tesseract đạt CER trung bình **11,66%** và độ chính xác ô trung bình **11,11%** trên 3 ảnh bảng. OCR chưa đạt ngưỡng khi thử với các ảnh này. Bộ gồm trích đoạn ba công điện, hai vùng bảng giá điện và một vùng bảng lệ phí. Kết quả chỉ phản ánh các vùng ảnh đã chấm. [Cổng văn bản Chính phủ](https://vanban.chinhphu.vn/?docid=213617&pageid=27160), [biểu phí](https://datafiles.chinhphu.vn/cpp/files/vbpq/2026/01/154-btc.signed.pdf).

### Hiệu năng trong Playwright MCP

Backend Native trên Windows, SQLite, Vite, dữ liệu tổng hợp. Workspace có 502 tệp Office và một thư mục con được liệt kê. Phiên có 12 tab và 300 tin nhắn. Workbook nặng 20.967.550 byte với 24 sheet, deck có 45 slide. Số đo tính từ thao tác đến khi phần giao diện tương ứng sẵn sàng. p90 dùng thứ hạng gần nhất.

| Thao tác | Lượt | Trung vị | p90 |
| --- | ---: | ---: | ---: |
| Mở danh sách workspace từ editor | 5 | 213 ms | 224 ms |
| Chuyển tab sang workbook đến khi ô A1 hiện | 10 | 2.134 ms | 2.166 ms |
| Tải lại trang đang mở workbook | 10 | 3.158 ms | 3.335 ms |
| Mở phiên và workbook trong cửa sổ mới | 5 | 3.195 ms | 3.371 ms |
| Nạp 300 tin nhắn trong cửa sổ mới | 5 | 845 ms | 964 ms |
| Chuyển tab sang deck đến khi danh sách slide hiện | 10 | 336 ms | 353 ms |
| Chọn slide 45 đến khi chỉ báo đổi | 10 | 142 ms | 148 ms |

Danh sách phân trang đủ 503 mục. Lượt chuyển sang deck đầu tiên mất 2.029 ms. Chỉ số slide đo giao diện editor trong cấu hình Windows thiếu LibreOffice. Lượt đo dùng một máy và Vite dev server.

**Trạng thái nghiệm thu** · Các bộ hồi quy tự động và ngưỡng OCR trên tập ảnh tổng hợp đã đạt. Nghiệm thu đầy đủ còn phụ thuộc vào chất lượng OCR trên ảnh thực tế, kết quả bộ tác vụ với model phát hành, WER với mic vật lý, buổi đo SUS và kiểm tra bằng trình đọc màn hình.

## Chạy lại

Từ `frontend` trên Windows, dùng `npm run e2e` cho bộ mặc định. Bật `$env:E2E_NATIVE = '1'` rồi chạy `npm run e2e -- --workers=1 --trace on` cho bộ Native. Fixture tự khởi động backend và tạo workspace tạm riêng với kho dữ liệu. [Bộ kiểm thử Native](../../../frontend/e2e/native.spec.ts)

Các trace Edge, Chrome và Native, ảnh Excel trước và sau chọn vùng, trace đóng tab, tải tệp, media và CSV của bộ đánh giá được lưu trong thư mục tạm `office-comprehensive-52bb6087d6594ddeaebd40b0413cbfe1` của lượt chạy.

Để chạy lại OCR, dùng `python -m eval.ocr_eval run --engine tesseract` từ `backend` với Tesseract có dữ liệu `vie` và `eng`. CSV và bản tổng hợp lần đo OCR này nằm trong thư mục tạm `office-ocr-0fed9044c4ac4c37b3c8a6c1ade16891`.
