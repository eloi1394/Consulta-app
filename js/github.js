// Lectura/escritura de un único archivo en un repo de GitHub vía la API REST (Contents API).
// No necesita git en el Mac: solo un token "fine-grained" con permiso Contents: Read & write
// limitado al repo privado de datos (y Issues: Read & write para enviar incidencias desde la app).

import { bytesToB64, b64ToBytes } from './crypto.js';

const API = 'https://api.github.com';

export class GitHubStore {
  constructor({ owner, repo, token, path = 'datos.enc', branch = 'main' }) {
    Object.assign(this, { owner, repo, token, path: path || 'datos.enc', branch: branch || 'main' });
  }

  #headers(json) {
    return {
      Authorization: `Bearer ${this.token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(json ? { 'Content-Type': 'application/json' } : {}),
    };
  }

  #repoUrl() {
    return `${API}/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}`;
  }

  #fileUrl() {
    return `${this.#repoUrl()}/contents/${this.path.split('/').map(encodeURIComponent).join('/')}`;
  }

  /** Comprueba acceso al repo. Devuelve { private, defaultBranch }. */
  async checkRepo() {
    const r = await fetch(this.#repoUrl(), { headers: this.#headers(), cache: 'no-store' });
    if (!r.ok) throw await httpError(r, 'No se puede acceder al repositorio');
    const j = await r.json();
    return { private: j.private, defaultBranch: j.default_branch };
  }

  /** Devuelve { text, sha } o null si el archivo no existe. */
  async read() {
    const url = `${this.#fileUrl()}?ref=${encodeURIComponent(this.branch)}`;
    const r = await fetch(url, { headers: this.#headers(), cache: 'no-store' });
    if (r.status === 404) return null;
    if (!r.ok) throw await httpError(r);
    const j = await r.json();
    if (!j.content && j.size > 0) throw new Error('El archivo de datos supera 1 MB (límite de esta API).');
    return { text: new TextDecoder().decode(b64ToBytes(j.content || '')), sha: j.sha };
  }

  /** Crea/actualiza el archivo. Si sha no coincide con el remoto, GitHub responde 409/422. Devuelve el nuevo sha. */
  async write(text, sha, message) {
    const body = { message, branch: this.branch, content: bytesToB64(new TextEncoder().encode(text)) };
    if (sha) body.sha = sha;
    const r = await fetch(this.#fileUrl(), { method: 'PUT', headers: this.#headers(true), body: JSON.stringify(body) });
    if (!r.ok) throw await httpError(r);
    return (await r.json()).content.sha;
  }

  /** Crea una incidencia (issue) desde la app. El token necesita además «Issues: Read & write». Devuelve su número. */
  async createIssue({ title, body, labels = [] }) {
    const r = await fetch(`${this.#repoUrl()}/issues`, { method: 'POST', headers: this.#headers(true), body: JSON.stringify({ title, body, labels }) });
    if (!r.ok) throw await httpError(r, 'No se pudo enviar la incidencia');
    return (await r.json()).number;
  }
}

async function httpError(r, prefix = 'GitHub') {
  let msg = '';
  try { msg = (await r.json()).message || ''; } catch { /* sin cuerpo */ }
  const hints = { 401: 'token no válido o caducado', 403: 'el token no tiene permiso', 404: 'repo o archivo no encontrado' };
  const e = new Error(`${prefix}: ${r.status} ${hints[r.status] || msg}`.trim());
  e.status = r.status;
  return e;
}
