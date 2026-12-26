# ROADMAP — Edico

**Tagline:** *From draft to proof.*  
**Cập nhật:** 28/11/2026  
**Tham chiếu:** [ARCHITECTURE.md](./ARCHITECTURE.md)

---

## 1. Tầm nhìn sản phẩm

Edico là nền tảng **Assisted Editing** — AI đóng vai biên tập viên (**Dico**), giúp researcher cải thiện bản thảo học thuật **không thay đổi ý nghĩa khoa học** và **không bịa dữ liệu**. Mọi output AI đều qua **Human Gate** (diff + Accept/Reject).

### Nguyên tắc bất biến (mọi phase)

| # | Nguyên tắc |
|---|------------|
| 1 | **Human Supremacy** — Researcher quyết định cuối; AI không commit thay đổi |
| 2 | **Transparent AI** — Mọi can thiệp hiển thị, audit được, export được |
| 3 | **Containment** — LLM chỉ làm việc trên thông tin có trong bản thảo |
| 4 | **Graceful degradation** — Guardrail fail → trả “không suggestion an toàn”, không ép output rủi ro |
| 5 | **Researcher attribution** — Bài báo là của researcher; AI là công cụ |

### Cố ý loại bỏ (từ ARC)

- **Experiment Sandbox** — nguy cơ fabrication dữ liệu thực nghiệm  
- **PIVOT/REFINE loop** — AI không được đóng vai investigator  

---

## 2. Trạng thái hiện tại (baseline 16/06/2026)

### ✅ Đã hoàn thành

