# Việc Tuệ cần review lại · PR U1 + U2 (16/12/2026)

Ngày 15/12 Claude Code đã tự chọn phương án cho các điểm dưới đây để PR không bị chặn. Mỗi mục ghi phương án đã chọn, lý do, các phương án khác và cách đổi nếu bạn không đồng ý. Đọc xong thì đánh dấu vào ô.

Tiến độ tổng nằm ở [tue-pa5.md](tue-pa5.md).

## Cần quyết trước khi merge

- [ ] **1. Gộp thay đổi seed vào chung PR với script tải**
  - **Đã chọn:** một PR gồm 3 commit tách riêng. Commit seed lớp tải trong `src/web/store.js` tách khỏi commit `load/`.
  - **Lý do:** test `test/load/load-against-app.test.js` cần 80 tài khoản trong seed. Nếu tách PR, PR `load/` phải chờ PR seed merge trước, mà hạn là ngày mai.
  - **Phương án khác:** tách commit seed thành PR riêng cho Tín. Đúng tinh thần "PR gọn" của AGENTS.md hơn, nhưng chậm hơn một vòng review.
  - **Đổi thế nào:** `git revert` commit seed trên nhánh, rồi cherry-pick commit đó sang một nhánh mới.

- [ ] **2. Người review**
  - **Đã chọn:** yêu cầu Tùng review (người review của Tuệ theo plan) và Tín review (vì commit seed nằm trong vùng code của Tín).
  - **Cần bạn làm:** nhắn Tín xem riêng commit seed.

- [ ] **3. Postgres seed thêm 81 user mỗi lần khởi động**
  - **Đã chọn:** giữ nguyên vòng lặp insert từng user trong `src/web/postgres-store.js`, không sửa file của Tín. Mỗi lần web khởi động sẽ chạy thêm khoảng 160 câu lệnh trong một transaction.
  - **Rủi ro:** trên Neon có thể làm khởi động chậm vài giây. Nếu Render đặt health check ngắn, deploy có thể lỗi.
  - **Phương án khác:** gộp thành một câu `INSERT ... SELECT unnest(...)` cho mỗi bảng. Nhanh hơn, nhưng sửa code của Tín ngay trước hạn.
  - **Cách kiểm tra:** khi Tín deploy, xem log thời gian khởi động. Nếu quá 10 giây thì làm phương án gộp.

## Có thể đổi sau, không chặn merge

- [ ] **4. Fixture có một constraint semantic**
  - **Đã chọn:** lab tải dùng 2 constraint giống lab demo: "Do not call `std::sort`" (trừ 5) và "Dùng thuật toán sắp xếp ổn định" (trừ 3).
  - **Lý do:** constraint thứ hai buộc hệ thống gọi model cho từng bài, đúng với tải thật. Plan yêu cầu sandbox và trần chi phí luôn bật, và báo cáo C4 phải có số bài đến model cùng chi phí.
  - **Hệ quả:** mỗi lần chạy 80 bài có thể tốn tối đa 80 lần gọi model, nằm trong trần chi phí của lab.
  - **Phương án khác:** chỉ giữ constraint `std::sort` để không gọi model. Rẻ hơn, nhưng không đo được nhánh model.
  - **Đổi thế nào:** sửa [load/fixtures/merge-sort/constraints.txt](../../load/fixtures/merge-sort/constraints.txt), hoặc trỏ `LOAD_FIXTURE_DIR` sang một thư mục fixture khác.

- [ ] **5. Thời gian chạy mặc định 14,5 phút**
  - **Đã chọn:** `LOAD_DEADLINE_MS` mặc định là 870000, để báo cáo luôn in ra trước mốc 15 phút của rubric.
  - **Phương án khác:** đặt đúng 15 phút. Khi đó báo cáo có thể ra sau hạn vài giây.

- [ ] **6. Token cho 81 tài khoản tải**
  - **Đã chọn:** `node load/make-tokens.js` sinh token ngẫu nhiên 32 ký tự (base64url). Output ghi vào `load-tokens.json`, file này đã nằm trong `.gitignore`.
  - **Lý do:** `MARKING_ACCOUNTS` yêu cầu token 24–128 ký tự. Alias công khai như `load01-token` không đăng nhập được trên bản deploy.
  - **Cần bạn làm:** chạy script và gửi file cho Tín qua kênh riêng. Không gửi qua chat nhóm hay issue.

- [ ] **7. File bàn giao được commit vào repo**
  - **Đã chọn:** commit `docs/handover/tue-pa5.md` và file này, để Tín và Tùng xem được tiến độ.
  - **Phương án khác:** chỉ giữ ở máy cá nhân. Nếu bạn không muốn chúng nằm trong bản nộp ZIP, xoá trước khi Tín gắn tag `pa5`.

- [ ] **8. PR body có dòng "Generated with Claude Code"**
  - **Đã chọn:** giữ dòng này ở cuối mô tả PR. Commit vẫn không có trailer, đúng quy ước của nhóm.
  - **Đổi thế nào:** sửa mô tả PR trên GitHub. Việc này không ảnh hưởng lịch sử commit.

## Kiểm tra nhanh khi review

```sh
git fetch origin && git checkout tue/pa5-load
npm ci
npm run lint && npm run format:check && npm run typecheck && npm test
docker build -t leetkob-load load
```

Chạy thử trên máy, cần 2 terminal:

```sh
# terminal 1
SEED_DEMO=1 HOST=0.0.0.0 PORT=3999 node src/main.js

# terminal 2
export LOAD_BASE_URL=http://host.docker.internal:3999 LOAD_TA_TOKEN=load-ta-token
export LOAD_ACCOUNTS="$(for i in $(seq -w 1 80); do printf 'load%s,load%s-token;' $i $i; done)"
docker run --rm -e LOAD_BASE_URL -e LOAD_TA_TOKEN -e LOAD_ACCOUNTS leetkob-load > report.json
```

Kết quả mong đợi: `accepted 80/80`, `lost 0`, `duplicates 0`, `sendWindowMs` dưới 10000. Bài ở trạng thái `pending` vì máy local không chạy worker.
