/** What the rules of `vietnamese.ts` cannot tell: written by hand, each entry checked for other uses. */

/** The syllables used most in Edico's own texts, most used first. */
export const COMMON_SYLLABLES: readonly string[] = `
    không bài có và đã được của từ hoặc bạn một bản lại này người để liệu tài chỉ dẫn đề kiểm
    sửa là tìm hãy chưa dùng đang câu viết báo trước các ở đổi trích mục định với phần số kết
    biên tự nhận thêm lưu vào đọc ý tác chọn hỏi trên bị mở công mới lời xuất làm trả dự tên
    đầu nguồn hạn án hiện mẫu phản nộp cứu tải mỗi luận hình nào cần đoạn nhập dòng đăng khác
    thấy gì thảo dịch chí bằng nghiên mọi gửi tạo chạy tạp trình bảng lần về giả biện tắt thể
    quả thử hơn tệp phải bình rồi văn nơi tính chính chủ hội nên cả dấu giữ nhất thiếu tiêu
    thư chỗ mã ngày sách từng giới sẽ tập nội còn đó cùng đồng phiên tiếp đây liên chấp thành
    chữ xóa lượt bộ xác chỉnh lỗi bắt bỏ lý soạn nếu nhiều vẫn độ đặt cấu cách dạng bố đánh dữ
    đúng toàn tới trúc mức chối thường những nó học đủ tối gần mời tại rút thì vì phí yêu cầu
    nghị kèm tôi trợ cập quyền duyệt điểm bước như mà đến tiếng thật khảo trống phân dưới gợi
    cụ mô trò mặc ảnh ký ngữ gõ động tóm cáo hướng quá thích đa sẵn lên đóng chú chép sơ dụng
    đi muốn bấm nháp nhưng viên lệnh khoản điều cuối hoàn hợp việc dài thứ nói biết chuyển
    tiên rõ thuật sử chèn bên trỏ khóa giờ hết xét nhật trạng tháng vị phút nối năng thái
    trùng khoảng tuyên lịch gọi cơ thức nguyên nằm bật tất ít hồi ngắn sẻ thời phát thế năm tả
    tổng gói trường lúc vấn mật loại góp chuẩn đầy lập kiểu dán họ khẩu tiết bảo nút riêng
    chấm việt áp lòng khớp nhờ nhỏ thất bại cộng tích cấp thiệu diện chúng thông hồ nêu nền
    quản thuộc quét pháp hiển cảnh kế đưa chiếu mất ô ví dụ dừng thị trực giá trị thực giải
    chứng ẩn giúp kể lớn lộ thiết nhóm xử nhắc miễn phương kiến nhà đồ lớp máy trí ngôn hỗ
    luật xuống đâu đơn luôn tách chế hàng lượng đạt đều buộc phép bôi đen chờ vừa sánh đếm
    hiệu đáng hệ ước gọn ngoài quyết cài biệt tương gốc phục vệ màu giống lấy phạm biến đường
    vòng trọng tắc hoạt xoá sở nghiệm gồm thoại đối môi sự lệ đo giây rộng nâng vùng sâu sàng
    triển tảng cạnh khẳng tùy tuần chất giấy kê vài bổ rất gỡ hôm phòng thẳng cục phụ kỳ kỹ
    nhãn lâu xếp mình đợi hủy vượt gặp tục bệnh ngành thống thiện bịa tưởng luồng giữa hộp cố
    vụ kiếm điền hành gạch nạp cái khôi hạng đột tiến chào soát địa kín lọc sáng chức chuỗi
    diễn yếu chứa luyện liệt đậm dựa cây tồn lệch rời tốt chuyện đỏ đích tránh ưu bàn bất
    ngoặc đợt cột chặn kẻ đè khỏi nhân phía lợi cảm khiến chạm vô mâu thuẫn khả vẽ tầng dành
    trách nhiệm hoá gắn sản phẩm thấp đáp bốn rủi cỡ hỏng gộp dựng thiểu ngược thuần ích ơn
    chắc dễ nhiên nhớ tư đừng nghiêm thí mềm nhảy chiều dần khởi toán thủ ứng viện dõi nghiêng
    nhầm sắp khuyên nhánh sớm kéo âm tăng kích tạm tám đạo đức đứng hiểu chéo hầu vật cải cắt
    tái nhấp đúp sát phím đoán cặp hiếm cậy vực trận lề cụm quên mạnh đảm đẩy dù bây nữa ngẫu
    cân bớt
  `
  .trim()
  .split(/\s+/);