| Lớp | Thành phần | Ghi chú |
|-----|------------|---------|
| **Editor** | LaTeX multi-file, Overleaf ZIP import, compile log, PDF.js preview | Overleaf-style |
| **Editor** | SyncTeX hai chiều (double-click PDF → source; dòng con trỏ → PDF, Alt+.), word/context disambiguation, highlight + auto-scroll | |
| **Backend** | LaTeX compile multi-engine (pdflatex/xelatex/lualatex), latexmk, biber, stubs | |
| **AI — Orchestrator** | LangGraph + SSE streaming (`chat_stream.py`) | |
| **AI — Agents** | Style, Structure, Citation, Template (IMRAD), Chat (Dico) | |
| **AI — Routing** | Intent router (regex + LLM classifier) | |
| **AI — Guardrail** | L1 prompt constraint, L2 integrity check + retry, L3 diff gate | |
| **AI — Citation** | 4-layer verify: arXiv → CrossRef → Semantic Scholar | Lớp 4 LLM chưa có |
| **Infra** | JWT auth, Prisma/Postgres papers API, dark/light theme | |
| **Infra** | Researcher profile (`/profile`, `GET/PATCH /users/me/profile`) | ✅ |
| **L4 Audit** | `revisionAction` on Accept/Reject, `GET /sessions/{id}/revisions` | ✅ |
| **Persistence** | `revision_history` + `citation_registry` qua DB session store | ✅ |
| **DevOps** | CI (pytest + ruff), Docker backend | |
| **Preflight** | Submission Preflight — 46 luật tĩnh, không LLM (cross-reference, BibTeX hygiene, required statements, formatting manipulation, anonymity, word-count) qua `POST /api/v1/preflight/run`, tab Tools → Preflight | Advisory only (`comment_only`), như `logic_audit` |
| **Preflight v2** | Giới hạn số trang từ PDF đã biên dịch (pdf.js), quét metadata PDF khi double-blind, `bib.doi_malformed`, nhóm `report.*` (CONSORT / PRISMA 2020 / ARRIVE 2.0), mục Preflight trong hộp thoại Export, hồ sơ lưu ở `paper.metadata.preflight_profile` | ✅ 28/11/2026 |
| **Citation** | Định dạng danh mục IEEE / APA 7 / Vancouver (`POST /citations/format`, deterministic) + chèn `thebibliography` qua diff Accept/Reject; DataCite fallback cho DOI CrossRef không có | ✅ 28/11/2026 |
| **Structure** | Gợi ý "thiếu section" có nút chèn khung section trống (không LLM) qua Human Gate | ✅ 28/11/2026 |
| **Citation** | Thêm tài liệu từ DOI / arXiv ID (`POST /citations/lookup`): BibTeX từ bản ghi gốc, khóa không trùng, báo DOI đã có, thêm vào `.bib` qua diff | ✅ 28/11/2026 |
| **Editor** | Tự hoàn thành LaTeX: khóa trích dẫn (tìm theo khóa, tác giả, tên bài, không cần gõ dấu), nhãn `\ref` kèm caption, lệnh, môi trường (tự thêm `\end`), file, ảnh, lệnh tự định nghĩa trong bài. Ctrl+Space để mở, Enter/Tab để chọn. Chạy ở trình duyệt, không LLM | ✅ 22/12/2026 |
| **Editor** | Tìm và thay thế trong mọi file của dự án (Ctrl/Cmd+F): hoa thường, nguyên từ (đúng với chữ tiếng Việt); thay thế đi qua diff để duyệt. Diff cỡ cả file nay chỉ đánh dấu dòng đổi | ✅ 22/12/2026 |
| **Compile** | Danh sách lỗi thay cho log thô: giải thích song ngữ, gợi ý gói cần nạp hoặc lệnh viết sai, bấm để tới đúng file và dòng; báo cả lỗi khi PDF vẫn được tạo. Sửa lỗi có sẵn: compile hỏng vẫn trả PDF của lần trước như thành công; chữ vừa gõ bị mất trên server nếu đổi file trong 2,5 giây | ✅ 22/12/2026 |
| **Preflight** | Nhóm `writing.*` mở rộng: lặp từ ("the the", kể cả qua chỗ xuống dòng), ngoặc kép thẳng `"` (pdflatex in sai; bỏ qua khi babel dùng `"` làm phím tắt hoặc csquotes), thiếu `~` trước `\ref`, câu dài hơn 50 từ, dạng viết rút gọn (don't, it's). Không chạy các luật tiếng Anh cho bài tiếng Việt | ✅ 03/12/2026 |
| **Preflight** | Nhóm `writing.*`: từ viết tắt chưa định nghĩa / dùng trước khi định nghĩa / định nghĩa lại (info, tôn trọng abstract và thứ tự `\input`) | ✅ 28/11/2026 |
| **Export** | Tải mã nguồn `.zip` (tex, bib, hình) với tùy chọn xóa comment kiểu arXiv, trong Tools → Project Info | ✅ 28/11/2026 |
| **Theo dõi bài mới** | Lần tìm "Nghiên cứu liên quan" gần nhất được lưu vào bài (`metadata.research_snapshot`, mở lại không tốn request); "Kiểm tra bài mới" tìm bài công bố từ lần kiểm tra trước, bỏ bài đã thấy/bị rút, đánh dấu "Mới"; mở tab Research sau hơn 7 ngày thì tự kiểm tra, tab hiện số bài mới (`POST /research/watch`, 1 request) | ✅ 29/11/2026 |
| **Nơi nộp bài** | Tools → Research → "Nơi nộp bài": tạp chí/hội nghị của mọi nhà xuất bản đã đăng bài giống bản thảo (100 bài gần nhất trong 5 năm, điểm = tổng mức trùng), kèm APC, truy cập mở/DOAJ, h-index, trích dẫn TB 2 năm, số tài liệu trong `.bib` từ nơi đó, bài mẫu; "Chọn làm nơi nộp" lưu `metadata.target_venue`, Preflight hiện nơi nộp kèm link hướng dẫn tác giả (`POST /research/journals`) | ✅ 29/11/2026 |
| **Sentence case cho APA/Vancouver** | Tools → Citations → Reference list: công tắc "Tiêu đề viết hoa kiểu câu" khi chọn APA hoặc Vancouver — chỉ viết hoa chữ đầu (và sau `:` `?` `!`), giữ nguyên từ viết tắt / có chữ hoa bên trong (BERT, COVID-19, iPhone, McCarthy), công thức, lệnh LaTeX và mọi thứ trong ngoặc nhọn của .bib ({Vietnam}). Tắt mặc định vì tên riêng không bọc ngoặc sẽ bị viết thường; tên tạp chí giữ nguyên | ✅ 02/12/2026 |
| **Bản Word để góp ý** | Tools → Project Info → "Bản Word để góp ý": .docx của bản đã lưu (tiêu đề, tác giả, tóm tắt, đề mục có đánh số, chữ đậm/nghiêng/mono, danh sách, chú thích cuối bài, hình từ asset của dự án, bảng Word, tham chiếu Section/Fig./Table/Eq. có số, trích dẫn và danh mục IEEE/APA/Vancouver từ .bib). Công thức giữ dạng LaTeX; báo những gì không chuyển được (hình thiếu, tham chiếu không giải được, khóa không có trong .bib). Không cần pandoc, không LLM (`docx_export.py`, `GET /papers/{id}/export/docx`) | ✅ 02/12/2026 |
| **@mention trong bình luận** | Gõ @ trong ô bình luận/trả lời → gợi ý người trong bài (bỏ dấu khi tìm, phím mũi tên + Enter/Tab); tên được tô sáng trong bình luận; người được nhắc nhận email (tiêu đề bài, đoạn được bình luận, nội dung, link mở bài). Server chỉ giữ người thuộc bài (không gồm người viết), tối đa 20 người/bình luận, 60 email/giờ mỗi người viết, gửi sau khi trả lời; tắt được trong Profile ("Gửi email khi tôi được nhắc tên") | ✅ 02/12/2026 |
| **Nhập nhiều tài liệu** | Tools → Citations → "Nhập nhiều tài liệu": dán BibTeX (Zotero, Mendeley, Google Scholar), file RIS ("Download citation" của tạp chí) hoặc danh sách DOI / arXiv ID (tra lần lượt qua CrossRef/DataCite/arXiv, tối đa 25 mã một lần). Mục có DOI đã nằm trong .bib bị bỏ qua, khóa trùng được thêm chữ cái (smith2020 → smith2020b), RIS chuyển sang BibTeX theo từng trường (thoát ký tự LaTeX); tất cả thành một pending edit vào file .bib đã chọn. Không LLM, không đoán trường | ✅ 01/12/2026 |
| **Lịch sử bản thảo** | Tools → Versions: lưu phiên bản có tên ("Đã nộp ICML"), Edico tự giữ văn bản trước mỗi đợt chỉnh sửa (30 phút yên lặng, giữ 50 bản tự động; đặt tên để giữ lâu dài); So sánh từng file với hiện tại (diff theo dòng); Khôi phục = pending edit cho từng file khác (Accept/Reject), văn bản hiện tại được lưu thành phiên bản trước khi khôi phục. Viewer/commenter xem và so sánh, editor lưu/khôi phục, owner xóa. Chỉ file văn bản (không gồm hình) | ✅ 01/12/2026 |
| **Bản đánh dấu thay đổi** | Tools → Versions → So sánh → "Bản đánh dấu thay đổi": bài đã lưu so với phiên bản chọn (vd. "Đã nộp vòng 1"), phần xóa gạch ngang đỏ, phần mới gạch chân xanh (latexdiff của TeX Live), tải PDF đã biên dịch với hình và `.bib` hiện tại, hoặc file `.tex` để tự biên dịch. Gộp mọi `\input` trước khi so, `\input` trong comment giữ nguyên là comment (`GET /papers/{id}/snapshots/{sid}/changes`) | ✅ 03/12/2026 |
| **Đề xuất sửa trong bình luận** | Commenter (thầy cô, người hướng dẫn, đồng tác giả) chọn đoạn → Bình luận → "Đề xuất sửa": gõ đoạn thay thế (để trống = xóa đoạn). Người có quyền sửa bấm Áp dụng → thành pending edit (diff Accept/Reject, tìm đoạn theo neo Yjs, không thấy đúng đoạn cũ thì không áp); Accept xong thread tự đánh dấu xong | ✅ 01/12/2026 |
| **Chèn bảng** | Nút Bảng trên thanh editor: dán ô từ Excel / Google Sheets / CSV → bảng `table` + `tabular` (booktabs hoặc `\hline`, tự canh phải cột số, thoát ký tự đặc biệt, chú thích + nhãn tự tạo từ chú thích, kể cả tiếng Việt), chèn tại con trỏ qua diff Accept/Reject; tự thêm `\usepackage{booktabs}` nếu thiếu. Không LLM, số liệu giữ nguyên | ✅ 01/12/2026 |
| **Trích dẫn từ câu** | Bôi đen một câu → nút "Trích dẫn" trên thanh công cụ → Tools → Research gợi ý bài từ OpenAlex (xếp theo trùng từ ngữ với câu và đoạn văn, bỏ bài bị rút, kèm thuật ngữ chung) → "Trích dẫn" đề xuất diff chèn `\cite{key}` trước dấu câu (theo lệnh `\cite`/`\citep` bài đang dùng, gộp vào `\cite` có sẵn) và mục `.bib` từ bản ghi gốc nếu chưa có (`POST /research/cite-suggestions`) | ✅ 29/11/2026 |
| **Reference safety gate** | Mở Export là tự kiểm tra mọi tài liệu được `\cite`: có trong `.bib`, có thật trong registry (arXiv → CrossRef → DataCite → S2 → OpenAlex), không bị rút (Retraction Watch qua OpenAlex); DOI thuộc bài khác = lỗi chặn. Có lỗi chặn thì phải tick xác nhận mới tải PDF. Thêm tài liệu từ DOI cũng báo bài bị rút (`POST /research/reference-gate`) | ✅ 29/11/2026 |
| **Research** | Tab Tools → Research (OpenAlex, không LLM): nghiên cứu liên quan + mức trùng với abstract (TF-IDF, kèm thuật ngữ chung) + nơi công bố; khoảng trống chủ đề (số bài, xu hướng 3 năm, cặp chủ đề hiếm khi kết hợp); sức khỏe tài liệu (bài bị rút, preprint đã có bản công bố → thay qua diff, tìm DOI theo tiêu đề, độ mới, bài nền tảng và bài mới chưa trích dẫn) | ✅ 29/11/2026 |

