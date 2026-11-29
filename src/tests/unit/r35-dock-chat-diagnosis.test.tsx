/**
 * RONDA 35 (stream A, L35) — el panel de error del dock muestra el
 * diagnóstico VISIBLE del intento fallido (motivo + ms + mensaje del
 * error subyacente) + el tope del dock baja de 15 s a 10 s.
 *
 * CONTEXTO: el test dirigido de la ronda 34 (2026-11-29 00:14–00:29
 * CST, navegador del dispositivo, preview fix-ronda34) dio DO NOT
 * MERGE con L34 FAIL 5/5 — el dock falló a ~15 s en TODAS las
 * variantes (frío; variante 1: /chat-intimo carga al instante y el
 * dock vuelve a fallar; cerrar/reabrir en la misma página; espera de
 * 60 s; Reintentar). La recreación del lazy por apertura (r34) NO lo
 * resolvió en vivo y la teoría del lazy envenenado queda DESCARTADA
 * como mecanismo único: con el módulo ya cargado por la página, un
 * import() fresco debería resolver al instante. La línea `[ChatDock]`
 * (motivo + ms) nunca se observó — el navegador del dispositivo no
 * tiene consola — así que el dirigido no pudo decidir entre timeout,
 * descarga, render o vigilante: los cuatro se ven idénticos en el
 * panel ("No se pudo cargar el chat").
 *
 * ANÁLISIS (ver ~/workspace/r35-patches/stream-a-l35.md): NO hay
 * mecanismo en código. Dock y /chat-intimo importan el MISMO módulo
 * (`@/pages/Chat`) del MISMO chunk (`pages-chat`) con el MISMO loader
 * (`loadChatModule`), la MISMA prop (`embedded`) y los MISMOS
 * proveedores; `Chat.tsx` no tiene temporizadores, no suspende, no
 * lee el pathname y sus únicos `throw` viven en handlers de galería,
 * no en el render. Un import fresco de un módulo en caché no puede
 * tardar 10 s ni fallar. El entregable honesto es, por tanto, el
 * diagnóstico visible — que hace medible el próximo dirigido — más
 * dos cambios pequeños con mecanismo propio:
 *
 * 1. El vigilante ya NO pisa el diagnóstico del boundary (residual
 *    r34): si el boundary capturó el error, el temporizador de 12 s
 *    no registra segunda línea `[ChatDock]` ni sustituye el panel.
 * 2. El tope del dock baja de 15 s a 10 s (decisión de Wacko,
 *    refinamiento 2026-11-29): fallar rápido con Reintentar es mejor
 *    UX que un spinner de 15 s. Evidencia: `pages-chat` 90.250 B /
 *    gzip ~24 kB (build r34); TODAS las cargas legítimas observadas
 *    son instantáneas–~2 s; NINGÚN dirigido mostró una descarga
 *    legítima en la ventana 10–15 s (todos los fallos son stalls de
 *    ~50 s o rechazos rápidos de 5–10 s). El tope NO es el fix:
 *    excederlo ya es FAIL en el dirigido. Si el próximo dirigido
 *    muestra "timeout, 10000 ms" seguido de un Reintentar
 *    instantáneo, la descarga necesitó poco más de 10 s y el tope
 *    vuelve a 15 s. Las páginas ImperativeLazyRoute quedan en 15 s
 *    (constante propia, no se tocan).
 *
 * CÓMO LEER EL PANEL en el próximo dirigido:
 * - `Motivo: timeout · 10000 ms` = el import fresco esperó una
 *   descarga que no estaba en el mapa.
 * - `Motivo: descarga · N ms` = el fetch fresco falló (ver el mensaje).
 * - `Motivo: render · N ms` = el módulo cargó pero el render del chat
 *   lanzó (ver el mensaje: es lo que decide entre render y chunk anidado).
 * - `Motivo: vigilante · 12000 ms` = el import ni resolvió ni rechazó.
 *
 * Patrón de los tests: como r34-dock-chat-reopen (relojes REALES para
 * el render del dock — con fake timers el scheduler de React 19 no
 * corre en happy-dom — y factoría del mock con modo) y r33/r34 para
 * `loadChatModule` directo con fake timers. El mock de `@/pages/Chat`
 * rechaza mientras `chatMode === "fail"` y devuelve un stub mientras
 * es `"ok"`.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import {
  CHAT_LOAD_TIMEOUT_MS,
  describeChatLoadError,
  describeChatWatchdogTimeout,
} from "@/lib/intimateChat";

const CHUNK_FETCH_ERROR = "Failed to fetch dynamically imported module";

/** El "módulo ya en el mapa": lo que renderiza el Chat cargado. */
const ChatStub = () => <div>CHAT MONTADO</div>;

