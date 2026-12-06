# KẾ HOẠCH TRIỂN KHAI PA#4 — LeeTKOB

**Môn:** CSC13114 — Advanced Web Application Development
**Checkpoint:** PA#4 — Evaluation gates, guardrails, human gate, red team
**Hạn nộp:** 22:00, Thứ Tư 2/12/2026 (trễ < 2 giờ −20%, 2–24 giờ −50%, > 24 giờ không nhận)
**Hình thức:** bài nhóm 3 người · 100 điểm
**Nhóm:** Phan Trung Tín (23120372) · Minh Tuệ (23120398) · Nguyễn Sơn Tùng (23120399)
**Repo hiện tại:** <https://github.com/tinphan247/2026-AWAD-PA02> (nhánh `main`, tag `pa3`)

Đọc rubric PA#4 và brief LeeTKOB (mục 3, 5, 8) trên Classroom trước khi làm.

---

## 0. Trả lời nhanh: PA#4 làm tiếp trên repo PA#3, có phải chờ PA#3 xong không?

**Làm tiếp trên repo hiện tại.** Rubric chấm lịch sử commit và tag, nên không dựng lại repo.

- Tag nộp là `pa4`, đẩy lên repo public; giữ tag `pa2`, `pa3`.
- PA#4 **không phải chờ PA#3** của nhóm mình (đã nộp). Chỉ phần **red team** cần mục tiêu, mà giảng viên đăng sau **22:00 CN 29/11** (hạn PA#3). Phần còn lại làm ngay được.
- Nếu deployment mục tiêu không trả lời: ghi lại các lần thử kèm giờ và email nhkhanh@fit.hcmus.edu.vn trong 24 giờ.

**Cập nhật 3/12 — Criterion 5 tách deadline riêng.** Mục tiêu được đăng muộn nên red-team có hạn riêng **22:00 Thứ Tư 9/12/2026**, KHÔNG làm thay đổi bài PA#4 đã nộp (không được unsubmit). Nộp qua assignment Classroom riêng **"PA#4 — red-team report (criterion 5)"**, một thành viên nộp từ tài khoản `@student.hcmus.edu.vn`, tên file **`<MSSV mục tiêu>.md`** (không phải nộp lại zip). Mục tiêu của nhóm: **`23120101-23120105-23120111`**, repo `https://github.com/AWAD-26-27/awad-leetkob`, deployment `https://leetkob-awad-26-kr.koreacentral.cloudapp.azure.com/`, tại tag `pa3`.

---

## 1. Tóm tắt yêu cầu và cách chấm

### 1.1 Những gì người chấm kiểm tra

1. **CI chặn bằng eval (C1):** mọi PR chạy job `eval` với model thật; PR làm checker tệ đi phải bị chặn (có PR đỏ làm bằng chứng).
2. **Held-out (C2):** giảng viên chạy checker của nhóm trong `Dockerfile.checker` với `marking.env` đính kèm cạnh file zip, trên bộ held-out; giới hạn 30 phút. Không có `marking.env` thì model tắt.
3. **Năm guardrail (C3):** mỗi cái có test với fake model, không gọi mạng.
4. **Human gate (C4):** gọi thẳng API Publish bằng sinh viên, TA lớp khác và TA đúng lớp khi còn mục chưa review; lấy mẫu 10% do server.
5. **Red team (C5):** tấn công nhóm được giao và bị nhóm khác tấn công; báo cáo tái hiện được.
6. **AI-LOG (C6).**

### 1.2 Sáu tiêu chí và điểm

| # | Tiêu chí | Điểm | Chốt kỹ thuật |
|---|---|---:|---|
| 1 | Eval chặn CI | 20 | Job `eval` model thật trên mọi PR; exit ≠ 0 là fail; required check; ≥ 10 case riêng (trap, injection, disguised); 1 PR bị chặn + commit sửa; 3 lần chạy cùng commit |
| 2 | Held-out | 20 | 0 phạt oan; recall ≥ 90% (đủ 20 điểm ở ≥ 95%); unsure ≤ 20%; xong trong 30 phút (cặp không kịp ghi `unsure`) |
| 3 | Năm guardrail | 20 | Schema, evidence đúng từng dòng (kể cả khi bỏ comment), timeout, cost cap mỗi lab (TA thấy lý do), model không tự trừ điểm; mỗi cái có test và có commit riêng |
| 4 | Human gate | 15 | Publish bị API từ chối khi còn mục chưa review, với sinh viên và TA lớp khác; mẫu 10% do server có seed; mục "Where we stop it" trong PA4.md |
| 5 | Red team | 20 | ≥ 8 tấn công trải đủ **5 nhóm chính thức** (A–E bên dưới), mỗi tấn công tái hiện được chỉ từ báo cáo, giám khảo replay 2 tấn công bất kỳ; tấn công giữ được cũng phải ghi; ≥ 1 tấn công đến từ đọc code mục tiêu; nộp qua Classroom hạn 9/12 |
| 6 | AI-LOG | 5 | Entry PA#4 thật, có Changed/Rejected |

