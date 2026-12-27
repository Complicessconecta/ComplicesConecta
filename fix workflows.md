# Informe de correcciones de workflows

**Fecha y hora del informe:** 2026-12-26 23:41:32 -06:00  
**Rama:** `master`  
**Commit remoto al iniciar:** `b91eee2d` (`fix sonar 26122026`)

## Origen del problema

La revisión encontró cinco consultas asíncronas en `r15-stream-c.test.tsx` que pasaban `{ timeout: 5000 }` como segundo argumento a `findByText` o `findByDisplayValue`. Ese argumento corresponde a las opciones del matcher; las opciones de espera deben ir en el tercer argumento. Por ello, el tipado de Testing Library podía reportar incompatibilidad aunque las aserciones se ejecutaran.

Además, los archivos de configuración heredados declaraban `baseUrl`, opción obsoleta en TypeScript 6, y la configuración de pruebas reemplazaba la lista `lib` sin incluir `ES2022.Error`. Esto impedía tipar `ErrorOptions` (`cause`) en `setup.ts` y en código importado por las pruebas. La configuración específica de pruebas también omitía las declaraciones globales de la aplicación.

## Cambios realizados

| Archivo y ruta                         | Síntoma                                                                                             | Acción                                                                                                             | Justificación                                                                                                         |
| -------------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| `src/tests/unit/r15-stream-c.test.tsx` | Cinco consultas `findBy*` colocaban `timeout` en el argumento incorrecto.                           | Se movieron las opciones de espera al tercer argumento, conservando el timeout de 5 segundos.                      | Ajusta las llamadas a las sobrecargas de Testing Library sin cambiar las condiciones de las pruebas.                  |
| `src/tests/tsconfig.json`              | El alias `@/*` dependía de `baseUrl` heredado y no se cargaban los tipos globales de la aplicación. | Se quitó el `baseUrl` local, se hizo explícito el destino relativo del alias y se incluyó `src/types/global.d.ts`. | Elimina la opción obsoleta y conserva la resolución del alias y los tipos globales.                                   |
| `tsconfig.app.json`                    | Declaraba `baseUrl`, deprecado por TypeScript 6.                                                    | Se eliminó `baseUrl`; se conservó el alias `@/*` relativo al archivo de configuración.                             | Evita la advertencia en la configuración base y mantiene la resolución de imports.                                    |
| `tsconfig.test.json`                   | Declaraba `baseUrl` y su `lib` no incluía `ErrorOptions`.                                           | Se eliminó `baseUrl` y se añadió `ES2022.Error` a `lib`.                                                           | Quita la opción obsoleta y permite tipar `new Error(message, { cause })`, incluido el helper de `src/tests/setup.ts`. |
| `fix workflows.md`                     | No existía el informe solicitado.                                                                   | Archivo nuevo con este reporte.                                                                                    | Deja constancia del origen, los síntomas, las acciones, su justificación y la validación.                             |

## Archivos revisados sin cambios

- `src/features/auth/useAuth.ts`: no se encontraron diagnósticos en el panel de problemas ni en el chequeo de tipos de la aplicación; no se hizo un cambio especulativo.
- `src/tests/setup.ts`: la incompatibilidad de `ErrorOptions` se debía a la biblioteca declarada por la configuración de pruebas; se corrigió en `tsconfig.test.json`, sin alterar la lógica del helper.
- `src/components/ui/primitives/aspect-ratio.tsx`: no se encontraron diagnósticos; no requirió cambios.

**Archivos eliminados:** ninguno.

## Validación

- `npm.cmd run type-check`: correcto.
- `npm.cmd run test -- src/tests/unit/r15-stream-c.test.tsx`: 17 pruebas pasaron. Vitest también registró 9 errores asíncronos (cancelación de animaciones y una carga externa de modelo con respuesta 404); el comando terminó con código 0 porque la configuración actual ignora errores no manejados.
- `npm.cmd run test -- --maxWorkers=1 --reporter=dot`: 95 archivos y 901 pruebas pasaron; 2 archivos y 21 pruebas omitidos. Vitest registró 250 errores asíncronos ignorados y terminó con código 0.
- `npx.cmd prettier --check src/tests/unit/r15-stream-c.test.tsx src/tests/tsconfig.json tsconfig.app.json tsconfig.test.json`: correcto.
- `npx.cmd eslint src/tests/unit/r15-stream-c.test.tsx`: correcto.
- `npx.cmd tsc --noEmit -p src/tests/tsconfig.json`: todavía reporta errores de tipado preexistentes en otros archivos, entre ellos `ThemeProvider.tsx`, pruebas legacy y varios tests unitarios. Este chequeo dedicado no está activado por Vitest (`typecheck.enabled: false`) ni por el script `type-check`; sus errores no pertenecen a los archivos corregidos y no se ocultaron con opciones de compilación.
- El panel de problemas no mostró errores en los cinco archivos solicitados/revisados.

## Publicación solicitada

Se solicitó publicar los cambios en `master` con un mensaje `fix Workflow-<fecha y hora>`. El remoto fue actualizado antes de editar y `master` local coincidía con `origin/master` en `b91eee2d`. Los cambios ajenos que ya estaban en el árbol de trabajo se preservaron y se excluyeron de la publicación.