/** "fail" = descarga en frío que rechaza; "ok" = módulo disponible. */
let chatMode: "fail" | "ok" = "fail";

/** Carga ChatDock fresco con "@/pages/Chat" mockeado. */
const loadDockWithMockedChat = async () => {
  vi.resetModules();
  vi.doMock("@/pages/Chat", () => {
    if (chatMode === "fail") {
      return Promise.reject(new Error(CHUNK_FETCH_ERROR));
    }
    return Promise.resolve({ default: ChatStub });
  });
  return import("@/components/layout/MainLayout");
};

beforeEach(() => {
  vi.useRealTimers();
  chatMode = "fail";
});

afterEach(() => {
  vi.resetModules();
  vi.doUnmock("@/pages/Chat");
});

describe("R35-A: el tope del dock es 10 s (era 15 s)", () => {
  it("CHAT_LOAD_TIMEOUT_MS es 10000", () => {
    expect(CHAT_LOAD_TIMEOUT_MS).toBe(10000);
  });

  it("un tope agotado lleva (timeout, 10000 ms) en el mensaje", async () => {
    vi.useFakeTimers();
    vi.resetModules();
    vi.doMock("@/pages/Chat", () => new Promise(() => {}));
    const { loadChatModule } = await import("@/lib/intimateChat");
    const assertion = expect(loadChatModule()).rejects.toThrow(
      /Chat chunk \(timeout, 10000 ms\): Chat chunk timeout/,
    );
    await vi.advanceTimersByTimeAsync(CHAT_LOAD_TIMEOUT_MS);
    await assertion;
    vi.useRealTimers();
    vi.resetModules();
    vi.doUnmock("@/pages/Chat");
  });
});

describe("R35-A: describeChatLoadError clasifica el intento fallido", () => {
  it("timeout: (timeout, 10000 ms) con el mensaje original detrás", () => {
    const diagnosis = describeChatLoadError(
      new Error(
        "Chat chunk (timeout, 10000 ms): Chat chunk timeout (10000 ms sin resolver)",
      ),
    );
    expect(diagnosis.kind).toBe("timeout");
    expect(diagnosis.elapsedMs).toBe(10000);
    expect(diagnosis.detail).toContain("Chat chunk timeout");
  });

  it("descarga: (descarga, N ms) con el mensaje del fetch detrás", () => {
    const diagnosis = describeChatLoadError(
      new Error(
        `Chat chunk (descarga, 42 ms): ${CHUNK_FETCH_ERROR}`,
      ),
    );
    expect(diagnosis.kind).toBe("descarga");
    expect(diagnosis.elapsedMs).toBe(42);
    expect(diagnosis.detail).toContain("Failed to fetch");
  });

  it("render: un error sin el envoltorio es 'render', con ms desde el intento", () => {
    const startedAt = Date.now() - 250;
    const diagnosis = describeChatLoadError(
      new Error("Cannot read properties of undefined (reading 'map')"),
      startedAt,
    );
    expect(diagnosis.kind).toBe("render");
    expect(diagnosis.elapsedMs).not.toBeNull();
    expect(diagnosis.elapsedMs as number).toBeGreaterThanOrEqual(250);
    expect(diagnosis.elapsedMs as number).toBeLessThan(5000);
    expect(diagnosis.detail).toContain("Cannot read properties");
  });

  it("render: sin instante de intento, los ms quedan en null (no se inventan)", () => {
    const diagnosis = describeChatLoadError(new Error("boom"));
    expect(diagnosis.kind).toBe("render");
    expect(diagnosis.elapsedMs).toBeNull();
    expect(diagnosis.detail).toBe("boom");
  });

  it("vigilante: 12000 ms, sin error capturado, con su propio mensaje", () => {
    const diagnosis = describeChatWatchdogTimeout(
      CHAT_LOAD_TIMEOUT_MS + 2000,
    );
    expect(diagnosis.kind).toBe("vigilante");
    expect(diagnosis.elapsedMs).toBe(12000);
    expect(diagnosis.detail).toContain("12000 ms");
  });
});

