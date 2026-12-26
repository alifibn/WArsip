/**
 * WArsip Desktop — logika halaman pemilihan mode koneksi.
 * Berkomunikasi hanya lewat `window.warsipDesktop` (preload, contextIsolation).
 */
const api = window.warsipDesktop;
const params = new URLSearchParams(window.location.search);
const initialNotice = params.get('notice') || '';
let mode = params.get('mode') === 'remote' ? 'remote' : 'local';
let desktopState = null;
let busy = false;

const el = (id) => document.getElementById(id);

const ui = {
  modeLocal: el('modeLocal'),
  modeRemote: el('modeRemote'),
  panelLocal: el('panelLocal'),
  panelRemote: el('panelRemote'),
  modePill: el('modePill'),
  notice: el('notice'),
  status: el('status'),
  form: el('form'),
  btnTest: el('btnTest'),
  btnSave: el('btnSave'),
  btnCancel: el('btnCancel'),
  dbHost: el('dbHost'),
  dbPort: el('dbPort'),
  dbUser: el('dbUser'),
  dbPassword: el('dbPassword'),
  dbName: el('dbName'),
  adminUsername: el('adminUsername'),
  adminPassword: el('adminPassword'),
  remoteUrl: el('remoteUrl'),
};

function setStatus(kind, message) {
  if (!kind || !message) {
    ui.status.dataset.kind = 'idle';
    ui.status.innerHTML = '';
    return;
  }
  ui.status.dataset.kind = kind;
  ui.status.innerHTML = '';
  const dot = document.createElement('span');
  dot.className = 'dot';
  dot.setAttribute('aria-hidden', 'true');
  const text = document.createElement('span');
  text.textContent = message;
  ui.status.append(dot, text);
}

function setNotice(message) {
  if (!message) {
    ui.notice.hidden = true;
    ui.notice.textContent = '';
    return;
  }
  ui.notice.hidden = false;
  ui.notice.textContent = message;
}

function setBusy(nextBusy) {
  busy = nextBusy;
  ui.btnTest.disabled = busy;
  ui.btnSave.disabled = busy;
  ui.btnCancel.disabled = busy;
  ui.modeLocal.disabled = busy;
  ui.modeRemote.disabled = busy;
}

function setMode(nextMode) {
  mode = nextMode === 'remote' ? 'remote' : 'local';
  const isLocal = mode === 'local';
  ui.modeLocal.setAttribute('aria-checked', String(isLocal));
  ui.modeRemote.setAttribute('aria-checked', String(!isLocal));
  ui.panelLocal.hidden = !isLocal;
  ui.panelRemote.hidden = isLocal;
  ui.modePill.textContent = isLocal ? 'Mode Lokal' : 'Mode Remote';
  setStatus(null, '');
  if (isLocal) ui.dbHost.focus();
  else ui.remoteUrl.focus();
}

function collectLocal() {
  return {
    dbHost: ui.dbHost.value.trim() || '127.0.0.1',
    dbPort: Number.parseInt(ui.dbPort.value || '3306', 10),
    dbUser: ui.dbUser.value.trim() || 'root',
    dbPassword: ui.dbPassword.value,
    dbName: ui.dbName.value.trim() || 'warsip',
    adminUsername: ui.adminUsername.value.trim() || 'admin',
    adminPassword: ui.adminPassword.value,
  };
}

function validateLocal(payload) {
  if (!Number.isFinite(payload.dbPort) || payload.dbPort < 1 || payload.dbPort > 65535) {
    return 'Port MySQL harus berupa angka 1–65535.';
  }
  if (!/^[A-Za-z0-9_$]{1,64}$/.test(payload.dbName)) {
    return 'Nama database hanya boleh berisi huruf, angka, garis bawah, atau $.';
  }
  const hasSavedPassword = Boolean(desktopState?.local?.hasAdminPassword);
  if (!payload.adminPassword && !hasSavedPassword) {
    return 'Password admin awal wajib diisi (minimal 8 karakter).';
  }
  if (payload.adminPassword && payload.adminPassword.length < 8) {
    return 'Password admin awal minimal 8 karakter.';
  }
  return '';
}

async function handleTest() {
  if (busy) return;
  if (mode === 'local') {
    const payload = collectLocal();
    const invalid = validateLocal(payload);
    if (invalid) {
      setStatus('error', invalid);
      return;
    }
    setBusy(true);
    setStatus('loading', 'Menguji koneksi MySQL…');
    const result = await api.testLocal(payload);
    setBusy(false);
    setStatus(result.ok ? 'ok' : 'error', result.ok ? result.message : result.error);
    return;
  }

  const url = ui.remoteUrl.value.trim();
  if (!url) {
    setStatus('error', 'URL server wajib diisi. Contoh: https://your-server.com/warsip');
    return;
  }
  setBusy(true);
  setStatus('loading', 'Menghubungi server WArsip…');
  const result = await api.testRemote(url);
  setBusy(false);
  setStatus(result.ok ? 'ok' : 'error', result.ok ? result.message : result.error);
}

async function handleSave(event) {
  if (event) event.preventDefault();
  if (busy) return;

  if (mode === 'local') {
    const payload = collectLocal();
    const invalid = validateLocal(payload);
    if (invalid) {
      setStatus('error', invalid);
      return;
    }
    setBusy(true);
    setStatus('loading', 'Menyiapkan database & menjalankan backend lokal…');
    const result = await api.saveLocal(payload);
    if (!result?.ok) {
      setBusy(false);
      setStatus('error', result?.error || 'Gagal menghubungkan mode lokal.');
      return;
    }
    setStatus('ok', 'Terhubung. Membuka WArsip…');
    return;
  }

  const url = ui.remoteUrl.value.trim();
  if (!url) {
    setStatus('error', 'URL server wajib diisi. Contoh: https://your-server.com/warsip');
    return;
  }
  setBusy(true);
  setStatus('loading', 'Memeriksa server WArsip…');
  const result = await api.saveRemote(url);
  if (!result?.ok) {
    setBusy(false);
    setStatus('error', result?.error || 'Gagal menghubungkan ke server.');
    return;
  }
  setStatus('ok', 'Terhubung. Membuka WArsip…');
}

async function init() {
  if (initialNotice) setNotice(initialNotice);

  try {
    desktopState = await api.getState();
  } catch {
    desktopState = null;
  }

  const local = desktopState?.local || {};
  ui.dbHost.value = local.dbHost || '127.0.0.1';
  ui.dbPort.value = local.dbPort || 3306;
  ui.dbUser.value = local.dbUser || 'root';
  ui.dbName.value = local.dbName || 'warsip';
  ui.adminUsername.value = local.adminUsername || 'admin';
  ui.dbPassword.placeholder = local.hasDbPassword ? '•••••• (tersimpan)' : 'Kosongkan jika tanpa password';
  ui.adminPassword.placeholder = local.hasAdminPassword ? '•••••• (tersimpan)' : 'Minimal 8 karakter';
  if (desktopState?.remoteUrl) ui.remoteUrl.value = desktopState.remoteUrl;

  ui.modeLocal.addEventListener('click', () => setMode('local'));
  ui.modeRemote.addEventListener('click', () => setMode('remote'));
  ui.btnTest.addEventListener('click', handleTest);
  ui.btnCancel.addEventListener('click', () => api.closeSetup());
  ui.form.addEventListener('submit', handleSave);

  setMode(mode);
  if (initialNotice) ui.notice.hidden = false;
}

init();

