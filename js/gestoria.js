// CSV trimestral de ingresos y gastos para la gestoría (sin DOM, para poder probarlo con node).
// Formato pensado para abrirlo con Excel en español: separador ";", decimales con coma y BOM UTF-8.
//  - Ingresos: sesiones y cobros a empresas con importe (las de seguimiento no tienen importe) y otros ingresos.
//  - Gastos: los gastos apuntados (incluidos los periódicos). La comisión de cada clínica va en su sesión.
//  - La provisión para Hacienda no se incluye: es una reserva, no un gasto.
// Fecha = la de la sesión, ingreso o gasto (no la del cobro). Las sesiones programadas (futuras sin cobrar) no salen.
import { esProgramada } from './calculos.js';

export const trimestreDe = (fecha) => Math.ceil(Number(fecha.slice(5, 7)) / 3);
// Último trimestre terminado antes de `hoy` (es el que se suele declarar): { anio, t }.
export function trimestreAnterior(hoy) {
  const t = trimestreDe(hoy) - 1;
  return t ? { anio: hoy.slice(0, 4), t } : { anio: String(Number(hoy.slice(0, 4)) - 1), t: 4 };
}

const COLUMNAS = ['Fecha', 'Tipo', 'Categoría', 'Concepto / cliente', 'NIF', 'Nº factura', 'Importe', 'IRPF retenido',
  'Comisión clínica', 'Clínica', 'Cobrado'];

const dec = (n) => (n ? (Math.round(n * 100) / 100).toFixed(2).replace('.', ',') : '0,00');
const fecha = (iso) => iso.split('-').reverse().join('/');
const celda = (v) => {
  const t = String(v ?? '');
  return /[";\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

export function filasGestoria(d, anio, t, hoy = '9999-12-31') {
  const enTri = (f) => f?.startsWith(`${anio}-`) && trimestreDe(f) === t;
  const pac = new Map(d.pacientes.map((p) => [p.id, p]));
  const cli = new Map(d.clinicas.map((c) => [c.id, c]));
  const fac = new Map((d.facturas ?? []).map((f) => [f.id, f]));
  const filas = [];
  for (const s of d.sesiones) {
    if (!enTri(s.fecha) || s.seguimiento || !(s.importe > 0) || esProgramada(s, hoy)) continue;
    const p = pac.get(s.pacienteId);
    const empresa = p?.tipo === 'empresa';
    filas.push({
      fecha: s.fecha, tipo: 'Ingreso', categoria: empresa ? 'Cobro a empresa' : 'Sesión', concepto: p?.nombre ?? '', nif: p?.nif ?? '',
      factura: fac.get(s.facturaId)?.numero ?? '', importe: s.importe, irpf: s.irpf || 0, comision: s.comision || 0,
      clinica: cli.get(s.clinicaId)?.nombre ?? '', cobrado: s.pagado ? 'Sí' : 'No',
    });
  }
  for (const g of d.ingresos ?? []) {
    if (!enTri(g.fecha)) continue;
    filas.push({ fecha: g.fecha, tipo: 'Ingreso', categoria: g.categoria || 'Otros ingresos', concepto: g.concepto, nif: '', factura: '',
      importe: g.importe || 0, irpf: g.irpf || 0, comision: 0, clinica: '', cobrado: '' });
  }
  for (const g of d.gastos ?? []) {
    if (!enTri(g.fecha)) continue;
    filas.push({ fecha: g.fecha, tipo: 'Gasto', categoria: g.categoria || '', concepto: g.concepto, nif: '', factura: '',
      importe: g.importe || 0, irpf: 0, comision: 0, clinica: '', cobrado: '' });
  }
  const orden = { Ingreso: 0, Gasto: 1 };
  return filas.sort((a, b) => orden[a.tipo] - orden[b.tipo] || a.fecha.localeCompare(b.fecha) || a.concepto.localeCompare(b.concepto, 'es'));
}

export function csvGestoria(d, anio, t, hoy) {
  const filas = filasGestoria(d, anio, t, hoy);
  const tot = (tipo, k) => filas.filter((f) => f.tipo === tipo).reduce((a, f) => a + f[k], 0);
  const lineas = [COLUMNAS, ...filas.map((f) => [fecha(f.fecha), f.tipo, f.categoria, f.concepto, f.nif, f.factura,
    dec(f.importe), dec(f.irpf), dec(f.comision), f.clinica, f.cobrado])];
  lineas.push([], ['', 'Total ingresos', '', '', '', '', dec(tot('Ingreso', 'importe')), dec(tot('Ingreso', 'irpf')), dec(tot('Ingreso', 'comision'))],
    ['', 'Total gastos', '', '', '', '', dec(tot('Gasto', 'importe'))]);
  return `﻿${lineas.map((l) => l.map(celda).join(';')).join('\r\n')}\r\n`;
}
