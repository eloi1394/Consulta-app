// Pestaña Ajustes: sincronización, copias, datos de facturación, provisión y conexión con GitHub.
import { provisionCfg, PROVISION_DEF } from '../calculos.js';
import { facturacionCfg, siguienteNumero, ultimoNumeroMigrado, renumerar, primerNumero, MAX_SIMPLIFICADA } from '../facturas.js';
import { csvGestoria, trimestreAnterior } from '../gestoria.js';
import { store, today, fmtDate, esc, num, fmtNum, ui, STATUS, renderView, download } from './comun.js';
import { textoRenumeracion } from './facturas.js';
import { VERSION } from '../version.js';
import { problemaPassword, MIN_PASSWORD } from '../password.js';
import { seccionIncidencias } from './incidencias.js';

export function viewAjustes() {
  const c = store.config;
  const [label, cls] = STATUS[store.status] || [store.status, 'muted'];
  return `
  <div class="toolbar"><h2>Ajustes</h2><span class="spacer"></span><span class="muted small">Consulta v${VERSION}</span></div>
  ${store.hasConflict ? `
  <section class="card conflict">
    <h3>⚠️ Conflicto de sincronización</h3>
    <p>Los datos de este equipo y los de GitHub han cambiado por separado. Elige cuál conservar (la otra versión sigue en el historial de GitHub).</p>
    <div class="actions"><button data-action="resolver" data-id="local" class="primary">Conservar los de este equipo</button><button data-action="resolver" data-id="github">Usar los de GitHub</button></div>
  </section>` : ''}
  <div class="grid2">
    <section class="card">
      <h3>Sincronización</h3>
      <p>Estado: <span class="status ${cls}">${label}</span></p>
      ${store.statusMsg ? `<p class="muted small">${esc(store.statusMsg)}</p>` : ''}
      <p class="muted small">Revisión de los datos: ${store.data.rev} · Último cambio: ${store.data.updatedAt ? new Date(store.data.updatedAt).toLocaleString('es-ES') : '—'}</p>
      <div class="actions"><button data-action="sync" ${store.remote ? '' : 'disabled'}>Sincronizar ahora</button></div>
    </section>
    <section class="card">
      <h3>Copias de seguridad</h3>
      <p class="muted small">Los datos ya se guardan en GitHub; una copia descargada protege además ante un error o un borrado.
        Última copia descargada en este equipo: <strong>${fmtDate(localStorage.getItem(LS_COPIA)) || 'ninguna'}</strong>.
        El JSON legible contiene los datos <strong>sin cifrar</strong>: guárdalo en un sitio seguro.</p>
      <div class="actions">
        <button data-action="descargar-enc">Descargar copia cifrada</button>
        <button data-action="exportar-json">Exportar JSON legible</button>
        <button data-action="anadir-json" class="primary">Añadir desde JSON…</button>
        <button data-action="importar-json">Reemplazar todo con JSON…</button>
      </div>
    </section>
  </div>
  ${seccionGestoria()}
  ${seccionIncidencias()}
  ${seccionPassword()}
  <section class="card">
    <h3>Datos de facturación</h3>
    ${facturacionFormHtml()}
  </section>
  <section class="card">
    <h3>Provisión para Hacienda</h3>
    ${provisionFormHtml(provisionCfg(store.data))}
  </section>
  <section class="card">
    <h3>Conexión con GitHub</h3>
    ${configFormHtml(c)}
  </section>`;
}

