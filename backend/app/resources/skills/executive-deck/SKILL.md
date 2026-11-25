---
name: executive-deck
title: Slide báo cáo lãnh đạo
description: Xây dựng bài thuyết trình báo cáo hoặc cho lãnh đạo theo cấu trúc kim tự tháp, đáp án trước, nơi tiêu đề mỗi slide là một kết luận.
kinds: [pptx]
---
# Slide báo cáo lãnh đạo (Executive deck)

Build a reporting or decision-oriented PowerPoint deck where slide titles alone tell the entire argument (`pptx_inspect`, `pptx_create_presentation`, `pptx_add_slide`, `pptx_set_text`, `pptx_set_notes`, `pptx_add_table`, `pptx_add_chart`, `pptx_check_layout`).

## Structure (Pyramid, Answer First)

1. Decide the single overarching takeaway sentence and length first (default 8–12 slides for business review, 5–7 for status update), sourcing figures strictly from files in the session.
2. Organize slides cleanly:
   - **Slide 1 (Title)**: Decision/question title, date, team/presenter.
   - **Slide 2 (Answer slide)**: One-sentence conclusion as the title; 3 crisp supporting points in body (same order as slides 3–5).
   - **Supporting slides**: Action-title with verb stating conclusion (not generic "Tổng quan" / "Kết quả") + single proof block (either 1 chart, 1 table, or 3–5 short parallel bullets).
   - **Recommendation / Next steps**: Numbered actions with owner & target date.
   - **Risks / Open questions** (if real) and **Appendix** (only backup detail).
3. Slide & Design rules:
   - Keep bullets <=5 per slide, <=12 words each, no paragraph dumps, units/periods on every number, source in footer/notes.
   - Write full-sentence narration and caveats in Speaker Notes (`pptx_set_notes`) for every content slide.
   - Verify with `pptx_check_layout` before finishing and summarize the 3-line storyline in chat.