### ⚠️ Còn thiếu / partial (P2+)

| Thành phần | Gap |
|------------|-----|
| Tài liệu | `ARCHITECTURE.md` §4.1 vẫn ghi mock auth / localStorage projects ở vài chỗ |
| PDF import | Không dựng lại công thức, hình vẽ vector và bảng không có đường kẻ (bảng có kẻ và ảnh raster đã có từ 03/12) |

---

## 3. Bản đồ AI trong dự án

```mermaid
flowchart TB
    subgraph Input
        U[Researcher]
        DOC[LaTeX / ZIP / selection]
    end

    subgraph Routing
        IR[Intent Router]
    end

    subgraph Agents["AI Agents (LangGraph + SSE)"]
        A1[Style Agent]
        A2[Structure Analyzer]
        A3[Citation Verifier]
        A4[Template Generator]
        A5[Chat — Dico]
        A6[Logic Audit — P2]
        A7[Peer-Review Response — P2]
    end

    subgraph Guardrails
        L1[L1 Prompt YAML]
        L2[L2 Integrity Monitor]
        L3[L3 Diff Gate]
        L4[L4 Audit Log]
    end

    subgraph LLM
        P[OpenAI / Anthropic / OpenRouter]
    end

    subgraph External
        E1[arXiv · CrossRef · Semantic Scholar]
        E2[OpenAlex — P2]
    end

    U --> DOC --> IR
    IR --> A1 & A2 & A3 & A4 & A5
    A1 & A2 & A4 & A5 --> P
    A3 --> E1
    A3 -.-> E2
    A1 --> L1 --> L2 --> L3 --> L4
    L3 --> U
```

