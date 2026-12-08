"""Convierte las facturas de la app Python (PDF) + ordenantes.json al formato de importación de Consulta.

Cada factura = una sesión cobrada de un paciente particular (el "ordenante").
Además lee los CSV de movimientos revisados que haya en la misma carpeta (p. ej. review_transactions.csv,
columnas numero_factura, operationDate, amount, description, ordenant, approved): solo las filas approved=YES.
Una sesión que ya esté (mismo paciente, fecha e importe) no se repite.
Uso:
    pip install pypdf
    python tools/migrar_facturas.py migracion/invoices migracion/ordenantes.json -o migracion/importar.json --clinicas "Clínica A,Clínica B"

Después: Ajustes → Importar JSON… (sustituye TODOS los datos de la app).
Los datos son reales: deja la salida en migracion/ (ignorada por git) y no la subas a ningún repo.
"""
import argparse
import csv
import json
import re
import sys
import unicodedata
import uuid
from datetime import datetime, timezone
from pathlib import Path

from pypdf import PdfReader

AHORA = datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')


def norm(nombre):
    """Clave para emparejar nombres: sin acentos, mayúsculas, espacios simples."""
    s = unicodedata.normalize('NFKD', nombre).encode('ascii', 'ignore').decode()
    return re.sub(r'\s+', ' ', s).strip().upper()


def clave(nombre):
    """Misma persona aunque el nombre lleve o no la conjunción ("GARCIA I PUIG" = "GARCIA PUIG")."""
    return ' '.join(w for w in norm(nombre).split() if w not in ('I', 'Y'))


def leer_factura(pdf):
    texto = '\n'.join(p.extract_text() or '' for p in PdfReader(pdf).pages)
    lineas = [l.strip() for l in texto.splitlines()]

    def tras(etiqueta, desde=0):
        for i in range(desde, len(lineas)):
            if lineas[i].startswith(etiqueta):
                resto = lineas[i][len(etiqueta):].strip()
                return resto or (lineas[i + 1] if i + 1 < len(lineas) else ''), i
        raise ValueError(f'{pdf.name}: falta "{etiqueta}"')

    numero = re.search(r'N[º°o]:\s*(\S+)', texto)
    fecha, _ = tras('Fecha:')
    importe, _ = tras('Importe:')
    _, i_ord = tras('DATOS DEL ORDENANTE')
    nombre, _ = tras('Nombre:', i_ord)
    datetime.strptime(fecha, '%Y-%m-%d')  # valida
    return {
        'numero': numero.group(1) if numero else pdf.stem,
        'fecha': fecha,
        'importe': float(importe.replace('€', '').replace(',', '.').strip()),
        'ordenante': re.sub(r'\s+', ' ', nombre).strip(),
    }


def casi_igual(a, b):
    """Como mucho una letra de diferencia (el banco a veces pierde la Ñ: "MU OZ" por "MUÑOZ")."""
    a, b = a.replace(' ', ''), b.replace(' ', '')
    if a == b:
        return True
    if abs(len(a) - len(b)) > 1:
        return False
    if len(a) > len(b):
        a, b = b, a
    i = 0
    while i < len(a) and a[i] == b[i]:
        i += 1
    return a[i:] == b[i + 1:] or (len(a) == len(b) and a[i + 1:] == b[i + 1:])


def limpiar_nombre(nombre):
    """Nombres del banco: "ANA;GARCIA;LOPEZ" → "ANA GARCIA LOPEZ", todo en mayúsculas."""
    return re.sub(r'\s+', ' ', nombre.replace(';', ' ')).strip().upper()


