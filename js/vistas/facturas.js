// Pestaña Facturas: emitir (una o en lote), anular con rectificativa, borrar e imprimir.
import {
  facturacionCfg, siguienteNumero, problemasFactura, crearFactura, crearRectificativa, cambiosDesdeEmision, htmlFactura, renumerar,
  simularNumeracion, motivoNoSimplificada, serieDe, MAX_SIMPLIFICADA,
} from '../facturas.js';
import {
  store, modal, money, today, fmtDate, esc, sum, uid,
  byName, getPaciente, nombrePaciente, esEmpresa, fmtNum, ui, renderView, prefijo, nombrePeriodo,
  periodoInput, getFactura, findIn,
} from './comun.js';
import { setupCombo, openForm, mostrar } from './formularios.js';

// ---------- facturas ----------
export function viewFacturas() {
  const d = store.data;
  const cfg = facturacionCfg(d);
  const lista = d.facturas.filter((f) => f.fecha.startsWith(prefijo()))
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.numero.localeCompare(a.numero));
  const vigentes = lista.filter((f) => f.estado === 'emitida');
  const estado = (f) => {
    if (f.tipo === 'rectificativa') return `<span class="tag">rectifica ${esc(f.rectificaNumero)}</span>`;
    if (f.estado === 'anulada') return `<span class="tag">anulada${getFactura(f.anuladaPor) ? ` por ${esc(getFactura(f.anuladaPor).numero)}` : ''}</span>`;
    const cambios = cambiosDesdeEmision(d, f).length;
    return cambios ? `<span class="tag warn" title="Alguna sesión ha cambiado o se ha borrado después de emitir la factura">datos cambiados</span>` : '<span class="muted">emitida</span>';
  };
  const acciones = (f) => `<button class="ghost" data-action="ver-factura" data-id="${f.id}">PDF</button>
    ${f.tipo === 'ordinaria' && f.estado === 'emitida' ? `<button class="ghost" data-action="anular-factura" data-id="${f.id}">Anular</button>` : ''}
    <button class="ghost danger-text" data-action="borrar-factura" data-id="${f.id}">Borrar</button>`;
  const sinFacturar = d.sesiones.filter((x) => !x.facturaId && !x.seguimiento && x.importe > 0 && x.fecha.startsWith(prefijo())).length;
  return `
  <div class="toolbar"><h2>Facturas</h2>${periodoInput()}<span class="spacer"></span>
    <button class="primary" data-action="nueva-factura">+ Nueva factura</button></div>
  ${!cfg.nombre || !cfg.nif ? '<p class="card warn-box">Antes de emitir, rellena tus datos de facturación en <a href="#" data-action="nav" data-id="ajustes">Ajustes</a>.</p>' : ''}
  <section class="card">
  ${lista.length ? `<div class="scroll"><table class="ordenable">
    <thead><tr><th>Número</th><th>Fecha</th><th>Cliente</th><th class="num">Base</th><th class="num">IRPF</th><th class="num">Total</th><th>Estado</th><th></th></tr></thead>
    <tbody>${lista.map((f) => `
      <tr class="${f.estado === 'anulada' ? 'archived' : ''}">
        <td><a href="#" data-action="ver-factura" data-id="${f.id}">${esc(f.numero)}</a>${f.simplificada ? ' <span class="tag" title="Factura simplificada">simplificada</span>' : ''}</td><td>${fmtDate(f.fecha)}</td><td>${esc(nombreCliente(f))}${f.cliente?.anonimo ? ' <span class="muted small" title="El nombre no sale en la factura">(sin nombre en la factura)</span>' : ''}</td>
        <td class="num">${money(f.base)}</td><td class="num muted">${f.irpf ? money(-f.irpf) : '—'}</td><td class="num"><strong>${money(f.total)}</strong></td>
        <td>${estado(f)}</td><td class="right nowrap">${acciones(f)}</td>
      </tr>`).join('')}
    </tbody>
    <tfoot><tr><td colspan="3">${lista.length} facturas (sumando anuladas y rectificativas se compensan)</td>
      <td class="num">${money(lista.reduce((a, f) => a + f.base, 0))}</td><td class="num">${money(-lista.reduce((a, f) => a + f.irpf, 0))}</td>
      <td class="num">${money(lista.reduce((a, f) => a + f.total, 0))}</td><td colspan="2"></td></tr></tfoot>
  </table></div>` : `<p class="empty">No hay facturas en ${nombrePeriodo()}.</p>`}
  <p class="muted small">${vigentes.length} vigentes en ${nombrePeriodo()}${sinFacturar ? ` · ${sinFacturar} sesiones con importe sin facturar en el periodo` : ''}.
    La factura guarda una copia de los datos al emitirla: si luego cambias una sesión, la factura no cambia (sale "datos cambiados").
    Para corregirla: <strong>Anular</strong> crea una factura rectificativa en negativo y deja las sesiones libres para volver a facturar;
    <strong>Borrar</strong> la elimina sin dejar rastro.</p>
  </section>`;
}

