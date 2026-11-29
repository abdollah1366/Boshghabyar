import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const dbPath = resolve(process.env.DATABASE_PATH ?? resolve(here, '../data/boshghabyar.db'));
const AVATAR_DIR = resolve(dirname(dbPath), 'avatars');

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MIME: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

function ensureDir(): void {
  mkdirSync(AVATAR_DIR, { recursive: true });
}

/** تصویر متخصص را روی دیسک ذخیره می‌کند و نشانی عمومی آن را برمی‌گرداند */
export function saveAvatar(userId: string, buffer: Buffer, mime: string): string {
  ensureDir();
  const ext = EXT[mime] ?? 'jpg';
  // نسخه‌های قبلی با پسوند دیگر را پاک کن
  for (const f of readdirSync(AVATAR_DIR)) {
    if (f.startsWith(`${userId}.`)) {
      try { unlinkSync(resolve(AVATAR_DIR, f)); } catch { /* ignore */ }
    }
  }
  const filename = `${userId}.${ext}`;
  writeFileSync(resolve(AVATAR_DIR, filename), buffer);
  return `/api/avatars/${filename}?v=${Date.now()}`;
}

export function readAvatar(filename: string): { buffer: Buffer; mime: string } | null {
  if (!/^[a-zA-Z0-9-]+\.(jpg|png|webp)$/.test(filename)) return null;
  const path = resolve(AVATAR_DIR, filename);
  if (!path.startsWith(AVATAR_DIR) || !existsSync(path)) return null;
  const ext = filename.split('.').pop() ?? 'jpg';
  return { buffer: readFileSync(path), mime: MIME[ext] ?? 'image/jpeg' };
}
