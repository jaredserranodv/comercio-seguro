# Identidad: implementación y comprobación

El código añade registro, login, renovación, logout y consulta del usuario.
Es una fase del proyecto académico; no contiene pagos ni saldo. El correo no
está verificado y no hay recuperación de contraseñas todavía.

## Iniciar desde PowerShell

Desde la raíz del proyecto `comercio-seguro`, conservar `.env` y volúmenes.
Los certificados de Identidad ya se generaron en esta computadora. En una copia
nueva, ejecutar `pwsh -File scripts/create-dev-tls.ps1` si faltan los certificados
públicos y `pwsh -File scripts/create-identity-keys.ps1` si faltan los internos.
Ambos scripts rechazan sobrescribir claves existentes. No regenerar sin necesidad:
cambiar autoridades obliga a actualizar los certificados confiables.

1. Detener con Ctrl+C únicamente el gateway que se inició manualmente con npm.
2. Construir servicios y aplicar la migración explícita:

```powershell
docker compose build identity identity-migrate gateway
docker compose up -d --wait mysql rabbitmq
docker compose run --rm identity-migrate
```

Si la migración falla, detenerse y revisar su error. No ejecutar `down -v`.
La migración crea tablas dentro de identity con el usuario identity, no root;
no borra datos. Su versión queda registrada en schema_migrations.

3. Arrancar y comprobar:

```powershell
docker compose up -d identity gateway
docker compose ps
docker compose logs --tail 30 identity gateway
node scripts/check-identity.cjs
```

La comprobación debe imprimir cinco PASS. Crea una cuenta ficticia de prueba
con correo y contraseña aleatorios, y la deja en la base; no imprime credenciales
ni tokens. La disponibilidad de /health por sí sola no prueba Identidad ni MySQL.
Solo gateway publica 127.0.0.1:18443. Identidad y MySQL quedan internos. Al pasar
el gateway a Docker la dirección local externa para Android permanece igual.

Gateway pertenece a edge (bridge de entrada) y private (interna); el resto
permanece en private. Si `docker compose ps` muestra solo `18443/tcp`, no está
confirmada la publicación al anfitrión. Tras cambiar redes, recrear únicamente
gateway: `docker compose up -d --no-deps --force-recreate --wait gateway`.
Comprobar que aparezca `127.0.0.1:18443->18443/tcp` y ejecutar la prueba de flujo.

## Pruebas

```powershell
npm.cmd --prefix backend/identity ci
npm.cmd --prefix backend/identity test
npm.cmd --prefix backend/gateway test
npm.cmd --prefix backend/gateway run test:flow
docker compose -f compose.test.yaml up --build --abort-on-container-exit --exit-code-from test
```

El último comando usa el proyecto comercio-seguro-identity-tests y una base
identity_test separada. No elimina ni cambia volúmenes de desarrollo. Comprueba
registro duplicado concurrente, rotación concurrente, revocación desde una
conexión nueva y denegación de acceso a otras bases. Termina con código cero si
pasa. Para detener ese entorno: `docker compose -f compose.test.yaml down`
(sin `-v`, conserva datos de pruebas). No confundir reconexión con reinicio:
la persistencia tras reinicio real del contenedor aún requiere evidencia aparte.

## API

| Método y ruta | Entrada | Resultado |
|---|---|---|
| POST /auth/register | name, email, password | 201, usuario público |
| POST /auth/login | email, password | 200, acceso y renovación |
| POST /auth/refresh | refreshToken | 200, par nuevo |
| POST /auth/logout | refreshToken | 204 |
| GET /auth/me | Authorization: Bearer TOKEN | 200, usuario público |

Registro solo permite buyer; campos extra como role se rechazan. Contraseñas
de 12–128 caracteres sin recorte, correo ASCII normalizado a minúsculas y único.
Argon2id: 64 MiB, 3 iteraciones, paralelismo 1, máximo dos operaciones simultáneas.
JWT RS256 de 15 minutos; sesiones absolutas de 7 días. Cada login crea sesión
independiente. El logout revoca inmediatamente el acceso a /me de esa sesión.

Renovación de un solo uso: reutilizar un refresh ya consumido revoca su sesión.
Serializar renovaciones en el futuro cliente. Si se pierde la respuesta a una
renovación, iniciar sesión otra vez; no reintentar automáticamente. La base solo
almacena SHA-256 del refresh; las contraseñas se almacenan como Argon2id.

## Transporte y límites

Gateway e Identidad se autentican mediante mTLS con autoridades internas
separadas para cliente y servidor. La firma JWT usa otra clave, montada solo
en Identidad. El gateway no reenvía headers X-User-* ni confía en X-Forwarded-For.
Todo error de autenticación se marca no-store. No se registran cuerpos ni tokens.

Límites por minuto: registro 5/IP; login 10/IP y 5/correo; renovación 30/IP;
logout y me 60/IP por ruta. Memoria acotada a 10000 contadores. Los límites se
reinician con el gateway y son adecuados solo para la demo de instancia única.
Timeout interno 5 s, máximo cuerpo JSON 8 KiB y respuesta interna 16 KiB.

## Estado de verificación

Ejecutado por el agente: 7 pruebas locales de dominio/API de Identidad con
repositorio de memoria de prueba, 6 del gateway y transporte HTTPS/mTLS y 1
del flujo completo gateway–Identidad. Esas pruebas
NO sustituyen la ejecución del repositorio SQL real. Configuraciones Compose
válidas. Docker denegó acceso al daemon en esta sesión: ejecución con MySQL y
despliegue completo pendientes de los resultados de la terminal del usuario.

Revisión independiente: corregida la comprobación de la fila de migración al
arrancar, la liberación del pool si falla conectar durante migración y el caso
de renovación que cruza el vencimiento mientras espera. La prueba adicional
del flujo completo verifica las rutas reales, límites e indisponibilidad de
Identidad. Las pruebas de JSON inválido confirman rechazo sin filtrar el cuerpo.

mysql2 se actualizó a 3.24.6 tras detectar un aviso alto; npm audit quedó sin
vulnerabilidades en la comprobación realizada. No es garantía de ausencia de
vulnerabilidades futuras. Android sigue pospuesto por decisión del usuario.
