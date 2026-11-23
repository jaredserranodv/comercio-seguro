# Flutter: acceso y catálogo

Primera entrega visual: registro, inicio de sesión, catálogo paginado, detalle actualizado y cierre de sesión. Pantallas en español con Material3, indicadores de carga, errores y reintento. La pantalla de diagnóstico permanece en código con sus pruebas, pero deja de ser la pantalla inicial.

Registro crea la cuenta y pide iniciar sesión. Login consulta Identidad mediante gateway. El catálogo muestra precios en centavos convertidos a MXN y existencias del servidor, sin inventar imágenes ni resultados. Detalle vuelve a consultar el producto. No incluye todavía interfaz para reserva, tickets ni pago; serán los siguientes incrementos.

Sesión únicamente en memoria; no se guardan tokens ni contraseñas en archivos o preferencias. Esta versión no renueva sesión automáticamente. Cierre de sesión elimina siempre la copia local y vuelve a acceso. Si el servidor no confirma revocación, se informa por separado. Matar el proceso elimina la copia local pero no equivale a revocar la sesión del servidor.

## Validación

Desde mobile:

```powershell
dart format lib test
flutter analyze
flutter test
```

El SDK falla en el entorno del agente (resolución del ejecutable/acceso al directorio), por lo que no se afirma compilación ni pruebas aprobadas hasta recibir resultados. No se agregaron paquetes.

## Motorola por USB

Desde comercio-seguro, con migraciones ya aplicadas:

```powershell
docker compose up -d mysql identity store bank gateway
```

Desde mobile:

```powershell
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" -s ZY22JN2LGC reverse tcp:18443 tcp:18443
flutter run -d ZY22JN2LGC --dart-define=API_BASE_URL=https://localhost:18443
```

No ejecutar otro gateway local al mismo tiempo: Docker ya publica18443. La app debug confía en la CA pública local; conserva validación TLS, no acepta cualquier certificado. Release exige API_BASE_URL y certificados de confianza del sistema. No compatible con navegador web debido a dart:io.

Comprobación manual: crear cuenta, entrar, abrir detalle, volver, paginar y cerrar sesión. Desconectar backend y comprobar error/reintento. Verificar teclado y legibilidad en pantalla pequeña. Android físico sigue pendiente hasta conectar el dispositivo.

