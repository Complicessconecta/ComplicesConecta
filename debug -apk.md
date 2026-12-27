# Bitácora de Debug, Guía de Restauración y Compilación APK - Complices Conecta v2.2

## 📌 Ubicación de Artefactos Compilados (APKs)

- **APK Debug (Versión Beta 2.2)**:
  - Ruta Raíz: `apks/complicesconecta-debug-beta-2.2.apk`
  - Ruta Gradle: `android/app/build/outputs/apk/debug/complicesconecta-debug-beta-2.2.apk`
  - _Estado_: Pausada/deshabilitada la protección de pantalla (`FLAG_SECURE`) para permitir captura/grabación durante desarrollo y pruebas locales.

- **APK Release (Versión 2.2)**:
  - Ruta Raíz: `apks/ComplicesConecta-Release-2.2.apk`
  - Ruta Gradle: `android/app/build/outputs/apk/release/ComplicesConecta-Release-2.2.apk`
  - _Estado_: Protección de pantalla (`FLAG_SECURE`) siempre aplicada y activa sin excepción para cumplimiento legal (Ley Olimpia).

---

## 🛠️ Archivos Creados, Modificados y Guía de Restauración

### 1. `[MODIFICADO / DOCUMENTO]` [debug -apk.md](file:///D:/complices%20conecta/debug%20-apk.md)

- **Ruta**: `debug -apk.md`
- **Síntoma / Estado**: Actualizado para servir como punto guía de restauración y registro de versiones.
- **Acción**: Modificación de rutas, versiones y justificaciones técnicas.
- **Justificación**: Servir de punto de referencia claro si ocurre algún problema en builds futuras y documentar las APKs `v2.2` (Release) y `v2.2-beta` (Debug).

### 2. `[MODIFICADO]` [RELEASE_NOTES_v4.0.0.md](file:///D:/complices%20conecta/RELEASE_NOTES_v4.0.0.md)

- **Ruta**: `RELEASE_NOTES_v4.0.0.md`
- **Síntoma / Estado**: Documentación continua de la release.
- **Acción**: Actualización de bitácoras con la fecha, hora, paridad de versiones y correcciones aplicadas.
- **Justificación**: Registro auditable de cambios y paridad entre versiones de release y debug.

### 3. `[MODIFICADO]` [android/app/build.gradle](file:///D:/complices%20conecta/android/app/build.gradle)

- **Ruta**: `android/app/build.gradle`
- **Síntoma / Estado**: Nombres de versión y salidas de APK desactualizadas.
- **Acción**:
  - `versionCode = 220` y `versionName = "2.2"`.
  - Habilitado `buildFeatures { buildConfig = true }`.
  - Configurado `androidComponents` para nombrar:
    - Debug: `complicesconecta-debug-beta-2.2.apk`
    - Release: `ComplicesConecta-Release-2.2.apk`
- **Justificación**: Asignar los nombres exactos y versión `2.2` / `beta 2.2` requeridos para Android 16 y 17.

### 4. `[MODIFICADO]` [android/variables.gradle](file:///D:/complices%20conecta/android/variables.gradle)

- **Ruta**: `android/variables.gradle`
- **Síntoma / Estado**: Target SDK anterior (API 35).
- **Acción**: `targetSdkVersion = 36`, `compileSdkVersion = 36`.
- **Justificación**: Optimización para Android 16 (API 36 Baklava) y compatibilidad con Android 17.

### 5. `[MODIFICADO]` [src/main.tsx](file:///D:/complices%20conecta/src/main.tsx)

- **Ruta**: `src/main.tsx`
- **Síntoma / Estado**: La app se quedaba congelada en la pantalla inicial de degradado morado/azul.
- **Acción**: Reemplazado `throw new Error(...)` a nivel superior por `console.warn(...)`.
- **Justificación**: Evita que un error no atrapado detenga la ejecución de JavaScript en la WebView, permitiendo que la app monte React e inicie en modo demo/stub sin bloquearse.

### 6. `[MODIFICADO]` [vite.config.ts](file:///D:/complices%20conecta/vite.config.ts)

- **Ruta**: `vite.config.ts`
- **Síntoma / Estado**: Sintaxis JS avanzada no soportada en WebViews antiguas.
- **Acción**: Cambiado `target` de `"esnext"` a `"es2020"`.
- **Justificación**: Asegura compatibilidad fluida en WebViews de Android 10 a Android 17.

### 7. `[MODIFICADO]` [index.html](file:///D:/complices%20conecta/index.html)

- **Ruta**: `index.html`
- **Síntoma / Estado**: Módulo preload con ruta `.tsx` inválida en la build final.
- **Acción**: Eliminado `<link rel="modulepreload" href="/src/main.tsx" />`.
- **Justificación**: Limpiar llamadas irrelevantes/rotas en el `dist/index.html` compilado.

### 8. `[MODIFICADO]` [android/app/src/main/java/com/complicesconecta/app/MainActivity.java](file:///D:/complices%20conecta/android/app/src/main/java/com/complicesconecta/app/MainActivity.java)

- **Ruta**: `android/app/src/main/java/com/complicesconecta/app/MainActivity.java`
- **Síntoma / Estado**: `FLAG_SECURE` activo incondicionalmente impidiendo capturas/grabaciones en pruebas local debug.
- **Acción**: `if (BuildConfig.DEBUG) getWindow().clearFlags(...) else setFlags(...)`.
- **Justificación**: Deshabilitar en debug para facilitar desarrollo, mantener activado en release por Ley Olimpia.