// Datos del emisor y numeración. Se guardan en los datos cifrados (no en el código, que es público).
export function facturacionFormHtml() {
  const c = facturacionCfg(store.data);
  const anio = today().slice(0, 4);
  const sig = siguienteNumero(store.data, c.serie, anio, today());
  const migrado = ultimoNumeroMigrado(store.data, c.serie, anio);
  const campo = (name, label, extra = '') => `<div class="field ${extra}"><label>${label}</label><input name="${name}" value="${esc(c[name])}"></div>`;
  return `
  <form id="facturacion-form" class="form inline-form">
    ${campo('nombre', 'Nombre y apellidos')}${campo('nif', 'NIF')}
    ${campo('direccion', 'Dirección completa', 'wide')}
    ${campo('iban', 'IBAN')}${campo('banco', 'Banco')}
    ${campo('concepto', 'Concepto por defecto de cada sesión')}
    ${campo('exencion', 'Texto de exención de IVA', 'wide')}
    ${campo('serie', 'Serie de facturas a pacientes')}${campo('serieEmpresa', 'Serie de facturas a empresas')}
    ${campo('serieRect', 'Serie de rectificativas')}
    ${campo('serieSimpl', 'Serie de facturas simplificadas')}${campo('serieRectSimpl', 'Serie de rectificativas de simplificadas')}
    <div class="field"><label>Tipo de factura que se propone a los particulares</label><select name="porDefecto">
      <option value="completa" ${c.porDefecto !== 'simplificada' ? 'selected' : ''}>Completa</option>
      <option value="simplificada" ${c.porDefecto === 'simplificada' ? 'selected' : ''}>Simplificada (hasta ${MAX_SIMPLIFICADA} €)</option>
    </select></div>
    <div class="field"><label>Primer número de ${anio} en esta app (serie de pacientes)</label><input name="proximo" inputmode="numeric" value="${primerNumero(store.data, c.serie, anio)}"></div>
    <p class="muted small wide">Siguiente factura de hoy: a un paciente <strong>${esc(sig.numero)}</strong> · a una empresa <strong>${esc(siguienteNumero(store.data, c.serieEmpresa, anio, today()).numero)}</strong>.
      ${migrado ? `En los datos migrados la última de ${anio} es la ${esc(c.serie)}${anio.slice(2)}${String(migrado).padStart(5, '0')}: para continuar, pon ${migrado + 1}.` : ''}
      Las facturas de cada año van seguidas y en orden de fecha desde este número; si lo cambias, se renumeran.
      Las de empresas llevan su propia cuenta, desde 1 cada año.
      Las simplificadas tienen su propia serie (obligatorio si en el mismo año hay completas y simplificadas) y empiezan en 1.
      Solo se pueden hacer a particulares, hasta ${MAX_SIMPLIFICADA} € y sin retención de IRPF; a las empresas siempre se les hace completa.</p>
    <div class="actions wide"><button type="submit" class="primary">Guardar</button><span class="small" data-fact-msg></span></div>
  </form>`;
}

export async function saveFacturacion(form) {
  const f = Object.fromEntries(new FormData(form));
  const msg = form.querySelector('[data-fact-msg]');
  const anio = today().slice(0, 4);
  const serie = f.serie.trim().toUpperCase() || 'P';
  const serieEmpresa = f.serieEmpresa.trim().toUpperCase() || 'F';
  const serieRect = f.serieRect.trim().toUpperCase() || 'R';
  const serieSimpl = f.serieSimpl.trim().toUpperCase() || 'S';
  const serieRectSimpl = f.serieRectSimpl.trim().toUpperCase() || 'RS';
  if (new Set([serie, serieEmpresa, serieRect, serieSimpl, serieRectSimpl]).size < 5) { msg.className = 'small err'; msg.textContent = 'Las cinco series deben ser distintas'; return; }
  const proximo = parseInt(f.proximo, 10);
  await store.update((d) => {
    d.ajustes ??= {};
    const prev = facturacionCfg(d);
    d.ajustes.facturacion = {
      ...prev, nombre: f.nombre.trim(), nif: f.nif.trim().toUpperCase(), direccion: f.direccion.trim(), iban: f.iban.trim().toUpperCase(),
      banco: f.banco.trim(), concepto: f.concepto.trim() || prev.concepto, exencion: f.exencion.trim(), serie, serieEmpresa, serieRect, serieSimpl, serieRectSimpl,
      porDefecto: f.porDefecto === 'simplificada' ? 'simplificada' : 'completa',
      minimo: { ...prev.minimo, ...(proximo > 0 ? { [`${serie}${anio}`]: proximo } : {}) },
    };
    const cambios = renumerar(d);
    ui.avisoFact = cambios.length ? textoRenumeracion(cambios) : '';
  });
  renderView();
  const m = document.querySelector('[data-fact-msg]');
  if (m) { m.className = 'small ok'; m.textContent = `Guardado ✓${ui.avisoFact ? ` · ${ui.avisoFact}` : ''}`; }
}

