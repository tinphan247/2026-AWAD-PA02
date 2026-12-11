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
    divider.setAttribute('aria-valuemin', '0');
    divider.setAttribute('aria-valuemax', '100');
    divider.append(bar);
    second.before(divider);

    const range = () => Math.max(1, vertical
      ? workspace.clientHeight - divider.offsetHeight
      : workspace.clientWidth - divider.offsetWidth);
    const initial = vertical ? 72 : 48;
    let size = initial;
    const update = () => {
      const visible = vertical ? divider.offsetHeight > 0 : divider.offsetWidth > 0;
      const firstCollapsed = visible && size === 0;
      const secondCollapsed = visible && size === 100;
      first.inert = firstCollapsed;
      second.inert = secondCollapsed;
      first.classList.toggle('workspace-pane-collapsed', firstCollapsed);
      second.classList.toggle('workspace-pane-collapsed', secondCollapsed);
      divider.setAttribute('aria-valuenow', String(Math.round(size)));
    };
    const setSize = (value) => {
      size = Math.min(100, Math.max(0, value));
      workspace.style.setProperty('--first-pane-share', String(size / 100));
      update();
    };
    new ResizeObserver(update).observe(divider);
    update();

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
      else if (event.key === 'Home') setSize(0);
      else if (event.key === 'End') setSize(100);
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
