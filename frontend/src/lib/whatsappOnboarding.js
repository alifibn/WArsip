/**
 * Helper status onboarding "Hubungkan Nomor WhatsApp" (opsional).
 *
 * Status "Nanti saja" disimpan di `sessionStorage` (bukan `localStorage`)
 * sehingga:
 *  - selama sesi browser yang sama user tidak diganggu pop-up berulang saat
 *    berpindah halaman;
 *  - saat logout lalu login ulang, status direset → pop-up kembali mengingatkan
 *    dengan ramah bila nomor WhatsApp belum juga ditambahkan.
 */
export const WA_ONBOARDING_SKIP_KEY = 'warsip_wa_onboarding_dismissed_v1';

export function isWhatsappOnboardingDismissed() {
  try {
    return sessionStorage.getItem(WA_ONBOARDING_SKIP_KEY) === '1';
  } catch {
    return false;
  }
}

export function dismissWhatsappOnboarding() {
  try {
    sessionStorage.setItem(WA_ONBOARDING_SKIP_KEY, '1');
  } catch {
    /* penyimpanan tidak tersedia — abaikan */
  }
}

export function resetWhatsappOnboardingDismissed() {
  try {
    sessionStorage.removeItem(WA_ONBOARDING_SKIP_KEY);
  } catch {
    /* abaikan */
  }
}

/** Event internal agar panel Pengaturan Akun langsung memuat ulang daftar nomor. */
export const WA_NUMBERS_UPDATED_EVENT = 'warsip:whatsapp-numbers-updated';

export function emitWhatsappNumbersUpdated() {
  try {
    window.dispatchEvent(new CustomEvent(WA_NUMBERS_UPDATED_EVENT));
  } catch {
    /* abaikan */
  }
}
