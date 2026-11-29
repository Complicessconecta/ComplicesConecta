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
 * 1. Esta función acota la espera a 15 s: si el chunk no llega, el
 *    error sube al boundary del dock / de /chat-intimo, que ofrece
 *    "Reintentar" (para entonces la descarga en segundo plano suele
 *    haber terminado y resuelve al instante) y "Abrir en página
 *    completa" (/chat-intimo, mismo chunk ya caliente). El spinner ya
 *    no puede pasar de ~15 s.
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
 * 2. MainLayout precarga el chunk AL MONTAR, no a los 2 s ni en idle:
 *    en cuanto entra a cualquier página, la descarga ya corre y el
 *    dock la encuentra caliente.
 * 3. RONDA 33 (stream D): UN reintento ante rechazo del import,
 *    dentro del mismo tope de 15 s (ver loadChatModule): el mismo que
 *    el loader de ruta lazyWithDefault. El de la ronda 7 solo cubría
 *    el rechazo y alargaba el stall porque NO tenía tope; este no
 *    alarga nada (la carrera sigue siendo de 15 s) y el reintento
 *    manual sigue siendo el botón del boundary, que recrea el lazy
 *    (ver ChatIntimo / ChatDock).
 */
export const CHAT_LOAD_TIMEOUT_MS = 15000;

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
    // va DENTRO del mismo tope de 15 s (la carrera no se alarga: el
    // spinner sigue sin poder pasar de ~15 s): si el primer import
    // sigue pendiente, el segundo lo comparte (dedup nativo del
    // navegador, sin descarga extra); si ya rechazó, el mapa de
    // módulos quedó limpio y el segundo import es una descarga fresca.
    // Solo se reintenta el rechazo: si vence el tope, la descarga
    // sigue en curso y reintentarla sería esperar la misma descarga.
    const attempt = importChatChunk().catch(() => importChatChunk());
    return await Promise.race([attempt, timeout]);
  } catch (error) {
    // RONDA 34: el error lleva el motivo y el tiempo del intento —
    // `timeout` (la carrera agotó los 15 s contra una descarga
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
