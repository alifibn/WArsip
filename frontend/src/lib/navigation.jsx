import { FileText, FolderTree, Images, LayoutDashboard, MessageCircle, Settings, UploadCloud } from 'lucide-react';

export const NAV_SECTIONS = [
  {
    label: 'Workspace',
    items: [
      { to: '/dashboard', label: 'Ringkasan', icon: LayoutDashboard, end: true },
      { to: '/whatsapp', label: 'WhatsApp', icon: MessageCircle, showWhatsAppStatus: true, adminOnly: true },
      { to: '/arsip', label: 'Arsip Folder', icon: FolderTree },
    ],
  },
  {
    label: 'Pustaka',
    items: [
      { to: '/dokumen', label: 'Dokumen', icon: FileText },
      { to: '/media', label: 'Gambar & Media', icon: Images },
    ],
  },
  {
    label: 'Sistem',
    items: [
      { to: '/unggah', label: 'Unggah File', icon: UploadCloud },
      { to: '/pengaturan', label: 'Pengaturan', icon: Settings, adminOnly: true },
    ],
  },
];

export const PAGE_META = {
  '/dashboard': { title: 'Ringkasan', section: 'Workspace' },
  '/whatsapp': { title: 'WhatsApp', section: 'Workspace' },
  '/arsip': { title: 'Arsip Folder', section: 'Workspace' },
  '/dokumen': { title: 'Dokumen', section: 'Pustaka' },
  '/media': { title: 'Gambar & Media', section: 'Pustaka' },
  '/unggah': { title: 'Unggah File', section: 'Sistem' },
  '/pengaturan': { title: 'Pengaturan', section: 'Sistem' },
  '/account': { title: 'Pengaturan Akun', section: 'Akun' },
};
