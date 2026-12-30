# PA#4 — LeeTKOB

Nhóm: Phan Trung Tín (23120372), Nguyễn Sơn Tùng (23120399), Minh Tuệ (23120398).

Repo: <https://github.com/tinphan247/2026-AWAD-PA02>

> Mọi mục dưới đây có bằng chứng trong repo; chỗ chưa có bằng chứng thì ghi rõ
> là chưa có.

## Guardrails (tiêu chí 3)

Năm guardrail nằm trong `src/model/judge.js` (hàm `judgeConstraint`, dùng chung
cho worker và `bin/check.mjs`) và `src/domain/scoring.js`. Khi một guardrail
chặn, cặp (bài nộp, constraint) thành `unsure` kèm lý do để TA quyết định; không
guardrail nào tự đưa ra `pass` hay `violation`. Mỗi guardrail là **một commit**
chứa cả test và code, test dùng model giả nên không gọi mạng.

| # | Guardrail | Khi chặn | Test (số test) | Commit |
|---|---|---|---|---|
| 1 | Schema | Reply của model phải là đúng một tài liệu JSON hợp lệ. Code fence markdown, chữ trước hoặc sau JSON, nhiều verdict hoặc nhiều JSON trong một reply, verdict lạ, thiếu hoặc sai kiểu trường → `unsure` (`schema_invalid`) | `test/unit/guardrail-schema.test.js` (9) | `cfbdf52` |
| 2 | Evidence | Mọi dòng evidence phải có trong code model được xem. Dòng chỉ là comment (rỗng sau khi ẩn danh) bị loại → `unsure` (`evidence_mismatch`); dòng code thật nằm sau comment vẫn được nhận và trả đúng text và số dòng gốc | `test/unit/guardrail-evidence.test.js` (9) | `f8bbdf0` |
| 3 | Timeout | `judgeConstraint` tự đặt hạn chót cho lời gọi model. Client bỏ qua `timeoutMs` hoặc treo vẫn không làm kẹt worker → `unsure` (`timeout`) | `test/unit/guardrail-timeout.test.js` (7) | `92752be` |
| 4 | Cost cap mỗi lab | Chỉ khi chi phí đã tiêu **nhỏ hơn hẳn** trần thì mới gọi model; trần hoặc chi phí không phải số (NaN), trần 0 hoặc âm đều không gọi → `unsure` (`cost_cap`) | `test/unit/guardrail-cost-cap.test.js` (10, gồm hai test chạy cả pipeline) | `0340779` |
| 5 | Model không đổi điểm | Điểm trừ chỉ đến từ constraint mà TA quyết `violation` (`totalDeduction()`); verdict của model chỉ vào hàng chờ TA | `test/unit/guardrail-no-model-marks.test.js` (7) | `03f3e4f` |

Chi tiết từng guardrail:

1. **Schema.** Trước PA#4, `parseModelJson` gỡ code fence nên reply có fence vẫn
   được nhận; nay không còn gỡ. Hai test cũ trong `test/unit/model-judge.test.js`
   từng coi reply có fence là hợp lệ nên đã được sửa (xem mục "Quyết định review"
   trong `AI-LOG.md`): test log lời gọi đổi sang reply JSON trần với assertion giữ
   nguyên; test `parseModelJson` bỏ khẳng định "fence được nhận" (điều ngược lại
   nay được khẳng định trong `guardrail-schema.test.js`). Không test nào bị xóa.
   Mỗi lời gọi chỉ hỏi một constraint, nên "thiếu hoặc trùng constraint" được kiểm
   bằng cách từ chối reply chứa nhiều verdict.
2. **Evidence.** Việc kiểm evidence đã có từ PA#3; PA#4 thêm kiểm dòng comment. Comment
   bị xóa khỏi code trước khi gửi model nhưng số dòng giữ nguyên, nên model không
   thể thấy nội dung của dòng comment; trích dẫn dòng đó nghĩa là evidence không
   đọc từ code được cho.
3. **Timeout.** Trước PA#4, hạn chót chỉ dựa vào việc client tôn trọng `timeoutMs`.
   Nay `withDeadline` tự đặt hạn chót; `callGemini` cũng báo request bị hủy là
   `TIMEOUT`. Mặc định là 20 giây (`MODEL_TIMEOUT_MS`); worker trên deployment đặt
   `MODEL_TIMEOUT_MS=30000` (xem `PA3.md`).
