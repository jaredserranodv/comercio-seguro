# Wallet Web

Portal local para compradores, autorizado en la conversación: misma cuenta de Identidad, consulta de saldo ficticio y adquisición/listado de tickets del Banco. No incluye administración ni pagos de pedidos.

## Enfoque
Se eligió una web independiente de Flutter. Decisión de implementación: HTML/CSS/JavaScript sin dependencias y servidor Node HTTPS en `wallet-web`, puerto 18448. Un proxy restringido sirve `/api/auth/*` y `/api/bank/*` mediante el Gateway HTTPS. Frente a servir archivos desde Gateway, mantiene separado el despliegue; frente a un BFF con cookies evita añadir un almacén de sesiones. No necesita CORS ni acceso a MySQL/RabbitMQ.

Los tokens se mantienen solamente en memoria. Recargar exige iniciar sesión. Renovación única concurrente, cierre remoto y limpieza local; ninguna respuesta tardía restaura una sesión cerrada. El proxy verifica la CA y el nombre localhost del Gateway, limita rutas, cuerpos y tiempo, no reenvía cookies ni cabeceras arbitrarias. CSP sin scripts inline, no-store y protección contra framing.

UI en español: acceso con cuenta existente; saldo MXN ficticio; selector de tickets de $50, $100, $200 y $500, máximo 20; resumen/confirmación; listado paginado con identificador, valor, vigencia y estado. Adaptación a móvil y teclado, estados vacíos/error/carga.

La emisión usa UUID idempotente y cuerpo inmutable. Un registro pendiente no secreto (propietario, UUID y cantidades, sin tokens) se guarda en sessionStorage antes de enviar, para recuperar un resultado incierto al recargar y volver a ingresar. Se bloquean nuevas emisiones hasta resolverla; se conserva ante fallos de red/servidor/autenticación. Sólo éxito o rechazo definitivo permiten otra compra. No confundir saldo de emisión repetida con saldo actual: consultar nuevamente cuenta y tickets.

No se publica en Sites: el backend Docker y sus certificados son locales. Reutilizar certificado de desarrollo localhost para el servidor web, con CA confiable en Windows. Ninguna validación TLS se desactiva.

## Verificación
Pruebas Node: proxy con HTTPS real, rutas/cabeceras/origen/límites; cliente con transporte controlado, renovación concurrente, logout tardío y recuperación idempotente. Revisión visual si navegador disponible. Documentar separadamente lo probado y la integración Docker pendiente.
