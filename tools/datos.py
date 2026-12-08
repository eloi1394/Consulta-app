#!/usr/bin/env python3
"""
Herramienta de soporte para tu PC: descifra / cifra el archivo datos.enc del repo privado.

    pip install cryptography

    python tools/datos.py descifrar ../<repo-de-datos>/datos.enc -o datos.json
    # ... revisas o corriges datos.json ...
    python tools/datos.py cifrar datos.json --base ../<repo-de-datos>/datos.enc -o ../<repo-de-datos>/datos.enc
    # luego git commit + push en el repo de datos

Usa el mismo formato que js/crypto.js (PBKDF2-SHA256 + AES-GCM 256).
Al cifrar, se incrementa "rev" para que la app detecte que hay una versión nueva en GitHub.
Ojo: datos.json contiene los datos SIN cifrar. Bórralo cuando acabes y no lo subas nunca a git.
"""
import argparse
import base64
import getpass
import json
import os
import sys

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

ITERATIONS = 600_000


def b64e(b: bytes) -> str:
    return base64.b64encode(b).decode()


def b64d(s: str) -> bytes:
    return base64.b64decode(s)


def derive(password: str, salt: bytes, iterations: int) -> bytes:
    return PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=salt, iterations=iterations).derive(password.encode())


def descifrar(env: dict, password: str) -> dict:
    key = derive(password, b64d(env["salt"]), env["iter"])
    return json.loads(AESGCM(key).decrypt(b64d(env["iv"]), b64d(env["ct"]), None).decode("utf-8"))


def cifrar(data: dict, password: str, salt: bytes | None = None, iterations: int = ITERATIONS) -> dict:
    salt = salt or os.urandom(16)
    iv = os.urandom(12)
    key = derive(password, salt, iterations)
    ct = AESGCM(key).encrypt(iv, json.dumps(data, ensure_ascii=False).encode("utf-8"), None)
    return {"v": 1, "kdf": "PBKDF2-SHA256", "iter": iterations, "salt": b64e(salt), "iv": b64e(iv), "ct": b64e(ct)}


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    d = sub.add_parser("descifrar")
    d.add_argument("entrada")
    d.add_argument("-o", "--salida", default="datos.json")
    c = sub.add_parser("cifrar")
    c.add_argument("entrada")
    c.add_argument("-o", "--salida", default="datos.enc")
    c.add_argument("--base", help="datos.enc actual: reutiliza su salt y comprueba su rev")
    a = p.parse_args()

    password = os.environ.get("CONSULTA_PASSWORD") or getpass.getpass("Contraseña: ")

    if a.cmd == "descifrar":
        with open(a.entrada, encoding="utf-8") as f:
            env = json.load(f)
        try:
            data = descifrar(env, password)
        except Exception:
            sys.exit("Contraseña incorrecta o archivo dañado")
        with open(a.salida, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        print(f"OK -> {a.salida} (rev {data.get('rev')}, {len(data.get('pacientes', []))} pacientes, "
              f"{len(data.get('sesiones', []))} sesiones). ¡Contiene datos sin cifrar!")
    else:
        with open(a.entrada, encoding="utf-8") as f:
            data = json.load(f)
        salt, iterations = None, ITERATIONS
        if a.base:
            with open(a.base, encoding="utf-8") as f:
                base_env = json.load(f)
            base = descifrar(base_env, password)
            salt, iterations = b64d(base_env["salt"]), base_env["iter"]
            data["rev"] = max(data.get("rev", 0), base.get("rev", 0))
        data["rev"] = data.get("rev", 0) + 1
        with open(a.salida, "w", encoding="utf-8") as f:
            json.dump(cifrar(data, password, salt, iterations), f)
        print(f"OK -> {a.salida} (rev {data['rev']})")


if __name__ == "__main__":
    main()