// Se guarda en los datos (no en el equipo) para que sea igual en todos los equipos.
export function provisionFormHtml(p) {
  return `
  <form id="provision-form" class="form inline-form">
    <label class="check wide"><input type="checkbox" name="activo" ${p.activo ? 'checked' : ''}> Apartar cada trimestre un gasto automático para la declaración de la renta</label>
    <div class="field"><label>Porcentaje (%)</label><input name="pct" inputmode="decimal" value="${esc(fmtNum(p.pct))}"></div>
    <div class="field"><label>Sobre</label><select name="base">
      <option value="bruto" ${p.base === 'bruto' ? 'selected' : ''}>Ingresos cobrados del trimestre</option>
      <option value="beneficio" ${p.base === 'beneficio' ? 'selected' : ''}>Beneficio (ingresos − comisiones − gastos)</option>
    </select></div>
    <label class="check wide"><input type="checkbox" name="restarIrpf" ${p.restarIrpf ? 'checked' : ''}> Descontar el IRPF que ya han retenido los clientes (como en el modelo 130)</label>
    <div class="actions wide"><button type="submit" class="primary">Guardar</button><span class="small" data-prov-msg></span></div>
    <p class="muted small wide">Por defecto: ${PROVISION_DEF.pct} % de los ingresos, descontando lo retenido. Con "beneficio" se parece al pago fraccionado del modelo 130; confírmalo con la gestoría.</p>
  </form>`;
}

export async function saveProvision(form) {
  const f = new FormData(form);
  const pct = num(f.get('pct'));
  const msg = form.querySelector('[data-prov-msg]');
  if (pct < 0 || pct > 100) { msg.className = 'small err'; msg.textContent = 'El porcentaje debe estar entre 0 y 100'; return; }
  await store.update((d) => {
    d.ajustes ??= {};
    d.ajustes.provision = { activo: f.get('activo') === 'on', pct, base: f.get('base'), restarIrpf: f.get('restarIrpf') === 'on' };
  });
  renderView();
}

export function configFormHtml(c) {
  return `
  <form id="config-form" class="form inline-form">
    <div class="field"><label>Usuario u organización</label><input name="owner" value="${esc(c.owner)}" autocomplete="off"></div>
    <div class="field"><label>Repositorio privado de datos</label><input name="repo" value="${esc(c.repo)}" autocomplete="off"></div>
    <div class="field"><label>Rama</label><input name="branch" value="${esc(c.branch || 'main')}"></div>
    <div class="field"><label>Archivo</label><input name="path" value="${esc(c.path || 'datos.enc')}"></div>
    <div class="field wide"><label>Token (fine-grained, solo ese repo: Contents read & write; Issues read & write para las incidencias)</label>
      <input name="token" type="password" placeholder="${c.token ? '•••••••• guardado — déjalo vacío para mantenerlo' : 'github_pat_…'}" autocomplete="off"></div>
    <div class="actions wide"><button type="submit" class="primary">Guardar y probar conexión</button><span class="small" data-config-msg></span></div>
  </form>`;
}

export async function saveConfig(form) {
  const msg = form.querySelector('[data-config-msg]');
  const prev = store.config;
  const f = Object.fromEntries(new FormData(form));
  store.config = {
    owner: f.owner.trim(), repo: f.repo.trim(), branch: f.branch.trim() || 'main', path: f.path.trim() || 'datos.enc',
    token: f.token.trim() || prev.token || '',
  };
  msg.className = 'small muted'; msg.textContent = 'Probando…';
  try {
    const t = await store.testRemote();
    msg.className = `small ${t.private ? 'ok' : 'err'}`;
    msg.textContent = t.private
      ? `Conexión correcta ✓ (repo privado). Archivo de datos: ${t.exists ? 'encontrado' : 'se creará al guardar'}.`
      : '⚠️ ¡El repositorio es PÚBLICO! Hazlo privado antes de usarlo.';
    if (t.private && store.data) await store.syncNow();
  } catch (err) {
    msg.className = 'small err'; msg.textContent = err.message;
  }
}

