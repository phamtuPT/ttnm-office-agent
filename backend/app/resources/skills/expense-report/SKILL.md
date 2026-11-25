---
name: expense-report
title: Tổng hợp chi phí & hóa đơn
description: Chuyển danh sách hóa đơn thành bản tổng hợp hoàn trả chi phí, đánh dấu hóa đơn thiếu, mục vượt hạn mức và trùng lặp dưới dạng sổ làm việc Excel.
kinds: [xlsx]
---
# Tổng hợp chi phí & hóa đơn (Expense report)

Turn receipt lists, exported tables, or receipt images into an audit-ready reimbursement workbook using `excel_inspect`, `excel_read_range`, `excel_create_workbook`, `excel_add_sheet`, `excel_write_cells`, `excel_format_range`, and `excel_conditional_format`.

## Workflow

1. Confirm missing context: claimant/department, claim period, reimbursement policy limits (if missing, categorize expenses without guessing over-limit thresholds), currency, and exchange rules.
2. Extract receipt fields strictly at face value (`Ngày | Nhóm chi phí | Nhà cung cấp | Số tiền | Tiền tệ | Loại chứng từ | Hoạt động`). Mark unreadable fields `[cần kiểm tra]`; never round or invent amounts.
3. Build the Excel workbook:
   - **Detail (`Chi tiết`)**: `# | Ngày | Hạng mục | Mục đích | Nhà cung cấp | Loại hóa đơn | Số tiền gốc | Tiền tệ | Quy đổi | Vượt hạn mức | Ghi chú ngoại lệ | Mã chứng từ`, sorted by date ascending. Derived columns use formulas referencing `Rules`.
   - **Rules (`Quy định`)**: `Hạng mục | Hạn mức | Chứng từ bắt buộc | Ghi chú`.
   - **Summary (`Tổng hợp`)**: category and project pivot tables with Excel formulas (`COUNTIF`, `SUMIFS`) showing Count | Total Claimed | Over-limit | Reimbursable, plus 3 bold KPI cells at top.
   - **Exceptions (`Ngoại lệ`)**: problem rows only (missing receipt, unclear figure, over-limit, potential same-day duplicate, out-of-period, date mismatch between transport and lodging) highlighted with fill color and recommended action.
4. Close with total claimed, reimbursable total, exception count, and top 3 items needing human attention.