const pairsOf = (text: string): ReadonlyMap<string, string> =>
  new Map(
    text
      .trim()
      .split(/\s*[|\n]\s*/)
      .map((pair) => pair.split("=") as [string, string]),
  );

/** They could be syllables but are none: the tone mark of another one, most of all `hỏi` for `ngã`. */
export const WRONG_SYLLABLES = pairsOf(`
    triễn=triển | chuyễn=chuyển | hưỡng=hưởng | thễ=thể | đễ=để | kễ=kể | nhửng=những |
    mổi=mỗi | giử=giữ | hửu=hữu | chử=chữ | lổi=lỗi | tỗ=tổ | tỗng=tổng | bỗ=bổ | sỡ=sở |
    hiễu=hiểu | quãn=quản | đãm=đảm | phãi=phải | cãm=cảm | giãm=giảm | kiễm=kiểm | điễm=điểm
    | biễu=biểu | tỹ=tỷ | khã=khả | bãn=bản | sãn=sản | giãi=giải | hõi=hỏi |
    ngử=ngữ | nghỉa=nghĩa | lảnh=lãnh | diển=diễn | miển=miễn | dể=dễ | xữ=xử | bửa=bữa |
    vửng=vững | khoãng=khoảng | thũ=thủ | hũy=hủy | ãnh=ảnh | cãnh=cảnh | thão=thảo |
    thõa=thỏa | nhõ=nhỏ | trỡ=trở | chũ=chủ | dẩn=dẫn | ngẩu=ngẫu | thuẩn=thuẫn | chẳn=chẵn |
    sẳn=sẵn | nhiểm=nhiễm | viển=viễn | tưỡng=tưởng | trưỡng=trưởng | phẫm=phẩm | tuỗi=tuổi |
    buỗi=buổi | khỡi=khởi | hoãng=hoảng
`);

/** Two right syllables that do not go together: one sounds like the other to many people. */
export const WRONG_PAIRS = pairsOf(`
    xử dụng=sử dụng | sử lý=xử lý | sử lí=xử lí | sát nhập=sáp nhập
    xáp nhập=sáp nhập | bổ xung=bổ sung | xắp xếp=sắp xếp | sắp sếp=sắp xếp
    xắp sếp=sắp xếp | chuẩn đoán=chẩn đoán | suất sắc=xuất sắc | xuất xắc=xuất sắc
    đề suất=đề xuất | hiệu xuất=hiệu suất | năng xuất=năng suất | sản suất=sản xuất
    xác xuất=xác suất | tần xuất=tần suất | áp xuất=áp suất | công xuất=công suất
    lãi xuất=lãi suất | tỷ xuất=tỷ suất | tỉ xuất=tỉ suất | truy suất=truy xuất
    trích suất=trích xuất | kết suất=kết xuất | xúc tích=súc tích | cọ sát=cọ xát
    khảo xát=khảo sát | quan xát=quan sát | giám xát=giám sát | chia sẽ=chia sẻ
    mạnh mẻ=mạnh mẽ | chặt chẻ=chặt chẽ | tựu chung=tựu trung | bắt chiếc=bắt chước
    sơ xuất=sơ suất | suông sẻ=suôn sẻ | xuông sẻ=suôn sẻ | trao chuốt=trau chuốt
    trao dồi=trau dồi | chín mùi=chín muồi | lãng mạng=lãng mạn | đọc giả=độc giả
    kiểm xoát=kiểm soát | rà xoát=rà soát | sai xót=sai sót | thiếu xót=thiếu sót
    phát xinh=phát sinh | xinh viên=sinh viên | học xinh=học sinh | so xánh=so sánh
    chính sác=chính xác | chính sát=chính xác | xuy luận=suy luận | xuy nghĩ=suy nghĩ
    suy nghỉ=suy nghĩ | xong song=song song | xâu sắc=sâu sắc | sâu xắc=sâu sắc
    rõ dàng=rõ ràng | dõ ràng=rõ ràng | dút gọn=rút gọn | giữ liệu=dữ liệu
    dử liệu=dữ liệu | hổ trợ=hỗ trợ | cũng cố=củng cố | mỡ rộng=mở rộng
    nghĩ ngơi=nghỉ ngơi | củng như=cũng như | củng có=cũng có | củng là=cũng là
    củng được=cũng được | củng sẽ=cũng sẽ | củng cần=cũng cần | sẻ được=sẽ được
    sẻ có=sẽ có | sẻ là=sẽ là | sẻ không=sẽ không | vẩn còn=vẫn còn
    vẩn chưa=vẫn chưa | vẩn có=vẫn có | vẩn là=vẫn là | đả được=đã được
    đả có=đã có | thay đỗi=thay đổi | trao đỗi=trao đổi | biến đỗi=biến đổi
    chuyển đỗi=chuyển đổi | mẩu số=mẫu số | biểu mẩu=biểu mẫu | lấy mẩu=lấy mẫu
    đặc chưng=đặc trưng | chưng bày=trưng bày | trú trọng=chú trọng | chú ngụ=trú ngụ
    dấu diếm=giấu giếm | che dấu=che giấu | dành giật=giành giật | giành riêng=dành riêng
    dàng buộc=ràng buộc | giàng buộc=ràng buộc | xoay sở=xoay xở | soay sở=xoay xở
    nổ lực=nỗ lực | nỗi bật=nổi bật | nỗi trội=nổi trội | cãi thiện=cải thiện
    cãi tiến=cải tiến | chủ chương=chủ trương | trương trình=chương trình | triệu trứng=triệu chứng
    minh trứng=minh chứng | dẫn trứng=dẫn chứng | kiểm trứng=kiểm chứng | tập chung=tập trung
    chung bình=trung bình | chung thực=trung thực | nói trung=nói chung | sử trí=xử trí
    dãi pháp=giải pháp | dải pháp=giải pháp | dải thích=giải thích | diễn dải=diễn giải
    dảm thiểu=giảm thiểu | tham da=tham gia | quốc da=quốc gia | dao diện=giao diện
    dá trị=giá trị | đánh dá=đánh giá | thời dan=thời gian | không dan=không gian
    thăm quan=tham quan
`);

