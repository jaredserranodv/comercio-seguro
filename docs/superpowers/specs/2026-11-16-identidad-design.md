# Identidad: cuentas y sesiones

Estado: diseño aprobado por el usuario; implementación en curso.

## Objetivo y alcance

Implementar el primer microservicio de negocio en NestJS/TypeScript y MySQL,
accesible a través del gateway HTTPS. Permitir registro, acceso, consulta del
usuario, renovación y cierre de sesión desde pruebas en computadora. Android
queda pendiente por decisión del usuario. No incluir pagos, autorización de
pagos, saldo, recuperación de contraseña, verificación de correo ni interfaz
de administración en esta fase. No afirmar que el correo pertenece a quien
se registra: todavía no habrá verificación por correo.

## Enfoques y decisiones

Se acordó acceso de 15 minutos y renovación rotativa/revocable con sesión de
hasta 7 días. Se descartó pedir credenciales cada 15 minutos por interrumpir
el uso de la app. Conservar NestJS, Argon2id y base independiente sigue los
entregables aprobados; no adoptar un proveedor externo de identidad.

Decisiones propuestas por el implementador: los 7 días son un límite absoluto
desde el inicio de sesión (renovar no extiende ese límite). Cada inicio crea
una sesión independiente; cerrar una sesión no cierra las otras. JWT de acceso
firmado con clave RSA propia de Identidad y algoritmo RS256 fijo; refresh token
opaco de 32 bytes aleatorios, del que solo se guarda SHA-256. No reutilizar
claves TLS ni claves futuras de tickets para firmar tokens.

## Contrato público

Todas las respuestas sensibles llevan Cache-Control: no-store. JSON, sin cookies
en esta fase; Authorization: Bearer para acceso. Fechas UTC del servidor.

| Ruta | Entrada | Resultado |
|---|---|---|
| POST /auth/register | name, email, password | 201 usuario público; no inicia sesión |
| POST /auth/login | email, password | 200 accessToken, refreshToken, tokenType Bearer, expiresIn, sessionExpiresAt |
| POST /auth/refresh | refreshToken | 200 tokens nuevos; invalida el refresh anterior |
| POST /auth/logout | refreshToken | 204 sin cuerpo; revoca la sesión correspondiente |
| GET /auth/me | Bearer accessToken | 200 id, name, email, role |

Registro público asigna siempre buyer. Rechazar campos desconocidos, incluyendo
role. Nombre 1–100 caracteres tras recortar espacios; correo ASCII válido de
hasta 254 caracteres, recortado y en minúsculas según política del proyecto;
contraseña de 12–128 caracteres, máximo 512 bytes UTF-8, sin recortarla ni
normalizarla. Índice único sobre correo normalizado. Consultas SQL parametrizadas.

Errores: 400 entrada inválida; 401 credenciales/token inválidos, expirados o
revocados; 409 registro duplicado (concesión de descubrimiento de cuenta en
esta demo, sin filtrar otros datos); 429 límite de intentos; 503 dependencia
indisponible; 504 timeout del gateway. Acceso con usuario inexistente y contraseña
incorrecta devuelve el mismo mensaje y realiza verificación Argon2id real o
contra hash ficticio para reducir diferencias de tiempo.

## Persistencia y seguridad

Base existente identity, usuario identity; nunca usar root desde el servicio.
Migraciones versionadas no destructivas, ejecutadas explícitamente con ese
usuario antes de arrancar. users: id UUID, correo único, nombre, password_hash,
role, estado y fechas. sessions: id, user_id, expires_at, revoked_at y fechas.
refresh_tokens: hash único, session_id, consumed_at, expires_at. Conservar hashes
consumidos hasta la caducidad de la sesión para reconocer reutilización.

Argon2id con salt individual generado por la biblioteca; parámetros iniciales
64 MiB, 3 iteraciones y paralelismo 1, sujetos a medición local. Limitar el número
de hashes simultáneos y el tamaño del cuerpo (8 KiB) para acotar consumo.
No registrar contraseñas, cuerpos de autenticación, tokens ni claves.

