// Pestaña Clínicas y conversión de una clínica en empresa.
import { comisionDe } from '../store.js';
import { porOrigen } from '../calculos.js';
import {
  store, modal, money, today, fmtDate, esc, num, sum,
  uid, byName, esEmpresa, empresas, sumCom, sumNeto, condicion, ui, renderView,
  prefijo, nombrePeriodo, periodoInput, findIn, podarSel, thSel, tdSel, claseSel, barraBorrar,
} from './comun.js';
import { norm, openForm, ponerEtiqueta } from './formularios.js';

export function viewClinicas() {
  const d = store.data;
  const lista = d.clinicas.slice().sort((a, b) => (b.activo - a.activo) || byName(a, b));
  const emps = empresas().slice().sort((a, b) => (b.activo - a.activo) || byName(a, b));
  const origenes = porOrigen(d, prefijo());
  const fila = (clave) => {
    const { pacientes, n, movs } = origenes[clave] ?? { pacientes: 0, n: 0, movs: [] };
    return `<td class="num">${pacientes}</td><td class="num">${n}</td><td class="num">${money(sum(movs))}</td>
      <td class="num">${money(sumCom(movs))}</td><td class="num"><strong>${money(sumNeto(movs))}</strong></td>`;
  };
  const sel = podarSel(lista.map((c) => c.id));
  return `
  <div class="toolbar"><h2>Clínicas</h2>${periodoInput()}<span class="spacer"></span><button class="primary" data-action="nueva-clinica">+ Nueva clínica</button></div>
  <section class="card">
  ${barraBorrar(sel.size)}
  ${lista.length || emps.length ? `<table class="ordenable">
    <thead><tr>${thSel(lista.map((c) => c.id))}<th>Clínica</th><th>Condiciones</th><th class="num">Pacientes activos</th><th class="num">Sesiones (${nombrePeriodo()})</th><th class="num">Bruto</th><th class="num">Comisión</th><th class="num">Neto</th><th></th></tr></thead>
    <tbody>${lista.map((c) => `
      <tr class="${c.activo ? '' : 'archived'} ${claseSel(c.id)}">
        ${tdSel(c.id)}<td><a href="#" data-action="ver-clinica" data-id="${c.id}">${esc(c.nombre)}</a>${c.activo ? '' : ' <span class="tag">archivada</span>'}</td>
        <td>${condicion(c)}${c.notas ? `<div class="muted small">${esc(c.notas)}</div>` : ''}</td>
        ${fila(c.id)}
        <td class="right"><button class="ghost" data-action="editar-clinica" data-id="${c.id}">Editar</button></td>
      </tr>`).join('')}
      ${emps.map((e) => `
      <tr class="${e.activo ? '' : 'archived'}">
        <td></td><td><a href="#" data-action="ver-clinica" data-id="emp:${e.id}">${esc(e.nombre)}</a> <span class="tag">empresa</span>${e.activo ? '' : ' <span class="tag">archivada</span>'}</td>
        <td class="muted">Cobro mensual, sin comisión</td>
        ${fila(`emp:${e.id}`)}
        <td class="right"><button class="ghost" data-action="editar-paciente" data-id="${e.id}">Editar</button></td>
      </tr>`).join('')}
      ${origenes[''] ? `<tr><td></td><td><a href="#" data-action="ver-clinica" data-id="particular">Particular</a></td><td class="muted">Sin comisión</td>${fila('')}<td></td></tr>` : ''}
    </tbody></table>` : '<p class="empty">Aún no hay clínicas. Añade las clínicas con las que trabaja y sus condiciones.</p>'}
  </section>`;
}

