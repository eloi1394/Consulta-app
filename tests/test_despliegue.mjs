// Pruebas de despliegue: lo que se publica está completo, funciona desde una subcarpeta (usuario.github.io/consulta-app/)
// y no lleva datos personales ni secretos. Ejecutar: node tests/test_despliegue.mjs
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { join, dirname, posix } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ARCHIVOS_WEB } from '../tools/web.mjs';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
let fallos = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'ok' : 'FALLO'} - ${msg}`); if (!cond) fallos += 1; };
const leer = (p) => readFileSync(join(RAIZ, p), 'utf8');

// ---------- versión ----------
const vCodigo = /VERSION = '([^']+)'/.exec(leer('js/version.js'))?.[1];
const vPublicada = JSON.parse(leer('version.json')).version;
ok(/^\d+\.\d+\.\d+$/.test(vCodigo || ''), `versión con formato X.Y.Z (${vCodigo})`);
ok(vCodigo === vPublicada, `js/version.js (${vCodigo}) y version.json (${vPublicada}) coinciden`);

// ---------- qué se sube al repo (git) ----------
let enRepo = null;
try {
  enRepo = execSync('git ls-files --cached --others --exclude-standard', { cwd: RAIZ, encoding: 'utf8' }).split('\n').filter(Boolean);
} catch { console.log('(sin git: se omiten las comprobaciones del repo)'); }
if (enRepo) {
  const PROHIBIDO = [/^migracion\//, /(^|\/)invoices\//, /\.pdf$/i, /importar\.json$/, /ordenantes\.json$/, /(^|\/)datos\.json$/,
    /\.local\.md$/, /^PLAN\.md$/, /^DECISIONES\.md$/, /\.enc(\.json)?$/, /(^|\/)\.env/, /\.bak$/];
  const malos = enRepo.filter((f) => PROHIBIDO.some((r) => r.test(f)));
  ok(!malos.length, `ningún archivo de datos reales, notas internas o secretos en el repo${malos.length ? `: ${malos.join(', ')}` : ''}`);
  // Contenido: secretos y datos personales con pinta de reales (los de las pruebas son ficticios: 00000000T, ES00…).
  const PATRONES = [
    ['token de GitHub', /\b(ghp|gho|ghu|ghs|github_pat)_[A-Za-z0-9_]{10,}/],
    ['IBAN', /\bES(?!00)\d{2}[ ]?\d{4}[ ]?\d{4}/],
    ['email', /[\w.+-]+@(?!example\.|users\.noreply\.github\.com|anthropic\.com)[\w-]+\.[a-z]{2,}/i],
    ['DNI', /\b(?!(\d)\1{7})\d{8}[A-HJ-NP-TV-Z]\b/],
    ['teléfono', /\b[679]\d{2} ?\d{3} ?\d{3}\b/],
  ];
  const textos = enRepo.filter((f) => /\.(js|mjs|json|html|css|md|py|yml|webmanifest|txt)$/.test(f) && existsSync(join(RAIZ, f)));
  for (const [nombre, re] of PATRONES) {
    const donde = textos.filter((f) => re.test(leer(f)));
    ok(!donde.length, `sin ${nombre} en los archivos del repo${donde.length ? `: ${donde.join(', ')}` : ''}`);
  }
}

// ---------- lo que se publica en Pages ----------
const web = [];
const recorrer = (p) => { if (statSync(join(RAIZ, p)).isDirectory()) readdirSync(join(RAIZ, p)).forEach((x) => recorrer(posix.join(p, x))); else web.push(p); };
ARCHIVOS_WEB.forEach((a) => { ok(existsSync(join(RAIZ, a)), `se publica ${a}`); if (existsSync(join(RAIZ, a))) recorrer(a); });
const enWeb = new Set(web);
if (enRepo) {
  const sinSubir = web.filter((f) => !enRepo.includes(f));
  ok(!sinSubir.length, `todo lo que se publica está en el repo${sinSubir.length ? ` (falta: ${sinSubir.join(', ')})` : ''}`);
}

// Rutas relativas (la app vive en una subcarpeta) y que existen respetando mayúsculas (el servidor de Pages las distingue).
const index = leer('index.html');
const rutasIndex = [...index.matchAll(/\b(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
ok(rutasIndex.every((r) => !r.startsWith('/') && !/^https?:/.test(r)), 'index.html solo usa rutas relativas');
for (const r of rutasIndex) ok(enWeb.has(r), `index.html → ${r} existe`);
const man = JSON.parse(leer('manifest.webmanifest'));
ok(man.start_url === './' && man.scope === './', 'manifest: start_url y scope relativos');
for (const i of man.icons) ok(enWeb.has(i.src), `manifest → ${i.src} existe`);
ok(!/['"`]\/(?!\/)/.test(leer('sw.js')), 'sw.js sin rutas absolutas');

// Todos los import entre módulos apuntan a archivos publicados, con las mayúsculas exactas.
for (const f of web.filter((x) => x.endsWith('.js'))) {
  const src = leer(f);
  const specs = [...src.matchAll(/(?:import|export)\s[^'"]*?from\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g)].map((m) => m[1] || m[2]);
  for (const s of specs) {
    if (!s.startsWith('.')) { ok(false, `${f}: import no relativo "${s}"`); continue; }
    const destino = posix.normalize(posix.join(posix.dirname(f), s));
    if (!enWeb.has(destino)) ok(false, `${f}: importa ${s} → ${destino}, que no se publica o no existe con esas mayúsculas`);
  }
}
ok(true, `imports revisados en ${web.filter((x) => x.endsWith('.js')).length} módulos`);
// fetch() a archivos propios (p. ej. version.json) también relativos y publicados.
for (const f of web.filter((x) => x.endsWith('.js'))) {
  for (const m of leer(f).matchAll(/fetch\(\s*'([^']+)'/g)) {
    if (/^https?:/.test(m[1])) continue;
    ok(!m[1].startsWith('/') && enWeb.has(m[1]), `${f}: fetch('${m[1]}') relativo y publicado`);
  }
}

// ---------- la app se carga sin errores de enlace (con un DOM mínimo de mentira) ----------
const el = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : (k === 'querySelector' ? () => null : () => {})), set: (t, k, v) => { t[k] = v; return true; } });
globalThis.document = { getElementById: el, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] };
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.location = { protocol: 'http:' };
globalThis.window = { addEventListener() {} };
try { await import(pathToFileURL(join(RAIZ, 'js/app.js')).href); ok(true, 'js/app.js y todos sus módulos se cargan'); }
catch (e) { ok(false, `js/app.js no se carga: ${e.message}`); }

console.log(fallos ? `\n${fallos} FALLOS` : '\nTODO OK');
process.exit(fallos ? 1 : 0);