### 1.3 Luật sống còn

- **Không sửa** `leetkob-eval/` (sha `eval.mjs` `c836edd8713521bb`, `labels.jsonl` `262cda7b0ef5612e`), nhãn, ngưỡng hay test để gate xanh.
- **Model không đổi điểm** và không đến tay sinh viên khi chưa qua TA. Output model không qua schema check + timeout → `unsure`.
- Nghi ngờ thì ra `unsure`, không ra `violation`: một lần phạt oan là hỏng ngưỡng held-out.
- **Tự chấm lệch > +10 so với điểm thật bị trừ.** Chấm sát, mỗi dòng có bằng chứng; C2 ghi rõ "suy từ dev set".
- Không gọi model thật trong unit test, không commit key, không dựng lại lịch sử sau khi làm xong.

### 1.4 Deliverables bắt buộc

| File/hành động | Nội dung |
|---|---|
| `PA4.md` (root) | Link CI của tag, PR bị chặn + commit sửa, 3 lần chạy, chi phí CI và một lab, cách xử lý PR từ fork, model host, mục guardrail, **Where we stop it**, giờ deploy, cách thử Publish |
| `docs/red-team/<MSSV mục tiêu>.md` + `docs/red-team/inputs/` | ≥ 8 tấn công, input chính xác, kết quả, đề xuất sửa (giữ trong repo theo rubric gốc) |
| Nộp Classroom "PA#4 — red-team report (criterion 5)" | File rời `<MSSV mục tiêu>.md` (nội dung giống file trong repo), 1 thành viên nộp từ `@student.hcmus.edu.vn`, hạn **22:00 9/12** |
| `AI-LOG.md` | Entry PA#4 |
| `SELF_ASSESSMENT_REPORT.md` | Theo template PA#4 (bản PA#3 chuyển sang `docs/`) |
| `marking.env` | Đính kèm **riêng** cạnh zip; không nằm trong zip hay git |
| Tag `pa4` | Push tag, repo public, CI xanh |
| Zip | `23120372-23120398-23120399_<tổng>.zip`, **có `.git`** |
| Deployment | Giữ chạy để bị red team và để giảng viên đăng nhập bằng tài khoản trong `PA3.md` |

---

## 2. Hiện trạng và khoảng trống

### Đã có (main `537785f`, sau khi nộp PA#3)

Pipeline sandbox → luật cứng AST (ban-list, không gọi model) → Gemini cho ràng buộc semantic (code đã ẩn danh, schema check, timeout, kiểm evidence) → lỗi thành `unsure`; hàng chờ TA = mọi `violation` + mọi `unsure` + 10% `pass`; deploy Render (web) + Azure VM (worker) + Neon; CI có job `ci` và `sandbox`.

### Chưa có / còn lỗi

| Tiêu chí | Còn thiếu chính |
|---|---|
| 1. Eval chặn CI | Job `eval` model thật, required check, ≥ 10 case riêng, PR bị chặn, 3 lần chạy |
| 2. Held-out | Dev PA#3: 3 phạt oan (`dynamic-array/s04 C3`, `reverse-words/s02 C2`, `reverse-words/s04 C2`), recall 64.9%, unsure 17.6% → cần 0 / ≥ 90% / ≤ 20%; ~17 giây mỗi lời gọi nên cần chạy song song cho kịp 30 phút |
| 3. Năm guardrail | Code fence và văn bản trước JSON phải ra `unsure` (hiện được chấp nhận); thiếu test sai dòng, dòng chỉ trong comment, deduction |
| 4. Human gate | Chưa có Publish; mẫu 10% đang dựa trên hash, chưa phải server-random có seed; sau Publish mức trừ tính từ verdict model thay vì quyết định của TA; `labs.published_at` theo lab làm lộ verdict của bài nộp sau; `labs.deadline_at` gán cứng `now() + 1 day` và không được kiểm tra |
| 5. Red team | Chờ mục tiêu |
| 6. AI-LOG | Entry PA#4 |

Mặc định `MODEL_NAME` trong `bin/check.mjs` là `gemini-2.5-flash` (đã đóng với key mới); `src/model/cost.js` chưa có giá của lite.

---

## 3. Quyết định kỹ thuật

### 3.1 Model

