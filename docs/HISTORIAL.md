# Historial de pedidos y recuperación de pagos

Desde el catálogo, abrir **Mis pedidos**. Se consultan los pedidos de la cuenta en páginas de 20, ordenados por fecha e identificador descendentes. Al abrir uno, se consulta su detalle y el pago asociado. Después de cerrar y volver a abrir la aplicación, iniciar sesión con la misma cuenta permite recuperar estos datos del servidor.

## Despliegue local

Desde la carpeta `comercio-seguro`:

```powershell
docker compose up -d --build store payments gateway
```

No hay migraciones nuevas. Reiniciar Flutter desde `mobile` después de actualizar el backend. Para el Motorola conectado por USB:

```powershell
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" -s ZY22JN2LGC reverse tcp:18443 tcp:18443
flutter run -d ZY22JN2LGC --dart-define=API_BASE_URL=https://localhost:18443
```

## Comportamiento y seguridad

- `GET /orders?limit=20&offset=0`: propietario derivado del JWT, sesión validada por Gateway, límite 1–50 y offset 0–10000. No devuelve items; el detalle se consulta al abrir.
- `GET /payments/by-order/:orderId`: vista pública del pago propio; 404 tanto para ausencia como para pedido ajeno.
- Recuperar un pago sólo consulta. No reconstruye autorizaciones ni envía cargos. Los errores de red bloquean una nueva intención en lugar de interpretarse como ausencia de pago.
- Tokens y autorizaciones permanecen en memoria. Una intención nunca aceptada por el servidor no forma parte del historial persistente.
- La lista muestra el estado almacenado; el trabajador de vencimientos y la consulta de detalle actualizan reservas vencidas. Si aparecen pedidos nuevos durante la paginación, actualizar vuelve a la primera página.

## Comprobación manual

Verificación local: Tienda 16/16, Pagos 4/4, Gateway 7/7 y flujos Gateway 2/2; Flutter pedidos/pagos/historial 18/18, analyze sin incidencias. La suite completa Flutter alcanzó 35 aprobadas y dos pruebas anteriores de conexión sin completar en esta sesión. Ejecutar `flutter test` en el equipo para cerrar esa comprobación.

1. Crear un pedido y realizar una compra de prueba.
2. Cerrar por completo Flutter, abrirlo e iniciar sesión con la misma cuenta.
3. Abrir Mis pedidos y verificar detalle, importe y resultado del pago sin volver a confirmar una compra.
4. Iniciar sesión con otra cuenta y comprobar que no aparece el pedido anterior.

La revisión de código no encontró fallos accionables de seguridad o reenvío financiero. Las pruebas de integración SQL nuevas requieren ejecutar en el equipo con Docker:

```powershell
docker compose -f compose.store-test.yaml up --build --abort-on-container-exit --exit-code-from test
docker compose -f compose.finance-test.yaml up --build --abort-on-container-exit --exit-code-from test
```

Usan los proyectos de pruebas separados. No borrar volúmenes de desarrollo. La sesión del agente no pudo acceder a Docker; el recorrido visual y estas dos comprobaciones reales siguen pendientes.
