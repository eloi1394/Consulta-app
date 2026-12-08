// Reglas para una contraseña nueva (al crear los datos y al cambiarla). Sin dependencias del navegador.
// Cifra datos de salud que se guardan en GitHub: si alguien consiguiera el archivo podría probar contraseñas sin límite,
// así que se pide longitud (lo que más cuenta) y se rechazan las muy previsibles.
export const MIN_PASSWORD = 12;

const PREVISIBLES = ['123456', 'password', 'contraseña', 'contrasena', 'qwerty', 'consulta', 'abcdef', '000000', '111111'];

export function problemaPassword(pw) {
  if (pw.length < MIN_PASSWORD) return `La contraseña debe tener al menos ${MIN_PASSWORD} caracteres (mejor una frase de varias palabras).`;
  if (/^\d+$/.test(pw)) return 'Solo números es fácil de adivinar: usa palabras o mezcla letras y números.';
  if (new Set(pw).size < 5) return 'Tiene muy pocos caracteres distintos.';
  const p = pw.toLowerCase().replace(/\s+/g, '');
  if (PREVISIBLES.some((x) => p.includes(x))) return 'Contiene una secuencia muy común (123456, password, consulta…).';
  return '';
}
