// Fallos, mejoras y dudas desde la app: cada uno se convierte en una incidencia (issue) de GitHub en el repo PRIVADO de
// datos, nunca en el del código (que es público). Sin dependencias del navegador, para poder probarlo.
//
// El formulario obliga a dar contexto según el tipo: en un fallo, qué se intentaba hacer y qué pasó; en una mejora,
// para qué serviría. La app añade sola la versión, la pantalla, la fecha y el dispositivo.

export const TIPOS = {
  bug: { texto: 'Algo no funciona', prefijo: 'Fallo', etiqueta: 'bug' },
  mejora: { texto: 'Me gustaría que…', prefijo: 'Mejora', etiqueta: 'mejora' },
  duda: { texto: 'No entiendo cómo…', prefijo: 'Duda', etiqueta: 'duda' },
};
export const IMPORTANCIAS = {
  bloquea: 'Me bloquea: no puedo trabajar bien',
  molesta: 'Me molesta, pero puedo seguir',
  'estaria-bien': 'Estaría bien, sin prisa',
};

// Campos de texto de cada tipo: [nombre, pregunta, obligatorio]. El formulario solo muestra los del tipo elegido.
export const CAMPOS = {
  bug: [
    ['haciendo', '¿Qué intentabas hacer?', true],
    ['paso', '¿Qué ha pasado?', true],
    ['esperaba', '¿Qué esperabas que pasara?', true],
  ],
  mejora: [
    ['haciendo', '¿Qué estás haciendo ahora? (o cómo lo resuelves hoy)', true],
    ['paraQue', '¿Qué te gustaría y para qué te serviría?', true],
  ],
  duda: [
    ['haciendo', '¿Qué intentabas hacer?', true],
  ],
};
export const PREGUNTA_EJEMPLO = 'Un ejemplo concreto (fecha, clínica, importe…). Para pacientes, solo iniciales';
const MIN = 10; // caracteres mínimos en las respuestas obligatorias: evita "no va" o "revisar"

export function validarIncidencia(v) {
  if (!TIPOS[v.tipo]) return 'Elige qué tipo de incidencia es.';
  if (!String(v.titulo ?? '').trim()) return 'Escribe un resumen en una frase.';
  for (const [nombre, pregunta, obligatorio] of CAMPOS[v.tipo]) {
    const t = String(v[nombre] ?? '').trim();
    if (obligatorio && t.length < MIN) return `Cuéntalo un poco más en «${pregunta}»: así sabremos qué cambiar.`;
  }
  return null;
}

// Evita que un "@nombre" escrito en el texto avise a alguien en GitHub.
const sinMenciones = (t) => String(t ?? '').trim().replace(/@/g, '@​');

/**
 * Convierte el formulario en una incidencia: { title, body, labels }.
 * ctx: { version, pantalla, fecha (Date), dispositivo, sincronizacion }.
 */
export function construirIssue(v, ctx) {
  const tipo = TIPOS[v.tipo];
  const secciones = [...CAMPOS[v.tipo], ['ejemplo', PREGUNTA_EJEMPLO]]
    .filter(([nombre]) => String(v[nombre] ?? '').trim())
    .map(([nombre, pregunta]) => `### ${pregunta}\n${sinMenciones(v[nombre])}`);
  const f = ctx.fecha instanceof Date ? ctx.fecha : new Date(ctx.fecha);
  const p2 = (n) => String(n).padStart(2, '0');
  const fecha = `${f.getFullYear()}-${p2(f.getMonth() + 1)}-${p2(f.getDate())} ${p2(f.getHours())}:${p2(f.getMinutes())}`;
  const body = [
    `**Tipo:** ${tipo.texto}`,
    `**Pantalla:** ${ctx.pantalla || '—'}`,
    `**Importancia:** ${IMPORTANCIAS[v.importancia] ?? '—'}`,
    '',
    ...secciones.flatMap((s) => [s, '']),
    '---',
    `<sub>Enviado desde la app · v${ctx.version} · ${fecha} · ${ctx.dispositivo || 'dispositivo desconocido'}`
      + `${ctx.sincronizacion ? ` · sincronización: ${ctx.sincronizacion}` : ''}</sub>`,
  ].join('\n');
  const labels = [tipo.etiqueta, ...(v.importancia === 'bloquea' ? ['urgente'] : [])];
  return { title: `[${tipo.prefijo}] ${sinMenciones(v.titulo)}`.slice(0, 200), body, labels };
}

// Resumen del dispositivo sin datos que identifiquen a nadie: sistema, navegador y tamaño de pantalla.
export function describirDispositivo(userAgent = '', ancho = 0, alto = 0) {
  const ua = String(userAgent);
  const so = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac'
    : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'otro sistema';
  const nav = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome'
    : /Safari\//.test(ua) ? 'Safari' : 'otro navegador';
  return `${so} · ${nav}${ancho && alto ? ` · ${ancho}×${alto}` : ''}`;
}

/**
 * Cola de envío: manda a GitHub, una a una y en orden, las incidencias guardadas. Devuelve una función enviar()
 * que resuelve { enviadas, error }. Si se llama mientras ya hay un envío en curso, devuelve ese mismo envío
 * (que también recoge las incidencias añadidas mientras tanto).
 *   pendientes(): lista actual [{ id, issue }]   quitar(id): la borra (async)   remoto(): GitHubStore o null
 */
export function colaIncidencias({ pendientes, quitar, remoto }) {
  let enCurso = null;
  async function enviar() {
    let enviadas = 0;
    const hechas = new Set(); // por si quitar() fallara sin error: nunca se envía dos veces la misma
    try {
      for (let s; (s = pendientes().find((x) => !hechas.has(x.id)));) {
        const gh = remoto();
        if (!gh) throw Object.assign(new Error('La app no está conectada a GitHub.'), { sinConexion: true });
        await gh.createIssue(s.issue);
        hechas.add(s.id);
        await quitar(s.id);
        enviadas += 1;
      }
      return { enviadas, error: null };
    } catch (error) {
      return { enviadas, error };
    }
  }
  // El .finally se ejecuta siempre después de la asignación, aunque enviar() termine sin esperar a nada.
  return () => (enCurso ??= enviar().finally(() => { enCurso = null; }));
}

// Explica en llano por qué no se ha podido enviar (la incidencia queda guardada y se reintenta).
export function motivoFallo(err) {
  if (err?.sinConexion) return 'La app no está conectada a GitHub (Ajustes → Conexión con GitHub).';
  if (err?.status === 403 || err?.status === 404) {
    return 'El token de GitHub no tiene permiso para crear incidencias. Hay que añadirle «Issues: Read & write» '
      + '(GitHub → Settings → Developer settings → Fine-grained tokens).';
  }
  if (err?.status === 401) return 'El token de GitHub no es válido o ha caducado.';
  if (err?.status === 410) return 'Las incidencias (Issues) están desactivadas en el repositorio de datos.';
  return 'No hay conexión con GitHub en este momento.';
}
