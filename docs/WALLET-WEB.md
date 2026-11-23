# Wallet Web

Portal de comprador en `wallet-web/`, separado de Flutter y del Banco. Usa las mismas cuentas creadas en la tienda. Permite consultar saldo ficticio, adquirir tickets de $50/$100/$200/$500 MXN (máximo 20 por operación) y ver tickets paginados con estado y vencimiento.

## Arranque

Con la infraestructura y migraciones de Pagos ya preparadas, desde PowerShell:

```powershell
cd C:\Users\Tomyc\Documents\Codex\2026-11-10\empo\comercio-seguro
docker compose up -d mysql rabbitmq identity store bank payments gateway
docker compose up -d --build wallet-web
docker compose ps wallet-web
```

Abrir **https://localhost:18448** en Chrome o Edge de esta PC. Usar exactamente `localhost`, porque el proxy comprueba el origen de los POST. No hace falta Android ni `flutter run`. No necesita `npm install`: usa módulos nativos de Node.

Si el navegador no confía en la CA de desarrollo, configurar de forma consciente la confianza **sólo en la CA de este proyecto**: `infra/tls/generated/ca.pem`. Puede importarse manualmente con `certmgr.msc`, Usuario actual → Entidades de certificación raíz de confianza → Certificados → Importar (seleccionar todos los archivos para ver PEM). Verificar que es el certificado generado para este proyecto; no importar claves privadas. Cerrar y abrir el navegador después. No desactivar la verificación HTTPS. Esta configuración local de confianza no se realiza automáticamente por Wallet Web.

Alternativa sin contenedor para la web, con el backend ya iniciado:

```powershell
cd C:\Users\Tomyc\Documents\Codex\2026-11-10\empo\comercio-seguro\wallet-web
node main.mjs
```

Usar sólo una de las dos alternativas a la vez: comparten el puerto 18448.

## Comprobación manual

1. Ingresar con una cuenta existente de comprador.
2. Consultar saldo. El Banco concede $2,000 ficticios una sola vez al primer acceso bancario; una cuenta utilizada antes conserva su saldo actual.
3. Seleccionar un ticket de $50, revisar y confirmar. Deben aparecer el ticket disponible y el descuento de $50.
4. Abrir otra confirmación y cerrarla con Escape: no debe comprar nada.
5. Actualizar y consultar el estado de los tickets; cerrar sesión y verificar que vuelve al acceso.
6. Si una compra pierde su respuesta, usar «Consultar / reintentar adquisición». Se conserva la clave para recuperar el resultado sin otro débito.

## Comunicación y seguridad

Navegador → HTTPS Wallet Web → HTTPS Gateway → mTLS Identidad/Banco. La web sólo participa en lectura y emisión de tickets, no consume RabbitMQ ni se conecta a bases de datos. Los pagos de pedidos mantienen el flujo existente con RabbitMQ.

El servidor comparte el certificado de desarrollo localhost con el Gateway, comprueba su CA y nombre, y sólo permite rutas de login/refresh/logout/me y cuenta/tickets. No propaga cookies ni encabezados de usuario, no sigue redirecciones y limita cuerpos a 8 KiB, respuestas a 256 KiB y espera a 10 segundos. El contenedor sólo pertenece a `edge`, sin acceso directo a la red privada de bases y microservicios. Una futura instalación real debería tener certificados y dominios propios.

Tokens únicamente en memoria; al recargar se pide iniciar sesión. La renovación rotativa se coordina para no reutilizar el refresh token. Cierre de sesión remoto y limpieza local. CSP, no-store, anti-framing y comprobación de origen protegen el portal.

Una adquisición pendiente guarda únicamente propietario, UUID y cantidades en `sessionStorage`, nunca credenciales ni tickets firmados. Esto permite retomar después de recargar **en la misma pestaña** e ingresar con la misma cuenta. No borrar datos del sitio ni cerrar esa pestaña hasta resolver un resultado incierto. No sincroniza operaciones pendientes entre pestañas/dispositivos. Si el almacenamiento está bloqueado, puede consultarse el saldo, pero no emitir hasta restablecerlo. El Banco sigue siendo la autoridad para saldo, pertenencia, firma, vigencia y débito atómico.

## Código y pruebas

- `server.mjs`: estáticos y proxy restringido; `main.mjs`: HTTPS/configuración.
- `public/client.mjs`: sesión y registro idempotente pendiente.
- `public/app.mjs`, `index.html`, `style.css`: interfaz.
- `test/`: pruebas ejecutables con `npm test` o `node --test`.

Verificado el 19/11/2026: 8 pruebas Node aprobadas (cliente, eventos de interfaz y proxy con HTTPS real), sintaxis JavaScript y `docker compose config --quiet`. Revisión independiente: corregidos Escape con confirmación anterior y error de sesión tras actualización de compra.

Pendiente: recorrido visual y compra desde navegador contra Docker real. Esta sesión no pudo acceder al motor Docker; el navegador integrado no alcanzó localhost y Computer Use se detuvo por no poder determinar con confianza la URL actual. Las pruebas de eventos no sustituyen la revisión visual.