| Agent | Input | Output | LLM? | Trạng thái |
|-------|-------|--------|------|------------|
| **Dico (chat)** | Message + latex context + selection | Text / gợi ý chung | ✅ | ✅ |
| **Style** | Selection hoặc section | Polished text + diff | ✅ | ✅ |
| **Structure** | Parsed sections | JSON suggestions | ✅ (rules + LLM) | ✅ |
| **Citation** | Cite keys + BibTeX | Status report 4 lớp | ❌ (L1–3) / ✅ (L4) | ✅ L1–4 + OpenAlex |
| **Template** | Chat “sườn IMRAD” | Full document skeleton + diff | ✅ (template_latex) | ✅ |
| **Logic Audit** | Full draft | Conflict report (comment only) | ✅ multi-agent | ✅ |
| **Peer-Review** | Reviewer comments + draft | Response draft Major/Minor | ✅ | ✅ |

---

## 4. Lộ trình theo phase

### Phase 1 — Foundation MVP ✅ *(đóng)*

**Mục tiêu:** Core pipeline + guardrail cơ bản + human gate.

| # | Hạng mục | Trạng thái |
|---|----------|------------|
| 1.1 | LaTeX parser + editor | ✅ |
| 1.2 | Style Agent + L1–L2 guardrail | ✅ |
| 1.3 | Citation Verifier (L1–3 deterministic) | ✅ |
| 1.4 | Human Gate UI (diff Accept/Reject) | ✅ |
| 1.5 | Structure + Template + Chat streaming | ✅ |
| 1.6 | Prompts external YAML (C9) | ✅ |

