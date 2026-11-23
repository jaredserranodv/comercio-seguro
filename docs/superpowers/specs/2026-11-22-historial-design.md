# Historial persistente

Alcance autorizado: Mis pedidos paginado desde MySQL, detalle y recuperación del pago asociado sin copiar UUID, estados pendientes consultables tras reiniciar. Reutilizar tablas existentes, sin guardar credenciales o autorizaciones en disco ni modificar reglas financieras.

GET /orders?limit=20&offset=0 devuelve resúmenes sin líneas, orden created_at DESC,id DESC. Límite 1..50, offset 0..10000, parámetros extra/duplicados rechazados. Propietario exclusivamente JWT verificado; Gateway comprueba sesión vigente. Lista sólo lee estado persistido; worker vigente regulariza vencimientos y GET detalle comprueba vencimiento.

GET /payments/by-order/:orderId busca por order_id y owner_id, retorna vista pública del pago o 404 indistinguible para ausente/ajeno. No devuelve autorización, firma ni tickets. MySQL ya impone unicidad de pedido en Pagos. No hay llamadas cruzadas a bases ni cambios de migración en esta etapa.

Flutter reemplaza Pedidos de esta sesión por Mis pedidos. Descarga resúmenes, abre detalle completo. Detalle consulta pago asociado; error de consulta no equivale a pago inexistente y bloquea nuevas acciones hasta reintentar. PaymentFlow recupera el pago como intento de sólo consulta, conservando la posibilidad de reintentar una intención local que sí tenga autorización. Antes de crear una intención nueva consulta el pago del pedido. Un 404 permite el flujo normal pero las restricciones del backend resuelven carreras concurrentes. Historial no reconstruye solicitudes que nunca llegaron al servidor.

Sondeo de pagos recuperados usa límite y ciclo de vida ya probados. App consulta al entrar a Mis pedidos y al abrir el pago; no hace consultas masivas en segundo plano. Mis pedidos ofrece acceso a consulta manual por UUID como alternativa.

Verificación: pruebas de autenticación/paginación, SQL propietario/orden estable, pagos por pedido, Gateway mTLS y revocación; pruebas Flutter historial desde nueva instancia y pago recuperado sin POST. Integración real mediante bases aisladas si Docker accesible.
