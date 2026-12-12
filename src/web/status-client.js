// Static browser code, also executed with a fake clock in the polling tests.
export const pollScript = `
function watchJudge(id, report, notice) {
  const controller = new AbortController();
  const signal = controller.signal;
  let delay = 2000;
  let timer;
  async function poll() {
    try {
      const response = await fetch('/student/submissions/' + id + '/status', {
        signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]), cache: 'no-store'
      });
      if (signal.aborted) return;
      if ([401,403,404].includes(response.status)) {
        notice(response.status === 401 ? 'Phiên đã hết hạn. Hãy đăng nhập lại.' : 'Không thể xem bài nộp này.');
        return;
      }
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (signal.aborted || String(data.id) !== id) return;
      notice(data.status === 'error' ? 'Chấm bài gặp lỗi. Hãy báo trợ giảng kèm mã bài nộp.' : '');
      report(data);
      if (data.status === 'judged' || data.status === 'error') return;
      delay = 2000;
    } catch {
      if (signal.aborted) return;
      delay = Math.min(delay * 2, 16000);
      notice('Tạm mất kết nối. Đang thử lại…');
    }
    timer = setTimeout(poll, delay);
  }
  timer = setTimeout(poll, delay);
  return () => { controller.abort(); clearTimeout(timer); };
}
`;

export const statusScript = `(() => {
  ${pollScript}
  const preview = document.querySelector('[data-sub-preview]');
  let stop;
  function mount() {
    stop?.();
    const detail = document.querySelector('[data-sub-detail]');
    if (!detail) return;
    const id = detail.dataset.subDetail;
    const badge = detail.querySelector('[data-status]');
    const notice = text => { detail.querySelector('[data-notice]').textContent = text; };
    const row = document.querySelector('[data-sub-id="' + id + '"]');
    function update(data) {
      if (!detail.isConnected) return;
      badge.dataset.status = data.status;
      badge.textContent = data.status + (data.judgeVerdict ? ' · ' + data.judgeVerdict : '');
      badge.className = 'badge ' + (data.status === 'judged' ? 'pass' : data.status === 'error' ? 'violation' : 'pending');
      if (row) {
        const status = row.querySelector('.badge');
        status.className = badge.className;
        status.textContent = badge.textContent;
        row.dataset.subLabel = '#' + id + ' · ' + badge.textContent;
        document.getElementById('right-tab-submission-label').textContent = row.dataset.subLabel;
        row.cells[3].textContent = data.tests.length ? data.tests.filter(t => t.verdict === 'AC').length + '/' + data.tests.length + ' AC' : '—';
      }
      if (data.status !== 'judged') return;
      const results = detail.querySelector('[data-tests]');
      results.replaceChildren();
      for (const test of data.tests) {
        const item = document.createElement('span');
        item.className = 'badge ' + (test.verdict === 'AC' ? 'pass' : 'violation');
        item.textContent = test.name + ' · ' + test.verdict;
        results.append(item, ' ');
      }
      if (!data.tests.length) results.textContent = data.judgeVerdict || 'Không có kết quả test.';
    }
    const refresh = async () => {
      try {
        const res = await fetch('/student/submissions/' + id, {cache:'no-store'});
        if (!res.ok || res.redirected) throw new Error();
        const page = new DOMParser().parseFromString(await res.text(), 'text/html');
        const fresh = page.querySelector('[data-sub-detail]');
        if (fresh?.dataset.subDetail !== id || !detail.isConnected) return;
        detail.querySelector('[data-mark]').replaceWith(fresh.querySelector('[data-mark]'));
        detail.querySelector('[data-review]').replaceWith(fresh.querySelector('[data-review]'));
        notice('');
      } catch { notice('Không cập nhật được điểm. Kiểm tra phiên đăng nhập.'); }
    };
    detail.querySelector('[data-refresh]').onclick = refresh;
    if (['queued','judging'].includes(badge.dataset.status)) stop = watchJudge(id, update, notice);
  }
  if (preview) new MutationObserver(mount).observe(preview, {childList:true});
  window.addEventListener('pagehide', () => stop?.());
  window.addEventListener('pageshow', event => { if (event.persisted) mount(); });
  mount();
})();`;
