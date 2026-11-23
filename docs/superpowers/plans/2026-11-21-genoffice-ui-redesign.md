# Kế hoạch tái thiết kế Office Agent theo video GenOffice

**Mục tiêu** — Mở tệp nhanh từ workspace cục bộ, dành phần lớn màn hình cho tài liệu và đưa trợ lý vào cùng luồng chọn vùng, ra lệnh, kiểm tra kết quả.

**Phạm vi** — Trang workspace, khung phiên làm việc, thanh công cụ và khung xem Excel, Word, PowerPoint, bảng trợ lý, trạng thái trên màn hẹp. Dùng React, TypeScript, CSS và các API hiện có. Thực hiện Native trong một phiên.

## Các cảnh tham chiếu

| Mốc | Chi tiết quan sát | Áp dụng vào Office Agent |
| --- | --- | --- |
| [00:09](https://www.youtube.com/watch?v=B2pLdMX95v4&t=9s) | Lối tắt tạo/mở tệp ở trên, danh sách gần đây bên dưới | Rút gọn thẻ minh họa thành bốn hành động và danh sách phiên theo workspace |
| [00:15](https://www.youtube.com/watch?v=B2pLdMX95v4&t=15s), [00:33](https://www.youtube.com/watch?v=B2pLdMX95v4&t=33s) | Ô lệnh có ngữ cảnh, tệp Word ở giữa, đoạn đang chọn được đánh dấu | Gắn rõ tệp/vùng vào ô soạn và đưa lệnh nhanh, duyệt đề xuất về đúng nơi làm việc |
| [00:51](https://www.youtube.com/watch?v=B2pLdMX95v4&t=51s), [00:57](https://www.youtube.com/watch?v=B2pLdMX95v4&t=57s) | Bảng tính và biểu đồ chiếm phần lớn màn hình, trả lời của AI ở cột bên phải | Cho lưới dùng trọn phần chiều cao còn lại, giữ thanh công thức và cho phép ẩn trợ lý |
| [01:03](https://www.youtube.com/watch?v=B2pLdMX95v4&t=63s) | Danh sách slide bên trái, slide chính ở giữa, trợ lý bên phải | Thêm điều hướng slide ngay trong khung xem PowerPoint |

## Bố cục đề xuất

```text
┌────────────────────────────────────────────────────────────────────────────┐
│ office.agent   [Workspace A ×] [Workspace B ×] [+]      Provider  Settings   │
├───────────────────────────────────────────────────┬────────────────────────┤
│ [Duyệt tệp]   [Bảng.xlsx] [Kế hoạch.docx]   [Tải lên]│ Trợ lý            [Ẩn] │
│ Thanh công cụ theo loại tệp                         │ Hội thoại và nguồn     │
│                                                     │                        │
│        Lưới / trang Word / slide chính              │ Tệp / vùng đang chọn   │
│                                                     │ Ô soạn   [Ảnh] [Mic]   │
│ Tab sheet hoặc điều hướng trình xem                 │               [Gửi]    │
└─────────────────────────────────────────────────────┴────────────────────────┘
```

- Dùng logo, phông chữ và token giao diện của Office Agent. Phân vùng bằng nền và đường kẻ mảnh, dùng màu nhấn đã lưu cho thao tác chính, focus và vùng chọn. Giữ chế độ sáng, tối, hệ thống và ngôn ngữ Anh/Việt.
- Từ 1.100 px, tài liệu ở trái và trợ lý ở phải. Trợ lý rộng 360 px mặc định, đóng/mở bằng nút có nhãn. Khi đóng, tài liệu lấy toàn bộ chiều rộng. Dải tab workspace và tệp cuộn ngang trong chính dải tab.
- Dưới 1.100 px, phiên làm việc có hai tab **Tài liệu** và **Trợ lý**. Mở phiên vào Tài liệu. Lệnh nhanh chuyển sang Trợ lý, bấm nguồn chuyển về Tài liệu. Giữ component đang dùng để bảo toàn bản nháp, ảnh chờ gửi, lịch sử chat, tệp và vị trí cuộn khi đổi tab. Nút trong vùng chạm chính cao tối thiểu 44 px ở màn hình điện thoại.
- Bảng trợ lý luôn có hàng thao tác đính kèm ảnh, mic và Gửi/Dừng. Nút **Tải tệp Office** nằm cạnh tab tệp và nhận kéo thả. Hai thao tác có nhãn riêng để người dùng biết ảnh đi vào yêu cầu và tệp Office đi vào workspace.

## Thứ tự triển khai

### 1. Workspace và danh sách phiên

- [ ] Giữ tab workspace, nút `+`, đóng/mở lại workspace và luồng chọn thư mục Windows hiện có. Mỗi workspace có trang với bốn hành động Word, Excel, PowerPoint, Mở tệp. Đặt **Quyền hạn agent** cạnh tiêu đề workspace.
- [ ] Thay các thẻ gần đây cỡ lớn bằng danh sách có loại tệp, tên phiên, số tệp và thời điểm hoạt động. Giữ bộ lọc loại, sắp xếp, menu xóa có xác nhận và ảnh xem trước khi có. Mở phiên có tệp sẽ hiện tệp đang làm. Phiên chưa chọn tệp sẽ hiện trình duyệt thư mục.
- **Tệp** — `frontend/src/App.tsx`, `frontend/src/components/TopBar.tsx`, `WorkspaceChooser.tsx`, `frontend/src/pages/HomePage.tsx`, `WorkspacePermissionsPage.tsx`, `frontend/src/styles.css`.
- **Nghiệm thu** — Chọn một thư mục tạm, tạo và mở lại phiên, đóng workspace rồi mở lại từ danh sách. Kiểm tra phiên hiển thị đúng workspace và quyền theo cây vẫn truy cập được.

### 2. Khung phiên và bảng trợ lý

- [ ] `WorkspacePage` điều phối hai vùng Tài liệu/Trợ lý và chế độ màn hẹp. Tách cuộn lịch sử chat, nội dung tệp và dải tab. Giữ thanh công cụ tệp cùng hàng soạn trong vùng nhìn, kể cả lúc tải, ghi âm hoặc kết nối lại.
- [ ] Dùng chung `FileList` cho tab tệp và nút tải Office, bỏ tiêu đề tệp lặp trong khung xem. Giữ **Duyệt tệp** cạnh dải tab và cho phép quay về tệp đang mở. Đưa Làm mới và các thao tác ít dùng vào menu khi thiếu chiều ngang.
- [ ] Tổ chức `ChatPanel` theo thứ tự hội thoại → tệp/vùng/ảnh đính kèm → ô soạn. Giữ Skill, dán/chọn ảnh, mic, Gửi/Dừng, thông báo kết nối và bản nháp. Nút ẩn hoặc đổi tab chỉ đổi vùng hiển thị của phiên. Hiện thông tin về nhà cung cấp AI đám mây bên cạnh ngữ cảnh gửi.
- **Tệp** — `frontend/src/pages/WorkspacePage.tsx`, `frontend/src/components/{ChatPanel,VoiceButton,FileList,WorkspaceFiles}.tsx`, `frontend/src/styles.css`, `frontend/src/locales/en.json`.
- **Nghiệm thu** — Gõ bản nháp, đính kèm ảnh và đổi tab hai lần. Kiểm tra bản nháp và ảnh còn nguyên. Mô phỏng nhận dạng giọng nói và kiểm tra văn bản đi vào đúng ô soạn. Tải riêng một tệp Office rồi kiểm tra tệp xuất hiện trong tab và mở được.

### 3. Khung xem theo loại tài liệu

- [ ] **Excel** — Giữ `XlsxView`, thanh công thức, bảng cuộn nội bộ và dải sheet dễ thấy. Nới khung lưới đến mép vùng tài liệu. Giữ điều hướng bàn phím, chọn vùng, lệnh nhanh, biểu đồ và lưu ô theo phiên bản.
- [ ] **Word** — Mở mặc định ở Bản in với trang giấy đặt giữa. Dùng nút Dàn ý để chọn đoạn và chạy lệnh nhanh. Bấm nguồn hoặc đề xuất cần định vị sẽ mở Dàn ý và cuộn đến đoạn tương ứng. Đặt Duyệt đề xuất và Lịch sử cạnh thanh công cụ Word, giữ chấp nhận/từ chối từng sửa đổi.
- [ ] **PowerPoint** — Dùng dữ liệu slide hiện có cho danh sách thu nhỏ và một slide chính. Tách slide đang xem khỏi tập slide được chọn để gửi cho agent. Khi dịch vụ kết xuất trang không có sẵn, danh sách dùng số slide và slide chính hiện dàn ý có thể chọn. Ở khổ hẹp, điều hướng thu nhỏ thành nút Trước/Tiếp và chỉ số slide.
- [ ] Tái dùng xử lý lịch sử, tải về, hoàn tác/làm lại của từng tệp, hoàn tác yêu cầu, kiểm tra quyền và phiên bản. Mỗi thanh công cụ chỉ hiện hành động đã hỗ trợ cho loại tệp đó. Trạng thái tải/lỗi xuất hiện trong vùng đang thao tác và cho phép thử lại bằng luồng có sẵn.
- **Tệp** — `frontend/src/components/{WorkspaceFiles,PreviewPane,WordReview,SelectionActions}.tsx`, `frontend/src/pages/WorkspacePage.tsx`, `frontend/src/styles.css`, `frontend/src/locales/en.json`.
- **Nghiệm thu** — Sửa và hoàn tác một ô Excel, duyệt hai đề xuất Word bằng hai quyết định khác nhau, chuyển slide PowerPoint rồi chọn nhiều slide cho một yêu cầu. Bấm nguồn từ chat để kiểm tra mở đúng tệp và tô sáng đúng ô hoặc đoạn.

### 4. Kiểm tra trước khi bàn giao

- [ ] Chạy `npm test`, `npm run build` và `npm run e2e` trong `frontend`. Mở rộng kịch bản Playwright hiện có trong `frontend/e2e/app.spec.ts` cho đổi vùng trên màn hẹp, duy trì bản nháp và mở nguồn sau khi đổi vùng.
- [ ] Dùng Playwright MCP chụp trước/sau tại **1440 × 900**, **1366 × 690**, **1024 × 768** và **390 × 844**. Kiểm tra cuộn dọc thuộc từng vùng, cuộn ngang thuộc lưới hoặc dải tab, tên tệp/workspace dài và focus bằng bàn phím. Ở 390 × 844, sau khi chọn Trợ lý, ô soạn, mic, ảnh và nút Gửi nằm trong vùng nhìn khi bàn phím ảo đang đóng.
- [ ] Kiểm tra sáng/tối, tiếng Anh mặc định và tiếng Việt. Chạy qua một phiên native Windows trong thư mục tạm với upload Office, sửa tệp, quyền bị từ chối cùng trạng thái kết nối lại. Kiểm tra PowerPoint có ảnh trang khi môi trường có LibreOffice và kiểm tra dàn ý khi thiếu dịch vụ kết xuất. Đối chiếu thay đổi bằng `git diff --check`.

## Bằng chứng hiện trạng

Đã xem các khung hình tại các mốc trên. Đo bằng Playwright trên bản hiện tại cho thấy ở **390 × 844**, ô soạn của phiên Excel bắt đầu ở khoảng **1.454 px** từ đầu trang. Ở **1366 × 690**, ô soạn nằm trong màn hình nhưng dải tab và thanh công cụ lặp tên tệp, còn khung tài liệu chịu khoảng đệm lớn. Các số đo là của phiên Excel đang dùng để quan sát bố cục.