/**
 * Words that settle it when one stands next to a wrong pair and shares a syllable with it: nothing is
 * wrong with `sử lý` in `lịch sử lý luận`, nor with `năng xuất` in `khả năng xuất khẩu`.
 */
export const RIGHT_WORDS: ReadonlySet<string> = new Set(
  `
    lịch sử | tiểu sử | bài tập | luyện tập | học tập | thực tập | sưu tập | hồ sơ | khả năng
    | chức năng | tính năng | tài năng | kỹ năng | kĩ năng | tiềm năng | năng lượng | tín hiệu
    | dấu hiệu | thương hiệu | nhãn hiệu | ký hiệu | kí hiệu | tiếp xúc | cảm xúc | phân chia
    | phép chia | chia sẻ | san sẻ | suôn sẻ | tiêu chuẩn | vấn đề | chủ đề | tiền đề | gia
    công | thành công | thủ công | xuất khẩu | xuất hiện | xuất bản | xuất sắc | xuất phát |
    xuất nhập | xuất xứ | xuất thân | xuất gia | xuất huyết | xuất viện | xuất hàng | xuất kho
    | xuất ra | cố gắng | cố định | cố ý | cố tình | cố hữu | giả mã | giả thuyết | giả thiết
    | giả định | giả sử | giả lập | chương trình | trung thực | trung bình | trung lập | trung
    tâm | trung gian | trung tính | thực hiện | thực tế | thực nghiệm | bình luận | bình
    thường | bình đẳng | bình quân | song song | sẽ được | sẽ là | sẽ có | sẽ không | sẽ cho |
    sẽ giúp | dấu vết | trí tuệ | tích cực | tích hợp | tích phân | tích lũy | tích luỹ | lý
    thuyết | lý luận | lý do | lí luận | lí thuyết | diện tích | sát nhau | gần sát | quan sát
    | giám sát
  `
    .trim()
    .split(/\s*[|\n]\s*/)
    .filter(Boolean),
);

/** Words from other languages, in the spellings Vietnamese texts use. */
export const LOANWORDS: ReadonlySet<string> = new Set(
  `
    apatit asen bazan bari cacbonat clorua crom crôm etanol granit heli histon lithi logarit metanol
    neon nitrat oxit polyme polymer silicat sunfat sunfua sunfuric titan urani amonia
    amoniac ampe andehit ankan anđêhit audio axit axít bazo bazơ brom cacbon cafe canxi
    centimet clo container elip elíp email enzym etan festival flo gam gen glucozơ glucôzơ
    gluxit hecta hectare hiđrô hoocmôn hormon hydro hyđrô internet iot iốt kali karaoke
    kilogam kilomet kilôgam kilômét kilôoát kẽm laptop lipit logic lít lôgic magie magiê
    mangan marketing metan micrômét milimet milimét mét nanômét natri nhôm niken nito nitơ
    offline online oto oxi oxy oát photpho phốtpho protein protit prôtêin radio silic
    smartphone tivi vacxin vector vectơ video virus virut vitamin vắcxin website xentimét ôtô
    ôxi ôxy đolar đêximét đôla
  `
    .trim()
    .split(/\s+/),
);
