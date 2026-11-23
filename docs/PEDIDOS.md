# Pedidos y reservas

Tienda reserva inventario durante **240 segundos**, con hora de MySQL. El gateway consulta la sesión vigente en Identidad y Tienda verifica la firma del JWT. El precio se obtiene de productos, en centavos MXN. No hay pagos ni eventos RabbitMQ todavía.

## Activación

Desde comercio-seguro, sin eliminar volúmenes:

```powershell
docker compose build store store-migrate gateway
docker compose run --rm store-migrate
docker compose up -d store gateway
node scripts/check-orders.cjs
```

La migración 002 agrega orders, order_items y order_requests en store, sin borrar productos o usuarios. Tienda requiere versión 2 al iniciar y recibe solo la clave pública JWT de Identidad.

## API

Todas las rutas requieren Authorization: Bearer y responden sin caché.

| Método | Ruta | Función |
|---|---|---|
| POST | /orders | Crear; requiere Idempotency-Key UUID |
| GET | /orders/:id | Consultar pedido propio |
| POST | /orders/:id/cancel | Cancelar pedido propio |

```json
{"items":[{"productId":"11111111-1111-4111-8111-111111111111","quantity":1}]}
```

Entre 1 y 20 productos únicos, cantidad entera 1 a 10; total máximo 100000000 centavos. No se aceptan precios ni comprador del cliente. Creación: 201. Repetición de la misma clave y contenido: 200 con estado actual. Clave con contenido distinto: 409. Un rechazo por inventario queda persistido; otra intención de compra requiere nueva clave. Ante respuesta incierta, reintentar con la misma clave.

## Inventario

InnoDB bloquea productos en orden de identificador y descuenta todas las líneas en una transacción. Una última unidad solo puede reservarla una transacción. SHA-256 del cuerpo normalizado identifica cambios en reintentos; no sustituye autenticación.

Estados: RESERVED, CANCELLED, EXPIRED. Cancelación y vencimiento restituyen stock una sola vez. Un trabajador ejecuta lotes al iniciar y cada cinco segundos, sin solaparse. Consultar pedidos también regulariza vencimientos. El plazo lógico es exacto; la devolución física puede demorarse por carga o caída del servicio. PAYMENT_PENDING y sus reglas se agregarán con pagos.

Crear pedidos no barre reservas ajenas: evita que una limpieza bloqueada impida compras independientes. El trabajador omite filas bloqueadas y vuelve a intentarlas después. Por ello una unidad vencida puede seguir no disponible hasta el siguiente barrido exitoso.

## Pruebas

```powershell
docker compose -f compose.store-test.yaml up --build --abort-on-container-exit --exit-code-from test
```

Usa store_test y volumen separado. Comprueba última unidad concurrente, atomicidad, idempotencia, propiedad y liberación única. Recuperación se comprueba con otro pool/repositorio sobre datos persistidos, no mediante reinicio físico del contenedor.

check-orders.cjs crea dos cuentas ficticias y cancela su reserva; cuentas e historial se conservan. La integración local HTTPS usa repositorios en memoria para verificar autenticación y transporte; no reemplaza las pruebas MySQL.
