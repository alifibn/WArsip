import path from 'node:path';
import { env, THUMBNAIL_DIR } from '../config/env.js';

/**
 * Cek kesehatan microservice Python (dipakai halaman Settings & health check).
 */
export async function checkPythonHealth(timeoutMs = 2500) {
  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${env.python.url}/health`, { signal: controller.signal });
    if (!response.ok) {
      return { ok: false, latencyMs: Date.now() - startedAt, error: `HTTP ${response.status}` };
    }
    const data = await response.json();
    return { ok: true, latencyMs: Date.now() - startedAt, ...data };
  } catch (error) {
    return { ok: false, latencyMs: Date.now() - startedAt, error: error.message };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Kirim file ke microservice Python untuk ekstraksi metadata + thumbnail.
 * Mengembalikan null jika service tidak tersedia / gagal (pemanggil memakai fallback).
 */
export async function processWithPython({ absoluteFilePath, thumbnailFileName = null, timeoutMs = 30000 }) {
  if (!absoluteFilePath) return null;
  const thumbnailPath = thumbnailFileName
    ? path.join(env.storageRoot, THUMBNAIL_DIR, thumbnailFileName)
    : null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${env.python.url}/api/process`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(env.python.key ? { 'X-Service-Key': env.python.key } : {}),
      },
      body: JSON.stringify({ file_path: absoluteFilePath, thumbnail_path: thumbnailPath }),
      signal: controller.signal,
    });
    if (!response.ok) return null;
    const data = await response.json();
    if (!data || data.ok !== true) return null;
    return { ...data, thumbnail_abs_path: data.thumbnail_created ? thumbnailPath : null };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
