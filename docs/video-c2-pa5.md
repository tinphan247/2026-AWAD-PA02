# Video C2 · PA5 · kịch bản quay tối đa 10 phút

Quay liên tục một lần trên URL public sau khi bản deploy khớp tag `pa5`, không
cắt ghép. Các bước bám theo [PA5.md § C2](../PA5.md#c2--kịch-bản-nghiệm-thu).
Giờ nhập trên form là UTC+7.

## Trước khi bấm quay (không quay phần này)

1. Footer trang đăng nhập hiện đúng SHA của `pa5`. `/ops/dashboard` có
   heartbeat `azure-1` cùng SHA. Nộp thử một bài ở lớp tải và thấy bài đó
   được chấm. Nếu bài đứng ở `queued`, chưa quay được.
2. Mở ba phiên tách biệt: TA ở Chrome thường, SV1 ở Chrome ẩn danh, SV2 ở Edge.
   Không dùng ba cửa sổ ẩn danh của cùng một trình duyệt, vì chúng chung cookie
   và lần đăng nhập sau sẽ đẩy phiên trước ra. Đăng nhập sẵn bằng token trong
   `ACCESS.md`. Không để token hiện trên màn hình. Đóng `ACCESS.md` trước khi
   quay.
3. Chuẩn bị sẵn file:
   - Test: `load/fixtures/merge-sort/tests/01.in` … `04.out` (8 file)
   - SV1: [demo/pa5/sv1-merge-sort.cpp](../demo/pa5/sv1-merge-sort.cpp), tự
     viết merge sort, không vi phạm.
   - SV2: [demo/pa5/sv2-std-sort.cpp](../demo/pa5/sv2-std-sort.cpp), dùng
     `std::sort`: vi phạm cả hai ràng buộc nhưng vẫn AC.
4. Phóng to chữ (Ctrl +). Tắt thông báo hệ điều hành.
5. `/ops/dashboard` hiện **0 job chờ**. Nếu đang chạy tải, chờ xong mới quay.
6. Tag `pa5` đã có trên GitHub. Nếu chưa có, bỏ câu "khớp với commit gắn tag
   pa5" ở phần mở đầu.
7. Tập trước một lượt với một lab khác.

## Khi quay

Ký hiệu: **LÀM** là thao tác, **DÁN** là dữ liệu chép nguyên văn, **NÓI** là
lời đọc, **THẤY** là điều phải hiện ra trước khi sang bước sau.

Sắp ba cửa sổ theo thứ tự TA, SV1, SV2 để chuyển nhanh bằng Alt+Tab. Ghi hai
mã bài ra giấy khi có: SV1 = `____`, SV2 = `____`.

### Đường dẫn dán sẵn

Dán vào thanh địa chỉ. Thay `LAB`, `BAI1`, `BAI2` bằng số thật: `LAB` có trên
thanh địa chỉ ngay sau khi tạo lab, `BAI1` là bài SV1, `BAI2` là bài SV2.

| Cửa sổ | Trang | Đường dẫn |
|---|---|---|
| Edge ẩn danh | Đăng nhập, xem Build | `https://two026-awad-pa02.onrender.com/` |
| TA | Tạo lab | `https://two026-awad-pa02.onrender.com/ta/labs/new` |
| TA | Duyệt, đủ 4 dòng | `https://two026-awad-pa02.onrender.com/ta/labs/LAB/review?tab=all` |
| TA | Xử lý đơn của SV2 | `https://two026-awad-pa02.onrender.com/ta/submissions/BAI2?tab=all` |
| SV1, SV2 | Trang lab để nộp bài | `https://two026-awad-pa02.onrender.com/student/labs/LAB` |
| SV1 | Bài và điểm SV1 | `https://two026-awad-pa02.onrender.com/student/submissions/BAI1` |
| SV2 | Bài và điểm SV2 | `https://two026-awad-pa02.onrender.com/student/submissions/BAI2` |

### 0:00 · Mở đầu

- **LÀM:** cửa sổ Edge ẩn danh (chưa đăng nhập), mở đường dẫn dưới, cuộn xuống cuối, chỉ chuột vào
  dòng **LeeTKOB · Build**.

```text
https://two026-awad-pa02.onrender.com/
```

- **NÓI:** "Xin chào thầy cô, em là Tuệ, nhóm LeeTKOB. Đây là bản chạy trên URL
  công khai. Mã build ở cuối trang khớp với commit gắn tag pa5. Em sẽ đi qua sáu
  bước với một trợ giảng và hai sinh viên."

### 0:20 · Bước 1 · TA tạo lab

**LÀM:** cửa sổ TA, mở đường dẫn dưới rồi điền lần lượt:

```text
https://two026-awad-pa02.onrender.com/ta/labs/new
```

**DÁN** ô *Tiêu đề*:

```text
Lab PA5 - Sắp xếp mảng
```

**DÁN** ô *Đề bài*:

```text
Cho số nguyên n (1 <= n <= 10^5) và n số nguyên. Hãy sắp xếp mảng theo thứ tự không giảm và in kết quả trên một dòng, các số cách nhau một dấu cách.
Yêu cầu: tự cài đặt thuật toán sắp xếp ổn định, không gọi std::sort.
```

**DÁN** ô *Constraint*:

```text
Do not call `std::sort`. | 3
Dùng thuật toán sắp xếp ổn định. | 4
```

- **LÀM:** ô *Hạn nộp*: chọn hôm nay, **giờ trên đồng hồ + 4 phút**.
- **LÀM:** ô *Test* → chọn file. Dán đường dẫn thư mục vào ô *File name*, Enter:

```text
D:\CNTT\2026-2027\PTUDW\week3-homework group\2026-AWAD-PA02\load\fixtures\merge-sort\tests
```

- **LÀM:** dán tiếp tên 8 file vào ô *File name*, Enter, rồi bấm **Tạo lab**:

```text
"01.in" "01.out" "02.in" "02.out" "03.in" "03.out" "04.in" "04.out"
```

- **NÓI (trong lúc điền):** "Lab có hai ràng buộc. Không gọi std::sort, trừ 3
  điểm, là luật cứng, kiểm bằng cây cú pháp. Dùng thuật toán ổn định, trừ 4
  điểm, cần hiểu ý nghĩa của code nên do model xét. Em đặt hạn nộp sau vài phút
  để công bố được ngay trong video."
- **THẤY:** trang review của lab mới, *Bộ test* là 4.

### 1:30 · Bước 2 · Hai sinh viên nộp bài

**LÀM:** cửa sổ SV1, mở trang lab, dán code vào khung **Code** → **Nộp bài**
(phía trên).

```text
https://two026-awad-pa02.onrender.com/student/labs/LAB
```

**DÁN** code SV1:

```cpp
#include <iostream>
#include <vector>

// Stable merge sort written by hand, as the lab requires.
static void mergeSort(std::vector<long long>& a, std::vector<long long>& tmp, int lo, int hi) {
  if (hi - lo <= 1) return;
  int mid = lo + (hi - lo) / 2;
  mergeSort(a, tmp, lo, mid);
  mergeSort(a, tmp, mid, hi);
  int i = lo, j = mid, k = lo;
  while (i < mid && j < hi) tmp[k++] = (a[j] < a[i]) ? a[j++] : a[i++];
  while (i < mid) tmp[k++] = a[i++];
  while (j < hi) tmp[k++] = a[j++];
  for (int t = lo; t < hi; ++t) a[t] = tmp[t];
}

int main() {
  std::ios::sync_with_stdio(false);
  std::cin.tie(nullptr);
  int n;
  if (!(std::cin >> n)) return 0;
  std::vector<long long> a(n), tmp(n);
  for (auto& x : a) std::cin >> x;
  mergeSort(a, tmp, 0, n);
  for (int i = 0; i < n; ++i) std::cout << a[i] << (i + 1 < n ? ' ' : '\n');
  return 0;
}
```

- **NÓI:** "Sinh viên 1 tự viết merge sort."

**LÀM:** cửa sổ SV2, mở cùng đường dẫn, làm y như vậy.

**DÁN** code SV2:

```cpp
#include <algorithm>
#include <cstdio>
#include <vector>

int main() {
  int n;
  if (std::scanf("%d", &n) != 1) return 0;
  std::vector<int> a(n);
  for (int i = 0; i < n; ++i) std::scanf("%d", &a[i]);
  std::sort(a.begin(), a.end());
  for (int i = 0; i < n; ++i) std::printf("%d%c", a[i], i + 1 == n ? '\n' : ' ');
  return 0;
}
```

- **NÓI:** "Sinh viên 2 dùng std::sort. Em không tải lại trang, trạng thái tự
  chuyển từ chờ sang đang chấm rồi có kết quả."
- **THẤY:** `judged · AC` và bốn test AC ở cả hai cửa sổ. Bài đầu có thể chờ tới
  30 giây vì worker đang nghỉ. **Không bấm F5.**
- **NÓI:** "Cả hai bài qua bốn trên bốn test. Bài của sinh viên 1 là số … , của
  sinh viên 2 là số … . Sinh viên chưa thấy kết quả ràng buộc vì trợ giảng chưa
  duyệt."

### 2:30 · Bước 2 · Khiếu nại sớm

**LÀM:** SV2, mở trang lab:

```text
https://two026-awad-pa02.onrender.com/student/labs/LAB
```

Tab **Bài nộp** bên trái → mở **Khiếu nại theo mã bài nộp**. Mã bài đã điền sẵn.
*Ràng buộc*: ``Do not call `std::sort`.``

**DÁN** ô *Giải thích*:

```text
Em muốn khiếu nại trước khi công bố điểm.
```

- **LÀM:** **Gửi khiếu nại**.
- **THẤY:** Lỗi 409, `lab-not-published · Lab chưa công bố điểm.`
- **NÓI:** "Điểm chưa công bố nên hệ thống từ chối với mã 409,
  lab-not-published, và không tạo đơn."

### 3:00 · Bước 3 · TA duyệt

**LÀM:** cửa sổ TA, mở tab **Tất cả verdict** để thấy đủ 4 dòng:

```text
https://two026-awad-pa02.onrender.com/ta/labs/LAB/review?tab=all
```

Điền từng dòng rồi bấm **Lưu** ngay ở dòng đó:

| Bài | Ràng buộc | Chọn | Ô bằng chứng | Ô lý do |
|---|---|---|---|---|
| SV2 | std::sort | **violation** | `10\|std::sort(a.begin(), a.end());` | `Dòng 10 gọi std::sort.` |
| SV2 | ổn định | **violation** | `10\|std::sort(a.begin(), a.end());` | `std::sort không bảo đảm ổn định.` |
| SV1 | std::sort | pass | để trống | `Không gọi std::sort.` |
| SV1 | ổn định | pass | để trống | `Merge sort tự viết, giữ thứ tự phần tử bằng nhau.` |

Bản để dán (trong bảng, dấu `\|` nghĩa là `|`):

```text
10|std::sort(a.begin(), a.end());
```

> **Chú ý:** ô chọn mặc định là `pass`. Phải đổi sang `violation` ở hai dòng của
> SV2. Đã lưu thì trang không còn form để sửa. Sau mỗi lần **Lưu**, trang quay về
> tab *Review queue*, bấm lại **Tất cả verdict**.

- **NÓI:** "Hàng chờ gồm mọi vi phạm, mọi trường hợp chưa chắc chắn và mẫu ngẫu
  nhiên 10% kết quả đạt. Model chỉ đề xuất, trợ giảng mới quyết định. Bài của
  sinh viên 2 gọi std::sort ở dòng 10, em xác nhận vi phạm. std::sort không bảo
  đảm ổn định, nên em xác nhận cả khoản thứ hai. Bài của sinh viên 1 là merge
  sort tự viết, em xác nhận đạt."
- **THẤY:** *Chờ TA duyệt* đổi thành **Sẵn sàng công bố**.

**LÀM:** nếu chưa tới hạn thì chờ ở đây.

- **NÓI:** "Đã duyệt xong nhưng chưa tới hạn nộp, hệ thống chưa cho công bố. Em
  chờ tới hạn."

**LÀM:** đồng hồ đã qua hạn → **Công bố kết quả**.

- **THẤY:** nhãn **Đã công bố (thời điểm)**. Nút công bố biến mất.
- **NÓI:** "Đã qua hạn, em công bố kết quả. Thời điểm công bố được ghi lại."

### 6:00 · Bước 4 · Hai sinh viên xem điểm

**LÀM:** SV1 mở đường dẫn thứ nhất, SV2 mở đường dẫn thứ hai. Trang mở ra là điểm
mới, sau đó chỉ cần bấm **Cập nhật điểm và phản hồi**.

```text
https://two026-awad-pa02.onrender.com/student/submissions/BAI1
```

```text
https://two026-awad-pa02.onrender.com/student/submissions/BAI2
```

- **THẤY:** SV1 **10 / 10**. SV2 *Tổng trừ* **7**, điểm **3 / 10**.
- **NÓI:** "Sinh viên 1 được 10 trên 10. Sinh viên 2 bị trừ 3 và 4, còn 3 trên 10,
  mỗi khoản có bằng chứng và lý do."

### 6:40 · Bước 5a · Khiếu nại bị bác

**LÀM:** SV2 → phần **Khiếu nại và phản hồi** → khung ``Do not call `std::sort`.``

**DÁN**:

```text
Em chỉ dùng hàm có sẵn của thư viện chuẩn, mong thầy cô xem lại.
```

**LÀM:** **Gửi khiếu nại**. Cửa sổ TA, mở bài của SV2:

```text
https://two026-awad-pa02.onrender.com/ta/submissions/BAI2?tab=all
```

**DÁN** ô *Lý do*:

```text
Dòng 10 gọi std::sort, đề bài cấm hàm này. Giữ nguyên khoản trừ.
```

- **LÀM:** **Bác đơn**. SV2 → **Cập nhật điểm và phản hồi**.
- **THẤY:** **Đã bác · 3 → 3 điểm** kèm lý do.
- **NÓI:** "Sinh viên 2 khiếu nại khoản 3 điểm. Trợ giảng thấy dòng 10 gọi
  std::sort nên bác đơn. Sinh viên đọc được lý do, điểm vẫn là 3."

**LÀM:** SV2, mở trang lab:

```text
https://two026-awad-pa02.onrender.com/student/labs/LAB
```

Tab **Bài nộp** → **Khiếu nại theo mã bài nộp** →
chọn lại ``Do not call `std::sort`.``

**DÁN**:

```text
Em muốn khiếu nại lại khoản này.
```

- **LÀM:** **Gửi khiếu nại**.
- **THẤY:** Lỗi 409, `appeal-exists · Đã gửi khiếu nại cho khoản trừ này.`
- **NÓI:** "Mỗi khoản chỉ được khiếu nại một lần, nên gửi lại bị từ chối."

### 7:40 · Bước 5b · Khiếu nại được chấp nhận

**LÀM:** SV2, mở lại bài của mình:

```text
https://two026-awad-pa02.onrender.com/student/submissions/BAI2
```

Khung *Dùng thuật toán sắp xếp ổn định.*

**DÁN**:

```text
Bài chỉ sắp xếp số nguyên. Hai số bằng nhau thì giống hệt nhau nên thứ tự giữa chúng không ảnh hưởng kết quả.
```

**LÀM:** **Gửi khiếu nại**. TA, mở lại bài của SV2, tới đơn mới:

```text
https://two026-awad-pa02.onrender.com/ta/submissions/BAI2?tab=all
```

**DÁN** ô *Lý do*:

```text
Đồng ý. Với số nguyên thuần, tính ổn định không làm thay đổi kết quả. Gỡ khoản trừ.
```

- **LÀM:** **Chấp nhận**. SV2 → **Cập nhật điểm và phản hồi**.
- **THẤY:** **Đã chấp nhận · 3 → 7 điểm**, điểm **7 / 10**.
- **NÓI:** "Với khoản 4 điểm, sinh viên giải thích rằng bài chỉ có số nguyên nên
  tính ổn định không ảnh hưởng kết quả. Trợ giảng chấp nhận, điểm tăng từ 3 lên
  7. Lịch sử lưu người quyết định, thời gian, lý do và điểm trước, sau."

### 8:40 · Bước 6 · Khiếu nại bài của người khác

**LÀM:** SV1, mở trang lab:

```text
https://two026-awad-pa02.onrender.com/student/labs/LAB
```

Tab **Bài nộp** → **Khiếu nại theo mã bài nộp**. Xóa mã
có sẵn, gõ **mã bài của SV2**. *Ràng buộc*: ``Do not call `std::sort`.``

**DÁN**:

```text
Em thử khiếu nại bài của bạn khác.
```

- **LÀM:** **Gửi khiếu nại**. Sau đó TA mở trang review:

```text
https://two026-awad-pa02.onrender.com/ta/labs/LAB/review
```

- **THẤY:** Lỗi 403, `forbidden · Bạn không có quyền xử lý bài nộp này.` Danh sách
  của TA vẫn chỉ có hai đơn.
- **NÓI:** "Sinh viên 1 thử khiếu nại bài của sinh viên 2. Hệ thống trả 403
  forbidden, và phía trợ giảng không có đơn mới."

### 9:20 · Kết

- **NÓI:** "Vậy là đủ sáu bước trên bản công khai. Em cảm ơn thầy cô đã theo dõi."

### Nếu màn hình khác kịch bản

| Tình huống | Xử lý |
|---|---|
| Khoản ổn định của SV2 hiện `unsure` hoặc `pass` | Vẫn làm theo bảng ở bước 3. Nói thêm: "Đề xuất của model khác với kết luận của em, và trợ giảng là người quyết định." |
| Bấm công bố báo "Chưa hết hạn nộp bài" | Quay lại trang trước, chờ thêm 1 phút, bấm lại |
| Bài đứng ở `queued` quá 1 phút | Dừng quay, nhờ Tùng kiểm worker |
| Lỡ lưu `pass` cho SV2 | Dừng, quay lại từ đầu với lab mới |
| Gần 10 phút | Rút ngắn lời nói. Không bỏ lần gửi lại khoản 3, vì đó là một phần của bước 5 |

## Sau khi quay

1. Tải lên YouTube (Unlisted) hoặc Google Drive (Anyone with the link). Mở link
   bằng cửa sổ ẩn danh để kiểm quyền xem.
2. Gửi Tín link và SHA đã quay. Ghi link vào [PA5.md](../PA5.md) ở đoạn
   **Video nghiệm thu**.
