# Reservas desde Flutter

La aplicación permite abrir un producto, elegir de 1 a 10 unidades (limitado por stock mostrado) y reservar. El pedido devuelve importe y líneas del servidor. La pantalla muestra identificador, estado, tiempo estimado restante y cancelación con confirmación. Desde el icono de recibo del catálogo se abren pedidos conocidos por esta ejecución de la app.

## Probar

Con el backend habitual iniciado, desde `mobile`:

```powershell
dart format lib test
flutter analyze
flutter test
flutter run -d <identificador-del-dispositivo> --dart-define=API_BASE_URL=https://localhost:18443
```

Mantener la redirección adb del puerto 18443 ya utilizada. También funciona con el emulador configurado anteriormente. Hacer reinicio de la app, no sólo hot reload: ahora necesita conservar access token desde el inicio de sesión.

1. Ingresar, abrir producto disponible y elegir cantidad.
2. Reservar y revisar total y contador.
3. Volver al catálogo y abrir «Pedidos de esta sesión»; abrir el mismo pedido.
4. Cancelar, confirmar y comprobar estado Cancelado. Actualizar catálogo para comprobar disponibilidad.
5. Reservar y esperar cuatro minutos: consultar estado del servidor. El reloj local no cambia por sí solo el pedido a Vencido.
6. Ante fallo de red durante reserva, reintentar sin cambiar cantidad: conserva UUID y recupera la misma operación.

## Límites de esta etapa

- Un producto por pedido. Pago con tickets se conectará después.
- Pedidos conocidos y solicitudes pendientes sólo se guardan en memoria, separados por comprador. Se conservan al navegar y al volver a ingresar con esa cuenta mientras la app siga abierta. Al cerrarse el proceso se pierden referencias; no es un historial persistente.
- No cerrar la app ante una reserva incierta: resolver con reintento. Si se cerró, esperar el vencimiento de la reserva antes de repetir para evitar apartar existencias otra vez.
- El estado devuelto por el servidor prevalece sobre el contador. PAYMENT_PENDING no libera stock por tiempo local.
- Si la renovación no puede confirmarse, volver al catálogo, cerrar sesión y entrar; no reutilizar un refresh token de resultado incierto.

## Validación

Se añadieron pruebas en `orders_test.dart` y se preservan las suites existentes. Pendiente ejecución: Flutter no produjo salida en esta sesión; Dart directo falló con `Platform.resolvedExecutable` nulo y no pudo cargar flutter_tools.snapshot, incluso tras conceder acceso al SDK. Se solicitaron format/analyze/test al usuario. No se afirma que esta etapa compile o pase pruebas hasta obtener esos resultados.

Wallet Web: el usuario confirmó su funcionamiento y mostró saldo de $1,900 ficticios. Queda pendiente configurar confianza del certificado en el navegador, que muestra «No seguro».