// "P2600075 → P2600074, …" para avisar antes de renumerar facturas que ya existían.
export const textoRenumeracion = (cambios, max = 6) => (cambios.length
  ? `${cambios.length} ${cambios.length === 1 ? 'factura cambia' : 'facturas cambian'} de número: `
    + `${cambios.slice(0, max).map((c) => `${c.de} → ${c.a}`).join(', ')}${cambios.length > max ? '…' : ''}`
  : '');

// Clientes que se pueden facturar: particulares que pagan cada sesión y empresas.
export const facturables = () => store.data.pacientes.filter((p) => esEmpresa(p) || !p.empresaId);
export const sesionesSinFacturar = (pid) => store.data.sesiones
  .filter((s) => s.pacienteId === pid && !s.facturaId && !s.seguimiento && s.importe > 0)
  .sort((a, b) => b.fecha.localeCompare(a.fecha));

// Nombre del cliente de una factura (las simplificadas pueden no llevarlo impreso: se busca por su id).
const nombreCliente = (f) => f.cliente?.nombre || nombrePaciente(f.cliente?.id);

export function formFactura(preset = {}) {
  const d = store.data;
  ui.ultimaFactura = '';
  const clientes = facturables().filter((p) => p.activo || p.id === preset.clienteId || sesionesSinFacturar(p.id).length)
    .sort((a, b) => (sesionesSinFacturar(b.id).length > 0) - (sesionesSinFacturar(a.id).length > 0) || byName(a, b));
  const form = openForm({
    title: 'Nueva factura',
    fields: [
      { name: 'clienteId', label: 'Cliente', type: 'combo', required: true,
        options: clientes.map((p) => [p.id, `${p.nombre}${esEmpresa(p) ? ' (empresa)' : ''}${sesionesSinFacturar(p.id).length ? ` · ${sesionesSinFacturar(p.id).length} sin facturar` : ''}`]) },
      { name: 'fecha', label: 'Fecha de la factura', type: 'date', required: true, half: true },
      { name: 'tipoFactura', label: 'Tipo', type: 'select', half: true,
        options: [['completa', 'Completa'], ['simplificada', `Simplificada (hasta ${MAX_SIMPLIFICADA} €)`]] },
      { name: 'conCliente', label: 'Poner el nombre y el NIF del paciente (en la simplificada es opcional)', type: 'checkbox' },
      { name: 'numero', type: 'note' },
      { name: 'sesiones', type: 'note' },
      { name: 'resumen', type: 'note' },
      { name: 'notas', label: 'Nota en la factura (opcional)', type: 'textarea' },
    ],
    values: { clienteId: preset.clienteId || '', fecha: today(), tipoFactura: facturacionCfg(d).porDefecto, conCliente: true },
    onSave: (v) => {
      const cliente = getPaciente(v.clienteId);
      const ids = [...form.querySelectorAll('[data-ses]:checked')].map((c) => c.value);
      const sesiones = d.sesiones.filter((s) => ids.includes(s.id));
      const simplificada = v.tipoFactura === 'simplificada';
      const probs = problemasFactura(d, cliente, sesiones, { simplificada });
      if (probs.length) throw new Error(probs.join(' '));
      return store.update((dd) => {
        const f = crearFactura(dd, { cliente, sesiones, fecha: v.fecha, notas: v.notas, id: uid(), creado: new Date().toISOString(),
          simplificada, conCliente: v.conCliente });
        dd.facturas.push(f);
        for (const s of dd.sesiones) if (ids.includes(s.id)) s.facturaId = f.id;
        renumerar(dd);
        ui.ultimaFactura = f.id;
      });
    },
  });
  const cont = form.querySelector('[data-note=sesiones]');
  const resumen = form.querySelector('[data-note=resumen]');
  const numero = form.querySelector('[data-note=numero]');
  const { tipoFactura, conCliente } = form.elements;
  const esSimpl = () => tipoFactura.value === 'simplificada';
  const pintarNumero = () => {
    const fecha = form.elements.fecha.value || today();
    const serie = serieDe(facturacionCfg(d), { simplificada: esSimpl() });
    const cambios = simularNumeracion(d, (c) => c.facturas.push({ id: '_nueva', serie, anio: fecha.slice(0, 4), fecha, n: 1e9, tipo: 'ordinaria' }));
    numero.innerHTML = `Número: <strong>${esc(siguienteNumero(d, serie, fecha.slice(0, 4), fecha).numero)}</strong>`
      + (cambios.length ? `<br><span class="warn-text">Es anterior a otras facturas: ${esc(textoRenumeracion(cambios))}.</span>` : '');
  };
  const recalc = () => {
    const ids = [...form.querySelectorAll('[data-ses]:checked')].map((c) => c.value);
    const ses = d.sesiones.filter((s) => ids.includes(s.id));
    const base = sum(ses);
    const pct = ses[0]?.irpfPct || 0;
    const irpf = Math.round(base * pct) / 100;
    const cli = getPaciente(form.elements.clienteId.value);
    // A una empresa no se le puede hacer simplificada: se cambia sola a completa.
    const opSimpl = tipoFactura.querySelector('option[value=simplificada]');
    opSimpl.disabled = esEmpresa(cli);
    if (esEmpresa(cli) && esSimpl()) { tipoFactura.value = 'completa'; pintarNumero(); }
    mostrar(form, 'conCliente', esSimpl());
    const avisos = [...problemasFactura(d, cli, ses, { simplificada: esSimpl() }).filter((x) => !/Elige/.test(x)),
      ...(cli && !cli.nif && !esSimpl() ? ['El cliente no tiene NIF (puedes añadirlo en Pacientes).'] : [])];
    // Sugerencia: si es completa pero cumple las condiciones, se puede hacer simplificada (y al revés no hace falta avisar).
    const puede = cli && ses.length && !motivoNoSimplificada(cli, ses);
    resumen.innerHTML = ses.length ? `${ses.length} ${ses.length === 1 ? 'sesión' : 'sesiones'} · base ${money(base)}${irpf ? ` · IRPF ${fmtNum(pct)} % −${money(irpf)}` : ''} · <strong>total ${money(base - irpf)}</strong>`
      + (avisos.length ? `<br><span class="warn-text">${avisos.map(esc).join(' ')}</span>` : '')
      + (!esSimpl() && puede ? '<br><span class="muted">También se puede hacer como factura simplificada.</span>' : '') : '';
  };
  const pintarSesiones = (pid) => {
    const lista = pid ? sesionesSinFacturar(pid) : [];
    // Por defecto: las indicadas, o las del mes más reciente con sesiones sin facturar.
    const mes = lista[0]?.fecha.slice(0, 7);
    const marcada = (s) => (preset.sesionIds ? preset.sesionIds.includes(s.id) : s.fecha.startsWith(mes));
    cont.innerHTML = !pid ? '' : lista.length ? `<strong>Sesiones sin facturar</strong>
      <span class="small"> · <a href="#" data-act="todas">todas</a> · <a href="#" data-act="ninguna">ninguna</a></span>
      <div class="lista-check">${lista.map((s) => `<label class="check"><input type="checkbox" data-ses value="${s.id}" ${marcada(s) ? 'checked' : ''}>
        ${fmtDate(s.fecha)} · ${money(s.importe)}${s.irpfPct ? ` · IRPF ${fmtNum(s.irpfPct)} %` : ''} · ${s.pagado ? 'cobrada' : 'pendiente'}${s.notas ? ` · <span class="muted">${esc(s.notas)}</span>` : ''}</label>`).join('')}</div>`
      : '<span class="muted">Este cliente no tiene sesiones con importe sin facturar.</span>';
    cont.querySelectorAll('[data-ses]').forEach((c) => { c.onchange = recalc; });
    cont.querySelector('[data-act=todas]')?.addEventListener('click', (e) => { e.preventDefault(); cont.querySelectorAll('[data-ses]').forEach((c) => { c.checked = true; }); recalc(); });
    cont.querySelector('[data-act=ninguna]')?.addEventListener('click', (e) => { e.preventDefault(); cont.querySelectorAll('[data-ses]').forEach((c) => { c.checked = false; }); recalc(); });
    recalc();
  };
  setupCombo(form, 'clienteId', (id) => { preset = {}; pintarSesiones(id); });
  form.elements.fecha.onchange = pintarNumero;
  tipoFactura.onchange = () => { pintarNumero(); recalc(); };
  pintarNumero();
  pintarSesiones(preset.clienteId);
  // Tras emitir, ir a Facturas para poder abrir el PDF.
  const prevSubmit = form.onsubmit;
  form.onsubmit = async (e) => { await prevSubmit(e); if (!modal.open && ui.ultimaFactura) { ui.view = 'facturas'; ui.periodo = 'mes'; ui.mes = getFactura(ui.ultimaFactura)?.fecha.slice(0, 7) || ui.mes; renderView(); } };
}

