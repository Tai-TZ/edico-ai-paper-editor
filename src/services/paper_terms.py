"""Research words that mean the same in English and Vietnamese, for finding passages of a paper.

One line is one meaning: a question with any phrase of a line also finds the others. Endings and case do
not matter ("recruited" covers "recruitment"), and neither do accents when a question is typed without
them; a single accented word is then left out, because too many others look like it.
"""

SAME_MEANING = """
participants | subjects | respondents | volunteers | người tham gia | đối tượng nghiên cứu | người trả lời | người dự
people | person | persons | người
patients | bệnh nhân | người bệnh
students | pupils | học sinh | sinh viên | học viên
teachers | instructors | lecturers | giáo viên | giảng viên | thầy cô
sample size | sample | cỡ mẫu | mẫu nghiên cứu | mẫu
recruit | enroll | enrolled | took part | take part | invited | tuyển | mời tham gia | tham gia
dataset | data set | corpus | benchmark | bộ dữ liệu | tập dữ liệu | ngữ liệu
data | dữ liệu | số liệu
collect | gather | record | log | thu thập | ghi lại | ghi nhận | lấy số liệu
limitation | weakness | drawback | shortcoming | caveat | threat to validity | hạn chế | điểm yếu | nhược điểm | thiếu sót
future work | future | next step | further research | plan to | hướng phát triển | tương lai | nghiên cứu tiếp | bước tiếp theo | sắp tới | làm tiếp | làm thêm | sau này | định làm
contribution | novel | novelty | đóng góp | điểm mới | mới ở chỗ
accuracy | precision | recall | f1 | metric | độ chính xác | chỉ số | thước đo
performance | effective | effectiveness | works well | hiệu năng | hiệu quả | hiệu suất
score | điểm số | điểm
baseline | mô hình cơ sở | mốc so sánh
compare | compared with | comparison | versus | outperform | so sánh | so với | đối chiếu
hyperparameter | learning rate | batch size | epoch | optimizer | siêu tham số | tốc độ học
setting | configuration | configure | cấu hình | thiết lập
training | train | fine tune | huấn luyện | tinh chỉnh
ethics | ethical | approval | review board | irb | đạo đức | chấp thuận | phê duyệt | hội đồng
consent | agreed to | đồng thuận | đồng ý
anonymous | anonymize | privacy | confidential | ẩn danh | bảo mật | riêng tư | danh tính
funding | grant | supported by | sponsor | tài trợ | kinh phí
available | availability | repository | source code | github | open source | release | download | mã nguồn | công khai | chia sẻ | tải về
statistical | statistics | significance | significant | p value | anova | t test | chi square | kiểm định | thống kê | ý nghĩa thống kê
confidence interval | khoảng tin cậy
regression | correlation | hồi quy | tương quan
hypothesis | we expect | giả thuyết | kỳ vọng
research question | câu hỏi nghiên cứu
aim | objective | goal | purpose | mục tiêu | mục đích
result | finding | outcome | found that | kết quả | phát hiện
reason | because | why | motivated by | vì sao | tại sao | lý do | sao lại | bởi vì | vì
choose | chose | chosen | choice | select | selected | chọn | lựa chọn
method | approach | procedure | protocol | pipeline | phương pháp | cách làm | quy trình
design | designed | thiết kế
conclusion | conclude | takeaway | kết luận | rút ra
abstract | summary | summarize | overview | main idea | tóm tắt | nói về | nội dung chính | ý chính
random | randomize | randomization | ngẫu nhiên
allocate | allocation | assign | assigned | phân nhóm | chia nhóm | phân bổ
blind | blinded | masked | làm mù
control group | control arm | placebo | usual care | nhóm chứng | đối chứng | giả dược | chăm sóc thông thường
intervention | treatment | therapy | can thiệp | điều trị | liệu pháp
duration | how long | period | bao lâu | thời gian | kéo dài
week | tuần
month | tháng
year | năm
day | daily | ngày | hằng ngày
hour | giờ | tiếng
minute | phút
follow up | theo dõi
dropout | drop out | withdrew | did not complete | lost to follow up | attrition | bỏ cuộc | rút lui | bỏ dở | bỏ giữa chừng | mất dấu
missing | incomplete | khuyết | thiếu
exclude | exclusion | filtered out | thrown out | throw out | rejected | loại trừ | loại bỏ | lọc bỏ | bị loại
eligible | eligibility | inclusion criteria | criteria | allowed to join | được tham gia | đủ điều kiện | tiêu chí | tiêu chuẩn
adverse event | side effect | tác dụng phụ | biến cố
safe | safety | harm | an toàn | gây hại
primary outcome | primary endpoint | main outcome | kết cục chính | kết quả chính | tiêu chí chính
questionnaire | survey | bảng hỏi | phiếu khảo sát | khảo sát | phiếu
likert | scale | item | thang đo | mục hỏi
interview | focus group | phỏng vấn | thảo luận nhóm
qualitative | định tính
sensitivity | specificity | độ nhạy | độ đặc hiệu
requirement | required | specification | yêu cầu | đặc tả
reliability | validity | cronbach | kappa | độ tin cậy | độ giá trị | nhất quán
agreement | agree | đồng thuận | thống nhất
hardware | gpu | processor | phần cứng | máy tính | thiết bị
latency | delay | độ trễ | trễ
runtime | processing time | speed | fast | faster | slow | slower | throughput | tốc độ | thời gian chạy | thời gian xử lý | nhanh | chậm
memory | storage | bộ nhớ | lưu trữ | dung lượng
size | large | big | small | kích thước | lớn | nhỏ
model | mô hình
architecture | network | layer | kiến trúc | mạng | lớp
ablation | component | thành phần
remove | without | leave out | drop | discard | delete | bỏ | xóa
add | extra | additional | append | thêm | bổ sung
error | failure | fail | mistake | wrong | lỗi | sai | thất bại
table | bảng
figure | plot | diagram | chart | hình | biểu đồ | sơ đồ | đồ thị
equation | formula | công thức | phương trình
loss function | loss | hàm mất mát
define | definition | denote | refers to | stands for | what is | định nghĩa | là gì | nghĩa là | ký hiệu | khái niệm
related work | previous work | earlier studies | prior work | literature | nghiên cứu trước | công trình trước | công trình liên quan | trước đây
cost | price | budget | expensive | cheap | chi phí | giá thành | tốn | đắt | rẻ | giá
measure | measurement | đo | đo lường
sensor | cảm biến
instrument | dụng cụ
assume | assumption | giả định | giả sử
implement | software | library | tool | python | phần mềm | thư viện | công cụ | lập trình
age | aged | years old | tuổi | độ tuổi
gender | sex | female | male | women | men | giới tính | nữ | nam giới
recommend | recommendation | implication | suggest | khuyến nghị | đề xuất | kiến nghị | hàm ý
increase | improve | improvement | gain | raise | tăng | cải thiện
decrease | reduce | reduction | lower | giảm
better | best | higher | highest | good | tốt | tốt hơn | cao hơn | cao nhất
worse | worst | lowest | bad | tệ | kém | thấp hơn | thấp nhất
location | site | place | where | ở đâu | địa điểm | nơi
hospital | clinic | bệnh viện | phòng khám
threshold | cutoff | ngưỡng
limit | maximum | giới hạn | tối đa
validation | test set | held out | cross validation | tập kiểm tra | tập kiểm định
split | divide | cut | chunk | segment | cắt | chia | tách
paragraph | passage | đoạn | đoạn văn
document | text | tài liệu | văn bản
question | query | ask | câu hỏi | hỏi | truy vấn
answer | reply | respond | response | trả lời | phản hồi
label | annotate | annotation | annotator | gán nhãn | nhãn
write | wrote | written | author | viết | soạn
difference | differ | distinguish | khác nhau | khác biệt | phân biệt | khác gì
cause | causal | causality | lead to | nhân quả | nguyên nhân | gây ra | dẫn đến
effect | impact | influence | affect | hurt | ảnh hưởng | tác động
relationship | associated | association | link | liên hệ | mối quan hệ | quan hệ
control for | adjust for | covariate | confounder | kiểm soát | biến kiểm soát
frequency | often | how often | usage | tần suất | thường xuyên | mức độ sử dụng
grade | exam | gpa | điểm thi | học lực | điểm trung bình
high school | trung học | phổ thông | thpt
university | college | faculty | đại học | trường | khoa
self study | self learning | self directed | autonomy | autonomous | tự học | tự chủ
replace | substitute | thay thế | thay cho
support | assist | help | hỗ trợ | giúp
check | verify | inspect | kiểm tra | xác minh | rà soát | kiểm chứng
percent | percentage | proportion | rate | phần trăm | tỷ lệ
average | mean | median | trung bình | trung vị
standard deviation | variance | độ lệch chuẩn | phương sai
input | đầu vào
output | đầu ra
parameter | tham số | thông số
problem | challenge | issue | difficulty | vấn đề | khó khăn | thách thức
solution | solve | address | giải pháp | giải quyết | khắc phục
advantage | benefit | strength | ưu điểm | lợi ích | điểm mạnh
risk | danger | rủi ro | nguy cơ
quality | chất lượng
group | arm | nhóm
type | kind | category | loại | dạng | kiểu
step | stage | phase | bước | giai đoạn
condition | environment | điều kiện | môi trường
experiment | trial | test | thử nghiệm | thí nghiệm | thực nghiệm | thử
evaluate | evaluation | assess | assessment | đánh giá
example | case | ví dụ | trường hợp
user | người dùng | người sử dụng
expert | specialist | chuyên gia
doctor | physician | clinician | nurse | bác sĩ | y tá | điều dưỡng
drug | medicine | medication | thuốc
dose | dosage | liều | liều lượng
symptom | pain | triệu chứng | đau
sleep | ngủ | giấc ngủ
exercise | physical activity | tập thể dục | vận động
stress | anxiety | depression | căng thẳng | lo âu | trầm cảm
death | mortality | died | tử vong
adherence | compliance | comply | tuân thủ
family | parents | gia đình | phụ huynh | cha mẹ
income | thu nhập
rural | countryside | nông thôn
urban | city | thành thị | thành phố
course | lesson | curriculum | class | môn học | khóa học | bài giảng | lớp học
learn | learning | học tập | học
knowledge | kiến thức
skill | ability | competence | kỹ năng | năng lực | khả năng
attitude | perception | opinion | belief | thái độ | nhận thức | quan điểm | ý kiến
motivation | động lực
satisfied | satisfaction | hài lòng
rule | regulation | policy | guideline | quy định | chính sách | nội quy
trust | tin tưởng | niềm tin
language | ngôn ngữ
translate | translation | dịch
image | photo | picture | camera | ảnh | hình ảnh
sound | audio | noise level | âm thanh | tiếng ồn
signal | tín hiệu
noise | noisy | nhiễu
circuit | board | microcontroller | mạch | bo mạch | vi điều khiển
motor | actuator | động cơ
material | vật liệu
weight | mass | khối lượng | trọng lượng | cân nặng
distance | length | height | range | khoảng cách | chiều dài | chiều cao | tầm xa
temperature | heat | thermal | nhiệt độ | nhiệt
humidity | moisture | độ ẩm
pressure | force | áp suất | lực
water | nước
waterproof | water resistant | chống nước | chịu nước
light | lamp | ánh sáng | đèn
battery | pin | ắc quy
power | energy | voltage | current | điện năng | năng lượng | công suất | điện áp | dòng điện
wireless | bluetooth | wifi | radio | không dây
connection | connect | kết nối
server | cloud | máy chủ | đám mây
interface | screen | app | application | giao diện | màn hình | ứng dụng
algorithm | thuật toán | giải thuật
simulate | simulation | mô phỏng
calibrate | calibration | hiệu chuẩn | hiệu chỉnh
deploy | deployment | install | installation | triển khai | lắp đặt | cài đặt
maintain | maintenance | bảo trì | bảo dưỡng
stable | stability | robust | ổn định | bền vững
detect | detection | recognize | phát hiện | nhận diện | nhận dạng
predict | prediction | forecast | dự đoán | dự báo
classify | classification | classifier | phân loại
search | retrieve | retrieval | tìm kiếm | truy hồi | truy xuất
rank | ranking | rerank | xếp hạng
generate | generation | sinh ra | tạo ra
finish | complete | completion | hoàn thành | hoàn tất
start | begin | bắt đầu
stop | end | dừng | kết thúc
repeat | replicate | reproduce | reproducible | lặp lại | tái lập | làm lại
manual | manually | by hand | thủ công | bằng tay
automatic | automatically | tự động
online | trực tuyến
conflict of interest | competing interest | xung đột lợi ích
acknowledgment | acknowledge | thank | cảm ơn
register | registration | registry | đăng ký
supervisor | advisor | người hướng dẫn | giảng viên hướng dẫn
appendix | supplementary | phụ lục
total | in total | number of | how many | tổng số | tổng cộng | số lượng | bao nhiêu | mấy
"""
