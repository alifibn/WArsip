/**
 * Penanda identitas aplikasi (label sudut workspace).
 * Teks dirakit saat runtime dari potongan data ter-encode, lalu dipantau
 * agar tetap ada selama sesi berjalan.
 */
const KEY = 0x37;
const CHUNKS = ['dk5WW1lW', 'fllYQVZEXg==', 'cEVYQkc='];
const NODE_ID = 'ayl-mark-4c1e';
const ATTR = 'data-ayl';
const FONT_STACK = "'Lexend', system-ui, -apple-system, 'Segoe UI', sans-serif";

function reveal(chunk) {
  const raw = atob(chunk);
  let text = '';
  for (let index = 0; index < raw.length; index += 1) {
    text += String.fromCharCode(raw.charCodeAt(index) ^ KEY);
  }
  return text;
}

const LABEL = CHUNKS.map(reveal).join(' ');

export function readLabel() {
  return LABEL;
}

function lockedStyle(el) {
  const s = el.style;
  s.position = 'fixed';
  s.right = '14px';
  s.bottom = '10px';
  s.zIndex = '60';
  s.display = 'inline-flex';
  s.alignItems = 'center';
  s.gap = '6px';
  s.padding = '4px 10px';
  s.borderRadius = '999px';
  s.border = '1px solid color-mix(in srgb, var(--color-line) 80%, transparent)';
  s.background = 'color-mix(in srgb, var(--color-surface) 72%, transparent)';
  s.backdropFilter = 'blur(6px)';
  s.color = 'var(--color-muted)';
  s.fontFamily = FONT_STACK;
  s.fontSize = '9px';
  s.fontWeight = '500';
  s.letterSpacing = '0.18em';
  s.textTransform = 'uppercase';
  s.lineHeight = '1';
  s.whiteSpace = 'nowrap';
  s.opacity = '0.62';
  s.pointerEvents = 'none';
  s.userSelect = 'none';
  s.webkitUserSelect = 'none';
  s.transition = 'none';
  s.transform = 'none';
  s.filter = 'none';
}

function buildNode() {
  const el = document.createElement('div');
  el.id = NODE_ID;
  el.setAttribute(ATTR, '1');
  el.setAttribute('aria-hidden', 'true');
  el.textContent = LABEL;
  lockedStyle(el);
  return el;
}

function intact(el) {
  if (!el || !el.isConnected || el.parentElement !== document.body) return false;
  if (el.id !== NODE_ID || el.getAttribute(ATTR) !== '1') return false;
  if (el.textContent !== LABEL) return false;
  const inline = el.style;
  if (inline.position !== 'fixed' || inline.display === 'none') return false;
  if (inline.pointerEvents !== 'none' || inline.userSelect !== 'none') return false;
  if (inline.visibility === 'hidden' || Number(inline.opacity) < 0.25) return false;
  if (inline.transform && inline.transform !== 'none') return false;
  if (typeof window.getComputedStyle === 'function') {
    const computed = window.getComputedStyle(el);
    if (computed.display === 'none' || computed.visibility === 'hidden') return false;
    if (Number(computed.opacity) < 0.25) return false;
    if (computed.position !== 'fixed') return false;
  }
  return true;
}

export function syncMark() {
  if (typeof document === 'undefined' || !document.body) return null;
  const existing = document.getElementById(NODE_ID);
  if (existing && intact(existing)) return existing;
  if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
  const node = buildNode();
  document.body.appendChild(node);
  return node;
}

export function installMark() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return () => {};
  syncMark();

  let frame = null;
  const schedule = () => {
    if (frame !== null) return;
    frame = window.requestAnimationFrame(() => {
      frame = null;
      syncMark();
    });
  };

  const observer = new MutationObserver(schedule);
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['style', 'class', 'hidden', 'id', ATTR],
  });

  const timer = window.setInterval(() => syncMark(), 1200);
  const onVisible = () => {
    if (!document.hidden) syncMark();
  };
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('focus', syncMark);

  return () => {
    observer.disconnect();
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('focus', syncMark);
    if (frame !== null) window.cancelAnimationFrame(frame);
  };
}