export function formClinica(c) {
  const form = openForm({
    title: c ? 'Editar clínica' : 'Nueva clínica',
    fields: [
      { name: 'nombre', label: 'Nombre', required: true },
      { name: 'tipo', label: 'Condiciones', type: 'select', options: [['porcentaje', 'Ella se queda un % del bruto'], ['fijo', 'Comisión fija por sesión (€)']], half: true },
      { name: 'valor', label: '% que se queda ella', type: 'number', half: true },
      { name: 'ejemplo', type: 'note' },
      { name: 'activo', label: 'Activa (desmárcalo para archivarla)', type: 'checkbox' },
      { name: 'notas', label: 'Otras condiciones / notas', type: 'textarea' },
      ...(c ? [{ name: 'convertir', type: 'note' }] : []),
    ],
    values: c ?? { tipo: 'porcentaje', activo: true },
    onSave: (v) => {
      if (v.valor < 0) throw new Error('El valor no puede ser negativo');
      if (v.tipo === 'porcentaje' && v.valor > 100) throw new Error('El porcentaje no puede ser mayor que 100');
      return store.update((d) => {
        if (c) Object.assign(findIn(d.clinicas, c.id), v);
        else d.clinicas.push({ id: uid(), creado: new Date().toISOString(), ...v });
      });
    },
    onDelete: c && (() => {
      const d = store.data;
      if (d.pacientes.some((p) => p.clinicaId === c.id) || d.sesiones.some((s) => s.clinicaId === c.id)) {
        throw new Error('Tiene pacientes o sesiones asignados. Desmarca "Activa" para archivarla en lugar de eliminarla.');
      }
      return store.update((dd) => { dd.clinicas = dd.clinicas.filter((x) => x.id !== c.id); });
    }),
  });
  // Ejemplo con 60 € para que se vea qué significa el número.
  const { tipo, valor } = form.elements;
  const nota = form.querySelector('[data-note=ejemplo]');
  const ejemplo = () => {
    const tmp = { tipo: tipo.value, valor: num(valor.value) };
    const com = comisionDe(tmp, 60);
    nota.innerHTML = tmp.valor ? `Ejemplo, sesión de 60 €: ella ${money(60 - com)} · clínica ${money(com)}` : 'Déjalo vacío si aún no sabes las condiciones (sin comisión).';
  };
  const etiqueta = () => ponerEtiqueta(form, 'valor', tipo.value === 'fijo' ? 'Comisión de la clínica por sesión (€)' : '% que se queda ella');
  tipo.onchange = () => { etiqueta(); ejemplo(); }; valor.oninput = ejemplo; etiqueta(); ejemplo();
  if (c) {
    const conv = form.querySelector('[data-note=convertir]');
    conv.innerHTML = '¿Esta clínica te paga una vez al mes por todo? <button type="button" class="ghost" data-act="convertir">Convertir en empresa…</button>';
    conv.querySelector('button').onclick = async () => {
      const nPac = store.data.pacientes.filter((p) => p.clinicaId === c.id).length;
      if (!confirm(`"${c.nombre}" pasará a ser un cliente empresa al que se cobra una vez al mes.\n\n`
        + `· Sus ${nPac} pacientes pasarán a atenderse a través de ella: sus sesiones nuevas serán de seguimiento, sin importe.\n`
        + '· Las sesiones ya registradas no cambian.\n· La clínica quedará archivada.\n\n¿Continuar?')) return;
      await convertirEnEmpresa(c.id);
      modal.close();
      ui.view = 'pacientes';
      renderView();
    };
  }
}

export async function convertirEnEmpresa(clinicaId) {
  await store.update((d) => {
    const c = findIn(d.clinicas, clinicaId);
    let e = d.pacientes.find((p) => esEmpresa(p) && norm(p.nombre) === norm(c.nombre));
    if (!e) {
      e = { id: uid(), creado: new Date().toISOString(), tipo: 'empresa', nombre: c.nombre, irpf: 15, clinicaId: '', empresaId: '',
        telefono: '', email: '', direccion: '', cp: '', ciudad: '', provincia: '', activo: true, notas: c.notas || '' };
      d.pacientes.push(e);
    }
    for (const p of d.pacientes) if (p.clinicaId === c.id) { p.clinicaId = ''; p.empresaId = e.id; }
    c.activo = false;
    c.notas = `${c.notas ? `${c.notas} · ` : ''}Convertida en empresa el ${fmtDate(today())}`;
  });
}