**Kết quả:** Style fix + citation validation + diff gate — **đạt**.

---

### Phase 1.5 — Hardening & Trust ✅ *(đóng 16/06/2026)*

**Mục tiêu:** Đóng gap tin cậy (L4), persistence đầy đủ, editor production-ready.

#### 1.5.1 Guardrail L4 — Audit log đầy đủ ✅

| Task | Trạng thái |
|------|------------|
| Wire `revisionAction` on Accept/Reject | ✅ |
| Hiển thị revision history (Tools → Versions) | ✅ |
| Blocking flags disable Accept | ✅ |

#### 1.5.2 Persistence & session store ✅

| Task | Trạng thái |
|------|------------|
| Persist `revision_history` theo paper/session | ✅ |
| Persist `citation_registry` sau verify / chat citation | ✅ |
| `GET /sessions/{id}/revisions`, `GET /sessions/{id}/citations` | ✅ |

#### 1.5.3 Editor & compile ✅

| Task | Trạng thái |
|------|------------|
| Dev proxy port 8000 | ✅ |
| SyncTeX word/context disambiguation | ✅ |
| Horizontal scroll highlight | ✅ |

#### 1.5.4 Researcher profile ✅

| Task | Trạng thái |
|------|------------|
| Schema + API `GET/PATCH /users/me/profile` | ✅ |
| UI `/profile` + editor integration | ✅ |

**Kết quả P1.5:** ✅ Audit trail hoạt động + DB persist revision/citation + profile + docs (cập nhật tiếp).

---

### Phase 2 — Intelligence *(multi-agent mở rộng)*

**Mục tiêu:** Logic check, peer-review assist, import đa định dạng, citation nâng cao.

**Thời gian gợi ý:** 3–5 tuần  
**Phụ thuộc:** P1.5 L4 + persistence

#### 2.1 Logic Audit Panel (ARC C2 adapt) ✅

| Task | Mô tả |
|------|--------|
| `logic_node` trong LangGraph | Route intent `logic` |
| Multi-agent debate (2–3 personas) | Chỉ **comment** — không sửa draft |
| UI Logic Audit Panel | Danh sách conflict / weak claim / missing evidence |
| Guardrail | Không được thêm claim mới; output structured JSON |

**Done khi:** User gửi “kiểm tra logic” → nhận báo cáo conflict, không auto-apply.

#### 2.2 Peer-Review Response Agent ✅

`POST /api/v1/review/respond` + tab *Peer review* trong editor (`src/services/peer_review/`).

| Task | Mô tả |
|------|--------|
| `review_node` + intent `review` | Parse reviewer comments (paste hoặc upload) |
| Phân loại Major / Minor / Reject | Structured output |
| Draft phản hồi từng điểm | Human gate diff trước khi copy |
| `peer_review_log` trong session store | Persist theo paper |

#### 2.3 Unified Document Parser ✅ *(DOCX đầy đủ · PDF text-only)*

`POST /api/v1/import/document` (`src/services/document_import/`, python-docx + pdfplumber).

| Task | Mô tả |
|------|--------|
| `LaTeXAdapter` | ✅ hiện có |
| `DOCXAdapter` | mammoth/python-docx → `PaperStructure` |
| `PDFAdapter` | pdfplumber/pymupdf → text + heuristic sections |
| Upload UI | `/projects` + editor import DOCX/PDF |
| Normalize → LaTeX hoặc internal AST | Đưa vào cùng pipeline AI |

