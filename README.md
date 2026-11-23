# Comercio seguro

Backend implementado: Identidad, catálogo y reservas de Tienda, Banco con tickets
firmados y Pagos con RabbitMQ. El frontend Flutter permite registro, acceso y catálogo.
Las pantallas móviles de reserva y detalle ya tienen 21 pruebas confirmadas por el usuario:
[guía de reservas](docs/RESERVAS-FLUTTER.md). El flujo móvil de pago con tickets está
implementado, pendiente de ejecutar sus nuevas pruebas y el recorrido contra el backend:
[guía de pagos Flutter](docs/PAGOS-FLUTTER.md). El portal de comprador
Wallet Web permite consultar saldo y adquirir tickets: [guía de arranque](docs/WALLET-WEB.md).

Guía actual de Pagos y pruebas aisladas: [docs/PAGOS.md](docs/PAGOS.md).
Pagos tiene pruebas locales aprobadas; el usuario confirmó la integración financiera
MySQL/RabbitMQ real, las dos pruebas de Banco y los cinco PASS del smoke de Pagos. Las etapas previas
de Identidad, catálogo, pedidos y emisión bancaria fueron comprobadas por el usuario.

Proyecto académico con dinero ficticio. Flutter Android, gateway NestJS,
MySQL y RabbitMQ. Ver [docs/FRONTEND.md](docs/FRONTEND.md) para ejecutar la app.

## Estado actual

Las instrucciones siguientes conservan la preparación inicial. Para la fase financiera,
seguir primero PAGOS.md; Compose usa también compose.override.yaml automáticamente.

## Infraestructura local

Desde PowerShell en esta carpeta:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\setup.ps1
docker compose up -d --wait
docker compose ps
```

El script genera contraseñas aleatorias únicamente si .env no existe.
No compartir ni subir ese archivo. Mantenerlo junto con los volúmenes existentes:
cambiarlo no cambia las contraseñas ya inicializadas en MySQL.

Las bases identity, store, payments y bank tienen usuarios independientes.
MySQL y RabbitMQ no publican puertos al equipo ni al teléfono y usan volúmenes
persistentes. Solo se operan contenedores del proyecto comercio-seguro-dev.
No ejecutar `docker compose down -v` si se deben conservar datos.

Las imágenes usan las ramas MySQL 8.4 y RabbitMQ 4.1; falta resolver sus
digests antes de fijar una versión reproducible para la entrega.

## Backend: preparar la prueba inicial

```powershell
cd backend\gateway
npm.cmd install
npm.cmd test
```

Antes de ejecutar las pruebas por primera vez, generar los certificados desde
la raíz con PowerShell 7: `pwsh -File .\scripts\create-dev-tls.ps1`.
El script conserva las claves si ya existen (se detiene sin sobrescribirlas).

La prueba espera HTTP 200 y exactamente `{"status":"ok","service":"gateway"}`.
También comprueba éxito con la CA local y rechazo sin confianza o con nombre
de servidor incorrecto. Ejecutar `npm.cmd start` después de `npm.cmd run build`
inicia el gateway HTTPS en 127.0.0.1:18443. `/health` solo indica que el gateway
responde; no verifica MySQL ni RabbitMQ.

## Android: siguiente comprobación del entorno

Desde la raíz del proyecto, antes de crear la aplicación:

```powershell
flutter doctor -v
flutter devices
flutter create --platforms=android --org mx.edu.comercio --project-name comercio_seguro mobile
```

Dispositivo identificado: Motorola Edge 40 Neo, ZY22JN2LGC.
La conexión HTTPS prevista usará un túnel USB `adb reverse tcp:18443 tcp:18443`.
La app de depuración confiará en una CA local; nunca se desactivará la validación
del certificado. La CA y el certificado del gateway ya están generados;
la configuración de confianza dentro de Flutter aún no está implementada.
