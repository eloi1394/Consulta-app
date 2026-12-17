// Pestaña Actividad: lista de sesiones y cobros, selección múltiple y formulario de sesión.
import { comisionDe, comisionPct } from '../store.js';
import { irpfDe, esProgramada, seguimientoDeEmpresa } from '../calculos.js';
import { renumerar, simularNumeracion, quitarSesionDeFactura } from '../facturas.js';
import {
  store, money, today, fmtDate, esc, num, sum, uid,
  byName, getPaciente, nombrePaciente, esEmpresa, empresas, getClinica, nombreClinica, sumCom,
  sumNeto, fmtNum, nombreMes, METODOS, ui, prefijo, nombrePeriodo, periodoInput,
  claveOrigen, linkFicha, recorte, sumIrpf, getFactura, findIn,
} from './comun.js';
import { setupCombo, openForm, mostrar, ponerEtiqueta } from './formularios.js';
import { textoRenumeracion } from './facturas.js';

// Origen de una sesión para el filtro: clínica, 'emp:<id>' (cobros a la empresa y seguimiento de sus pacientes) o 'particular'.
export const origenFiltro = (s) => (s.seguimiento ? `emp:${getPaciente(s.pacienteId)?.empresaId || ''}` : claveOrigen(s) || 'particular');
// Nº de factura (abre el PDF) o botón para facturar la sesión. Facturar es opcional: lo decide ella en cada sesión.
export const celdaFactura = (s) => {
  const f = getFactura(s.facturaId);
  if (f) return `<a href="#" data-action="ver-factura" data-id="${f.id}">${esc(f.numero)}</a>`;
  return `<button class="ghost small" data-action="facturar-sesion" data-id="${s.id}">Facturar</button>`;
};

// En el cobro de una empresa se ve cuántas de sus sesiones se cancelaron, para decidir si se cobran.
const textoCanceladas = (n) => (n ? ` (${n} ${n === 1 ? 'cancelada' : 'canceladas'})` : '');

