import { brokeredPreviewStorage, type PreviewAuthStorage } from './previewAuthStorage';

const COOKIE_CHUNK_SIZE = 3500;
const COOKIE_MAX_AGE = 31536000; // 1 year
const SIGNED_OUT_COOKIE = 'mma_auth_signed_out';
const MAKEMEARTIST_DOMAIN = '.makemeartist.com';

function isMakemeartistHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === 'makemeartist.com' || h.endsWith('.makemeartist.com');
}

function readCookieMap(): Map<string, string> {
  const map = new Map<string, string>();
  if (typeof document === 'undefined' || !document.cookie) return map;
  for (const part of document.cookie.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const rawName = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    if (!rawName) continue;
    try {
      map.set(decodeURIComponent(rawName), rawVal);
    } catch {
      map.set(rawName, rawVal);
    }
  }
  return map;
}

function setDomainCookie(name: string, encodedValue: string, maxAge = COOKIE_MAX_AGE) {
  if (typeof document === 'undefined') return;
  const attrs = `Domain=${MAKEMEARTIST_DOMAIN}; Path=/; Secure; SameSite=Lax; Max-Age=${maxAge}`;
  document.cookie = `${encodeURIComponent(name)}=${encodedValue}; ${attrs}`;
}

function clearDomainCookie(name: string) {
  if (typeof document === 'undefined') return;
  const attrs = `Domain=${MAKEMEARTIST_DOMAIN}; Path=/; Secure; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`;
  document.cookie = `${encodeURIComponent(name)}=; ${attrs}`;
}

function clearAllKeyCookies(key: string, cookies: Map<string, string>) {
  clearDomainCookie(key);
  clearDomainCookie(`${key}.chunks`);
  for (const name of cookies.keys()) {
    if (name.startsWith(`${key}.`)) {
      clearDomainCookie(name);
    }
  }
}

function readChunkedCookie(key: string): string | null {
  const cookies = readCookieMap();
  if (cookies.get(SIGNED_OUT_COOKIE) === '1') {
    return null;
  }

  const chunkCountRaw = cookies.get(`${key}.chunks`);
  if (chunkCountRaw) {
    const count = Number.parseInt(chunkCountRaw, 10);
    if (Number.isFinite(count) && count > 0) {
      let combined = '';
      for (let i = 0; i < count; i++) {
        const part = cookies.get(`${key}.${i}`);
        if (part === undefined) return null;
        combined += part;
      }
      try {
        return decodeURIComponent(combined);
      } catch {
        return combined;
      }
    }
  }

  const single = cookies.get(key);
  if (single !== undefined) {
    try {
      return decodeURIComponent(single);
    } catch {
      return single;
    }
  }

  return null;
}

function writeChunkedCookie(key: string, value: string) {
  const cookies = readCookieMap();
  clearAllKeyCookies(key, cookies);
  clearDomainCookie(SIGNED_OUT_COOKIE);

  const encoded = encodeURIComponent(value);
  if (encoded.length <= COOKIE_CHUNK_SIZE) {
    setDomainCookie(key, encoded);
    return;
  }

  const chunks: string[] = [];
  for (let i = 0; i < encoded.length; i += COOKIE_CHUNK_SIZE) {
    chunks.push(encoded.slice(i, i + COOKIE_CHUNK_SIZE));
  }
  setDomainCookie(`${key}.chunks`, String(chunks.length));
  chunks.forEach((chunk, index) => {
    setDomainCookie(`${key}.${index}`, chunk);
  });
}

function readLocalSafe(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeLocalSafe(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // ignore storage quota errors
  }
}

function removeLocalSafe(key: string) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

/**
 * Shares Supabase Auth session across *.makemeartist.com subdomains via
 * Domain=.makemeartist.com cookies (chunked <= 3500 bytes) + localStorage mirror.
 * Falls back to brokeredPreviewStorage() on localhost / preview hosts.
 */
export function crossSubdomainStorage(): PreviewAuthStorage | undefined {
  if (typeof window === 'undefined') return undefined;

  if (!isMakemeartistHost(window.location.hostname)) {
    return brokeredPreviewStorage();
  }

  return {
    getItem: (key: string) => {
      const cookies = readCookieMap();
      if (cookies.get(SIGNED_OUT_COOKIE) === '1') {
        removeLocalSafe(key);
        return null;
      }

      const fromCookie = readChunkedCookie(key);
      if (fromCookie !== null) {
        if (readLocalSafe(key) !== fromCookie) {
          writeLocalSafe(key, fromCookie);
        }
        return fromCookie;
      }

      // First load migration: promote an existing localStorage session to shared domain cookies
      const fromLocal = readLocalSafe(key);
      if (fromLocal !== null) {
        writeChunkedCookie(key, fromLocal);
        return fromLocal;
      }

      return null;
    },

    setItem: (key: string, value: string) => {
      writeChunkedCookie(key, value);
      writeLocalSafe(key, value);
    },

    removeItem: (key: string) => {
      const cookies = readCookieMap();
      clearAllKeyCookies(key, cookies);
      removeLocalSafe(key);
      // Mark explicit sign-out across *.makemeartist.com so stale localStorage on another subdomain cannot revive the session
      if (key.includes('auth-token')) {
        setDomainCookie(SIGNED_OUT_COOKIE, '1');
      }
    },
  };
}
