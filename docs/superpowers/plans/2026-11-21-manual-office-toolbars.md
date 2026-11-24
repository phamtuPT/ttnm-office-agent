# Kế hoạch thanh công cụ chỉnh sửa thủ công

**Mục tiêu** — Người dùng mở tệp trong workspace, chỉnh sửa và lưu lại `.xlsx`, `.docx`, `.pptx` ngay trong Office Agent khi trợ lý tắt, chưa cấu hình nhà cung cấp hoặc WebSocket chat mất kết nối.

**Hướng triển khai** — Native, theo thứ tự Excel → Word → PowerPoint. Dùng React, TypeScript, CSS, FastAPI và các thư viện xử lý Office hiện có. Mỗi đợt đưa vào sử dụng một nhóm thao tác trọn vẹn, gồm mở, sửa, lưu, mở lại và hoàn tác.

## Đối chiếu GenOffice

| Tham chiếu trong mã nguồn được cung cấp | Quyết định cho Office Agent |
| --- | --- |
| `apps/docs/src/renderer/components/Ribbon.tsx` nối nút với lệnh sửa vùng chữ và đoạn của trình soạn Word | Chọn đoạn trong Dàn ý, mở chế độ chỉnh sửa đoạn, giữ Bản in để kiểm tra bố cục. Thêm định dạng cơ bản theo vùng chữ và theo đoạn. |
| `apps/sheets/src/renderer/ribbon-actions.ts` có `handleRibbonCommand` và lấy ngữ cảnh của sheet/vùng chọn khi gọi lệnh. `save-actions.ts` xử lý cập nhật workbook | Lấy sheet, vùng chọn và phiên bản từ `XlsxView`. Tận dụng cơ chế ghi ô hiện có rồi thêm các lệnh theo vùng. |
| `apps/slides/src/renderer/components/RibbonHomeTab.tsx` nhận callback theo slide và nội dung đang chọn | Giữ danh sách slide, khung trình chiếu hiện có. Mở bảng chỉnh tiêu đề, nội dung và ghi chú của slide đang xem. |

## Thanh công cụ và thứ tự ưu tiên

Đặt một hàng công cụ dưới dải tab tệp. Nhóm đầu cho **Lưu**, **Hoàn tác**, **Làm lại** và trạng thái lưu. Nhóm sau thay đổi theo loại tệp và vùng chọn. Giữ biểu tượng, màu nhấn, kiểu chữ và khoảng cách của Office Agent. Trên màn hẹp, giữ hành động chính trong hàng và đưa hành động ít dùng vào **Thêm thao tác**. Mọi nút có tên truy cập được bằng bàn phím, tooltip khi dùng biểu tượng và trạng thái vô hiệu hóa theo ngữ cảnh. Các phím tắt chỉ hoạt động trong vùng tài liệu, giữ cách nhập của chat và bộ gõ tiếng Việt.

| Đợt | Thao tác bắt buộc | Theo sau nếu người dùng cần thêm |
| --- | --- | --- |
| 1 · Excel | Sửa giá trị/công thức, sao chép/dán bảng ô, xóa nội dung vùng, in đậm/nghiêng, màu nền, định dạng Số/Phần trăm/Ngày, tính tổng, thêm sheet | Căn lề ô, viền, sắp xếp/lọc, chèn hàng/cột, biểu đồ thủ công |
| 2 · Word | Thêm và sửa đoạn, dán văn bản, in đậm/nghiêng/gạch chân phần được chọn, căn lề đoạn, kiểu Văn bản thường/Tiêu đề. Giữ nút Duyệt đề xuất và Bản in | Danh sách gạch đầu dòng, tìm/thay thế, chèn ảnh/bảng, chỉnh trực tiếp trên trang giấy |
| 3 · PowerPoint | Thêm slide, sửa chỗ giữ tiêu đề/nội dung có hỗ trợ, sửa ghi chú, chuyển vị trí lên/xuống, xóa slide có xác nhận trong trường hợp an toàn | Chèn ảnh/hộp chữ, kéo thả bố cục, nhân bản slide, trình chiếu toàn màn hình |

## Quy tắc lưu và quyền