export function anadirJson() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.onchange = async () => {
    try {
      const n = await store.addFrom(JSON.parse(await input.files[0].text()));
      alert(`Añadido: ${n.sesiones} sesiones, ${n.pacientes} pacientes nuevos, ${n.clinicas} clínicas nuevas, ${n.ingresos} otros ingresos, ${n.gastos} gastos.
`
        + `${n.repetidas} sesiones ya estaban y no se han repetido. No se ha borrado ni cambiado nada de lo que había.`);
    } catch (err) { alert(`No se pudo añadir: ${err.message}`); }
  };
  input.click();
}

export function importJson() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.onchange = async () => {
    try {
      const obj = JSON.parse(await input.files[0].text());
      const conservar = !obj.clinicas?.length && store.data.clinicas.length;
      if (!confirm(`Esto REEMPLAZARÁ pacientes, sesiones y gastos por los del archivo${conservar ? ' (se conservan tus clínicas, porque el archivo no trae ninguna)' : ', clínicas incluidas'}. ¿Continuar?`)) return;
      await store.replaceAll(obj);
      alert('Datos importados.');
    } catch (err) { alert(`No se pudo importar: ${err.message}`); }
  };
  input.click();
}

// ---------- para la gestoría ----------
function seccionGestoria() {
  const d = store.data;
  const fechas = [...d.sesiones, ...d.ingresos, ...d.gastos].map((x) => x.fecha).filter(Boolean).sort();
  const hoy = today();
  const desde = Number((fechas[0] || hoy).slice(0, 4));
  const ant = trimestreAnterior(hoy);
  const opciones = [];
  for (let y = Number(hoy.slice(0, 4)); y >= desde; y--) {
    for (let t = 4; t >= 1; t--) {
      if (`${y}-${t}` > `${hoy.slice(0, 4)}-${Math.ceil(Number(hoy.slice(5, 7)) / 3)}`) continue; // trimestres futuros
      const v = `${y}-${t}`;
      opciones.push(`<option value="${v}" ${v === `${ant.anio}-${ant.t}` ? 'selected' : ''}>${t}º trimestre ${y}</option>`);
    }
  }
  return `
  <section class="card">
    <h3>Para la gestoría</h3>
    <div class="actions"><select data-gestoria>${opciones.join('')}</select>
      <button class="primary" data-action="csv-gestoria">Descargar CSV del trimestre</button></div>
    <p class="muted small">Una hoja (se abre con Excel) con las sesiones y cobros a empresas con importe (con su factura, IRPF retenido
      y comisión de la clínica), los otros ingresos y los gastos del trimestre, con totales. No incluye la provisión para Hacienda.
      Lleva nombres de pacientes: envíalo por un canal seguro.</p>
  </section>`;
}

export function descargarCsvGestoria() {
  const v = document.querySelector('[data-gestoria]')?.value;
  if (!v) return;
  const [anio, t] = v.split('-');
  download(`gestoria-${anio}-${t}T.csv`, csvGestoria(store.data, anio, Number(t), today()), 'text/csv;charset=utf-8');
}

// ---------- recordatorio de copia ----------
// Se guarda en este equipo (no en los datos): cada equipo recuerda cuándo descargó su última copia.
const LS_COPIA = 'consulta.ultimaCopia';
const LS_POSPUESTO = 'consulta.copiaPospuesta';
const DIAS_COPIA = 30;
const diasDesde = (iso) => Math.floor((Date.parse(today()) - Date.parse(iso)) / 864e5);
const sumarDias = (iso, n) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10);

