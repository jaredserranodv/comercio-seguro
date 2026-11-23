# Pago con tickets en Flutter

Implementar el flujo aprobado: pedido reservado → tickets del mismo comprador → suma exacta → contraseña → autorización Identidad → POST Pagos → consulta hasta resultado. Se reutilizan backend y Material 3, sin dependencias nuevas. No emitir tickets desde esta pantalla: Wallet Web ya lo permite.

Tickets paginados, sólo disponibles y no vencidos, selección de máximo 20. Revalidar pedido y tickets antes de autorizar; total definitivo del servidor. Autorización no acepta monto cliente. Contraseña se limpia después de enviar y no se conserva en el coordinador.

Coordinador en memoria asociado a ShopApi y propietario/pedido. Cada intención tiene UUID y conjunto inmutable de tickets; deduplicar solicitudes en vuelo. Marcar envío antes de POST. Ante resultado incierto, GET mismo UUID antes de reenviar la autorización; un 404 permite reenvío de la misma intención. Si autorización venció, reautenticar conservando UUID/tickets. Nunca crear otro UUID para resolver un pago desconocido. Estado SUCCEEDED es el único éxito; REJECTED/CANCELLED/COMPENSATED terminales distintos, resto en proceso. Timeout no cancela ni libera reservas.

Sondeo sólo con pantalla activa, sin solapamiento, máximo 20 consultas automáticas por apertura; luego botón manual. Detener al fondo/desmontar/terminal/error. Actualizar pedido al regresar. Ocultar cancelación directa de reserva cuando haya envío local de pago; no añadir cancelación de pagos en esta etapa.

Límite explícito: referencias locales en memoria, igual que pedidos de la etapa anterior. Mostrar UUID copiable y añadir consulta manual por UUID a Pedidos de esta sesión para recuperar un pago después de reiniciar. La recuperación manual sólo consulta, no reconstruye una intención perdida ni permite pagar nuevamente. Backend garantiza un pago por pedido. No afirmar historial persistente.

Pruebas: suma exacta y estado de tickets, clave inmutable/reintentos, consulta antes de repetición, doble toque, contraseña incorrecta sin renovación automática duplicada, estados terminales y widgets desmontados. SDK local falló en etapas anteriores; probar y documentar evidencia real.
