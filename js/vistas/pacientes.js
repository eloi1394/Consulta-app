// Pestañas Pacientes y Ficha del paciente (historial y notas de seguimiento).
import { comisionDe } from '../store.js';
import { esProgramada, recuentoPaciente } from '../calculos.js';
import { planPaciente, borrarPaciente } from '../borrado.js';
import {
  store, money, today, fmtDate, esc, num, sum, uid, byName,
  getPaciente, nombrePaciente, esEmpresa, empresas, getClinica, nombreClinica, fmtNum, ui,
  kpi, linkFicha, getFactura, findIn, podarSel, thSel, tdSel, claseSel, barraBorrar,
} from './comun.js';
import { matches, openForm, mostrar, ponerEtiqueta } from './formularios.js';
import { seccionFicha } from './cuestionarios.js';

// ---------- ficha de un paciente (o empresa) ----------
// Datos, totales e historial de sesiones con sus notas de seguimiento, que se editan aquí mismo y se guardan solas.
export function viewFicha() {
  const d = store.data;
  const p = getPaciente(ui.fichaId);
  if (!p) { ui.view = 'pacientes'; return viewPacientes(); }
  const ses = d.sesiones.filter((s) => s.pacienteId === p.id).sort((a, b) => b.fecha.localeCompare(a.fecha) || (b.creado || '').localeCompare(a.creado || ''));
  const nCanc = ses.filter((s) => s.cancelada).length;
  const conImporte = ses.filter((s) => s.importe > 0);
  const cobrado = sum(conImporte.filter((s) => s.pagado));
  const pendiente = sum(conImporte.filter((s) => !s.pagado && !esProgramada(s, today())));
  const origen = esEmpresa(p) ? '<span class="tag">empresa</span>' : p.empresaId ? `vía ${linkFicha(p.empresaId)}` : esc(nombreClinica(p.clinicaId) || 'Particular');
  const dato = (label, v) => (v ? `<div><span class="muted small">${label}</span><br>${v}</div>` : '');
  const atendidos = esEmpresa(p) ? d.pacientes.filter((x) => x.empresaId === p.id).sort(byName) : [];

  const fila = (s) => {
    const f = getFactura(s.facturaId);
    const meta = s.cancelada ? '<span class="tag">cancelada</span>' : s.seguimiento ? '<span class="muted">seguimiento</span>'
      : `${money(s.importe)} · <span class="${s.pagado || esProgramada(s, today()) ? '' : 'warn-text'}">${s.pagado ? 'cobrada' : esProgramada(s, today()) ? 'programada' : 'pendiente'}</span>${f ? ` · <a href="#" data-action="ver-factura" data-id="${f.id}">${esc(f.numero)}</a>` : ''}`;
    return `
    <div class="ses-ficha">
      <div class="ses-cab"><strong>${fmtDate(s.fecha)}</strong> <span class="small">${meta}</span>
        <span class="spacer"></span><span class="small muted" data-guardado="${s.id}"></span>
        <button class="ghost small" data-action="editar-sesion" data-id="${s.id}">Editar</button></div>
      ${esEmpresa(p) ? (s.notas ? `<p class="small muted">${esc(s.notas)}</p>` : '')
        : `<textarea data-nota-ses="${s.id}" rows="${s.notasSeguimiento ? 3 : 1}" placeholder="Notas de la sesión: lo trabajado, tareas, próximos pasos…">${esc(s.notasSeguimiento || '')}</textarea>`}
    </div>`;
  };

  return `
  <div class="toolbar">
    <button class="ghost" data-action="nav" data-id="pacientes">‹ Pacientes</button>
    <h2>${esc(p.nombre)}</h2> ${origen}${p.activo ? '' : ' <span class="tag">archivado</span>'}
    <span class="spacer"></span>
    <button data-action="editar-paciente" data-id="${p.id}">Editar datos</button>
    <button class="primary" data-action="nueva-sesion-ficha" data-id="${p.id}">${esEmpresa(p) ? '+ Cobro mensual' : '+ Nueva sesión'}</button>
  </div>
  <div class="kpis">
    ${kpi(esEmpresa(p) ? 'Cobros' : 'Sesiones', `${ses.length}${nCanc ? ` <small class="muted">${nCanc} ${nCanc === 1 ? 'cancelada' : 'canceladas'}</small>` : ''}`)}
    ${kpi('Primera', fmtDate(ses.at(-1)?.fecha) || '—')}
    ${kpi('Última', fmtDate(ses[0]?.fecha) || '—')}
    ${conImporte.length ? kpi('Cobrado', money(cobrado)) : ''}
    ${pendiente ? kpi('Pendiente', money(pendiente), 'warn') : ''}
  </div>
  <div class="grid2 ficha">
    <section class="card">
      <h3>Historial</h3>
      ${ses.length ? ses.map(fila).join('') : '<p class="empty">Aún no hay sesiones.</p>'}
      ${esEmpresa(p) ? '' : '<p class="muted small">Las notas se guardan solas al salir del cuadro. Son datos de salud: escribe lo necesario.</p>'}
    </section>
    <section class="card">
      <h3>Datos</h3>
      ${!p.telefono && !p.email && !p.nif && !p.direccion ? '<p class="muted small">Sin datos de contacto. <a href="#" data-action="editar-paciente" data-id="' + p.id + '">Añadir</a></p>' : ''}
      <div class="datos-ficha">
        ${dato('Teléfono', esc(p.telefono))}${dato('Email', esc(p.email))}${dato('DNI / NIF', esc(p.nif))}
        ${dato('Dirección', esc([p.direccion, [p.cp, p.ciudad].filter(Boolean).join(' '), p.provincia].filter(Boolean).join(', ')))}
        ${!esEmpresa(p) && !p.empresaId && p.irpf ? dato('Retención IRPF', `${fmtNum(p.irpf)} %`) : ''}
        ${esEmpresa(p) ? dato('Retención IRPF', `${fmtNum(p.irpf || 0)} %`) : ''}
      </div>
      ${p.notas ? `<p class="small">${esc(p.notas)}</p>` : ''}
      ${esEmpresa(p) ? '' : seccionFicha(p.id)}
      ${atendidos.length ? `<h3>Pacientes atendidos</h3><ul class="lista-simple">${atendidos.map((x) => `<li>${linkFicha(x.id)}</li>`).join('')}</ul>` : ''}
    </section>
  </div>`;
}

