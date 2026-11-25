---
name: data-cleaning
title: Làm sạch dữ liệu
description: Định nghĩa quy tắc làm sạch, khử trùng lặp và chuẩn hóa dữ liệu bẩn thành bảng sạch với nhật ký làm sạch từng dòng, bàn giao dưới dạng sổ làm việc Excel.
kinds: [xlsx]
---
# Làm sạch dữ liệu (Data cleaning)

Turn dirty exports or merged tables into a standardized Excel workbook with an auditable change log using `excel_inspect`, `excel_read_range`, `excel_add_sheet`, `excel_write_cells`, `excel_format_range`, or `excel_create_workbook`.

## Workflow

1. Run a health check first (`excel_inspect` / `excel_read_range`): report column meanings, row count, blank rate, mixed types, duplicates, inconsistent units/codes, extra whitespace, and casing issues.
2. Confirm downstream use (system import / analytics / mailing) and cleaning rules before deleting any data: blank handling, deduplication key and tie-breaker (newest / most complete / first), ISO date and numeric standards, text normalization.
3. Process cleanly leaving raw data untouched:
   - **Sheet `Raw data` / `Dữ liệu gốc`**: untouched input table.
   - **Sheet `Cleaned` / `Dữ liệu sạch`**: standardized table using Excel formulas (`TRIM`, `CLEAN`, `DATEVALUE`, etc.) where appropriate, consistent headers and column formats.
   - **Sheet `Cleaning rules` / `Quy tắc`**: `# | Trường | Vấn đề | Quy tắc | Số dòng ảnh hưởng`.
   - **Sheet `Cleaning log` / `Nhật ký`**: `Dòng gốc | Trường | Giá trị cũ | Giá trị mới | Mã quy tắc | Hành động`.
   - **Sheet `Suspected duplicates` / `Nghi ngờ trùng`**: possible matches flagged for human review — never silently auto-merged on weak keys.
4. Summarize row counts (`gốc -> xóa/gộp/sửa -> còn lại`) and list ambiguous rows needing human review. Never invent or guess phone numbers, emails, IDs, or missing conversion units.