def dato(v):
    return '' if not v or v.strip().upper() == 'PENDIENTE' else v.strip()


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('facturas', type=Path, help='carpeta con los PDF')
    ap.add_argument('ordenantes', type=Path, help='ordenantes.json')
    ap.add_argument('-o', '--salida', type=Path, required=True)
    ap.add_argument('--clinicas', default='', help='nombres de las clínicas separados por comas (se crean sin condiciones)')
    args = ap.parse_args()

    ordenantes = json.loads(args.ordenantes.read_text(encoding='utf-8'))
    pacientes, por_clave, fusionados = [], {}, []

    def paciente(nombre, info=None):
        k = clave(nombre)
        if k not in por_clave and info is None:
            # Nombre solo en facturas: si es un nombre conocido incompleto o en otro orden, es la misma persona.
            pal = set(k.split())
            candidatos = [c for c in por_clave if pal <= set(c.split())]
            if not candidatos:
                candidatos = [c for c in por_clave if casi_igual(k, c)]
            if len(candidatos) == 1:
                por_clave[k] = por_clave[candidatos[0]]
                fusionados.append((por_clave[k]['nombre'], nombre))
        if k in por_clave and por_clave[k]['nombre'] != nombre and (por_clave[k]['nombre'], nombre) not in fusionados:
            fusionados.append((por_clave[k]['nombre'], nombre))
        if k not in por_clave:
            info = info or {}
            notas = [f'DNI/NIF: {dato(info.get("dni"))}'] if dato(info.get('dni')) else []
            if dato(info.get('direccion')):
                notas.append(f'Dirección: {dato(info.get("direccion"))}')
            p = {'id': str(uuid.uuid4()), 'nombre': nombre, 'clinicaId': '', 'telefono': '', 'email': '',
                 'direccion': '', 'cp': '', 'ciudad': '', 'provincia': '', 'activo': True,
                 'notas': ' · '.join(notas), 'creado': AHORA}
            pacientes.append(p)
            por_clave[k] = p
        return por_clave[k]

    for k, info in ordenantes.items():
        paciente(info.get('nombre') or k, info)
    conocidos = len(pacientes)

    sesiones, errores, vistas, repetidas, por_fuente = [], [], set(), [], {}

    def sesion(fuente, nombre, fecha, importe, metodo, notas):
        p = paciente(nombre)
        firma = (p['id'], fecha, importe)
        if firma in vistas:
            repetidas.append(f'{fuente}: {p["nombre"]} {fecha} {importe}')
            return
        vistas.add(firma)
        por_fuente[fuente] = por_fuente.get(fuente, 0) + 1
        sesiones.append({'id': str(uuid.uuid4()), 'pacienteId': p['id'], 'clinicaId': '', 'fecha': fecha,
                         'importe': importe, 'comision': 0, 'pagado': True, 'metodo': metodo,
                         'notas': notas, 'creado': AHORA})

    for pdf in sorted(args.facturas.glob('*.pdf')):
        try:
            f = leer_factura(pdf)
        except Exception as e:  # noqa: BLE001
            errores.append(f'{pdf.name}: {e}')
            continue
        sesion('PDF', f['ordenante'], f['fecha'], f['importe'], 'Transferencia', f'Factura {f["numero"]}')

    for fich in sorted(args.facturas.glob('*.csv')):
        with fich.open(encoding='utf-8-sig', newline='') as fh:
            for n, fila in enumerate(csv.DictReader(fh), start=2):
                if (fila.get('approved') or '').strip().upper() != 'YES':
                    continue
                try:
                    fecha = fila['operationDate'].strip()
                    datetime.strptime(fecha, '%Y-%m-%d')
                    importe = float(fila['amount'].replace(',', '.'))
                    nombre = limpiar_nombre(fila['ordenant'])
                    if not nombre:
                        raise ValueError('sin ordenante')
                except Exception as e:  # noqa: BLE001
                    errores.append(f'{fich.name} línea {n}: {e}')
                    continue
                metodo = 'Bizum' if 'BIZUM' in (fila.get('description') or '').upper() else 'Transferencia'
                sesion(fich.name, nombre, fecha, importe, metodo,
                       f'Factura {fila.get("numero_factura", "").strip()} (extracto bancario)')

    # Pacientes sin sesiones en los últimos 12 meses → archivados (siguen visibles en "Archivados").
    ultima = {}
    for s in sesiones:
        ultima[s['pacienteId']] = max(ultima.get(s['pacienteId'], ''), s['fecha'])
    corte = f'{datetime.now().year - 1}{datetime.now().strftime("-%m-%d")}'
    for p in pacientes:
        p['activo'] = ultima.get(p['id'], '') >= corte

    # Clínicas sin condiciones (valor vacío = sin comisión): se completan en la app tras importar.
    clinicas = [{'id': str(uuid.uuid4()), 'nombre': n, 'tipo': 'porcentaje', 'valor': None, 'activo': True,
                 'notas': '', 'creado': AHORA} for n in [c.strip() for c in args.clinicas.split(',') if c.strip()]]
    datos = {'schema': 3, 'rev': 0, 'updatedAt': AHORA, 'clinicas': clinicas, 'pacientes': pacientes,
             'sesiones': sorted(sesiones, key=lambda s: s['fecha']), 'gastos': []}
    args.salida.write_text(json.dumps(datos, ensure_ascii=False, indent=1), encoding='utf-8')

    # Informe (sin datos personales salvo nombres, solo en tu consola)
    sys.stdout.reconfigure(encoding='utf-8')
    por_anio = {}
    for s in sesiones:
        a = por_anio.setdefault(s['fecha'][:4], [0, 0.0])
        a[0] += 1
        a[1] += s['importe']
    print(f'Sesiones: {len(sesiones)} ({", ".join(f"{k}: {v}" for k, v in por_fuente.items())})'
          f'  ·  repetidas descartadas: {len(repetidas)}  ·  errores: {len(errores)}')
    for r in repetidas:
        print(f'  repetida: {r}')
    for a, (n, tot) in sorted(por_anio.items()):
        print(f'  {a}: {n} sesiones, {tot:,.2f} €')
    print(f'Pacientes: {len(pacientes)} ({conocidos} de ordenantes.json, {len(pacientes) - conocidos} nuevos de las facturas)'
          f'  ·  activos: {sum(p["activo"] for p in pacientes)}')
    for p in pacientes[conocidos:]:
        print(f'  + nuevo: {p["nombre"]}')
    sin = [p['nombre'] for p in pacientes if p['id'] not in ultima]
    if sin:
        print(f'Sin ninguna factura: {", ".join(sin)}')
    for a, b in fusionados:
        print(f'Fusionado: "{b}" → "{a}"')
    for e in errores:
        print(f'ERROR {e}')
    print(f'→ {args.salida}')


if __name__ == '__main__':
    main()
