
import os
import re
import sqlite3
from datetime import datetime

from flask import Flask, abort, g, jsonify, request

DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "veterinaria.db")
app = Flask(__name__)
FRONTEND_ORIGINS = {
    "http://127.0.0.1:5500",
    "http://localhost:5500",
    "http://127.0.0.1:5501",
    "http://localhost:5501",
}
if os.environ.get("VETERINARIA_FRONTEND_ORIGIN"):
    FRONTEND_ORIGINS.add(os.environ["VETERINARIA_FRONTEND_ORIGIN"])

SCHEMA = """
CREATE TABLE IF NOT EXISTS mascotas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre TEXT NOT NULL,
    especie TEXT NOT NULL,
    raza TEXT,
    edad INTEGER,
    propietario TEXT NOT NULL,
    telefono TEXT
);
CREATE TABLE IF NOT EXISTS empleados (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre TEXT NOT NULL,
    cargo TEXT NOT NULL,
    telefono TEXT,
    email TEXT
);
CREATE TABLE IF NOT EXISTS historial (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    mascota_id INTEGER NOT NULL REFERENCES mascotas(id) ON DELETE CASCADE,
    cita_id INTEGER REFERENCES citas(id) ON DELETE SET NULL,
    fecha TEXT NOT NULL,
    diagnostico TEXT NOT NULL,
    tratamiento TEXT,
    notas TEXT
);
CREATE TABLE IF NOT EXISTS citas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    mascota_id INTEGER NOT NULL REFERENCES mascotas(id) ON DELETE CASCADE,
    empleado_id INTEGER REFERENCES empleados(id) ON DELETE SET NULL,
    fecha TEXT NOT NULL,
    hora TEXT NOT NULL,
    motivo TEXT NOT NULL,
    estado TEXT NOT NULL DEFAULT 'Pendiente'
);
CREATE TABLE IF NOT EXISTS facturas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    mascota_id INTEGER NOT NULL REFERENCES mascotas(id) ON DELETE CASCADE,
    fecha TEXT NOT NULL,
    concepto TEXT NOT NULL,
    monto REAL NOT NULL,
    estado TEXT NOT NULL DEFAULT 'Pendiente'
);
"""

ESTADOS = {
    "citas": ["Pendiente", "Confirmada", "Completada", "Cancelada"],
    "facturas": ["Pendiente", "Pagada", "Anulada"],
}

RESOURCES = {
    "mascotas": {
        "fields": ["nombre", "especie", "raza", "edad", "propietario", "telefono"],
        "required": ["nombre", "especie", "propietario"],
        "select": "SELECT * FROM mascotas",
        "order": "nombre COLLATE NOCASE",
    },
    "historial": {
        "fields": ["mascota_id", "cita_id", "fecha", "diagnostico", "tratamiento", "notas"],
        "required": ["mascota_id", "fecha", "diagnostico"],
        "select": """SELECT h.*, m.nombre AS mascota_nombre,
                            COALESCE(c.fecha || ' ' || c.hora || ' · ' || c.motivo
                                     || ' (' || c.estado || ')', '') AS cita_resumen
                     FROM historial h
                     JOIN mascotas m ON m.id = h.mascota_id
                     LEFT JOIN citas c ON c.id = h.cita_id""",
        "order": "fecha DESC, id DESC",
    },
    "citas": {
        "fields": ["mascota_id", "empleado_id", "fecha", "hora", "motivo", "estado"],
        "required": ["mascota_id", "fecha", "hora", "motivo"],
        "select": """SELECT c.*, m.nombre AS mascota_nombre, m.especie AS mascota_especie,
                            m.propietario AS propietario, e.nombre AS empleado_nombre
                     FROM citas c
                     JOIN mascotas m ON m.id = c.mascota_id
                     LEFT JOIN empleados e ON e.id = c.empleado_id""",
        "order": "fecha, hora",
    },
    "facturas": {
        "fields": ["mascota_id", "fecha", "concepto", "monto", "estado"],
        "required": ["mascota_id", "fecha", "concepto", "monto"],
        "select": """SELECT f.*, m.nombre AS mascota_nombre, m.propietario AS propietario
                     FROM facturas f JOIN mascotas m ON m.id = f.mascota_id""",
        "order": "fecha DESC, id DESC",
    },
    "empleados": {
        "fields": ["nombre", "cargo", "telefono", "email"],
        "required": ["nombre", "cargo"],
        "select": "SELECT * FROM empleados",
        "order": "nombre COLLATE NOCASE",
    },
}


