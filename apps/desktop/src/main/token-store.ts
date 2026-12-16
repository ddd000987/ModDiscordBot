import fs from 'node:fs';
import path from 'node:path';
import type { TokenStatus } from '../shared/types.ts';

export const SECRETS_FILE = 'secrets.json';

export interface TokenCipher {
  isAvailable(): boolean;
  encrypt(plainText: string): Buffer;
  decrypt(encrypted: Buffer): string;
}

export interface TokenStore {
  loadToken(): string | null;
  saveToken(token: string): TokenStatus;
  clearToken(): TokenStatus;
  getStatus(): TokenStatus;
}

interface SecretsPayload {
  version: 1;
  token: string;
}

export function getTokenHint(token: string | null): string | null {
  if (!token) return null;
  const trimmed = token.trim();
  if (!trimmed) return null;
  return trimmed.slice(-4);
}

export function createTokenStore(dataDir: string, cipher: TokenCipher): TokenStore {
  const filePath = path.join(dataDir, SECRETS_FILE);

  function loadToken(): string | null {
    if (!cipher.isAvailable()) return null;
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<SecretsPayload>;
      if (typeof parsed.token !== 'string' || parsed.token.length === 0) {
        return null;
      }
      const decrypted = cipher.decrypt(Buffer.from(parsed.token, 'base64')).trim();
      return decrypted.length > 0 ? decrypted : null;
    } catch {
      return null;
    }
  }

  function saveToken(token: string): TokenStatus {
    const trimmed = token.trim();
    if (!trimmed) {
      return clearToken();
    }
    if (!cipher.isAvailable()) {
      throw new Error('OS encryption (safeStorage) is not available');
    }
    fs.mkdirSync(dataDir, { recursive: true });
    const encrypted = cipher.encrypt(trimmed);
    const payload: SecretsPayload = {
      version: 1,
      token: encrypted.toString('base64'),
    };
    fs.writeFileSync(filePath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
    return {
      hasToken: true,
      hint: getTokenHint(trimmed),
    };
  }

  function clearToken(): TokenStatus {
    try {
      fs.unlinkSync(filePath);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw err;
      }
    }
    return { hasToken: false, hint: null };
  }

  function getStatus(): TokenStatus {
    const token = loadToken();
    return {
      hasToken: token !== null,
      hint: getTokenHint(token),
    };
  }

  return {
    loadToken,
    saveToken,
    clearToken,
    getStatus,
  };
}
