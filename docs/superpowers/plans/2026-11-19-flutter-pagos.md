# Flutter Pagos Implementation Plan

> **For agentic workers:** superpowers:executing-plans, ejecución inline y revisión independiente final.

**Goal:** Completar compra ficticia con tickets desde Flutter.
**Architecture:** Métodos autenticados ShopApi + PaymentFlow con intentos por usuario/pedido + PaymentScreen y consulta manual de UUID.
**Tech Stack:** Flutter/Dart, API HTTPS actual, sin dependencias adicionales.
**Spec:** ../specs/2026-11-19-flutter-pagos-design.md

## Global Constraints
Máximo 20 tickets, suma exacta en centavos. No guardar contraseña. Misma intención en reintentos. No tratar timeout como rechazo. Mantener backend sin cambios.

## Review Focus
POST confirmado sin respuesta; 404 antes de reintento; autorización vencida; cambio de usuario con petición pendiente; polling al cerrar pantalla.

## Tareas
- [x] Crear pruebas de coordinación y UI antes de implementar. Intento de ejecución bloqueado por SDK, no se observó RED de comportamiento.
- [x] Extender api.dart: tickets paginados, autorización sin reintentar contraseña incorrecta, crear/consultar pago.
- [x] Crear payments.dart: PaymentAttempt, PaymentFlow, selección válida y recuperación con mismo UUID.
- [x] Crear payment_screen.dart: lista/paginación, contraseña, estado/consulta, timer limitado; integrar order_screen.dart.
- [ ] Ejecutar format/analyze/test si SDK disponible; registrar bloqueos y pedir evidencia al usuario si necesario.
- [x] Revisión final independiente: límite de consultas al volver del fondo y pump de prueba de contraseña corregidos. Guía PAGOS-FLUTTER.md escrita. Pruebas pendientes del usuario por SDK.

Ruling: autorización existente cubre implementación y decisiones rutinarias; checkout actual conserva trabajo previo, sin commits globales. Reservas: usuario confirmó 21 pruebas aprobadas antes de esta etapa.
