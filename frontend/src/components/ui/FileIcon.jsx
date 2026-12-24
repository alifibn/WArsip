import { File, FileArchive, FileAudio, FileImage, FileJson, FileSpreadsheet, FileText, FileVideo } from 'lucide-react';
import { cn } from '../../lib/cn';

const STYLES = {
  pdf: { Icon: FileText, text: 'text-[#a4483e] dark:text-[#d98d80]', bg: 'bg-[#f7e9e6] dark:bg-[#2a1f1d]' },
  word: { Icon: FileText, text: 'text-[#3f5f87] dark:text-[#8fb0d6]', bg: 'bg-[#e9eef6] dark:bg-[#1d2530]' },
  sheet: { Icon: FileSpreadsheet, text: 'text-[#2f6b4f] dark:text-[#84b399]', bg: 'bg-[#e6f0ea] dark:bg-[#1d2a23]' },
  slide: { Icon: FileText, text: 'text-[#9a5a2c] dark:text-[#d3a078]', bg: 'bg-[#f6ece1] dark:bg-[#2b241c]' },
  image: { Icon: FileImage, text: 'text-[#4f6f63] dark:text-[#8fb8a7]', bg: 'bg-[#eaf0ec] dark:bg-[#1d2823]' },
  video: { Icon: FileVideo, text: 'text-[#556a86] dark:text-[#9db3cf]', bg: 'bg-[#ebeff5] dark:bg-[#1e242c]' },
  audio: { Icon: FileAudio, text: 'text-[#7a5f80] dark:text-[#b9a1c1]', bg: 'bg-[#f2ecf3] dark:bg-[#272029]' },
  archive: { Icon: FileArchive, text: 'text-[#8a6a2f] dark:text-[#c7a567]', bg: 'bg-[#f6eedb] dark:bg-[#2b2418]' },
  json: { Icon: FileJson, text: 'text-[#6b6760] dark:text-[#c0bbb2]', bg: 'bg-[#f1efe9] dark:bg-[#24231f]' },
  text: { Icon: FileText, text: 'text-[#6b6760] dark:text-[#c0bbb2]', bg: 'bg-[#f1efe9] dark:bg-[#24231f]' },
  other: { Icon: File, text: 'text-faint', bg: 'bg-surface-muted' },
};

const EXTENSION_STYLE = {
  pdf: 'pdf',
  doc: 'word',
  docx: 'word',
  odt: 'word',
  rtf: 'word',
  xls: 'sheet',
  xlsx: 'sheet',
  csv: 'sheet',
  ppt: 'slide',
  pptx: 'slide',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  gif: 'image',
  webp: 'image',
  svg: 'image',
  bmp: 'image',
  tif: 'image',
  tiff: 'image',
  heic: 'image',
  avif: 'image',
  mp4: 'video',
  mov: 'video',
  mkv: 'video',
  webm: 'video',
  avi: 'video',
  mp3: 'audio',
  wav: 'audio',
  ogg: 'audio',
  m4a: 'audio',
  flac: 'audio',
  zip: 'archive',
  rar: 'archive',
  '7z': 'archive',
  tar: 'archive',
  gz: 'archive',
  json: 'json',
  txt: 'text',
  md: 'text',
  log: 'text',
  xml: 'text',
  yml: 'text',
  yaml: 'text',
};

export function fileStyle(extension = '', kind = '') {
  const key = EXTENSION_STYLE[String(extension).toLowerCase()] || (kind && STYLES[kind] ? kind : 'other');
  return STYLES[key] || STYLES.other;
}

export function FileIcon({ extension, kind, size = 15, className }) {
  const style = fileStyle(extension, kind);
  const Icon = style.Icon;
  return <Icon size={size} strokeWidth={1.7} className={cn(style.text, className)} />;
}

export function FileTypeBadge({ extension, kind, size = 'md', className }) {
  const style = fileStyle(extension, kind);
  const Icon = style.Icon;
  const dimensions = {
    sm: 'h-7 w-7 rounded-lg',
    md: 'h-9 w-9 rounded-[10px]',
    lg: 'h-11 w-11 rounded-xl',
  };
  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center border border-black/[0.045] dark:border-white/[0.05]',
        dimensions[size] || dimensions.md,
        style.bg,
        className,
      )}
    >
      <Icon size={size === 'sm' ? 13 : size === 'lg' ? 18 : 16} strokeWidth={1.7} className={style.text} />
    </span>
  );
}