- Giao diện đọc trạng thái lưu từ thao tác trên tệp. Excel lưu từng lần xác nhận ô, dán hoặc định dạng như hiện hành. Word và PowerPoint có bản nháp cục bộ, lưu bằng nút **Lưu** hoặc `Ctrl+S`. Khi rời tệp với bản nháp hoặc đang lưu, giữ bản nháp hoặc cho người dùng chọn lưu/bỏ/hủy trước khi rời. Hành động thành công cập nhật phiên bản, trình xem và lịch sử của chính tệp đó.
- API chỉnh thủ công đi qua xác thực workspace/chủ sở hữu và kiểm tra loopback Origin như `/cells`. Dùng `WorkspaceAccess(..., owner=True)` giống chỉnh ô và duyệt đề xuất hiện tại. Các quyền chỉnh riêng cho agent tiếp tục áp dụng cho agent. Tệp ngoài root, tệp cũ `.xls`, `.doc`, `.ppt`, đường dẫn không hợp lệ và lỗi quyền hệ thống được xử lý tại backend. Giao diện báo rõ khi tệp hoặc mục đang chọn chỉ xem được.
- Một thao tác hợp lệ tạo tối đa một phiên bản. Kiểm tra đúng `revision` khi đọc và khi ghi, xác thực ZIP Office và nội dung lệnh, sửa bản tạm rồi thay qua `WorkspaceAccess.replace`. Lệnh rỗng hoặc không thay đổi nội dung trả lại phiên bản hiện tại. Nếu có chỉnh từ ứng dụng khác, từ agent hoặc từ tab khác, trả `409`, giữ bản nháp để người dùng sao chép hoặc đối chiếu với bản mới. Việc tải lại giữ nguyên dữ liệu trên đĩa. Dùng Hoàn tác/Làm lại **của tệp** cho thao tác thủ công, giữ lịch sử yêu cầu AI riêng.
- Xử lý định dạng có nguy cơ mất cấu trúc. Dùng fixture có định dạng, liên kết, trường, công thức, ảnh, bảng, slide master và ghi chú để kiểm tra mở lại. Nếu đường ghi thư viện làm mất phần quan trọng của fixture, giới hạn thao tác tương ứng cho đến khi có cách bảo toàn. Tôn trọng bảo vệ chỉnh sửa của tài liệu hoặc vùng được hỗ trợ.

## 1. Khung thanh công cụ và Excel

**Tệp** — `frontend/src/components/{WorkspaceFiles,PreviewPane}.tsx`, tạo `ManualToolbar.tsx`, `frontend/src/{api.ts,styles.css,locales/en.json}`, `backend/app/api/workspaces.py`, `backend/app/tools/excel.py`.

- [ ] Đặt thanh công cụ vào vùng tài liệu của `WorkspaceFiles`, giữ thanh xem và lịch sử truy cập được khi lưới cuộn. Chia sẻ trạng thái sheet, ô neo, vùng chọn và lượt lưu với `XlsxView`. Đọc từ tệp để hiển thị định dạng hiện tại trên lưới và trạng thái hỗn hợp trên thanh công cụ. Khoá nút ghi khi đang lưu, xem phiên bản cũ hoặc thiếu một vùng hợp lệ.
- [ ] Đọc nội dung clipboard dạng TSV từ thao tác `paste`, dán từ ô neo theo hình chữ nhật và gửi một lô qua `PUT /api/workspaces/{id}/cells`. Giới hạn 500 ô cho mỗi lần dán hoặc xóa nội dung theo API hiện có. Vượt ngưỡng, ra ngoài giới hạn lưới/Excel, ô gộp không phải ô neo hoặc ô bị bảo vệ sẽ báo lỗi và giữ nguyên lô. Dán công thức dưới dạng công thức, giữ chuỗi như `0012` khi ô đích có định dạng Text. Sao chép dùng giá trị hiển thị theo bảng, công thức được nhập và sửa qua ô hoặc thanh công thức.
- [ ] Dùng endpoint `POST /api/workspaces/{id}/manual-edit` với thân `{path, revision, edit}`. `edit` là union có phân loại, riêng cho Excel gồm `xlsx.format_range` và `xlsx.add_sheet`. Định dạng chỉ nhận kiểu số từ danh sách cố định, màu `#RRGGBB`, giá trị boolean nhỏ gọn và vùng tối đa 500 ô. Tái dùng logic `excel_format_range` và `excel_add_sheet`, xác thực tên sheet và chuyển tới sheet mới sau khi lưu. Tính tổng lấy phạm vi đang chọn, điền công thức vào ô đích trong chế độ soạn để người dùng Enter xác nhận. Ô đích có dữ liệu phải được người dùng chọn lại hoặc xác nhận thay thế.
- **Nghiệm thu** — Trong worksheet trống, dán bảng 2×3 rồi hoàn tác một lần, nhập `SUM`, đổi định dạng một vùng và thêm sheet. Mở lại bằng ứng dụng Office, kiểm tra công thức, giá trị và định dạng; kiểm tra lô lỗi không ghi dở hoặc tạo phiên bản.

## 2. Word theo từng đoạn

**Tệp** — `frontend/src/components/{WorkspaceFiles,ManualToolbar,WordReview}.tsx`, tạo `WordParagraphEditor.tsx`, `frontend/src/api.ts`, `backend/app/api/workspaces.py`, `backend/app/tools/word.py`.

