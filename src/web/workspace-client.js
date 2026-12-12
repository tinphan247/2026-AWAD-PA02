import { createHash } from 'node:crypto';

// This script is constant. It never interpolates a name, a submission, or a URL.
export const workspaceScript = `(() => {
  const themeKey = 'leetkob-theme';
  const systemTheme = matchMedia('(prefers-color-scheme: dark)');
  let theme;
  try {
    theme = localStorage.getItem(themeKey);
  } catch {
    // Storage may be disabled. Theme selection still works on the current page.
  }
  const updateTheme = () => {
    const preference = theme === 'dark' || theme === 'light' ? theme : 'system';
    const active = preference === 'system' ? (systemTheme.matches ? 'dark' : 'light') : preference;
    document.documentElement.dataset.theme = active;
    document.querySelectorAll('[data-theme-choice]').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.themeChoice === preference));
    });
  };
  updateTheme();
  systemTheme.addEventListener('change', updateTheme);

  const headerSize = (header, vertical) => {
    const card = header.parentElement;
    const style = getComputedStyle(card);
    if (vertical) {
      return header.offsetHeight + parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth);
    }
    // Measure the visible tab labels at their natural width, independent of the current split.
    const probe = header.cloneNode(true);
    probe.removeAttribute('id');
    probe.querySelectorAll('[id]').forEach((item) => item.removeAttribute('id'));
    probe.classList.add('workspace-header-measure');
    probe.inert = true;
    card.append(probe);
    const width = probe.offsetWidth + parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth);
    probe.remove();
    return width;
  };

  const addDivider = (workspace, vertical) => {
    const first = workspace.firstElementChild;
    const second = first?.nextElementSibling;
    if (!first || !second) return;

    const divider = document.createElement('div');
    const bar = document.createElement('span');
    divider.className = 'workspace-divider ' + (vertical ? 'workspace-divider-row' : 'workspace-divider-column');
    divider.tabIndex = 0;
    divider.setAttribute('role', 'separator');
    divider.setAttribute('aria-orientation', vertical ? 'horizontal' : 'vertical');
    divider.setAttribute('aria-label', vertical ? 'Chiều cao khung mã nguồn' : 'Chiều rộng khung bên trái');
    divider.append(bar);
    second.before(divider);

    const range = () => Math.max(1, vertical
      ? workspace.clientHeight - divider.offsetHeight
      : workspace.clientWidth - divider.offsetWidth);
    const initial = vertical ? 72 : 48;
    const headers = [first, second].map((pane) => [...pane.querySelectorAll('.lc-card-head')]);
    let minimum = 0;
    let maximum = 100;
    let size = initial;
    const setSize = (value) => {
      size = Math.min(maximum, Math.max(minimum, value));
      workspace.style.setProperty('--first-pane-share', String(size / 100));
      if (vertical) {
        first.classList.toggle('workspace-header-only', size === minimum);
        second.classList.toggle('workspace-header-only', size === maximum);
      }
      divider.setAttribute('aria-valuenow', String(Math.round(size)));
    };
    const refreshLimits = () => {
      if (divider.getClientRects().length === 0) return;
      const [firstHeader, secondHeader] = headers.map((paneHeaders) =>
        Math.max(0, ...paneHeaders.map((header) => headerSize(header, vertical))));
      const span = Math.max(range(), firstHeader + secondHeader);
      minimum = 100 * firstHeader / span;
      maximum = 100 - 100 * secondHeader / span;
      divider.setAttribute('aria-valuemin', String(Math.round(minimum)));
      divider.setAttribute('aria-valuemax', String(Math.round(maximum)));
      setSize(size);
    };
    new ResizeObserver(refreshLimits).observe(workspace);
    const headerObserver = new MutationObserver(refreshLimits);
    headers.flat().forEach((header) => {
      headerObserver.observe(header, { attributes: true, attributeFilter: ['class', 'hidden'], childList: true, characterData: true, subtree: true });
    });
    document.fonts?.ready.then(refreshLimits);
    refreshLimits();

    let drag;
    const point = (event) => vertical ? event.clientY : event.clientX;
    divider.addEventListener('pointerdown', (event) => {
      if (!event.isPrimary || event.button !== 0) return;
      divider.focus();
      divider.setPointerCapture(event.pointerId);
      drag = { id: event.pointerId, point: point(event), size };
      workspace.classList.add('workspace-dragging');
      event.preventDefault();
    });
    divider.addEventListener('pointermove', (event) => {
      if (drag?.id === event.pointerId) {
        setSize(drag.size + 100 * (point(event) - drag.point) / range());
      }
    });
    divider.addEventListener('lostpointercapture', () => {
      drag = undefined;
      workspace.classList.remove('workspace-dragging');
    });
    divider.addEventListener('dblclick', () => setSize(initial));
    divider.addEventListener('keydown', (event) => {
      if (event.key === (vertical ? 'ArrowUp' : 'ArrowLeft')) setSize(size - 3);
      else if (event.key === (vertical ? 'ArrowDown' : 'ArrowRight')) setSize(size + 3);
      else if (event.key === 'Home') setSize(minimum);
      else if (event.key === 'End') setSize(maximum);
      else return;
      event.preventDefault();
    });
  };

  document.addEventListener('DOMContentLoaded', () => {
    const account = document.querySelector('.account-menu');
    const accountTrigger = account?.querySelector('summary');
    const themeMenu = account?.querySelector('.account-theme');
    const themeTrigger = themeMenu?.querySelector('summary');
    account?.addEventListener('toggle', () => {
      if (!account.open && themeMenu) themeMenu.open = false;
    });
    document.addEventListener('click', (event) => {
      if (account?.open && !account.contains(event.target)) account.open = false;
    });
    account?.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !account.open) return;
      if (themeMenu?.open) {
        themeMenu.open = false;
        themeTrigger?.focus();
      } else {
        account.open = false;
        accountTrigger?.focus();
      }
      event.stopPropagation();
    });
    document.querySelectorAll('[data-theme-choice]').forEach((button) => {
      button.addEventListener('click', () => {
        theme = button.dataset.themeChoice;
        updateTheme();
        try {
          localStorage.setItem(themeKey, theme);
        } catch {
          // Leave the current theme applied when storage is unavailable.
        }
      });
    });
    updateTheme();
    document.querySelectorAll('.lc-shell, .split').forEach((workspace) => addDivider(workspace, false));
    document.querySelectorAll('.review-stack').forEach((workspace) => addDivider(workspace, true));
  });
})();`;

// Authorize only the exact workspace script on pages that render submitted code.
export const workspaceScriptHash = createHash('sha256').update(workspaceScript).digest('base64');