4. **Cost cap.** Cost cap đã có từ PA#3 nhưng so sánh `spent >= cap` cho kết quả sai
   khi một vế là NaN nên model vẫn được gọi; nay so sánh theo kiểu fail closed.
   Chi phí là **giá niêm yết** (free tier thực tế tính 0 đồng); model không có
   trong bảng giá dùng giá mặc định của `gemini-2.5-flash` nên chi phí không bao
   giờ bằng 0. Cap tính theo lab trong đường worker; `bin/check.mjs` (chạy dataset)
   đặt cap vô hạn. Lý do `cost_cap` được lưu vào hàng verdict (test pipeline kiểm
   điều này) và trang review của TA hiển thị `unsure: <lý do>`; chúng tôi chưa có
   test HTML riêng cho riêng lý do này.
5. **Model không đổi điểm.** `totalDeduction()` là hàm thuần: mỗi constraint tính
   một lần, chỉ khi TA quyết `violation`, tổng không dưới 0, khoản trừ sai (âm,
   NaN) bị bỏ. Test còn kiểm: trường `score` hoặc `deduction` trong reply của
   model không vào kết quả (`JudgeResult` chỉ có `verdict`, `evidence`,
   `decidedBy`, `unsureReason`, `call`) và prompt gửi model không chứa mức trừ của
   constraint. Việc hiển thị điểm cho sinh viên thuộc phần human gate (tiêu chí 4).

### Bằng chứng: gỡ guardrail thì test đỏ

Mỗi guardrail được thử bằng cách phá nó rồi chạy file test của nó (kết quả đo
ngày 2026-12-01; code được khôi phục sau mỗi lần thử):

| # | Cách phá | Kết quả |
|---|---|---|
| 1 | `parseModelJson` gỡ code fence như trước | 2 test đỏ, 7 xanh |
| 2 | Bỏ dòng loại evidence rỗng sau khi ẩn danh | 3 test đỏ, 6 xanh |
| 3 | `withDeadline` không đặt hạn chót | chạy test không kết thúc đúng cách (client giả treo mãi), runner báo file test là thất bại |
| 4 | Bỏ hẳn điều kiện cost cap | 8 test đỏ, 2 xanh |
| 5 | `totalDeduction` đếm theo `verdict` của model thay vì quyết định của TA | 3 test đỏ, 4 xanh |

Với guardrail 4, hai test chạy cả pipeline khóa hành vi đã đúng từ trước nên xanh cả
trước và sau khi sửa; các test ở mức `judgeConstraint` đỏ khi gỡ điều kiện (và hai
trường hợp NaN đỏ trên code cũ). Với guardrail 3, client giả không bao giờ trả lời nên
không có con số "đỏ/xanh" gọn: khi không có hạn chót, bài test không kết thúc.

Tự tái hiện: phá đoạn code tương ứng trong `src/model/judge.js` hoặc
`src/domain/scoring.js`, rồi `node --test test/unit/guardrail-<tên>.test.js`.

### Chạy test

