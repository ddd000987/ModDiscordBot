import fs from 'node:fs';
import path from 'node:path';
import { unzipSync } from 'fflate';
import { StoreError } from './errors.ts';

export const DEFAULT_MAX_UNPACKED_BYTES = 50 * 1024 * 1024; // 50 MB
export const DEFAULT_MAX_FILES = 2_000;

export interface ZipLimits {
  maxUnpackedBytes?: number;
  maxFiles?: number;
}

function validateZipEntryPath(entryName: string, resolvedDest: string): string | null {
  if (!entryName || entryName.includes('\0')) {
    throw new StoreError('INVALID_PACKAGE', `Invalid archive path: "${entryName}"`);
  }

  // Reject absolute paths (POSIX, UNC, or Windows drive letters)
  if (
    entryName.startsWith('/') ||
    entryName.startsWith('\\') ||
    /^[a-zA-Z]:/.test(entryName) ||
    path.isAbsolute(entryName)
  ) {
    throw new StoreError('INVALID_PACKAGE', `Archive contains absolute path: "${entryName}"`);
  }

  const normalized = entryName.replaceAll('\\', '/');
  const segments = normalized.split('/');
  if (segments.some((seg) => seg === '..')) {
    throw new StoreError('INVALID_PACKAGE', `Archive contains path traversal: "${entryName}"`);
  }

  // Directory entry
  if (normalized.endsWith('/')) {
    return null;
  }

  const cleanSegments = segments.filter((seg) => seg.length > 0 && seg !== '.');
  if (cleanSegments.length === 0) {
    return null;
  }

  const targetPath = path.resolve(resolvedDest, ...cleanSegments);
  const rel = path.relative(resolvedDest, targetPath);
  if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new StoreError('INVALID_PACKAGE', `Archive entry escapes destination: "${entryName}"`);
  }

  return targetPath;
}

/**
 * Safely extract a ZIP archive into `destDir` using `fflate`.
 * Enforces guards against absolute paths, path traversal (`..`),
 * unpacked size limits, and file count limits.
 */
export function extractZipSafe(
  zipBytes: Uint8Array,
  destDir: string,
  limits?: ZipLimits,
): void {
  const maxBytes = limits?.maxUnpackedBytes ?? DEFAULT_MAX_UNPACKED_BYTES;
  const maxFiles = limits?.maxFiles ?? DEFAULT_MAX_FILES;
  const resolvedDest = path.resolve(destDir);

  let declaredFiles = 0;
  let declaredBytes = 0;
  let filterError: StoreError | null = null;

  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(zipBytes, {
      filter(file) {
        if (filterError) return false;
        try {
          const target = validateZipEntryPath(file.name, resolvedDest);
          if (target === null) {
            return false;
          }
          declaredFiles += 1;
          if (declaredFiles > maxFiles) {
            throw new StoreError(
              'INVALID_PACKAGE',
              `Archive exceeds maximum file count (${maxFiles})`,
            );
          }
          declaredBytes += file.originalSize;
          if (declaredBytes > maxBytes) {
            throw new StoreError(
              'INVALID_PACKAGE',
              `Archive exceeds maximum unpacked size (${maxBytes} bytes)`,
            );
          }
          return true;
        } catch (err) {
          filterError =
            err instanceof StoreError
              ? err
              : new StoreError('INVALID_PACKAGE', err instanceof Error ? err.message : String(err));
          return false;
        }
      },
    });
  } catch (err) {
    if (filterError) throw filterError;
    throw new StoreError(
      'INVALID_PACKAGE',
      `Failed to unpack archive: ${err instanceof Error ? err.message : String(err)}`,
      { cause: err },
    );
  }

  if (filterError) {
    throw filterError;
  }

  let actualFiles = 0;
  let actualBytes = 0;
  const filesToWrite: Array<{ targetPath: string; content: Uint8Array }> = [];

  for (const [entryName, content] of Object.entries(entries)) {
    const targetPath = validateZipEntryPath(entryName, resolvedDest);
    if (targetPath === null) continue;

    actualFiles += 1;
    if (actualFiles > maxFiles) {
      throw new StoreError('INVALID_PACKAGE', `Archive exceeds maximum file count (${maxFiles})`);
    }
    actualBytes += content.byteLength;
    if (actualBytes > maxBytes) {
      throw new StoreError(
        'INVALID_PACKAGE',
        `Archive exceeds maximum unpacked size (${maxBytes} bytes)`,
      );
    }
    filesToWrite.push({ targetPath, content });
  }

  try {
    fs.mkdirSync(resolvedDest, { recursive: true });
    for (const { targetPath, content } of filesToWrite) {
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      fs.writeFileSync(targetPath, content);
    }
  } catch (err) {
    throw new StoreError(
      'DISK',
      `Failed to write extracted files: ${err instanceof Error ? err.message : String(err)}`,
      { cause: err },
    );
  }
}