export const marcarCopia = () => { localStorage.setItem(LS_COPIA, today()); localStorage.removeItem(LS_POSPUESTO); };
export const posponerCopia = () => localStorage.setItem(LS_POSPUESTO, sumarDias(today(), 7));

// Aviso arriba de cada pestaña si hace más de 30 días de la última copia descargada (o no hay ninguna).
export function pintarAvisoCopia() {
  const el = document.getElementById('aviso-copia');
  if (!el) return;
  const ult = localStorage.getItem(LS_COPIA);
  const pospuesto = localStorage.getItem(LS_POSPUESTO);
  const hayDatos = store.data && (store.data.sesiones.length || store.data.pacientes.length);
  const toca = hayDatos && (!pospuesto || pospuesto <= today()) && (!ult || diasDesde(ult) >= DIAS_COPIA);
  el.hidden = !toca;
  el.innerHTML = toca ? `
    <span>${ult ? `Hace ${diasDesde(ult)} días que no descargas una copia de seguridad.` : 'Aún no has descargado ninguna copia de seguridad en este equipo.'}</span>
    <button class="primary small" data-action="descargar-enc">Descargar copia cifrada</button>
    <button class="ghost small" data-action="posponer-copia">Recordármelo en una semana</button>` : '';
}

// ---------- contraseña ----------
function seccionPassword() {
  // El aviso de "cambiada" se mantiene un minuto aunque la vista se vuelva a dibujar (al sincronizar).
  const hecho = ui.passwordCambiada && Date.now() - ui.passwordCambiada.t < 60_000 ? ui.passwordCambiada.texto : '';
  return `
  <section class="card">
    <h3>Contraseña</h3>
    <p class="muted small">Cifra todos los datos. Al cambiarla se vuelven a cifrar y se suben a GitHub; en los demás equipos habrá que
      entrar con la nueva. Las copias antiguas (descargadas o en el historial de GitHub) se siguen abriendo solo con la anterior.
      <strong>Sin la contraseña no se pueden recuperar los datos</strong>: guárdala en un gestor de contraseñas o en papel en casa.</p>
    <form id="password-form" class="form inline-form" autocomplete="off">
      <div class="field half"><label for="pw-actual">Contraseña actual</label><input id="pw-actual" name="actual" type="password" autocomplete="current-password" required></div>
      <div class="field half"><label for="pw-nueva">Nueva (mínimo ${MIN_PASSWORD} caracteres)</label><input id="pw-nueva" name="nueva" type="password" autocomplete="new-password" required></div>
      <div class="field half"><label for="pw-repite">Repite la nueva</label><input id="pw-repite" name="repite" type="password" autocomplete="new-password" required></div>
      <p class="muted small">Consejo: una frase de 4 o 5 palabras que recuerdes (p. ej. «tetera azul junto al río») es más segura y fácil que una clave corta con símbolos.</p>
      <div class="actions"><button class="primary" type="submit">Cambiar contraseña</button><span class="small ok" data-pw-msg>${esc(hecho)}</span></div>
    </form>
  </section>`;
}

export async function cambiarPassword(form) {
  const msg = form.querySelector('[data-pw-msg]');
  const { actual, nueva, repite } = form.elements;
  const fallo = (t) => { msg.className = 'small err'; msg.textContent = t; };
  if (nueva.value !== repite.value) return fallo('Las contraseñas nuevas no coinciden');
  const debil = problemaPassword(nueva.value);
  if (debil) return fallo(debil);
  const btn = form.querySelector('button[type=submit]');
  btn.disabled = true; msg.className = 'small muted'; msg.textContent = 'Cifrando con la nueva contraseña…';
  try {
    await store.cambiarPassword(actual.value, nueva.value);
    form.reset();
    ui.passwordCambiada = { t: Date.now(), texto: store.remote ? 'Contraseña cambiada. Se sube a GitHub cifrada con la nueva.' : 'Contraseña cambiada.' };
    renderView();
  } catch (e) { fallo(e.message); } finally { btn.disabled = false; }
}
