# Evidencias de pruebas e implementación — Comercio Seguro

Generado ejecutando el stack real en local (Docker Compose: MySQL 8.4, RabbitMQ 4.1, Identidad,
Tienda, Banco, Pagos, Gateway) el **2026-11-26**. Todo lo que aparece abajo es salida real de
`node --test` y de peticiones HTTPS reales contra `https://localhost:18443` (mTLS interno
Gateway↔servicios, TLS con CA de desarrollo para el cliente). No hay salidas inventadas ni
"arregladas"; donde algo no salió como se esperaba al primer intento, se explica qué pasó y por qué.

El JSON crudo completo de la sección 2 y 3 (sin truncar) está en
[`endpoints-y-CU-raw.json`](./endpoints-y-CU-raw.json), en el mismo orden en que se ejecutó.

---

## 1. Pruebas automatizadas por servicio (`node --test`)

Comando usado en cada paquete: `npm install` (una vez) + `npm test` (= `tsc` build + `node --test`
sobre los `.test.js` compilados). Node 24, Windows, ejecutado directo sobre el código del
repositorio (no dentro de contenedor).

### Identidad (`backend/identity`) — 8/8 ✔

```
✔ cuenta, login, rotación, reutilización, sesiones independientes y vencimiento absoluto (1520.3334ms)
✔ fallo del almacén no concede sesión (157.3884ms)
✔ una rotación que cruza el vencimiento absoluto no emite acceso (388.126ms)
✔ API Identidad HTTPS: registro/login/me/logout, rechazo rol, body acotado, no-store y mTLS (1129.0677ms)
✔ authorization requires session password before lookup and derives amount and owner from server (1172.6254ms)
✔ registro normaliza correo y rechaza asignación de rol y datos inválidos (4.9997ms)
✔ Argon2id usa salt distinto y verifica sin transformar contraseña (694.4277ms)
✔ JWT fija identidad y audiencia, rechaza alteración y respeta fin absoluto (243.3662ms)
ℹ tests 8
ℹ suites 0
ℹ pass 8
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 2857.8381
```

### Banco (`backend/bank`) — 5/5 ✔

```
✔ denominaciones, cantidades, claves y hash normalizados (3.806ms)
✔ migrador referencia solo migraciones empaquetadas de Banco (4.4415ms)
✔ bank rejects forged authorization and unauthorized sender before accessing SQL (80.5432ms)
✔ authorization reaching expiration while ticket locks wait cannot spend (111.7235ms)
✔ RSA-PSS3072 firma todos los campos y usa SHA256 salt32 (807.7625ms)
ℹ tests 5
ℹ suites 0
ℹ pass 5
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 1618.5258
```

### Tienda (`backend/store`) — 16/16 ✔

```
✔ consulta bloqueada termina y destruye la conexión (25.8083ms)
✔ adquisición tardía devuelve la conexión al pool sin ejecutar consulta (107.6519ms)
✔ lista paginada conserva centavos y productos sin existencias (2.4482ms)
✔ rechaza parámetros inválidos, repetidos y desconocidos (1.7822ms)
✔ detalle válido, inexistente e identificador inválido (0.7869ms)
✔ fallo de base nunca aparece como catálogo vacío (0.5615ms)
✔ admission holds stock past expiry and paid replay never releases it (155.9713ms)
✔ early cancel restores once and tombstone blocks late admission (70.3993ms)
✔ wrong owner and expired reservation cannot be admitted (198.1199ms)
✔ historial usa comprador autenticado y valida paginación antes de consultar (4.0108ms)
✔ Tienda mTLS: rutas públicas, paginación y rechazo de cliente sin certificado (386.4143ms)
✔ servicio usa comprador firmado, distingue creación/repetición y rechaza ajenos (213.6988ms)
✔ worker ejecuta al inicio, no se solapa y se detiene (159.3111ms)
✔ crear no depende de barrer reservas ajenas bloqueadas (2.0486ms)
✔ pedido normaliza orden, conserva hash y rechaza precios/cantidades falsas (5.604ms)
✔ Tienda obtiene comprador de JWT firmado, nunca del cuerpo o headers externos (268.1557ms)
ℹ tests 16
ℹ suites 0
ℹ pass 16
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 1794.8053
```