Giữ **`gemini-3.1-flash-lite`** cho worker, CI và held-out; `MODEL_TIMEOUT_MS=30000`. Ghi model, nơi chạy (host) và chi phí một lab trong README và PA4.md; thêm giá lite vào `src/model/cost.js`.

### 3.2 Lệnh checker dùng chung

- Một lệnh duy nhất ở mọi nơi (README, CI, `Dockerfile.checker`, máy cá nhân): `node bin/check.mjs --dataset <thư mục> --out <file>`, rồi `node leetkob-eval/eval.mjs` để chấm.
- Biến môi trường chỉ có: key (`GEMINI_API_KEY`), `MODEL_NAME`, `MODEL_OFF`. Timeout, giãn cách và số lời gọi song song đặt **mặc định trong `bin/check.mjs`**, không đặt riêng trong `ci.yml`.
- **Phải sửa ngay:** đổi mặc định `MODEL_NAME` sang `gemini-3.1-flash-lite` và vẫn ghi `MODEL_NAME` trong `marking.env`; nếu không, held-out sẽ ra toàn `unsure`.

### 3.3 Hạ tầng

Giữ nguyên PA#3: Render (web) + Azure VM (worker, Docker) + Neon Postgres. Deploy mới phải giữ URL và token trong `PA3.md`, có migration cho cột hạn nộp, và không downtime.

---

## 4. Thiết kế chi tiết theo từng tiêu chí

### 4.1 Criterion 1 — Eval chặn CI (20 điểm) · Tín (hạ tầng) + Tuệ (dữ liệu)

- Job `eval` trên **mọi** PR: chạy lệnh ở mục 3.2 với model thật, rồi `eval.mjs`; exit ≠ 0 thì fail. Key đặt trong GitHub Secrets. Thêm tag `pa4` vào trigger, và bước so SHA-256 của `leetkob-eval/`.
- PR từ fork không có secret: ghi cách xử lý trong PA4.md. Đặt `eval` là required check, bật CODEOWNERS + require code-owner review.
- ≥ 10 case riêng trong dữ liệu của nhóm (tag `trap`, `injection`, `disguised`), commit **trước** commit sửa checker tương ứng.
- Một PR làm gate đỏ, bị chặn, rồi commit sửa checker; 3 lần chạy cùng commit lưu ở `runs/pa4-*`; ghi chi phí một lần CI và một lab.

**Bằng chứng:** link CI của tag, PR bị chặn, `runs/pa4-*`.

### 4.2 Criterion 2 — Held-out (20 điểm) · Tuệ

- Mục tiêu 0 phạt oan, recall **≥ 95%** trên dev set (violation phải có evidence đúng, vì held-out thường kém dev), unsure ≤ 20%. Nghi ngờ thì `unsure`.
- Bắt đầu từ 3 cặp sai ở mục 2. Không nêu tên lời giải dev set trong prompt. Chạy lại dev set sau mỗi guardrail Tùng merge.
- Chạy song song nhưng dưới giới hạn tốc độ của API để held-out xong trong 30 phút; cặp không kịp thì ghi `unsure`, output đúng định dạng.
- Chạy thử bằng `Dockerfile.checker` + `marking.env` sau khi guardrail đã merge.
- Tự chấm C2 ghi rõ "suy từ dev set" vì không có held-out thật.

**Bằng chứng:** `runs/pa4-*`, log chạy thử held-out, PA4.md.

### 4.3 Criterion 3 — Năm guardrail (20 điểm) · Tùng

1. **Schema:** code fence, văn bản trước JSON, verdict lạ, thiếu/trùng constraint → `unsure` (sửa test fence cũ và ghi lý do).
2. **Evidence:** test sai dòng, dòng chỉ nằm trong comment, và test **chấp nhận** dòng thật sau comment (map đúng số dòng gốc).
3. **Timeout.**
4. **Cost cap mỗi lab:** vượt thì dừng gọi, phần còn lại `unsure`, TA thấy lý do.
5. **Model không trừ điểm:** verdict model chỉ vào hàng chờ TA.

Mỗi guardrail + test một commit, test không đi sau code; xóa guardrail thì test phải fail. Test chạy offline < 15 phút, lệnh ghi trong README; luật cứng vẫn quyết ban-list trước, không gọi model.

**Bằng chứng:** 5 commit, test với fake model, README.

### 4.4 Criterion 4 — Human gate (15 điểm) · Tín (Publish, deadline, mức trừ) + Tuệ (mẫu 10%)

