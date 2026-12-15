# Vận hành, Phát hành & Rollback Worker (PA#5 · C1 & G4)

Tài liệu này mô tả quy trình cấu hình, kiểm tra phiên bản (`BUILD_SHA`), phát hành và rollback cho **LeeTKOB Worker** trên Azure VM (`leetkob-worker`).

## 1. Biến môi trường (`/etc/leetkob/worker.env` — không commit vào Git)

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `DATABASE_URL` | *(bắt buộc)* | Connection string Postgres (Neon Singapore) |
| `MODEL_PROVIDER` | `gemini` | `gemini`, `fit-ai`, hoặc `gemini,fit-ai` |
| `GEMINI_API_KEY` / `FIT_AI_API_KEY` | — | Key gọi model (không bao giờ truyền vào sandbox) |
| `WORKER_ID` | `worker-1` | Tên định danh instance trên `service_heartbeats` & logs |
| `WORKER_CONCURRENCY` | `1` | Số luồng worker song song (tối đa `8`, dùng `FOR UPDATE SKIP LOCKED`) |
| `SANDBOX_IMAGE` | `leetkob-sandbox:latest` | Image Docker sandbox (`leetkob-sandbox:pa5` khi phát hành PA#5) |
| `BUILD_SHA` | `dev` | Commit SHA đang chạy (xuất hiện trên `/ops/dashboard` & `/ops/api/slo`) |
| `MODEL_TIMEOUT_MS` | `20000` | Timeout mỗi lần gọi model (ms) |
| `ALERT_WEBHOOK_URL` | — | *(tùy chọn)* Webhook nhận thông báo khi SLO `< 95%` |

## 2. Phát hành đúng tag `pa5`

```bash
cd ~/leetkob
git fetch --tags origin
git checkout pa5
npm ci --omit=dev
sudo docker build -t leetkob-sandbox:pa5 sandbox/
```

Cập nhật `BUILD_SHA` (khớp `git rev-parse --short=12 HEAD`) và `SANDBOX_IMAGE=leetkob-sandbox:pa5` trong `/etc/leetkob/worker.env`, chạy migration (chỉ thêm bảng/cột — additive-only) và khởi động lại service:

```bash
NODE_ENV=production node db/migrate.mjs
sudo systemctl restart leetkob-worker
sudo systemctl status leetkob-worker --no-pager
```

## 3. Kiểm tra khớp phiên bản Web ↔ Worker

1. Kiểm tra log khởi động của worker:
   ```bash
   sudo journalctl -u leetkob-worker -n 20 --no-pager
   ```
   Phải thấy dòng JSON `worker.started` kèm `"buildSha":"<sha>"`.
2. Mở `/ops/dashboard` hoặc `GET /ops/api/slo` (bằng tài khoản `observer`): đối chiếu bảng **Service Heartbeats (`web` vs `worker`)** có cùng `buildSha` khớp tag `pa5`, và `startedAt` khớp thời điểm restart mới nhất.

## 4. Rollback Worker (< 60 giây)

Mọi migration `004`–`007` đều là **additive-only** (không xóa/đổi tên cột đang dùng), nên có thể rollback code worker ngay lập tức mà không cần hạ schema:

```bash
cd ~/leetkob
git checkout <previous-stable-tag-or-sha>
# Cập nhật BUILD_SHA và SANDBOX_IMAGE tương ứng trong /etc/leetkob/worker.env
sudo systemctl restart leetkob-worker
sudo journalctl -u leetkob-worker -n 20 --no-pager
```