export function viewSesiones() {
  const d = store.data;
  const lista = d.sesiones
    .filter((s) => s.fecha.startsWith(prefijo()) && (!ui.filtroPaciente || s.pacienteId === ui.filtroPaciente)
      && (!ui.filtroClinica || origenFiltro(s) === ui.filtroClinica))
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || (b.hora || '').localeCompare(a.hora || ''));
  const opts = [['', 'Todos los pacientes y empresas'], ...d.pacientes.slice().sort(byName).map((p) => [p.id, `${p.nombre}${esEmpresa(p) ? ' (empresa)' : ''}`])];
  const optsC = [['', 'Todas las clínicas y empresas'], ...d.clinicas.slice().sort(byName).map((c) => [c.id, c.nombre]),
    ...empresas().map((e) => [`emp:${e.id}`, `${e.nombre} (empresa)`]), ['particular', 'Particular (sin clínica)']];
  const conDinero = lista.filter((s) => !s.seguimiento && !s.cancelada);
  const nCanc = lista.filter((s) => s.cancelada).length;
  const nSeg = lista.length - conDinero.length - nCanc;
  const hayEmpresas = empresas().length > 0;
  // Selección múltiple: solo cuenta lo que se ve (al cambiar de periodo o filtro se olvida lo que queda fuera).
  const visibles = new Set(lista.map((s) => s.id));
  ui.sel = new Set([...ui.sel].filter((id) => visibles.has(id)));
  const sel = lista.filter((s) => ui.sel.has(s.id));
  const selDinero = sel.filter((s) => !s.seguimiento && s.importe > 0);
  const selFacturables = selDinero.filter((s) => !s.facturaId);
  const todas = lista.length > 0 && sel.length === lista.length;
  const chk = (s) => `<td class="sel"><input type="checkbox" data-sel="${s.id}" ${ui.sel.has(s.id) ? 'checked' : ''} aria-label="Seleccionar"></td>`;
  const barra = `
  <div class="barra-sel ${sel.length ? 'activa' : ''}">
    ${sel.length ? `<strong>${sel.length} ${sel.length === 1 ? 'seleccionada' : 'seleccionadas'}</strong>
      <span class="muted">· ${money(sum(selDinero))}${selFacturables.length !== selDinero.length ? ` · ${selDinero.length - selFacturables.length} ya facturadas` : ''}</span>
      <button class="primary" data-action="lote-facturar" ${selFacturables.length ? '' : 'disabled'}>Facturar ${selFacturables.length || ''}</button>
      <button data-action="lote-pagado" data-id="1" ${selDinero.length ? '' : 'disabled'}>Marcar cobradas</button>
      <button data-action="lote-pagado" data-id="0" ${selDinero.length ? '' : 'disabled'}>Marcar pendientes</button>
      <button class="danger" data-action="borrar-sel">Borrar ${sel.length}</button>
      <button class="ghost" data-action="sel-ninguna">Quitar selección</button>`
    : '<span class="muted small">Marca varias sesiones para facturarlas, cobrarlas o borrarlas de una vez (Mayús + clic marca un rango).</span>'}
    <span class="spacer"></span>
    <button class="ghost small" data-action="sel-sin-facturar">Seleccionar las sin facturar</button>
  </div>`;

  const origen = (s) => {
    if (s.seguimiento) return `Seguimiento · ${esc(nombrePaciente(getPaciente(s.pacienteId)?.empresaId))}`;
    if (esEmpresa(getPaciente(s.pacienteId))) {
      // Sesiones de seguimiento de sus pacientes en el mes del cobro, para ver de un vistazo qué se está cobrando.
      const n = seguimientoDeEmpresa(store.data, s.pacienteId, s.fecha.slice(0, 7));
      const nC = seguimientoDeEmpresa(store.data, s.pacienteId, s.fecha.slice(0, 7), true);
      return `<span class="tag">cobro empresa</span> <span class="small nowrap" title="Sesiones de seguimiento de sus pacientes en ${nombreMes(s.fecha.slice(0, 7))}">${n} ${n === 1 ? 'sesión' : 'sesiones'}${textoCanceladas(nC)}</span>`;
    }
    return esc(nombreClinica(s.clinicaId)) || 'Particular';
  };
  // Sin importe (seguimiento o cancelada): en lugar de las columnas de dinero se ven las notas.
  const fila = (s) => (s.seguimiento || s.cancelada ? `
      <tr class="seguimiento ${ui.sel.has(s.id) ? 'seleccionada' : ''}">
        ${chk(s)}<td data-orden="${s.fecha} ${s.hora || ''}">${fmtDate(s.fecha)}${s.hora ? ` <span class="muted small">${esc(s.hora)}</span>` : ''}</td><td>${linkFicha(s.pacienteId)}</td><td class="muted">${origen(s)}${s.cancelada ? ' <span class="tag">cancelada</span>' : esProgramada(s, today()) ? ' <span class="tag prog">programada</span>' : ''}</td>
        <td colspan="7" class="muted small">${esc(recorte(s.notasSeguimiento || s.notas))}</td>
        <td class="right"><button class="ghost" data-action="editar-sesion" data-id="${s.id}">Editar</button></td>
      </tr>` : `
      <tr class="${ui.sel.has(s.id) ? 'seleccionada' : ''}">
        ${chk(s)}<td data-orden="${s.fecha} ${s.hora || ''}">${fmtDate(s.fecha)}${s.hora ? ` <span class="muted small">${esc(s.hora)}</span>` : ''}</td>
        <td>${linkFicha(s.pacienteId)}${s.notasSeguimiento ? ' <span class="muted" title="Tiene notas de seguimiento">✎</span>' : ''}</td>
        <td class="muted">${origen(s)}</td>
        <td class="num">${money(s.importe)}</td>
        <td class="num muted">${s.comision ? money(s.comision) : '—'}</td>
        <td class="num muted">${s.irpf ? money(s.irpf) : '—'}</td>
        <td class="num">${money((s.importe || 0) - (s.comision || 0) - (s.irpf || 0))}</td>
        <td>${esProgramada(s, today())
    ? `<button class="pill prog" data-action="toggle-pago" data-id="${s.id}" title="Aún no ha llegado su fecha. Pulsa si ya la ha pagado por adelantado">Programada</button>`
    : `<button class="pill ${s.pagado ? 'paid' : 'unpaid'}" data-action="toggle-pago" data-id="${s.id}">${s.pagado ? 'Cobrada' : 'Pendiente'}</button>`}</td>
        <td class="muted">${esc(s.metodo || '')}</td>
        <td>${celdaFactura(s)}</td>
        <td class="right"><button class="ghost" data-action="editar-sesion" data-id="${s.id}">Editar</button></td>
      </tr>`);

  return `
  <div class="toolbar">
    <h2>Actividad</h2>
    ${periodoInput()}
    <select data-bind="filtroPaciente">${opts.map(([v, l]) => `<option value="${v}" ${v === ui.filtroPaciente ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
    ${optsC.length > 2 ? `<select data-bind="filtroClinica">${optsC.map(([v, l]) => `<option value="${v}" ${v === ui.filtroClinica ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>` : ''}
    <span class="spacer"></span>
    ${hayEmpresas ? '<button data-action="nuevo-cobro">+ Cobro mensual a empresa</button>' : ''}
    ${d.pacientes.length ? '<button class="primary" data-action="nueva-sesion">+ Nueva sesión</button>' : '<span class="muted">Primero añade un paciente</span>'}
  </div>
  <section class="card">
  ${lista.length ? `${barra}<div class="scroll"><table class="ordenable">
    <thead><tr><th class="sel"><input type="checkbox" data-sel-todas ${todas ? 'checked' : ''} aria-label="Seleccionar todas"></th><th>Fecha</th><th>Paciente / cliente</th><th>Origen</th><th class="num">Bruto</th><th class="num">Comisión</th><th class="num">IRPF</th><th class="num">Neto</th><th>Estado</th><th>Pago</th><th>Factura</th><th></th></tr></thead>
    <tbody>${lista.map(fila).join('')}</tbody>
    <tfoot><tr><td colspan="4">${conDinero.length} con importe${nSeg ? ` · ${nSeg} de seguimiento` : ''}${nCanc ? ` · ${nCanc} ${nCanc === 1 ? 'cancelada' : 'canceladas'}` : ''}</td><td class="num">${money(sum(conDinero))}</td><td class="num">${money(sumCom(conDinero))}</td>
      <td class="num">${money(sumIrpf(conDinero))}</td><td class="num">${money(sumNeto(conDinero) - sumIrpf(conDinero))}</td><td colspan="4" class="muted">Cobrado ${money(sum(conDinero.filter((s) => s.pagado)))}</td></tr></tfoot>
  </table></div>` : `<p class="empty">No hay sesiones en ${nombrePeriodo()}.</p>`}
  </section>`;
}

// Tres formas según el cliente elegido:
//  particular   sesión con importe (clínica, comisión, IRPF opcional)
//  seguimiento  paciente atendido a través de una empresa: sin importe, solo fecha y notas de seguimiento
//  Las dos primeras se pueden marcar como canceladas: sin importe, pero cuentan en el número de sesiones.
//  empresa      cobro mensual a la empresa (importe de la factura, IRPF), sin clínica ni comisión
export function formSesion(s, preset = {}) {
  const d = store.data;
  const pacientes = d.pacientes.filter((p) => p.activo || p.id === s?.pacienteId || p.id === preset.pacienteId)
    .sort((a, b) => (esEmpresa(b) - esEmpresa(a)) || byName(a, b));
  // Sesión nueva: buscador vacío, salvo si se abre desde la ficha de un paciente.
  const pid = s?.pacienteId || preset.pacienteId || '';
  const clinicaDe = (id) => getPaciente(id)?.clinicaId || '';
  const modoDe = (id) => { const p = getPaciente(id); return esEmpresa(p) ? 'empresa' : p?.empresaId ? 'seguimiento' : 'particular'; };
  // La clínica de la sesión sale del paciente, pero se puede cambiar en una sesión concreta.
  const clinicas = d.clinicas.filter((c) => c.activo || c.id === s?.clinicaId).sort(byName);
  const conClinicas = clinicas.length > 0;
  // Una sesión nueva con fecha futura (programada desde la vista semanal) empieza sin cobrar.
  const fecha0 = preset.fecha || today();
  const nuevoValores = (id) => ({
    pacienteId: id, clinicaId: clinicaDe(id), fecha: fecha0, hora: preset.hora || '', importe: ultimoImporte(id), irpfPct: getPaciente(id)?.irpf || 0,
    metodo: 'Transferencia', pagado: modoDe(id) !== 'empresa' && fecha0 <= today(),
    notas: modoDe(id) === 'empresa' ? `Sesiones de ${nombreMes(fecha0.slice(0, 7))}` : '',
  });
  const form = openForm({
    title: s ? 'Editar sesión' : 'Nueva sesión',
    fields: [
      { name: 'pacienteId', label: 'Paciente o empresa', type: 'combo', options: pacientes.map((p) => [p.id, `${p.nombre}${esEmpresa(p) ? ' (empresa)' : ''}`]), required: true },
      { name: 'fecha', label: 'Fecha', type: 'date', required: true, half: true },
      { name: 'hora', label: 'Hora (opcional)', type: 'time', half: true },
      ...(conClinicas ? [{ name: 'clinicaId', label: 'Clínica', type: 'select', options: [['', 'Particular (sin clínica)'], ...clinicas.map((c) => [c.id, c.nombre])] }] : []),
      { name: 'cancelada', label: 'Cancelada (cuenta como sesión, pero no se cobra ni se factura)', type: 'checkbox' },
      { name: 'importe', label: 'Bruto (€)', type: 'number', half: true },
      { name: 'pctElla', label: 'Se queda ella (%)', type: 'number', half: true },
      { name: 'comision', label: 'Comisión clínica (€)', type: 'number', half: true },
      { name: 'irpfPct', label: 'Retención IRPF (%)', type: 'number', half: true },
      { name: 'resumen', type: 'note' },
      { name: 'metodo', label: 'Forma de pago', type: 'select', options: METODOS },
      { name: 'pagado', label: 'Cobrada', type: 'checkbox' },
      { name: 'notasSeguimiento', label: 'Notas de seguimiento (lo trabajado en la sesión)', type: 'textarea' },
      { name: 'notas', label: 'Notas', type: 'textarea' },
    ],
    values: s ? { ...s, clinicaId: s.clinicaId || '', irpfPct: s.irpfPct || 0 } : nuevoValores(pid),
    onSave: (v) => {
      if (!v.pacienteId) throw new Error('Elige un paciente o empresa de la lista');
      if (v.pctElla > 100) throw new Error('El % que se queda ella no puede pasar de 100');
      delete v.pctElla; // solo sirve para calcular la comisión; se guarda la comisión en €
      const modo = modoDe(v.pacienteId);
      if (modo === 'empresa') v.cancelada = false;
      if (v.cancelada && s?.facturaId) throw new Error(`Está en la factura ${getFactura(s.facturaId)?.numero ?? ''}: anúlala o bórrala antes de marcar la sesión como cancelada.`);
      if (v.cancelada) {
        if (modo === 'seguimiento') v.clinicaId = '';
        else if (!conClinicas) v.clinicaId = clinicaDe(v.pacienteId);
        Object.assign(v, { seguimiento: modo === 'seguimiento', importe: 0, comision: 0, irpfPct: 0, irpf: 0, pagado: true, metodo: '' });
      } else if (modo === 'seguimiento') {
        Object.assign(v, { seguimiento: true, clinicaId: '', importe: 0, comision: 0, irpfPct: 0, irpf: 0, pagado: true, metodo: '' });
      } else {
        if (!(v.importe > 0)) throw new Error('Escribe el importe');
        if (v.irpfPct < 0 || v.irpfPct > 100) throw new Error('La retención debe estar entre 0 y 100 %');
        if (modo === 'empresa') { v.clinicaId = ''; v.comision = 0; }
        else if (!conClinicas) v.clinicaId = clinicaDe(v.pacienteId);
        if (v.comision > v.importe) throw new Error('La comisión no puede ser mayor que el bruto');
        v.seguimiento = false;
        v.irpf = irpfDe(v.importe, v.irpfPct);
      }
      return store.update((dd) => {
        if (s) Object.assign(findIn(dd.sesiones, s.id), v);
        else dd.sesiones.push({ id: uid(), creado: new Date().toISOString(), ...v });
      });
    },
    onDelete: s && (() => {
      const f = getFactura(s.facturaId);
      if (f) {
        const sola = f.lineas.length === 1;
        const cambios = sola ? simularNumeracion(d, (c) => { c.facturas = c.facturas.filter((x) => x.id !== f.id); }) : [];
        if (!confirm(`Esta sesión está en la factura ${f.numero}. `
          + (sola ? `Se borrará también la factura.${cambios.length ? ` ${textoRenumeracion(cambios, 10)}.` : ''}`
            : 'Se quitará de la factura y se recalculará su importe.') + '\n\n¿Continuar?')) return Promise.reject(new Error('No se ha borrado nada.'));
      }
      return store.update((dd) => {
        if (s.facturaId) { quitarSesionDeFactura(dd, s.id); renumerar(dd); }
        dd.sesiones = dd.sesiones.filter((x) => x.id !== s.id);
      });
    }),
  });
  // Bruto, % que se queda ella y comisión están enlazados: al cambiar uno se recalculan los otros.
  //  - fuente 'clinica': % y comisión salen de la clínica (sesión nueva, o al cambiar paciente/clínica).
  //  - fuente 'pct': se escribió el %; al cambiar el bruto se recalcula la comisión con ese %.
  //  - fuente 'com': se escribió la comisión (o es una sesión guardada); al cambiar el bruto se recalcula el %.
  const { importe, pctElla, comision, irpfPct, fecha, pagado, notas, cancelada } = form.elements;
  const selClinica = form.elements.clinicaId;
  const nota = form.querySelector('[data-note=resumen]');
  const titulo = form.querySelector('h3');
  let fuente = s ? 'com' : 'clinica';
  const pctDe = (bruto, com) => (bruto > 0 ? fmtNum(Math.round(((bruto - com) / bruto) * 1000) / 10) : '');
  const pidActual = () => form.elements.pacienteId.value;
  const clinicaActual = () => getClinica(selClinica ? selClinica.value : clinicaDe(pidActual()));

  const aplicarModo = () => {
    const modo = modoDe(pidActual());
    mostrar(form, 'cancelada', modo !== 'empresa');
    const anulada = modo !== 'empresa' && cancelada.checked;
    const conDinero = modo !== 'seguimiento' && !anulada;
    for (const f of ['importe', 'irpfPct', 'metodo', 'pagado']) mostrar(form, f, conDinero);
    mostrar(form, 'comision', modo === 'particular' && conDinero);
    mostrar(form, 'pctElla', modo === 'particular' && conDinero);
    if (selClinica) mostrar(form, 'clinicaId', modo === 'particular');
    nota.hidden = !conDinero;
    ponerEtiqueta(form, 'importe', modo === 'empresa' ? 'Importe a cobrar (€)' : 'Bruto (€)');
    ponerEtiqueta(form, 'notas', modo === 'empresa' ? 'Concepto / notas' : 'Notas administrativas');
    mostrar(form, 'notasSeguimiento', modo !== 'empresa');
    mostrar(form, 'notas', modo !== 'seguimiento');
    pagado.nextSibling.textContent = modo === 'empresa' ? ' Cobrado' : ' Cobrada';
    titulo.textContent = modo === 'empresa' ? `${s ? 'Editar' : 'Nuevo'} cobro mensual a empresa`
      : `${s ? 'Editar' : 'Nueva'} sesión${modo === 'seguimiento' ? ' de seguimiento' : ''}`;
    return modo;
  };
  // En los cobros a empresas: cuántas sesiones de seguimiento de sus pacientes hay en ese mes, para cuadrar la factura.
  const seguimientoDelMes = () => seguimientoDeEmpresa(d, pidActual(), fecha.value.slice(0, 7));
  const recalc = () => {
    const modo = aplicarModo();
    if (modo === 'seguimiento' || (modo === 'particular' && cancelada.checked)) return;
    const c = modo === 'particular' ? clinicaActual() : null;
    const bruto = num(importe.value);
    if (modo === 'particular') {
      if (fuente === 'clinica') {
        comision.value = fmtNum(comisionDe(c, bruto));
        pctElla.value = c?.valor && c.tipo !== 'fijo' ? fmtNum(c.valor) : pctDe(bruto, num(comision.value));
      } else if (fuente === 'pct') comision.value = fmtNum(comisionPct(num(pctElla.value), bruto));
      else if (document.activeElement !== pctElla) pctElla.value = pctDe(bruto, num(comision.value));
    }
    const com = modo === 'particular' ? num(comision.value) : 0;
    const irpf = irpfDe(bruto, num(irpfPct.value));
    const nSeg = seguimientoDelMes();
    const origen = modo === 'empresa' ? `${nSeg} ${nSeg === 1 ? 'sesión' : 'sesiones'} de seguimiento en ${nombreMes(fecha.value.slice(0, 7) || today().slice(0, 7))}${textoCanceladas(seguimientoDeEmpresa(d, pidActual(), fecha.value.slice(0, 7), true))}`
      : c ? `${esc(c.nombre)}: ella ${money(bruto - com)} · clínica ${money(com)}` : 'Particular: sin comisión';
    nota.innerHTML = `${origen}${irpf ? ` · IRPF ${money(irpf)}` : ''} · <strong>Neto ${money(bruto - com - irpf)}</strong>`;
  };
  cancelada.onchange = () => {
    // Al desmarcarla en una sesión guardada sin importe se proponen los valores de una sesión nueva.
    if (!cancelada.checked && s?.cancelada && !num(importe.value)) {
      const id = pidActual();
      importe.value = fmtNum(ultimoImporte(id) ?? '');
      irpfPct.value = fmtNum(getPaciente(id)?.irpf || 0);
      pagado.checked = false;
      form.elements.metodo.value = METODOS[0];
      fuente = 'clinica';
    }
    recalc();
  };
  importe.oninput = recalc;
  irpfPct.oninput = recalc;
  // Mientras no se marque a mano: cobrada por defecto si la fecha ya ha llegado; si es futura, sin cobrar (programada).
  let pagadoTocado = !!s;
  pagado.addEventListener('change', () => { pagadoTocado = true; });
  fecha.onchange = () => {
    if (!pagadoTocado) pagado.checked = modoDe(pidActual()) !== 'empresa' && (fecha.value || today()) <= today();
    recalc();
  };
  comision.oninput = () => { fuente = 'com'; recalc(); };
  pctElla.oninput = () => { fuente = 'pct'; recalc(); };
  if (selClinica) selClinica.onchange = () => { fuente = 'clinica'; recalc(); };
  setupCombo(form, 'pacienteId', (id) => {
    if (!s) {
      const v = nuevoValores(id);
      importe.value = v.importe == null ? '' : fmtNum(v.importe);
      if (!pagadoTocado) pagado.checked = modoDe(id) !== 'empresa' && (fecha.value || today()) <= today();
      if (!notas.value || /^Sesiones de /.test(notas.value)) notas.value = v.notas;
    }
    irpfPct.value = fmtNum(getPaciente(id)?.irpf || 0);
    if (selClinica) selClinica.value = clinicaDe(id);
    fuente = 'clinica';
    recalc();
  });
  recalc();
}

// Importe de la última sesión del paciente, como sugerencia para la siguiente.
export function ultimoImporte(pid) {
  const ult = store.data.sesiones.filter((x) => x.pacienteId === pid && !x.cancelada).sort((a, b) => a.fecha.localeCompare(b.fecha)).at(-1);
  return ult?.importe ?? null;
}
