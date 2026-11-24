# Bảng truy vết 25 nhánh và Pull Request — Hoàng Văn Thái

Đối chiếu từng phần công việc của Hoàng Văn Thái từ repo nguồn `phamtuPT/ttnm-office-agent` và hồ sơ HCI 6 tuần sang các nhánh tích hợp trên `nhom-7-ttnm/office-ai-system`.

| Phần | Tuần | Nhánh | Tệp chính | Nội dung |
|---|---|---|---|---|
| 01 | Tuần 1 | `docs/thai-01-competitive-ui-study` | `TASKS.md`, `COMPETITIVE_UI.md` | Đối chiếu phân công 6 tuần của Hoàng Văn Thái và khảo sát bố cục giao diện các công cụ Office kết hợp AI. |
| 02 | Tuần 1 | `docs/thai-02-ia-and-user-flows` | `IA_AND_FLOWS.md` | Thiết lập cấu trúc định tuyến màn hình và 4 luồng tương tác chính (tạo phiên, chọn vùng sửa, giọng nói/ảnh, hoàn tác). |
| 03 | Tuần 2 | `docs/thai-03-wireframe-prototype-spec` | `WIREFRAME_FIGMA.md` | Mô tả khung dây Trang chủ, Không gian làm việc chia đôi và 4 trạng thái luồng micro/lỗi micro. |
| 04 | Tuần 2 | `docs/thai-04-design-system` | `DESIGN.md`, `DESIGN_RATIONALE.md` | Tài liệu hoá hệ thống thiết kế giao diện cửa sổ ứng dụng, bảng màu sáng/tối, chữ Inter Tight và lập luận thiết kế. |
| 05 | Tuần 3 | `feat/thai-05-frontend-scaffold` | `package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts` (+4 tệp) | Thiết lập cấu hình gói frontend React 18 + TypeScript + Vite cùng Dockerfile và Nginx phục vụ đóng gói. |
| 06 | Tuần 3 | `feat/thai-06-styles-and-theme` | `styles.css`, `theme.ts` | Hiện thực bảng token màu sáng/tối, kiểu khung cửa sổ có dải tab liền khối, bố cục đáp ứng và quản lý theme. |
| 07 | Tuần 3 | `feat/thai-07-routing-tabs-types` | `types.ts`, `router.ts`, `openTabs.ts` | Khai báo kiểu dữ liệu phiên/tệp/công cụ, bộ định tuyến hash và lưu trữ dải tab phiên đang mở. |
| 08 | Tuần 3 | `feat/thai-08-icons-markdown-math` | `icons.tsx`, `Markdown.tsx`, `MathText.tsx` | Xây dựng hình thu nhỏ SVG cho từng loại tệp Office, trình hiển thị Markdown an toàn và công thức toán KaTeX. |
| 09 | Tuần 3 | `feat/thai-09-topbar-and-home` | `TopBar.tsx`, `HomePage.tsx` | Hiện thực thanh cửa sổ dùng chung và màn hình Trang chủ với 4 ô tạo phiên mới, tìm kiếm, lọc và xoá phiên. |
| 10 | Tuần 3 | `feat/thai-10-auth-and-app-shell` | `AuthPage.tsx`, `App.tsx`, `main.tsx` | Kết nối định tuyến màn hình, trạng thái đăng nhập tuỳ chọn, hộp thoại cài đặt và thông báo lỗi toàn cục. |
| 11 | Tuần 3 | `feat/thai-11-filelist-and-formulas` | `FileList.tsx`, `formulas.ts`, `fast-formula-parser.d.ts` | Thêm thanh chọn tệp trong phiên và bộ tính giá trị công thức bảng tính phục vụ xem trước tức thì. |
| 12 | Tuần 3 | `feat/thai-12-chart-preview` | `ChartView.tsx` | Đọc vùng dữ liệu workbook và dựng biểu đồ cột/đường/tròn bằng SVG đồng bộ bảng màu với tệp xuất. |
| 13 | Tuần 3 | `feat/thai-13-document-preview-pane` | `PreviewPane.tsx` | Hiện thực lưới Excel chuẩn ARIA có thanh công thức và sửa ô trực tiếp, xem trước dàn ý/bản in Word và slide PowerPoint. |
| 14 | Tuần 4 | `feat/thai-14-api-and-websocket` | `api.ts`, `useChatSocket.ts` | Kết nối các điểm cuối quản lý phiên, tệp, phiên bản, cài đặt và kênh WebSocket nhận tiến trình agent. |
| 15 | Tuần 4 | `feat/thai-15-voice-input` | `VoiceButton.tsx` | Tích hợp Web Speech API (vi-VN) kèm đường dự phòng ghi âm gửi máy chủ, không tự gửi và báo lỗi micro rõ ràng. |
| 16 | Tuần 4 | `feat/thai-16-chat-panel-and-confirm` | `ChatPanel.tsx`, `ConfirmDialog.tsx` | Hiển thị dòng kế hoạch, khối nhật ký công cụ, chip phân biệt ô neo/vùng khoá sửa, đính kèm ảnh, nút Dừng và xác nhận thao tác. |
| 17 | Tuần 4 | `feat/thai-17-history-and-settings` | `HistoryDialog.tsx`, `SettingsDialog.tsx` | Cho phép xem chi tiết khác biệt từng thế hệ sao lưu để khôi phục và đổi nhà cung cấp/mô hình AI ngay trên giao diện. |
| 18 | Tuần 4 | `feat/thai-18-workspace-integration` | `WorkspacePage.tsx` | Ghép nối hội thoại thời gian thực với danh sách tệp, khung xem trước, kéo thả tệp, đổi tên phiên và hoàn tác yêu cầu. |
| 19 | Tuần 5 | `feat/thai-19-sus-survey-module` | `sus.py`, `SusPage.tsx` | Bổ sung điểm cuối tính điểm SUS chuẩn Brooke (1996), trang điền phiếu `#/sus`, trang thống kê `#/sus/ket-qua` và xuất CSV. |
| 20 | Tuần 5 | `test/thai-20-unit-home-auth-sus` | `vitest.config.ts`, `setup.ts`, `home.test.tsx`, `auth-sus.test.tsx` (+2 tệp) | Thiết lập môi trường kiểm thử JSDOM/Vitest và bộ test đơn vị cho điều hướng Trang chủ, xác thực, phiếu SUS, công thức và KaTeX. |
| 21 | Tuần 5 | `test/thai-21-unit-chat-grid-voice` | `chat.test.tsx`, `grid.test.tsx`, `voice-chart-theme.test.tsx` | Kiểm thử gom khối công cụ, phân biệt vùng chọn, điều hướng/sửa ô bằng bàn phím, luồng lỗi micro và đọc vùng biểu đồ SVG. |
| 22 | Tuần 5 | `test/thai-22-e2e-playwright` | `playwright.config.ts`, `app.spec.ts` | Cấu hình chạy tự động backend giả lập + Vite để kiểm thử toàn trình giao việc, sửa lưới Excel, quản lý phiên và Markdown. |
| 23 | Tuần 5 | `docs/thai-23-nielsen-and-cw` | `NIELSEN_EVALUATION.md`, `COGNITIVE_WALKTHROUGH.md`, `USABILITY_TEST_PLAN.md` | Lập báo cáo rà soát 10 nguyên tắc Nielsen, phân tích Cognitive Walkthrough 3 tác vụ trọng tâm và quy trình đo SUS. |
| 24 | Tuần 6 | `feat/thai-24-usability-refinements` | `ChatPanel.tsx`, `styles.css`, `chat.test.tsx`, `ACCESSIBILITY_AUDIT.md` | Phân biệt trạng thái Đang lập kế hoạch… trước bước công cụ, nâng tương phản chữ phụ chế độ sáng và bổ sung kiểm thử. |
| 25 | Tuần 6 | `docs/thai-25-usability-handoff` | `VALIDATION.md`, `HANDOFF.md`, `README.md` | Ghi nhận kết quả kiểm chứng tự động frontend, tổng hợp hồ sơ bàn giao 25 nhánh/PR của Thái và cập nhật README. |