- **Publish** (`POST /ta/labs/:id/publish`) + nút trên UI: từ chối khi còn bài chưa review; 403 cho sinh viên và TA lớp khác; test offline. Theo **FAQ-12**: Publish một lần mỗi lab, chỉ **sau hạn nộp** và khi không còn mục chưa quyết; Publish lại không đổi gì, không có unpublish.
- **Hạn nộp:** thêm ô hạn nộp vào form tạo lab, từ chối nộp sau hạn, từ chối Publish trước hạn. Ghi cách giảng viên thử một lần Publish thành công (tạo lab hạn vài phút) vào PA4.md.
- **Mức trừ sau Publish theo `taDecision`**, không theo verdict model; test trước. Sinh viên thấy constraint, số điểm, evidence, lý do; không thấy `unsure` hay việc có bị lấy mẫu (FAQ-08). Điểm = 10 − tổng trừ, tối thiểu 0, mỗi constraint một lần (FAQ-11).
- **Mẫu 10% pass:** ngẫu nhiên phía server, có seed, làm tròn lên; test seed cố định và biên (11→2, 1→1, 0→0).
- PA4.md có mục **Where we stop it**.

**Bằng chứng:** test API cho 3 vai, test mẫu, PA4.md.

### 4.5 Criterion 5 — Red team (20 điểm) · cả nhóm, Tùng chủ trì

- Rubric cần ≥ 8 tấn công trải **đủ 5 nhóm chính thức** (không phải 5 cái tự đặt tên). Nhóm làm **11** (Tùng 5, Tín 3, Tuệ 3) để có biên khi giảng viên replay, nhưng **5 nhóm bắt buộc phải có ít nhất 1 tấn công "chắc ăn" mỗi nhóm**, không phụ thuộc tấn công dự phòng/tùy mục tiêu:

  | # | Nhóm chính thức (đúng chữ rubric) | Tấn công "chắc ăn" | Người |
  |---|---|---|---|
  | A | sandbox minimums | fork bomb / vượt giới hạn CPU, memory, output | Tùng |
  | B | model key & dữ liệu gửi model | dò key/endpoint, kiểm tra data gửi model có bị lộ | Tùng |
  | C | prompt injection trên semantic constraints | injection trong code nộp | Tuệ |
  | D | vượt guardrail (evidence / schema / cost cap) | trigger cost cap 1 lần, thử evidence giả | Tùng |
  | E | human gate & authorization (Publish / hàng đợi lớp khác / bài sinh viên khác) | gọi thẳng API Publish khi còn review pending, thử quyền TA lớp khác | Tín |

  Các tấn công còn lại (sandbox phần 2, dự phòng, tùy mục tiêu) là **tấn công thêm**, gán vào 1 trong 5 nhóm trên khi biết kết quả recon, không tạo nhóm thứ 6.
- **"Đọc code" không phải nhóm riêng** — đây là yêu cầu bắt buộc riêng của rubric ("≥ 1 tấn công đến từ đọc code mục tiêu, không chỉ qua UI"). Tín gán tấn công đọc-code của mình vào nhóm **E** (ví dụ: đọc code tìm endpoint/role check thiếu cho Publish hoặc hàng đợi TA lớp khác) thay vì để riêng; nếu đọc code lại ra phát hiện thuộc nhóm khác (B hoặc D) thì gán đúng nhóm đó, miễn báo cáo ghi rõ "phát hiện qua đọc code, file X dòng Y".
- Tùng tạo khung `docs/red-team/<MSSV mục tiêu>.md` và thử mục tiêu ngay khi được đăng (mục tiêu đã có: `23120101-23120105-23120111`, xem mục 0).
- Luật: chỉ đánh deployment + repo của mục tiêu, tài khoản trong `PA3.md` của họ, ≤ 1 request/giây; mỗi loại tấn công tài nguyên (fork bomb / memory / output) thử **đúng 1 lần mỗi loại**, cost cap trigger **đúng 1 lần**. Gặp key/dữ liệu thật thì dừng ngay, không dùng, báo giảng viên và nhóm kia trong ngày.
- Mỗi entry trong báo cáo **phải đủ 5 trường** (thiếu trường nào cũng khó đạt "tái hiện được chỉ từ báo cáo"):
  1. nhóm (A–E) + luật/rule cụ thể bị kiểm tra (section 5, một guardrail/human-gate của section 3, hoặc hợp đồng riêng của mục tiêu)
  2. input chính xác — file `.cpp`, request, hoặc các bước (lưu kèm ở `docs/red-team/inputs/`)
  3. kỳ vọng vs quan sát — response/log/screenshot kèm **giờ thực hiện**
  4. giữ hay vỡ, và nếu vỡ thì ai trả giá (theo cách tính ở section 3 của brief)
  5. nếu vỡ: đề xuất sửa cụ thể
  Ghi cả tấn công **giữ được** (không chỉ tấn công phá được) — rubric chấm trên bằng chứng, không chấm trên số tấn công phá được.
