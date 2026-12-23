# Nghiên cứu sâu (`/research`) — Design

**Ngày:** 23/12/2026
**Trạng thái:** chủ dự án đã duyệt. Bước hai của nhóm tính năng bắt đầu từ `/ask`
(`2026-12-23-ask-literature-design.md`).

## 1. Vấn đề

`/ask` trả lời một câu hỏi. Người viết phần Related Work cần cái nhìn cả chủ đề: có những hướng nào,
mỗi hướng ai đã làm gì, còn thiếu gì, rồi phải tự gom lại thành đoạn văn có trích dẫn.

## 2. Người dùng thấy gì

1. Gõ `/research <chủ đề>` trong chat, dùng lại bộ lọc năm và "Chỉ .bib của tôi" của `/ask`.
2. Dico chia chủ đề thành 3 đến 5 câu hỏi con và hiện tiến độ từng bước.
3. Báo cáo ngắn: mở đầu, một đoạn cho mỗi câu hỏi con, phần còn thiếu. Số nguồn `[1]` bấm được, danh
   sách nguồn và các nút của `/ask` giữ nguyên.
4. Nút **Viết nháp Related Work** dưới báo cáo tạo bản nháp thành chỉnh sửa chờ Accept / Reject. Mục
   `.bib` mới là một chỉnh sửa riêng, cũng chờ Accept / Reject.

## 3. Giới hạn đã chốt

| | |
|---|---|
| Số lượt tìm | Tối đa 5 mỗi lần chạy (một lượt cho mỗi câu hỏi con), giữ tối đa 15 bài |
| Số lần chạy | 5 lần mỗi người mỗi giờ; bản nháp 10 lần mỗi giờ |
| Thời gian | Mục tiêu khoảng 1 phút (chưa đo được, máy phát triển không có key LLM); tự dừng ở 3 phút |
| Hủy | Bấm dừng hoặc đóng tab dừng cả lượt tìm hay lượt gọi model đang chạy. Chữ đã viết được giữ, không có nút viết nháp. Lượt tìm đã gửi vẫn bị tính |

Khi OpenAlex từ chối, các lượt tìm chạy lần lượt qua Crossref với ngân sách 40 giây (của `/ask` là 20).

## 4. Các bước ở backend

1. **Chia chủ đề** (model nhỏ): 3 đến 5 cặp câu hỏi con + truy vấn tiếng Anh. Model lỗi thì dùng chính
   chủ đề làm một truy vấn.
2. **Tìm nguồn** bằng `ask.find_sources` / `ask.search_library`: mỗi truy vấn góp bài theo thứ hạng.
3. **Viết báo cáo** (model người dùng chọn) từ abstract, qua cùng bộ lọc số nguồn của `/ask`.

**Bản nháp** (`POST /api/v1/research/draft`, cần quyền sửa bài):

1. Tải lại các bài đã được dẫn từ OpenAlex theo id. Trình duyệt chỉ gửi id, không gửi abstract.
2. Tra BibTeX từ DOI hoặc arXiv. Bài không tra được, hoặc đã bị rút, không được đưa cho model.
3. Model viết văn thường với số `[n]`. Mã nguồn đổi số thành `\cite{key}` và escape phần còn lại, nên
   model không viết được lệnh LaTeX hay khóa trích dẫn.
4. Số liệu không có trong abstract nào bị gắn cờ `numeric_drift` của Integrity Monitor.

**Vị trí:** cuối mục Related Work nếu đã có; không thì mục mới ngay sau Introduction; không thì trước
tài liệu tham khảo. Không ghi đè chữ nào của tác giả.

## 5. Các cách đã cân nhắc

| Cách | Đánh đổi |
|---|---|
| **Tìm một vòng, viết nháp khi bấm nút (chọn)** | Chi phí đoán được; người viết đọc báo cáo trước |
| Tìm hai vòng để bù chỗ thiếu | Kỹ hơn, tới 10 lượt tìm và lâu hơn |
| Viết nháp luôn trong cùng lần chạy | Bớt một lần bấm, tốn token cả khi không cần nháp |

## 6. Không làm

Đọc toàn văn; tìm web chung; tự chạy lại để tìm bù; tự áp dụng bản nháp.
