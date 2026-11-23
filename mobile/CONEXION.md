# Prueba de conexión en Motorola

> Actualización: la pantalla inicial ahora es registro/login y catálogo. Sigue las instrucciones de [FRONTEND.md](../docs/FRONTEND.md) para esta versión. El resto de este archivo conserva la prueba original de diagnóstico; no ejecutes el gateway local si ya está publicado por Docker.

Esta app comprueba únicamente el gateway. No representa una compra ni verifica
la disponibilidad de MySQL/RabbitMQ. Dinero exclusivamente ficticio.

En una terminal PowerShell:

```powershell
cd C:\Users\Tomyc\Documents\Codex\2026-11-10\empo\comercio-seguro\backend\gateway
npm.cmd run build
npm.cmd start
```

Dejar esa terminal abierta. En una segunda terminal:

```powershell
cd C:\Users\Tomyc\Documents\Codex\2026-11-10\empo\comercio-seguro\mobile
flutter pub get
dart format lib test
flutter analyze
flutter test
```

Si pasan análisis y pruebas, conectar el Motorola desbloqueado por USB:

```powershell
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" -s ZY22JN2LGC reverse tcp:18443 tcp:18443
flutter run -d ZY22JN2LGC --dart-define=API_BASE_URL=https://localhost:18443
```

El túnel lleva localhost:18443 del teléfono al puerto de la computadora;
sin el túnel no son el mismo equipo. Repetir adb reverse si se desconecta USB.
En pantalla tocar «Comprobar conexión». Debe aparecer «Conexión segura establecida».
Detener solo el gateway con Ctrl+C, repetir y verificar el mensaje de error.
Reiniciar `npm.cmd start`, repetir y comprobar recuperación.

## Certificados

La app debug carga únicamente el certificado público de desarrollo de
assets/certs/dev-ca.pem. No contiene claves privadas ni desactiva la validación
TLS. El certificado exige localhost o 127.0.0.1. En release no se agrega esta
CA y se exige API_BASE_URL explícito con certificado de confianza pública.
No es una configuración de despliegue final.

Si se regeneran los certificados del gateway, copiar de nuevo únicamente
infra/tls/generated/ca.pem a mobile/assets/certs/dev-ca.pem y recompilar.

Las pruebas del cliente necesitan los certificados locales generados en
infra/tls/generated. Se ejecutan desde mobile. Cubren respuesta válida,
respuesta incorrecta, error HTTP, rechazo de certificado, timeout y conexión
rechazada; las de pantalla cubren carga, reintento y cierre durante petición.

Estado: código preparado; pruebas Flutter y ejecución física pendientes de
verificación porque el SDK no se puede ejecutar en la sesión del agente.