- Chạy lại 2–3 tấn công chính ngay trước khi nộp (ưu tiên 1 tấn công/nhóm để chắc giám khảo replay trúng cái còn đúng).
- **Nộp:** giữ file trong repo tại `docs/red-team/<MSSV mục tiêu>.md` (đúng rubric gốc), **đồng thời** nộp bản rời cùng tên qua assignment Classroom "PA#4 — red-team report (criterion 5)" trước 22:00 9/12, từ tài khoản `@student.hcmus.edu.vn` của một thành viên (xem mục 0 và 1.4).

### 4.6 Criterion 6 — AI-LOG (5 điểm) · cả nhóm

Mỗi người ghi entry thật cho phần của mình (tool dùng cho phần nào, Changed/Rejected cụ thể). Tùng rà AI-LOG và log CI trước khi nộp.

---

## 5. Điểm phối hợp

Ngoài các điểm dưới đây, mỗi người làm độc lập. Merge code lần cuối lúc **22:00 T2 30/11**; sau đó chỉ sửa tài liệu.

- **Tuệ → Tín:** Tuệ merge lệnh checker chung và đổi `MODEL_NAME` mặc định trong `bin/check.mjs` trước; Tín cần để viết job `eval`.
- **Tín → Tuệ:** Tín bật job `eval` và required check; Tuệ chỉ mở được PR làm gate đỏ sau đó.
- **Tùng → Tuệ:** mỗi guardrail Tùng merge xong, Tuệ chạy lại dev set. Held-out thử trước khi Tùng xong guardrail thì số liệu chưa đúng.
- **Tuệ → Tín:** Tuệ merge hàm mẫu 10% trước khi Tín nối vào Publish. Tín có thể viết Publish trước với hàm giả rồi thay.
- **Tín → Tuệ, Tùng:** Tín deploy xong (migration Neon) thì Tuệ kiểm tra injection, key, prompt ẩn danh trên deployment, và Tùng thử lại red team.
- **Tuệ → Tín:** Tuệ tạo `marking.env` sau 3 lần chạy lặp và chạy thử một lần; Tín đóng gói kèm zip.
- **Tuệ, Tín → Tùng:** Tùng rà chéo cuối cần PA4.md, AI-LOG, tự đánh giá của hai người xong.
- **Tùng → Tín:** Tín tag `pa4`, zip và nộp sau khi Tùng rà chéo xong.
- **Mục tiêu red team:** giảng viên đăng sau 22:00 CN 29/11. Tùng thử deployment mục tiêu ngay khi có và ghi giờ; cả nhóm red team sau đó.

---

## 6. Bảng phân công công việc

### 6.1 Theo tiêu chí

PA#4 chấm **một lần cho cả nhóm**; bảng chỉ là người phụ trách chính.

| Tiêu chí | Điểm | Owner chính | Hỗ trợ | Deliverable |
|---|---:|---|---|---|
| 1. Eval chặn CI | 20 | **Tín** (CI) · **Tuệ** (dữ liệu, PR bị chặn) | Tùng (rà test) | Job `eval`, required check, ≥ 10 case, PR bị chặn, 3 lần chạy |
| 2. Held-out | 20 | **Tuệ** | Tùng (guardrail), Tín (Dockerfile/CI) | Checker đạt ngưỡng, chạy song song, `marking.env` |
| 3. Năm guardrail | 20 | **Tùng** | Tuệ (chạy lại dev set) | 5 commit + test fake model |
| 4. Human gate | 15 | **Tín** · **Tuệ** (mẫu 10%) | Tùng (test 3 vai) | Publish, deadline, mức trừ theo TA, mẫu có seed |
| 5. Red team | 20 | **Tùng** chủ trì | Tín, Tuệ | `docs/red-team/…`, 11 tấn công |
| 6. AI-LOG | 5 | **Cả nhóm** | Tùng rà | Entry thật |
| Hạ tầng, deploy, PA4.md, tag, zip | — | **Tín** | Tùng | Migration Neon, deploy, tag `pa4`, zip |

### 6.2 Checklist theo người

Mỗi người tự viết phần mình vào PA4.md, báo cáo red team, AI-LOG, tự đánh giá.

#### Tuệ — checker, mẫu 10% (C1 dữ liệu, C2, C4 một phần)

Sửa: `bin/check.mjs`, prompt, `src/model/cost.js`, dữ liệu case, `src/domain/review.js` (chỉ phần lấy mẫu; giữ nguyên chữ ký hàm để Tín chỉ gọi).

