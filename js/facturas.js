// Facturas: numeración, creación (copia fija de los datos), rectificativas y documento imprimible. Sin código de interfaz.
//
// Una factura guarda una COPIA de los datos con los que se emitió (emisor, cliente, líneas, importes). Las sesiones
// y los clientes se pueden seguir editando: la factura no cambia. Si hay un error se anula (factura rectificativa con
// los importes en negativo) o se borra, y se vuelve a emitir.
//
// factura: { id, numero:'P2600073', serie, anio, n, fecha, tipo:'ordinaria'|'rectificativa', simplificada, estado:'emitida'|'anulada',
//            rectificaA, rectificaNumero, anuladaPor, motivo, emisor:{…}, cliente:{…} | null,
//            lineas:[{ sesionId, fecha, concepto, importe }], base, irpfPct, irpf, total, notas, creado }
//
// SERIES: completas a pacientes `serie` (P), completas a empresas `serieEmpresa` (F), simplificadas `serieSimpl` (S) y las
// rectificativas de cada tipo (R, RS). Las facturas ya emitidas conservan la serie con la que se crearon.
//
// FACTURA SIMPLIFICADA (RD 1619/2012, arts. 4 y 7): `simplificada: true`. Solo para particulares, hasta 400 € (IVA
// incluido) y sin retención de IRPF. Serie propia (obligatorio si en el mismo año hay simplificadas y completas) y sus
// rectificativas en otra serie propia. No exige los datos del destinatario: el nombre/NIF del paciente es opcional.
// Contenido: número y serie, fecha de expedición (y la de cada sesión si es distinta), NIF y nombre del emisor,
// servicio prestado, mención de la exención de IVA y contraprestación total.

export const FACTURACION_DEF = {
  nombre: '', nif: '', direccion: '', iban: '', banco: '',
  concepto: 'Sesión de psicología',
  exencion: 'Factura exenta de IVA (art. 20.Uno.3º de la Ley 37/1992 del IVA)',
  serie: 'P', serieEmpresa: 'F', serieRect: 'R', serieSimpl: 'S', serieRectSimpl: 'RS', minimo: {},
  porDefecto: 'completa', // tipo de factura que se propone a los particulares: 'completa' | 'simplificada'
};
export const MAX_SIMPLIFICADA = 400;
export const facturacionCfg = (d) => ({ ...FACTURACION_DEF, ...(d.ajustes?.facturacion ?? {}) });

const r2 = (n) => Math.round(n * 100) / 100;
const pad = (n, w) => String(n).padStart(w, '0');
export const formatoNumero = (serie, anio, n) => `${serie}${String(anio).slice(2)}${pad(n, 5)}`;

// NUMERACIÓN: dentro de cada serie y año las facturas van SIEMPRE seguidas y en orden de fecha, empezando por el
// primer número del año (Ajustes; p. ej. 73 para continuar la app anterior). Al crear, borrar o cambiar la fecha de
// una factura se renumeran las posteriores (`renumerar`). Ojo: una factura ya enviada puede cambiar de número.
export const primerNumero = (d, serie, anio) => Number(facturacionCfg(d).minimo?.[`${serie}${anio}`]) || 1;

// Orden dentro de una serie: fecha, luego orden de creación (n anterior) para las del mismo día.
const ordenSerie = (a, b) => a.fecha.localeCompare(b.fecha) || (a.n || 0) - (b.n || 0) || (a.creado || '').localeCompare(b.creado || '');

// Renumera todas las series y años. Devuelve los cambios [{ id, de, a }] (de = '' si la factura es nueva).
export function renumerar(d) {
  const grupos = {};
  for (const f of d.facturas ?? []) (grupos[`${f.serie}|${f.anio}`] ??= []).push(f);
  const cambios = [];
  for (const lista of Object.values(grupos)) {
    lista.sort(ordenSerie);
    const ini = primerNumero(d, lista[0].serie, lista[0].anio);
    lista.forEach((f, i) => {
      const numero = formatoNumero(f.serie, f.anio, ini + i);
      if (f.numero !== numero) cambios.push({ id: f.id, de: f.numero || '', a: numero });
      f.n = ini + i;
      f.numero = numero;
    });
  }
  const porId = Object.fromEntries((d.facturas ?? []).map((f) => [f.id, f]));
  for (const f of d.facturas ?? []) if (f.rectificaA && porId[f.rectificaA]) f.rectificaNumero = porId[f.rectificaA].numero;
  return cambios;
}