# ---- base de datos
def get_db():
    if "db" not in g:
        g.db = sqlite3.connect(DB_PATH)
        g.db.row_factory = sqlite3.Row
        g.db.execute("PRAGMA foreign_keys = ON")
    return g.db


@app.teardown_appcontext
def close_db(_exc):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def init_db():
    conn = sqlite3.connect(DB_PATH)
    try:
        with conn:
            conn.executescript(SCHEMA)
            historial_columns = {row[1] for row in conn.execute("PRAGMA table_info(historial)")}
            if "cita_id" not in historial_columns:
                conn.execute(
                    "ALTER TABLE historial ADD COLUMN cita_id INTEGER REFERENCES citas(id) ON DELETE SET NULL"
                )
    finally:
        conn.close()


# -------validación
def clean(res, data, partial=False):
    cfg = RESOURCES[res]
    if not isinstance(data, dict):
        raise ValueError("Se esperaba un cuerpo JSON válido.")

    out = {}
    for field in cfg["fields"]:
        if field in data:
            value = data[field]
            if isinstance(value, str):
                value = value.strip()
            out[field] = None if value == "" else value

    for field in cfg["required"]:
        if (not partial or field in out) and out.get(field) is None:
            raise ValueError(f"El campo '{field}' es obligatorio.")

    if out.get("edad") is not None:
        try:
            out["edad"] = int(out["edad"])
        except (TypeError, ValueError):
            raise ValueError("La edad debe ser un número entero.")
        if out["edad"] < 0:
            raise ValueError("La edad no puede ser negativa.")

    if out.get("cita_id") is not None:
        raw_cita_id = out["cita_id"]
        try:
            cita_id = int(raw_cita_id)
        except (TypeError, ValueError):
            raise ValueError("La cita seleccionada no es válida.")
        if isinstance(raw_cita_id, bool) or str(raw_cita_id) != str(cita_id) or cita_id <= 0:
            raise ValueError("La cita seleccionada no es válida.")
        out["cita_id"] = cita_id

    if out.get("monto") is not None:
        try:
            out["monto"] = round(float(out["monto"]), 2)
        except (TypeError, ValueError):
            raise ValueError("El monto debe ser un número.")
        if out["monto"] <= 0:
            raise ValueError("El monto debe ser mayor que cero.")

    for field, fmt, ejemplo in (("fecha", "%Y-%m-%d", "AAAA-MM-DD"), ("hora", "%H:%M", "HH:MM")):
        if out.get(field) is not None:
            try:
                datetime.strptime(str(out[field]), fmt)
            except ValueError:
                raise ValueError(f"'{field}' inválida. Formato esperado: {ejemplo}.")

    if out.get("email") and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", out["email"]):
        raise ValueError("El correo electrónico no es válido.")

    if "estado" in cfg["fields"]:
        if out.get("estado") is None and (not partial or "estado" in out):
            out["estado"] = "Pendiente"
        if "estado" in out and out["estado"] not in ESTADOS[res]:
            raise ValueError(f"Estado inválido. Use: {', '.join(ESTADOS[res])}.")

    return out


def check_cita_conflict(db, cita, exclude_id=None):
    if not cita.get("empleado_id") or cita.get("estado") == "Cancelada":
        return
    row = db.execute(
        """SELECT id FROM citas
           WHERE empleado_id = ? AND fecha = ? AND hora = ?
             AND estado != 'Cancelada' AND id IS NOT ?""",
        (cita["empleado_id"], cita["fecha"], cita["hora"], exclude_id),
    ).fetchone()
    if row:
        raise ValueError("El empleado ya tiene una cita en esa fecha y hora.")


