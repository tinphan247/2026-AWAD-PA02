# PA6 W3 · Luật cho trợ lý (Tùng)

Tùng phụ trách trình bày `AGENTS.md` và `CLAUDE.md` cùng **chuỗi bằng chứng: sự cố thật → cập nhật luật → lần sau luật/kiểm tra chặn được lỗi**.

## 1. File luật cần mở trên màn hình

- [CLAUDE.md](../../CLAUDE.md): trỏ về `@AGENTS.md` để mọi trợ lý dùng chung một bộ quy tắc.
- [AGENTS.md](../../AGENTS.md): quy định `lint`, `format:check`, `typecheck`, `npm test`, vùng *Ask first* và vùng *Never*.

## 2. Chuỗi bằng chứng 1: Sự cố lint & audit → Cập nhật `AGENTS.md` (`6b13da4`)

1. **Sự cố gốc (`8c5cad5` / [PR #1](https://github.com/tinphan247/2026-AWAD-PA02/pull/1)):**
   - Trợ lý từng đề xuất nâng cấp ESLint 10 (dính 4 lỗi moderate của `minimatch` khi audit) và để sót unused import trong `src/app.js` được `npm run lint` bắt lại (ghi trong [AI-LOG.md · ESLint 10 upgrade](../../AI-LOG.md#eslint-10-upgrade) và [Unused import in the HTTP app](../../AI-LOG.md#unused-import-in-the-http-app)).
2. **Thay đổi luật sau sự cố ([commit `6b13da4`](https://github.com/tinphan247/2026-AWAD-PA02/commit/6b13da4)):**
   - Thêm trực tiếp vào mục `# Never` của `AGENTS.md`:
     - *Adopt dependency upgrades with unresolved audit findings.*
     - *Ignore lint failures or leave unused imports in the HTTP app.*
   - Đồng thời cấm *Delete a test*.

## 3. Chuỗi bằng chứng 2: Điều chỉnh luật log cho PA#3 (`3c59e39`)

- **Thay đổi ([commit `3c59e39`](https://github.com/tinphan247/2026-AWAD-PA02/commit/3c59e39)):** cập nhật `AGENTS.md` giữ nguyên cấm log danh tính và source thô của sinh viên, nhưng ghi rõ ngoại lệ bắt buộc của PA#3 là call log lưu prompt **đã ẩn danh và bỏ comment** để đối chiếu kiểm tra.

## 4. Lần kiểm tra sau đó chặn lỗi trước khi merge

- Nhờ quy tắc bắt buộc chạy đủ 4 checks (`lint`, `format:check`, `typecheck`, `npm test`) và không merge PR đỏ trong `AGENTS.md` + CI required checks:
  - Trên **PR #68** (`tue/pa5-postmortem`), job `Format check` (`prettier --check .`) đã chặn merge khi `load/results/2026-12-23-run2-public-supabase.json` chưa format chuẩn ([CI run 51354305721](https://github.com/tinphan247/2026-AWAD-PA02/actions/runs/51354305721/job/158657729639)), buộc sửa format ở `302f5aa` trước khi merge vào `main`.

```powershell
git log --oneline -- AGENTS.md CLAUDE.md
git show 6b13da4 -- AGENTS.md
git show 3c59e39 -- AGENTS.md
```