// Guarda una nota de seguimiento editada en la ficha, sin volver a dibujar la vista (para no perder el foco).
export async function guardarNotaSeguimiento(el) {
  const id = el.dataset.notaSes;
  const marca = document.querySelector(`[data-guardado="${id}"]`);
  try {
    await store.update((d) => { findIn(d.sesiones, id).notasSeguimiento = el.value.trim(); });
    if (marca) { marca.textContent = 'Guardado ✓'; setTimeout(() => { marca.textContent = ''; }, 2000); }
  } catch (err) {
    if (marca) { marca.className = 'small err'; marca.textContent = err.message; }
  }
}
document.addEventListener('focusout', (e) => {
  if (e.target.dataset?.notaSes !== undefined && e.target.value.trim() !== (store.data.sesiones.find((s) => s.id === e.target.dataset.notaSes)?.notasSeguimiento || '')) {
    guardarNotaSeguimiento(e.target);
  }
});
// El cuadro crece al escribir.
document.addEventListener('input', (e) => {
  if (e.target.dataset?.notaSes !== undefined) { e.target.style.height = 'auto'; e.target.style.height = `${e.target.scrollHeight + 2}px`; }
});

export function viewPacientes() {
  const d = store.data;
  const lista = d.pacientes.slice().sort((a, b) => (b.activo - a.activo) || (esEmpresa(b) - esEmpresa(a)) || byName(a, b));
  // Clínica, empresa a través de la que se atiende, o "Empresa" si es un cliente empresa.
  const origen = (p) => (esEmpresa(p) ? 'Empresa' : p.empresaId ? `vía ${nombrePaciente(p.empresaId)}` : nombreClinica(p.clinicaId) || 'Particular');
  const stats = (p) => {
    const ses = d.sesiones.filter((s) => s.pacienteId === p.id);
    const hoy = today();
    return { ...recuentoPaciente(d, p), pend: sum(ses.filter((s) => !s.pagado && !esProgramada(s, hoy))), ultima: ses.map((s) => s.fecha).filter((f) => f <= hoy).sort().at(-1) };
  };
  // Texto en el que se busca: nombre, clínica, teléfono y email.
  const buscable = (p) => [p.nombre, origen(p), p.telefono, p.email].filter(Boolean).join(' ');
  const q = ui.buscarPaciente;
  const sel = podarSel(lista.map((p) => p.id));
  return `
  <div class="toolbar"><h2>Pacientes</h2>
    <input type="search" class="buscar" data-buscar="pacientes" placeholder="Buscar por nombre, clínica, teléfono…" value="${esc(q)}" autocomplete="off">
    <span class="muted small" data-buscar-n></span>
    <span class="spacer"></span><button data-action="nueva-empresa">+ Nueva empresa</button><button class="primary" data-action="nuevo-paciente">+ Nuevo paciente</button></div>
  <section class="card">
  ${barraBorrar(sel.size)}
  ${lista.length ? `<table class="ordenable">
    <thead><tr>${thSel(lista.map((p) => p.id))}<th>Nombre</th><th>Clínica / empresa</th><th>Teléfono</th><th class="num" title="En una empresa: las sesiones de seguimiento de sus pacientes">Sesiones</th><th class="num" title="Lo que se le cobra: sesiones con importe o, en una empresa, sus cobros mensuales">Cobros</th><th>Última</th><th class="num">Pendiente</th><th></th></tr></thead>
    <tbody>${lista.map((p) => { const s = stats(p); return `
      <tr class="${p.activo ? '' : 'archived'} ${claseSel(p.id)}" data-q="${esc(buscable(p))}" ${q && !matches(buscable(p), q) ? 'hidden' : ''}>
        ${tdSel(p.id)}<td><a href="#" data-action="ver-ficha" data-id="${p.id}">${esc(p.nombre)}</a>${p.activo ? '' : ' <span class="tag">archivado</span>'}</td>
        <td>${esEmpresa(p) ? '<span class="tag">empresa</span>' : (origen(p) === 'Particular' ? '<span class="muted">Particular</span>' : esc(origen(p)))}</td>
        <td>${esc(p.telefono)}</td>
        <td class="num">${s.sesiones}</td>
        <td class="num">${s.cobros || '<span class="muted">—</span>'}</td>
        <td>${fmtDate(s.ultima)}</td>
        <td class="num ${s.pend > 0 ? 'warn-text' : ''}">${s.pend ? money(s.pend) : '—'}</td>
        <td class="right"><button class="ghost" data-action="editar-paciente" data-id="${p.id}">Editar</button></td>
      </tr>`; }).join('')}
    </tbody></table>
    <p class="empty" data-buscar-vacio hidden>Ningún paciente coincide con la búsqueda.</p>` : '<p class="empty">Aún no hay pacientes. Empieza añadiendo uno.</p>'}
  </section>`;
}

