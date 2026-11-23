# Reservas Flutter

Alcance acordado: desde el detalle de producto elegir cantidad y reservar, consultar total confirmado por servidor, contador orientativo de cuatro minutos y cancelación confirmada. Pago y selección de tickets serán la siguiente etapa. Se reutiliza Material 3 y ShopApi, sin nuevas dependencias ni cambios al backend.

Decisión de implementación: un producto por pedido, máximo 10 unidades, sin carrito por ahora. La app no envía precio ni propietario. Clave UUID v4 aleatoria por intención, conserva cantidad y clave al perder respuesta, bloquea cambios hasta resolución. Borrado de intención sólo en éxito o rechazo definitivo 400/409. Intentos y pedidos conocidos separados por propietario en memoria; no es historial persistente. Se comunica ese límite en interfaz. Cerrar proceso pierde referencias; las reservas sin pago vencen en servidor.

ShopApi retiene access/refresh en memoria, renovación concurrente única, generación de sesión impide aceptar resultados tras logout. GET/POST pedidos reutilizan token y misma clave tras renovar. Nunca se desactiva TLS ni se guardan contraseñas. Mensajes HTTP contextualizados: conflicto de pedido no es correo duplicado.

OrderScreen consulta al abrir, al volver del segundo plano, al agotarse contador local y por botón. Estado del servidor decide terminalidad. PAYMENT_PENDING no muestra temporizador ni cancelación de reserva. Timer y observador se liberan en dispose. Pedidos de esta sesión permite recuperar pantallas sin crear otra reserva.

Verificar idempotencia y cantidad, total servidor, cancelación, manejo de estado terminal, renovación y aislamiento. Pruebas Flutter requieren SDK funcional; registrar honestamente evidencia pendiente.
