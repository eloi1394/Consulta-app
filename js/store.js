// Estado de la app: datos en memoria, copia local cifrada (localStorage) y sincronización con GitHub.
//
// Reglas de sincronización (un solo usuario, pensado para un Mac):
//  - Cada cambio incrementa data.rev.
//  - syncedRev = última rev que sabemos que es idéntica en GitHub.
//  - local cambiado  = data.rev !== syncedRev
//  - remoto cambiado = remoto.rev !== syncedRev
//      solo local  -> se sube
//      solo remoto -> se descarga
//      ambos       -> conflicto: la usuaria elige en Ajustes (nunca se pisa nada en silencio)

import { createKey, keyForEnvelope, encrypt, decrypt, sameKdf } from './crypto.js';
import { GitHubStore } from './github.js';

const LS_DATA = 'consulta.datos';
const LS_CFG = 'consulta.config';
const LS_SYNCED = 'consulta.syncedRev';

export const emptyData = () => ({ schema: 9, rev: 0, updatedAt: null, clinicas: [], pacientes: [], sesiones: [], ingresos: [], gastos: [], recurrentes: [], facturas: [], cuestionarios: [], ajustes: {} });

// Pone al día datos guardados con una versión anterior. No cambia `rev`: lo añadido son valores por defecto.
//  schema 1 -> 2: clínicas; la tarifa del paciente desaparece (el importe va en cada sesión).
//  schema 2 -> 3: en las clínicas a porcentaje, `valor` pasa a ser lo que se queda ella (70 = ella 70 %, clínica 30 %).
//                 Las comisiones ya guardadas en las sesiones no cambian.
//  schema 3 -> 4: clientes de tipo 'particular' o 'empresa' (cobro mensual, p. ej. una clínica que paga a fin de mes); pacientes atendidos
//                 a través de una empresa (`empresaId`, sus sesiones son de seguimiento, sin importe); IRPF por
//                 cliente (`irpf`, %) y por sesión (`irpfPct`, `irpf` en €); otros ingresos; ajustes (provisión).
//  schema 4 -> 5: facturas (ver facturas.js); la sesión facturada guarda `facturaId`; el cliente guarda `nif`
//                 (se recupera de las notas "DNI/NIF: …" que puso la migración, y la dirección de "Dirección: …").
//  schema 5 -> 6: notas de seguimiento en todas las sesiones (`notasSeguimiento`), aparte de las administrativas
//                 (`notas`). En las sesiones de seguimiento las notas que había pasan a `notasSeguimiento`.
//  schema 6 -> 7: gastos periódicos (`recurrentes`, ver calculos.js); los gastos creados por ellos llevan `recurrenteId`.
//  schema 7 -> 8: hora de la sesión (`hora`, 'HH:MM' o vacía) para la vista semanal.
//  schema 8 -> 9: cuestionarios pasados (`cuestionarios`, ver cuestionarios.js).
export function migrar(d) {
  if (!d) return d;
  d.clinicas ??= [];
  d.ingresos ??= [];
  d.gastos ??= [];
  d.ajustes ??= {};
  d.facturas ??= [];
  d.recurrentes ??= [];
  d.cuestionarios ??= [];
  if ((d.schema ?? 1) < 2) d.schema = 2;
  if (d.schema < 3) {
    for (const c of d.clinicas) if (c.tipo !== 'fijo' && c.valor) c.valor = Math.round((100 - c.valor) * 100) / 100;
    d.schema = 3;
  }
  if (d.schema < 4) {
    for (const p of d.pacientes ?? []) { p.tipo ??= 'particular'; p.irpf ??= 0; p.empresaId ??= ''; }
    for (const s of d.sesiones ?? []) { s.irpfPct ??= 0; s.irpf ??= 0; }
    d.schema = 4;
  }
  if (d.schema < 5) {
    for (const p of d.pacientes ?? []) {
      p.nif ??= /DNI\/NIF: ([^·]+)/.exec(p.notas || '')?.[1].trim() ?? '';
      if (!p.direccion) p.direccion = /Dirección: ([^·]+)/.exec(p.notas || '')?.[1].trim() ?? '';
    }
    for (const s of d.sesiones ?? []) s.facturaId ??= '';
    d.schema = 5;
  }
  if (d.schema < 6) {
    for (const s of d.sesiones ?? []) {
      if (s.seguimiento && s.notas && !s.notasSeguimiento) { s.notasSeguimiento = s.notas; s.notas = ''; }
      s.notasSeguimiento ??= '';
    }
    d.schema = 6;
  }
  if (d.schema < 7) d.schema = 7;
  if (d.schema < 8) {
    for (const s of d.sesiones ?? []) s.hora ??= '';
    d.schema = 8;
  }
  if (d.schema < 9) d.schema = 9;
  return d;
}

