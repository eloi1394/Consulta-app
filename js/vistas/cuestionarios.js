// Pestaña Cuestionarios: catálogo de tests, pasar uno (a un paciente o sin paciente) y los ya pasados.
// Al pasar un test se rellena en la vista 'pase' (oculta en el menú), que sirve también para ver y editar uno guardado.
import { CATALOGO, getTest } from '../catalogo-tests.js';
import { puntuar, opcionesDe, puntua, puntosVisibles, textoBusqueda, caducaEl, caducados, DIAS_SIN_PACIENTE } from '../cuestionarios.js';
import {
  store, ui, esc, fmtDate, today, uid, byName, esEmpresa, getPaciente, nombrePaciente, linkFicha, renderView, findIn,
  podarSel, thSel, tdSel, claseSel, barraBorrar,
} from './comun.js';
import { openForm, setupCombo, matches } from './formularios.js';

const ordenar = (a, b) => b.fecha.localeCompare(a.fecha) || (b.creado || '').localeCompare(a.creado || '');
const tagNivel = (c, def) => {
  if (!c.completo) return '<span class="tag">incompleto</span>';
  const r = def?.rangos?.find((x) => x.nivel === c.nivel);
  return c.nivel ? `<span class="tag ${r?.clase || ''}">${esc(c.nivel)}</span>` : '';
};

// ---------- catálogo y registrados ----------
export function viewCuestionarios() {
  const d = store.data;
  const q = ui.buscarTest ?? '';
  const para = getPaciente(ui.cuestPaciente);
  const regs = d.cuestionarios.slice().sort(ordenar);
  const sel = podarSel(regs.map((c) => c.id));
  const tarjeta = (t) => `
    <article class="test-card" data-qt="${esc(textoBusqueda(t))}" ${q && !matches(textoBusqueda(t), q) ? 'hidden' : ''}>
      <div><strong>${esc(t.nombre)}</strong> <span class="muted small">· ${esc(t.mide)}</span></div>
      <p class="small">${esc(t.titulo)} · ${t.items.filter(puntua).length} preguntas</p>
      ${t.verificado ? '' : '<span class="tag warn" title="El texto aún no se ha comparado con la versión oficial">texto por comprobar</span>'}
      <button class="primary" data-action="pasar-test" data-id="${t.id}">Pasar</button>
    </article>`;
  const fila = (c) => {
    const t = getTest(c.testId);
    return `<tr class="${claseSel(c.id)}">
      ${tdSel(c.id)}<td data-orden="${c.fecha}">${fmtDate(c.fecha)}</td>
      <td>${esc(t?.nombre ?? c.testId)}</td>
      <td>${c.pacienteId ? linkFicha(c.pacienteId) : `<span class="tag warn">sin paciente</span> <span class="small muted">se borra el ${fmtDate(caducaEl(c))}</span>`}</td>
      <td class="num" data-orden="${c.total}">${c.total}${t ? ` <span class="muted small">/ ${puntuar(t, {}).max}</span>` : ''}</td>
      <td>${tagNivel(c, t)}</td>
      <td class="right"><button class="ghost" data-action="abrir-cuest" data-id="${c.id}">${c.pacienteId ? 'Ver' : 'Ver / asignar'}</button></td>
    </tr>`;
  };
  return `
  <div class="toolbar"><h2>Cuestionarios</h2>
    <input type="search" class="buscar" data-buscar="tests" placeholder="Buscar: depresión, ansiedad, PHQ…" value="${esc(q)}" autocomplete="off">
    ${para ? `<span class="small">Para <strong>${esc(para.nombre)}</strong> <a href="#" data-action="cuest-sin-preset">quitar</a></span>` : ''}
  </div>
  <div class="tests">${CATALOGO.map(tarjeta).join('')}</div>
  <p class="empty" data-tests-vacio ${!q || CATALOGO.some((t) => matches(textoBusqueda(t), q)) ? 'hidden' : ''}>Ningún test coincide con la búsqueda.</p>
  <section class="card">
    <h3>Pasados</h3>
    ${barraBorrar(sel.size)}
    ${regs.length ? `<table class="ordenable">
      <thead><tr>${thSel(regs.map((c) => c.id))}<th>Fecha</th><th>Test</th><th>Paciente</th><th class="num">Puntuación</th><th>Nivel</th><th></th></tr></thead>
      <tbody>${regs.map(fila).join('')}</tbody></table>` : '<p class="empty">Aún no se ha pasado ningún cuestionario.</p>'}
    <p class="muted small">Los que se pasan sin paciente se borran solos a los ${DIAS_SIN_PACIENTE} días si no se asignan a nadie.
      Las respuestas son datos de salud: se guardan cifradas como el resto.</p>
  </section>`;
}

