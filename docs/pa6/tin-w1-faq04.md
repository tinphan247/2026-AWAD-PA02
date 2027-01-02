# PA6 W1 · Một thay đổi thật từ brief đến review

**Ca trình bày.** Tín dùng thay đổi FAQ-04 của PA5 tại [`c574551`](https://github.com/tinphan247/2026-AWAD-PA02/commit/c5745510e275c2dda4812bfc09fe1ddf986e6cef). Worker production bỏ soát ràng buộc với verdict khác `AC`, web hiển thị điểm constraint là 0 sau Publish, và luồng chẩn đoán cũ vẫn giữ hành vi CE. PR triển khai là [#64](https://github.com/tinphan247/2026-AWAD-PA02/pull/64).

## W1.1 · Brief và phạm vi được duyệt

Trong cuộc trao đổi ngày 12/12, Tín trả lời câu hỏi về xung đột giữa FAQ-04 và test CE cũ bằng lựa chọn sau.

> Giữ test cũ, áp dụng FAQ-04 trên luồng production và web, thêm test mới

- **Mục tiêu.** Bài không AC nhận 0 điểm constraint và không chạy hard rule hoặc model trên worker production. Giữ verdict tổng và các kết quả test mà sandbox trả về.
- **Phạm vi.** T1 đã chỉ ra pipeline, worker, hai web store và đường hiển thị điểm. Lượt duyệt giới hạn theo luồng production và web, đồng thời yêu cầu giữ test CE cho caller chẩn đoán. Hai nguồn ghi phạm vi theo thành phần và hành vi. Danh sách bảy file ở dưới lấy từ diff thực tế.
- **Nghiệm thu.** Test mới xác nhận `WA`, `CE`, `TLE`, `MLE`, `RE` đều trả danh sách verdict ràng buộc rỗng khi bật cổng. Test CE cũ vẫn chạy. Test HTTP đọc bài WA sau Publish và kiểm 0/10 cùng danh sách verdict rỗng.

Nguồn kèm brief gồm [bảng quy tắc FAQ trong spec PA5](https://github.com/tinphan247/2026-AWAD-PA02/blob/2b271a33b0db166781f1e7ee5e02c08d991cfb95/PA5_TIN_SPEC.md#L26), [phạm vi T1](https://github.com/tinphan247/2026-AWAD-PA02/blob/2b271a33b0db166781f1e7ee5e02c08d991cfb95/PA5_TIN_SPEC.md#L39) và [quy tắc giữ kiểm thử hiện có](../../AGENTS.md).

## W1.2 · Commit nền và diff

[`2b271a3`](https://github.com/tinphan247/2026-AWAD-PA02/commit/2b271a33b0db166781f1e7ee5e02c08d991cfb95) là parent trực tiếp của `c574551`. Mở [diff giữa hai SHA](https://github.com/tinphan247/2026-AWAD-PA02/compare/2b271a33b0db166781f1e7ee5e02c08d991cfb95...c5745510e275c2dda4812bfc09fe1ddf986e6cef) để cô lập thay đổi FAQ-04.

```powershell
git diff --stat 2b271a3 c574551
git diff 2b271a3 c574551 -- src/judge/pipeline.js worker/index.js src/web/routes.js
git diff 2b271a3 c574551 -- test/judge/pipeline.test.js test/web/postgres-store.test.js
```

Đọc diff theo ba bước. Pipeline trả sớm khi `acceptedOnly` được bật và verdict khác `AC`. Worker truyền `acceptedOnly: true`. Route trên web dựa vào verdict tổng để hiển thị 0/10 và không đọc verdict ràng buộc của bài không AC. Hai store lọc `listVerdictsForLab`, nên hàng đợi review và Publish chỉ xét bài được tính có verdict `AC` hoặc chưa có verdict tổng. Hai file test thêm assertion mới, giữ nguyên test CE cũ.

## W1.3 · Kiểm thử và kết quả

Ngày 25/12, **3/3 test đạt** khi chạy lại trên mã nguồn tại `c574551` với Node 24. Sandbox và model dùng dữ liệu giả lập. Test web đi qua HTTP và Postgres cục bộ bằng PGlite. Lệnh dưới đây được chạy trong bản trích xuất của commit đó.

```powershell
node --test --test-name-pattern 'compile error a ban-list|PA5 worker skips all rule|a submitted lab is judged' test/judge/pipeline.test.js test/web/postgres-store.test.js
```

Soi phần stub hard rule và model trong test mới. Cả hai sẽ ném lỗi nếu bị gọi. Test cũ chứng minh luồng chẩn đoán vẫn ra kết quả hard rule ở CE. Ca HTTP kiểm điểm WA sau Publish và chỉ báo danh sách verdict rỗng. Mở thêm [CI lịch sử của PR #64 trên head đã tích hợp `d343e9c`](https://github.com/tinphan247/2026-AWAD-PA02/actions/runs/49481315912), nơi cả bốn job đã đạt.

## W1.4 · Quyết định của Tín và review của Tùng

- **Tín chọn giới hạn cổng ở production.** Bật sớm cho worker để tuân FAQ-04 và tránh soát thừa. Giữ `acceptedOnly` mặc định là `false` để caller chẩn đoán vẫn xem được kết quả hard rule khi CE. Việc giữ test cũ là điều kiện của Tín trước khi triển khai.
- **Tùng review `acceptedOnly: true` và approve PR #64.** Review cũng nêu ca biên riêng khi `status === 'error'` và `judgeVerdict === null`. `c574551` chỉ xét verdict khác `AC` khi verdict đã có giá trị. Tài liệu này ghi ca `error` là lưu ý trong review, ngoài những gì diff và ba test trên xác nhận. [Review gốc của Tùng](https://github.com/tinphan247/2026-AWAD-PA02/pull/64#pullrequestreview-6326004378)

## W1.5 · AI log khớp commit

[AI log PA5 gốc tại `c516e7d`](https://github.com/tinphan247/2026-AWAD-PA02/blob/c516e7d/AI-LOG.md#L1995-L2002) đã ghi cùng quyết định giữ luồng CE. Phần [đối chiếu PA6 trong AI log](../../AI-LOG.md#pa6-w1-faq-04-brief-and-review-evidence) nối rõ hai SHA, brief và quyết định giữ tương thích. Đây là ghi chú đối chiếu lập cho PA6, có liên kết về các nguồn PA5.
