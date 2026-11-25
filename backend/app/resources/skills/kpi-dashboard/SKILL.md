---
name: kpi-dashboard
title: Bảng điều khiển KPI
description: Chuyển dữ liệu vận hành thành sổ làm việc bảng điều khiển KPI với định nghĩa chỉ số, mục tiêu so với thực tế, tỷ lệ đạt và biểu đồ xu hướng.
kinds: [xlsx]
---
# Bảng điều khiển KPI (KPI dashboard)

Build an operational KPI dashboard workbook using Excel tools (`excel_inspect`, `excel_read_range`, `excel_create_workbook`, `excel_add_sheet`, `excel_write_cells`, `excel_format_range`, `excel_conditional_format`, `excel_add_chart`).

## Workflow

1. Clarify scope if missing: target audience, cadence (daily/weekly/monthly), time range, comparison baseline, and KPI list (propose 6–10 metrics if none supplied). Never invent targets if none were provided — leave empty and note clearly.
2. Check field coverage and clarify ambiguous metric formulas instead of guessing silently.
3. Structure the workbook across four sheets (`Definitions`, `Data`, `Dashboard`, `Trends`):
   - **Definitions**: `Chỉ số | Nhóm | Định nghĩa | Công thức | Nguồn | Chu kỳ | Chiều hướng | Phụ trách`.
   - **Data**: single source of cleaned/aggregated operational records.
   - **Dashboard**: `Chỉ số | Đơn vị | Mục tiêu | Thực tế | Tỷ lệ đạt | MoM | YoY | Trạng thái` (max ~15 core metrics per view). All Actual / Attainment / MoM / YoY values MUST be dynamic formulas referencing `Data`, never hardcoded. Apply `excel_conditional_format` on Attainment (`>=100%` green, `80–99.9%` yellow, `<80%` red). Handle lower-is-better metrics (cost, churn) inversely. Recompute ratio metrics from numerator/denominator sums rather than averaging percentages.
   - **Trends**: period series with `excel_add_chart` line charts showing metric definition and unit in chart titles.
4. Reply with 3 concise readings: strongest/weakest KPIs, abnormal period swings, and definitions still needing confirmation.
