---
name: slide-planner
title: Lập dàn ý & dựng slide
description: Lên kế hoạch thuyết trình từ dàn ý tự sự trước, sau khi xác nhận dựng bài thuyết trình đầy đủ, bàn giao dưới dạng bài thuyết trình PowerPoint.
kinds: [pptx]
---
# Lập dàn ý & dựng slide (Slide planner)

Align on the narrative outline before building slides using `pptx_inspect`, `pptx_create_presentation`, `pptx_add_slide`, `pptx_set_text`, `pptx_set_notes`, `pptx_add_table`, `pptx_add_chart`, `pptx_check_layout`, and `render_pages`.

## Workflow

1. Pin down three things (ask briefly if unclear): who the audience is, what action/decision you want after the talk, and slide budget / duration.
2. Present a slide-by-slide outline in chat first (unless the user explicitly asked to build immediately from complete content): one line per slide (`Slide N: Tiêu đề — Thông điệp cốt lõi`) using the narrative arc Situation → Problem → Solution → Evidence → Call to Action.
3. Build slides cleanly:
   - Max 4 concise bullets per slide (~8–10 words each); place detailed narration and caveats into Speaker Notes via `pptx_set_notes`.
   - Use tables (`pptx_add_table`) or charts (`pptx_add_chart`) where data fits instead of walls of text.
   - Run `pptx_check_layout` (and `render_pages` if available) to check text overflow, crowding, and contrast, fixing any layout issues before finalizing.
4. After delivering, highlight 1–2 slides the user might want to split, visualize further, or adjust.