// Facturas en lote (desde la selección de Actividad), siempre en orden de fecha:
//  'sesion'   una factura por sesión, con la fecha de la sesión (como la app anterior)
//  'cliente'  una factura por cliente (y retención) con todas sus sesiones, con la fecha indicada
// tipo 'simplificada': simplificada cuando se pueda (particular, ≤ 400 €, sin IRPF); si no, completa.
// Devuelve las facturas creadas. Hace falta renumerar después (lo hace aquí).
export function crearLote(dd, ids, modo, fecha, tipo = 'completa') {
  const ses = dd.sesiones.filter((s) => ids.includes(s.id) && !s.facturaId && !s.seguimiento && s.importe > 0)
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.creado || '').localeCompare(b.creado || ''));
  const grupos = [];
  if (modo === 'sesion') ses.forEach((s) => grupos.push({ fecha: s.fecha, sesiones: [s] }));
  else {
    const porCliente = new Map();
    for (const s of ses) {
      const k = `${s.pacienteId}|${s.irpfPct || 0}`;
      if (!porCliente.has(k)) { porCliente.set(k, { fecha, sesiones: [] }); grupos.push(porCliente.get(k)); }
      porCliente.get(k).sesiones.push(s);
    }
  }
  const creadas = [];
  const ahora = new Date().toISOString();
  for (const g of grupos) {
    const cliente = dd.pacientes.find((p) => p.id === g.sesiones[0].pacienteId);
    const simplificada = tipo === 'simplificada' && !motivoNoSimplificada(cliente, g.sesiones);
    const f = crearFactura(dd, { cliente, sesiones: g.sesiones, fecha: g.fecha, id: uid(), creado: ahora, simplificada });
    dd.facturas.push(f);
    for (const s of g.sesiones) s.facturaId = f.id;
    creadas.push(f);
  }
  renumerar(dd);
  return creadas;
}