// Borra una factura (sin renumerar). Ordinaria: sus sesiones quedan sin facturar. Rectificativa: la original vuelve a
// estar vigente y recupera las sesiones que no se hayan facturado de nuevo mientras tanto.
export function borrarFacturaEn(d, id) {
  const x = (d.facturas ?? []).find((y) => y.id === id);
  if (!x) return;
  d.facturas = d.facturas.filter((y) => y.id !== id);
  if (x.tipo === 'rectificativa') {
    const orig = d.facturas.find((y) => y.id === x.rectificaA);
    if (orig) {
      orig.estado = 'emitida'; orig.anuladaPor = '';
      const ids = new Set(orig.lineas.map((l) => l.sesionId));
      for (const s of d.sesiones ?? []) if (ids.has(s.id) && !s.facturaId) s.facturaId = orig.id;
    }
  } else {
    for (const s of d.sesiones ?? []) if (s.facturaId === x.id) s.facturaId = '';
    for (const y of d.facturas) if (y.rectificaA === x.id) y.rectificaA = ''; // la rectificativa conserva el número
  }
}

// Qué números cambiarían si se aplicara `cambiar` a los datos (sin tocarlos). Solo facturas que ya existían.
export function simularNumeracion(d, cambiar) {
  const copia = structuredClone({ facturas: d.facturas ?? [], sesiones: d.sesiones ?? [], ajustes: d.ajustes ?? {}, pacientes: d.pacientes ?? [] });
  cambiar(copia);
  const antes = new Set((d.facturas ?? []).map((f) => f.id));
  return renumerar(copia).filter((c) => antes.has(c.id) && c.de);
}

// Número que tendría una factura nueva con esa fecha (va detrás de las de su misma fecha).
export function siguienteNumero(d, serie, anio, fecha = `${anio}-12-31`) {
  const delAnio = (d.facturas ?? []).filter((f) => f.serie === serie && f.anio === String(anio));
  const n = primerNumero(d, serie, anio) + delAnio.filter((f) => f.fecha <= fecha).length;
  return { n, numero: formatoNumero(serie, anio, n) };
}

// Mayor número de la serie que aparezca en las notas de sesiones migradas ("Factura P2600072"), para proponer
// por dónde seguir.
export function ultimoNumeroMigrado(d, serie, anio) {
  const re = new RegExp(`\\b${serie}${String(anio).slice(2)}(\\d{5})\\b`);
  let max = 0;
  for (const s of d.sesiones ?? []) { const m = re.exec(s.notas || ''); if (m) max = Math.max(max, Number(m[1])); }
  return max;
}

export const direccionCliente = (p) => [p.direccion, [p.cp, p.ciudad].filter(Boolean).join(' '), p.provincia].filter(Boolean).join(', ');

// Por qué no se puede hacer simplificada (texto) o '' si se puede.
export function motivoNoSimplificada(cliente, sesiones) {
  if (cliente?.tipo === 'empresa') return 'A una empresa se le hace factura completa.';
  if (sesiones.some((s) => s.irpfPct || s.irpf)) return 'Con retención de IRPF hace falta factura completa.';
  const total = r2(sesiones.reduce((a, s) => a + (s.importe || 0), 0));
  if (total > MAX_SIMPLIFICADA) return `La factura simplificada no puede pasar de ${MAX_SIMPLIFICADA} € (esta suma ${String(total).replace('.', ',')} €).`;
  return '';
}

// Lo que impide emitir: faltan datos del emisor o del cliente, o las sesiones no valen.
export function problemasFactura(d, cliente, sesiones, { simplificada = false } = {}) {
  const cfg = facturacionCfg(d);
  const p = [];
  if (!cfg.nombre || !cfg.nif) p.push('Faltan tus datos de facturación (nombre y NIF) en Ajustes.');
  if (!cliente) p.push('Elige el cliente.');
  if (!sesiones.length) p.push('Elige al menos una sesión.');
  if (sesiones.some((s) => s.facturaId)) p.push('Alguna sesión ya está facturada.');
  if (sesiones.some((s) => s.seguimiento || !(s.importe > 0))) p.push('Las sesiones de seguimiento no se facturan.');
  if (new Set(sesiones.map((s) => s.irpfPct || 0)).size > 1) p.push('Las sesiones tienen distinta retención de IRPF: factúralas por separado.');
  if (simplificada && cliente && sesiones.length) { const m = motivoNoSimplificada(cliente, sesiones); if (m) p.push(m); }
  return p;
}