`npm test` chạy 344 test: 332 đạt, 0 lỗi, 12 bị bỏ qua (đo trên `main` sau khi
merge #31 và #33). 12 test bị bỏ qua là các test tấn công sandbox cần Docker;
chúng chạy bằng `npm run test:sandbox` (job CI `sandbox`). `npm test` không cần
mạng, Docker hay database; đo ngày 2026-12-02 mất khoảng 56 giây.

## Eval gate trong CI & Deployment (tiêu chí 1 — phần hạ tầng)

- **CI (`eval`, [PR #30](https://github.com/tinphan247/2026-AWAD-PA02/pull/30),
  merged as `e3b41ea`):** Job `eval` trong [`.github/workflows/ci.yml`](.github/workflows/ci.yml)
  chạy `node bin/check.mjs --dataset leetkob-eval --out ...` với `GEMINI_API_KEY`
  trong GitHub Secrets, sau đó chạy `node leetkob-eval/eval.mjs` (exit ≠ 0 là
  fail), kèm bước `Verify dev-set integrity` kiểm tra SHA-256 theo
  `leetkob-eval.sha256`, trigger tag `pa4`, và file [`.github/CODEOWNERS`](.github/CODEOWNERS).
- **Xử lý PR từ fork:** PR #30 ban đầu skip job `eval` với PR từ fork, nhưng
  GitHub tính job bị skip là "Success" nên required check không chặn được.
  [PR #40](https://github.com/tinphan247/2026-AWAD-PA02/pull/40) đã bỏ điều kiện
  đó. Hiện job luôn chạy. PR từ fork không nhận secret, nên nếu có đổi code thì
  bước kiểm tra key fail và required check chặn PR. Code owner review, đẩy nhánh
  vào repo này rồi mở lại PR để chạy `eval`. PR chỉ đổi tài liệu không gọi model
  nên không cần key.
- **Model host (held-out run phải tới được):** `generativelanguage.googleapis.com` (`src/model/gemini.js`); model `gemini-3.1-flash-lite`.
- **Model & nơi chạy:** `gemini-3.1-flash-lite` (Google AI Studio, free tier).
  Web chạy trên **Render** (<https://two026-awad-pa02.onrender.com/>), worker chạy
  trong **Docker** trên **Azure VM** (`leetkob-worker`, Japan East), database là
  **Neon Postgres**.
- **Giờ deploy bản PA#4:** [CHỜ: kiểm tra live sau khi Render redeploy commit mới nhất].
- **Link CI của tag `pa4`:** [CHỜ: điền URL run trên tag `pa4` sau khi push tag].

### Gate đỏ rồi bị chặn (bằng chứng)

- **PR bị chặn:** [PR #44](https://github.com/tinphan247/2026-AWAD-PA02/pull/44) (nhánh `tue/gate-red`), commit `2c99740` đổi `MODEL_NAME` mặc định sang `gemini-2.5-flash`. Model này đã ngừng phục vụ, nên mọi cặp semantic trả về HTTP 404 và thành `unsure`; run [46898816367](https://github.com/tinphan247/2026-AWAD-PA02/actions/runs/46898816367) đỏ ở job `eval` và required check `eval` chặn PR (`mergeable_state: blocked`). PR không được merge.
- **Commit sửa:** `3428fad` khôi phục `gemini-3.1-flash-lite`. Run trên nhánh sau khi merge main vào (`6b007b2`), gồm cả commit sửa: [run 46899973603](https://github.com/tinphan247/2026-AWAD-PA02/actions/runs/46899973603), job `eval` xanh, `ci` và `sandbox` xanh. Run ngay trên `3428fad` bị huỷ do trùng concurrency, không tính là kết quả.
- **Lưu ý:** đây là thử nghiệm có chủ đích để chứng minh gate, không phải lỗi phát sinh tự nhiên.

### Ba lần chạy lặp (dev set)

Số liệu của các lần đã chạy trên cùng commit (không gộp các lần khác commit):

| Commit | Lần | Recall | Unsure | Ghi chú |
|---|---|---:|---:|---|
| `fedbbfa` (PR #40) | 1 | 43,2% (16/37) | 43,1% | 44 `model_error` |
| `fedbbfa` (PR #40) | 2 | 89,2% (33/37) | 3,9% | 4 cặp vi phạm thành `unsure` do `model_error`; 40 cặp đổi verdict so với lần 1 |
| `07c7b61` (PR #39) | 1 | 54,1% (20/37) | 29,4% | 30 `model_error` |
| `07c7b61` (PR #39) | 3 | 94,6% (35/37) | 2,0% | 2 `model_error`; lần 2 bị huỷ, không tính |

Wrongful deduction = 0 trong mọi lần chạy hoàn chỉnh. Chúng tôi **chưa có đủ ba lần hoàn chỉnh trên một commit**; lần thứ ba trên commit của tag là [CHỜ, nếu kịp]. Nguyên nhân biến động được cho là do `model_error` (HTTP 429/503 từ model free-tier, đã thấy trong log); chúng tôi chưa xác minh đầy đủ vì log cũ không ghi mã lỗi. Các lần chạy trùng nhau dùng chung key nên làm tăng lỗi.

### Chi phí một lần CI và một lab (tiêu chí 1)

Tính từ `costUsd` trong `calls.jsonl`, theo giá list của `gemini-3.1-flash-lite`
(USD 0.25 / 1.50 cho mỗi triệu token input / output,
[`src/model/cost.js`](src/model/cost.js)). Key hiện dùng free tier, nên hóa đơn
thật là **USD 0**.

| Đo trên | Lời gọi | Token in / out | Chi phí (giá list) |
|---|---:|---:|---:|
| Dev set `leetkob-eval/` (102 cặp, 47 semantic) | 46 | 42 885 / 4 198 | USD 0.0170 |
| Case riêng `leetkob-eval-extra/` | 21 | 20 057 / 1 902 | USD 0.0079 |
| **Một lần CI (dev + case riêng)** | 67 | | **≈ USD 0.025** |

- Số liệu lấy từ một lần chạy model thật ở máy local với prompt vòng 2 (#38).
  Run này chưa được commit. Sẽ thay bằng số của 3 lần chạy CI
  (`runs/pa4-1..3/`) khi có.
- **Một lab 80 bài:** trung bình khoảng USD 0.00037 mỗi lời gọi, mỗi constraint
  semantic của một bài là một lời gọi. Lab có 1 constraint semantic (như
  `sort-merge`) tốn khoảng 80 × 0.00037 ≈ **USD 0.03**; lab có 2 (như
  `dynamic-array`) tốn khoảng **USD 0.06**. Constraint ban-list do luật cứng
  quyết nên không tốn lời gọi model.

### PR bị gate `eval` chặn (tiêu chí 1)

[PR #44](https://github.com/tinphan247/2026-AWAD-PA02/pull/44) làm checker tệ
đi thật và bị chặn. Không merge PR này, nó chỉ để làm bằng chứng.

| Commit | Thay đổi | Run `eval` | Kết quả |
|---|---|---|---|
| `2c99740` | `MODEL_NAME` mặc định trong `bin/check.mjs` đổi về `gemini-2.5-flash`, model mà key không gọi được | [46898816367](https://github.com/tinphan247/2026-AWAD-PA02/actions/runs/46898816367) | **FAIL**: 47 `model_error`, recall 40.5% (15/37), unsure 46.1%, 0 phạt oan. `eval` là required check nên PR không merge được |
| `3428fad` (+ merge `main`, `6b007b2`) | Khôi phục mặc định `gemini-3.1-flash-lite` | [46899973603](https://github.com/tinphan247/2026-AWAD-PA02/actions/runs/46899973603) | **PASS**: 0 phạt oan, recall 100% (37/37), unsure 0% |

- Đây là rủi ro đã ghi trong `PA4_PLAN.md` mục 7. Không có test offline nào
  kiểm model mặc định, nên chỉ `eval` chạy model thật mới bắt được.
- Không dùng cách bỏ một quy tắc prompt (đề xuất trong
  `docs/pa4-tue/phase4_step.md`), vì mỗi quy tắc đều có test trong
  `test/unit/model-prompt-rules.test.js`. Bỏ quy tắc thì `ci` đỏ trước, và
  muốn cho qua phải sửa test, việc `AGENTS.md` cấm.
- Không đổi test, nhãn, ngưỡng hay `leetkob-eval/`.

### Các lần chạy lặp với model thật (tiêu chí 1)

Bốn lần chạy model thật với cùng prompt và cùng logic checker đều PASS trên
dev set (102 cặp):

| Lần chạy | Commit | Phạt oan | Recall | Unsure |
|---|---|---:|---:|---:|
| CI [46892903296](https://github.com/tinphan247/2026-AWAD-PA02/actions/runs/46892903296) (#40) | `84cd3b3` | 0 | 100% (37/37) | 0% |
| CI [46896304244](https://github.com/tinphan247/2026-AWAD-PA02/actions/runs/46896304244) (#42) | `847c8f9` | 0 | 100% (37/37) | 0% |
| CI [46899973603](https://github.com/tinphan247/2026-AWAD-PA02/actions/runs/46899973603) (#44, commit sửa) | `6b007b2` | 0 | 100% (37/37) | 0% |
| `Dockerfile.checker` + `marking.env`, máy local | `4c31886` | 0 | 100% (37/37) | 0% |

**Chưa đạt đúng yêu cầu "3 lần chạy trên cùng một commit".** Lúc 21:24 ngày
2026-12-02, nhóm chạy 3 container `Dockerfile.checker` song song trên `main`
`2c356ca`, mỗi container một key. Không lần nào chạy xong: API trả 503 ("This
model is currently experiencing high demand") cho 2 key và 429 (hết quota) cho
key thứ 3, nên sau 7 phút chỉ có 0 đến 3 lời gọi thành công mỗi lần. 4 lần
chạy ở bảng trên nằm trên các commit khác nhau. Giữa 3 commit CI và `main`,
`src/model/`, `src/checker/` và `bin/` không đổi. Commit `4c31886` chỉ khác ở
số lần thử lại khi lỗi (3 thay vì 6) và dòng log lỗi; prompt và cách chấm như
nhau.

## Chạy thử held-out như máy giảng viên (tiêu chí 2)

Image build từ `main` tại `4c31886` (`docker build -f Dockerfile.checker -t leetkob-checker .`),
chạy ở máy Windows 11 của Tuệ lúc 20:43 ngày 2026-12-02, với `marking.env` đặt
ở thư mục gốc repo:

```bash
docker run --rm --env-file marking.env \
  -v "$PWD/leetkob-eval:/data:ro" -v "$PWD/runs/out:/out" \
  leetkob-checker --dataset /data --out /out/predictions.jsonl
node leetkob-eval/eval.mjs --data leetkob-eval --predictions runs/out/predictions.jsonl
```

| Lần chạy | Thời gian | Phạt oan | Recall | Unsure | Lời gọi / chi phí |
|---|---:|---:|---:|---:|---:|
| Có model (`gemini-3.1-flash-lite`), dev set 102 cặp | 4 phút 5 giây | 0 | 100% (37/37) | 0% (0/102) | 47 / USD 0.017 |
| `MODEL_OFF=1 --network none`, dev set | 2,7 giây | 0 | 40.5% (15/37) | 46.1% (47 `model_off`) | 0 |

- `eval.mjs` in **PASS** cho lần chạy có model. Đây chỉ là một lần chạy trên dev
  set: model cho kết quả khác nhau giữa các lần, và held-out thật chưa biết.
- **Ước lượng cho held-out:** khoảng 5,2 giây mỗi lời gọi (mặc định một lời
  gọi mới mỗi 4 giây, 6 cặp chạy song song). Với hạn tổng 25 phút trong
  `bin/check.mjs`, checker gọi được khoảng 290 cặp semantic. Cặp nào chưa kịp
  thì ghi `unsure` với lý do `deadline`, output vẫn đủ dòng và đúng định dạng.
- **`marking.env`** chỉ có `GEMINI_API_KEY` và `MODEL_NAME=gemini-3.1-flash-lite`.
  File nằm trong `.gitignore` (`git check-ignore marking.env`), không nằm trong
  zip và được gửi riêng cạnh file zip.
- Đã kiểm `calls.jsonl` của lần chạy này: 47/47 prompt không có comment trong
  code, không có MSSV hay email, không có key.

## Human gate (tiêu chí 4)

- **Publish (`POST /ta/labs/:id/publish`):** Theo **FAQ-12**, mỗi lab chỉ Publish
  một lần, sau hạn nộp (`deadline_at`) và khi mọi bài nộp được tính đã chấm xong
  và mọi mục trong hàng chờ TA đều đã có `taDecision`. Publish lại giữ nguyên
  `published_at` (idempotent), không có unpublish. Sinh viên (`403`), TA lớp khác
  (`403`), gọi trước hạn (`400`), hoặc gọi khi còn bài chưa chấm / mục chưa quyết
  (`409`) đều bị từ chối.
- **Hạn nộp (`deadline_at`):** Form tạo lab có trường `deadline` hiểu theo giờ
  Việt Nam (`+07:00`) trước khi lưu UTC (mặc định `+24h` nếu để trống). Nộp bài
  sau hạn bị từ chối `403`.
- **Mức trừ sau Publish:** Trang chi tiết bài nộp của sinh viên dùng
  `totalDeduction()` ([`src/domain/scoring.js`](src/domain/scoring.js)) chỉ tính
  theo `taDecision === 'violation'` (FAQ-11, mỗi constraint một lần, điểm tối
  thiểu 0). Theo **FAQ-08**, trước Publish sinh viên chỉ thấy kết quả test; sau
  Publish thấy constraint, mức trừ, evidence, lý do, và **không bao giờ** thấy
  `unsure` hay thông tin lấy mẫu 10%.
- **Bằng chứng test offline:** [`test/web/human-gate.test.js`](test/web/human-gate.test.js)
  (4 test: `datetime-local` `+07:00` và chặn nộp trễ; Publish với đủ 3 vai;
  điều kiện deadline/queue/idempotent; ẩn verdict trước Publish và chỉ trừ theo
  TA sau Publish).

### Where we stop it

| Điểm chặn | Cơ chế chặn | Nơi cài đặt |
|---|---|---|
| Sinh viên / TA lớp khác gọi Publish | Kiểm tra vai trò `/ta/*` và `canAccessLab(user, lab)` → `403` | [`src/web/routes.js`](src/web/routes.js) |
| Publish trước hạn nộp | `now < deadlineAt` → `400` | [`src/web/routes.js`](src/web/routes.js) |
| Publish khi còn bài chưa chấm hoặc mục chưa review | Kiểm tra `status !== 'judged'` và `selectReviewQueue(allVerdicts)` có `taDecision === null` → `409` | [`src/web/routes.js`](src/web/routes.js) |
| Nộp bài sau hạn hoặc sau Publish | Kiểm tra `now > deadlineAt` → `403` | [`src/web/routes.js`](src/web/routes.js) |
| Verdict `unsure` / điểm model lọt tới sinh viên | Trước Publish ẩn toàn bộ bảng verdict; sau Publish chỉ render `taDecision` và `totalDeduction()` | [`src/web/routes.js`](src/web/routes.js), [`src/domain/scoring.js`](src/domain/scoring.js) |
| Lấy mẫu kiểm tra 10% `pass` | `selectReviewQueue(verdicts, { seed: lab.sampleSeed })` lấy mọi `violation`/`unsure` cộng `ceil(10%)` số `pass`, chọn bằng seed riêng của từng lab do server sinh ra; thiếu seed thì báo lỗi (fail closed) | [`src/domain/review.js`](src/domain/review.js), [`db/migrations/003_lab_sample_seed.sql`](db/migrations/003_lab_sample_seed.sql) |

### Mẫu 10% `pass` có seed phía server (FAQ-10)

- **Seed:** sinh bằng `crypto.randomInt(0, 2^31)` khi tạo lab
  (`newSampleSeed()` trong [`src/domain/labs.js`](src/domain/labs.js)) và lưu ở
  cột `labs.sample_seed` (migration 003). Migration này cũng gán seed ngẫu
  nhiên cho các lab cũ. Không form hay API nào nhận seed từ client, và không
  trang nào hiển thị seed, nên sinh viên không biết bài nào bị lấy mẫu (FAQ-08).
- **Cách chọn:** mỗi `pass` được xếp hạng theo `sha256("<seed>:<verdict id>")`,
  rồi lấy `ceil(10%)` cặp đầu. Cùng seed thì luôn ra cùng mẫu, nên mẫu không
  đổi giữa các request và kiểm tra lại được. Đổi seed thì đổi mẫu.
- **Khi nào mẫu ổn định:** mẫu được tính trên mọi verdict hiện có của lab. Trước
  hạn nộp, mỗi bài nộp mới làm đổi số `pass`, nên mẫu có thể đổi theo. Publish
  chỉ mở sau hạn và khi mọi bài đã chấm xong (FAQ-12), nên từ lúc có thể Publish
  thì mẫu đã cố định, và Publish kiểm tra đúng tập mẫu mà TA thấy.
- **Test (offline):** [`test/unit/review-sample.test.js`](test/unit/review-sample.test.js):
  làm tròn lên (11→2, 10→1, 1→1, 0→0), mọi `violation`/`unsure` luôn có trong
  hàng chờ với mọi seed, cùng seed thì cùng mẫu, 50 seed cho ít nhất 2 mẫu khác
  nhau, đảo thứ tự đầu vào không đổi mẫu, thiếu seed thì báo lỗi.
  [`test/web/lab-sample-seed.test.js`](test/web/lab-sample-seed.test.js): cả
  store in-memory và store Postgres đều sinh và đọc lại đúng seed của từng lab.

### Cách thử một lần Publish thành công (dành cho giảng viên)

1. Đăng nhập tại <https://two026-awad-pa02.onrender.com/> bằng `ta1-token`.
2. Vào `/ta/labs/new`, tạo lab với ô **Hạn nộp** đặt cách hiện tại khoảng **2–3 phút**
   (giờ Việt Nam UTC+7).
3. Mở tab khác đăng nhập `sv1-token`, nộp một bài C++ trước hạn.
4. Chờ qua hạn nộp (2–3 phút) và chờ worker chấm xong (`judged`), vào
   `/ta/labs/<id>/review` quyết định hết các mục trong *Review queue*.
5. Bấm **Công bố kết quả** (`POST /ta/labs/<id>/publish`): trạng thái chuyển sang
   `Đã công bố`, và trang bài nộp của `sv1-token` hiển thị mức trừ theo quyết
   định của TA.
