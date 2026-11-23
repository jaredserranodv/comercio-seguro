# Pagos con tickets desde Flutter

Etapa implementada: desde un pedido reservado se abre **Pagar con tickets**, se seleccionan tickets propios disponibles, se confirma contraseña y se consulta el resultado del microservicio de Pagos. El backend conserva sus validaciones y comunicación financiera con RabbitMQ.

## Verificar y ejecutar

Desde `C:\Users\Tomyc\Documents\Codex\2026-11-10\empo\comercio-seguro`:

```powershell
docker compose up -d mysql rabbitmq identity store bank payments gateway
cd mobile
dart format lib test
flutter analyze
flutter test
```

Con Motorola conectado por USB:

```powershell
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" -s ZY22JN2LGC reverse tcp:18443 tcp:18443
flutter run -d ZY22JN2LGC --dart-define=API_BASE_URL=https://localhost:18443
```

Con emulador, usar su identificador (por ejemplo `emulator-5554`) en ambos comandos. Detener la ejecución anterior y arrancar nuevamente, no depender de hot reload para renovar el estado de sesión.

## Recorrido manual

1. En Wallet Web adquirir tickets cuya suma cubra exactamente el producto que se desea comprar. No se admite cambio ni consumo parcial. Usar la misma cuenta en Flutter.
2. Abrir el producto en Flutter, reservar cantidad y pulsar **Pagar con tickets**.
3. Seleccionar tickets hasta cubrir el total. El botón requiere suma exacta, selección no vacía y contraseña. Máximo 20 tickets.
4. Confirmar contraseña. El servidor revalida pedido y tickets; Identidad obtiene el monto del pedido y firma la autorización. Flutter no envía un monto financiero elegido por el comprador.
5. Ver estado de procesamiento. Sólo **Compra confirmada** (`SUCCEEDED`) significa éxito. Regresar al detalle debe actualizar el pedido a Pagado.
6. Revisar Wallet Web: los tickets utilizados deben aparecer canjeados. El saldo se descontó al adquirirlos, no se vuelve a descontar al canjearlos.
7. Conservar el UUID de pago mostrado. En **Pedidos de esta sesión → Consultar pago por identificador** se puede consultar después de reiniciar, usando la misma cuenta.

## Fallos y reintentos

- Una contraseña incorrecta no se reenvía automáticamente ni provoca una renovación duplicada. Corregirla y confirmar nuevamente la misma selección.
- Si se pierde la respuesta de creación, **Consultar / reintentar el mismo pago** hace GET del mismo UUID. Sólo ante 404 permite reenviar la misma autorización. No inventa otra operación.
- Si la autorización ya venció y el servidor no creó el pago, se permite confirmar nuevamente con contraseña, manteniendo UUID y tickets.
- El sondeo se limita a 20 consultas automáticas por apertura, sin solapamiento dentro de la pantalla; se detiene al salir, ir al fondo, recibir error o alcanzar resultado terminal. Al volver del fondo comparte el mismo presupuesto. Después queda la consulta manual.
- Un timeout no cambia el estado a rechazado ni cancela reservas. Cuando el pago fue enviado se oculta la cancelación directa de reserva. La cancelación del flujo financiero no se añade en esta etapa.
- `COMPENSATED` significa dinero devuelto al saldo del Banco; no vuelve a hacer disponibles los tickets canjeados.

## Persistencia y seguridad

Tokens e intentos completos permanecen en memoria, separados por comprador/pedido. No se guardan contraseñas ni se escribe la autorización en almacenamiento persistente. La contraseña del formulario se limpia al enviar. Se revalidan tickets y pedido antes de solicitar autorización; el backend sigue siendo autoridad para firma, saldo, propietario, importe, vigencia y canje atómico.

Cerrar el proceso pierde las autorizaciones locales, pero **Mis pedidos** recupera del servidor los pedidos y sus pagos aceptados. Ya no es necesario copiar el UUID para encontrar un pago. La recuperación sólo consulta y nunca reenvía una intención perdida. Ver [Historial](HISTORIAL.md). El backend admite un solo pago por pedido.

## Archivos y evidencia

Actualización 21/11/2026: corregida la simulación del ciclo de vida en
`payment_screen_test.dart`: resumed → inactive → hidden → paused → hidden →
inactive → resumed. Se mantiene la expectativa de exactamente 20 consultas.
Verificado por el agente: las 3 pruebas de esta pantalla pasan y `flutter analyze`
termina sin incidencias. La suite completa obtuvo 30 aprobadas y dos pruebas sin
terminar en `health_client_test.dart` («falla sin red disponible» y la siguiente
«no admite HTTP sin cifrado»); el mismo bloqueo se reprodujo al ejecutar ese
archivo por separado. No se declara la suite completa aprobada en esta sesión.
La limitación histórica del SDK descrita abajo se superó para estas ejecuciones
con acceso a la caché, sockets locales y supresión de telemetría en el comando.

- `mobile/lib/payments.dart`: coordinación, validación, UUID estable, aislamiento y reintentos.
- `mobile/lib/payment_screen.dart`: selección, contraseña, seguimiento y consulta por UUID.
- `mobile/lib/api.dart`: endpoints autenticados de Banco/Identidad/Pagos.
- `mobile/lib/order_screen.dart`: entrada al pago y actualización del pedido al regresar.
- Pruebas nuevas: `payments_test.dart`, `payment_screen_test.dart`, `payment_auth_test.dart`.

El usuario confirmó 21 pruebas aprobadas en la etapa anterior de reservas. Para esta etapa se añadieron 11 pruebas: respuesta perdida, 404 y reenvío, renovación de autorización, doble confirmación, selección inválida, contraseña, aislamiento, consulta manual, límites de sondeo y desmontaje de pantalla.

**Pendiente ejecutar format/analyze/test de esta etapa**: en la sesión del agente el SDK devuelve `Platform.resolvedExecutable` nulo y falla al cargar `flutter_tools.snapshot`. No se afirma compilación ni pruebas aprobadas sin la salida del usuario. Revisión independiente realizada; corregidos límite de sondeo al volver del fondo y sincronización de una prueba de interfaz. La revisión visual y el pago real de desarrollo quedan pendientes del recorrido anterior.