// Filtra las tarjetas sin volver a dibujar (para no perder el foco al escribir).
function filtrarTests(q) {
  ui.buscarTest = q;
  let n = 0;
  for (const el of document.querySelectorAll('#view [data-qt]')) { el.hidden = !!q.trim() && !matches(el.dataset.qt, q); if (!el.hidden) n += 1; }
  const vacio = document.querySelector('[data-tests-vacio]');
  if (vacio) vacio.hidden = n > 0;
}

// ---------- elegir paciente ----------
// Diálogo con buscador de pacientes; "Sin paciente" es una opción más. Llama a onPick(pacienteId | '').
function elegirPaciente({ titulo, actual = '', boton = 'Continuar', onPick }) {
  const SIN = 'Sin paciente';
  const pacientes = store.data.pacientes.filter((p) => !esEmpresa(p) && (p.activo || p.id === actual)).sort(byName);
  const form = openForm({
    title: titulo,
    fields: [
      { name: 'pacienteId', label: '¿A qué paciente?', type: 'combo', options: [['', SIN], ...pacientes.map((p) => [p.id, p.nombre])] },
      { name: 'nota', type: 'note' },
    ],
    values: { pacienteId: actual },
    onSave: ({ pacienteId }) => {
      const escrito = form.querySelector('[data-combo=pacienteId]').value.trim();
      // Si se ha escrito un nombre pero no se ha elegido de la lista, no se pasa como "sin paciente" por error.
      if (!pacienteId && escrito && escrito !== SIN) throw new Error('Elige el paciente de la lista (o "Sin paciente").');
      return onPick(pacienteId);
    },
  });
  form.querySelector('button[type=submit]').textContent = boton;
  form.querySelector('[data-note=nota]').textContent = `Sin paciente también se guarda, y se puede asignar después. Si no se asigna, se borra a los ${DIAS_SIN_PACIENTE} días.`;
  setupCombo(form, 'pacienteId');
  form.querySelector('[data-combo=pacienteId]').focus();
}

export function pasarTest(testId) {
  const t = getTest(testId);
  elegirPaciente({
    titulo: `Pasar ${t.nombre}`, actual: ui.cuestPaciente || '', boton: 'Empezar',
    onPick: (pacienteId) => {
      ui.pase = { id: null, testId, pacienteId, fecha: today(), respuestas: {}, notas: '', sucio: false, volver: ui.view === 'ficha' ? 'ficha' : 'cuestionarios' };
      ui.cuestPaciente = '';
      ui.view = 'pase';
      window.scrollTo(0, 0);
    },
  });
}

export function abrirCuestionario(id, volver = ui.view) {
  const c = store.data.cuestionarios.find((x) => x.id === id);
  if (!c) return;
  ui.pase = { ...structuredClone(c), sucio: false, volver: volver === 'ficha' ? 'ficha' : 'cuestionarios' };
  ui.view = 'pase';
  renderView();
  window.scrollTo(0, 0);
}

// ---------- rellenar / ver un test ----------
function itemHtml(def, it, r, n) {
  const nombre = `it-${it.id}`;
  let resp;
  if (it.tipo === 'texto') {
    resp = `<input type="text" data-item="${it.id}" value="${esc(r ?? '')}">`;
  } else {
    const multi = it.tipo === 'casillas';
    const marcada = (v) => (multi ? (Array.isArray(r) && r.map(Number).includes(v)) : r !== undefined && r !== '' && Number(r) === v);
    resp = `<div class="opciones">${opcionesDe(def, it).map((o) => `
      <label class="opcion"><input type="${multi ? 'checkbox' : 'radio'}" name="${nombre}" value="${o.v}" data-item="${it.id}" ${marcada(o.v) ? 'checked' : ''}>
        ${esc(o.t)}${puntosVisibles(def, it) ? ` <span class="muted small">${o.v}</span>` : ''}</label>`).join('')}</div>`;
  }
  return `<div class="item${puntua(it) ? '' : ' extra'}">
    <div class="item-texto">${n ? `<span class="item-n">${n}.</span>` : ''}${esc(it.texto)}</div>${resp}</div>`;
}