#### 2.4 Citation nâng cao ✅ *(OpenAlex + L4 + reformat + DataCite)*

`POST /api/v1/citations/relevance` + OpenAlex fallback (`src/services/citations/`).

| Task | Mô tả |
|------|--------|
| OpenAlex integration | Literature suggest + validate bổ sung |
| **Lớp 4** LLM relevance scoring | “Citation có support claim không?” |
| ✅ Format reformat | IEEE, APA 7, Vancouver — deterministic rules (`src/services/citations/formatter.py`) |
| ✅ DataCite | DOI metadata fallback khi CrossRef không có DOI |

#### 2.5 Structure & Template nâng cao ⚠️ *(journal templates ✅)*

Springer LNCS, Elsevier (elsarticle) seed trong `src/services/template_builtins.py`. ACM (acmart) chưa đưa vào: class cần font Libertine/newtx trong `texlive-fonts-extra` (~1 GB) mà image production không cài.

| Task | Mô tả |
|------|--------|
| Journal-specific templates | IEEE, Elsevier, Springer skeletons |
| ✅ Structure auto-apply (một phần) | Gợi ý "missing" → khung section trống qua diff; "misplaced"/"length" vẫn qua Dico |
| LLM intent classifier ổn định hơn | Giảm fallback regex |

**Kết quả P2:** Full assisted-editing feature set theo ARC adapt — logic + review + multi-format import + citation L4.

---

### Phase 3 — Scale, Learning & Production

**Mục tiêu:** Production-ready, institution deploy, học từ usage (anonymized).

**Thời gian gợi ý:** 4–8 tuần  
**Phụ thuộc:** P2 stable + đủ session data

| # | Hạng mục | Mô tả |
|---|----------|--------|
| 3.1 | **MetaClaw** (ARC C8) | Học pattern “loại edit hay bị reject” — chỉ metadata ẩn danh |
| 3.2 | **AI Contribution Report** ✅ | `GET /papers/{id}/ai-disclosure` — JSON + tuyên bố EN/VI + LaTeX trong hộp thoại Export |
| 3.3 | **LangSmith production** | Trace end-to-end, eval datasets, regression |
| 3.4 | **Cost guardrail** | Token budget per session, model routing theo task |
| 3.5 | **Performance** | Cache citation verify, async compile queue, CDN PDF |
| 3.6 | **On-premise package** | Docker compose full stack + air-gapped LLM option |
| 3.7 | **Semantic integrity scoring** | Embedding/model score thay vì chỉ rule-based L2 |
| 3.8 | **Domain calibration** | Ngưỡng embedding theo lĩnh vực (y sinh, CS, …) |

**Kết quả P3:** Deploy được cho institution; báo cáo AI contribution; quality học dần từ usage.

---

## 5. Ma trận ưu tiên (Q3 2026)

| Ưu tiên | ID | Task | Phase | Effort |
|---------|-----|------|-------|--------|
| **P0** | R1 | Wire `revisionAction` on Accept/Reject | 1.5 | S |
| **P0** | R2 | Persist revision_history DB | 1.5 | M |
| **P1** | R3 | Persist citation_registry | 1.5 | M |
| **P1** | R4 | Researcher profile schema + API | 1.5 | M |
| **P1** | R5 | Cập nhật ARCHITECTURE + diagram | 1.5 | S |
| ✅ | R6 | Logic Audit Panel | 2 | L |
| ✅ | R7 | Peer-Review Response Agent | 2 | L |
| ✅ | R8 | DOCX import adapter (+ PDF text) | 2 | M |
| ✅ | R9 | OpenAlex + Citation L4 | 2 | M |
| ✅ | R10 | AI Contribution Report export | 3 | M |
| **P3** | R11 | MetaClaw opt-in | 3 | L |

*Effort: S = vài ngày, M = 1–2 tuần, L = 2+ tuần*

---

## 6. Milestone & timeline gợi ý

