import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const dbPath = resolve(process.env.DATABASE_PATH ?? resolve(here, '../data/boshghabyar.db'));
const DIR = resolve(dirname(dbPath), 'message_attachments');

const MAX_BYTES = 3 * 1024 * 1024; // کمتر از ۳ مگابایت

export const MESSAGE_ATTACHMENT_MAX_BYTES = MAX_BYTES;

export function sanitizeName(name: string): string {
  return (name || 'file').replace(/[^\w.\-() \u0600-\u06FF]/g, '_').slice(0, 120);
}

export function kindOf(mime: string): string {
  if (mime.startsWith('image/')) return 'image';
  if (mime === 'application/pdf' || mime.startsWith('text/')) return 'document';
  return 'file';
}

export function saveMessageAttachment(id: string, buffer: Buffer, name: string, mime: string): { path: string; name: string; mime: string; kind: string } {
  if (buffer.length === 0 || buffer.length > MAX_BYTES) throw new Error('حجم فایل باید کمتر از ۳ مگابایت باشد');
  mkdirSync(DIR, { recursive: true });
  const safeName = sanitizeName(name);
  const filename = `${id}__${safeName}`;
  writeFileSync(resolve(DIR, filename), buffer);
  return { path: `/api/messages/attachments/${filename}`, name: safeName, mime: mime || 'application/octet-stream', kind: kindOf(mime) };
}

export function readMessageAttachment(filename: string): { buffer: Buffer; mime: string; name: string } | null {
  if (filename.includes('..') || filename.includes('/') || filename.includes('\\')) return null;
  const path = resolve(DIR, filename);
  if (!path.startsWith(DIR) || !existsSync(path)) return null;
  const buffer = readFileSync(path);
  // نام واقعی بعد از __
  const displayName = filename.includes('__') ? filename.split('__').slice(1).join('__') : filename;
  return { buffer, mime: guessMime(filename), name: displayName };
}

function guessMime(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  const map: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', pdf: 'application/pdf', txt: 'text/plain', csv: 'text/csv', json: 'application/json' };
  return map[ext] ?? 'application/octet-stream';
}
