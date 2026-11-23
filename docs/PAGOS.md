# Pagos y canje atómico

Estado de verificación:49 pruebas locales aprobadas (incluidas cinco integraciones HTTPS/mTLS con persistencia de prueba). Pruebas financieras MySQL/RabbitMQ reales y comprobación de desarrollo pendientes de resultado del usuario.

El backend integra Identidad, Tienda, Pagos y Banco por RabbitMQ. No contiene dinero real. El frontend para pagar sigue pendiente.

## Preparar y validar sin tocar datos de desarrollo

Las claves ya se generaron en este equipo. Para preparar un clon nuevo, además de los certificados de Identidad/Tienda/Banco existentes, ejecutar `pwsh -NoProfile -File scripts/setup.ps1`. Conserva claves y credenciales existentes. Las claves privadas financieras están separadas por servicio y excluidas de Git. No eliminarlas ni regenerarlas con mensajes o tickets pendientes.

```powershell
docker compose -f compose.finance-test.yaml up --build --abort-on-container-exit --exit-code-from test
```

Proyecto comercio-seguro-finance-tests: bases identity_test/store_test/bank_test/payments_test, volumen finance-test-data y broker separado. Prueba MySQL y AMQPS reales, compra, doble gasto, duplicados, cancelación temprana y recuperación de consumidores/publicadores. No prueba reinicio físico del broker ni pérdida total del anfitrión. Los tests bancarios adicionales prueban compensación concurrente y rollback:

```powershell
docker compose -f compose.bank-test.yaml up --build --abort-on-container-exit --exit-code-from test
```

## Activar en desarrollo

Ejecutar desde comercio-seguro. Docker Compose carga automáticamente compose.yaml y compose.override.yaml; el segundo agrega Pagos y la mensajería financiera. No usar solo `-f compose.yaml` para esta fase.

```powershell
docker compose build identity identity-migrate store store-migrate bank bank-migrate payments payments-migrate gateway
docker compose up -d mysql rabbitmq
docker compose stop identity store bank payments gateway
docker compose run --rm identity-migrate
docker compose run --rm store-migrate
docker compose run --rm bank-migrate
docker compose run --rm payments-migrate
docker compose up -d identity store bank payments gateway
node scripts/check-payments.cjs
```

Las migraciones conservan cuentas, saldos, catálogo y pedidos. No borrar volúmenes. El smoke crea dos cuentas y tickets ficticios, compra una unidad y prueba doble gasto con otra reserva; conserva evidencia y descuenta una unidad del catálogo. Requiere un producto con al menos dos unidades, precio múltiplo de $50 entre $100 y $2000. No ejecutar en un entorno con dinero real.

## API

Todas las rutas pasan por gateway, requieren sesión vigente y devuelven no-store.

1. Reservar mediante POST /orders (plazo240 segundos).
2. POST /auth/payment-authorization con {paymentId,orderId,ticketIds,password}. Identidad comprueba contraseña y consulta a Tienda importe y propietario. El cliente genera paymentId UUID y conserva el mismo identificador en reintentos. La autorización dura120 segundos y se vincula al pedido, monto, comprador y tickets exactos.
3. POST /payments con {authorization: respuestaAnterior}. Respuesta202 significa aceptado para procesar, no cobrado. Repetición de intención existente devuelve200. Una autorización renovada no cambia la intención del pago.
4. GET /payments/:id consulta estado propio. Ajenos404. SUCCEEDED confirma compra; REJECTED, CANCELLED y COMPENSATED son resultados finales negativos.
5. POST /payments/:id/cancel solicita cancelar. No equivale a cancelación ya confirmada: consultar estado. Cuando ya se está confirmando la venta o fue confirmada, devuelve409; no son devoluciones comerciales.

Si la autorización vence antes del primer canje, no se gasta ningún ticket. Una respuesta perdida requiere consultar/reintentar el mismo paymentId. Por diseño solo hay un pago por pedido; un pedido rechazado se reemplaza con una reserva nueva.

## Seguridad y consistencia

Gateway verifica sesión vigente; Pagos valida JWT y autorización firmada. Identidad usa una clave RSA3072 separada para autorizar pagos. Tickets RSA-PSS SHA256 con sal32; canje verifica firma almacenada, propietario, estado, moneda, suma exacta y vigencia después de adquirir bloqueos. Un canje confirma todos los tickets o ninguno.

RabbitMQ solo escucha AMQPS interno; usuarios distintos por servicio, lectura de su cola y escritura limitada por routing key. Mensajes cifrados AES256GCM, clave envuelta RSA-OAEP SHA256 y firma RSA-PSS SHA256 con claves separadas. Destinatario, remitente, tipo y correlación autenticados. El cliente no recibe credenciales de RabbitMQ ni MySQL.

Referencia de configuración del broker: [RabbitMQ 4.1](https://www.rabbitmq.com/docs/4.1/configure) e [importación de definiciones](https://www.rabbitmq.com/docs/definitions).

Outbox se registra con el cambio de negocio en la transacción SQL. Publicación confirmada antes de marcar enviada; inbox confirma procesamiento antes del ACK. Duplicados de transporte y de negocio no repiten cargos, abonos ni devolución de stock. Cada servicio recupera mensajes tras reconexión. Las respuestas tardías no degradan estados terminales.

PAYMENT_PENDING no vence por el temporizador de reservas. Un timeout conserva el estado pendiente. Cancelación bancaria crea una marca persistente incluso si el canje aún no llega; impide un canje tardío. Un canje que no puede terminar en venta se compensa abonando saldo una vez; tickets permanecen canjeados. Inventario se libera solo después de resultado bancario definitivo.

## Diagnóstico

```powershell
docker compose ps
docker compose logs --tail 80 payments bank store identity rabbitmq
```

No publicar .env, los *.env financieros, claves privadas ni autorizaciones/tokens. No resolver pendientes manipulando tablas a mano. Revisar conectividad, permisos del broker y outbox/inbox; el pago se identifica por paymentId.