// Filtra las filas sin volver a dibujar la vista, para no perder el foco mientras se escribe.
export function filtrarPacientes(q) {
  ui.buscarPaciente = q;
  const filas = [...document.querySelectorAll('#view tr[data-q]')];
  let n = 0;
  for (const tr of filas) { tr.hidden = !!q.trim() && !matches(tr.dataset.q, q); if (!tr.hidden) n += 1; }
  const cnt = document.querySelector('[data-buscar-n]');
  if (cnt) cnt.textContent = q.trim() ? `${n} de ${filas.length}` : '';
  const vacio = document.querySelector('[data-buscar-vacio]');
  if (vacio) vacio.hidden = n > 0 || !filas.length;
}

document.addEventListener('input', (e) => {
  if (e.target.dataset?.buscar === 'pacientes') filtrarPacientes(e.target.value);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && e.target.dataset?.buscar === 'pacientes') { e.target.value = ''; filtrarPacientes(''); }
});
// Un mismo formulario para pacientes particulares y para empresas (clientes a los que se cobra una vez al mes).
export function formPaciente(p, preset = {}) {
  const d = store.data;
  const clinicas = d.clinicas.filter((c) => c.activo || c.id === p?.clinicaId).sort(byName);
  const emps = empresas().filter((e) => e.id !== p?.id && (e.activo || e.id === p?.empresaId));
  const nSes = p ? d.sesiones.filter((s) => s.pacienteId === p.id && !s.seguimiento).length : 0;
  const form = openForm({
    title: p ? 'Editar' : 'Nuevo',
    fields: [
      { name: 'tipo', label: 'Tipo', type: 'select', options: [['particular', 'Paciente particular'], ['empresa', 'Empresa / clínica que paga una vez al mes']] },
      { name: 'nombre', label: 'Nombre', required: true },
      ...(emps.length ? [{ name: 'empresaId', label: '¿Se atiende a través de una empresa?', type: 'select',
        options: [['', 'No: paga cada sesión'], ...emps.map((e) => [e.id, `Sí, a través de ${e.nombre} (sesiones de seguimiento, sin importe)`])] }] : []),
      { name: 'clinicaId', label: 'Clínica', type: 'select', options: [['', 'Particular (sin clínica)'], ...clinicas.map((c) => [c.id, c.nombre])] },
      ...(nSes ? [{ name: 'aplicarSesiones', label: `Aplicar esta clínica a sus ${nSes} sesiones registradas (recalcula la comisión)`, type: 'checkbox' }] : []),
      { name: 'irpf', label: 'Retención IRPF por defecto (%)', type: 'number', half: true },
      { name: 'irpfNota', type: 'note' },
      { name: 'nif', label: 'DNI / NIF (para facturas)', half: true },
      { name: 'telefono', label: 'Teléfono', type: 'tel', half: true },
      { name: 'email', label: 'Email', type: 'email', half: true },
      { name: 'direccion', label: 'Dirección (calle, número, piso) — opcional' },
      { name: 'cp', label: 'Código postal', half: true },
      { name: 'ciudad', label: 'Ciudad', half: true },
      { name: 'provincia', label: 'Provincia' },
      { name: 'activo', label: 'Activo (desmárcalo para archivar)', type: 'checkbox' },
      { name: 'notas', label: 'Notas', type: 'textarea' },
    ],
    values: p ? { ...p, tipo: p.tipo || 'particular', empresaId: p.empresaId || '', irpf: p.irpf || 0 }
      : { tipo: preset.tipo || 'particular', activo: true, irpf: preset.tipo === 'empresa' ? 15 : 0 },
    onSave: ({ aplicarSesiones, ...v }) => {
      v.empresaId ??= '';
      if (v.tipo === 'empresa') { v.clinicaId = ''; v.empresaId = ''; }
      if (v.empresaId) { v.clinicaId = ''; v.irpf = 0; }
      if (v.irpf < 0 || v.irpf > 100) throw new Error('La retención debe estar entre 0 y 100 %');
      if (p && v.tipo !== 'empresa' && d.pacientes.some((x) => x.empresaId === p.id)) {
        throw new Error('Hay pacientes atendidos a través de esta empresa: cámbialos antes de que deje de ser empresa.');
      }
      return store.update((dd) => {
        if (p) { const x = findIn(dd.pacientes, p.id); Object.assign(x, v); delete x.tarifa; }
        else dd.pacientes.push({ id: uid(), creado: new Date().toISOString(), ...v });
        if (p && aplicarSesiones && v.tipo !== 'empresa' && !v.empresaId) {
          const c = getClinica(v.clinicaId);
          for (const s of dd.sesiones.filter((x) => x.pacienteId === p.id && !x.seguimiento)) {
            s.clinicaId = v.clinicaId;
            s.comision = comisionDe(c, s.importe || 0);
          }
        }
      });
    },
    onDelete: p && (() => {
      const plan = planPaciente(d, p.id);
      if (plan.motivo) throw new Error(plan.motivo);
      const nS = plan.sesiones.length, nC = plan.cuestionarios.length;
      const partes = [nS && `${nS} ${esEmpresa(p) ? (nS === 1 ? 'cobro' : 'cobros') : (nS === 1 ? 'sesión (con sus notas)' : 'sesiones (con sus notas)')}`,
        nC && `${nC} ${nC === 1 ? 'cuestionario' : 'cuestionarios'}`].filter(Boolean);
      if (partes.length && !confirm(`Se borrarán definitivamente "${p.nombre}" y todo lo suyo: ${partes.join(' y ')}. También dejarán de contar en los totales.\n\n`
        + (plan.facturadasAntes ? `OJO: ${plan.facturadasAntes} ${plan.facturadasAntes === 1 ? 'sesión tiene' : 'sesiones tienen'} factura de la app anterior.\n\n` : '')
        + 'Si es un paciente real, es mejor archivarlo (desmarca "Activo").\n\nNo se puede deshacer. ¿Borrarlo todo?')) throw new Error('No se ha borrado nada.');
      return store.update((dd) => borrarPaciente(dd, p.id));
    }),
  });
  const { tipo, irpf } = form.elements;
  const selEmp = form.elements.empresaId;
  const nota = form.querySelector('[data-note=irpfNota]');
  const titulo = form.querySelector('h3');
  const ajustar = () => {
    const emp = tipo.value === 'empresa';
    const via = !emp && !!selEmp?.value;
    if (selEmp) mostrar(form, 'empresaId', !emp);
    mostrar(form, 'clinicaId', !emp && !via);
    if (form.elements.aplicarSesiones) mostrar(form, 'aplicarSesiones', !emp && !via);
    mostrar(form, 'irpf', !via);
    nota.hidden = via;
    nota.textContent = emp ? 'Las empresas suelen retener el 15 % (7 % los primeros años de alta). Se propone en cada cobro y se puede cambiar.'
      : 'Los particulares normalmente no retienen IRPF (0 %).';
    titulo.textContent = `${p ? 'Editar' : 'Nuevo'} ${emp ? 'cliente empresa' : 'paciente'}`;
    ponerEtiqueta(form, 'notas', emp ? 'Notas (condiciones, NIF, contacto…)' : 'Notas administrativas');
  };
  tipo.onchange = () => { if (tipo.value === 'empresa' && !num(irpf.value)) irpf.value = '15'; if (tipo.value !== 'empresa') irpf.value = '0'; ajustar(); };
  if (selEmp) selEmp.onchange = ajustar;
  ajustar();
}