// Serie de una factura nueva según su tipo y si el cliente es una empresa.
export const serieDe = (cfg, { simplificada = false, rectificativa = false, empresa = false } = {}) => (rectificativa
  ? (simplificada ? cfg.serieRectSimpl : cfg.serieRect)
  : (simplificada ? cfg.serieSimpl : empresa ? cfg.serieEmpresa : cfg.serie));

// Crea la factura (no la guarda): copia de emisor, cliente y sesiones en este momento.
// Simplificada: `conCliente` decide si se ponen el nombre y el NIF del paciente (no son obligatorios).
export function crearFactura(d, { cliente, sesiones, fecha, notas = '', id, creado, simplificada = false, conCliente = true }) {
  const cfg = facturacionCfg(d);
  const anio = fecha.slice(0, 4);
  const serie = serieDe(cfg, { simplificada, empresa: cliente.tipo === 'empresa' });
  const { n, numero } = siguienteNumero(d, serie, anio, fecha);
  const lineas = sesiones.slice().sort((a, b) => a.fecha.localeCompare(b.fecha)).map((s) => ({
    sesionId: s.id, fecha: s.fecha, importe: r2(s.importe || 0),
    concepto: cliente.tipo === 'empresa' && s.notas ? s.notas : cfg.concepto,
  }));
  const base = r2(lineas.reduce((a, l) => a + l.importe, 0));
  const irpfPct = simplificada ? 0 : sesiones[0]?.irpfPct || 0;
  const irpf = r2((base * irpfPct) / 100);
  const datosCliente = { id: cliente.id, nombre: cliente.nombre, nif: cliente.nif || '', direccion: direccionCliente(cliente) };
  return {
    id, creado, numero, serie, anio, n, fecha, tipo: 'ordinaria', simplificada, estado: 'emitida',
    emisor: { nombre: cfg.nombre, nif: cfg.nif, direccion: cfg.direccion, iban: cfg.iban, banco: cfg.banco },
    // En la simplificada sin datos del paciente se guarda solo su id (para saber de quién es), sin nombre en el documento.
    cliente: simplificada && !conCliente ? { id: cliente.id, nombre: '', nif: '', direccion: '', anonimo: true } : datosCliente,
    lineas, base, irpfPct, irpf, total: r2(base - irpf), exencion: cfg.exencion, notas,
  };
}

// Factura rectificativa que anula otra entera: mismos datos con los importes en negativo.
export function crearRectificativa(d, original, { fecha, motivo, id, creado }) {
  const cfg = facturacionCfg(d);
  const anio = fecha.slice(0, 4);
  const serie = serieDe(cfg, { simplificada: !!original.simplificada, rectificativa: true });
  const { n, numero } = siguienteNumero(d, serie, anio, fecha);
  return {
    ...structuredClone(original), id, creado, numero, serie, anio, n, fecha,
    tipo: 'rectificativa', estado: 'emitida', rectificaA: original.id, rectificaNumero: original.numero,
    rectificaFecha: original.fecha, motivo, anuladaPor: '',
    lineas: original.lineas.map((l) => ({ ...l, importe: -l.importe })),
    base: -original.base, irpf: -original.irpf, total: -original.total,
  };
}

// Quitar una sesión borrada de su factura: si era la única línea se borra la factura; si no, se recalcula.
// Devuelve 'borrada' | 'recalculada' | ''. Después hay que llamar a renumerar.
export function quitarSesionDeFactura(d, sesionId) {
  const f = (d.facturas ?? []).find((x) => x.tipo === 'ordinaria' && x.lineas.some((l) => l.sesionId === sesionId) && x.estado === 'emitida');
  if (!f) return '';
  f.lineas = f.lineas.filter((l) => l.sesionId !== sesionId);
  if (!f.lineas.length) {
    d.facturas = d.facturas.filter((x) => x.id !== f.id);
    for (const x of d.facturas) if (x.rectificaA === f.id) x.rectificaA = '';
    return 'borrada';
  }
  f.base = r2(f.lineas.reduce((a, l) => a + l.importe, 0));
  f.irpf = r2((f.base * (f.irpfPct || 0)) / 100);
  f.total = r2(f.base - f.irpf);
  return 'recalculada';
}

// Líneas cuyas sesiones han cambiado (o se han borrado) desde que se emitió la factura.
export function cambiosDesdeEmision(d, f) {
  if (f.tipo !== 'ordinaria') return [];
  const ses = Object.fromEntries((d.sesiones ?? []).map((s) => [s.id, s]));
  return f.lineas.filter((l) => {
    const s = ses[l.sesionId];
    return !s || s.fecha !== l.fecha || r2(s.importe || 0) !== l.importe;
  });
}

