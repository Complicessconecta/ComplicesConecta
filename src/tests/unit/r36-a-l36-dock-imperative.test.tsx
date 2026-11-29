/**
 * RONDA 36 (stream A, L36) — el dock carga el chat de forma
 * IMPERATIVA (import en efecto + estado), no con React.lazy +
 * Suspense + vigilante.
 *
 * CAUSA RAÍZ (ver ~/workspace/r36-patches/stream-a-l36.md): el
 * dirigido r35 mostró 4/4 "Motivo: vigilante · 12000 ms" — el import
 * ni resolvió ni rechazó en 12 s — mientras /chat-intimo cargaba al
 * instante, incluso con el módulo ya en el mapa (variante b). La
 * carrera de `loadChatModule` se resuelve o rechaza SIEMPRE a los
 * 10 s por su propio temporizador, y el fallback "Cargando chat…"
 * prueba que el lazy llegó a renderizar (su factoría corrió y el
 * temporizador existe): que el vigilante dispare a los 12 s solo
 * puede significar que React no entregó el asentamiento del lazy al
 * árbol commiteado — el retry del Suspense se perdió o llegó tarde.
 *
 * MECANISMO DEMOSTRADO (test "hilo bloqueado", abajo): con el hilo
 * principal bloqueado en la ventana 10 s → 12 s, el temporizador del
 * vigilante dispara ANTES de que React commitee la captura del
 * boundary, su `setLoadTimedOut(true)` desmonta el subárbol
 * suspendido y el retry se descarta — el panel dice "vigilante"
 * aunque el loader ya había agotado su tope a los 10 s. La ventana
 * es de solo 2 s, así que en el teléfono (hilo ocupado: countdowns,
 * animaciones, realtime) el vigilante gana la carrera de forma
 * sistemática (9/9 entre r34 y r35). Es la misma exposición al retry
 * perdido que las rondas 19–34 ya eliminaron de TODAS las rutas con
 * ImperativeLazyRoute; el dock era el último loader lazy + Suspense.
 *
 * EL FIX: el dock ya no suspende — el `import()` corre en un
 * `useEffect` y su asentamiento se observa DIRECTO con `.then` y se
 * commitea con un setState ordinario (no hay ping de Suspense que
 * perder ni retry que retrasar). La segunda red (tope + 2 s) se
 * conserva como estado ordinario en el mismo efecto, con los ms
 * REALES medidos desde la apertura (antes era la constante 12000).
 * Tope del dock sigue en 10 s (decisión de Wacko); panel, botones y
 * diagnóstico visible no cambian.
 *
 * Patrón de los tests: como r35-dock-chat-diagnosis (relojes REALES
 * para el render del dock — con fake timers el scheduler de React 19
 * no corre en happy-dom — y factoría del mock con modo). El bloqueo
 * del hilo usa `Atomics.wait` (duerme el hilo sin quemar CPU).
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

/** Duerme el hilo principal N ms sin quemar CPU (Atomics.wait). */
function sleepSync(ms: number) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

beforeEach(() => {
  vi.useRealTimers();
  chatMode = "fail";
});

afterEach(() => {
  vi.resetModules();
  vi.doUnmock("@/pages/Chat");
  vi.doUnmock("@/lib/intimateChat");
});

