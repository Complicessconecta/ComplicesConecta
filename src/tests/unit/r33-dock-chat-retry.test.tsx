/**
 * RONDA 33 (stream D) — el dock reintenta UN fallo transitorio del
 * chunk, como ya hacía la ruta.
 *
 * Hallazgo (P-28, captura viva 2026-11-28 21:13–21:18 CST, preview
 * PR #94): el dock falla en 5–10 s ("No se pudo cargar el chat") y
 * "Abrir en página completa" carga /chat-intimo AL INSTANTE. La
 * asimetría estaba en el loader, no en el módulo:
 *
 * - La ruta usa `lazyWithDefault` (src/App.tsx:77-78), que reintenta
 *   el import UNA vez ante rechazo (src/utils/lazyWithDefault.ts:
 *   `.catch(() => importer())`) y no tiene tope: un fallo transitorio
 *   de descarga se enmascara solo.
 * - El dock usaba `lazy(loadChatModule)` pelado
 *   (src/components/layout/MainLayout.tsx:745): el primer rechazo del
 *   `import()` subía al boundary al instante, sin reintento.
 *
 * Y el reintento manual tampoco podía salvarlo mientras la primera
 * descarga seguía en vuelo: el navegador deduplica el `import()` del
 * mismo chunk, así que el reintento espera LA MISMA descarga y falla
 * cuando esa descarga falla — a los 5–10 s, no a los 10 s del tope ni
 * a los 12 s del vigilante (ningún temporizador del código dispara a
 * 5–10 s; el único camino a un error tan rápido es el rechazo del
 * `import()` compartido). La descarga fresca solo llega cuando el
 * import anterior ya rechazó (el mapa de módulos queda limpio) — que
 * es justo lo que hace "Abrir en página completa" después del fallo.
 *
 * El fix (src/lib/intimateChat.ts): un reintento ante rechazo del
 * import DENTRO del mismo tope de 10 s — la carrera no se alarga, el
 * spinner sigue sin poder pasar de ~10 s y el vigilante de 12 s sigue
 * cubriendo. Solo se reintenta el rechazo: si vence el tope, la
 * descarga sigue en curso y reintentarla sería esperar la misma.
 *
 * Cobertura:
 * 1. Un fallo transitorio (primer import rechaza, segundo resuelve)
 *    resuelve con 2 intentos y dentro del tope — FAIL antes del fix
 *    (sin reintento, el primer rechazo sube directo).
 * 2. Un fallo persistente sigue rechazando (el panel de error no se
 *    esconde) y solo consume 2 intentos.
 * 3. Un chunk colgado (nunca resuelve ni rechaza) sigue rechazando
 *    por el tope a los 10 s, con UN solo intento: el presupuesto no
 *    se alargó.
 * 4. Mecanismo del 5–10 s: un rechazo del import llega en
 *    milisegundos, no a los 10 s del tope. (El "compartido" entre
 *    precarga y dock — dos llamadas, un import en vuelo — no se pudo
 *    reproducir bajo el runner de vitest, que no deduplica imports
 *    concurrentes mockeados; ver la NOTA dentro del test 4. La mitad
 *    temporal sí se prueba aquí; el compartir se apoya en la
 *    especificación y en `src/utils/lazyWithTimeout.ts`.)
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { CHAT_LOAD_TIMEOUT_MS } from "@/lib/intimateChat";

beforeEach(() => {
  vi.useRealTimers();
});

/** Carga loadChatModule fresco con "@/pages/Chat" mockeado. */
const loadWithMockedChat = async (
  factory: () => unknown,
): Promise<typeof import("@/lib/intimateChat")> => {
  vi.resetModules();
  vi.doMock("@/pages/Chat", factory);
  return import("@/lib/intimateChat");
};

const CHUNK_FETCH_ERROR = "Failed to fetch dynamically imported module";