function resultadoHtml(def, r) {
  return `<div class="res-linea"><span>Puntuación</span> <strong>${r.total}</strong> <span class="muted">/ ${r.max}</span>
      ${r.completo ? (r.nivel ? `<span class="tag ${r.clase}">${esc(r.nivel)}</span>` : '')
        : `<span class="muted small">faltan ${r.faltan.length} ${r.faltan.length === 1 ? 'respuesta' : 'respuestas'}</span>`}</div>
    ${r.alertas.map((a) => `<p class="aviso-riesgo">⚠ ${esc(a)}</p>`).join('')}`;
}

export function viewPase() {
  const p = ui.pase;
  const def = p && getTest(p.testId);
  if (!def) { ui.view = 'cuestionarios'; return viewCuestionarios(); }
  const r = puntuar(def, p.respuestas);
  let n = 0;
  return `
  <div class="toolbar no-print pase-barra">
    <button class="ghost" data-action="salir-pase">‹ ${p.volver === 'ficha' ? 'Ficha' : 'Cuestionarios'}</button>
    <span class="spacer"></span>
    <button data-action="imprimir">Imprimir</button>
    ${p.id ? '<button class="danger" data-action="borrar-cuest">Borrar</button>' : ''}
  </div>
  <section class="card cuest">
    <h2>${esc(def.nombre)} <span class="muted">· ${esc(def.titulo)}</span></h2>
    <div class="cuest-datos small">
      <span>Paciente: <strong>${p.pacienteId ? esc(nombrePaciente(p.pacienteId)) : 'sin paciente'}</strong>
        <a href="#" class="no-print" data-action="cambiar-paciente-cuest">${p.pacienteId ? 'cambiar' : 'asignar'}</a></span>
      <label>Fecha: <input type="date" data-pase-fecha value="${p.fecha}"></label>
    </div>
    ${p.id && !p.pacienteId ? `<p class="note fija no-print">Sin paciente: se borrará el ${fmtDate(caducaEl(p))} si no se asigna a nadie.</p>` : ''}
    ${def.verificado ? '' : '<p class="small warn-text no-print">Texto pendiente de comparar con la versión oficial en español antes de usarlo con pacientes.</p>'}
    <p class="instr">${esc(def.instrucciones)}</p>
    ${def.items.map((it) => itemHtml(def, it, p.respuestas[it.id], puntua(it) ? (n += 1) : 0)).join('')}
    <div class="field cuest-notas"><label for="pase-notas">Notas</label><textarea id="pase-notas" data-pase-notas rows="2">${esc(p.notas || '')}</textarea></div>
    <div class="resultado" data-resultado>${resultadoHtml(def, r)}</div>
    ${def.nota ? `<p class="muted small">${esc(def.nota)}</p>` : ''}
    <p class="muted small">${esc(def.fuente)}</p>
  </section>
  <div class="actions no-print pase-acciones">
    <span class="spacer"></span>
    <button data-action="salir-pase">Cancelar</button>
    <button class="primary" data-action="guardar-cuest">Guardar</button>
  </div>`;
}

const pintarResultado = () => {
  const el = document.querySelector('[data-resultado]');
  if (el && ui.pase) el.innerHTML = resultadoHtml(getTest(ui.pase.testId), puntuar(getTest(ui.pase.testId), ui.pase.respuestas));
};

// Volver a donde se estaba; si hay cambios sin guardar, se pregunta antes.
export function salirPase({ preguntar = true } = {}) {
  const p = ui.pase;
  if (preguntar && p?.sucio && !confirm('Hay respuestas sin guardar. ¿Salir sin guardarlas?')) return false;
  ui.view = p?.volver === 'ficha' && getPaciente(ui.fichaId) ? 'ficha' : 'cuestionarios';
  ui.pase = null;
  renderView();
  window.scrollTo(0, 0);
  return true;
}