describe("R36-A: el dock ya no usa React.lazy + Suspense + vigilante (cableado)", () => {
  it("ChatDock carga de forma imperativa: efecto + estado, sin lazy, sin vigilante del Suspense, con ms de pared medidos", async () => {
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
    // Lo que ya NO existe: el lazy en estado, su recreación por
    // apertura en fase de render, el notificador, los refs del
    // vigilante y el flag que desmontaba el subárbol suspendido.
    expect(mainLayout).not.toContain("lazy(loadChatModule)");
    expect(mainLayout).not.toContain("setChatLazy");
    expect(mainLayout).not.toContain("if (isOpen !== wasOpen)");
    expect(mainLayout).not.toContain("ChatReadyNotifier");
    expect(mainLayout).not.toContain("loadedRef");
    expect(mainLayout).not.toContain("boundaryErrorRef");
    expect(mainLayout).not.toContain("loadTimedOut");
    expect(mainLayout).not.toContain("onCatch");
    // Lo que SÍ existe: el import en efecto + máquina de estados
    // (mismo patrón que ImperativeLazyRoute) y la segunda red con
    // los ms REALES de pared (Date.now() - startedAt), no la
    // constante del tope + 2 s.
    expect(mainLayout).toContain("void loadChatModule().then(");
    expect(mainLayout).toContain('status: "loading"');
    expect(mainLayout).toContain('status: "loaded"');
    expect(mainLayout).toContain('status: "error"');
    expect(mainLayout).toContain("CHAT_LOAD_TIMEOUT_MS + 2000");
    expect(mainLayout).toContain(
      "describeChatWatchdogTimeout(wallMs)",
    );
    // La llamada vieja (constante del tope + 2 s) ya no existe.
    expect(mainLayout).not.toContain("describeChatWatchdogTimeout(\n");
    // El panel y el boundary de render siguen ahí.
    expect(mainLayout).toContain("Motivo: {diagnosis.kind}");
    expect(mainLayout).toContain("ChatDockErrorBoundary");
    expect(mainLayout).toContain("describeChatLoadError(");
    // El tope del dock sigue en 10 s.
    expect(CHAT_LOAD_TIMEOUT_MS).toBe(10000);
  });

  it("describeChatWatchdogTimeout sigue existiendo y formatea los ms medidos que le pasan", () => {
    const diagnosis = describeChatWatchdogTimeout(12503);
    expect(diagnosis.kind).toBe("vigilante");
    expect(diagnosis.elapsedMs).toBe(12503);
    expect(diagnosis.detail).toContain("12503 ms");
  });

  it("describeChatLoadError sigue clasificando timeout / descarga / render", () => {
    expect(
      describeChatLoadError(
        new Error(
          "Chat chunk (timeout, 10000 ms): Chat chunk timeout (10000 ms sin resolver)",
        ),
      ).kind,
    ).toBe("timeout");
    expect(
      describeChatLoadError(
        new Error(`Chat chunk (descarga, 42 ms): ${CHUNK_FETCH_ERROR}`),
      ).kind,
    ).toBe("descarga");
    expect(describeChatLoadError(new Error("boom")).kind).toBe("render");
  });
});

describe("R36-A: el dock imperativo carga, falla y reintenta como antes", () => {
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
    expect(screen.getByText(/Motivo: descarga/)).toBeTruthy();
    expect(screen.getByText(/· \d+ ms/)).toBeTruthy();
    expect(
      screen.getByText(/Failed to fetch|\[vitest\] There was an error/),
    ).toBeTruthy();
    expect(screen.getByText("Reintentar")).toBeTruthy();
    expect(screen.getByText("Abrir en página completa")).toBeTruthy();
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
    expect(screen.getByText(/Motivo: render/)).toBeTruthy();
    expect(screen.getByText(/Chat render roto/)).toBeTruthy();
    expect(screen.getByText("Reintentar")).toBeTruthy();
  }, 30000);

  it("Reintentar tras un fallo de descarga carga el chat cuando el módulo ya está disponible", async () => {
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
    expect(screen.getByText(/Motivo: descarga/)).toBeTruthy();

    // La descarga se recupera: el reintento usa el módulo ya disponible.
    chatMode = "ok";
    fireEvent.click(screen.getByText("Reintentar"));
    expect(
      await screen.findByText("CHAT MONTADO", {}, { timeout: 5000 }),
    ).toBeTruthy();
    expect(screen.queryByText(/Motivo:/)).toBeNull();
  }, 30000);

  it("timeout a los 10 s: el panel dice 'Motivo: timeout' con ~10000 ms y NUNCA aparece 'vigilante'", async () => {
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

      expect(
        await screen.findByText(/Motivo: timeout/, {}, { timeout: 15000 }),
      ).toBeTruthy();
      const motivoEl = screen.getByText(/Motivo: timeout/);
      const msMatch = /· (\d+) ms/.exec(motivoEl.textContent ?? "");
      expect(msMatch).not.toBeNull();
      const shownMs = Number(msMatch?.[1]);
      expect(shownMs).toBeGreaterThanOrEqual(9990);
      expect(shownMs).toBeLessThan(13000);
      expect(screen.getByText(/Chat chunk timeout/)).toBeTruthy();

      // Más allá de la segunda red (12 s desde la apertura): el
      // diagnóstico del intento debe SEGUIR ahí — sin el fix, el
      // vigilante del Suspense lo pisaba con su panel (`Motivo:
      // vigilante`) cuando el retry llegaba tarde.
      await new Promise((resolve) => setTimeout(resolve, 5000));
      expect(screen.getByText(/Motivo: timeout/)).toBeTruthy();
      expect(screen.queryByText(/Motivo: vigilante/)).toBeNull();

      // UNA sola línea `[ChatDock]` por intento: la del efecto. La
      // de la segunda red ("el chat no montó en") no debe aparecer.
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
});

