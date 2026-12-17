// Cálculos de dinero: totales por mes, IRPF y provisión trimestral para Hacienda. Sin código de interfaz.
//
// Por mes 'YYYY-MM' se acumula:
//  n            sesiones de pacientes (incluidas las de seguimiento y las canceladas, que no tienen importe; no cuentan los
//               cobros a empresas)
//  programadas / previsto   sesiones futuras (fecha posterior a hoy) aún sin cobrar: nº e importe. No cuentan en nada más
//               (ni en n, bruto ni pendiente) hasta que llega su fecha. Si se cobran por adelantado, cuentan como cobradas.
//  bruto        importe de sesiones y cobros a empresas (cobrados o no)
//  comisiones   comisiones de clínicas
//  cobrado      bruto de lo ya cobrado; comCobradas / irpfCobrado: su comisión e IRPF retenido
//  otros        otros ingresos (pestaña Ingresos); irpfOtros: su IRPF retenido
//  gastos       gastos apuntados
//  provision    provisión para Hacienda (se apunta en el último mes de cada trimestre). Es aproximada: si se conoce
//               el importe final de un trimestre (gastos deducibles, etc.), se guarda a mano en
//               ajustes.provisionManual['YYYY-T'] = { importe, pagado, fechaPago } y sustituye al cálculo.
//               Mientras no está pagada es "provisional"; al marcarla pagada, el importe es lo realmente pagado.
// Neto = cobrado − comisiones − IRPF retenido + otros ingresos − IRPF de otros − gastos − provisión.

export const PROVISION_DEF = { activo: true, pct: 20, base: 'bruto', restarIrpf: true };
export const provisionCfg = (d) => ({ ...PROVISION_DEF, ...(d.ajustes?.provision ?? {}) });

const pad = (n) => String(n).padStart(2, '0');
const r2 = (n) => Math.round(n * 100) / 100;
// Sesión programada: con fecha posterior a hoy y sin cobrar (o de seguimiento, que no se cobra). Aún no ha ocurrido.
export const esProgramada = (s, hoy) => s.fecha > hoy && !s.cancelada && (!s.pagado || !!s.seguimiento);
export const irpfDe = (importe, pct) => r2(((importe || 0) * (pct || 0)) / 100);

// Sesiones de seguimiento de los pacientes que se atienden a través de una empresa (p.empresaId), opcionalmente de un
// mes 'YYYY-MM'. Sirve para cuadrar el cobro mensual de la empresa con las sesiones del mes. Cuentan también las
// canceladas; con `soloCanceladas` se cuentan solo esas.
export function seguimientoDeEmpresa(d, empresaId, ym = '', soloCanceladas = false) {
  const ids = new Set(d.pacientes.filter((p) => p.empresaId === empresaId).map((p) => p.id));
  return d.sesiones.filter((s) => s.seguimiento && (!soloCanceladas || s.cancelada) && ids.has(s.pacienteId) && s.fecha.startsWith(ym)).length;
}

// Recuento para la lista de Pacientes:
//  sesiones  empresa: las de seguimiento de sus pacientes. Paciente: las suyas (con o sin importe, también las canceladas).
//  cobros    lo que se le cobra: en una empresa, sus cobros mensuales; en un paciente, sus sesiones con importe
//            (las de seguimiento y las canceladas no se cobran).
export function recuentoPaciente(d, p) {
  const propias = d.sesiones.filter((s) => s.pacienteId === p.id);
  const cobros = propias.filter((s) => !s.seguimiento && (s.importe || 0) > 0).length;
  return { sesiones: p.tipo === 'empresa' ? seguimientoDeEmpresa(d, p.id) : propias.length, cobros };
}

// De quién viene una sesión o un cobro: id de la clínica, 'emp:<id>' (cobros a la empresa y seguimiento de sus pacientes) o '' (particular).
const origenDe = (s, p) => (p?.tipo === 'empresa' ? `emp:${p.id}` : s.seguimiento && p?.empresaId ? `emp:${p.empresaId}` : s.clinicaId || '');

// Para la pestaña Clínicas: { origen: { pacientes, n, movs } } de un periodo ('YYYY' o 'YYYY-MM').
//  pacientes: activos ahora (la empresa no es paciente de nadie); n: sesiones, sin contar los cobros mensuales; movs: sesiones y cobros, para los importes.
export function porOrigen(d, periodo) {
  const res = {};
  const de = (k) => (res[k] ??= { pacientes: 0, n: 0, movs: [] });
  const pac = new Map(d.pacientes.map((p) => [p.id, p]));
  for (const p of d.pacientes) if (p.activo && p.tipo !== 'empresa') de(p.empresaId ? `emp:${p.empresaId}` : p.clinicaId || '').pacientes += 1;
  for (const s of d.sesiones) {
    if (!s.fecha.startsWith(periodo)) continue;
    const p = pac.get(s.pacienteId);
    const o = de(origenDe(s, p));
    o.movs.push(s);
    if (p?.tipo !== 'empresa') o.n += 1;
  }
  return res;
}