// Comisión de una sesión según las condiciones de la clínica (ver PLAN.md):
//  porcentaje: `valor` = lo que se queda ella → comisión = el resto, redondeada a euros enteros
//  (66 € al 66,6 % → 22 €, no 22,04). fijo: `valor` = comisión en €. Sin `valor`: 0.
export const comisionPct = (pctElla, bruto) => Math.max(0, Math.round((bruto * (100 - pctElla)) / 100));
export const comisionDe = (c, bruto) => {
  if (!c || !c.valor) return 0;
  if (c.tipo === 'fijo') return Math.round(Math.min(c.valor, bruto) * 100) / 100;
  return comisionPct(c.valor, bruto);
};

// Clave para reconocer a la misma persona: sin acentos ni mayúsculas, sin la conjunción "i"/"y".
export const claveNombre = (n) => String(n ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toUpperCase()
  .split(/\s+/).filter((w) => w && w !== 'I' && w !== 'Y').join(' ');

const parseJSON = (s) => { try { return s ? JSON.parse(s) : null; } catch { return null; } };

export class Store {
  data = null;
  status = 'local';
  statusMsg = '';
  #key = null;
  #password = null;
  #passwordAnterior = null; // tras cambiar la contraseña, hasta que GitHub tiene la copia nueva
  #sha = null;
  #conflict = null;
  #timer = null;
  #busy = false;
  #again = false;
  #retries = 0;
  #listeners = new Set();

  // ---------- configuración ----------
  get config() { return parseJSON(localStorage.getItem(LS_CFG)) || {}; }
  set config(c) { localStorage.setItem(LS_CFG, JSON.stringify(c)); }
  get remote() {
    const c = this.config;
    return c.owner && c.repo && c.token ? new GitHubStore(c) : null;
  }
  hasLocalData() { return !!localStorage.getItem(LS_DATA); }
  get hasConflict() { return !!this.#conflict; }

  on(fn) { this.#listeners.add(fn); return () => this.#listeners.delete(fn); }
  #emit(ev) { this.#listeners.forEach((f) => f(ev)); }
  #setStatus(s, msg = '') { this.status = s; this.statusMsg = msg; this.#emit('status'); }

  #getSynced() { const v = localStorage.getItem(LS_SYNCED); return v === null ? null : Number(v); }
  #setSynced(rev) { rev === null ? localStorage.removeItem(LS_SYNCED) : localStorage.setItem(LS_SYNCED, String(rev)); }

  // ---------- desbloqueo ----------
  async unlock(password) {
    this.#password = password;
    this.#key = null; this.#sha = null; this.#conflict = null;

    const localEnv = parseJSON(localStorage.getItem(LS_DATA));
    let loc = null;
    let localVieja = false; // la copia de este equipo está cifrada con otra contraseña (cambiada en otro equipo)
    if (localEnv) {
      try { loc = await this.#open(localEnv); }
      catch (e) { if (!e.badPassword || !this.remote) throw e; localVieja = true; }
    }

    const gh = this.remote;
    let remote = null;
    let online = false;
    if (gh) {
      try { remote = await this.#fetchRemote(gh); online = true; }
      catch (e) { if (e.badPassword) throw e; console.warn(e); }
    }
    // Solo se acepta la contraseña si abre la copia de GitHub; esa pasa a ser la de este equipo.
    if (localVieja && !remote?.data) throw Object.assign(new Error('Contraseña incorrecta'), { badPassword: true });

    if (!loc && !remote?.data) {
      this.#key ??= await createKey(password);
      this.data = emptyData();
      this.#setSynced(null);
    } else if (!loc) {
      this.data = migrar(remote.data);
      this.#setSynced(remote.data.rev);
    } else {
      this.data = migrar(loc);
    }
    await this.#saveLocal();

    if (!gh) return this.#setStatus('local');
    if (!online) return this.#setStatus('offline', 'Sin conexión con GitHub. Los cambios se guardan en este equipo y se subirán después.');
    await this.#runSync(() => this.#reconcile(remote));
  }

  async lock() {
    if (this.status === 'pendiente') await this.syncNow();
    clearTimeout(this.#timer);
    this.data = null; this.#key = null; this.#password = null; this.#passwordAnterior = null; this.#conflict = null;
  }

  async #open(env) {
    const key = this.#key && sameKdf(this.#key, env) ? this.#key : await keyForEnvelope(this.#password, env);
    try {
      const data = await decrypt(key, env);
      this.#key ??= key;
      return data;
    } catch {
      // Recién cambiada la contraseña, la copia de GitHub aún está cifrada con la anterior.
      if (this.#passwordAnterior) {
        try { return await decrypt(await keyForEnvelope(this.#passwordAnterior, env), env); } catch { /* sigue abajo */ }
      }
      throw Object.assign(new Error('Contraseña incorrecta'), { badPassword: true });
    }
  }

  async #fetchRemote(gh) {
    const r = await gh.read();
    if (!r) return { data: null, sha: null };
    const env = parseJSON(r.text);
    if (!env?.ct) throw new Error('El archivo de GitHub no tiene un formato válido');
    return { data: await this.#open(env), sha: r.sha };
  }

  // ---------- cambios ----------
  async update(fn) {
    if (!this.data) throw new Error('Datos bloqueados');
    fn(this.data);
    this.data.rev += 1;
    this.data.updatedAt = new Date().toISOString();
    await this.#saveLocal();
    this.#schedule();
  }

  async replaceAll(obj) {
    if (!obj || !Array.isArray(obj.pacientes) || !Array.isArray(obj.sesiones) || !Array.isArray(obj.gastos)) {
      throw new Error('El archivo no tiene el formato esperado (pacientes, sesiones, gastos)');
    }
    obj = migrar({ ...obj, clinicas: obj.clinicas ?? [] });
    // Un archivo sin clínicas (p. ej. la migración) conserva las que ya hay: si no, sus condiciones se perderían.
    await this.update((d) => {
      if (obj.clinicas?.length || !d.clinicas?.length) d.clinicas = obj.clinicas ?? [];
      d.pacientes = obj.pacientes; d.sesiones = obj.sesiones; d.ingresos = obj.ingresos; d.gastos = obj.gastos; d.facturas = obj.facturas; d.recurrentes = obj.recurrentes; d.cuestionarios = obj.cuestionarios;
      if (Object.keys(obj.ajustes ?? {}).length) d.ajustes = obj.ajustes;
    });
    this.#emit('data');
  }

  // Añade lo que traiga el archivo sin borrar ni cambiar nada de lo que ya hay.
  //  - Clínicas y pacientes se reconocen por el nombre; si ya existen se usan los de la app (con su clínica).
  //  - Una sesión que ya existe (mismo paciente, fecha e importe) no se repite; igual con gastos (fecha, concepto, importe).
  //  - Las sesiones sin clínica en el archivo toman la clínica actual del paciente y su comisión.
  async addFrom(obj) {
    if (!obj || !Array.isArray(obj.pacientes) || !Array.isArray(obj.sesiones)) {
      throw new Error('El archivo no tiene el formato esperado (pacientes, sesiones)');
    }
    obj = migrar({ ...obj, clinicas: obj.clinicas ?? [], gastos: obj.gastos ?? [] });
    const n = { clinicas: 0, pacientes: 0, sesiones: 0, ingresos: 0, gastos: 0, repetidas: 0 };
    await this.update((d) => {
      const ids = new Set([...d.clinicas, ...d.pacientes, ...d.sesiones, ...d.gastos].map((x) => x.id));
      const nuevoId = (id) => (id && !ids.has(id) ? id : crypto.randomUUID());
      const clin = {};
      for (const c of obj.clinicas) {
        const ya = d.clinicas.find((x) => claveNombre(x.nombre) === claveNombre(c.nombre));
        if (ya) clin[c.id] = ya.id;
        else { const x = { ...c, id: nuevoId(c.id) }; d.clinicas.push(x); ids.add(x.id); clin[c.id] = x.id; n.clinicas += 1; }
      }
      const pac = {};
      for (const p of obj.pacientes) {
        const ya = d.pacientes.find((x) => claveNombre(x.nombre) === claveNombre(p.nombre));
        if (ya) pac[p.id] = ya.id;
        else {
          const x = { ...p, id: nuevoId(p.id), clinicaId: clin[p.clinicaId] ?? '' };
          d.pacientes.push(x); ids.add(x.id); pac[p.id] = x.id; n.pacientes += 1;
        }
      }
      // La empresa de un paciente nuevo puede venir después en el archivo: se enlaza al final.
      for (const p of obj.pacientes) {
        const x = d.pacientes.find((y) => y.id === pac[p.id]);
        if (x && p.empresaId && x.empresaId === p.empresaId && pac[p.empresaId]) x.empresaId = pac[p.empresaId];
      }
      const firmas = new Set(d.sesiones.map((s) => `${s.pacienteId}|${s.fecha}|${s.importe}`));
      for (const s of obj.sesiones) {
        const pacienteId = pac[s.pacienteId];
        if (!pacienteId) continue;
        const firma = `${pacienteId}|${s.fecha}|${s.importe}`;
        if (firmas.has(firma)) { n.repetidas += 1; continue; }
        firmas.add(firma);
        // Las facturas no se añaden desde otro archivo: la sesión entra sin facturar.
        const x = { ...s, id: nuevoId(s.id), pacienteId, clinicaId: clin[s.clinicaId] ?? '', facturaId: '' };
        if (!s.clinicaId) {
          x.clinicaId = d.pacientes.find((p) => p.id === pacienteId)?.clinicaId || '';
          x.comision = comisionDe(d.clinicas.find((c) => c.id === x.clinicaId), x.importe || 0);
        }
        d.sesiones.push(x); ids.add(x.id); n.sesiones += 1;
      }
      for (const lista of ['gastos', 'ingresos']) {
        const vistos = new Set(d[lista].map((g) => `${g.fecha}|${g.concepto}|${g.importe}`));
        for (const g of obj[lista] ?? []) {
          const firma = `${g.fecha}|${g.concepto}|${g.importe}`;
          if (vistos.has(firma)) continue;
          vistos.add(firma);
          const x = { ...g, id: nuevoId(g.id), recurrenteId: '' }; // las plantillas no se añaden desde otro archivo
          d[lista].push(x); ids.add(x.id); n[lista] += 1;
        }
      }
    });
    this.#emit('data');
    return n;
  }

  // Cambia la contraseña: vuelve a cifrar con una clave nueva (sal nueva) y lo sube a GitHub.
  // Los otros equipos tendrán que entrar con la nueva. Las copias antiguas (descargadas o en el historial de
  // GitHub) siguen abriéndose solo con la contraseña anterior.
  async cambiarPassword(actual, nueva) {
    if (!this.data) throw new Error('Datos bloqueados');
    if (actual !== this.#password) throw new Error('La contraseña actual no es correcta');
    if (nueva === actual) throw new Error('La nueva contraseña es igual a la actual');
    this.#passwordAnterior = this.#password;
    this.#key = await createKey(nueva);
    this.#password = nueva;
    await this.update(() => {}); // nueva revisión: se guarda cifrada con la clave nueva y se sube
  }

  async exportEncrypted() { return JSON.stringify(await encrypt(this.#key, this.data)); }

  async #saveLocal() {
    localStorage.setItem(LS_DATA, JSON.stringify(await encrypt(this.#key, this.data)));
  }

  // ---------- sincronización ----------
  #schedule(delay = 1500) {
    if (!this.remote) return this.#setStatus('local');
    this.#setStatus('pendiente');
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.syncNow(), delay);
  }

  async syncNow() {
    clearTimeout(this.#timer);
    if (!this.data) return;
    if (!this.remote) return this.#setStatus('local');
    await this.#runSync(() => this.#reconcile());
  }

  async #runSync(fn) {
    if (this.#busy) { this.#again = true; return; }
    this.#busy = true;
    this.#setStatus('sincronizando');
    try {
      await fn();
      this.#retries = 0;
      this.#setStatus('ok');
    } catch (e) {
      console.error(e);
      if (e.conflict) this.#setStatus('conflicto', e.message);
      else if (e.badPassword) this.#setStatus('error', 'La contraseña se ha cambiado en otro equipo: bloquea (🔒) y entra con la nueva.');
      else if ((e.status === 409 || e.status === 422) && this.#retries < 3) { this.#retries += 1; this.#again = true; }
      else if (e instanceof TypeError) this.#setStatus('offline', 'Sin conexión. Se reintentará con el próximo cambio.');
      else this.#setStatus('error', e.message);
    } finally {
      this.#busy = false;
      if (this.#again) { this.#again = false; this.#schedule(500); }
    }
  }

  async #reconcile(prefetched) {
    const gh = this.remote;
    const remote = prefetched ?? await this.#fetchRemote(gh);
    this.#sha = remote.sha;
    const synced = this.#getSynced();
    const localChanged = this.data.rev !== synced;

    if (!remote.data) return this.#write(gh);
    const remoteChanged = remote.data.rev !== synced;

    if (!localChanged && !remoteChanged) return;
    if (!localChanged) {
      this.data = migrar(remote.data);
      this.#setSynced(remote.data.rev);
      await this.#saveLocal();
      this.#emit('data');
      return;
    }
    if (!remoteChanged) return this.#write(gh);

    this.#conflict = remote;
    throw Object.assign(new Error('Hay cambios distintos en este equipo y en GitHub. Elige cuál conservar en Ajustes.'), { conflict: true });
  }

  async #write(gh) {
    const rev = this.data.rev;
    const text = JSON.stringify(await encrypt(this.#key, this.data));
    this.#sha = await gh.write(text, this.#sha, `datos rev ${rev}`);
    this.#setSynced(rev);
    this.#passwordAnterior = null;
  }

  /** which: 'github' (quedarse con lo de GitHub) | 'local' (quedarse con lo de este equipo) */
  async resolveConflict(which) {
    const remote = this.#conflict;
    if (!remote) return;
    this.#conflict = null;
    if (which === 'github') {
      this.data = migrar(remote.data);
      this.#setSynced(remote.data.rev);
      await this.#saveLocal();
      this.#setStatus('ok');
      this.#emit('data');
    } else {
      this.data.rev = Math.max(this.data.rev, remote.data.rev) + 1;
      this.#setSynced(remote.data.rev);
      await this.#saveLocal();
      await this.syncNow();
    }
  }

  async testRemote() {
    const gh = this.remote;
    if (!gh) throw new Error('Faltan datos de conexión (usuario, repo y token)');
    const info = await gh.checkRepo();
    const file = await gh.read();
    return { ...info, exists: !!file };
  }
}