describe("R33-D: el dock reintenta un fallo transitorio del chunk", () => {
  it("un fallo transitorio resuelve en el segundo intento, dentro del tope", async () => {
    vi.useFakeTimers();
    let attempts = 0;
    const { loadChatModule } = await loadWithMockedChat(() => {
      attempts += 1;
      if (attempts === 1) {
        return Promise.reject(new Error(CHUNK_FETCH_ERROR));
      }
      return Promise.resolve({ default: () => null });
    });
    const pending = loadChatModule();
    let resolved: unknown;
    let failure: unknown;
    pending.then(
      (mod) => {
        resolved = mod;
      },
      (err) => {
        failure = err;
      },
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(failure).toBeUndefined();
    expect(typeof (resolved as { default: unknown }).default).toBe(
      "function",
    );
    expect(attempts).toBe(2);
    vi.useRealTimers();
    vi.resetModules();
    vi.doUnmock("@/pages/Chat");
  });

  it("un fallo persistente sigue rechazando (el panel de error no se esconde)", async () => {
    vi.useFakeTimers();
    let attempts = 0;
    const { loadChatModule } = await loadWithMockedChat(() => {
      attempts += 1;
      return Promise.reject(new Error(CHUNK_FETCH_ERROR));
    });
    const pending = loadChatModule();
    let resolved: unknown;
    let failure: unknown;
    pending.then(
      (mod) => {
        resolved = mod;
      },
      (err) => {
        failure = err;
      },
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(resolved).toBeUndefined();
    expect(failure).toBeInstanceOf(Error);
    // Vitest envuelve el error de una factoría que rechaza en su
    // propio "[vitest] There was an error when mocking a module"
    // (misma nota en r31-chat-intimo.test.tsx): lo que importa es
    // que rechaza ANTES del tope (solo se avanzaron 0 ms) y con el
    // error de descarga, no con el timeout.
    expect((failure as Error).message).toMatch(
      /Failed to fetch|There was an error when mocking a module/,
    );
    // Como mucho el intento original + UN reintento, no un bucle.
    // (Solo `<= 2`, no `=== 2`: el runner de vitest puede invocar
    // la factoría del mock una vez extra según el estado de los
    // tests anteriores — observado en la corrida FAIL-before, donde
    // este test pasó sin el fix en el archivo completo pero falló
    // aislado con attempts === 1. El conteo exacto lo fija el test 1.)
    expect(attempts).toBeLessThanOrEqual(2);
    vi.useRealTimers();
    vi.resetModules();
    vi.doUnmock("@/pages/Chat");
  });

  it("un chunk colgado sigue rechazando por el tope a los 10 s (RONDA 35: era 15 s), con un solo intento", async () => {
    vi.useFakeTimers();
    let attempts = 0;
    const { loadChatModule } = await loadWithMockedChat(() => {
      attempts += 1;
      return new Promise(() => {});
    });
    const pending = loadChatModule();
    const assertion = expect(pending).rejects.toThrow(/timeout/i);
    await vi.advanceTimersByTimeAsync(CHAT_LOAD_TIMEOUT_MS);
    await assertion;
    // Nada rechazó, así que no hubo reintento: el presupuesto de
    // 10 s no se alargó.
    expect(attempts).toBe(1);
    vi.useRealTimers();
    vi.resetModules();
    vi.doUnmock("@/pages/Chat");
  });

  it("mecanismo del 5–10 s: un rechazo del import llega en milisegundos, no a los 10 s del tope", async () => {
    // Lo que este test prueba es el MOMENTO: un rechazo del import
    // (descarga fallida) llega al dock en milisegundos, no a los 10 s
    // del tope ni a los 12 s del vigilante — por eso la captura P-28
    // vio el error en 5–10 s.
    //
    // NOTA (2026-11-28): el "compartido" entre precarga y dock (dos
    // llamadas, UN import en vuelo por dedup nativo) NO se pudo
    // reproducir bajo el runner de vitest: con `doMock`, dos imports
    // concurrentes del mismo módulo mockeado NO se deduplican (la
    // factoría corre una vez por llamada) y, tras el rechazo del
    // mock, el reintento de la segunda llamada resolvió con el módulo
    // REAL `Chat` (verificado en una corrida de depuración: la
    // segunda llamada cumplió con `default.name === "Chat"`). Eso es
    // un comportamiento del runner, no del navegador: en el navegador
    // el `import()` del mismo especificador se deduplica por
    // especificación y un import rechazado nunca resuelve con el
    // módulo real al reintentarlo. El compartir, por tanto, se apoya
    // en la especificación y en la documentación del propio repo
    // (`src/utils/lazyWithTimeout.ts`: "el navegador reutiliza esa
    // descarga (el fetch del módulo se deduplica)"), no en este test.
    // Aquí se prueba la mitad temporal con UNA llamada, que el
    // runner sí modela de forma determinista.
    vi.useRealTimers();
    let rejectShared!: (err: Error) => void;
    const sharedImport = new Promise((_resolve, reject) => {
      rejectShared = reject;
    });
    const { loadChatModule } = await loadWithMockedChat(
      () => sharedImport,
    );
    const startedAt = Date.now();
    const pending = loadChatModule();
    // La descarga falla a los ~50 ms (red móvil).
    await new Promise((resolve) => setTimeout(resolve, 50));
    rejectShared(new Error(CHUNK_FETCH_ERROR));
    const settled = await Promise.allSettled([pending]);
    const elapsedMs = Date.now() - startedAt;
    expect(settled[0].status).toBe("rejected");
    // El error llegó en milisegundos: muy por debajo del tope de 10 s
    // y del vigilante de 12 s. Si el error dependiera de algún
    // temporizador del código, habría tardado 10.000 ms.
    expect(elapsedMs).toBeLessThan(5000);
    const reason = (settled[0] as PromiseRejectedResult).reason as Error;
    expect(reason.message).toMatch(
      /Failed to fetch|There was an error when mocking a module/,
    );
    vi.resetModules();
    vi.doUnmock("@/pages/Chat");
  }, 10000);
});