// Desglose de un año para Histórico: { 'YYYY-MM': { origenes: { clave: { n, cobros, bruto, comisiones } }, gastos: { categoría: € } } }
//  clave: id de la clínica, 'emp:<id>' (empresa) o '' (particular).
//  n: sesiones, también las canceladas (en una empresa, las de seguimiento de sus pacientes); cobros: cobros mensuales a la empresa.
// No cuentan las programadas. La provisión para Hacienda no es un gasto: no está aquí.
export function desglosePorMes(d, anio, hoy) {
  const res = {};
  const mes = (f) => (res[f.slice(0, 7)] ??= { origenes: {}, gastos: {} });
  const pac = new Map((d.pacientes ?? []).map((p) => [p.id, p]));
  for (const s of d.sesiones ?? []) {
    if (!s.fecha.startsWith(`${anio}-`) || esProgramada(s, hoy)) continue;
    const p = pac.get(s.pacienteId);
    const empresa = p?.tipo === 'empresa';
    const clave = origenDe(s, p);
    const o = (mes(s.fecha).origenes[clave] ??= { n: 0, cobros: 0, bruto: 0, comisiones: 0 });
    if (empresa) o.cobros += 1; else o.n += 1;
    o.bruto += s.importe || 0; o.comisiones += s.comision || 0;
  }
  for (const g of d.gastos ?? []) {
    if (!g.fecha.startsWith(`${anio}-`)) continue;
    const x = mes(g.fecha).gastos;
    const cat = g.categoria || 'Sin categoría';
    x[cat] = r2((x[cat] || 0) + (g.importe || 0));
  }
  return res;
}

// Total del año por origen: la suma de desglosePorMes, para que las dos tablas de Histórico cuadren.
export function desglosePorAnio(d, anio, hoy) {
  const res = {};
  for (const { origenes } of Object.values(desglosePorMes(d, anio, hoy))) {
    for (const [clave, o] of Object.entries(origenes)) {
      const t = (res[clave] ??= { n: 0, cobros: 0, bruto: 0, comisiones: 0 });
      for (const k in t) t[k] += o[k];
    }
  }
  return res;
}

export const nuevoAgr = () => ({
  n: 0, programadas: 0, previsto: 0, bruto: 0, comisiones: 0, cobrado: 0, comCobradas: 0, irpf: 0, irpfCobrado: 0,
  otros: 0, irpfOtros: 0, gastos: 0, provision: 0,
});

export const cerrarAgr = (a) => ({
  ...a,
  pendiente: a.bruto - a.cobrado,
  ingresos: a.cobrado + a.otros,
  irpfRetenido: a.irpfCobrado + a.irpfOtros,
  neto: a.cobrado - a.comCobradas - a.irpfCobrado + a.otros - a.irpfOtros - a.gastos - a.provision,
});

export function sumarAgr(lista) {
  const t = nuevoAgr();
  lista.forEach((a) => { for (const k in t) t[k] += a[k] || 0; });
  return cerrarAgr(t);
}

// Último día del trimestre t (1–4) del año y.
export const finTrimestre = (y, t) => {
  const m = t * 3;
  return `${y}-${pad(m)}-${new Date(Number(y), m, 0).getDate()}`;
};

// Provisión de un trimestre a partir de sus totales (sin provisión).
//  base 'bruto': ingresos cobrados (sesiones + otros). base 'beneficio': ingresos − comisiones − gastos.
//  restarIrpf: descuenta lo que ya han retenido los clientes (como el modelo 130).
export function calcularProvision(a, cfg) {
  if (!cfg.activo || !cfg.pct) return { importe: 0, base: 0 };
  const ingresos = a.cobrado + a.otros;
  const base = cfg.base === 'beneficio' ? ingresos - a.comCobradas - a.gastos : ingresos;
  const bruta = (Math.max(base, 0) * cfg.pct) / 100;
  const ret = cfg.restarIrpf ? a.irpfCobrado + a.irpfOtros : 0;
  return { importe: r2(Math.max(bruta - ret, 0)), base: r2(base), bruta: r2(bruta), retenido: r2(ret) };
}