describe("R36-A: la entrega ya no depende del retry del Suspense", () => {
  it("hilo bloqueado en la ventana 10 s → 12 s: el panel dice 'timeout', NO 'vigilante'", async () => {
    // MECANISMO DEMOSTRADO (sin el fix este test FALLA con
    // "vigilante"): con el hilo bloqueado, el temporizador del
    // vigilante dispara antes de que React commitee la captura del
    // boundary y su setState desmonta el subárbol suspendido — el
    // retry se descarta y el panel dice "vigilante" aunque el loader
    // ya había agotado su tope a los 10 s. Con la carga imperativa
    // no hay retry: el `.then` del efecto corre como microtarea al
    // asentarse el loader, limpia la segunda red y commitea el
    // diagnóstico del intento ("timeout").
    vi.resetModules();
    vi.doMock("@/pages/Chat", () => new Promise(() => {}));
    const { ChatDock } = await import("@/components/layout/MainLayout");

    render(
      <MemoryRouter>
        <ChatDock isOpen onClose={() => {}} />
      </MemoryRouter>,
    );
    expect(screen.getByText("Cargando chat…")).toBeTruthy();

    // 5 s reales: el tope del loader (10 s) aún no venció.
    await new Promise((resolve) => setTimeout(resolve, 5000));
    expect(screen.getByText("Cargando chat…")).toBeTruthy();
    // Bloquear el hilo 8 s: los temporizadores de 10 s (loader) y
    // 12 s (segunda red) vencen DURANTE el bloqueo y disparan al
    // soltar, en orden de vencimiento.
    sleepSync(8000);
    // Dar tiempo a React a commitear lo pendiente tras el desbloqueo.
    await new Promise((resolve) => setTimeout(resolve, 1500));

    expect(screen.getByText(/Motivo: timeout/)).toBeTruthy();
    expect(screen.queryByText(/Motivo: vigilante/)).toBeNull();
    expect(screen.getByText("Reintentar")).toBeTruthy();
  }, 60000);

  it("segunda red con ms REALES de pared: loader sin tope que nunca se asienta → 'vigilante' con ~8000 ms medidos", async () => {
    // Mismo camino que r9-stream-c 5b (loader de la ronda 7, sin
    // carrera): el boundary no puede dispararse porque nada rechaza
    // — solo la segunda red acota el spinner. La diferencia r36: el
    // panel muestra los ms REALES medidos desde la apertura (el
    // temporizador dispara a tope + 2 s = 8000 ms de pared), no la
    // constante.
    vi.resetModules();
    vi.doMock("@/pages/Chat", () => new Promise(() => {}));
    vi.doMock("@/lib/intimateChat", async () => {
      const actual =
        await vi.importActual<typeof import("@/lib/intimateChat")>(
          "@/lib/intimateChat",
        );
      return {
        ...actual,
        CHAT_LOAD_TIMEOUT_MS: 6000,
        loadChatModule: () => import("@/pages/Chat"),
      };
    });
    const { ChatDock } = await import("@/components/layout/MainLayout");

    render(
      <MemoryRouter>
        <ChatDock isOpen onClose={() => {}} />
      </MemoryRouter>,
    );
    expect(screen.getByText("Cargando chat…")).toBeTruthy();
    expect(
      await screen.findByText(/Motivo: vigilante/, {}, { timeout: 12000 }),
    ).toBeTruthy();
    const motivoEl = screen.getByText(/Motivo: vigilante/);
    const msMatch = /· (\d+) ms/.exec(motivoEl.textContent ?? "");
    expect(msMatch).not.toBeNull();
    const shownMs = Number(msMatch?.[1]);
    // Medidos desde la apertura: el temporizador dispara a ~8000 ms
    // de pared (margen amplio por la VM cargada; el límite inferior
    // es 7990 por la granularidad de Date.now()/setTimeout, lección
    // r35: nunca afirmar ms exactos bajo relojes reales).
    expect(shownMs).toBeGreaterThanOrEqual(7990);
    expect(shownMs).toBeLessThan(12000);
    expect(screen.getByText("Reintentar")).toBeTruthy();
    expect(screen.getByText("Abrir en página completa")).toBeTruthy();
  }, 30000);
});