export function formLote() {
  const d = store.data;
  const ids = [...ui.sel];
  const cfg = facturacionCfg(d);
  if (!cfg.nombre || !cfg.nif) { alert('Antes de facturar, rellena tus datos de facturación en Ajustes.'); return; }
  const form = openForm({
    title: 'Facturar las sesiones seleccionadas',
    fields: [
      { name: 'modo', label: 'Cómo', type: 'select', options: [
        ['sesion', 'Una factura por sesión, con la fecha de cada sesión'],
        ['cliente', 'Una factura por cliente con todas sus sesiones']] },
      { name: 'tipo', label: 'Tipo de factura', type: 'select', options: [
        ['completa', 'Completas'],
        ['simplificada', `Simplificadas cuando se pueda (particulares, hasta ${MAX_SIMPLIFICADA} €, sin IRPF); si no, completas`]] },
      { name: 'fecha', label: 'Fecha de las facturas', type: 'date', half: true },
      { name: 'previa', type: 'note' },
    ],
    values: { modo: 'sesion', fecha: today(), tipo: cfg.porDefecto },
    onSave: (v) => store.update((dd) => { crearLote(dd, ids, v.modo, v.fecha, v.tipo); ui.sel.clear(); }),
  });
  const { modo, fecha, tipo } = form.elements;
  const previa = form.querySelector('[data-note=previa]');
  const pintar = () => {
    mostrar(form, 'fecha', modo.value === 'cliente');
    // Simulación sobre una copia para enseñar los números exactos antes de emitir.
    const copia = structuredClone({ ...d, facturas: d.facturas, sesiones: d.sesiones });
    const antes = new Map(d.facturas.map((f) => [f.id, f.numero]));
    const creadas = crearLote(copia, ids, modo.value, fecha.value || today(), tipo.value);
    const cambios = copia.facturas.filter((f) => antes.has(f.id) && antes.get(f.id) !== f.numero).map((f) => ({ de: antes.get(f.id), a: f.numero }));
    const omitidas = ids.length - creadas.reduce((a, f) => a + f.lineas.length, 0);
    // Rango de números por serie: "P2600080 … P2600082 · S2600001 … S2600004".
    const porSerie = {};
    for (const f of creadas) (porSerie[f.serie] ??= []).push(f.numero);
    const rangos = Object.values(porSerie).map((ns) => { ns.sort(); return `<strong>${esc(ns[0])}</strong>${ns.length > 1 ? ` … <strong>${esc(ns.at(-1))}</strong>` : ''}`; }).join(' · ');
    const nSimpl = creadas.filter((f) => f.simplificada).length;
    previa.innerHTML = creadas.length
      ? `Se emitirán <strong>${creadas.length} ${creadas.length === 1 ? 'factura' : 'facturas'}</strong>, en orden de fecha: ${rangos}`
        + ` · total ${money(creadas.reduce((a, f) => a + f.total, 0))}.`
        + (tipo.value === 'simplificada' ? `<br>${nSimpl} ${nSimpl === 1 ? 'simplificada' : 'simplificadas'}${creadas.length - nSimpl ? ` y ${creadas.length - nSimpl} ${creadas.length - nSimpl === 1 ? 'completa' : 'completas'} (empresas, más de ${MAX_SIMPLIFICADA} € o con IRPF)` : ''}.` : '')
        + (omitidas ? `<br>${omitidas} ${omitidas === 1 ? 'sesión no se factura' : 'sesiones no se facturan'} (ya facturadas o de seguimiento).` : '')
        + (cambios.length ? `<br><span class="warn-text">Hay facturas posteriores: ${esc(textoRenumeracion(cambios))}.</span>` : '')
      : 'Ninguna de las sesiones seleccionadas se puede facturar (ya facturadas o de seguimiento).';
  };
  modo.onchange = pintar; fecha.onchange = pintar; tipo.onchange = pintar; pintar();
}

