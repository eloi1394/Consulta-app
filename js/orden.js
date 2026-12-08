// Valores para ordenar tablas a partir del texto de una celda (sin DOM, para poder probarlo con node).
//  "05/11/2026" → 20261105 · "1.234,50 €" → 1234.5 · "70 %" → 70 · "—" o vacío → null (siempre al final) · resto: texto.
export function valorOrden(texto) {
  const t = String(texto ?? '').replace(/\s+/g, ' ').trim();
  if (!t || t === '—') return null;
  const f = t.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (f) return Number(`${f[3]}${f[2]}${f[1]}`);
  const n = t.replace(/[€%\s]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
  if (/^[-−]?\d+(\.\d+)?$/.test(n)) return Number(n.replace('−', '-'));
  return t.toLocaleLowerCase('es');
}
export function compararOrden(a, b) {
  if (a === null || b === null) return (a === null) - (b === null); // vacíos al final
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a !== typeof b) return typeof a === 'number' ? -1 : 1; // números antes que textos
  return String(a).localeCompare(String(b), 'es', { numeric: true });
}
