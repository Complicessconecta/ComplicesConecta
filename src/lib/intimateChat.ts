import type { ComponentType } from "react";

/**
 * Apertura del dock de Chat Íntimo (MainLayout).
 *
 * El estado del dock vive en MainLayout y se cierra al cambiar de ruta,
 * así que la apertura desde otra página (/requests, /chat-intimo) es por
 * evento de ventana, no por navegación: navegar cerraría el dock antes
 * de que se viera. MainLayout escucha este evento y pone isChatOpen.
 */
export const OPEN_INTIMATE_CHAT_EVENT = "complices:open-chat-intimo";

export function openIntimateChat(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(OPEN_INTIMATE_CHAT_EVENT));
}

/**
 * CAUSA RAÍZ del "Cargando chat…" >8 s del dock (ronda 8, punto 5).
 *
 * El "Cargando chat…" del dock (y de /chat-intimo) es el fallback del
 * `Suspense` del `import("@/pages/Chat")`: nada dentro del Chat
 * suspende (ni `useFeatures`, ni `useRealtimeChat`, ni los efectos de
 * modo demo/producción — todos corren DESPUÉS de montar). El fallback
 * solo se ve mientras descarga el chunk `pages-chat`: 1.578 kB
 * (428 kB gzip, medido en el build local de esta ronda).
 *
 * El dock es el PRIMER contacto del usuario con ese chunk en casi
 * todas las páginas (píldora "Abrir Chat" / botón "Chat Íntimo" de
 * /requests), así que el dock paga la descarga en frío. La única
 * precarga era la de MainLayout (2 s de temporizador o
 * `requestIdleCallback`): una carrera que pierde siempre que el
 * usuario abre el chat en los primeros segundos o con la página
 * ocupada (móvil), y que además no cubre la descarga en sí, solo su
 * inicio. El `CodeSplittingManager` tiene un preload de /chat, pero
 * el componente no está montado en ningún lado: nunca corre. Y una
 * descarga lenta NUNCA rechaza el `import()`: el reintento de la
 * ronda 7 (800 ms, solo ante rechazo) no se disparaba y el spinner no
 * tenía cota superior ni salida.
 *
 * Por eso la página /chat-intimo "funcionaba" en el test: al navegar
 * a ella, la descarga que el dock había empezado seguía en segundo
 * plano y ya estaba en la caché de módulos, así que resolvía al
 * instante. No es un problema de tema (pasaba en claro y oscuro) ni
 * del evento ni del boundary: es chunk frío + espera sin cota.
 *
 * El arreglo (las tres piezas van juntas):
 * 1. Esta función acota la espera a 10 s: si el chunk no llega, el
 *    error sube al boundary del dock / de /chat-intimo, que ofrece
 *    "Reintentar" (para entonces la descarga en segundo plano suele
 *    haber terminado y resuelve al instante) y "Abrir en página
 *    completa" (/chat-intimo, mismo chunk ya caliente). El spinner ya
 *    no puede pasar de ~10 s.
 *    RONDA 31: el tope era 6 s y el test dirigido 2026-11-28
 *    13:42–13:54 CST lo cruzó dos veces seguidas (apertura +
 *    Reintentar, mismo error). Medido en el build real, la carga en
 *    frío del chat NO es solo `pages-chat` (89,70 kB, gzip 24 kB):
 *    importa estáticamente `pages-large` (2,5 MB, gzip 642 kB) por
 *    4 módulos compartidos con ProfileSingle — ~666 kB gzip +
 *    parseo de 2,59 MB de JS, que en el teléfono supera los 6 s (y
 *    el reintento re-corre la MISMA descarga en vuelo con otra
 *    carrera de 6 s, así que falla igual). La ronda 31 mueve esos 4
 *    módulos a `shared-core` (vite.config.ts) — y Chat.tsx +
 *    PrivateGallery.tsx importan sus servicios por ruta directa,
 *    sin el barril `@/services/social` (que retenía otros 12
 *    módulos con efecto lateral en pages-large) — y sube el tope
 *    a 15 s, el mismo de los ImperativeLazyRoute de /feed, /profiles y
 *    /ai-help: un chunk lento-pero-sano ya no muestra el error, y
 *    un fallo genuino sigue rechazando (el panel no se esconde).
 *    RONDA 35: el tope baja de 15 s a 10 s (decisión de Wacko,
 *    refinamiento 2026-11-29 — fallar rápido con Reintentar es mejor
 *    UX que un spinner de 15 s; nadie espera 20–25 s para abrir un
 *    chat). Evidencia: `pages-chat` mide 90.250 B (gzip ~24 kB, build
 *    r34) y TODAS las cargas legítimas observadas en los dirigidos
 *    son instantáneas–~2 s (nube, /chat-intimo, dock caliente; /feed
 *    4,4 kB en ~2 s en la misma sesión lenta, r32); NINGÚN dirigido
 *    mostró una descarga legítima completando en la ventana 10–15 s
 *    — todos los fallos son stalls (la misma descarga tarda ~50 s de
 *    pared, r31/r32) o rechazos rápidos (5–10 s, P-28). El tope NO es
 *    el fix (excederlo ya es FAIL en el dirigido); es solo el tope de
 *    espera. El diagnóstico visible del panel (`describeChatLoadError`,
 *    abajo) es lo que mide este número en vivo: si el próximo dirigido
 *    muestra "timeout, 10000 ms" seguido de un Reintentar instantáneo,
 *    la descarga necesitó poco más de 10 s y el tope vuelve a 15 s.
 *    Las páginas completas (ImperativeLazyRoute) quedan en 15 s: usan
 *    su propia constante (`IMPERATIVE_LAZY_CHUNK_TIMEOUT_MS`) y no se
 *    tocan.
 * 2. MainLayout precarga el chunk AL MONTAR, no a los 2 s ni en idle:
 *    en cuanto entra a cualquier página, la descarga ya corre y el
 *    dock la encuentra caliente.
 * 3. RONDA 33 (stream D): UN reintento ante rechazo del import,
 *    dentro del mismo tope de 10 s (ver loadChatModule): el mismo que
 *    el loader de ruta lazyWithDefault. El de la ronda 7 solo cubría
 *    el rechazo y alargaba el stall porque NO tenía tope; este no
 *    alarga nada (la carrera sigue siendo de 10 s) y el reintento
 *    manual sigue siendo el botón del boundary, que recrea el lazy
 *    (ver ChatIntimo / ChatDock).
 */