// Anular = factura rectificativa por el total, en negativo. Las sesiones quedan libres para volver a facturarlas.
export function formAnular(f) {
  if (!f) return;
  openForm({
    title: `Anular la factura ${f.numero}`,
    fields: [
      { name: 'info', type: 'note' },
      { name: 'fecha', label: 'Fecha de la rectificativa', type: 'date', required: true },
      { name: 'motivo', label: 'Motivo', required: true },
    ],
    values: { fecha: today() },
    onSave: (v) => {
      if (v.fecha < f.fecha) throw new Error('La rectificativa no puede ser anterior a la factura que anula.');
      return store.update((d) => {
        const orig = findIn(d.facturas, f.id);
        const r = crearRectificativa(d, orig, { fecha: v.fecha, motivo: v.motivo, id: uid(), creado: new Date().toISOString() });
        d.facturas.push(r);
        orig.estado = 'anulada';
        orig.anuladaPor = r.id;
        for (const s of d.sesiones) if (s.facturaId === orig.id) s.facturaId = '';
        renumerar(d);
      });
    },
  });
  modal.querySelector('[data-note=info]').innerHTML = `Se creará la factura rectificativa <strong>${esc(siguienteNumero(store.data, serieDe(facturacionCfg(store.data), { simplificada: !!f.simplificada, rectificativa: true }), today().slice(0, 4), today()).numero)}</strong>
    por ${money(-f.total)} (${esc(nombreCliente(f))}).${f.simplificada ? ' Será una rectificativa de la factura simplificada, en su propia serie.' : ''} La ${esc(f.numero)} quedará anulada y sus sesiones, sin facturar, para emitir una nueva si hace falta.`;
}