describe("R35-A: el panel de error del dock muestra el diagnóstico visible", () => {
  it("fallo de descarga: 'Motivo: descarga' + ms + mensaje, con Reintentar y Abrir en página completa", async () => {
    const { ChatDock } = await loadDockWithMockedChat();

    render(
      <MemoryRouter>
        <ChatDock isOpen onClose={() => {}} />
      </MemoryRouter>,
    );
    expect(
      await screen.findByText(
        "No se pudo cargar el chat",
        {},
        { timeout: 5000 },
      ),
    ).toBeTruthy();
    // El diagnóstico es visible en el propio panel (no solo en consola).
    expect(screen.getByText(/Motivo: descarga/)).toBeTruthy();
    expect(screen.getByText(/· \d+ ms/)).toBeTruthy();
    // Vitest envuelve el error de una factoría que rechaza en su
    // propio "[vitest] There was an error when mocking a module"
    // (misma nota que r33/r34): lo que importa es que el mensaje del
    // error subyacente se muestra, sea el de descarga o el envoltorio.
    expect(
      screen.getByText(/Failed to fetch|\[vitest\] There was an error/),
    ).toBeTruthy();
    expect(screen.getByText("Reintentar")).toBeTruthy();
    expect(screen.getByText("Abrir en página completa")).toBeTruthy();
  }, 30000);

  it("camino caliente: el chat carga y NO aparece ningún diagnóstico", async () => {
    chatMode = "ok";
    const { ChatDock } = await loadDockWithMockedChat();

    render(
      <MemoryRouter>
        <ChatDock isOpen onClose={() => {}} />
      </MemoryRouter>,
    );
    expect(
      await screen.findByText("CHAT MONTADO", {}, { timeout: 5000 }),
    ).toBeTruthy();
    expect(screen.queryByText(/Motivo:/)).toBeNull();
    expect(screen.queryByText("No se pudo cargar el chat")).toBeNull();
  }, 30000);

  it("fallo de render: el módulo carga pero su render lanza → 'Motivo: render' con el mensaje", async () => {
    vi.resetModules();
    vi.doMock("@/pages/Chat", () => ({
      default: () => {
        throw new Error("Chat render roto (stub de prueba)");
      },
    }));
    const { ChatDock } = await import("@/components/layout/MainLayout");

    render(
      <MemoryRouter>
        <ChatDock isOpen onClose={() => {}} />
      </MemoryRouter>,
    );
    expect(
      await screen.findByText(
        "No se pudo cargar el chat",
        {},
        { timeout: 5000 },
      ),
    ).toBeTruthy();
    // No es timeout ni descarga: el boundary atrapó el throw del
    // render y el panel lo dice, con el mensaje crudo.
    expect(screen.getByText(/Motivo: render/)).toBeTruthy();
    expect(screen.getByText(/Chat render roto/)).toBeTruthy();
    expect(screen.getByText("Reintentar")).toBeTruthy();
  }, 30000);

  it("timeout a los 10 s: el panel dice 'Motivo: timeout' con ~10000 ms y el vigilante NO lo pisa a los 12 s", async () => {
    const consoleSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    try {
      vi.resetModules();
      vi.doMock("@/pages/Chat", () => new Promise(() => {}));
      const { ChatDock } = await import("@/components/layout/MainLayout");

      render(
        <MemoryRouter>
          <ChatDock isOpen onClose={() => {}} />
        </MemoryRouter>,
      );
      expect(screen.getByText("Cargando chat…")).toBeTruthy();

      // El boundary dispara a los 10 s (tope r35): el panel lleva el
      // diagnóstico del intento, no el genérico.
      expect(
        await screen.findByText(/Motivo: timeout/, {}, { timeout: 15000 }),
      ).toBeTruthy();
      // Los ms son los MEDIDOS (Date.now() bajo relojes reales): el
      // temporizador puede disparar unos ms tarde con la VM cargada,
      // así que se fija un rango, no el valor exacto (el exacto
      // 10000 lo fija el test con fake timers de arriba). El rango
      // sigue discriminando contra el tope viejo de 15 s. El límite
      // inferior es 9990, no 10000: el temporizador puede disparar
      // 1 ms ANTES (corrida FULL r35: 9999 ms medidos) por la
      // granularidad de Date.now()/setTimeout.
      const motivoEl = screen.getByText(/Motivo: timeout/);
      const msMatch = /· (\d+) ms/.exec(motivoEl.textContent ?? "");
      expect(msMatch).not.toBeNull();
      const shownMs = Number(msMatch?.[1]);
      expect(shownMs).toBeGreaterThanOrEqual(9990);
      expect(shownMs).toBeLessThan(13000);
      expect(screen.getByText(/Chat chunk timeout/)).toBeTruthy();

      // Esperar más allá del vigilante (12 s desde la apertura): el
      // diagnóstico del boundary debe SEGUIR ahí — sin el fix r35 el
      // vigilante registraba su segunda línea `[ChatDock]` y ponía
      // su panel (`Motivo: vigilante`). Margen amplio a propósito:
      // en esta VM los temporizadores de pared se retrasan.
      await new Promise((resolve) => setTimeout(resolve, 5000));
      expect(screen.getByText(/Motivo: timeout/)).toBeTruthy();
      expect(screen.queryByText(/Motivo: vigilante/)).toBeNull();

      // UNA sola línea `[ChatDock]` por intento: la del boundary. La
      // del vigilante ("el chat no montó en") no debe aparecer.
      const chatDockLines = consoleSpy.mock.calls.filter((call) =>
        String(call[0]).includes("[ChatDock]"),
      );
      expect(chatDockLines).toHaveLength(1);
      expect(String(chatDockLines[0][0])).toContain(
        "[ChatDock] no se pudo cargar el chat:",
      );
    } finally {
      consoleSpy.mockRestore();
    }
  }, 30000);

  it("cableado: carga imperativa en efecto, segunda red en tope + 2 s con ms medidos y precarga a 10 s (RONDA 36: sin lazy ni onCatch)", async () => {
    const { readFileSync } = await import("node:fs");
    const { fileURLToPath } = await import("node:url");
    const path = await import("node:path");
    const mainLayout = readFileSync(
      path.join(
        path.dirname(fileURLToPath(import.meta.url)),
        "..",
        "..",
        "components/layout/MainLayout.tsx",
      ),
      "utf-8",
    );
    // El panel renderiza el diagnóstico.
    expect(mainLayout).toContain("Motivo: {diagnosis.kind}");
    expect(mainLayout).toContain("describeChatLoadError(");
    expect(mainLayout).toContain("describeChatWatchdogTimeout(");
    // RONDA 36: el dock ya no usa lazy + Suspense + vigilante — la
    // carga es imperativa (import en efecto + estado) y la segunda
    // red vive en el mismo efecto con ms REALES de pared. El boundary
    // ya no avisa a ChatDock (no hay vigilante del Suspense que
    // respetar) y el intento se mide desde el estado de carga.
    expect(mainLayout).toContain("void loadChatModule().then(");
    expect(mainLayout).toContain("describeChatWatchdogTimeout(wallMs)");
    expect(mainLayout).not.toContain("boundaryErrorRef");
    expect(mainLayout).not.toContain("onCatch");
    expect(mainLayout).toContain("attemptStartedAt={loadState.startedAt}");
    // La segunda red sigue siendo tope + 2 s (10 s + 2 s = 12 s).
    expect(mainLayout).toContain("CHAT_LOAD_TIMEOUT_MS + 2000");
    // La precarga acota a 10 s (era 15 s).
    expect(mainLayout).toContain("espera a 10 s");
    expect(mainLayout).not.toContain("espera a 15 s");
    // El tope nuevo vive en intimateChat.
    const intimateChat = readFileSync(
      path.join(
        path.dirname(fileURLToPath(import.meta.url)),
        "..",
        "..",
        "lib/intimateChat.ts",
      ),
      "utf-8",
    );
    expect(intimateChat).toContain("CHAT_LOAD_TIMEOUT_MS = 10000");
    expect(intimateChat).toContain("describeChatLoadError");
  });
});