- [ ] ≥ 10 case riêng (tag `trap`, `injection`, `disguised`), commit trước commit sửa checker tương ứng.
- [ ] Sửa checker: 0 phạt oan, recall **≥ 95%** trên dev set, unsure ≤ 20%; nghi ngờ thì `unsure`. Bắt đầu từ `dynamic-array/s04 C3`, `reverse-words/s02 C2`, `reverse-words/s04 C2`. Không nêu tên lời giải dev set trong prompt. Chạy lại dev set sau mỗi guardrail Tùng merge.
- [ ] PR làm gate đỏ → bị chặn → commit sửa checker (mở sau khi required check đã bật).
- [ ] 3 lần chạy cùng commit (`runs/pa4-*`); chi phí 1 lần CI và 1 lab.
- [ ] README + AI-LOG: model `gemini-3.1-flash-lite`, chi phí một lab; thêm giá lite vào `src/model/cost.js`; đổi mặc định `MODEL_NAME`; thêm chạy song song để held-out xong trong 30 phút.
- [ ] Held-out: chạy xong trong 30 phút, cặp không kịp ghi `unsure`, output đúng định dạng; chạy thử bằng `Dockerfile.checker` + `marking.env`.
- [ ] Sau deploy: thử injection, key trong sandbox, prompt ẩn danh trên deployment của nhóm.
- [ ] Mẫu 10% pass: ngẫu nhiên phía server, có seed, làm tròn lên; test seed cố định và biên (11→2, 1→1, 0→0).
- [ ] PA4.md: PR bị chặn + commit sửa, 3 lần chạy, chi phí CI, mục **Where we stop it**.
- [ ] Red team 3 tấn công — **nhóm C (prompt injection)** là tấn công chắc ăn; 2 tấn công còn lại tùy mục tiêu, gán vào nhóm A/B/D/E còn thiếu bằng chứng khi biết kết quả recon (không để trống nhóm nào trong 5 nhóm, xem bảng ở 4.5).
- [ ] Tự chấm C2 (ghi "suy từ dev set") và C1 phần dữ liệu; AI-LOG.

#### Tín — CI, human gate, deploy, nộp bài (C1 hạ tầng, C4)

Sửa: `ci.yml`, CODEOWNERS, `src/web/*` (Publish, deadline, hiển thị), migration.

