# Bàn giao phần việc của Hoàng Văn Thái

Phần việc giao diện người dùng, kiến trúc thông tin, hệ thống thiết kế, kiểm thử frontend và đánh giá tính khả dụng được tách thành **25 nhánh / 25 Pull Request** bám sát kế hoạch 6 tuần, đối chiếu từ repo nguồn `phamtuPT/ttnm-office-agent` (ghi trong `docs/SOURCE.md`) và bổ sung hồ sơ HCI cùng cải tiến khả dụng tại `docs/thai/`.

## Tổng hợp theo giai đoạn 6 tuần

| Tuần | Nhánh tiêu biểu | Nội dung bàn giao | Số nhánh / PR |
|---|---|---|---|
| Tuần 1 | `docs/thai-01..02` | Phân tích hệ thống tương tự, kiến trúc thông tin và 4 luồng sử dụng đa phương thức | 2 |
| Tuần 2 | `docs/thai-03..04` | Đặc tả wireframe, các trạng thái prototype (gồm luồng micro/lỗi micro), hệ thống thiết kế `docs/DESIGN.md` và lập luận thiết kế | 2 |
| Tuần 3 | `feat/thai-05..13` | Khởi tạo React 18 + TypeScript + Vite, CSS cửa sổ ứng dụng sáng/tối, định tuyến & dải tab phiên, `TopBar`, `HomePage`, `AuthPage`, `FileList`, bộ tính công thức, biểu đồ SVG `ChartView` và khung xem trước `PreviewPane` (Excel/Word/PowerPoint) | 9 |
| Tuần 4 | `feat/thai-14..18` | REST API & WebSocket client, `VoiceButton`, `ChatPanel` (kế hoạch, nhật ký tool, chọn vùng sửa, Dừng), `ConfirmDialog`, `HistoryDialog`, `SettingsDialog` và tích hợp `WorkspacePage` | 5 |
| Tuần 5 | `feat/thai-19`, `test/thai-20..22`, `docs/thai-23` | Mô-đun phiếu khảo sát SUS + xuất CSV, kiểm thử thành phần Vitest, kiểm thử trình duyệt Playwright, đánh giá 10 nguyên tắc Nielsen, Cognitive Walkthrough và kế hoạch thử nghiệm SUS | 5 |
| Tuần 6 | `feat/thai-24`, `docs/thai-25` | Cải tiến hiển thị trạng thái lập kế hoạch, nâng độ tương phản chữ phụ đạt WCAG AA, rà soát khả năng tiếp cận, kết quả kiểm chứng và hồ sơ bàn giao | 2 |

Chi tiết ánh xạ từng nhánh và danh sách tệp nằm trong [TRACEABILITY.md](TRACEABILITY.md).

## Danh mục tài liệu trong `docs/thai/`

- `TASKS.md` — Đối chiếu phân công 6 tuần với sản phẩm và tiêu chí nghiệm thu.
- `COMPETITIVE_UI.md` — Khảo sát giao diện các công cụ tương tự và bài học thiết kế.
- `IA_AND_FLOWS.md` — Kiến trúc thông tin và luồng tương tác chính/lỗi.
- `WIREFRAME_FIGMA.md` — Khung bố cục màn hình và đặc tả trạng thái prototype.
- `DESIGN_RATIONALE.md` — Lập luận lựa chọn bố cục, màu sắc, chữ và cơ chế chọn vùng.
- `NIELSEN_EVALUATION.md` — Đánh giá 10 nguyên tắc heuristic của Jakob Nielsen.
- `COGNITIVE_WALKTHROUGH.md` — Phân tích Cognitive Walkthrough cho 3 tác vụ trọng tâm.
- `USABILITY_TEST_PLAN.md` — Kịch bản tổ chức thử nghiệm người dùng và thu thập SUS.
- `ACCESSIBILITY_AUDIT.md` — Rà soát khả năng tiếp cận và cải tiến giao diện Tuần 6.
- `VALIDATION.md` — Kết quả chạy kiểm thử tự động frontend và đóng gói ứng dụng.
- `TRACEABILITY.md` — Bảng truy vết toàn bộ 25 nhánh và Pull Request của Thái.