### Pagos (`backend/payments`) — 4/4 ✔

```
✔ búsqueda por pedido filtra propietario y devuelve sólo vista pública (2.4982ms)
✔ admisión, canje y confirmación completan pago (1.1384ms)
✔ cancelación antes de admisión y resultado incierto no libera inventario (0.6819ms)
✔ canje previo a cancelación compensa; rechazo de venta también (0.194ms)
ℹ tests 4
ℹ suites 0
ℹ pass 4
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 649.5288
```

### Gateway (`backend/gateway`) — 7/7 ✔

```
✔ límites de acceso combinan IP y correo normalizado y expiran (2.2612ms)
✔ proxy mTLS reenvía contrato, rechaza ruta arbitraria y cliente sin certificado (76.9464ms)
✔ proxy aplica tiempo total de espera sin reintentos (108.995ms)
✔ gateway no devuelve fragmentos de contraseña ante JSON inválido (303.3885ms)
✔ GET /health devuelve solamente el estado público del gateway (338.9015ms)
✔ pedidos comprueban sesión vigente antes de Tienda y conservan Bearer y clave (1.9167ms)
✔ HTTPS funciona con CA local y rechaza confianza ausente y nombre incorrecto (343.1584ms)
ℹ tests 7
ℹ suites 0
ℹ pass 7
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 1533.8225
```

### Finance / mensajería (`backend/finance`) — 6/6 ✔

```
✔ canonical and immutable intent exclude authorization renewal metadata (1.3637ms)
✔ authorization signature, expiration and exact fields enforced (16.9109ms)
✔ encrypted messages authenticate routing and reject unauthorized sender (5.3453ms)
✔ bus refuses plaintext AMQP and provides lifecycle (1.1761ms)
✔ enqueue persists envelope and reply preserves correlation (0.303ms)
✔ delivery commits handler and inbox before ack; duplicate skips handler (35.0459ms)
ℹ tests 6
ℹ suites 0
ℹ pass 6
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 175.8896
```

### Wallet Web (`wallet-web`) — 8/8 ✔

```
✔ renovación concurrente usa una sola rotación y repite con token nuevo (45.4379ms)
✔ cerrar sesión impide que una respuesta tardía vuelva a autenticar (0.7166ms)
✔ compra incierta conserva clave y cuerpo tras recargar y separa propietarios (1.4907ms)
✔ no se envía una compra si no puede persistirse y se validan cantidades (0.2719ms)
✔ emisión repite exactamente la clave proporcionada, sin reintentar errores 503 (0.8895ms)
✔ proxy restringido: HTTPS verificado, credenciales mínimas, CSP y rechazo de origen/ruta (76.1998ms)
✔ Escape cancela una nueva selección después de una confirmación anterior (46.2031ms)
✔ sesión rechazada al actualizar después de comprar vuelve al acceso (5.2286ms)
ℹ tests 8
ℹ suites 0
ℹ pass 8
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 207.6629
```

### Total

| Servicio | Pruebas | Pass | Fail |
|---|---|---|---|
| Identidad | 8 | 8 | 0 |
| Banco | 5 | 5 | 0 |
| Tienda | 16 | 16 | 0 |
| Pagos | 4 | 4 | 0 |
| Gateway | 7 | 7 | 0 |
| Finance (mensajería) | 6 | 6 | 0 |
| Wallet Web | 8 | 8 | 0 |
| **Total** | **54** | **54** | **0** |

No hubo ningún caso fallido que reportar ni que "arreglar para que pasara".

---

## 2. Endpoints reales del Gateway, ejecutados contra el backend en ejecución

Rutas confirmadas leyendo el código fuente (no inventadas) en:
`backend/gateway/src/{health,auth,bank,orders,payments,products}.controller.ts`. Son 21 endpoints.
Todas las rutas (salvo `/health` y `/products*`) exigen `Authorization: Bearer <accessToken>`
vigente, verificado por el Gateway contra Identidad en cada llamada, y devuelven
`Cache-Control: no-store`.

