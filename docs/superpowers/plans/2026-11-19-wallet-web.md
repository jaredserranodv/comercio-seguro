# Wallet Web Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans. Implement inline and obtain a final independent review.

**Goal:** Compradores consultan saldo y adquieren tickets desde una web local.
**Architecture:** Servidor HTTPS estático y proxy limitado al Gateway; cliente con tokens en memoria.
**Tech Stack:** Node.js 24, HTML, CSS, módulos JavaScript, node:test, Docker Compose.
**Spec:** ../specs/2026-11-19-wallet-web-design.md

## Global Constraints
Dinero ficticio MXN; máximo 20 tickets por emisión; denominaciones 5000/10000/20000/50000 centavos. No modificar microservicios. TLS verificado. No almacenar tokens persistentemente.

## Review Focus
Renovación simultánea no reutiliza refresh token; logout vence respuestas tardías; pérdida de respuesta conserva UUID; recarga recupera emisión del mismo propietario; proxy no permite destinos arbitrarios ni rutas financieras ajenas.

### Task 1: Servidor y cliente
- [x] Crear pruebas `wallet-web/test/server.test.mjs` y `client.test.mjs`, comprobar fallo inicial.
- [x] Implementar `server.mjs`: `createHandler({upstream,ca,origin,publicDir})`, proxy HTTPS acotado; arranque configurable en `main.mjs`.
- [x] Implementar `public/client.mjs`: `WalletClient`, renovación única, sesión en memoria y `PendingPurchase` persistida sin credenciales.
- [x] Ejecutar `node --test` y comprobar todos los casos.

### Task 2: Interfaz y despliegue
- [x] Crear `public/index.html`, `style.css`, `app.mjs`: acceso, cuenta, emisión confirmada, recuperación, listado paginado.
- [x] Añadir Dockerfile y servicio wallet-web a compose.override.yaml, sin modificar backend.
- [x] Añadir docs/WALLET-WEB.md con arranque, certificados y límites.
- [x] Ejecutar pruebas y validar Compose sin imprimir configuración sensible. Revisión visual bloqueada por las herramientas; pendiente comprobación manual documentada.
- [x] Revisión independiente final, corregir defectos importantes y registrar evidencia: 8 pruebas aprobadas, incluidas dos regresiones que fallaron antes de corregirlas.

Ruling: se conserva el checkout existente con el trabajo previo no confirmado; no crear commits que incluyan modificaciones anteriores. La autorización existente cubre implementación y elecciones técnicas rutinarias.
