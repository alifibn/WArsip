/**
 * WArsip Desktop — electron-builder `afterPack` hook.
 *
 * macOS: buang extended attributes (com.apple.FinderInfo / fileprovider /
 * quarantine / provenance) dari bundle hasil ekstraksi Electron SEBELUM ad-hoc
 * signing (`identity: "-"`). Tanpa langkah ini `codesign` bisa gagal dengan:
 *
 *   "...: resource fork, Finder information, or similar detritus not allowed"
 *   "file with invalid attached data: Disallowed xattr com.apple.FinderInfo ..."
 *
 * xattr seperti itu bisa muncul pada folder yang disinkronkan (iCloud/File
 * Provider) atau hasil ekstraksi zip, dan tidak terhapus oleh `xattr -c` bila
 * hanya file yang dibersihkan — bundle `.app`-nya juga harus kena.
 *
 * Hook ini dipanggil sebelum `doSignAfterPack`, jadi berlaku untuk CI maupun
 * build lokal. Ekstensi .cjs dipakai karena `desktop/package.json` bertipe
 * "module" (ESM).
 */
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

/** Cari semua bundle `.app` (termasuk yang bersarang) di dalam satu folder. */
function findAppBundles(dir, acc = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return acc;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const full = path.join(dir, entry.name);
    if (entry.name.endsWith('.app')) acc.push(full);
    findAppBundles(full, acc);
  }
  return acc;
}

module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin') {
    return;
  }

  const appName = context.packager.appInfo.productFilename || 'WArsip';
  const appPath = path.join(context.appOutDir, `${appName}.app`);
  const targets = [appPath, ...findAppBundles(path.join(appPath, 'Contents', 'Frameworks'))];

  for (const target of targets) {
    execFileSync('xattr', ['-cr', target], { stdio: 'inherit' });
  }
  console.log(`  • afterPack: xattr -cr pada ${targets.length} bundle (sebelum signing)`);
};
