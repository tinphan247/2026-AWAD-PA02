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
    const active = theme === 'dark' || theme === 'light' ? theme : systemTheme.matches ? 'dark' : 'light';
    document.documentElement.dataset.theme = active;
    document.querySelectorAll('[data-theme-choice]').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.themeChoice === active));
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
    divider.setAttribute('aria-valuemin', '28');
    divider.setAttribute('aria-valuemax', vertical ? '72' : '70');
    divider.append(bar);
    second.before(divider);

    const range = () => vertical ? workspace.clientHeight : workspace.clientWidth;
    const current = () => 100 * (vertical ? first.offsetHeight : first.offsetWidth) / Math.max(1, range());
    const announce = () => divider.setAttribute('aria-valuenow', String(Math.round(current())));
    const setSize = (value) => {
      const size = Math.min(vertical ? 72 : 70, Math.max(28, value));
      workspace.style.setProperty('--first-pane-size', size + '%');
      announce();
    };
    new ResizeObserver(announce).observe(workspace);
    announce();

    let drag;
    const point = (event) => vertical ? event.clientY : event.clientX;
    divider.addEventListener('pointerdown', (event) => {
      if (!event.isPrimary || event.button !== 0) return;
      divider.focus();
      divider.setPointerCapture(event.pointerId);
      drag = { id: event.pointerId, point: point(event), size: current() };
      workspace.classList.add('workspace-dragging');
      event.preventDefault();
    });
    divider.addEventListener('pointermove', (event) => {
      if (drag?.id === event.pointerId) {
        setSize(drag.size + 100 * (point(event) - drag.point) / Math.max(1, range()));
      }
    });
    divider.addEventListener('lostpointercapture', () => {
      drag = undefined;
      workspace.classList.remove('workspace-dragging');
    });
    divider.addEventListener('keydown', (event) => {
      if (event.key === (vertical ? 'ArrowUp' : 'ArrowLeft')) setSize(current() - 3);
      else if (event.key === (vertical ? 'ArrowDown' : 'ArrowRight')) setSize(current() + 3);
      else if (event.key === 'Home') setSize(28);
      else if (event.key === 'End') setSize(vertical ? 72 : 70);
      else return;
      event.preventDefault();
    });
  };

  document.addEventListener('DOMContentLoaded', () => {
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
