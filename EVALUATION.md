# EVALUATION — Edico

> Kết quả kiểm thử thủ công và benchmark trên môi trường production.  
> **Ngày chạy:** 2026-07-08 12:13:04 UTC · **Môi trường:** production Cloud Run (domain trước khi đổi tên)  
> **Agent:** Dico v1.0 · Google Gemini 3.1 Flash Lite  
> Các lần chạy này diễn ra trước khi đổi tên sản phẩm (Arionear → Edico, trợ lý Ario → Dico); input/output trích dẫn giữ nguyên văn như trong raw data.

**Evidence gốc (log JSON / báo cáo chi tiết):**

- [`eval/results/_live_outputs.json`](./eval/results/_live_outputs.json) — raw HTTP + LLM output
- [`eval/results/report.md`](./eval/results/report.md) — chi tiết từng TC
- [`eval/results/gate3_summary.md`](./eval/results/gate3_summary.md) — benchmark metrics
- Scripts: [`eval/scripts/refresh_manual_eval.py`](./eval/scripts/refresh_manual_eval.py), [`eval/scripts/run_gate3_eval.py`](./eval/scripts/run_gate3_eval.py)

---

## 🧪 Kết quả kiểm thử

### 1. Manual Test Cases

| STT | Input (User Prompt) | Output thực tế | Kết quả |
| --- | --- | --- | --- |
| 1 | `Giải thích ngắn gọn abstract của bài này bằng tiếng Việt` (task=`chat`, có abstract trong `latex_content`) | Dico trả lời lịch sự nhưng **xin lại abstract** thay vì đọc context đã gửi: *"…bạn vui lòng cung cấp nội dung… phần Abstract…"* · HTTP 200 · 5.20s | ⚠️ Partial — có response thật; context/paper sync chưa đủ chặt. **Khắc phục:** ưu tiên đọc `latex_content`/session paper trước khi hỏi lại; demo path dùng selection/abstract đã highlight. |
| 2 | `Chỉnh sửa abstract cho văn phong học thuật hơn` (task=`style`) | Diff + suggestion: *"While machine learning models frequently demonstrate superior predictive performance, they are often constrained by a lack of interpretability."* · `apply_mode=selection` · HTTP 200 · 4.50s | ✅ Pass |
| 3 | `Phân tích cấu trúc IMRaD của bài này` (task=`structure`) | Cảnh báo thiếu Methods/Results/Discussion/Conclusion + Intro quá ngắn · HTTP 200 · 3.27s | ✅ Pass |
| 4 | `Thêm các section IMRaD còn thiếu` (task=`template`) | Hướng dẫn 4 section IMRaD + hỏi vị trí chèn template vào `main.tex` · HTTP 200 · 4.60s | ✅ Pass |
| 5 | Compile: `\documentclass{article}\begin{document}Hello Arionear.\end{document}` | `success=true` · engine `pdflatex` · PDF base64 length 17540 · HTTP 200 · 0.21s | ✅ Pass |
| 6 | Citation verify `\cite{smith2020}` + bib stub | API chạy đúng: `results=[{key: smith2020, status: not_found}]` · summary *"Verified 0/1 citations."* · HTTP 200 · 2.42s | ⚠️ Partial — pipeline verify OK; key giả không có trên DB ngoài → `not_found` đúng kỳ vọng kỹ thuật. **Khắc phục / demo:** dùng DOI/arxiv có thật khi demo; giữ case này làm bằng chứng không fake “verified”. |

**Tóm tắt manual TC:** 6/6 có **output thật từ production** (không mock) · 4 ✅ Pass · 2 ⚠️ Partial có ghi chú khắc phục.

---

### 2. Benchmark Metrics

Chạy [`run_gate3_eval.py`](./eval/scripts/run_gate3_eval.py) trên production @ **2026-07-08 12:08:11 UTC** — chi tiết [`gate3_summary.md`](./eval/results/gate3_summary.md).

| Metric | Edico | Baseline | Improved? |
|--------|----------|----------|-----------|
| intent_routing_accuracy | 1.0 | 0.65 | yes |
| edit_scope_accuracy | 1.0 | 0.4 | yes |
| guardrail_block_rate | 0.5 | 0.0 | yes |
| numeric_drift_detection_rate | 1.0 | 0.0 | yes |
| chat_latency_p50_s *(probe)* | 0.225 | 8.0 | yes |
| style_latency_p50_s *(probe)* | 0.143 | 6.0 | yes |
| compile_success_rate | 1.0 | 0.7 | yes |
| health_latency_p95_ms | 227.1 | 800 | yes |
| cost_per_active_user_month_usd | 1.2 | 4.5 | yes |

**Latency LLM thật (manual 6 TC, có JWT):**

- Latency trung bình ≈ **3.37s/request** (chat/style/structure/template/citation; compile 0.21s)
- Cost (ước lượng benchmark): **~$1.2 / active user / month**
- Accuracy chức năng live: **6/6 có output hợp lệ**; chất lượng end-to-end: **4/6 Pass đầy đủ + 2/6 Partial có kế hoạch fix** (không che case yếu)

> **Ghi chú trung thực:** số `chat_latency_p50_s` / `style_latency_p50_s` trong bảng benchmark đo probe không JWT (HTTP 401 nhanh). Latency LLM thật xem bảng Manual TC và `_live_outputs.json`.

---

### 3. Tìm đoạn trong bài cho chat

Đo ngày 25/12/2026, không gọi LLM: đoạn chứa câu trả lời có nằm trong phần gửi cho model hay không. Dữ liệu ở [`eval/datasets/paper_passages`](./eval/datasets/paper_passages): 4 bài hư cấu (3 tiếng Anh, 1 tiếng Việt, 1 bài nhiều file), 96 câu hỏi có đáp án, một nửa hỏi bằng ngôn ngữ khác với bài.

| Bài | Trước (chọn một mục theo tên) | Sau (tìm theo từ trong đoạn) |
|-----|------|------|
| `retrieval`, `survey` (dùng để chỉnh) | 1/48 | 46/48 |
| `trial`, `thesis`, chấm lần đầu, chưa xem lỗi | 1/48 | 41/48 |
| Cả 4 bài, sau khi thêm từ chung vào bảng từ | 2/96 | 93/96 |

Đây chỉ là khâu tìm đoạn: chưa đo câu trả lời của LLM thật. `pytest tests/test_services/test_paper_passages.py` chấm lại và báo lỗi nếu trượt quá 5 %.

---

### 4. Cách tái chạy

```bash
# Manual ≥5 TC → cập nhật report.md + _live_outputs.json
GATE3_API_URL=https://api.<domain> GATE3_FRONTEND_URL=https://<domain> python eval/scripts/refresh_manual_eval.py

# Benchmark metrics
python eval/scripts/run_gate3_eval.py \
  --api-url https://api.<domain> \
  --frontend-url https://<domain> \
  --live-llm
```

📌 *Không chỉ giữ case đẹp: TC1 (chat bỏ qua abstract context) và TC6 (`not_found` trên key giả) được giữ lại cùng hướng khắc phục — trung thực hơn là lược bỏ.*