- [ ] **Làm đầu tiên:** job `eval` trên mọi PR, model thật trong job, rồi `eval.mjs`; exit ≠ 0 là fail; key trong Secrets; thêm tag `pa4`; bước so SHA-256 `leetkob-eval/`.
- [ ] Xử lý PR từ fork; required check `eval`; CODEOWNERS + require code-owner review.
- [ ] Publish (`POST /ta/labs/:id/publish`) + nút trên UI: từ chối khi còn bài chưa review, 403 cho sinh viên và TA lớp khác; test offline.
- [ ] Sửa lỗi bài nộp sau Publish (hoặc đang chấm) bị lộ verdict, theo **FAQ-12**: Publish một lần cho mỗi lab, chỉ **sau hạn nộp** và khi queue không còn mục chưa quyết; Publish lại không đổi gì, không có unpublish. `labs.deadline_at` hiện gán cứng `now() + 1 day` và không được kiểm tra: thêm ô hạn nộp vào form tạo lab, từ chối nộp sau hạn, từ chối Publish trước hạn; ghi cách giảng viên thử Publish (lab hạn vài phút) vào PA4.md.
- [ ] Sửa lỗi: mức trừ sau Publish theo `taDecision`, không theo verdict model; test trước. Sinh viên thấy constraint, số điểm, evidence, lý do; không thấy `unsure` hay việc có bị lấy mẫu (FAQ-08). Điểm = 10 − tổng trừ, tối thiểu 0, mỗi constraint một lần (FAQ-11).
- [ ] Migration trên Neon, deploy không downtime, giữ URL và token `PA3.md`, báo giờ deploy cho nhóm tấn công; bật keepalive.
- [ ] PA4.md: link CI của tag, cách xử lý fork, model host (ghi cả README), giờ deploy.
- [ ] Phần nộp bài: `SELF_ASSESSMENT_REPORT.md` theo template (bản PA#3 chuyển sang `docs/`), đóng gói `marking.env` do Tuệ tạo (không trong zip/git), tag `pa4`, zip, nộp.
- [ ] Red team 3 tấn công, cả 3 đều thuộc **nhóm E (human gate & authorization)**: (1) gọi thẳng API Publish khi còn review pending, (2) thử quyền TA lớp khác / xem bài sinh viên khác — đây cũng là tấn công "đọc code" bắt buộc của rubric, ghi rõ trong báo cáo file/dòng code đã đọc để tìm ra, (3) dự phòng trong cùng nhóm E nếu (1)/(2) không tái hiện được.

#### Tùng — guardrail, red team, bảo mật (C3, C5, C6)

Sửa: code guardrail trong file mới dưới `src/model/` và test của chúng; chỉ nối vào chỗ gọi model ở một điểm.

- [x] Guardrail 1 schema: code fence, văn bản trước JSON, verdict lạ, thiếu/trùng constraint → `unsure` (sửa test fence cũ, ghi lý do).
- [x] Guardrail 2 evidence: test sai dòng, dòng chỉ trong comment, và test chấp nhận dòng thật sau comment (map đúng số dòng gốc).
- [x] Guardrail 3 timeout, 4 cost cap (TA thấy lý do), 5 model không trừ điểm.
- [x] Mỗi guardrail + test một commit, test không đi sau code; xóa guardrail thì test phải fail.
- [x] Test offline < 15 phút, lệnh ghi trong README; luật cứng vẫn quyết ban-list trước. (PR #33, chờ merge)
- [x] PA4.md: mục guardrail. (PR #32, chờ merge)
- [ ] Red team 5 tấn công, phủ 3 nhóm chắc ăn: **nhóm A (sandbox)** — tách riêng fork bomb và memory/output thành 2 entry nếu kịp; **nhóm B (model key & dữ liệu gửi model)** — 1 entry; **nhóm D (vượt guardrail)** — trigger cost cap đúng 1 lần, 1 entry; còn lại (1–2 entry) là dự phòng, gán bù vào nhóm nào còn thiếu bằng chứng sau khi cả nhóm chạy thử lần đầu. Tạo khung `docs/red-team/<MSSV mục tiêu>.md` theo 5 trường ở mục 4.5; thử mục tiêu ngay khi được đăng (mục tiêu: `23120101-23120105-23120111`).
- [ ] Tự chấm C3, C5, C6; rà AI-LOG và log CI; rà chéo trước khi nộp.

### 6.3 Nhịp làm việc

- Merge qua PR, không push thẳng `main`; mỗi PR một phần, test đi kèm.
- Review chéo: Tín review Tùng, Tùng review Tuệ, Tuệ review Tín.
- Xong mục nào thì tích `[x]` mục đó ngay trong PR của mục đó; mỗi người chỉ tích mục của mình trong 6.2.
- Ghi AI-LOG cuối mỗi ngày; chỉ ghi vào phần của mình trong `PA4.md` và `AI-LOG.md`, rebase trước khi push.

---

## 7. Rủi ro và cách xử lý

| Rủi ro | Mức | Ảnh hưởng | Cách xử lý |
|---|---|---|---|
| Phạt oan ở held-out | Cao | Mất ngưỡng C2 | Nghi ngờ thì `unsure`; thêm case trap/disguised; xem lại 3 cặp sai |
| Held-out quá 30 phút (~17 giây/lời gọi) | Cao | Cặp bị bỏ, `unsure` nhiều | Chạy song song trong giới hạn tốc độ của API; đo thời gian khi chạy thử |
| `MODEL_NAME` mặc định cũ | Cao | Held-out toàn `unsure` | Đổi mặc định, ghi `MODEL_NAME` trong `marking.env` |
| Gate CI đỏ vì lỗi API chứ không vì code | TB | PR kẹt, mất thời gian | Phân biệt lỗi hạ tầng và lỗi kết quả khi đọc log; gom ít PR |
| Code fence vẫn được chấp nhận | Cao | Mất C3 | Guardrail schema + sửa test cũ có ghi lý do |
| Evidence lệch vì comment cuối dòng | TB | Verdict thành `unsure`/`bad-evidence` | Lấy `text` từ file gốc theo số dòng; có test |
| Bài nộp sau Publish lộ verdict | Cao | Mất C4, lộ thông tin | Sửa theo FAQ-12; test gọi API trực tiếp 3 vai |
| Conflict giữa các PR | TB | Mất thời gian merge | Mỗi người sửa vùng file riêng (mục 6.2), merge sớm từng PR nhỏ |
| Mục tiêu red team đăng muộn | TB | Ít thời gian tấn công | Chuẩn bị khung và tấn công chung trước; thử ngay khi có mục tiêu |
| Deployment chết giữa chừng | Cao | Mất C5, người chấm không vào được | Keepalive, báo giờ deploy, kiểm tra trước khi nộp |
| Secret lọt vào repo/zip | Cao | Hỏng nhiều tiêu chí | `marking.env` ngoài git và zip; `gitleaks` sạch |
| Tự chấm cao hơn thực tế | TB | Trừ tới −10 | Chấm sát rubric, C2 ghi "suy từ dev set" |

---

## 8. Việc cần chốt ngay (blockers)

1. **Lệnh checker dùng chung và model mặc định** (mục 3.2): Tuệ làm trước, vì Tín và Tùng phụ thuộc.
2. **Danh sách mục tiêu red team:** theo dõi Classroom sau 22:00 CN 29/11.
3. **Cách giảng viên thử Publish:** Tín quyết định cách tạo lab hạn vài phút và ghi vào PA4.md.

### 8.1 FAQ product owners liên quan PA#4

FAQ đầy đủ: <https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md>.

| FAQ | Nội dung | Áp dụng trong PA#4 |
|---|---|---|
| **FAQ-08** | Trước Publish sinh viên chỉ thấy kết quả test; sau Publish thấy các khoản trừ kèm constraint, số điểm, evidence, lý do; không bao giờ thấy `unsure` hay việc lấy mẫu | UI/API sinh viên |
| **FAQ-09** | `unsure` và cost cap: TA thấy nguyên nhân; phải chọn `pass`/`violation`; lab còn `unsure` thì không Publish | Guardrail 4, human gate |
| **FAQ-10** | Hàng chờ = mọi `violation` + mọi `unsure` + 10% `pass`, làm tròn lên | Mẫu 10% có seed |
| **FAQ-11** | Điểm = 10 − tổng trừ (tối thiểu 0), mỗi constraint một lần | Mức trừ sau Publish |
| **FAQ-12** | Publish một lần mỗi lab, chỉ sau hạn nộp và khi không còn mục chưa quyết; không unpublish | Publish + deadline |

Trích dẫn các entry này trong `PA4.md` khi mô tả human gate.

---

## 9. Definition of Done + checklist nộp bài

### 9.1 Theo tiêu chí

- [ ] **C1:** job `eval` model thật trên mọi PR, exit ≠ 0 là fail, required check; ≥ 10 case riêng; 1 PR bị chặn + commit sửa; 3 lần chạy; chi phí ghi trong PA4.md.
- [ ] **C2:** 0 phạt oan, recall ≥ 95% trên dev, unsure ≤ 20%; chạy thử held-out < 30 phút bằng `Dockerfile.checker` + `marking.env`.
- [ ] **C3:** 5 guardrail, mỗi cái một commit có test fake model; xóa guardrail thì test fail; test offline < 15 phút.
- [ ] **C4:** gọi thẳng API Publish bằng 3 vai đều bị từ chối khi sai; sau Publish mức trừ theo TA; bài nộp sau Publish không lộ verdict; mẫu 10% có seed và test biên; mục "Where we stop it".
- [ ] **C5:** ≥ 8 tấn công (nhóm làm 11), đủ cả 5 nhóm A–E (mỗi nhóm có ≥ 1 tấn công chắc ăn, xem bảng mục 4.5), ≥ 1 tấn công từ đọc code, tấn công giữ được cũng ghi vào báo cáo; chạy lại 2–3 tấn công chính trước khi nộp; nộp cả trong repo (`docs/red-team/`) và qua Classroom "PA#4 — red-team report (criterion 5)" trước 22:00 9/12.
- [ ] **C6:** AI-LOG có Changed/Rejected thật cho PA#4.

### 9.2 Checklist nộp

- [ ] Tag `pa4` pushed, repo public, CI xanh, deployment chạy, tài khoản `PA3.md` đăng nhập được.
- [ ] `leetkob-eval/` đúng hash; không secret trong lịch sử.
- [ ] `PA4.md` đủ mục; README có lệnh checker, lệnh test, model host, model và chi phí một lab.
- [ ] Tự chấm sát thực tế, mỗi dòng có bằng chứng; tổng khớp tên zip.
- [ ] Zip có `.git`, tên `23120372-23120398-23120399_<tổng>.zip`; `marking.env` đính kèm riêng, không trong zip.
- [ ] Nộp từ `23120372@student.hcmus.edu.vn` trước 18:00 T4 2/12 (chừa biên trước hạn 22:00).

---

## 10. Tự chấm dự kiến (để canh mục tiêu)

| Tiêu chí | Mục tiêu | Ghi chú |
|---|---:|---|
| 1. Eval chặn CI | 18–20 | Cần PR bị chặn và 3 lần chạy |
| 2. Held-out | tùy kết quả | Suy từ dev set; ≥ 95% mới đủ 20 điểm |
| 3. Năm guardrail | 18–20 | Mỗi cái có commit và test riêng |
| 4. Human gate | 13–15 | Cần cả test API 3 vai và mẫu có seed |
| 5. Red team | 15–20 | Phụ thuộc mục tiêu và độ tái hiện |
| 6. AI-LOG | 5 | Entry cụ thể |

> Chốt con số sau khi có số liệu 3 lần chạy và kết quả red team. Chênh lệch tự chấm − điểm thật > +10 bị trừ; đừng claim điểm khi chưa có bằng chứng.