// ---------- documento imprimible (el navegador lo guarda como PDF) ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const eur = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });
const fecha = (iso) => (iso ? iso.split('-').reverse().join('/') : '');

export function htmlFactura(f) {
  const rect = f.tipo === 'rectificativa';
  const simpl = !!f.simplificada;
  const titulo = `${simpl ? 'FACTURA SIMPLIFICADA' : 'FACTURA'}${rect ? ' RECTIFICATIVA' : ''}`;
  const hayCliente = f.cliente && !f.cliente.anonimo && f.cliente.nombre;
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${esc(f.numero)}</title>
<style>
  @page { size: A4; margin: 18mm; }
  body { font: 11pt/1.45 -apple-system, "Segoe UI", Roboto, sans-serif; color: #222; margin: 0; }
  @media screen { body { max-width: 760px; margin: 32px auto; padding: 0 24px; } }
  h1 { font-size: 20pt; letter-spacing: .08em; margin: 0; }
  .cab { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #3d6b5f; padding-bottom: 8px; }
  .num { text-align: right; } .num b { font-size: 13pt; }
  .partes { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin: 22px 0; }
  .partes h3 { font-size: 9pt; text-transform: uppercase; letter-spacing: .06em; color: #3d6b5f; margin: 0 0 4px; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; font-size: 9pt; text-transform: uppercase; color: #666; border-bottom: 1px solid #ccc; padding: 6px 4px; }
  td { padding: 6px 4px; border-bottom: 1px solid #eee; }
  .r { text-align: right; white-space: nowrap; }
  .tot { margin: 16px 0 0 auto; width: 280px; } .tot td { border: 0; padding: 3px 4px; }
  .tot .final td { border-top: 2px solid #222; font-weight: 700; font-size: 12pt; padding-top: 6px; }
  .pie { margin-top: 28px; font-size: 10pt; color: #444; }
  .aviso { border: 1px solid #c97; background: #fff6ee; padding: 8px 10px; margin-top: 16px; }
</style></head><body>
  <div class="cab">
    <h1>${titulo}</h1>
    <div class="num">Nº <b>${esc(f.numero)}</b><br>Fecha: ${fecha(f.fecha)}</div>
  </div>
  ${rect ? `<div class="aviso">Rectifica (anula) la factura Nº <b>${esc(f.rectificaNumero)}</b> de ${fecha(f.rectificaFecha)}.
    ${f.motivo ? `Motivo: ${esc(f.motivo)}` : ''}</div>` : ''}
  <div class="partes">
    <div><h3>Emisor</h3><b>${esc(f.emisor.nombre)}</b><br>NIF: ${esc(f.emisor.nif)}<br>${esc(f.emisor.direccion)}</div>
    ${hayCliente ? `<div><h3>Cliente</h3><b>${esc(f.cliente.nombre)}</b><br>${f.cliente.nif ? `NIF: ${esc(f.cliente.nif)}<br>` : ''}${esc(f.cliente.direccion)}</div>` : '<div></div>'}
  </div>
  <table>
    <thead><tr><th>Fecha</th><th>Concepto</th><th class="r">Importe</th></tr></thead>
    <tbody>${f.lineas.map((l) => `<tr><td>${fecha(l.fecha)}</td><td>${esc(l.concepto)}</td><td class="r">${eur.format(l.importe)}</td></tr>`).join('')}</tbody>
  </table>
  ${simpl ? `<table class="tot">
    <tr><td>Tipo de IVA</td><td class="r">Exento</td></tr>
    <tr class="final"><td>TOTAL</td><td class="r">${eur.format(f.total)}</td></tr>
  </table>` : `<table class="tot">
    <tr><td>Base imponible</td><td class="r">${eur.format(f.base)}</td></tr>
    <tr><td>IVA</td><td class="r">Exento</td></tr>
    ${f.irpf ? `<tr><td>Retención IRPF (${String(f.irpfPct).replace('.', ',')} %)</td><td class="r">${eur.format(-f.irpf)}</td></tr>` : ''}
    <tr class="final"><td>TOTAL A PAGAR</td><td class="r">${eur.format(f.total)}</td></tr>
  </table>`}
  <div class="pie">
    <p>${esc(f.exencion)}</p>
    ${f.emisor.iban ? `<p>Pago por transferencia${f.emisor.banco ? ` (${esc(f.emisor.banco)})` : ''}: <b>${esc(f.emisor.iban)}</b></p>` : ''}
    ${f.notas ? `<p>${esc(f.notas)}</p>` : ''}
  </div>
</body></html>`;
}
