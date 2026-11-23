# Pedidos y reservas de cuatro minutos

Estado: aprobado por el usuario. Extiende Tienda e Identidad existentes.

## Alcance

Crear pedidos de compradores autenticados, consultar únicamente pedidos propios,
cancelarlos y liberar reservas vencidas. No cobrar, emitir tickets, consumir
RabbitMQ ni implementar inicio de pago todavía. Android sigue pospuesto.

## Enfoque

Usar transacciones InnoDB y bloqueos de filas en la misma base store, siguiendo
la arquitectura aprobada. Un bloqueo en memoria no cubre reinicios ni varias
instancias; Redis agregaría un almacén y coordinación innecesarios. MySQL será
la autoridad de existencias, importe y vencimiento.

## API propuesta

- POST /orders: Authorization Bearer, Idempotency-Key UUID y cuerpo
  {items:[{productId,quantity}]}. Entre1 y20 productos diferentes; cantidad
  entera1–10 por producto. Rechazar campos desconocidos, IDs repetidos y entradas
  inválidas. Solo se envían producto y cantidad, nunca precio, propietario ni
  total. 201 primera reserva; 200 repetición exitosa, mismo pedido y estado actual.
- GET /orders/:id: detalle propio. 404 tanto inexistente como de otro comprador.
- POST /orders/:id/cancel: cancelación propia; 200 con estado actual. Repetir no
  devuelve existencias dos veces. Si ya venció, responde EXPIRED.

Detalle: id, status, items con nombre/precio unitario/cantidad/importe capturados,
totalCents, currency MXN, createdAt y expiresAt UTC. Precios/importe del servidor,
enteros seguros, máximo total100000000 centavos para esta demo. Los cambios de
precio posteriores no modifican un pedido ya creado.

Errores: 400 entrada inválida; 401 sesión inválida; 409 stock insuficiente,
producto inactivo/no disponible o reutilización de clave con contenido distinto;
429 límite de solicitudes; 503 dependencia indisponible; 504 timeout del gateway.
No producir una respuesta exitosa si falla verificar sesión o confirmar SQL.

## Autenticación y propiedad

El gateway consulta /auth/me de Identidad mediante el canal mTLS existente para
cada operación de pedidos. Esto verifica token y revocación. Ignora encabezados
de propietario que lleguen del cliente. Tienda verifica además la firma JWT,
algoritmo/emisor/audiencia/vencimiento con la clave pública de Identidad montada
en lectura y obtiene sub como propietario. Solo gateway puede llamar a Tienda
por su certificado mTLS. No compartir la clave privada JWT con Tienda.

## Reserva e idempotencia

products.stock representa existencias disponibles. Reservar descuenta unidades
y crea pedido/líneas en una misma transacción. Bloquear productos por ID ordenado,
comprobar que todos están activos y tienen existencias suficientes y solo entonces
descontar. Si cualquier línea falla, no se descuenta ninguna.

La clave es única por comprador. Una tabla de solicitudes conserva SHA-256 del
cuerpo normalizado (orden de productos estable), pedido o rechazo de negocio y
resultado original. Dos solicitudes concurrentes con la misma clave no crean
dos reservas. Un rechazo por falta de stock queda asociado a esa clave; para
intentar otra compra después se usa otra clave. Fallos transitorios antes de
commit no se registran como rechazo definitivo. No borrar claves automáticamente
en esta fase. Si se pierde la respuesta, consultar/reintentar con la misma clave.

El reloj de MySQL define createdAt y expiresAt. Tras bloquear/comprobar productos,
expiresAt se fija a ahora+240 segundos. Un pedido con expiresAt<=ahora está vencido.
No extender reservas mediante consulta, reintento ni renovación de sesión.

## Estados y liberación

Estados persistidos de pedido: RESERVED, CANCELLED, EXPIRED. Los rechazos se
guardan en solicitudes idempotentes sin crear un pedido reservado.
Cancelación/vencimiento bloquean primero pedido y luego productos en orden,
comprueban RESERVED y suman existencias una sola vez al cambiar estado, todo en
la misma transacción. Consultar o cancelar un pedido propio vencido regulariza
su estado antes de responder.

Proceso en Tienda cada5 segundos, con lotes acotados y sin solapar ejecuciones,
libera vencidos. Ejecutarlo al arrancar para recuperar tras caída; si falla se
reintenta en el siguiente ciclo. Vencimiento lógico es exacto, liberación física
puede tardar hasta el siguiente ciclo o recuperación del servicio. Antes de una
nueva reserva se realiza una pasada acotada de expiración; nunca declarar stock
disponible por encima de lo registrado. Bloqueos y transacciones con tiempo
límite; rollback al fallar y reintento acotado de deadlocks con la misma clave.

El futuro estado PAYMENT_PENDING impedirá liberar pedidos cuyo pago comenzó;
no se expone esa transición en esta fase. La reserva de4 minutos sigue siendo
para iniciar pago, no un permiso para expirar un pago ya admitido.

## Migración y aceptación

Migración versionada002 agrega orders, order_items y order_requests sin borrar
productos ni sesiones; ampliar el ejecutor para aplicar versiones en orden.
Preparar script de comprobación con dos compradores y datos ficticios.

Pruebas MySQL aisladas: dos compradores disputan última unidad (solo uno gana),
pedido de varias líneas todo-o-nada, misma clave simultánea, clave diferente
contenido, rechazo persistido, cancelación repetida, carrera cancelación/expiración,
vencimiento exacto usando reloj controlado en pruebas sin esperar4 minutos,
recuperación tras reiniciar servicio y stock nunca negativo/duplicado. Integración
gateway: sin token, token manipulado, logout, propiedad ajena, importes falsificados,
timeout y reintento tras respuesta perdida. Mantener pruebas previas del catálogo
e Identidad. No atribuir pruebas locales con dobles a validación MySQL real.

Decisiones del implementador abiertas: organización de archivos, índices y tamaño
de lotes, biblioteca JWT ya usada (jose), detalles de scripts de prueba. Los
límites de cantidades y total anteriores son propuestas técnicas revisables.