def check_historial_cita(db, historial):
    cita_id = historial.get("cita_id")
    if cita_id is None:
        return
    cita = db.execute("SELECT mascota_id FROM citas WHERE id = ?", (cita_id,)).fetchone()
    if cita is None:
        raise ValueError("La cita seleccionada no existe.")
    if int(cita["mascota_id"]) != int(historial["mascota_id"]):
        raise ValueError("La cita debe pertenecer a la misma mascota del historial.")


def fetch_one(res, rid):
    row = get_db().execute(
        f"SELECT * FROM ({RESOURCES[res]['select']}) WHERE id = ?", (rid,)
    ).fetchone()
    return dict(row) if row else None


def get_cfg(res):
    cfg = RESOURCES.get(res)
    if cfg is None:
        abort(404)
    return cfg


# ----CORS local para el frontend independiente
@app.after_request
def allow_frontend_origin(response):
    origin = request.headers.get("Origin")
    if origin in FRONTEND_ORIGINS:
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, PATCH, DELETE, OPTIONS"
        response.headers["Access-Control-Allow-Headers"] = "Content-Type"
        response.headers["Vary"] = "Origin"
    return response


# ----rutas
@app.get("/api/<res>")
def listar(res):
    cfg = get_cfg(res)
    filters, params = [], []
    for key, value in request.args.items(): 
        if key in cfg["fields"]:
            filters.append(f"{key} = ?")
            params.append(value)
    where = f" WHERE {' AND '.join(filters)}" if filters else ""
    sql = f"SELECT * FROM ({cfg['select']}){where} ORDER BY {cfg['order']}"
    rows = get_db().execute(sql, params).fetchall()
    return jsonify([dict(r) for r in rows])


@app.get("/api/<res>/<int:rid>")
def obtener(res, rid):
    get_cfg(res)
    row = fetch_one(res, rid)
    if row is None:
        abort(404)
    return jsonify(row)


@app.post("/api/<res>")
def crear(res):
    get_cfg(res)
    data = clean(res, request.get_json(silent=True))
    db = get_db()
    if res == "citas":
        check_cita_conflict(db, data)
    elif res == "historial":
        check_historial_cita(db, data)
    cols = list(data)
    cur = db.execute(
        f"INSERT INTO {res} ({', '.join(cols)}) VALUES ({', '.join('?' for _ in cols)})",
        [data[c] for c in cols],
    )
    db.commit()
    return jsonify(fetch_one(res, cur.lastrowid)), 201


@app.route("/api/<res>/<int:rid>", methods=["PUT", "PATCH"])
def actualizar(res, rid):
    get_cfg(res)
    db = get_db()
    existing = db.execute(f"SELECT * FROM {res} WHERE id = ?", (rid,)).fetchone()
    if existing is None:
        abort(404)
    data = clean(res, request.get_json(silent=True), partial=True)
    if not data:
        raise ValueError("No hay datos para actualizar.")
    if res == "citas":
        check_cita_conflict(db, {**dict(existing), **data}, exclude_id=rid)
    elif res == "historial":
        check_historial_cita(db, {**dict(existing), **data})
    sets = ", ".join(f"{c} = ?" for c in data)
    db.execute(f"UPDATE {res} SET {sets} WHERE id = ?", [*data.values(), rid])
    db.commit()
    return jsonify(fetch_one(res, rid))


@app.delete("/api/<res>/<int:rid>")
def eliminar(res, rid):
    get_cfg(res)
    db = get_db()
    cur = db.execute(f"DELETE FROM {res} WHERE id = ?", (rid,))
    db.commit()
    if cur.rowcount == 0:
        abort(404)
    return "", 204


# --------errores
@app.errorhandler(ValueError)
def error_validacion(exc):
    return jsonify(error=str(exc)), 400


@app.errorhandler(sqlite3.IntegrityError)
def error_integridad(_exc):
    return jsonify(error="Datos inválidos o referencia a un registro inexistente."), 400


@app.errorhandler(404)
def no_encontrado(_exc):
    return jsonify(error="Recurso no encontrado."), 404


if __name__ == "__main__":
    init_db()
    port = int(os.environ.get("VETERINARIA_PORT", "5001"))
    app.run(host="127.0.0.1", port=port, debug=False)
