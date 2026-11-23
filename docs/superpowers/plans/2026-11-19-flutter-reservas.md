# Flutter Reservas Implementation Plan

> **For agentic workers:** superpowers:executing-plans; ejecución inline con revisión final independiente.

**Goal:** Reserva y detalle de pedido desde Flutter.
**Architecture:** ShopApi HTTPS autenticado; componente de cantidad/reserva y pantalla de detalle, backend existente.
**Tech Stack:** Flutter/Dart, sin dependencias nuevas.
**Spec:** ../specs/2026-11-19-flutter-reservas-design.md

## Global Constraints
Dinero ficticio; 1..10 unidades por producto; precio y propietario sólo servidor. Reservas 4 minutos; contador local orientativo. Clave inmutable para reintentos. Sin cambios a backend ni persistencia de credenciales.

## Review Focus
Respuesta incierta; logout durante solicitud; renovación concurrente; estado PAYMENT_PENDING sin expiración local; widgets desmontados con timers activos.

## Tareas
- [x] Revisar contratos y crear pruebas de clave/cantidad y cancelación antes de implementar.
- [x] Extender api.dart con sesión autenticada, UUID y métodos reserve/order; ajustar override de prueba existente.
- [x] Crear order_screen.dart e integrar cantidad/reserva y pedidos de sesión en shop_app.dart.
- [ ] Ejecutar format/analyze/test: bloqueado por SDK del entorno, solicitado al usuario.
- [x] Incorporar revisión independiente: solicitudes en vuelo deduplicadas por comprador/producto, eliminación condicional de borrador y renovación reiniciada al cambiar sesión. Añadida prueba de concurrencia; ejecución pendiente por SDK.

Ruling: mantener checkout con trabajo previo sin commits para no incorporar cambios ajenos. El usuario autorizó la etapa; se aplican decisiones rutinarias sin otra ronda de aprobación.
