// Cifrado de los datos en el navegador (Web Crypto API).
// AES-GCM 256 con clave derivada de la contraseña mediante PBKDF2-SHA256.
// Formato del sobre (datos.enc): { v, kdf, iter, salt, iv, ct } con campos en base64.
// tools/datos.py usa exactamente el mismo formato.

const ITERATIONS = 600_000;
const te = new TextEncoder();
const td = new TextDecoder();

export function bytesToB64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

export function b64ToBytes(b64) {
  const s = atob(b64.replace(/\s/g, ''));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export async function createKey(password, salt = crypto.getRandomValues(new Uint8Array(16)), iterations = ITERATIONS) {
  const base = await crypto.subtle.importKey('raw', te.encode(password), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
  return { key, salt: bytesToB64(salt), iterations };
}

export const keyForEnvelope = (password, env) => createKey(password, b64ToBytes(env.salt), env.iter);

export const sameKdf = (k, env) => k.salt === env.salt && k.iterations === env.iter;

export async function encrypt(k, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k.key, te.encode(JSON.stringify(obj)));
  return { v: 1, kdf: 'PBKDF2-SHA256', iter: k.iterations, salt: k.salt, iv: bytesToB64(iv), ct: bytesToB64(new Uint8Array(ct)) };
}

export async function decrypt(k, env) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBytes(env.iv) }, k.key, b64ToBytes(env.ct));
  return JSON.parse(td.decode(pt));
}