// Totales por mes de todos los datos, con la provisión de cada trimestre ya incluida.
// `hoy` ('YYYY-MM-DD') evita calcular provisiones de trimestres futuros.
export function agregarPorMes(d, hoy) {
  const porMes = {};
  const mes = (ym) => (porMes[ym] ??= nuevoAgr());
  const tipo = Object.fromEntries((d.pacientes ?? []).map((p) => [p.id, p.tipo]));
  for (const s of d.sesiones ?? []) {
    const a = mes(s.fecha.slice(0, 7));
    const bruto = s.importe || 0, com = s.comision || 0, irpf = s.irpf || 0;
    if (esProgramada(s, hoy)) { a.programadas += 1; a.previsto += bruto; continue; }
    if (tipo[s.pacienteId] !== 'empresa') a.n += 1;
    a.bruto += bruto; a.comisiones += com; a.irpf += irpf;
    if (s.pagado) { a.cobrado += bruto; a.comCobradas += com; a.irpfCobrado += irpf; }
  }
  for (const i of d.ingresos ?? []) { const a = mes(i.fecha.slice(0, 7)); a.otros += i.importe || 0; a.irpfOtros += i.irpf || 0; }
  for (const g of d.gastos ?? []) mes(g.fecha.slice(0, 7)).gastos += g.importe || 0;

  const provisiones = calcularProvisiones(porMes, provisionCfg(d), hoy, d.ajustes?.provisionManual ?? {});
  for (const p of provisiones) mes(p.fecha.slice(0, 7)).provision += p.importe;
  return { porMes, provisiones };
}

// Clave de trimestre: 'YYYY-T' (p. ej. '2026-4').
export const claveTrimestre = (fecha) => `${fecha.slice(0, 4)}-${Math.ceil(Number(fecha.slice(5, 7)) / 3)}`;

export function calcularProvisiones(porMes, cfg, hoy, manual = {}) {
  if (!cfg.activo) return [];
  const limite = hoy ? claveTrimestre(hoy) : '9999-4';
  const tris = new Set([...Object.keys(porMes).map((ym) => claveTrimestre(`${ym}-01`)), ...Object.keys(manual)]);
  const res = [];
  for (const k of [...tris].sort()) {
    const esManual = Object.hasOwn(manual, k);
    if (k > limite && !esManual) continue;
    const [y, t] = k.split('-');
    const a = sumarAgr([1, 2, 3].map((i) => porMes[`${y}-${pad((Number(t) - 1) * 3 + i)}`] ?? nuevoAgr()));
    const p = calcularProvision(a, cfg);
    const base = { clave: k, anio: y, trimestre: Number(t), fecha: finTrimestre(y, Number(t)), enCurso: k === limite, ...p, calculado: p.importe };
    // Compatibilidad: antes se guardaba solo el número.
    const m = esManual ? (typeof manual[k] === 'object' && manual[k] ? manual[k] : { importe: manual[k] }) : null;
    if (m) res.push({ ...base, importe: r2(Number(m.importe) || 0), manual: true, pagado: !!m.pagado, fechaPago: m.fechaPago || '' });
    else if (p.importe > 0) res.push({ ...base, manual: false, pagado: false, fechaPago: '' });
  }
  return res;
}

// ---------- gastos periódicos ----------
// Plantilla: { id, concepto, categoria, importe, frecuencia, desde:'YYYY-MM-DD' (primer cargo), hasta, activo, notas,
//              generados: ['YYYY-MM', …] }. Cada cargo se crea como gasto normal (con `recurrenteId`) cuando llega su
// fecha; `generados` recuerda los ya creados, así un gasto borrado a mano no vuelve a aparecer.
export const FRECUENCIAS = { mensual: 1, bimestral: 2, trimestral: 3, semestral: 6, anual: 12 };
export const NOMBRE_FRECUENCIA = { mensual: 'Mensual', bimestral: 'Cada 2 meses', trimestral: 'Trimestral', semestral: 'Semestral', anual: 'Anual' };

// Fechas de cargo de una plantilla hasta `limite` (incluido). El día se ajusta a meses más cortos (31 → 30, 28…).
export function ocurrencias(r, limite) {
  const paso = FRECUENCIAS[r.frecuencia] || 1;
  if (!r.desde) return [];
  const [y0, m0, d0] = r.desde.split('-').map(Number);
  const fin = r.hasta && r.hasta < limite ? r.hasta : limite;
  const res = [];
  for (let k = 0; k < 1200; k++) {
    const t = (y0 * 12 + (m0 - 1)) + k * paso;
    const y = Math.floor(t / 12), m = (t % 12) + 1;
    const dia = Math.min(d0, new Date(y, m, 0).getDate());
    const fecha = `${y}-${pad(m)}-${pad(dia)}`;
    if (fecha > fin) break;
    res.push({ fecha, clave: fecha.slice(0, 7) });
  }
  return res;
}

// Cargos que ya tocan y aún no se han creado.
export function recurrentesPendientes(d, hoy) {
  const res = [];
  for (const r of d.recurrentes ?? []) {
    if (!r.activo) continue;
    const hechos = new Set(r.generados ?? []);
    for (const o of ocurrencias(r, hoy)) if (!hechos.has(o.clave)) res.push({ r, ...o });
  }
  return res;
}

// Próximo cargo (después de hoy) y coste anual de una plantilla.
export const proximoCargo = (r, hoy) => (r.activo ? ocurrencias(r, '9999-12-31').find((o) => o.fecha > hoy && (!r.hasta || o.fecha <= r.hasta))?.fecha ?? '' : '');
export const costeAnual = (r) => r2(((r.importe || 0) * 12) / (FRECUENCIAS[r.frecuencia] || 1));
