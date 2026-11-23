# Catálogo de Tienda

Implementa lectura pública de productos con NestJS y MySQL. No implementa aún
carrito, pedidos, reservas, descuentos de stock, pagos ni mensajes RabbitMQ.

## Arranque

Desde comercio-seguro, con MySQL ya saludable:

```powershell
docker compose build store store-migrate gateway
docker compose run --rm store-migrate
```

Continuar solo si la migración termina correctamente:

```powershell
docker compose up -d store
docker compose up -d --no-deps --force-recreate --wait gateway
docker compose logs --tail 30 store gateway
node scripts/check-catalog.cjs
```

Esperado: cuatro PASS. La migración crea products y tres ejemplos (teclado $500,
mouse $200, audífonos $350 MXN ficticios). Los importes son centavos enteros:
50000, 20000 y 35000. Repetir la migración no reinicia stock ni modifica productos.
No borrar volúmenes. Los servicios anteriores mantienen sus datos y certificados.

Los certificados nuevos ya fueron generados en este equipo. En otra copia,
ejecutar `pwsh -File scripts/create-store-keys.ps1` antes del despliegue. El script
rechaza sobrescribir claves existentes. Tienda y gateway tienen certificados
distintos, con autoridades propias de esta conexión; no se reutilizan los de
Identidad. Tienda escucha 18445 solo dentro de private, sin puerto publicado.

## Consultas

```powershell
curl.exe --cacert infra/tls/generated/ca.pem "https://localhost:18443/products?limit=20&offset=0"
curl.exe --cacert infra/tls/generated/ca.pem "https://localhost:18443/products/11111111-1111-4111-8111-111111111111"
```

Lista: `{items:[...],limit:20,offset:0}`. Detalle: id, name, description,
priceCents, currency (MXN), stock. Solo productos activos; stock cero sigue
visible. Orden estable por id. limit1–50, defecto20; offset0–10000, defecto0.
No existe total ni promesa de snapshot entre páginas. 400 entrada inválida,
404 producto inexistente/inactivo, 503 dependencia indisponible, 504 timeout.
Gateway limita consultas a60/minuto/IP (memoria local); timeout5s y respuesta
máxima256KiB. No sigue redirecciones ni reenvía identidad del usuario.
Las lecturas MySQL tienen límite total de3s incluyendo adquisición de conexión;
una consulta vencida destruye su conexión y una adquisición tardía la devuelve
al pool sin ejecutar SQL.

## Ver tablas en phpMyAdmin

Abrir http://127.0.0.1:18080. Cerrar sesión de identity e iniciar como `store`
con el valor de STORE_DB_PASSWORD en .env. Elegir store → products → Examinar.
Es una cuenta de base de datos, no un comprador. Precios deben ser positivos y
múltiplos de5000 centavos; stock no admite negativos. No hay edición pública
de catálogo desde la API en esta fase.

## Pruebas

```powershell
npm.cmd --prefix backend/store ci
npm.cmd --prefix backend/store test
npm.cmd --prefix backend/gateway test
npm.cmd --prefix backend/gateway run test:catalog
docker compose -f compose.store-test.yaml up --build --abort-on-container-exit --exit-code-from test
```

La prueba Docker usa store_test y un volumen propio del proyecto
comercio-seguro-store-tests. No modifica las bases de desarrollo. Comprueba
restricciones de precio/stock, ocultamiento de inactivos, paginación, seed
repetible e imposibilidad de consultar identity/payments/bank. Para apagar ese
entorno usar `docker compose -f compose.store-test.yaml down`, sin -v.

Estado: pruebas locales de Tienda y gateway–Tienda verificadas. Repositorios de
prueba locales no sustituyen la integración SQL; MySQL real y despliegue deben
confirmarse con resultados de la terminal del usuario por bloqueo del daemon
en la sesión del agente. Android sigue pendiente.
