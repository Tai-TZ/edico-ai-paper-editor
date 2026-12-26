# Giao diện "calm workspace"

Ngày: 2026-12-26. Trạng thái: đang làm trên nhánh `feat/calm-workspace`.

## Vì sao

Chủ dự án thấy giao diện cũ (kiểu báo in: chữ Fraunces, nền giấy, nhãn in hoa, đường kẻ đôi) còn xấu và rối.
Người dùng chính là sinh viên và người viết bài lần đầu, nên màn hình phải yên, dễ đọc, nút bấm rõ.

## Hướng đã chọn

Tờ giấy trắng đặt trên mặt bàn xám xanh. Hai màu có nghĩa, còn lại trung tính:

- `--primary` (xanh mực): việc bấm được và mục đang chọn (`--primary-soft` là nền nhạt của nó).
- `--marker` (vàng bút dạ): chỗ đang xem trong bài. Ở nền tối không đặt chữ mờ lên màu này (chỉ đạt 3.61:1).

## Quy ước

- Chữ: Inter cho toàn bộ giao diện, JetBrains Mono cho mã, Latin Modern chỉ cho trang bài mẫu.
- Góc bo: `--radius-control` cho nút và ô nhập, `--radius-card` cho thẻ. Bóng: `--shadow-sheet`, `--shadow-raised`.
- Không dùng nhãn in hoa, nhãn nhỏ phía trên tiêu đề, dấu chấm giữa, gạch ngang dài, mũi tên trang trí.
- Mỗi vùng một nút chính. Nút trên điện thoại cao từ 44 px.
- Mọi trang giới thiệu dùng chung `components/marketing/marketing-page.tsx`; nội dung ở `lib/marketing-pages-i18n.ts`.
- Trang giới thiệu chỉ nói điều đã có trong mã.
- Tương phản chữ tối thiểu 4.5:1 ở cả hai nền.
