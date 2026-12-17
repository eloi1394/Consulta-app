// Borrado en lote: qué se puede borrar de una selección y cómo hacerlo, con las mismas reglas que al borrar uno a uno.
// Sin código de interfaz (se prueba con node: tests/test_borrado.mjs).
//  - Pacientes: no se borran si tienen sesiones, pacientes atendidos a través de ellos (empresa) o cuestionarios (se archivan).
//  - Clínicas: no se borran si tienen pacientes o sesiones (se archivan).
//  - Sesiones facturadas: se quitan de su factura; si la factura se queda sin sesiones, se borra.
//  - Facturas: las sesiones quedan sin facturar; si es una rectificativa, la original vuelve a estar vigente.
//  - Gastos periódicos: los cargos ya apuntados se quedan como gastos normales.
//  - Si se borra o cambia alguna factura, hay que renumerar las posteriores (sin huecos): aplicarBorrado lo indica y
//    lo hace quien lo llama (así simularNumeracion puede calcular qué números cambiarían).
// Eliminar un paciente suelto (formulario de Editar) sí permite llevarse sus sesiones y cuestionarios: `planPaciente`.
import { quitarSesionDeFactura, borrarFacturaEn } from './facturas.js';

export const LISTAS = ['sesiones', 'pacientes', 'clinicas', 'ingresos', 'gastos', 'recurrentes', 'facturas', 'cuestionarios'];

export function planBorrado(d, ids) {
  const sel = new Set(ids);
  const de = Object.fromEntries(LISTAS.map((k) => [k, (d[k] ?? []).filter((x) => sel.has(x.id))]));
  const bloqueados = [];
  const pacientes = de.pacientes.filter((p) => {
    const motivo = d.sesiones.some((s) => s.pacienteId === p.id) ? 'tiene sesiones'
      : d.pacientes.some((x) => x.empresaId === p.id) ? 'hay pacientes atendidos a través de esta empresa'
        : (d.cuestionarios ?? []).some((c) => c.pacienteId === p.id) ? 'tiene cuestionarios' : '';
    if (motivo) bloqueados.push({ nombre: p.nombre, motivo });
    return !motivo;
  });
  const clinicas = de.clinicas.filter((c) => {
    const motivo = d.pacientes.some((p) => p.clinicaId === c.id) || d.sesiones.some((s) => s.clinicaId === c.id) ? 'tiene pacientes o sesiones' : '';
    if (motivo) bloqueados.push({ nombre: c.nombre, motivo });
    return !motivo;
  });
  const borrar = { ...de, pacientes, clinicas };
  // Facturas a las que se les quitan sesiones (sin contar las que ya se borran enteras).
  const facturasBorradas = new Set(borrar.facturas.map((f) => f.id));
  const facturasTocadas = [...new Set(borrar.sesiones.map((s) => s.facturaId).filter((id) => id && !facturasBorradas.has(id)))]
    .map((id) => d.facturas.find((f) => f.id === id)).filter(Boolean);
  const total = LISTAS.reduce((a, k) => a + borrar[k].length, 0);
  return { borrar, bloqueados, facturasTocadas, total };
}

// Eliminar un paciente con todo lo suyo (p. ej. uno de prueba). No se puede si tiene sesiones facturadas en la app o, si es
// una empresa, pacientes atendidos a través de ella: entonces `motivo` dice por qué. `facturadasAntes`: sesiones con el
// número de una factura de la app anterior en sus notas ("Factura P2600012"), para avisar.
export function planPaciente(d, id) {
  const sesiones = (d.sesiones ?? []).filter((s) => s.pacienteId === id);
  const cuestionarios = (d.cuestionarios ?? []).filter((c) => c.pacienteId === id);
  const enFactura = sesiones.some((s) => s.facturaId) || (d.facturas ?? []).some((f) => f.cliente?.id === id);
  const motivo = d.pacientes.some((x) => x.empresaId === id) ? 'Hay pacientes atendidos a través de esta empresa.'
    : enFactura ? 'Tiene facturas emitidas. Desmarca "Activo" para archivarlo en lugar de eliminarlo.' : '';
  return { id, motivo, sesiones, cuestionarios, facturadasAntes: sesiones.filter((s) => /Factura [A-Z]+\d{7}/.test(s.notas || '')).length };
}
export function borrarPaciente(d, id) {
  const { motivo } = planPaciente(d, id);
  if (motivo) throw new Error(motivo);
  d.sesiones = d.sesiones.filter((s) => s.pacienteId !== id);
  d.cuestionarios = (d.cuestionarios ?? []).filter((c) => c.pacienteId !== id);
  d.pacientes = d.pacientes.filter((p) => p.id !== id);
}

// Aplica el plan. Usa solo los ids, así sirve igual con los datos reales o con una copia (simularNumeracion).
// Devuelve true si ha tocado facturas (entonces hay que llamar a renumerar).
export function aplicarBorrado(d, plan) {
  const ids = (k) => new Set(plan.borrar[k].map((x) => x.id));
  const facturas = ids('facturas');
  let renumerarAlFinal = facturas.size > 0;
  for (const id of facturas) borrarFacturaEn(d, id);
  const sesiones = ids('sesiones');
  for (const s of d.sesiones ?? []) {
    if (sesiones.has(s.id) && s.facturaId) { quitarSesionDeFactura(d, s.id); renumerarAlFinal = true; }
  }
  if (d.sesiones) d.sesiones = d.sesiones.filter((s) => !sesiones.has(s.id));
  for (const k of ['pacientes', 'clinicas', 'ingresos', 'gastos', 'cuestionarios']) {
    const x = ids(k);
    if (x.size && d[k]) d[k] = d[k].filter((y) => !x.has(y.id));
  }
  const rec = ids('recurrentes');
  if (rec.size && d.recurrentes) {
    d.recurrentes = d.recurrentes.filter((r) => !rec.has(r.id));
    for (const g of d.gastos ?? []) if (rec.has(g.recurrenteId)) g.recurrenteId = '';
  }
  return renumerarAlFinal;
}
