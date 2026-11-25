---
name: budget-planner
title: Lập ngân sách
description: Chuyển kế hoạch kinh doanh thành ngân sách năm hoặc dự án với các dòng tài khoản, phân bổ theo tháng, phần tổng hợp và bảng giả định riêng.
kinds: [xlsx]
---
# Lập ngân sách (Budget planner)

Build a traceable budget workbook with separated assumptions and live Excel formulas using `excel_inspect`, `excel_create_workbook`, `excel_add_sheet`, `excel_write_cells`, `excel_format_range`, and `excel_add_chart`.

## Workflow

1. Pin down scope & list key assumptions first (budget perimeter, period/start month, currency, tax basis, headcount/unit prices/growth rates, one-off vs recurring). Ask the user to confirm unknown assumptions (`[cần xác nhận]`) rather than inventing industry averages.
2. Structure the workbook cleanly:
   - **Assumptions (`Giả định`)**: `Hạng mục | Giá trị | Đơn vị | Cơ sở/Nguồn | Ghi chú`.
   - **Detail (`Chi tiết`)**: `Tài khoản cấp 1 | Tài khoản cấp 2 | Mô tả | Tháng 1..12 | Tổng cả năm | Ghi chú`. Every derived monthly/annual figure MUST be a formula referencing `Assumptions` (one-off costs in their specific month; headcount pro-rated by start month; contingency only if approved).
   - **Summary (`Tổng hợp`)**: aggregated by Level-1 category and by quarter using `SUMIFS` / `SUM` formulas referencing `Detail`, plus `YoY` or `Net position` if applicable.
   - **Change log (`Nhật ký thay đổi`)**: `Ngày | Nội dung | Trước | Sau | Lý do` starting with initial version.
3. Formatting: freeze/bold headers, right-align numbers with thousands separators, two decimals or currency symbols, negative amounts highlighted clearly.
4. Reply with total budget, top 3 cost categories and shares, top assumptions driving sensitivity, and ask if the user wants scenario variants.