```mermaid
gantt
    title Edico Roadmap 2026
    dateFormat YYYY-MM-DD
    section P1 MVP
    Core agents + guardrail L1-L3     :done, p1, 2026-05-29, 2026-06-13
    Editor PDF SyncTeX Auth DB        :done, p1b, 2026-06-14, 2026-06-16
    section P1.5 Hardening
    L4 revisionAction + DB persist    :done, p15, 2026-06-17, 2026-06-16
    Researcher profile + docs sync    :done, p15b, 2026-06-17, 2026-06-16
    section P2 Intelligence
    Logic Audit Panel                 :p2a, 2026-07-01, 2026-07-21
    Peer-Review Response              :p2b, 2026-07-15, 2026-08-04
    DOCX/PDF parser + OpenAlex        :p2c, 2026-07-22, 2026-08-18
    section P3 Scale
    MetaClaw + AI Report + on-prem    :p3, 2026-08-19, 2026-10-15
```

---

## 7. Tiêu chí “xong” từng phase

| Phase | Tiêu chí đạt |
|-------|----------------|
| **P1** | User compile LaTeX, chat Dico, nhận style/citation/structure suggestion qua diff, Accept/Reject — **đạt** |
| **P1.5** | ✅ Accept/Reject ghi audit DB; reload project thấy revision + citation registry |
| **P2** | Logic audit + peer-review draft; import DOCX; citation L4 + OpenAlex |
| **P3** | Export AI contribution report; LangSmith eval pass; on-prem docker one-command |

---

## 8. Rủi ro & phụ thuộc

| Rủi ro | Giảm thiểu |
|--------|------------|
| LLM hallucination trên citation L4 | L1–3 deterministic trước; L4 chỉ advisory |
| Chi phí token P2 multi-agent | Cost guardrail P3; model nhỏ cho routing |
| DOCX/PDF parse chất lượng kém | Human review step; giữ LaTeX là source of truth |
| Disk / MiKTeX trên Windows dev | Document compile requirements; CI Linux |
| Profile/PII | Opt-in; encrypt at rest; retention policy |

---

## 9. Việc tiếp theo (Phase 2)

Đã xong (16/06): Peer-Review Response Agent, DOCX/PDF import, OpenAlex + Citation L4, journal templates (Springer/Elsevier), AI Contribution Report.

Đã xong (25/12): câu trả lời của chat về bài dựa trên đúng đoạn văn, bảng, hình liên quan trong mọi file của bài (hỏi tiếng Việt cho bài tiếng Anh và ngược lại), dẫn số `[n]`, bấm vào thì mở đúng dòng. Khâu tìm đoạn đo trong [EVALUATION.md](./EVALUATION.md); câu trả lời của LLM thật chưa đo.

Đã xong (29/11, đợt 5): lưu kết quả Research theo bài và báo bài mới liên quan (trong app; chưa gửi email vì chưa có worker chạy định kỳ).

Đã xong (29/11, đợt 4): công cụ chọn nơi nộp trung lập (không gắn nhà xuất bản), nơi nộp mục tiêu lưu theo bài và hiện trong Preflight. Chưa có cấu hình Preflight sẵn theo từng tạp chí (giới hạn từ/trang): OpenAlex không có dữ liệu này, cần nguồn đã kiểm chứng.

Đã xong (29/11, đợt 3): trích dẫn từ câu đang viết; sửa lỗi có sẵn: Accept một sửa đổi ở file không đang mở (ví dụ `.bib` khi đang mở `main.tex`) bị mất, vì lưu tự động chạy với state cũ và chỉ gửi file đang mở.

Đã xong (29/11, đợt 2): cổng an toàn tài liệu tham khảo trong hộp thoại Export (EMNLP/ICLR nay loại ngay bài có tài liệu không xác minh được; kiểm tra bằng registry, không dùng LLM nên ít báo nhầm), cảnh báo bài bị rút khi thêm tài liệu.

Đã xong (29/11): tab Research — tìm nghiên cứu liên quan và mức trùng đề tài, khoảng trống chủ đề, sức khỏe tài liệu tham khảo (retraction, bản công bố của preprint, DOI còn thiếu, bài nền tảng/bài mới chưa trích dẫn). Chỉ gọi `api.openalex.org`, cache 6h, giới hạn 30 lượt/10 phút mỗi người; đặt `OPENALEX_API_KEY` để không dùng chung hạn mức miễn phí theo IP.

