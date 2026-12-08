"""Servidor local para desarrollar: como `python -m http.server`, pero le dice al navegador que no guarde en caché.

Sin esto Chrome puede reutilizar módulos JS viejos al recargar y mezclar versiones (app.js nuevo con store.js viejo).
Uso (desde la carpeta consulta-app):  python tools/servir.py        → http://localhost:8000
                                       python tools/servir.py 8080   → otro puerto
"""
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class SinCache(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


if __name__ == '__main__':
    puerto = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    raiz = Path(__file__).resolve().parent.parent
    print(f'Sirviendo {raiz} en http://localhost:{puerto} (sin caché). Ctrl+C para parar.')
    ThreadingHTTPServer(('127.0.0.1', puerto), partial(SinCache, directory=str(raiz))).serve_forever()