Stack usado: `docker compose up -d mysql rabbitmq identity store bank payments gateway`, todos
`healthy`. Cliente: script Node (`https.request`) con la CA de desarrollo
(`infra/tls/generated/ca.pem`), igual que usan `scripts/check-*.cjs` del propio repo.

> Los JWT y firmas RSA-PSS completas se truncan aquí por longitud (300–700 caracteres); el valor
> íntegro de cada uno está en `endpoints-y-CU-raw.json`, en la misma posición cronológica.

| # | Método | Ruta | Body enviado (resumen) | Status | Body de respuesta (resumen) |
|---|---|---|---|---|---|
| 1 | GET | `/health` | — | **200** | `{"status":"ok","service":"gateway"}` |
| 2 | POST | `/auth/register` | `{"name":"Evidencia Comprador A","email":"evidencia-a-…@example.com","password":"ClaveSegura12345"}` | **201** | `{"id":"c4421c1d-…","name":"Evidencia Comprador A","email":"evidencia-a-…@example.com","role":"buyer"}` |
| 3 | POST | `/auth/login` | `{"email":"evidencia-a-…@example.com","password":"ClaveSegura12345"}` | **200** | `{"accessToken":"eyJhbGci…(JWT RS256, truncado)","refreshToken":"a63c5958…","tokenType":"Bearer","expiresIn":900,"sessionExpiresAt":"2026-12-03T05:02:28.000Z"}` |
| 4 | GET | `/auth/me` | — (Bearer A) | **200** | `{"id":"c4421c1d-…","name":"Evidencia Comprador A","email":"evidencia-a-…","role":"buyer"}` |
| 5 | POST | `/auth/refresh` | `{"refreshToken":"<refresh anterior>"}` | **200** | nuevo par `{"accessToken":"…","refreshToken":"…","expiresIn":900,...}` (rotación: el refresh usado queda invalidado) |
| 6 | GET | `/products` | — | **200** | `{"items":[{"id":"1111…","name":"Teclado","priceCents":50000,"currency":"MXN","stock":9}, {"...Mouse...","priceCents":20000,...}, {"...Audífonos...","priceCents":35000,...}],"limit":20,"offset":0}` |
| 7 | GET | `/products/:id` | — | **200** | `{"id":"11111111-…","name":"Teclado","description":"Teclado de ejemplo para la tienda ficticia","priceCents":50000,"currency":"MXN","stock":9}` |
| 8 | GET | `/bank/account` | — (Bearer A) | **200** | `{"balanceCents":200000,"currency":"MXN"}` (los $2000 ficticios ya habían sido otorgados en una corrida previa; por eso no aparece el salto de 0→200000 en esta corrida puntual) |
| 9 | POST | `/bank/tickets` | `{"items":[{"valueCents":50000,"quantity":1}]}` + header `Idempotency-Key` | **201** | `{"tickets":[{"payload":{"version":1,"id":"1dbd180e-…","issuer":"comercio-bank","ownerId":"c4421c1d-…","valueCents":50000,"currency":"MXN","issuedAt":"2026-11-26T05:04:5x","expiresAt":"2026-12-26T…","kid":"bank-tickets-v1"},"signature":"T9ELT2…(RSA-PSS SHA256, truncada)"}],"balanceCents":150000,"currency":"MXN"}` |
| 10 | GET | `/bank/tickets?limit=10&offset=0` | — (Bearer A) | **200** | `{"items":[{"ticket":{"payload":{...,"id":"1dbd180e-…"},"signature":"…"},"status":"AVAILABLE"}],"limit":10,"offset":0}` |
| 11 | GET | `/bank/tickets/:id` | — (Bearer A, dueño) | **200** | `{"ticket":{"payload":{...},"signature":"…"},"status":"AVAILABLE"}` |
| 11b | GET | `/bank/tickets/:id` | — (Bearer **B**, no dueño, mismo id) | **404** | `{"message":"Ticket no encontrado","error":"Not Found","statusCode":404}` |
| 12 | POST | `/orders` | `{"items":[{"productId":"11111111-…","quantity":1}]}` + `Idempotency-Key` | **201** | `{"id":"a46b0dca-…","status":"RESERVED","totalCents":50000,"currency":"MXN","createdAt":"…","expiresAt":"+240s","items":[{"productId":"11111111-…","name":"Teclado","quantity":1,"unitPriceCents":50000,"lineTotalCents":50000}]}` |
| 13 | GET | `/orders` | — (Bearer A) | **200** | `{"items":[{"id":"a46b0dca-…","status":"RESERVED","totalCents":50000,...}],"limit":20,"offset":0}` |
| 14 | GET | `/orders/:id` | — (Bearer A) | **200** | igual al objeto anterior, con `items` detallados |
| 15 | POST | `/auth/payment-authorization` | `{"orderId":"a46b0dca-…","paymentId":"<uuid>","ticketIds":["1dbd180e-…"],"password":"contraseña-incorrecta"}` | **401** | `{"statusCode":401,"message":"Credenciales o sesión inválidas"}` |
| 15b | POST | `/auth/payment-authorization` | mismo cuerpo con `password` correcta | **200** | `{"payload":{"version":1,"issuer":"identity","audience":"bank","paymentId":"484b6c31-…","orderId":"a46b0dca-…","ownerId":"c4421c1d-…","merchant":"comercio","currency":"MXN","totalCents":50000,"ticketIds":["1dbd180e-…"],"issuedAt":…,"expiresAt":…,"jti":"…"},"signature":"c5fDGL…(RSA-PSS, truncada)","kid":"identity-authorization-v1"}` |
| 16 | POST | `/payments` | `{"authorization": <objeto anterior>}` | **202** | `{"id":"484b6c31-…","orderId":"a46b0dca-…","status":"ADMITTING","cancelRequested":false,"totalCents":50000,"currency":"MXN","createdAt":"…"}` |
| 17 | GET | `/payments/:id` | — (Bearer A), consultado dos veces (polling) | **200** → **200** | 1ª lectura: `"status":"ADMITTING"`; 2ª lectura (~1.5s después): `"status":"SUCCEEDED"` |
| 18 | GET | `/payments/by-order/:orderId` | — (Bearer A) | **200** | `{"id":"484b6c31-…","orderId":"a46b0dca-…","status":"SUCCEEDED",...}` |
| 16b | POST | `/payments` | mismo `authorization` reenviado (reintento) | **200** | mismo pago, `"status":"SUCCEEDED"` — no se duplica el cobro |
| 17b | GET | `/payments/:id` | — (Bearer **B**, no dueño) | **404** | `{"message":"Pago no encontrado","error":"Not Found","statusCode":404}` |
| 19 | POST | `/payments/:id/cancel` | — (Bearer A), pago ya SUCCEEDED | **409** | `{"message":"El pago ya está confirmando la compra","error":"Conflict","statusCode":409}` |
| 20 | POST | `/orders/:id/cancel` | — (Bearer A), sobre una reserva vigente | **200** | `{"id":"ae457fb6-…","status":"CANCELLED",...}` |
| 21 | POST | `/auth/logout` | `{"refreshToken":"<refresh vigente>"}` ×2 (comprador A y B) | **204** | sin cuerpo |
| — | GET | `/auth/me` | — (Bearer A, token de una sesión ya cerrada por logout) | **401** | `{"statusCode":401,"message":"Credenciales o sesión inválidas"}` |

