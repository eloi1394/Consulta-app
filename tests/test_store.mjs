// Pruebas de sincronización con localStorage y GitHub simulados.
const mem = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), _m: m }; };
const remote = { file: null, sha: 0, writes: 0 };
globalThis.fetch = async (url, opts = {}) => {
  const res = (status, body) => ({ ok: status < 300, status, json: async () => body });
  if (!url.includes('/contents/')) return res(200, { private: true, default_branch: 'main' });
  if ((opts.method || 'GET') === 'GET') return remote.file ? res(200, { content: Buffer.from(remote.file).toString('base64'), sha: String(remote.sha), size: 1 }) : res(404, {});
  const b = JSON.parse(opts.body);
  if (remote.file && b.sha !== String(remote.sha)) return res(409, { message: 'sha mismatch' });
  if (!remote.file && b.sha) return res(422, {});
  remote.file = Buffer.from(b.content, 'base64').toString(); remote.sha++; remote.writes++;
  return res(200, { content: { sha: String(remote.sha) } });
};
const { Store } = await import('../js/store.js');
const assert = (c, m) => { if (!c) { console.error('FALLO:', m); process.exit(1); } console.log('ok -', m); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const cfg = JSON.stringify({ owner: 'u', repo: 'r', token: 't' });
const LS_DATA_CLAVE = 'consulta.datos';

// Dispositivo A (Mac)
const lsA = mem(); lsA.setItem('consulta.config', cfg);
globalThis.localStorage = lsA;
const A = new Store();
await A.unlock('contraseña-1');
assert(remote.writes === 1 && A.status === 'ok', 'primer arranque crea datos.enc en GitHub');
await A.update(d => d.pacientes.push({ id: 'p1', nombre: 'Ana', tarifa: 60, activo: true }));
assert(A.status === 'pendiente', 'cambio queda pendiente');
await wait(1700);
assert(A.status === 'ok' && remote.writes === 2, 'cambio subido tras debounce');
assert(!remote.file.includes('Ana'), 'GitHub solo ve datos cifrados');

// Dispositivo B (tu PC) con otro localStorage
const lsB = mem(); lsB.setItem('consulta.config', cfg);
globalThis.localStorage = lsB;
const B = new Store();
let err; try { await B.unlock('mala'); } catch (e) { err = e; }
assert(err?.message === 'Contraseña incorrecta', 'contraseña incorrecta detectada');
await B.unlock('contraseña-1');
assert(B.data.pacientes[0].nombre === 'Ana', 'B descarga los datos de GitHub');
await B.update(d => { d.pacientes[0].tarifa = 70; });
await B.syncNow();
assert(B.status === 'ok', 'B sube cambio');

// A sin cambios locales recibe lo de B
globalThis.localStorage = lsA;
await A.syncNow();
assert(A.data.pacientes[0].tarifa === 70 && A.status === 'ok', 'A descarga el cambio de B');

// Conflicto: ambos cambian
await A.update(d => { d.pacientes[0].tarifa = 80; });
globalThis.localStorage = lsB;
await B.update(d => { d.pacientes[0].tarifa = 90; }); await B.syncNow();
globalThis.localStorage = lsA;
await A.syncNow();
assert(A.status === 'conflicto' && A.hasConflict, 'conflicto detectado, nada pisado');
assert(A.data.pacientes[0].tarifa === 80, 'A conserva su versión local mientras tanto');
await A.resolveConflict('local');
assert(A.status === 'ok', 'resolver conservando local sube');
globalThis.localStorage = lsB; await B.syncNow();
assert(B.data.pacientes[0].tarifa === 80, 'B recibe la resolución');

// Reapertura de A desde localStorage (persistencia)
globalThis.localStorage = lsA;
await A.lock();
const A2 = new Store(); await A2.unlock('contraseña-1');
assert(A2.data.pacientes[0].tarifa === 80 && A2.status === 'ok', 'reabrir conserva datos y estado');

// Cambio de contraseña en A
let e2; try { await A2.cambiarPassword('otra', 'nueva frase larga'); } catch (e) { e2 = e; }
assert(e2?.message === 'La contraseña actual no es correcta', 'cambiar exige la contraseña actual');
await A2.cambiarPassword('contraseña-1', 'nueva frase larga');
await A2.syncNow();
assert(A2.status === 'ok' && !remote.file.includes('Ana'), 'se sube cifrado con la nueva');
await A2.lock();
const A3 = new Store();
let e3; try { await A3.unlock('contraseña-1'); } catch (e) { e3 = e; }
assert(e3?.message === 'Contraseña incorrecta', 'la antigua ya no abre');
await A3.unlock('nueva frase larga');
assert(A3.data.pacientes[0].tarifa === 80, 'la nueva abre los datos');

// B tenía la copia local con la contraseña antigua
globalThis.localStorage = lsB;
await B.syncNow();
assert(B.status === 'error' && /cambiado en otro equipo/.test(B.statusMsg), 'B (abierta) avisa de que la contraseña cambió');
await B.lock();
const B2 = new Store();
let e4; try { await B2.unlock('contraseña-1'); } catch (e) { e4 = e; }
assert(e4?.message === 'Contraseña incorrecta', 'B no entra con la antigua');
await B2.unlock('nueva frase larga');
assert(B2.data.pacientes[0].tarifa === 80 && B2.status === 'ok', 'B entra con la nueva: usa la copia de GitHub');
await B2.lock();
const B3 = new Store(); await B3.unlock('nueva frase larga');
assert(B3.data.pacientes[0].tarifa === 80, 'y su copia local queda cifrada con la nueva');

// Sin conexión a GitHub, una copia local con otra contraseña no se puede abrir con la nueva
const lsC = mem(); lsC.setItem(LS_DATA_CLAVE, lsB._m.get(LS_DATA_CLAVE));
globalThis.localStorage = lsC;
const C = new Store();
let e5; try { await C.unlock('contraseña-1'); } catch (e) { e5 = e; }
assert(e5?.message === 'Contraseña incorrecta', 'sin GitHub no hay forma de saltarse la contraseña local');

// Reglas de contraseña nueva
const { problemaPassword } = await import('../js/password.js');
assert(problemaPassword('12345678') && problemaPassword('123456789012') && problemaPassword('aaaaaaaaaaaa'), 'rechaza cortas, solo números y repetitivas');
assert(problemaPassword('mipassword2026') && problemaPassword('consulta2026!'), 'rechaza secuencias comunes');
assert(!problemaPassword('tetera azul junto al rio'), 'acepta una frase de varias palabras');
console.log('TODO OK');
