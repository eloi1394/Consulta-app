// Catálogo de tests que se pueden pasar desde la pestaña Cuestionarios (formato: ver js/cuestionarios.js).
// Solo tests de uso libre: los que tienen copyright (BDI-II, BAI, STAI, SCL-90…) no se pueden copiar aquí.
// Para añadir uno: copiar un bloque, cambiar el `id` (no cambiarlo nunca después: los resultados guardados lo usan)
// y poner `verificado: true` cuando el texto se haya comparado con la versión oficial.

// Frecuencia en las últimas 2 semanas (PHQ-9 y GAD-7).
const FRECUENCIA = [
  { v: 0, t: 'Nunca' },
  { v: 1, t: 'Varios días' },
  { v: 2, t: 'Más de la mitad de los días' },
  { v: 3, t: 'Casi todos los días' },
];
const DIFICULTAD = [
  { v: 0, t: 'Nada difícil' },
  { v: 1, t: 'Algo difícil' },
  { v: 2, t: 'Muy difícil' },
  { v: 3, t: 'Extremadamente difícil' },
];
const PREGUNTA_DIFICULTAD = {
  id: 'dificultad', puntua: false, opciones: DIFICULTAD,
  texto: 'Si ha marcado alguno de los problemas, ¿qué dificultad le han supuesto para hacer su trabajo, encargarse de las cosas de casa o relacionarse con otras personas?',
};
const LICENCIA_PHQ = 'Spitzer, Williams, Kroenke y cols. (Pfizer). Uso libre: no hace falta permiso para reproducirlo, traducirlo o distribuirlo.';

