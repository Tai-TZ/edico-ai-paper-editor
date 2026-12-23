# Hỏi tài liệu (`/ask`) — Design

**Ngày:** 23/12/2026
**Trạng thái:** chủ dự án đã duyệt (PR đầu của nhóm tính năng kiểu Perplexity)

## 1. Vấn đề

Chat của Dico trả lời từ trí nhớ của model, không dẫn nguồn. Tab Research tìm được bài báo nhưng
không trả lời câu hỏi. Người viết phải tự đọc từng kết quả rồi tự nối lại.

## 2. Người dùng thấy gì

- Gõ `/ask <câu hỏi>` trong chat. Dico trả lời, mỗi ý kèm số nguồn `[1]` bấm được.
- Dưới câu trả lời là danh sách nguồn: tên, tác giả, nơi đăng, năm, số trích dẫn, bản đọc miễn phí.
- Mỗi nguồn có nút **Trích dẫn** (vào câu đang bôi đen) và **Thêm vào .bib**. Cả hai đi qua diff
  Accept / Reject như mọi chỉnh sửa khác.
- Tối đa 3 câu hỏi tiếp, bấm là hỏi.
- Bộ lọc khi đang gõ `/ask`: từ năm nào, và tìm ở đâu (OpenAlex hoặc chỉ `.bib` của dự án).

## 3. Các bước ở backend

1. **Lập truy vấn** (model nhỏ): viết lại câu hỏi cho đủ nghĩa khi là câu hỏi tiếp, và tạo tối đa 3
   truy vấn tiếng Anh. Model lỗi thì dùng chính câu hỏi làm truy vấn.
2. **Tìm nguồn**: OpenAlex, gộp kết quả bằng reciprocal rank fusion, bỏ bài đã rút, bài trùng và bài
   không có abstract, giữ tối đa 8 bài.
3. **Trả lời** (model người dùng chọn): chỉ được dùng abstract của các nguồn đã đánh số.
4. **Kiểm số nguồn** ngay khi stream: số không có trong danh sách bị xóa trước khi tới trình duyệt.

Không có nguồn nào thì trả lời cố định, không gọi model.

## 4. Ràng buộc

- Tìm bằng OpenAlex. Khi OpenAlex từ chối lượt tìm không có key (tháng 12/2026 họ tạm dừng tìm ẩn
  danh), lấy danh sách DOI từ Crossref và arXiv (miễn phí, không cần key) rồi tra lại các DOI đó trên
  OpenAlex để có abstract và tình trạng rút bài (`doi_search.py`). Crossref chỉ cho người gọi ẩn danh
  một lượt mỗi lúc nên các lượt tìm chạy lần lượt, tổng cộng tối đa 20 giây.
- Tối đa 3 lượt tìm mỗi câu hỏi (không có key: khoảng 100 lượt mỗi ngày
  cho cả server). Tìm trong `.bib` dùng tối đa 2 lượt lọc theo DOI, rẻ hơn 10 lần.
- Tính vào hạn mức LLM của người hỏi như các tác vụ khác; thêm giới hạn 20 câu mỗi 10 phút.
- Abstract là dữ liệu lạ: được bọc lại và prompt nói rõ không làm theo chỉ dẫn bên trong.

## 5. Các cách đã cân nhắc

| Cách | Đánh đổi |
|---|---|
| **Lệnh trong chat (chọn)** | Hỏi tiếp tự nhiên, dùng lại stream, hạn mức và lịch sử chat |
| Mục mới trong tab Research | Tách biệt hơn, nhưng phải làm lại hội thoại và lưu trữ |
| Tìm web chung | Cần thêm dịch vụ tìm kiếm; trang web hiếm khi là nguồn trích dẫn tốt |

## 6. Không làm trong PR này

- Đọc toàn văn bài báo; tìm web chung.
- Nghiên cứu sâu nhiều bước và viết nháp Related Work (PR sau).
- Tự nhận câu hỏi thường là `/ask`: gọi rõ ràng để không tốn lượt tìm ngoài ý muốn.
