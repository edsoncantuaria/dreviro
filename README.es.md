# Datvik

Migración de una base Microsoft Access (`.mdb` / `.accdb`) a la web: subida del
archivo, inspección de cada tabla, campo y tipo de Access con vista previa de
filas, migración y edición de los registros en el navegador, con exportación
en CSV, JSON o SQL en cualquier momento.

![Landing de Datvik](docs/assets/landing-1440.png)
![Hoja de migración](docs/assets/folha-1440.png)
![Registros de la tabla](docs/assets/crud-1440.png)

## Qué hace

- Cuenta con sesión real (cookie HttpOnly, contraseña con hash scrypt) y
  recuperación de contraseña por correo vía SMTP.
- Empresa con logo (vista previa, cambio, eliminación; validación por magic
  bytes).
- Importación `.mdb`/`.accdb` (Jet 3 – ACE 17, contraseña opcional), leída en
  el servidor con `mdb-reader`.
- Inspección antes de migrar: tablas, campos, tipos, conteos, vista previa y
  el mapeo Access → web con avisos (adjunto/OLE, GUID, bigint).
- CRUD generado por tabla: búsqueda, ordenación, paginación y validación por
  tipo.
- Exportación CSV, JSON y SQL por tabla y de toda la migración, con informe.
- Planes con límites; tarjeta en 1–12 cuotas o mitad ahora y el resto
  después, vía Mercado Pago o Stripe, webhooks con firma verificada. Sin
  proveedor configurado, error claro — nunca recibo falso.
- Interfaz en pt-BR, EN y ES.

## Ejecutar local

```sh
npm ci
npm run build
npm start          # http://localhost:8787
```

## Configuración y despliegue

Copio `.env.example` a `.env` y completo `APP_URL`, SMTP y las claves de
pago. Sin SMTP, la recuperación falla con error visible. Despliegue:

```sh
docker compose up -d --build
```

La base SQLite queda en el volumen `datvik-data`, detrás de un proxy inverso
con HTTPS; los webhooks apuntan a `/api/webhooks/stripe` y
`/api/webhooks/mercadopago`.

## Pruebas

```sh
npm run check && npm test && npm run test:e2e && npm run screenshots
```

Licencia MIT. English: [README.md](README.md) · Português: [README.pt-BR.md](README.pt-BR.md)
