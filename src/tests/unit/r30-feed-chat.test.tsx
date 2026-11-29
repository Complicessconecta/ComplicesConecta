/**
 * RONDA 30 (stream L) — Extras del test dirigido de la ronda 29
 * (2026-11-28 10:32–10:42 CST).
 *
 * L1 — /feed atascado en "Cargando..." >15 s incluso tras recargar
 * (sesión Pareja, 10:39). REPRODUCIDO EN CÓDIGO (misma familia que
 * /profiles r27, /faq, /ai-help r28):
 * - App.tsx:207 `const Feed = lazyWithDefault(() => import("@/pages/Feed"))`
 *   es un lazy PELADO; la ruta /feed (:316) vive bajo MainLayout
 *   (:279) y su `<Suspense key={pathname} fallback={<PageLoader />}>`
 *   (MainLayout.tsx:528) muestra PageLoader, cuyo texto es EXACTAMENTE
 *   "Cargando..." (MainLayout.tsx:46-55). Sin tope, sin error, sin
 *   Reintentar: un chunk atascado deja el loader para siempre, igual
 *   que /profiles antes de la ronda 27 y /ai-help antes de la 28.
 * - El texto NO es el loader interno de Feed ("Cargando
 *   publicaciones...", Feed.tsx:330): ese solo aparece cuando el chunk
 *   YA resolvió y la página está montada. El "Cargando..." reportado
 *   es el PageLoader del Suspense: el chunk no resolvió.
 * - Nada precarga el chunk: `CodeSplittingManager` (que tiene un
 *   preload de /feed en lazyComponents.ts:104) no está montado en
 *   ningún lado de src, así que el primer /feed paga la descarga en
 *   frío.
 * Fix: el patrón ImperativeLazyRoute exacto de /profiles y /ai-help
 * (importador const a nivel de módulo, tope 15 s, error con
 * Reintentar). Cubre: (1) el chunk resuelve → la página renderiza;
 * (2) el chunk se cuelga → tras el tope aparece el error con
 * Reintentar, no "Cargando..." para siempre; (3) Reintentar vuelve a
 * cargar el chunk; (4) el cableado de App.tsx usa ImperativeLazyRoute
 * para /feed (sin `lazy` pelado).
 *
 * L2 — El panel "Chat Íntimo" abierto desde /faq no cargó ("No se
 * pudo cargar el chat / Revisa tu conexión e inténtalo de nuevo" con
 * "Reintentar"). NO REPRODUCIDO como bug distinto (sin fix):
 * - FAQ.tsx NO tiene cableado propio de chat (ni loadChatModule, ni
 *   ChatDock, ni openIntimateChat): la píldora "Abrir Chat" es el
 *   ChatFab de MainLayout y el panel es el MISMO ChatDock de todas las
 *   páginas (MainLayout:467, 542, 745). El clic funcionó (el panel
 *   abrió y mostró el error); la r29 solo desbloqueó el clic con
 *   `pointer-events-none` en el fondo de FAQ.
 * - El texto del error es EXACTAMENTE el panel diseñado del dock
 *   (ChatDockLoadError): solo se llega a él por dos caminos, ambos de
 *   timeout — el rechazo de loadChatModule a los 6 s (boundary) o el
 *   vigilante del dock a los 8 s (CHAT_LOAD_TIMEOUT_MS + 2 s). El
 *   panel prueba que el camino timeout → boundary → retry DISPARÓ,
 *   no que el cableado esté roto; ese camino ya está probado (r8/r9).
 * - Lo que NO se puede mostrar con la evidencia del test dirigido:
 *   si la descarga tardó >6 s (red lenta) o si el chunk falló de
 *   verdad — el panel es idéntico en ambos casos y no quedó registro
 *   de si "Reintentar" funcionó ni de tiempos de red. Por eso el
 *   timeout NO se sube aquí: la regla del registro (P-1) es subirlo
 *   solo "si se confirma", y la tarea prohíbe arreglar por sospecha.
 *   El test "chunk a 7 s rechaza" fija DÓNDE está la puerta (6 s),
 *   no QUE el usuario la cruzara: una subida a 15 s cambiaría el
 *   comportamiento para descargas lentas-pero-sanas, pero sin la
 *   evidencia de red no hay base para pagar el coste (el panel de
 *   error para fallos reales tardaría 15 s en vez de 6 s).
 * - El dock NO es un lazy pelado: `lazy(loadChatModule)` con carrera
 *   de 6 s + vigilante de 8 s + boundary + Reintentar que recrea el
 *   lazy; ImperativeLazyRoute no añadiría nada.
 * Este archivo fija ese comportamiento existente (sin afirmar un fix):
 * (5) un chunk lento-pero-sano a 7 s resuelve dentro del tope de
 * 10 s (RONDA 35: el tope bajó de 15 s a 10 s — ver r35-dock-chat-diagnosis;
 * RONDA 31: el tope subió de 6 s a 15 s — ver r31-chat-intimo;
 * antes de la ronda 31 este test afirmaba que rechazaba);
 * (6) un chunk a 5 s resuelve dentro del tope; (7) el timeout es
 * 10000; (8) FAQ no tiene loader propio y el panel es el dock de
 * MainLayout, con su copia exacta y sus dos caminos de timeout;
 * (9) el "Cargando..." reportado es el PageLoader, no el loader
 * interno de Feed.
 *
 * Discriminación: los tests de cableado L1 (4) fallan en el árbol sin
 * el fix (App.tsx todavía tiene el `lazy` pelado de Feed) y pasan
 * tras él; los de comportamiento L1 (1–3) usan el componente real
 * ImperativeLazyRoute con importadores controlados (resuelve /
 * cuelga / falla-una-vez). Los pins L2 (5–9) pasan antes y después
 * del fix de L1 — son pins del comportamiento existente, no de un
 * fix. La subida del timeout prevista aquí la hizo la ronda 31
 * (r31-chat-intimo): el test (5) ahora afirma que el chunk a 7 s
 * resuelve y el (7) fija 10000 (RONDA 35: bajó de 15000).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { ImperativeLazyRoute } from "@/pages/ImperativeLazyRoute";
import { CHAT_LOAD_TIMEOUT_MS } from "@/lib/intimateChat";

vi.mock("@/lib/logger", () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
  },
}));

const FakeFeed = () => (
  <div>
    <h1>Feed</h1>
    <p>Publicaciones de la comunidad</p>
  </div>
);

const renderRoute = (importer: () => Promise<unknown>, timeoutMs = 150) =>
  render(
    <MemoryRouter>
      <ImperativeLazyRoute
        importer={importer}
        chunkName="pages-feed"
        chunkTimeoutMs={timeoutMs}
        errorTitle="No se pudo cargar el feed"
        fallbackPath="/"
        fallbackLabel="Volver al inicio"
      />
    </MemoryRouter>,
  );

const readSrc = (rel: string) =>
  readFileSync(
    path.join(
      path.dirname(fileURLToPath(import.meta.url)),
      "..",
      "..",
      rel,
    ),
    "utf-8",
  );

beforeEach(() => {
  vi.useRealTimers();
});

describe("R30-L1: /feed con tope de carga y Reintentar", () => {
  it("el chunk resuelve → la página renderiza, sin loader infinito", async () => {
    renderRoute(() => Promise.resolve({ default: FakeFeed }));
    await screen.findByText("Feed");
    expect(screen.queryByText("Cargando...")).not.toBeInTheDocument();
  });

  it("el chunk se cuelga → tras el tope aparece el error con Reintentar", async () => {
    renderRoute(() => new Promise(() => {}));
    await screen.findByText("Cargando...");
    await screen.findByText("No se pudo cargar el feed", {}, { timeout: 5000 });
    expect(
      screen.getByRole("button", { name: "Reintentar" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Volver al inicio" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Cargando...")).not.toBeInTheDocument();
  });

  it("Reintentar tras el fallo vuelve a cargar el chunk", async () => {
    let attempts = 0;
    const flakyImporter = () => {
      attempts += 1;
      if (attempts === 1) return new Promise(() => {});
      return Promise.resolve({ default: FakeFeed });
    };
    renderRoute(flakyImporter);
    await screen.findByText("No se pudo cargar el feed", {}, { timeout: 5000 });
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await screen.findByText("Feed");
    expect(attempts).toBe(2);
  });
});

describe("R30-L1: cableado de /feed en App.tsx", () => {
  it("la ruta usa ImperativeLazyRoute, no un lazy pelado", () => {
    const appTsx = readSrc("App.tsx");
    // El importador es const a nivel de módulo (identidad estable).
    expect(appTsx).toContain(
      'const importFeedChunk = () => import("@/pages/Feed")',
    );
    expect(appTsx).toContain('chunkName="pages-feed"');
    expect(appTsx).toContain('errorTitle="No se pudo cargar el feed"');
    // Ya no hay const lazy de Feed ni ruta pelada.
    expect(appTsx).not.toContain("const Feed = lazyWithDefault");
    expect(appTsx).not.toContain("element={<Feed />}");
  });

  it("el 'Cargando...' reportado es el PageLoader del Suspense, no el loader interno de Feed", () => {
    // PageLoader (MainLayout) dice exactamente "Cargando...".
    expect(readSrc("components/layout/MainLayout.tsx")).toContain(
      "Cargando...</p>",
    );
    // El loader interno de Feed dice otra cosa y solo existe cuando
    // el chunk YA resolvió: no puede ser el síntoma de un chunk
    // atascado.
    expect(readSrc("pages/Feed.tsx")).toContain(
      "Cargando publicaciones...",
    );
  });
});

describe("R30-L2: panel Chat Íntimo — comportamiento existente fijado (sin fix)", () => {
  it("un chunk lento-pero-sano a 7 s resuelve dentro del tope de 10 s (RONDA 35: era 15 s; ronda 31: el tope subió de 6 s)", async () => {
    // RONDA 31: antes de la subida, este test fijaba que el chunk a
    // 7 s RECHAZABA por el timeout de 6 s. El test dirigido
    // 2026-11-28 13:42–13:54 CST mostró que la carga en frío del
    // chat (pages-chat + pages-large estático, ~666 kB gzip) cruza
    // los 6 s en el teléfono, en la apertura y en el Reintentar;
    // el tope es ahora 10 s (RONDA 35: era 15 s; /feed y las demás
    // ImperativeLazyRoute quedan en 15 s)
    // y el chunk a 7 s resuelve. El rechazo más allá del tope se
    // fija en r31-chat-intimo (chunk a 16 s).
    vi.useFakeTimers();
    vi.resetModules();
    vi.doMock(
      "@/pages/Chat",
      () =>
        new Promise((resolve) => {
          setTimeout(() => resolve({ default: () => null }), 7000);
        }),
    );
    const { loadChatModule: loadSlow } = await import("@/lib/intimateChat");
    const pending = loadSlow();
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
    await vi.advanceTimersByTimeAsync(7000);
    expect(failure).toBeUndefined();
    expect(typeof (resolved as { default: unknown }).default).toBe(
      "function",
    );
    vi.useRealTimers();
    vi.resetModules();
    vi.doUnmock("@/pages/Chat");
  });

  it("un chunk a 5 s resuelve dentro del tope", async () => {
    vi.useFakeTimers();
    vi.resetModules();
    vi.doMock(
      "@/pages/Chat",
      () =>
        new Promise((resolve) => {
          setTimeout(() => resolve({ default: () => null }), 5000);
        }),
    );
    const { loadChatModule: loadInTime } = await import("@/lib/intimateChat");
    const pending = loadInTime();
    await vi.advanceTimersByTimeAsync(5000);
    const mod = await pending;
    expect(typeof mod.default).toBe("function");
    vi.useRealTimers();
    vi.resetModules();
    vi.doUnmock("@/pages/Chat");
  });

  it("el timeout es 10 s desde la ronda 35 (era 15 s desde la ronda 31, que lo subió de 6 s con evidencia viva)", () => {
    expect(CHAT_LOAD_TIMEOUT_MS).toBe(10000);
  });

  it("FAQ no tiene loader propio de chat: el panel es el dock de MainLayout", () => {
    const faq = readSrc("pages/FAQ.tsx");
    expect(faq).not.toContain("loadChatModule");
    expect(faq).not.toContain("ChatDock");
    expect(faq).not.toContain("openIntimateChat");
    const mainLayout = readSrc("components/layout/MainLayout.tsx");
    // La píldora "Abrir Chat" abre el dock de MainLayout.
    expect(mainLayout).toContain("ChatFab onOpen={() => setIsChatOpen(true)}");
    expect(mainLayout).toContain("<ChatDock isOpen={isChatOpen}");
    // RONDA 36: el dock ya NO es un lazy — carga de forma imperativa
    // (import en efecto + estado, mismo patrón que
    // ImperativeLazyRoute) y la segunda red vive en el mismo efecto
    // (tope + 2 s, con ms de pared medidos). Ver
    // r36-a-l36-dock-imperative.test.tsx.
    expect(mainLayout).toContain("void loadChatModule().then(");
    expect(mainLayout).not.toContain("lazy(loadChatModule)");
    expect(mainLayout).toContain("CHAT_LOAD_TIMEOUT_MS + 2000");
    // La precarga del chunk corre al montar el layout.
    expect(mainLayout).toContain("void loadChatModule().catch");
    // La copia del panel de error es exactamente la reportada.
    expect(mainLayout).toContain("No se pudo cargar el chat");
    expect(mainLayout).toContain("Revisa tu conexión e inténtalo de nuevo.");
  });
});
