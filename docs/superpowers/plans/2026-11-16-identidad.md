# Implementación de Identidad

> **For agentic workers:** usar superpowers:executing-plans; ejecutar aquí con pruebas antes de implementación y revisión final.

**Goal:** registro y sesiones revocables detrás del gateway, comprobables sin Android.
**Architecture:** NestJS identidad, MySQL separado, gateway con proxy explícito HTTPS/mTLS.
**Tech Stack:** TypeScript, NestJS, mysql2, argon2, jose, node:test, Docker Compose.
**Spec:** ../specs/2026-11-16-identidad-design.md (aprobado).

## Restricciones
Acceso 900 segundos; sesión absoluta 604800 segundos. Solo buyer en registro.
No contraseñas/tokens en logs. Conservar volúmenes y certificados existentes.
No publicar Identidad ni MySQL. Ejecutar en repositorio actual, rama codex existente.

## Enfoque de revisión
Rotación concurrente revoca sesión al reutilizar; error SQL no permite acceso;
headers externos no alteran rol/IP; respuestas internas acotadas; expiración de
sesión limita exp del JWT. Pruebas asignadas a tareas 1–3.

## Tarea 1: credenciales y contratos
Archivos backend/identity/src/{validation,passwords,tokens}.ts y test/security.test.ts.
Interfaces validate(action,body), Passwords.hash/verify, Tokens.issue/verify.
- [ ] Escribir pruebas de normalización, rol rechazado, Argon2id, JWT manipulado,
  emisor/audiencia/algoritmo, límite de expiración; observar fallo.
- [ ] Implementar bibliotecas con parámetros del diseño.
- [ ] npm test: pruebas de seguridad pasan.

## Tarea 2: persistencia y sesiones
Archivos migrations/001_identity.sql, src/{store,auth,app,main,migrate}.ts,
test/auth.test.ts, test/mysql.integration.ts.
Interfaces Store createUser/findUser/createSession/rotate/revoke/active;
Auth register/login/refresh/logout/me. Rotación devuelve resultado tipado sin
lanzar dentro de la transacción cuando es necesario confirmar revocación.
- [ ] Pruebas previas de ciclo, duplicados, expiración y reutilización.
- [ ] Implementar transacciones con bloqueo uniforme de sesión antes de token.
- [ ] Probar MySQL real separado: duplicados/concurrencia/permisos/persistencia;
  registrar bloqueo si no hay acceso al daemon. Nunca sustituir esta evidencia
  por repositorio de memoria.

## Tarea 3: gateway y transporte
Archivos gateway/src/{auth.controller,identity-client,rate-limit}.ts;
test/auth-proxy.test.ts. Reenvío por lista fija, mTLS y timeout 5 s sin reintentos.
- [ ] Pruebas previas de ruta, límites, errores, rechazo TLS.
- [ ] Implementar proxy, body 8 KiB, no-store y límites de memoria acotada.
- [ ] npm test en ambos servicios: todas las pruebas locales pasan.

## Tarea 4: operación y revisión
Archivos Dockerfile por servicio, compose.yaml, scripts/create-identity-keys.ps1,
docs/IDENTIDAD.md, compose.test.yaml y prueba integrada separada.
- [ ] Generar claves/certificados sin sobrescribir los actuales; validar mTLS.
- [ ] Validar compose --quiet, build y pruebas integradas cuando sea posible.
- [ ] Documentar migración explícita, arranque y flujo PowerShell.
- [ ] Revisión independiente final; corregir hallazgos importantes y registrar
  resultados ejecutados frente a pendientes. No declarar completa sin MySQL real.