Los 21 endpoints reales del Gateway quedaron ejercitados al menos una vez contra el backend vivo,
con resultado coherente con el contrato documentado en `docs/PAGOS.md` e `docs/IDENTIDAD.md`.

---

## 3. Casos de uso CU01–CU05, de punta a punta contra el backend real

Definición de los casos de uso (proporcionada por el autor del proyecto, no está en el repositorio
como documento formal):

- **CU01** — Emisión de ticket electrónico: el usuario pide al Banco comprar/emitir un ticket de
  valor fijo; el Banco lo cifra y lo firma digitalmente, y se lo entrega a la Wallet.
- **CU02** — Consulta de tickets en la Wallet: el usuario entra a su Wallet y ve sus tickets
  vigentes (verificando que estén bien firmados/no corruptos).
- **CU03** — Pago con ticket en la Tienda: el usuario presenta un ticket desde la Wallet en la
  Tienda; la Tienda lo recibe y pide al Banco validar la firma/autenticidad antes de aceptar el pago.
- **CU04** — Validación y redención del ticket (anti doble gasto): el Banco verifica la firma y el
  hash del ticket, confirma que no se haya usado antes, lo marca como "usado" y responde a la
  Tienda si es válido o no.
- **CU05** — Rechazo de ticket inválido/alterado: alguien intenta usar un ticket corrupto, ya
  usado, o con firma inválida, y el sistema debe detectarlo y rechazarlo (caso de prueba de
  seguridad).