export const CHAT_LOAD_TIMEOUT_MS = 10000;

type ChatModule = {
  default: ComponentType<{ embedded?: boolean }>;
};

function importChatChunk(): Promise<ChatModule> {
  return import("@/pages/Chat") as Promise<ChatModule>;
}

export async function loadChatModule(): Promise<ChatModule> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  // RONDA 34: marca de tiempo del intento y si venció el tope. El
  // error que sube lleva el motivo y el tiempo del intento (ver el
  // `catch`): es la evidencia que distingue un tope agotado contra
  // una descarga pendiente de un fallo de descarga — la línea
  // `[ChatDock]` / `[ChatIntimo]` que lo registra la pone quien
  // llama (boundary o precarga), no el loader.
  const startedAt = Date.now();
  let timedOut = false;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        timedOut = true;
        reject(
          new Error(
            `Chat chunk timeout (${CHAT_LOAD_TIMEOUT_MS} ms sin resolver)`,
          ),
        );
      }, CHAT_LOAD_TIMEOUT_MS);
    });
    // RONDA 33 (stream D): UN reintento ante RECHAZO del import, el
    // mismo que el loader de ruta lazyWithDefault (src/App.tsx:77-78,
    // src/utils/lazyWithDefault.ts: `.catch(() => importer())`). Sin
    // él, un fallo transitorio de descarga del chunk rechazaba el
    // import y el dock mostraba el error al instante, mientras la
    // ruta lo enmascaraba con su reintento automático (P-28: el dock
    // falla en 5-10 s y /chat-intimo carga al instante). El reintento
    // va DENTRO del mismo tope de 10 s (la carrera no se alarga: el
    // spinner sigue sin poder pasar de ~10 s): si el primer import
    // sigue pendiente, el segundo lo comparte (dedup nativo del
    // navegador, sin descarga extra); si ya rechazó, el mapa de
    // módulos quedó limpio y el segundo import es una descarga fresca.
    // Solo se reintenta el rechazo: si vence el tope, la descarga
    // sigue en curso y reintentarla sería esperar la misma descarga.
    const attempt = importChatChunk().catch(() => importChatChunk());
    return await Promise.race([attempt, timeout]);
  } catch (error) {
    // RONDA 34: el error lleva el motivo y el tiempo del intento —
    // `timeout` (la carrera agotó los 10 s contra una descarga
    // pendiente) o `descarga` (el `import()` rechazó) — con los ms
    // desde que empezó el intento. El mensaje original se conserva
    // íntegro detrás, así que las aserciones existentes sobre él
    // (`/timeout/i`, `/Failed to fetch/`) siguen valiendo. Quien
    // registra la línea `[ChatDock]` / `[ChatIntimo]` es el boundary
    // o la precarga que recibe este error, no el loader: UNA línea
    // por intento fallido, con el motivo y el tiempo en el mensaje.
    const elapsedMs = Date.now() - startedAt;
    const kind = timedOut ? "timeout" : "descarga";
    const originalMessage =
      error instanceof Error ? error.message : String(error);
    throw new Error(
      `Chat chunk (${kind}, ${elapsedMs} ms): ${originalMessage}`,
      // RONDA 34 (cierre): la regla `preserve-caught-error` exige
      // conservar el error original como `cause` del nuevo.
      { cause: error },
    );
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/**
 * RONDA 35 (stream A, L35) — diagnóstico del intento fallido, para
 * mostrarlo VISIBLE en el panel de error del dock.
 *
 * El navegador del dispositivo no tiene consola: la línea `[ChatDock]`
 * (motivo + ms) que las rondas 33–34 prepararon nunca llegó al test
 * dirigido. El panel de error del dock es el único sitio que el
 * tester SÍ ve, así que el diagnóstico vive ahí: motivo + ms +
 * mensaje del error subyacente.
 *
 * `kind`:
 * - `timeout`: la carrera agotó el tope contra una descarga pendiente
 *   (el import fresco esperó una descarga que no estaba en el mapa).
 * - `descarga`: el `import()` rechazó (el fetch fresco falló).
 * - `render`: el error NO viene del import del dock — el módulo cargó
 *   (o el fallo está en el render del chat); el `detail` trae el
 *   mensaje crudo, que es lo que decide entre un throw de render y
 *   un fallo de un chunk anidado.
 * - `vigilante`: la segunda red del efecto de ChatDock (ver
 *   MainLayout) disparó porque el loader no se asentó en el tope +
 *   2 s de pared: el import ni resolvió ni rechazó (ver
 *   `describeChatWatchdogTimeout`). RONDA 36: los ms son los REALES
 *   medidos desde la apertura (`Date.now() - startedAt`), no la
 *   constante del tope + 2 s.
 *
 * `elapsedMs` sale del mensaje envuelto para `timeout`/`descarga`
 * (el loader ya lo midió); para `render` se mide desde
 * `attemptStartedAtMs` (el instante en que se abrió el intento) si
 * se pasa, o queda en `null`.
 */
export type ChatLoadDiagnosisKind =
  "timeout" | "descarga" | "render" | "vigilante";

export interface ChatLoadDiagnosis {
  kind: ChatLoadDiagnosisKind;
  /** ms desde que empezó el intento; null si no se pudo medir. */
  elapsedMs: number | null;
  /** Mensaje del error subyacente, sin truncar (el panel lo recorta al mostrar). */
  detail: string;
}

const CHAT_CHUNK_ERROR_PATTERN =
  /^Chat chunk \((timeout|descarga), (\d+) ms\): ([\s\S]*)$/;

export function describeChatLoadError(
  error: unknown,
  attemptStartedAtMs?: number,
): ChatLoadDiagnosis {
  const raw = error instanceof Error ? error.message : String(error);
  const match = CHAT_CHUNK_ERROR_PATTERN.exec(raw);
  if (match) {
    return {
      kind: match[1] as "timeout" | "descarga",
      elapsedMs: Number(match[2]),
      // El grupo 3 existe si el regex casó (es el resto del mensaje);
      // el `?? raw` es solo para el type-check (índice posiblemente
      // indefinido con `noUncheckedIndexedAccess`).
      detail: match[3] ?? raw,
    };
  }
  return {
    kind: "render",
    elapsedMs:
      typeof attemptStartedAtMs === "number"
        ? Math.max(0, Date.now() - attemptStartedAtMs)
        : null,
    detail: raw,
  };
}

/**
 * Diagnóstico del camino de la segunda red: sin error capturado, solo
 * el tiempo REAL de pared desde que empezó el intento (lo mide quien
 * llama: `Date.now() - startedAt`). RONDA 36: antes el panel mostraba
 * la constante del tope + 2 s, que no decía nada del tiempo real — el
 * temporizador pudo disparar tarde y el panel lo ocultaba.
 */
export function describeChatWatchdogTimeout(
  elapsedMs: number,
): ChatLoadDiagnosis {
  return {
    kind: "vigilante",
    elapsedMs,
    detail: `El chat no montó en ${elapsedMs} ms: el import ni resolvió ni rechazó.`,
  };
}