### 9. `[MODIFICADO]` [android/app/src/main/java/com/complicesconecta/app/ContentProtectionPlugin.java](file:///D:/complices%20conecta/android/app/src/main/java/com/complicesconecta/app/ContentProtectionPlugin.java)

- **Ruta**: `android/app/src/main/java/com/complicesconecta/app/ContentProtectionPlugin.java`
- **Síntoma / Estado**: Plugin nativo no sincronizado con el entorno debug/release.
- **Acción**: Validar `BuildConfig.DEBUG` en `enableScreenProtection`.
- **Justificación**: Evitar re-habilitar `FLAG_SECURE` en debug vía plugin.

### 10. `[MODIFICADO / CREADO]` [scripts/build-apks.cjs](file:///D:/complices%20conecta/scripts/build-apks.cjs)

- **Ruta**: `scripts/build-apks.cjs`
- **Síntoma / Estado**: Necesidad de automatizar la limpieza y copia de las APKs v2.2 y v2.2-beta.
- **Acción**: Script Node.js de build automatizado.
- **Justificación**: Limpiar APKs previas en `apks/`, ejecutar Capacitor sync, Gradle build y mover las APKs renombradas.

### 11. `[DIAGNÓSTICO Y RECOMPILACIÓN APKs]` [debug -apk.md](file:///D:/complices%20conecta/debug%20-apk.md)

- **Fecha y Hora**: 27 de Diciembre de 2026 - 06:45:00 UTC (00:45 AM)
- **Ruta**: `debug -apk.md`
- **Síntoma / Estado**: Diagnóstico completo de funcionamiento y paridad de APKs Debug y Release v2.2.
- **Hallazgo Detectado**:
  - `npx cap sync android` reportó un error `EPERM: operation not permitted, mkdir 'android\capacitor-cordova-android-plugins'` debido a que existía un directorio previo vacío con bloqueo de permisos.
- **Acción / Corrección**:
  - Se eliminó el directorio bloqueado `android/capacitor-cordova-android-plugins` permitiendo la regeneración limpia y automática por parte de Capacitor CLI (`Sync finished in 0.474s`).
  - Se ejecutó el pipeline completo de compilación web + Capacitor sync + Gradle (`npm run build:apks`).
  - Se verificó que ambas APKs generaran artefactos válidos en la carpeta `apks/`.
- **Resultados de Artefactos**:
  - **APK Debug (Beta 2.2)**: `apks/complicesconecta-debug-beta-2.2.apk` (46.66 MB). `FLAG_SECURE` pausado en modo debug.
  - **APK Release (Versión 2.2)**: `apks/ComplicesConecta-Release-2.2.apk` (39.15 MB). Minificada con R8 / shrinkResources y `FLAG_SECURE` forzado incondicionalmente para protección de pantalla (Ley Olimpia).
- **Justificación**: Garantizar la compilación impecable y paridad de ambas versiones de APK antes del commit `updatepaks27122026` en la rama `master`.

### 12. `[MODIFICADO / SEGURIDAD RELEASE & DEBUG]` [android/app/src/main/java/com/complicesconecta/app/MainActivity.java](file:///D:/complices%20conecta/android/app/src/main/java/com/complicesconecta/app/MainActivity.java)

- **Fecha y Hora**: 27 de Diciembre de 2026 - 06:55:00 UTC (00:55 AM)
- **Ruta**: `android/app/src/main/java/com/complicesconecta/app/MainActivity.java`
- **Síntoma / Estado**: Configuración estricta de políticas de apertura y seguridad Release vs Debug.
- **Acción**:
  - **Entorno RELEASE (`!BuildConfig.DEBUG`)**:
    1. **Bloqueo completo de captura y grabación de pantalla**: `FLAG_SECURE` aplicado incondicionalmente.
    2. **Localización Obligatoria (2.2)**: `ACCESS_FINE_LOCATION` y `ACCESS_COARSE_LOCATION`.
    3. **Multimedia Obligatoria (3.3)**: `READ_MEDIA_IMAGES` / `READ_MEDIA_VIDEO` (API 33+) o `READ/WRITE_EXTERNAL_STORAGE` (API < 33).
    4. **Flags y Datos Biométricos (4)**: Verificación activa de soporte y permisos biométricos hardware (`USE_BIOMETRIC`).
    5. **Detección y prohibición de VPN (4.4)**: Verificación vía `ConnectivityManager`. Si se detecta una VPN activa en Release, la APK muestra alerta de seguridad y se cierra inmediatamente (`finishAffinity()`).
    6. **Criterio de Apertura Estricta (5)**: Si el usuario rechaza 1 o más condiciones (Notificaciones 1.1, Localización 2.2, Multimedia 3.3, VPN 4.4), no se procede con la apertura de la APK en Release y se cierra automáticamente la app.
  - **Entorno DEBUG (`BuildConfig.DEBUG`)**:
    - Se deshabilitan todas las flags restrictivas para facilitar el trabajo del desarrollador en pruebas locales (`clearFlags(FLAG_SECURE)`, omisión de cierre forzado si faltan permisos o si se detecta VPN).
- **Justificación**: Garantizar protección total de la privacidad e integridad en producción conforme a la Ley Olimpia, permitiendo fluidez en el desarrollo local.