**Nota de arquitectura real** (importante para leer correctamente la evidencia): en esta
implementación el flujo pasa siempre por el **Gateway**, que habla con **Identidad** (sesión y
autorización de pago firmada), y la comunicación Tienda↔Banco↔Pagos para el canje real de tickets
ocurre por **RabbitMQ** (AMQPS, mensajes cifrados y firmados), no por una llamada HTTP directa
Tienda→Banco. Identidad firma la autorización de pago basándose en el monto y dueño que le reporta
la **Tienda** (vía bus), pero **no conoce los tickets del Banco** en ese paso — la existencia,
propiedad, vigencia y estado "usado" de cada ticket se valida dentro del Banco en el momento del
canje. Esto se ve directamente en la evidencia de CU05c más abajo.

### CU01 — Emisión de ticket electrónico

```
POST /bank/tickets   (Bearer comprador A)
Idempotency-Key: dcd25aa8-...
Body: {"items":[{"valueCents":50000,"quantity":1}]}

→ 201
{
  "tickets": [{
    "payload": {
      "version": 1, "id": "1dbd180e-d195-4476-900b-03420231e37d",
      "issuer": "comercio-bank", "ownerId": "c4421c1d-d787-4cf3-97cf-c4a5258224fe",
      "valueCents": 50000, "currency": "MXN",
      "issuedAt": "2026-11-26T05:04:5x.xxxZ", "expiresAt": "2026-12-26T05:04:5x.xxxZ",
      "kid": "bank-tickets-v1"
    },
    "signature": "T9ELT2PKGtUT6k8yT37yx8ia3LgwQDdOSrgy1L8_mV4qwD4lptG3VbW...(RSA-PSS SHA256, 3072 bits)"
  }],
  "balanceCents": 150000,
  "currency": "MXN"
}
```

El Banco descuenta el saldo del comprador (de $2000.00 a $1500.00 ficticios) y entrega el ticket
firmado con su clave privada (`kid: bank-tickets-v1`). Evidencia completa (payload + firma íntegra)
en `endpoints-y-CU-raw.json`, entrada "CU01".

### CU02 — Consulta de tickets en la Wallet

```
GET /bank/tickets?limit=10&offset=0   (Bearer comprador A)
→ 200
{"items":[{"ticket":{"payload":{"id":"1dbd180e-...", ...},"signature":"..."},"status":"AVAILABLE"}],
 "limit":10,"offset":0}

GET /bank/tickets/1dbd180e-d195-4476-900b-03420231e37d   (Bearer comprador A, dueño)
→ 200  {"ticket":{"payload":{...},"signature":"..."},"status":"AVAILABLE"}

GET /bank/tickets/1dbd180e-d195-4476-900b-03420231e37d   (Bearer comprador B, NO dueño)
→ 404  {"message":"Ticket no encontrado","error":"Not Found","statusCode":404}
```

La Wallet (y el Gateway, que es por donde tiene que pasar) ve el ticket con su firma y estado
`AVAILABLE`. Un comprador distinto no puede ver ni el estado ni el payload de un ticket que no es
suyo: el Banco responde 404 en vez de filtrar el dato.

### CU03 — Pago con ticket en la Tienda (autorización + envío a Pagos)

Paso 1 — reservar en la Tienda:

```
POST /orders   (Bearer comprador A)
Body: {"items":[{"productId":"11111111-1111-4111-8111-111111111111","quantity":1}]}
→ 201  {"id":"a46b0dca-8611-46ac-998b-b4a47599796c","status":"RESERVED","totalCents":50000,...}
```