Đã xong (28/11, đợt 2): thêm tài liệu từ DOI/arXiv, kiểm tra từ viết tắt, xuất mã nguồn ZIP cho arXiv; diff inline không còn vẽ edit của file khác lên file đang mở.

Đã xong (28/11): Citation reformat IEEE / APA 7 / Vancouver + DataCite fallback; Preflight v2 (page limit từ PDF, metadata PDF, DOI sai định dạng, CONSORT/PRISMA/ARRIVE, mục trong Export, hồ sơ lưu theo paper); khung section trống cho gợi ý "missing"; parser: natbib viết hoa (`\Citep`, `\Citet`), tiêu đề section có brace, section cuối không còn nuốt bibliography.

1. **Collaborative edit** — Phase A xong 29/11 (vai trò owner/editor/commenter/viewer, mời qua email phải chấp nhận, kiểm quyền tập trung, "Được chia sẻ với tôi", hạn mức AI tính cho người gọi, chat riêng từng người, khóa lạc quan 409); Phase B xong 29/11 (sửa trực tiếp cùng lúc qua Yjs, room `pycrdt` trên `/ws/collab/{id}`, lưu `PaperYDoc` + ghi ngược `metadata.files`, giữ con trỏ, undo chỉ chữ của mình, avatar người đang mở); Phase C xong 29/11 (con trỏ và vùng chọn màu của người khác, bình luận neo theo đoạn văn với trả lời và đánh dấu xong, pending edit của AI đi theo đoạn văn khi người khác gõ, gõ Telex/VNI không bị ngắt, rate limit và kiểm lại quyền mỗi phút); 01/12 thêm tab Bình luận trên mobile và chấm màu người đang mở + số bình luận cạnh file trong cây file. Thiết kế: [2026-11-29-realtime-collaboration-design.md](docs/superpowers/specs/2026-11-29-realtime-collaboration-design.md) (vai trò + mời, Y.Doc theo bài với `pycrdt-websocket`, neo pending edit bằng RelativePosition, 3 phase)  
2. **PDF import** — ✅ 03/12/2026: bảng có đường kẻ (lưới đầy đủ hoặc kiểu booktabs) thành `tabular` kèm chú thích "Table N"; ảnh raster thành hình (PNG) kèm chú thích "Figure N". Còn lại: công thức, hình vector, bảng không kẻ  
3. **Structure auto-apply (phần còn lại)** — "misplaced" ✅ 02/12/2026: nút "Sắp xếp lại section" tạo diff deterministic đưa các section cấp cao của file chính (kể cả dòng `\input`) về thứ tự IMRaD, chỉ di chuyển không viết lại; "length" vẫn cần Dico  
4. **Template ACM** — cần font Libertine/newtx (`texlive-fonts-extra` hoặc gói font tối thiểu) trong image  
5. **Preflight — còn lại**: DOI resolve thật qua network (hiện chỉ kiểm cú pháp; verify citations đã có DataCite); chuẩn báo cáo STROBE, CARE, TRIPOD ✅ 02/12/2026 (Preflight → hồ sơ → Reporting guideline)  
6. **Citation** — sentence case cho tiêu đề APA/Vancouver (cần phân biệt danh từ riêng)
7. **Export arXiv** — ✅ 02/12/2026: compile trả kèm `.bbl`; Tools → Project Info → Xuất mã nguồn tự kèm `<main>.bbl` của lần compile gần nhất (có thể bỏ chọn; không ghi đè `.bbl` có sẵn trong dự án)
8. **Research — tiếp theo**: so khớp ngữ nghĩa (embedding) cho mức trùng thay vì chỉ từ vựng; lưu kết quả Research theo paper; cảnh báo bài bị rút ngay trong Preflight (cần network, hiện Preflight thuần offline)

---

## 10. Tài liệu liên quan

| File | Nội dung |
|------|----------|
| [ARCHITECTURE.md](./ARCHITECTURE.md) | Kiến trúc 4 tầng, guardrail, API |
| [docs/DATABASE_SETUP.md](./docs/DATABASE_SETUP.md) | Prisma + Postgres setup |

---

*Roadmap sống — cập nhật khi merge PR hoặc thay đổi ưu tiên sprint.*
