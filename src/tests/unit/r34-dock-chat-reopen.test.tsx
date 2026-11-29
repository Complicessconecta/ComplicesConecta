/**
 * RONDA 34 (stream A, L33) — el dock no reutiliza un lazy envenenado
 * al cerrar/reabrir.
 *
 * HALLAZGO (re-verificación del candidato (b) de la ronda 33):
 * `handleRetry` SÍ recrea el lazy (`MainLayout.tsx`, ChatDock), así
 * que "Reintentar" empieza un import fresco — la mitigación que la
 * ronda 33 documentó es real, pero SOLO cubre ese camino. Un simple
 * cerrar/reabrir NO recreaba nada:
 *
 * - ChatDock se renderiza incondicional (`{hasSession && showChatFab
 *   && <ChatDock .../>}`) y se mantiene montado entre navegaciones
 *   SPA (MainLayout vive montado, `App.tsx:308` sin `key`) y entre
 *   aperturas: al cerrarse solo devuelve `null`, sin desmontar su
 *   estado `useState`.
 * - `ChatLazy` se crea UNA vez por montaje de ChatDock (`useState(()
 *   => lazy(loadChatModule))`) y React.lazy cachea el rechazo del
 *   `import()` en el payload del lazy (el propio archivo lo dice en
 *   su comentario de cabecera).
 * - Al reabrir, el boundary se remonta limpio (su `hasError` murió
 *   con el subárbol desmontado) pero renderiza EL MISMO lazy, que
 *   vuelve a lanzar el rechazo cacheado al instante, SIN tocar la
 *   red — aunque la página completa ya hubiera calentado el módulo.
 *
 * El test 1 reproduce la secuencia de la variante 1 del test
 * dirigido del PR #95 (2026-11-28 22:30–22:54 CST): el dock falla
 * en frío, la página completa carga el módulo al instante y, al
 * reabrir el dock, vuelve a fallar. Sin el fix el test 1 FALLA (el
 * panel de error reaparece); con el fix (cada apertura recrea el
 * lazy) PASA.
 *
 * HONESTIDAD SOBRE LA VARIANTE 1: el viaje a /chat-intimo DESMONTA
 * ChatDock (`isChatRoute` incluye `/chat-intimo` → `showChatFab`
 * falso → el condicional lo quita del árbol), así que el lazy
 * envenenado muere con él y la reapertura en /faq ya usaba un lazy
 * fresco ANTES de esta ronda. El envenenamiento explica el
 * cerrar/reabrir EN LA MISMA PÁGINA, no el fallo de la variante 1
 * tal como se observó — ese sigue sin mecanismo de código (ver el
 * doc del stream). Lo que el fix sí garantiza: cada apertura es un
 * import genuinamente fresco, así que si la secuencia vuelve a
 * fallar en vivo, ya no puede ser el lazy viejo: es un fallo del
 * import fresco (red/preview) y la línea `[ChatDock]` del error
 * (motivo + ms, ver test 4) dice cuál.
 *
 * Patrón de los tests: como r32-chat-intimo-cold (relojes REALES:
 * con fake timers el scheduler de React 19 no corre sobre los
 * timers falsos en happy-dom) y r33-dock-chat-retry (factoría del
 * mock con contador/modo). El mock de `@/pages/Chat` devuelve un
 * stub mientras `chatMode === "ok"` y rechaza mientras es "fail":
 * el cambio de modo simula que la página completa ya puso el
 * módulo en el mapa.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { CHAT_LOAD_TIMEOUT_MS } from "@/lib/intimateChat";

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

describe("R34-A: cerrar/reabrir el dock no reutiliza un lazy envenenado", () => {
  it("falla → página completa (módulo ya disponible) → reabrir el dock → CARGA (variante 1)", async () => {
    const { ChatDock } = await loadDockWithMockedChat();

    // Intento 1 en frío: el import rechaza → panel de error.
    const { rerender } = render(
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
    expect(screen.getByText("Reintentar")).toBeTruthy();

    // Cerrar el panel: ChatDock se mantiene montado (devuelve null).
    rerender(
      <MemoryRouter>
        <ChatDock isOpen={false} onClose={() => {}} />
      </MemoryRouter>,
    );
    expect(screen.queryByText("No se pudo cargar el chat")).toBeNull();

    // La página completa cargó el módulo: el import ya resuelve.
    chatMode = "ok";

    // Reabrir el dock: SIN el fix, el lazy envenenado vuelve a lanzar
    // el rechazo cacheado al instante (panel de error, sin red). CON
    // el fix, la apertura crea un lazy nuevo y el import fresco
    // resuelve desde el módulo ya disponible.
    rerender(
      <MemoryRouter>
        <ChatDock isOpen onClose={() => {}} />
      </MemoryRouter>,
    );
    expect(
      await screen.findByText("CHAT MONTADO", {}, { timeout: 5000 }),
    ).toBeTruthy();
    expect(screen.queryByText("No se pudo cargar el chat")).toBeNull();
  }, 30000);

  it("el camino caliente no se rompe: abrir → cargar → cerrar → reabrir → carga otra vez", async () => {
    chatMode = "ok";
    const { ChatDock } = await loadDockWithMockedChat();

    const { rerender } = render(
      <MemoryRouter>
        <ChatDock isOpen={false} onClose={() => {}} />
      </MemoryRouter>,
    );
    rerender(
      <MemoryRouter>
        <ChatDock isOpen onClose={() => {}} />
      </MemoryRouter>,
    );
    expect(
      await screen.findByText("CHAT MONTADO", {}, { timeout: 5000 }),
    ).toBeTruthy();

    rerender(
      <MemoryRouter>
        <ChatDock isOpen={false} onClose={() => {}} />
      </MemoryRouter>,
    );
    expect(screen.queryByText("CHAT MONTADO")).toBeNull();

    rerender(
      <MemoryRouter>
        <ChatDock isOpen onClose={() => {}} />
      </MemoryRouter>,
    );
    expect(
      await screen.findByText("CHAT MONTADO", {}, { timeout: 5000 }),
    ).toBeTruthy();
  }, 30000);

  it("Reintentar sigue funcionando: falla, reintenta en frío (falla), reintenta ya caliente (carga)", async () => {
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

    // Reintentar en frío: el import vuelve a rechazar.
    fireEvent.click(screen.getByText("Reintentar"));
    expect(
      await screen.findByText(
        "No se pudo cargar el chat",
        {},
        { timeout: 5000 },
      ),
    ).toBeTruthy();

    // Ya caliente: Reintentar carga.
    chatMode = "ok";
    fireEvent.click(screen.getByText("Reintentar"));
    expect(
      await screen.findByText("CHAT MONTADO", {}, { timeout: 5000 }),
    ).toBeTruthy();
    expect(screen.queryByText("No se pudo cargar el chat")).toBeNull();
  }, 30000);
});

describe("R34-A: el error del intento lleva motivo + tiempo (evidencia [ChatDock])", () => {
  /** Carga loadChatModule fresco con "@/pages/Chat" mockeado. */
  const loadWithMockedChat = async (factory: () => unknown) => {
    vi.resetModules();
    vi.doMock("@/pages/Chat", factory);
    return import("@/lib/intimateChat");
  };

  it("un rechazo de descarga lleva (descarga, N ms) en el mensaje", async () => {
    vi.useRealTimers();
    const { loadChatModule } = await loadWithMockedChat(() =>
      Promise.reject(new Error(CHUNK_FETCH_ERROR)),
    );
    await expect(loadChatModule()).rejects.toThrow(
      // Vitest envuelve el error de una factoría que rechaza en su
      // propio "[vitest] There was an error when mocking a module"
      // (misma nota en r33-dock-chat-retry.test.tsx): lo que importa
      // es el prefijo (descarga, N ms) y que el mensaje original se
      // conserva detrás, sea el de descarga o el envoltorio.
      /Chat chunk \(descarga, \d+ ms\): (Failed to fetch|\[vitest\] There was an error when mocking a module)/,
    );
    vi.resetModules();
    vi.doUnmock("@/pages/Chat");
  });

  it("un tope agotado lleva (timeout, 10000 ms) en el mensaje (RONDA 35: el tope bajó de 15 s a 10 s)", async () => {
    vi.useFakeTimers();
    const { loadChatModule } = await loadWithMockedChat(
      () => new Promise(() => {}),
    );
    const assertion = expect(loadChatModule()).rejects.toThrow(
      /Chat chunk \(timeout, 10000 ms\): Chat chunk timeout/,
    );
    await vi.advanceTimersByTimeAsync(CHAT_LOAD_TIMEOUT_MS);
    await assertion;
    vi.useRealTimers();
    vi.resetModules();
    vi.doUnmock("@/pages/Chat");
  });

  it("cableado: la precarga ya no traga el rechazo y el comentario de 6 s está corregido", async () => {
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
    // (b) La precarga registra el fallo en vez de tragarlo.
    expect(mainLayout).toContain(
      'console.error("[ChatDock] precarga del chat falló:"',
    );
    // El comentario obsoleto ("acota la espera a 6 s") está corregido.
    expect(mainLayout).not.toContain("espera a 6 s");
    expect(mainLayout).not.toContain("timeout 6 s en loadChatModule");
    expect(mainLayout).toContain("espera a 10 s");
    // RONDA 36: el dock ya NO recrea un lazy por apertura — carga de
    // forma imperativa (import en efecto + estado). La recreación por
    // apertura era el mecanismo r34; la r36 lo sustituye porque el
    // retry del Suspense se perdía (o llegaba tarde) y el vigilante
    // ganaba la carrera. Ver r36-a-l36-dock-imperative.test.tsx.
    expect(mainLayout).not.toContain("if (isOpen !== wasOpen)");
    expect(mainLayout).not.toContain("setChatLazy(() => lazy(loadChatModule))");
    expect(mainLayout).toContain("void loadChatModule().then(");
  });
});
