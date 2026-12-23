# Video C2 · PA5 · kịch bản quay tối đa 10 phút

Quay liên tục một lần trên URL public sau khi bản deploy khớp tag `pa5`, không
cắt ghép. Các bước bám theo [PA5.md § C2](../PA5.md#c2--kịch-bản-nghiệm-thu).
Giờ nhập trên form là UTC+7.

## Trước khi bấm quay (không quay phần này)

1. Footer trang đăng nhập hiện đúng SHA của `pa5`. `/ops/dashboard` có
   heartbeat `azure-1` cùng SHA. Nộp thử một bài ở lớp tải và thấy bài đó
   được chấm. Nếu bài đứng ở `queued`, chưa quay được.
2. Mở ba cửa sổ riêng tư: TA, SV1, SV2. Đăng nhập sẵn bằng token trong
   `ACCESS.md`. Không để token hiện trên màn hình. Đóng `ACCESS.md` trước khi
   quay.
3. Chuẩn bị sẵn file:
   - Test: `load/fixtures/merge-sort/tests/01.in` … `04.out` (8 file)
   - SV1: [demo/pa5/sv1-merge-sort.cpp](../demo/pa5/sv1-merge-sort.cpp), tự
     viết merge sort, không vi phạm.
   - SV2: [demo/pa5/sv2-std-sort.cpp](../demo/pa5/sv2-std-sort.cpp), dùng
     `std::sort`: vi phạm cả hai ràng buộc nhưng vẫn AC.
4. Phóng to chữ (Ctrl +). Tắt thông báo hệ điều hành.

## Khi quay

| Phút | Bước | Thao tác | Phải thấy trên màn hình |
|---|---|---|---|
| 0:00 | Mở đầu | Mở trang đăng nhập, chỉ vào footer **LeeTKOB · Build** | SHA khớp tag `pa5` |
| 0:20 | 1 | TA → tạo lab: đề lấy từ `load/fixtures/merge-sort/statement.md`. Ô Constraint nhập 2 dòng: `` Do not call `std::sort`. \| 3 `` và `Dùng thuật toán sắp xếp ổn định. \| 4`. Hạn nộp: **giờ hiện tại + 4 phút**. Chọn 8 file test | Lab mới có 2 ràng buộc, mức trừ 3 và 4 |
| 1:30 | 2 | SV1 nộp `sv1-merge-sort.cpp`, SV2 nộp `sv2-std-sort.cpp` | Trang tự đổi `queued → judging → judged`, 4/4 AC. Đọc to ID hai bài |
| 2:30 | 2 | SV2 → **Bài nộp → Khiếu nại theo mã bài nộp**: nhập ID bài SV2, chọn khoản 3, viết lý do, gửi | Trả `409 lab-not-published` |
| 3:00 | 3 | TA mở review. Bài SV2: xem bằng chứng dòng `std::sort`, xác nhận vi phạm cả hai khoản. Bài SV1: xác nhận không vi phạm | Hết mục chờ duyệt |
| ≈5:30 | 3 | Khi đã qua hạn: TA bấm **Công bố kết quả**. Bấm thêm một lần nữa | Thời điểm công bố không đổi sau lần bấm thứ hai |
| 6:00 | 4 | SV1 và SV2 mở bài của mình hoặc bấm **Cập nhật điểm và phản hồi** | SV1 **10/10**. SV2 **3/10** (trừ 3 và 4) |
| 6:40 | 5 | SV2 gửi khiếu nại khoản 3 kèm lý do. TA mở danh sách khiếu nại của lab → **Bác đơn**, ghi lý do | SV2 đọc được lý do. Thử gửi lại khoản 3 thì bị từ chối |
| 7:40 | 5 | SV2 khiếu nại khoản 4. TA **Chấp nhận** kèm lý do | SV2 **7/10**. Lịch sử ghi TA, thời gian, lý do và điểm trước/sau |
| 8:40 | 6 | SV1 → **Khiếu nại theo mã bài nộp**, nhập ID bài của SV2 | Trả `403 forbidden`. Danh sách khiếu nại của TA không có đơn mới |
| 9:20 | Kết | (Nếu còn thời gian) mở `/ops/traces/<ID bài SV2>` bằng phiên observer | Trace từ web tới worker và model |

Thời gian ở bước 3 phụ thuộc hạn nộp. Nếu mọi thứ xong trước hạn, chờ trên
màn hình review và không cắt video.

## Sau khi quay

1. Tải lên YouTube (Unlisted) hoặc Google Drive (Anyone with the link). Mở link
   bằng cửa sổ ẩn danh để kiểm quyền xem.
2. Gửi Tín link và SHA đã quay. Ghi link vào [PA5.md](../PA5.md) ở đoạn
   **Video nghiệm thu**.
