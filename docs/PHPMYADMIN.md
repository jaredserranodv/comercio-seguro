# Consultar tablas con phpMyAdmin

Desde la carpeta comercio-seguro:

```powershell
docker compose up -d phpmyadmin
docker compose ps phpmyadmin
```

Abrir http://127.0.0.1:18080. El servidor MySQL ya está configurado.
Iniciar sesión con usuario `identity` y el valor de `IDENTITY_DB_PASSWORD` del
archivo local `.env` (solo el valor después del signo igual). No usar el correo
ni la contraseña de un comprador: son credenciales distintas.

Seleccionar identity → users → Examinar. También aparecen sessions,
refresh_tokens y schema_migrations. El usuario identity solo tiene permisos en
su propia base; para otras bases usar sus respectivas cuentas de servicio.
No se configura entrada automática ni se guarda la contraseña en phpMyAdmin.

Los compradores se crean con POST /auth/register, para validar sus datos y
generar su hash Argon2id. Insertar contraseñas directamente en users no equivale
a registrarse correctamente. Los hashes no permiten ver la contraseña original.

El servicio de administración solo publica el puerto 18080 en la interfaz local
del equipo. MySQL no publica puertos. La imagen oficial se conecta al servicio
mysql por la red privada; edge permite la entrada desde el navegador local.
El perfil tools mantiene esta herramienta opcional.

Para apagar únicamente phpMyAdmin:

```powershell
docker compose stop phpmyadmin
```

Configuración validada con Compose; arranque pendiente de ejecución desde la
terminal del usuario por falta de acceso al daemon Docker en la sesión del agente.
Referencia: https://hub.docker.com/_/phpmyadmin