export async function guardarPase() {
  const p = ui.pase;
  const def = getTest(p.testId);
  const r = puntuar(def, p.respuestas);
  if (!Object.keys(p.respuestas).length && !(p.notas || '').trim()) { alert('No hay ninguna respuesta.'); return; }
  if (!r.completo && !confirm(`Faltan ${r.faltan.length} respuestas: se guardará sin nivel. ¿Guardar igualmente?`)) return;
  const reg = {
    testId: p.testId, pacienteId: p.pacienteId || '', fecha: p.fecha || today(),
    respuestas: structuredClone(p.respuestas), notas: (p.notas || '').trim(), total: r.total, completo: r.completo, nivel: r.nivel,
  };
  await store.update((d) => {
    if (p.id) Object.assign(findIn(d.cuestionarios, p.id), reg);
    else d.cuestionarios.push({ id: uid(), creado: new Date().toISOString(), ...reg });
  });
  if (p.volver === 'ficha' && reg.pacienteId) ui.fichaId = reg.pacienteId;
  salirPase({ preguntar: false });
}

export async function borrarPase() {
  const p = ui.pase;
  if (!p?.id || !confirm('¿Borrar este cuestionario y sus respuestas? No se puede deshacer.')) return;
  await store.update((d) => { d.cuestionarios = d.cuestionarios.filter((c) => c.id !== p.id); });
  salirPase({ preguntar: false });
}

// Asignar o cambiar el paciente. Si el cuestionario ya estaba guardado, el cambio se guarda en el momento.
export function cambiarPacientePase() {
  const p = ui.pase;
  elegirPaciente({
    titulo: p.pacienteId ? 'Cambiar paciente' : 'Asignar a un paciente', actual: p.pacienteId, boton: 'Aceptar',
    onPick: async (pacienteId) => {
      p.pacienteId = pacienteId;
      if (p.id) await store.update((d) => { findIn(d.cuestionarios, p.id).pacienteId = pacienteId; });
    },
  });
}

// Al entrar: borra los cuestionarios sin paciente que han pasado los días de margen.
export async function purgarCuestionarios() {
  const ids = new Set(caducados(store.data, today()));
  if (!ids.size) return 0;
  await store.update((d) => { d.cuestionarios = d.cuestionarios.filter((c) => !ids.has(c.id)); });
  return ids.size;
}

// Cuestionarios de un paciente, para su ficha.
export function cuestionariosDe(pid) {
  return store.data.cuestionarios.filter((c) => c.pacienteId === pid).sort(ordenar);
}
export function seccionFicha(pid) {
  const lista = cuestionariosDe(pid);
  return `<h3>Cuestionarios</h3>
    ${lista.length ? `<ul class="lista-simple">${lista.map((c) => {
      const t = getTest(c.testId);
      return `<li><a href="#" data-action="abrir-cuest" data-id="${c.id}">${fmtDate(c.fecha)} · ${esc(t?.nombre ?? c.testId)}</a>
        — ${c.total}${t ? `/${puntuar(t, {}).max}` : ''} ${tagNivel(c, t)}</li>`;
    }).join('')}</ul>` : '<p class="muted small">Aún no se le ha pasado ninguno.</p>'}
    <button class="ghost small" data-action="cuest-paciente" data-id="${pid}">+ Pasar cuestionario</button>`;
}

// ---------- respuestas: se guardan en ui.pase y solo se repinta el resultado (no se pierde la posición) ----------
document.addEventListener('change', (e) => {
  const el = e.target;
  if (!ui.pase || ui.view !== 'pase') return;
  if (el.dataset?.item !== undefined) {
    const id = el.dataset.item;
    if (el.type === 'checkbox') {
      ui.pase.respuestas[id] = [...document.querySelectorAll(`#view input[data-item="${id}"]:checked`)].map((x) => Number(x.value));
    } else if (el.type === 'radio') ui.pase.respuestas[id] = Number(el.value);
    else ui.pase.respuestas[id] = el.value.trim();
    ui.pase.sucio = true;
    pintarResultado();
  }
  if (el.dataset?.paseFecha !== undefined && el.value) { ui.pase.fecha = el.value; ui.pase.sucio = true; }
});
document.addEventListener('input', (e) => {
  if (e.target.dataset?.buscar === 'tests') filtrarTests(e.target.value);
  if (ui.pase && e.target.dataset?.paseNotas !== undefined) { ui.pase.notas = e.target.value; ui.pase.sucio = true; }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && e.target.dataset?.buscar === 'tests') { e.target.value = ''; filtrarTests(''); }
});