- [ ] Thêm nút **Sửa đoạn** ở Dàn ý và **Thêm đoạn** ở thanh công cụ. Thêm `GET /api/workspaces/{id}/manual-target` với `path`, `revision` và một trong hai tham số `paragraph` (chỉ số từ 0 cho Word) hoặc `slide_id` (ID trong tệp PowerPoint). Với Word, trả đầy đủ nội dung, các run chữ có kiểu tương ứng và khả năng chỉnh của đoạn. Dàn ý hiện giữ bản rút gọn để hiển thị. Bản in cập nhật sau khi lưu.
- [ ] Thêm các thao tác `docx.replace_text`, `docx.format_text`, `docx.format_paragraph`, `docx.add_paragraph` vào endpoint chỉnh thủ công. Chỉ số đoạn và vị trí bắt đầu/kết thúc được ràng buộc theo phiên bản. Quãng chữ tính bằng điểm mã Unicode để tránh lệch vị trí với ký tự ngoài BMP. Dùng đột biến hẹp trên các run chữ thường, giữ kiểu run ngoài vùng, cấu trúc đoạn và các thành phần còn lại trong tệp. Chỉ bật đổi kiểu đoạn khi style tương ứng hiện diện trong tài liệu. Lưu nội dung trước khi định dạng một vùng nếu đoạn đang có bản nháp chưa lưu.
- [ ] Với đoạn có trường, công thức, ảnh nội tuyến, hyperlink, dấu đánh dấu hoặc đề xuất đang chờ, chế độ sửa báo hạn chế ngay trên đoạn. Giữ luồng xử lý đề xuất sẵn có. Sau khi chấp nhận hoặc từ chối, tải lại đoạn theo phiên bản mới trước khi sửa tay. Nút **Thêm đoạn** hỗ trợ cả tài liệu trống.
- **Nghiệm thu** — Thêm một đoạn, sửa vài từ, in đậm riêng vùng đã chọn, căn lề, mở Bản in và tải lại `.docx`. Xác nhận phần ngoài vùng giữ định dạng. Kiểm tra đoạn dài hơn 300 ký tự, ký tự tiếng Việt và emoji, hình/bảng lân cận và đoạn có sửa đổi đang chờ duyệt.

## 3. PowerPoint theo slide

**Tệp** — `frontend/src/components/{SlideViewer,WorkspaceFiles,ManualToolbar}.tsx`, tạo `SlideContentEditor.tsx`, `frontend/src/api.ts`, `backend/app/api/workspaces.py`, `backend/app/tools/pptx.py`.

- [ ] Dùng slide đang xem làm đích của thao tác thủ công. Giữ lựa chọn slide gửi cho trợ lý trong trạng thái riêng. Endpoint đọc mục trả slide ID, shape ID và nội dung có thể sửa kèm phiên bản. Giao diện hiện tiêu đề/nội dung dạng đoạn và ghi chú. Dữ liệu chỉnh sửa dựa vào PPTX gốc nên dùng được cả khi thiếu LibreOffice.
- [ ] Thêm các thao tác `pptx.update_placeholder`, `pptx.update_notes`, `pptx.add_slide`, `pptx.move_slide`, `pptx.delete_slide`. Tái dùng logic thêm slide và thay thứ tự trong `pptx.py`. Sửa placeholder văn bản đơn giản và ghi chú văn bản thuần, tránh dùng thao tác ghi đè toàn bộ shape có kiểu trộn, trường hoặc công thức. Giữ theme và bố cục gốc; thêm slide theo bố cục **Trống** hoặc **Tiêu đề và nội dung** khi mẫu hỗ trợ.
- [ ] Xác nhận trước khi xóa, giữ ít nhất một slide và chặn xóa slide có liên kết đích hoặc tham chiếu cấu trúc chưa có hỗ trợ. Sau khi thêm, đổi thứ tự hoặc xóa, điều hướng bằng ID slide và cập nhật chỉ số. Đồng bộ lựa chọn gửi agent để chỉ số cũ không trỏ sang slide khác.
- **Nghiệm thu** — Tạo ba slide, sửa tiêu đề và ghi chú, đổi thứ tự, xóa một slide rồi hoàn tác. Kiểm tra bản tải về giữ ID các slide còn lại, giữ mẫu và hình ảnh, giữ ghi chú đúng slide. Chạy với ảnh render và với Dàn ý khi dịch vụ render tắt.

## Kiểm thử bàn giao mỗi đợt

- Backend — Mở rộng `backend/tests/test_workspaces.py` cho quyền chủ workspace, tệp ngoài root, lệnh sai định dạng, `409`, lỗi khi lưu, lịch sử từng tệp và fixture đọc lại được với thư viện Office. Tạo tham số thử thao tác theo phiên bản cũ, khi agent cùng ghi và khi quyền Agent bị tắt nhưng chủ workspace vẫn chỉnh được.
- Frontend — Bổ sung kiểm thử đơn vị cho trạng thái nút theo vùng chọn, dấu lưu và xung đột, cùng kiểm thử Playwright cho một luồng chỉnh thực tế mỗi loại. Kiểm tra `npm test`, `npm run build`, `npm run e2e` và `git diff --check`.
- Playwright MCP trên thư mục Windows tạm — Chặn kết nối WebSocket chat và dùng cấu hình chưa có model, thao tác sửa phải lưu được qua HTTP cục bộ mà không có lời gọi provider. Kiểm tra ô nhập và phím tắt hoạt động với tiếng Việt, toolbar dùng được ở 1366 × 690 và 390 × 844, sáng/tối, hiển thị Anh/Việt. Mở phiên bản tải xuống để đối chiếu nội dung thật của từng loại tệp.