export const CATALOGO = [
  {
    id: 'phq9',
    nombre: 'PHQ-9',
    titulo: 'Cuestionario sobre la salud del paciente',
    mide: 'Depresión',
    claves: ['depresion', 'animo', 'tristeza', 'phq'],
    instrucciones: 'Durante las últimas 2 semanas, ¿con qué frecuencia le han molestado los siguientes problemas?',
    opciones: FRECUENCIA,
    items: [
      { id: '1', texto: 'Poco interés o placer en hacer las cosas' },
      { id: '2', texto: 'Sentirse desanimado/a, deprimido/a o sin esperanza' },
      { id: '3', texto: 'Problemas para dormirse o para seguir durmiendo, o dormir demasiado' },
      { id: '4', texto: 'Sentirse cansado/a o con poca energía' },
      { id: '5', texto: 'Poco apetito o comer en exceso' },
      { id: '6', texto: 'Sentirse mal consigo mismo/a, o sentir que es un fracaso o que ha decepcionado a su familia o a sí mismo/a' },
      { id: '7', texto: 'Dificultad para concentrarse en cosas como leer el periódico o ver la televisión' },
      { id: '8', texto: 'Moverse o hablar tan despacio que otras personas lo han notado, o lo contrario: estar tan inquieto/a o agitado/a que se ha movido mucho más de lo habitual' },
      { id: '9', texto: 'Pensar que estaría mejor muerto/a o en hacerse daño de alguna manera' },
      PREGUNTA_DIFICULTAD,
    ],
    rangos: [
      { max: 4, nivel: 'Mínima', clase: 'ok' },
      { max: 9, nivel: 'Leve', clase: 'ok' },
      { max: 14, nivel: 'Moderada', clase: 'warn' },
      { max: 19, nivel: 'Moderadamente grave', clase: 'err' },
      { max: 27, nivel: 'Grave', clase: 'err' },
    ],
    alertas: [{ item: '9', min: 1, texto: 'Pregunta 9 (ideas de muerte o de hacerse daño) distinta de "Nunca": valorar el riesgo.' }],
    nota: 'Punto de corte habitual: 10. En atención primaria en España se ha propuesto 12 (Muñoz-Navarro y cols., 2017). '
      + 'La pregunta de dificultad no suma. Es un cribado, no un diagnóstico.',
    fuente: LICENCIA_PHQ,
    verificado: false,
  },
  {
    id: 'gad7',
    nombre: 'GAD-7',
    titulo: 'Escala del trastorno de ansiedad generalizada',
    mide: 'Ansiedad',
    claves: ['ansiedad', 'nervios', 'preocupacion', 'tag', 'gad'],
    instrucciones: 'Durante las últimas 2 semanas, ¿con qué frecuencia le han molestado los siguientes problemas?',
    opciones: FRECUENCIA,
    items: [
      { id: '1', texto: 'Sentirse nervioso/a, ansioso/a o con los nervios de punta' },
      { id: '2', texto: 'No poder dejar de preocuparse o no poder controlar la preocupación' },
      { id: '3', texto: 'Preocuparse demasiado por diferentes cosas' },
      { id: '4', texto: 'Dificultad para relajarse' },
      { id: '5', texto: 'Estar tan inquieto/a que es difícil quedarse sentado/a tranquilo/a' },
      { id: '6', texto: 'Molestarse o irritarse fácilmente' },
      { id: '7', texto: 'Sentir miedo, como si algo terrible fuera a pasar' },
      PREGUNTA_DIFICULTAD,
    ],
    rangos: [
      { max: 4, nivel: 'Mínima', clase: 'ok' },
      { max: 9, nivel: 'Leve', clase: 'ok' },
      { max: 14, nivel: 'Moderada', clase: 'warn' },
      { max: 21, nivel: 'Grave', clase: 'err' },
    ],
    nota: 'Punto de corte habitual: 10 (versión española: sensibilidad 86,8 %, especificidad 93,4 %; García-Campayo y cols., 2010). '
      + 'La pregunta de dificultad no suma. Es un cribado, no un diagnóstico.',
    fuente: LICENCIA_PHQ,
    verificado: false,
  },
  {
    id: 'who5',
    nombre: 'WHO-5',
    titulo: 'Índice de bienestar de la OMS',
    mide: 'Bienestar',
    claves: ['bienestar', 'calidad de vida', 'animo', 'depresion', 'oms', 'who'],
    instrucciones: 'Indique, para cada una de las cinco afirmaciones, la respuesta que mejor describe cómo se ha sentido durante las últimas dos semanas.',
    opciones: [
      { v: 5, t: 'Todo el tiempo' },
      { v: 4, t: 'La mayor parte del tiempo' },
      { v: 3, t: 'Más de la mitad del tiempo' },
      { v: 2, t: 'Menos de la mitad del tiempo' },
      { v: 1, t: 'De vez en cuando' },
      { v: 0, t: 'Nunca' },
    ],
    items: [
      { id: '1', texto: 'Me he sentido alegre y de buen humor' },
      { id: '2', texto: 'Me he sentido tranquilo/a y relajado/a' },
      { id: '3', texto: 'Me he sentido activo/a y con energía' },
      { id: '4', texto: 'Me he despertado fresco/a y descansado/a' },
      { id: '5', texto: 'Mi vida diaria ha estado llena de cosas que me interesan' },
    ],
    rangos: [
      { max: 7, nivel: 'Bienestar muy bajo', clase: 'err' },
      { max: 12, nivel: 'Bienestar bajo', clase: 'warn' },
      { max: 25, nivel: 'Bienestar adecuado', clase: 'ok' },
    ],
    nota: 'Más puntuación = más bienestar. Multiplicada por 4 da el porcentaje (0–100). Menos de 13 indica bienestar bajo; '
      + '7 o menos aconseja valorar una posible depresión (p. ej. con el PHQ-9).',
    fuente: 'Psychiatric Research Unit, WHO Collaborating Centre in Mental Health (1998). Uso libre.',
    verificado: false,
  },
  {
    id: 'rosenberg',
    nombre: 'Rosenberg',
    titulo: 'Escala de autoestima de Rosenberg',
    mide: 'Autoestima',
    claves: ['autoestima', 'autoconcepto', 'rses', 'valia'],
    instrucciones: 'Indique hasta qué punto está de acuerdo con cada una de las siguientes afirmaciones.',
    opciones: [
      { v: 4, t: 'Muy de acuerdo' },
      { v: 3, t: 'De acuerdo' },
      { v: 2, t: 'En desacuerdo' },
      { v: 1, t: 'Muy en desacuerdo' },
    ],
    items: [
      { id: '1', texto: 'Siento que soy una persona digna de aprecio, al menos en igual medida que los demás' },
      { id: '2', texto: 'Estoy convencido/a de que tengo cualidades buenas' },
      { id: '3', texto: 'Soy capaz de hacer las cosas tan bien como la mayoría de la gente' },
      { id: '4', texto: 'Tengo una actitud positiva hacia mí mismo/a' },
      { id: '5', texto: 'En general, estoy satisfecho/a conmigo mismo/a' },
      { id: '6', texto: 'Siento que no tengo mucho de lo que estar orgulloso/a', inverso: true },
      { id: '7', texto: 'En general, me inclino a pensar que soy un fracaso', inverso: true },
      { id: '8', texto: 'Me gustaría poder sentir más respeto por mí mismo/a', inverso: true },
      { id: '9', texto: 'Hay veces que realmente pienso que soy un/a inútil', inverso: true },
      { id: '10', texto: 'A veces creo que no soy buena persona', inverso: true },
    ],
    rangos: [
      { max: 25, nivel: 'Autoestima baja', clase: 'warn' },
      { max: 29, nivel: 'Autoestima media', clase: 'ok' },
      { max: 40, nivel: 'Autoestima elevada', clase: 'ok' },
    ],
    nota: 'Puntuación de 10 a 40. Las preguntas 6 a 10 puntúan al revés (la app lo hace sola). '
      + 'Rangos orientativos habituales: 30–40 elevada, 26–29 media, 25 o menos baja.',
    fuente: 'Rosenberg (1965). Uso libre para investigación y práctica clínica. Versión española: Atienza, Moreno y Balaguer (2000).',
    verificado: false,
  },
  {
    id: 'k10',
    nombre: 'K10',
    titulo: 'Escala de malestar psicológico de Kessler',
    mide: 'Malestar psicológico',
    claves: ['malestar', 'distres', 'ansiedad', 'depresion', 'kessler', 'cribado'],
    instrucciones: 'Durante los últimos 30 días, ¿con qué frecuencia…',
    opciones: [
      { v: 1, t: 'Nunca' },
      { v: 2, t: 'Pocas veces' },
      { v: 3, t: 'A veces' },
      { v: 4, t: 'Muchas veces' },
      { v: 5, t: 'Siempre' },
    ],
    items: [
      { id: '1', texto: '…se ha sentido cansado/a sin una buena razón?' },
      { id: '2', texto: '…se ha sentido nervioso/a?' },
      { id: '3', texto: '…se ha sentido tan nervioso/a que nada podía calmarle?' },
      { id: '4', texto: '…se ha sentido sin esperanza?' },
      { id: '5', texto: '…se ha sentido inquieto/a o intranquilo/a?' },
      { id: '6', texto: '…se ha sentido tan inquieto/a que no podía quedarse quieto/a?' },
      { id: '7', texto: '…se ha sentido deprimido/a?' },
      { id: '8', texto: '…ha sentido que todo le suponía un esfuerzo?' },
      { id: '9', texto: '…se ha sentido tan triste que nada podía animarle?' },
      { id: '10', texto: '…se ha sentido inútil o sin valor?' },
    ],
    rangos: [
      { max: 15, nivel: 'Malestar bajo', clase: 'ok' },
      { max: 21, nivel: 'Malestar moderado', clase: 'warn' },
      { max: 29, nivel: 'Malestar alto', clase: 'err' },
      { max: 50, nivel: 'Malestar muy alto', clase: 'err' },
    ],
    nota: 'Puntuación de 10 a 50. Rangos de Andrews y Slade (2001). Es un cribado general, no un diagnóstico.',
    fuente: 'Kessler y cols. (2002). Uso libre.',
    verificado: false,
  },
  {
    id: 'audit',
    nombre: 'AUDIT',
    titulo: 'Test de identificación de trastornos por consumo de alcohol (OMS)',
    mide: 'Consumo de alcohol',
    claves: ['alcohol', 'bebida', 'consumo', 'adicciones', 'oms'],
    instrucciones: 'Las preguntas se refieren a su consumo de bebidas alcohólicas durante el último año.',
    opciones: [
      { v: 0, t: 'Nunca' },
      { v: 1, t: 'Menos de una vez al mes' },
      { v: 2, t: 'Mensualmente' },
      { v: 3, t: 'Semanalmente' },
      { v: 4, t: 'A diario o casi a diario' },
    ],
    items: [
      { id: '1', texto: '¿Con qué frecuencia toma alguna bebida que contenga alcohol?', opciones: [
        { v: 0, t: 'Nunca' }, { v: 1, t: 'Una vez al mes o menos' }, { v: 2, t: 'De 2 a 4 veces al mes' },
        { v: 3, t: 'De 2 a 3 veces a la semana' }, { v: 4, t: '4 o más veces a la semana' }] },
      { id: '2', texto: '¿Cuántas consumiciones de bebidas con alcohol suele tomar en un día de consumo normal?', opciones: [
        { v: 0, t: '1 o 2' }, { v: 1, t: '3 o 4' }, { v: 2, t: '5 o 6' }, { v: 3, t: 'De 7 a 9' }, { v: 4, t: '10 o más' }] },
      { id: '3', texto: '¿Con qué frecuencia toma 6 o más bebidas alcohólicas en una sola ocasión?' },
      { id: '4', texto: '¿Con qué frecuencia, en el último año, no ha sido capaz de parar de beber una vez que había empezado?' },
      { id: '5', texto: '¿Con qué frecuencia, en el último año, no pudo hacer lo que se esperaba de usted porque había bebido?' },
      { id: '6', texto: '¿Con qué frecuencia, en el último año, ha necesitado beber en ayunas para recuperarse después de haber bebido mucho el día anterior?' },
      { id: '7', texto: '¿Con qué frecuencia, en el último año, ha tenido remordimientos o sentimientos de culpa después de haber bebido?' },
      { id: '8', texto: '¿Con qué frecuencia, en el último año, no ha podido recordar lo que sucedió la noche anterior porque había estado bebiendo?' },
      { id: '9', texto: '¿Usted o alguna otra persona ha resultado herido/a porque usted había bebido?', opciones: [
        { v: 0, t: 'No' }, { v: 2, t: 'Sí, pero no en el último año' }, { v: 4, t: 'Sí, en el último año' }] },
      { id: '10', texto: '¿Algún familiar, amigo, médico u otro profesional sanitario se ha mostrado preocupado por su consumo de alcohol o le ha sugerido que deje de beber?', opciones: [
        { v: 0, t: 'No' }, { v: 2, t: 'Sí, pero no en el último año' }, { v: 4, t: 'Sí, en el último año' }] },
    ],
    rangos: [
      { max: 7, nivel: 'Riesgo bajo', clase: 'ok' },
      { max: 15, nivel: 'Consumo de riesgo', clase: 'warn' },
      { max: 19, nivel: 'Consumo perjudicial', clase: 'err' },
      { max: 40, nivel: 'Probable dependencia', clase: 'err' },
    ],
    nota: 'Puntuación de 0 a 40, zonas de riesgo de la OMS. En mujeres se suele usar un corte más bajo '
      + '(6 o más ya indica consumo de riesgo). Si alguien nunca bebe, se puede marcar "Nunca" en todo.',
    fuente: 'Organización Mundial de la Salud (Babor y cols., 2001). Uso libre.',
    verificado: false,
  },
  {
    id: 'scoff',
    nombre: 'SCOFF',
    titulo: 'Cuestionario de cribado de trastornos de la conducta alimentaria',
    mide: 'Conducta alimentaria',
    claves: ['alimentacion', 'tca', 'anorexia', 'bulimia', 'atracones', 'comida', 'peso'],
    instrucciones: 'Responda sí o no a cada pregunta.',
    items: [
      { id: '1', tipo: 'sino', texto: '¿Tiene la sensación de estar enfermo/a porque siente el estómago tan lleno que le resulta incómodo?' },
      { id: '2', tipo: 'sino', texto: '¿Le preocupa haber perdido el control sobre la cantidad de comida que come?' },
      { id: '3', tipo: 'sino', texto: '¿Ha perdido recientemente más de 6 kg en un periodo de 3 meses?' },
      { id: '4', tipo: 'sino', texto: '¿Cree que está gordo/a aunque otras personas le digan que está demasiado delgado/a?' },
      { id: '5', tipo: 'sino', texto: '¿Diría que la comida domina su vida?' },
    ],
    rangos: [
      { max: 1, nivel: 'Negativo', clase: 'ok' },
      { max: 5, nivel: 'Positivo: valorar un TCA', clase: 'warn' },
    ],
    nota: 'Cada "sí" suma 1; 2 o más se considera cribado positivo. Versión española: García-Campayo y cols. (2005).',
    fuente: 'Morgan, Reid y Lacey (1999). Uso libre citando la fuente.',
    verificado: false,
  },
  {
    id: 'asrs',
    nombre: 'ASRS v1.1',
    titulo: 'Escala de autoinforme del TDAH en adultos (OMS) — cribado, parte A',
    mide: 'TDAH en adultos',
    claves: ['tdah', 'atencion', 'hiperactividad', 'impulsividad', 'deficit'],
    instrucciones: 'Responda pensando en cómo se ha sentido y se ha comportado durante los últimos 6 meses.',
    // Puntúa 1 si la respuesta cae en la zona sombreada de la hoja original: desde "Algunas veces" en las preguntas 1–3,
    // desde "Con frecuencia" en las 4–6.
    items: [
      ['1', '¿Con qué frecuencia tiene dificultades para acabar los detalles finales de un proyecto, una vez hechas las partes más difíciles?', 2],
      ['2', '¿Con qué frecuencia tiene dificultades para tener las cosas en orden cuando hace una tarea que requiere organización?', 2],
      ['3', '¿Con qué frecuencia tiene problemas para recordar citas u obligaciones?', 2],
      ['4', 'Cuando tiene una tarea que requiere pensar mucho, ¿con qué frecuencia evita o retrasa empezarla?', 3],
      ['5', '¿Con qué frecuencia mueve o retuerce las manos o los pies cuando tiene que estar sentado/a mucho tiempo?', 3],
      ['6', '¿Con qué frecuencia se siente demasiado activo/a e impulsado/a a hacer cosas, como si le moviera un motor?', 3],
    ].map(([id, texto, desde]) => ({
      id, texto,
      opciones: ['Nunca', 'Rara vez', 'Algunas veces', 'Con frecuencia', 'Muy frecuentemente'].map((t, v) => ({ v, t, p: v >= desde ? 1 : 0 })),
    })),
    rangos: [
      { max: 3, nivel: 'Negativo', clase: 'ok' },
      { max: 6, nivel: 'Positivo: compatible con TDAH, evaluar', clase: 'warn' },
    ],
    nota: 'La puntuación es el número de respuestas en la zona de riesgo (desde "Algunas veces" en las preguntas 1–3 y '
      + 'desde "Con frecuencia" en las 4–6). 4 o más: cribado positivo. No diagnostica: hace falta evaluación completa.',
    fuente: 'Organización Mundial de la Salud y Kessler y cols. (2005). Uso libre.',
    verificado: false,
  },
];

export const getTest = (id) => CATALOGO.find((t) => t.id === id);