JWT incluye sub, sid, role, iss, aud, iat, exp y jti. Verificar firma, algoritmo,
emisor y audiencia configurados, campos obligatorios y expiración. No aceptar
URLs o claves del encabezado del token. /auth/me consulta además el estado de
usuario y sesión: el cierre se refleja inmediatamente allí. Futuros servicios
deben consultar estado revocable para operaciones sensibles; una verificación
JWT puramente local no garantiza revocación inmediata.

Rotación en transacción InnoDB con bloqueo de sesión y refresh: solo una
renovación puede consumir un token. Reutilizar uno consumido revoca toda su
sesión y devuelve 401, incluso ante dos renovaciones concurrentes. El cliente
deberá serializar renovaciones; si se pierde la respuesta, deberá iniciar sesión
de nuevo. Logout acepta también un refresh consumido para revocar su sesión;
tokens desconocidos/expirados producen el mismo 204 sin revelar su existencia.
Al emitir acceso, exp es el menor de ahora+15 minutos y vencimiento de sesión.

## Gateway, despliegue y confianza

Solo el gateway publica un puerto, ligado a 127.0.0.1:18443 en esta fase. Añadir
gateway e identity al Compose; preservar volúmenes MySQL/RabbitMQ existentes.
Detener el gateway iniciado manualmente antes de usar el del contenedor para
evitar conflicto. No publicar MySQL ni Identidad en el anfitrión.

Gateway dirige únicamente las cinco rutas explícitas a identity; no es un proxy
arbitrario. Gateway–Identidad mediante HTTPS con CA de desarrollo y mTLS,
certificados separados con SAN DNS identity para servidor y certificado de
cliente exclusivo del gateway. Identidad confía en una CA interna exclusiva
para clientes del gateway; no en certificados que envíe el usuario. La clave
firmante JWT permanece solo en Identidad. Secretos y claves montados en lectura,
fuera de Git e imágenes; certificados públicos distribuibles. Los certificados
existentes de localhost para la app se conservan.

Gateway reenvía Authorization y JSON validado, nunca identidades o roles
aportados como X-User-*. No reintenta automáticamente login/refresh/logout.
Timeout interno total de 5 segundos. Límites iniciales en instancia única:
registro 5/minuto/IP; login 10/minuto/IP y 5/minuto/correo normalizado; refresh
30/minuto/IP; resto 60/minuto/IP. No confiar en X-Forwarded-For externo. Mapas
en memoria con expiración y tamaño máximo; se reinician al reiniciar gateway,
limitación documentada para la demo. No prometer protección distribuida.

## Pruebas y aceptación

Pruebas de unidad e integración con MySQL real y esquema de pruebas separado,
sin limpiar bases de desarrollo. Cubrir duplicados concurrentes, hashes Argon2id,
entrada inválida y asignación inalterable de rol, acceso válido/incorrecto,
tokens alterados/expirados y algoritmo/emisor/audiencia incorrectos, rotación,
reutilización y revocación, límite absoluto de sesión y cierre repetido.
Probar concurrencia de refresh y persistencia de revocación tras reinicio.

Probar gateway extremo a extremo con HTTPS/mTLS, rechazo de cliente no
autorizado, validación del servidor interno, límites y fallos de dependencia;
no devolver 200 de autenticación si MySQL falla. Probar usuario identity sin
acceso a store/payments/bank. Mantener pruebas /health existentes.

Entrega: código, migraciones, Compose, ejemplo de entorno sin secretos y guía
PowerShell para probar registro → login → me → refresh → logout → rechazo.
Registrar qué se ejecutó realmente y qué quedó bloqueado por el entorno.
La fase se completa solo con evidencias de las pruebas; Android no es requisito
de cierre de esta fase. El implementador elige bibliotecas mantenidas/versiones
fijadas, estructura de archivos y herramientas de prueba durante la planificación.
