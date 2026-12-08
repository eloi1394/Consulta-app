// Cuestionarios: cómo se define un test, cómo se puntúa y cuándo se borran los pasados sin paciente.
// Sin dependencias del navegador (se prueba con node: tests/test_cuestionarios.mjs).
//
// Definición de un test (ver js/catalogo-tests.js):
//   { id, nombre, titulo, mide, claves:[palabras para buscar], instrucciones, opciones:[{ v, t }],
//     items:[{ id, texto, tipo?, opciones?, inverso?, puntua? }], rangos:[{ max, nivel, clase }],
//     alertas:[{ item, min, texto }], nota, fuente, verificado }
//   (cada opción: { v: valor guardado, t: texto, p?: puntos si no son el valor })
//   Tipos de pregunta (`tipo`):
//     'opciones' (por defecto): una respuesta de la escala del test (`opciones`) o de la suya propia.
//     'sino':     Sí (1) / No (0), salvo que traiga sus propias opciones.
//     'casillas': se pueden marcar varias; puntúa la suma de las marcadas (ninguna marcada = 0).
//     'texto':    respuesta corta escrita; no puntúa.
//   `inverso`: se puntúa al revés (en una escala 0–3, el 0 vale 3).
//   `puntua: false`: se pregunta pero no suma (p. ej. la pregunta de dificultad del PHQ-9).
//   `rangos`: el primero cuyo `max` sea ≥ la puntuación da el nivel (`clase`: ok | warn | err, para el color).
//   `verificado: false`: el texto aún no se ha comparado con la versión oficial (la app lo avisa).
//
// Cuestionario pasado (data.cuestionarios):
//   { id, creado, testId, pacienteId ('' = sin paciente), fecha, respuestas:{ itemId: valor | [valores] | texto },
//     notas, total, completo, nivel }   (total, completo y nivel: copia al guardar)
// Sin paciente: se borra solo a los DIAS_SIN_PACIENTE días de crearlo si no se ha asignado a nadie.

export const DIAS_SIN_PACIENTE = 30;
const SINO = [{ v: 1, t: 'Sí' }, { v: 0, t: 'No' }];

export const opcionesDe = (def, it) => it.opciones ?? (it.tipo === 'sino' ? SINO : def.opciones ?? []);
const puntos = (o) => o.p ?? o.v;
// ¿Se enseñan los puntos junto a cada opción? Solo si coinciden con lo que suma (no en inversas ni con `p`).
export const puntosVisibles = (def, it) => puntua(it) && it.tipo !== 'casillas' && !it.inverso && opcionesDe(def, it).every((o) => o.p === undefined);
export const puntua = (it) => it.puntua !== false && it.tipo !== 'texto';
const vacia = (r) => r === undefined || r === null || r === '';

// Puntuación máxima posible.
export const maximo = (def) => def.items.filter(puntua).reduce((a, it) => {
  const vs = opcionesDe(def, it).map(puntos);
  return a + (it.tipo === 'casillas' ? vs.reduce((x, v) => x + Math.max(0, v), 0) : Math.max(...vs));
}, 0);

// Puntúa unas respuestas. Si falta alguna pregunta que puntúa, no hay nivel (no se extrapola).
export function puntuar(def, resp = {}) {
  let total = 0;
  const faltan = [];
  for (const it of def.items) {
    if (!puntua(it)) continue;
    const r = resp[it.id];
    const ops = opcionesDe(def, it);
    const pts = (v) => { const o = ops.find((x) => x.v === Number(v)); return o ? puntos(o) : Number(v); };
    if (it.tipo === 'casillas') { total += (Array.isArray(r) ? r : []).reduce((a, v) => a + pts(v), 0); continue; }
    if (vacia(r)) { faltan.push(it.id); continue; }
    let v = pts(r);
    if (it.inverso) { const vs = ops.map(puntos); v = Math.max(...vs) + Math.min(...vs) - v; }
    total += v;
  }
  const completo = !faltan.length;
  const rango = completo ? (def.rangos ?? []).find((x) => total <= x.max) : null;
  const alertas = (def.alertas ?? []).filter((a) => !vacia(resp[a.item]) && Number(resp[a.item]) >= a.min).map((a) => a.texto);
  return { total, completo, faltan, nivel: rango?.nivel ?? '', clase: rango?.clase ?? '', alertas, max: maximo(def) };
}

// Texto en el que se busca un test: nombre, título, qué mide y palabras clave.
export const textoBusqueda = (def) => [def.nombre, def.titulo, def.mide, ...(def.claves ?? [])].join(' ');

// Fecha (AAAA-MM-DD) en que se borra un cuestionario sin paciente.
export function caducaEl(c) {
  const d = new Date(`${(c.creado || '').slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return '';
  d.setUTCDate(d.getUTCDate() + DIAS_SIN_PACIENTE);
  return d.toISOString().slice(0, 10);
}

// Ids de los cuestionarios sin paciente que ya han caducado.
export const caducados = (d, hoy) => (d.cuestionarios ?? [])
  .filter((c) => !c.pacienteId && caducaEl(c) && caducaEl(c) <= hoy).map((c) => c.id);
