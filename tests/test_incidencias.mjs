// Pruebas de las incidencias desde la app (js/incidencias.js) y de su envío a GitHub. Ejecutar: node tests/test_incidencias.mjs
import {
  validarIncidencia, construirIssue, describirDispositivo, motivoFallo, colaIncidencias, CAMPOS,
} from '../js/incidencias.js';
import { GitHubStore } from '../js/github.js';

let fallos = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'ok' : 'FALLO'} - ${msg}`); if (!cond) fallos += 1; };

// ---------- validación: obliga a dar contexto ----------
const fallo = {
  tipo: 'bug', titulo: 'La comisión no se actualiza', importancia: 'bloquea', pantalla: 'clinicas',
  haciendo: 'Cambiar el porcentaje de una clínica', paso: 'Las sesiones siguen con la comisión antigua',
  esperaba: 'Que las sesiones nuevas usen el porcentaje nuevo', ejemplo: 'Sesión del 3/12 con M. G.',
};
ok(validarIncidencia(fallo) === null, 'un fallo bien contado es válido');
ok(validarIncidencia({ ...fallo, tipo: 'x' }), 'tipo desconocido: error');
ok(validarIncidencia({ ...fallo, titulo: '  ' }), 'sin resumen: error');
ok(/Qué ha pasado/.test(validarIncidencia({ ...fallo, paso: 'no va' }) || ''), 'respuesta demasiado corta: pide más y dice dónde');
ok(validarIncidencia({ ...fallo, ejemplo: '' }) === null, 'el ejemplo es opcional');
const mejora = { tipo: 'mejora', titulo: 'Revisar número pacientes', haciendo: 'Cuento a mano los pacientes de cada mes', paraQue: '' };
ok(/para qué/.test(validarIncidencia(mejora) || ''), 'una mejora sin «para qué» no se acepta');
ok(validarIncidencia({ ...mejora, paraQue: 'Ver cuántos pacientes activos tengo cada mes sin contarlos' }) === null, 'mejora con motivo: válida');
ok(validarIncidencia({ tipo: 'duda', titulo: 'Facturas', haciendo: 'Marcar como facturadas las sesiones de una clínica' }) === null, 'una duda solo pide qué intentaba hacer');
ok(Object.values(CAMPOS).every((cs) => cs.some(([n]) => n === 'haciendo')), 'todos los tipos preguntan qué se intentaba hacer');

// ---------- la incidencia ----------
const ctx = { version: '0.9.4', pantalla: 'Clínicas', fecha: new Date(2026, 11, 13, 9, 5), dispositivo: 'Mac · Safari · 1440×900', sincronizacion: 'ok' };
const i = construirIssue(fallo, ctx);
ok(i.title === '[Fallo] La comisión no se actualiza', `título con el tipo delante (${i.title})`);
ok(i.labels.join() === 'bug,urgente', 'etiquetas: tipo y urgente si bloquea');
ok(construirIssue({ ...fallo, importancia: 'molesta' }, ctx).labels.join() === 'bug', 'sin «urgente» si no bloquea');
ok(i.body.includes('**Pantalla:** Clínicas') && i.body.includes('**Importancia:** Me bloquea'), 'cuerpo: pantalla e importancia');
ok(i.body.includes('### ¿Qué ha pasado?\nLas sesiones siguen con la comisión antigua'), 'cuerpo: cada respuesta bajo su pregunta');
ok(i.body.includes('v0.9.4 · 2026-12-13 09:05 · Mac · Safari · 1440×900 · sincronización: ok'), 'cuerpo: contexto automático');
ok(!construirIssue({ ...fallo, ejemplo: '' }, ctx).body.includes('ejemplo concreto'), 'sin ejemplo: no sale la sección vacía');
ok(!construirIssue({ ...mejora, paraQue: 'x'.repeat(20) }, ctx).body.includes('¿Qué ha pasado?'), 'una mejora no lleva las preguntas de un fallo');
const conArroba = construirIssue({ ...fallo, titulo: 'Avisar a @alguien', paso: 'Escribí @otro en las notas' }, ctx);
ok(!/@[a-z]/i.test(conArroba.title + conArroba.body), 'las @menciones no avisan a nadie en GitHub');
ok(construirIssue({ ...fallo, titulo: 'x'.repeat(500) }, ctx).title.length <= 200, 'título limitado');

// ---------- dispositivo y errores ----------
ok(describirDispositivo('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15', 1440, 900) === 'Mac · Safari · 1440×900', 'dispositivo: Mac con Safari');
ok(describirDispositivo('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1') === 'iOS · Safari', 'dispositivo: iPhone');
ok(describirDispositivo('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36 Edg/131.0', 1920, 1080) === 'Windows · Edge · 1920×1080', 'dispositivo: Edge en Windows');
ok(/Issues: Read & write/.test(motivoFallo({ status: 403 })), 'sin permiso: explica qué añadir al token');
ok(/conexión/.test(motivoFallo(new TypeError('Failed to fetch'))), 'sin conexión: lo dice');

// ---------- envío a GitHub ----------
const llamadas = [];
globalThis.fetch = async (url, opts = {}) => {
  llamadas.push({ url, opts });
  const res = (status, body) => ({ ok: status < 300, status, json: async () => body });
  if (url.endsWith('/issues') && opts.method === 'POST') return opts.headers.Authorization === 'Bearer bueno' ? res(201, { number: 7 }) : res(403, { message: 'Resource not accessible by personal access token' });
  return res(404, {});
};
const n = await new GitHubStore({ owner: 'yo', repo: 'datos-privados', token: 'bueno' }).createIssue(i);
const l = llamadas.at(-1);
ok(n === 7, 'createIssue devuelve el número de la incidencia');
ok(l.url === 'https://api.github.com/repos/yo/datos-privados/issues', 'se crea en el repo de datos configurado (privado)');
ok(JSON.parse(l.opts.body).labels.join() === 'bug,urgente', 'se envían título, cuerpo y etiquetas');
let err = null;
try { await new GitHubStore({ owner: 'yo', repo: 'datos-privados', token: 'sin-issues' }).createIssue(i); } catch (e) { err = e; }
ok(err?.status === 403 && /Issues/.test(motivoFallo(err)), 'token sin permiso de Issues: error 403 con explicación');

// ---------- cola de envío ----------
{
  let lista = [];
  const enviadasA = [];
  let falla = null;
  const gh = { createIssue: async (iss) => { await null; if (falla) throw falla; enviadasA.push(iss.title); return enviadasA.length; } };
  let conectado = true;
  const enviar = colaIncidencias({
    pendientes: () => lista,
    remoto: () => (conectado ? gh : null),
    quitar: async (id) => { lista = lista.filter((x) => x.id !== id); },
  });
  const nueva = (id) => lista.push({ id, issue: { title: id } });

  // El fallo de la 0.9.3 sin publicar: al entrar no hay nada pendiente y el envío vacío se quedaba «atascado».
  let r = await enviar();
  ok(r.enviadas === 0 && !r.error, 'sin pendientes: no envía nada');
  nueva('a');
  r = await enviar();
  ok(r.enviadas === 1 && enviadasA.join() === 'a' && !lista.length, 'tras un envío vacío, la siguiente incidencia SÍ se envía');

  nueva('b'); nueva('c');
  r = await enviar();
  ok(r.enviadas === 2 && enviadasA.join() === 'a,b,c', 'envía todas las pendientes, en orden');

  conectado = false; nueva('d');
  r = await enviar();
  ok(r.error?.sinConexion && /no está conectada/.test(motivoFallo(r.error)) && lista.length === 1, 'sin conexión configurada: queda pendiente y lo explica');
  conectado = true;
  falla = Object.assign(new Error('403'), { status: 403 });
  r = await enviar();
  ok(r.error?.status === 403 && lista.length === 1, 'sin permiso: queda pendiente');
  falla = null;
  r = await enviar();
  ok(r.enviadas === 1 && !lista.length, 'al reintentar con permiso, se envía');

  // Dos llamadas a la vez (al entrar y al pulsar Enviar): un solo envío, sin duplicados.
  nueva('e');
  const [r1, r2] = await Promise.all([enviar(), enviar()]);
  ok(r1 === r2 && enviadasA.filter((t) => t === 'e').length === 1, 'llamadas simultáneas: una sola incidencia');

  // Si quitar() no la borrase, no se envía en bucle.
  const enviarRoto = colaIncidencias({ pendientes: () => [{ id: 'x', issue: { title: 'x' } }], remoto: () => gh, quitar: async () => {} });
  r = await enviarRoto();
  ok(r.enviadas === 1 && enviadasA.filter((t) => t === 'x').length === 1, 'nunca envía dos veces la misma');
}

if (fallos) { console.error(`\n${fallos} prueba(s) fallida(s)`); process.exit(1); }
console.log('\nTodas las pruebas de incidencias pasan.');