export async function borrarFactura(f) {
  if (!f) return;
  const d = store.data;
  const cambios = simularNumeracion(d, (c) => { c.facturas = c.facturas.filter((x) => x.id !== f.id); });
  const texto = `Se borrará la factura ${f.numero} definitivamente.\n\n`
    + (f.tipo === 'rectificativa' ? `La ${f.rectificaNumero} volverá a estar vigente.\n`
      : 'Sus sesiones quedarán sin facturar.\n')
    + (cambios.length ? `\nLas posteriores se renumeran para no dejar hueco. ${textoRenumeracion(cambios, 10)}.\n`
      + 'Si alguna ya estaba enviada, el cliente tendrá el número antiguo.\n' : '')
    + '\n¿Borrar?';
  if (!confirm(texto)) return;
  await store.update((dd) => {
    const x = findIn(dd.facturas, f.id);
    dd.facturas = dd.facturas.filter((y) => y.id !== f.id);
    if (x.tipo === 'rectificativa') {
      const orig = dd.facturas.find((y) => y.id === x.rectificaA);
      if (orig) {
        orig.estado = 'emitida'; orig.anuladaPor = '';
        // Vuelven a la factura original las sesiones que no se hayan facturado de nuevo mientras tanto.
        const ids = new Set(orig.lineas.map((l) => l.sesionId));
        for (const s of dd.sesiones) if (ids.has(s.id) && !s.facturaId) s.facturaId = orig.id;
      }
    } else {
      for (const s of dd.sesiones) if (s.facturaId === x.id) s.facturaId = '';
      for (const y of dd.facturas) if (y.rectificaA === x.id) y.rectificaA = ''; // la rectificativa conserva el número
    }
    renumerar(dd);
  });
  renderView();
}

// Abre la factura en una ventana para imprimir o "Guardar como PDF" (el nombre del archivo es el número).
export function verFactura(f) {
  if (!f) return;
  const w = window.open('', '_blank');
  if (!w) { alert('El navegador ha bloqueado la ventana de la factura. Permite las ventanas emergentes para esta página.'); return; }
  w.document.write(htmlFactura(f));
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 300);
}
