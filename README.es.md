# Dreviro

Migración de una base Microsoft Access (`.mdb` / `.accdb`) a la web: envío del
archivo, inspección de cada tabla, campo y tipo de Access con vista previa de
filas, migración completa o de solo algunas tablas, edición de los registros en
el navegador y exportación a CSV, JSON o SQL en cualquier momento.

![Landing de Dreviro](docs/assets/landing-1440.png)
![Mapeo de Access a web](docs/assets/mapeamento-1440.png)
![Registros de la tabla](docs/assets/registros-1440.png)
![Móvil](docs/assets/sistema-390.png)

## Qué hace

- Cuenta con sesión real (cookie HttpOnly, `Secure` bajo HTTPS, contraseña con
  hash scrypt) y recuperación de contraseña por correo vía SMTP.
- Empresa con logo (vista previa, cambio, eliminación; validación por magic bytes).
- Importación `.mdb`/`.accdb` (Jet 3 – ACE 17, contraseña opcional del archivo),
  leída en el servidor con `mdb-reader`.
- Inspección antes de migrar: tablas, campos, tipos, conteos, vista previa y el
  mapeo Access → web con avisos (adjunto/OLE, GUID, bigint).
- Migración parcial: un subconjunto de tablas ahora y el resto después, en la
  misma migración, sin duplicar tablas ya migradas.
- Reejecución con archivo corregido (reemplaza, nunca duplica filas),
  cancelación de migración pendiente y eliminación de migración concluida. Los
  cobros pagados y los recibos se conservan.
- CRUD generado por tabla: lista densa, búsqueda, orden, paginación,
  crear/editar/eliminar (con deshacer) y validación por tipo.
- Exportación CSV, JSON y SQL (`CREATE TABLE` + `INSERT`) por tabla o de toda la
  migración, informe de migración descargable y exportación completa de la cuenta.
- Planes con límites de archivo/tabla/migración; pago con tarjeta en 1–12 cuotas
  o mitad ahora y el resto después, vía Mercado Pago o Stripe, con webhooks
  firmados e idempotentes y recibo descargable de lo pagado. Sin proveedor
  configurado, error claro, nunca un recibo falso.
- Interfaz en portugués (pt-BR), inglés y español.

## Stack

React + Vite + TypeScript, Hono en Node 24, `node:sqlite`, Encode Sans e
Inconsolata (incluidas, sin CDN), iconos lucide, flag-icons.

## Ejecutar en local

```sh
npm ci
npm run build
npm start          # http://localhost:8787
```

Desarrollo: `npm run dev` (Vite en 5173, con proxy de `/api` a 8787; ejecutar
`npx tsx server/index.ts` en otra terminal).

## Configuración

Copiar `.env.example` a `.env` y completar lo que se use. Ningún secreto vive
en el repositorio.

| Variable | Uso |
| --- | --- |
| `PORT` | Puerto HTTP (por defecto 8787) |
| `DREVIRO_DB` | Ruta del SQLite (por defecto `data/dreviro.db`) |
| `APP_URL` | URL pública, usada en enlaces de correo y retornos de pago |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Correo de recuperación. Sin SMTP, la recuperación falla con error visible. |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Checkout y webhook de Stripe (`POST /api/webhooks/stripe`) |
| `MERCADO_PAGO_ACCESS_TOKEN`, `MERCADO_PAGO_WEBHOOK_SECRET` | Checkout y webhook de Mercado Pago (`POST /api/webhooks/mercadopago`) |
| `WEBHOOK_OUT_URL`, `WEBHOOK_OUT_SECRET` | Evento de salida opcional al concluir una migración (firma HMAC-SHA256, cabecera `Idempotency-Key`) |

## Producción (Docker / VPS)

```sh
cp .env.example .env   # completar APP_URL, SMTP y claves de pago
docker compose up -d --build
```

El SQLite queda en el volumen `dreviro-data`. Usar un proxy inverso con HTTPS y
apuntar los webhooks de los proveedores a `https://su-dominio/api/webhooks/stripe`
y `https://su-dominio/api/webhooks/mercadopago`.

Las instalaciones anteriores siguen funcionando: `DATVIK_DB`, el archivo
`data/datvik.db` y la cookie `datvik_session` se leen como alternativa.

## Pruebas

```sh
npm run check       # typecheck + lint
npm test            # pruebas unitarias Vitest (incl. lectura del .accdb de ejemplo)
npm run test:e2e    # flujo completo Playwright
npm run screenshots # capturas en 390/768/1366/1440
```

La base de ejemplo en `test/fixtures/access-sample.accdb` viene de la suite de
`mdb-reader` (MIT) y sirve como ejemplo descargable en la app, rotulado como ejemplo.

## Licencia

MIT — ver [LICENSE](LICENSE). English: [README.md](README.md) ·
Português: [README.pt-BR.md](README.pt-BR.md)