Paso 2 — Identidad reautentica y firma la autorización de pago (primero con contraseña incorrecta,
para evidenciar que sí se exige reautenticación, y luego con la correcta):

```
POST /auth/payment-authorization   (Bearer comprador A)
Body: {"orderId":"a46b0dca-...","paymentId":"484b6c31-...","ticketIds":["1dbd180e-..."],
       "password":"contraseña-incorrecta"}
→ 401  {"statusCode":401,"message":"Credenciales o sesión inválidas"}

POST /auth/payment-authorization   (Bearer comprador A)
Body: {"orderId":"a46b0dca-...","paymentId":"484b6c31-...","ticketIds":["1dbd180e-..."],
       "password":"ClaveSegura12345"}
→ 200
{
  "payload": {
    "version":1,"issuer":"identity","audience":"bank",
    "paymentId":"484b6c31-fe54-4625-bdb9-ae0f31e287c2",
    "orderId":"a46b0dca-8611-46ac-998b-b4a47599796c",
    "ownerId":"c4421c1d-d787-4cf3-97cf-c4a5258224fe",
    "merchant":"comercio","currency":"MXN","totalCents":50000,
    "ticketIds":["1dbd180e-d195-4476-900b-03420231e37d"],
    "issuedAt":1795670698xxx,"expiresAt":1795670818xxx,"jti":"..."
  },
  "signature":"c5fDGLo4PZybkRURDIRnsHRm...(RSA-PSS SHA256, firmada por Identidad)",
  "kid":"identity-authorization-v1"
}
```

Paso 3 — la Tienda/Gateway envía esa autorización a Pagos, que la encola hacia el Banco por RabbitMQ:

```
POST /payments   (Bearer comprador A)
Body: {"authorization": <objeto firmado del paso anterior>}
→ 202  {"id":"484b6c31-...","orderId":"a46b0dca-...","status":"ADMITTING","totalCents":50000,...}
```

`202 ADMITTING` = aceptado para procesar, todavía no cobrado — exactamente lo que dice el contrato
en `docs/PAGOS.md`.

### CU04 — Validación y redención del ticket (anti doble gasto) + confirmación

Consultando el estado del pago (polling real, dos lecturas con ~1.5s de diferencia):

```
GET /payments/484b6c31-...   (Bearer comprador A)
→ 200  {"status":"ADMITTING", ...}        (primera lectura, el Banco aún está validando)
GET /payments/484b6c31-...   (Bearer comprador A)
→ 200  {"status":"SUCCEEDED", ...}        (segunda lectura: el Banco validó firma, hash,
                                            propietario y que el ticket no estaba usado;
                                            lo marcó "usado" y confirmó la venta)
```

La reserva pasa a pagada:

```
GET /orders/a46b0dca-...   (Bearer comprador A)
→ 200  {"id":"a46b0dca-...","status":"PAID", ...}
```

Idempotencia — reenviar la misma autorización no duplica el cobro:

```
POST /payments   (mismo "authorization" de antes)
→ 200  {"id":"484b6c31-...","status":"SUCCEEDED", ...}   (mismo pago, no uno nuevo)
```

Aislamiento entre compradores — el comprador B no puede ver el pago de A:

```
GET /payments/484b6c31-...   (Bearer comprador B)
→ 404  {"message":"Pago no encontrado","error":"Not Found","statusCode":404}
```

Inmutabilidad del estado terminal — cancelar un pago ya confirmado no se acepta como si fuera una
devolución:

```
POST /payments/484b6c31-.../cancel   (Bearer comprador A)
→ 409  {"message":"El pago ya está confirmando la compra","error":"Conflict","statusCode":409}
```

### CU05 — Rechazo de ticket inválido/alterado (tres variantes probadas)

**(a) Doble gasto real — el mismo ticket ya canjeado, usado en una segunda compra:**

```
POST /orders   (Bearer comprador A)                 → 201  nueva reserva, $500.00
POST /auth/payment-authorization  (mismo ticketIds=["1dbd180e-..."], ya gastado)
→ 200  (Identidad firma igual; no sabe que el ticket ya se usó — esa validación es del Banco)
POST /payments   (con esa autorización)
→ 202  {"status":"ADMITTING", ...}
GET /payments/:id (polling)
→ 200  {"status":"ADMITTING", ...}
→ 200  {"status":"REJECTED", ...}        ← el Banco detectó que el ticket ya estaba canjeado
GET /orders/:id (la reserva de esta segunda compra)
→ 200  {"status":"CANCELLED", ...}       ← la reserva se libera automáticamente al ser rechazada
```

