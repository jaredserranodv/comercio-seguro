# Banco simulado: saldo y tickets

Primera fase: cuenta con $2000 MXN ficticios una sola vez, emisión de tickets de $50/$100/$200/$500 y consulta privada. No recargas, transferencias ni canjes todavía. Pagos y RabbitMQ se conectarán en la fase de canje.

## Activar

Las claves ya se generaron en este equipo. En un clon nuevo, primero ejecutar `pwsh -NoProfile -File scripts/create-bank-keys.ps1`; se niega a sobrescribir claves existentes. No regenerarlas si hay tickets emitidos.

Desde comercio-seguro:

```powershell
docker compose build bank bank-migrate gateway
docker compose run --rm bank-migrate
docker compose up -d bank gateway
node scripts/check-bank.cjs
```

No elimina volúmenes ni datos. Requiere las bases/usuarios creados por setup original. La base bank usa su usuario propio. En phpMyAdmin puede consultarse con usuario bank y BANK_DB_PASSWORD de .env; no publicar esa contraseña.

## Rutas

Todas requieren Bearer y sesión vigente. Banco obtiene el comprador del JWT verificado, no de parámetros del cliente. La cuenta se crea al consultar saldo o emitir, dentro de una transacción, sin repetir el abono inicial.

| Método | Ruta | Resultado |
|---|---|---|
| GET | /bank/account | Saldo actual en centavos |
| POST | /bank/tickets | Emitir; requiere Idempotency-Key UUID |
| GET | /bank/tickets?limit=20&offset=0 | Tickets propios, máximo50 por página |
| GET | /bank/tickets/:id | Ticket propio y estado actual; ajeno404 |

```json
{"items":[{"valueCents":5000,"quantity":2},{"valueCents":20000,"quantity":1}]}
```

Máximo20 tickets por operación y sin repetir denominación. Descuenta $300 ficticios en el ejemplo. Primera emisión201, repetición200 con la respuesta original persistida; mismo identificador con otro contenido409. Un rechazo por saldo queda asociado a la clave; una intención distinta requiere otra clave. Un timeout requiere conservar la clave y repetir, porque el commit pudo terminar.

La respuesta de emisión muestra el saldo inmediatamente posterior a esa emisión. En un reintento histórico no representa el saldo actual: consultar /bank/account. El estado actual del ticket se consulta por GET, nunca se deduce de una respuesta de emisión anterior.

## Firma y vigencia

RSA-PSS3072 con SHA256 y sal32 usando node:crypto. Los nueve campos del payload se serializan en orden fijo con JSON UTF8. La firma base64url cubre versión, ID, emisor, propietario, valor, moneda, emisión, vencimiento e identificador de clave. Vigencia30 días exactos con hora MySQL. Cada ticket es personal; un ticket vencido no se devuelve automáticamente al saldo.

La firma prueba autenticidad e integridad, no disponibilidad. El futuro canje debe verificar también propietario, vigencia y estado persistido en una transacción. La clave privada de tickets solo se monta en Banco y es distinta de JWT y TLS; no se acepta una clave pública suministrada por el ticket.

## Persistencia y pruebas

accounts: saldo. ledger: abono inicial y débitos. tickets: payload firmado y estado. issuance_requests: idempotencia y respuesta. schema_migrations: versiones. El débito, movimiento, tickets y respuesta se confirman juntos; un error revierte la transacción.

```powershell
docker compose -f compose.bank-test.yaml up --build --abort-on-container-exit --exit-code-from test
```

Usa bank_test y volumen separado. Prueba crédito único concurrente, emisiones concurrentes sin sobregiro, reintentos, aislamiento y rollback por fallo de firma. La integración local HTTPS usa dobles de persistencia, no sustituye MySQL. check-bank.cjs crea dos cuentas ficticias, emite dos tickets y conserva esos datos como evidencia.
