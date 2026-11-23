# Interfaz Flutter, primera entrega funcional

Inicio autorizado por usuario tras secuencia propuesta: acceso, catálogo, reservas, Banco, finalmente pago. Este incremento completa acceso y catálogo/detalle, reemplazando pantalla inicial de diagnóstico. Reservas y Banco continúan como siguientes pantallas; no mostrar botones de compra que no funcionen.

Material3 español, fondo claro, verde petróleo, tarjetas de productos sin imágenes ficticias. Acceso con selector Entrar/Crear cuenta, validaciones, visibilidad contraseña, carga y errores comprensibles. Catálogo paginado20, detalle consultado al abrir, actualización manual y salida. Dinero ficticio indicado. Diseño adaptable y desplazable para teclado/pantallas pequeñas.

Continuar Flutter existente; no web ni framework alternativo. Client dart:io sin nuevas dependencias, HTTPS validado, CA debug únicamente, no redirects, timeout10s/respuesta256KiB. Sin secretos en logs. Credenciales solo memoria; no persistir tokens/contraseñas en disco. Refresh token solo para logout; primera versión no renueva automáticamente sesión, vencimiento pide entrar de nuevo. Al salir eliminar sesión local inmediatamente y pedir revocación remota; si falla informar sin afirmar revocación.

POST register y login, GET me tras login para datos de perfil; GET products/detail públicos. Registro no inicia sesión automáticamente, muestra confirmación y cambia a entrar. Validación frontend coincide restricciones básicas (nombre1..100,email,contraseña12..128) y backend autoridad. Errores fijos por código sin exponer respuesta interna. Estado local por pantalla; no introducir dependencia global de estado.

Pruebas: transporte HTTPS, rechazoHTTP/redirect/timeouts, formularios inválidos, entrada/catálogo/detalle/salida y ausencia doble envío. Conservar diagnóstico aislado y sus pruebas. No afirmar ejecución Android si no se conecta dispositivo.