**(b) Ticket con UUID válido pero que nunca fue emitido por el Banco (ticket "inexistente"):**

```
POST /orders   → 201  reserva nueva, $500.00
POST /auth/payment-authorization  (ticketIds:["<uuid aleatorio, nunca emitido>"])
→ 200   ← Identidad SÍ firma la autorización (no valida tickets contra el Banco en este paso;
          solo valida sesión, contraseña, y que el pedido exista y sea del comprador)
POST /payments   (con esa autorización)
→ 202  {"status":"ADMITTING", ...}
GET /payments/:id (polling)
→ 200  {"status":"REJECTED", ...}        ← el Banco, al intentar canjear, no encuentra ese ticket
                                            y rechaza la redención
GET /orders/:id
→ 200  {"status":"CANCELLED", ...}
```

Este caso es la evidencia más clara de **dónde** vive realmente el control de seguridad: no en la
firma de la autorización (eso solo certifica "este comprador, este pedido, este monto"), sino en el
canje dentro del Banco, que es quien conoce sus propios tickets emitidos.

**(c) Ticket con formato corrupto (no es un UUID) — rechazado de inmediato, sin llegar al Banco:**

```
POST /orders   → 201  reserva nueva
POST /auth/payment-authorization   Body: {...,"ticketIds":["ticket-corrupto-no-es-uuid"],...}
→ 400  {"statusCode":400,"message":"Solicitud rechazada"}
```

La validación de formato en Identidad (`backend/identity/src/payment-authorization.ts`) rechaza el
cuerpo antes de reautenticar o consultar nada: ni siquiera se firma una autorización para ese
ticket corrupto, así que nunca llega al Banco.

### Resumen CU01–CU05

| Caso de uso | Resultado observado | Evidencia |
|---|---|---|
| CU01 Emisión | `201`, ticket firmado RSA-PSS, saldo descontado | sección CU01 |
| CU02 Consulta en Wallet | `200` con firma y estado `AVAILABLE`; ajeno → `404` | sección CU02 |
| CU03 Pago con ticket | reserva `201` → autorización `401`/`200` → pago `202 ADMITTING` | sección CU03 |
| CU04 Validación/redención | `ADMITTING`→`SUCCEEDED`, orden `PAID`, reintento idempotente `200`, ajeno `404`, cancelar confirmado `409` | sección CU04 |
| CU05 Rechazo de ticket inválido | doble gasto → `REJECTED` + orden `CANCELLED`; ticket inexistente → `REJECTED` + `CANCELLED`; formato corrupto → `400` sin llegar al Banco | sección CU05 (a)(b)(c) |

---

## Cómo se obtuvo esta evidencia (reproducibilidad)

1. Backend completo levantado con `docker compose up -d --wait mysql rabbitmq identity store bank
   payments gateway` (todas las migraciones ya aplicadas previamente).
2. `npm install && npm test` dentro de cada paquete en `backend/*` y `wallet-web/`.
3. Script Node ad-hoc (`https.request` + CA de desarrollo) que ejecuta la secuencia real de
   llamadas documentada arriba contra `https://127.0.0.1:18443`, registrando cada petición y
   respuesta exactas en `endpoints-y-CU-raw.json`.
4. Un primer intento de la sección 3 usó tickets cuyo valor no coincidía exactamente con el total
   del pedido (`$200.00` de tickets contra un pedido de `$500.00`): el Banco, correctamente, rechazó
   el pago (`REJECTED`). Eso no era un bug del backend sino un error de mi guion de pruebas; se
   corrigió emitiendo un ticket de `$500.00` exacto y se volvió a ejecutar todo desde cero (reinicio
   del contenedor `gateway` para limpiar el limitador de intentos en memoria antes de repetir la
   corrida). El resultado final documentado arriba es el de esa corrida corregida.
