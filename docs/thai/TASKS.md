# Phân công và tiêu chí nghiệm thu của Hoàng Văn Thái

Phạm vi theo bảng phân công 6 tuần và `docs/PHAN_CONG.md`: kiến trúc thông tin, wireframe/prototype, xây dựng ứng dụng frontend React, tích hợp luồng tương tác với agent, kiểm thử giao diện và đánh giá tính khả dụng.

## Đối chiếu theo tuần

| Tuần | Nhiệm vụ phân công | Sản phẩm trong repo | Tiêu chí nghiệm thu |
|---|---|---|---|
| 1 | Nghiên cứu giao diện hệ thống tương tự; xác định kiến trúc thông tin và luồng sử dụng | `COMPETITIVE_UI.md`, `IA_AND_FLOWS.md` | So sánh ≥ 3 hệ thống thực tế; sơ đồ cấu trúc màn hình và luồng thao tác chính/lỗi rõ ràng |
| 2 | Thiết kế wireframe, prototype Figma; thiết kế luồng giao diện chat, xem trước tài liệu | `WIREFRAME_FIGMA.md`, `DESIGN_RATIONALE.md`, `docs/DESIGN.md` | Đủ khung màn hình trang chủ, không gian làm việc, luồng micro/lỗi micro, token màu – chữ nhất quán |
| 3 | Xây dựng frontend React, giao diện chat, danh sách tệp và khung xem trước | `frontend/` (`App.tsx`, `TopBar.tsx`, `HomePage.tsx`, `FileList.tsx`, `PreviewPane.tsx`, `ChartView.tsx`, `MathText.tsx`) | Hiển thị đúng Excel (lưới + thanh công thức + biểu đồ SVG), Word (dàn ý/bản in + KaTeX), PowerPoint (ảnh slide/dàn ý) |
| 4 | Tích hợp API, hiển thị trạng thái xử lý, chọn vùng sửa, giao diện lỗi và hoàn tác | `api.ts`, `useChatSocket.ts`, `ChatPanel.tsx`, `VoiceButton.tsx`, `ConfirmDialog.tsx`, `HistoryDialog.tsx`, `SettingsDialog.tsx`, `WorkspacePage.tsx` | Nhận luồng sự kiện WebSocket thời gian thực, phân biệt ô neo đơn với vùng giới hạn sửa, hoàn tác 1 nhấp và khôi phục lịch sử |
| 5 | Kiểm thử frontend, đánh giá Nielsen, Cognitive Walkthrough, tổ chức thử nghiệm người dùng và thu thập SUS | `SusPage.tsx`, `backend/app/api/sus.py`, `frontend/src/__tests__/`, `frontend/e2e/`, `NIELSEN_EVALUATION.md`, `COGNITIVE_WALKTHROUGH.md`, `USABILITY_TEST_PLAN.md` | Vitest và Playwright xanh; phiếu SUS 10 câu hoạt động kèm trang tổng hợp và xuất CSV |
| 6 | Cải tiến giao diện theo phản hồi, đánh giá tính khả dụng | Cải tiến `ChatPanel.tsx` & `styles.css`, `ACCESSIBILITY_AUDIT.md`, `VALIDATION.md`, `HANDOFF.md` | Bổ sung trạng thái đang lập kế hoạch, nâng độ tương phản chữ phụ đạt WCAG AA, tổng hợp bàn giao |
