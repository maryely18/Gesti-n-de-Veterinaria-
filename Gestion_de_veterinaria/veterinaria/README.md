# Veterinaria – Sistema de gestión web (Flask + HTML/CSS/JavaScript)

App básica para una veterinaria: **mascotas e historial clínico, citas, facturación y empleados**.

```
veterinaria/
├── backend/
│   ├── app.py                    # Aplicación Flask y API REST
│   └── veterinaria.db            # Base SQLite
└── frontend/
    ├── index.html                # Interfaz web
    ├── styles.css                # Estilos
    └── app.js                    # Interacción con la API
```

## Ejecución

```bash
pip install -r requirements.txt
```

Inicia la API desde `veterinaria/`:

```bash
python backend\app.py
```

En otra terminal, sirve el frontend estático desde la misma carpeta:

```bash
python -m http.server 5500 --directory frontend
```

Abre `http://127.0.0.1:5500`. El backend solo expone la API en
`http://127.0.0.1:5001/api`; permite solicitudes CORS desde el origen local del
frontend. Si cambias el puerto de la API con `VETERINARIA_PORT`, actualiza
`API_URL` al inicio de `frontend/app.js`.
Los puertos locales `5500` y `5501` están permitidos para el frontend; para otro
puerto, define `VETERINARIA_FRONTEND_ORIGIN` al iniciar el backend.

Los iconos se cargan desde Font Awesome y las fotos desde Unsplash, por lo que
el navegador necesita conexión a internet para mostrarlos.

## Endpoints (`http://127.0.0.1:5001/api`)

| Recurso     | Métodos                                   |
|-------------|-------------------------------------------|
| `mascotas`  | GET, POST, GET/PUT/DELETE `/<id>`         |
| `historial` | igual; filtro `?mascota_id=3`; acepta `cita_id` opcional de la misma mascota |
| `citas`     | igual; evita choques de horario por empleado |
| `facturas`  | igual; estados Pendiente / Pagada / Anulada |
| `empleados` | igual                                     |

Al eliminar una mascota se borran también su historial, citas y facturas.
Al iniciar la API, las bases existentes se actualizan para permitir asociar
opcionalmente una cita de la misma mascota a cada registro clínico.
