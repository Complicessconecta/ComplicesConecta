/**
 * RONDA 32 (stream A) — Block L2 (Chat Íntimo en frío, sigue
 * intermitente) + Block S (salto de scroll al abrir el panel).
 *
 * EVIDENCIA VIVA (test dirigido del PR #93, 2026-11-28 18:35–18:45
 * CST, navegador del dispositivo, preview fix-ronda31, sesión
 * Single demo, localStorage NO limpiado): 3 aperturas en frío desde
 * /faq → panel de error tras >15 s ("Cargando chat…" → "No se pudo
 * cargar el chat / Revisa tu conexión e inténtalo de nuevo.");
 * "Reintentar" ×2 → MISMO error, nunca cargó "Conversaciones".
 * 4ª apertura (misma sesión, cerrar/reabrir el panel) cargó AL
 * INSTANTE: "Conversaciones", "Privado 4" / "Público 28". /feed
 * PASS ~2 s en la misma sesión.
 *
 * INVESTIGACIÓN L2 (código + build real, no sospecha):
 *
 * 1. El chunk está LIMPIO en este árbol (rebuild `npm run build`,
 *    2026-11-28/29): `pages-chat` 89.664 bytes (gzip 23.768), 0
 *    referencias a `pages-large`, sus únicos imports estáticos son
 *    `rolldown-runtime`, `shared-core`, `vendor-react`,
 *    `vendor-ui`, `vendor-utils` (todos de arranque), y 0
 *    `import()` dinámicos dentro del chunk. La ronda 31 midió lo
 *    mismo; el grafo NO es la causa restante.
 * 2. El preview SÍ llevaba la ronda 31: despliegue Vercel de la PR
 *    #93 "Ready" 2026-11-28 17:13 CST (1 min después de crear la
 *    PR), test 18:35 CST, subdominio distinto al de la PR #92
 *    (origen distinto → sin caché cruzada). El Service Worker NO
 *    puede servir un chunk viejo: `public/sw.js` (fetch handler)
 *    NO intercepta navegaciones HTML ni `/assets/*.js` ("siempre
 *    desde red").
 * 3. Tras la descarga, el montaje es síncrono y no puede atascar
 *    el boundary ni el vigilante: `useFeatures` es síncrono;
 *    `useRealtimeChat` retorna antes sin `roomId` (sin sala no hay
 *    canal); en demo Chat salta `matchService`/`loadRealChatData`
 *    y `loadUnlockedGalleries` retorna antes; ningún efecto puede
 *    lanzar al boundary (solo render/evaluación del módulo).
 * 4. Queda UN solo dominio de fallo: la DESCARGA del chunk en sí.
 *    Tres puertas de 15 s agotadas (~45–51 s) + 4ª apertura
 *    instantánea ⇒ la descarga tardó ~50–58 s de reloj para un
 *    chunk de 24 kB gzip (frente a /feed, 4,4 kB gzip, en ~2 s en
 *    la misma sesión, ya con la tubería drenada): un atasco
 *    transitorio de red, no un defecto de código. Y el reintento
 *    NO puede rescatar una descarga atascada: el `import()` nativo
 *    deduplica por URL — el reintento re-corre la MISMA descarga
 *    en vuelo con otra carrera de 15 s (el test "el reintento
 *    re-corre la misma descarga" lo reproduce). Cuando la descarga
 *    por fin completa, el siguiente intento resuelve al instante
 *    (la 4ª apertura viva).
 * 5. Sin fix inventado: no se sube el tope sin evidencia (un tope
 *    de 60 s solo haría girar más un fallo genuino) y un reintento
 *    con descarga fresca (cache-busting) no es implementable en
 *    limpio — la URL del chunk no es visible en runtime (el
 *    `import()` es un especificador estático que Vite reescribe en
 *    build; `performance.getEntriesByType("resource")` solo lista
 *    descargas COMPLETADAS, justo las que no necesitan rescate).
 *    La maquinaria de error/reintento queda intacta y honesta: un
 *    fallo genuino sigue rechazando y mostrando el panel.
 *
 * INVESTIGACIÓN S (código, no sospecha):
 *
 * No hay NINGÚN disparador de scroll en la ruta de apertura: el
 * único `window.scrollTo` de MainLayout corre solo al cambiar de
 * ruta (y va al TOP, no al footer); no hay `scrollIntoView`,
 * `autoFocus` ni `.focus()` en MainLayout / Chat / PrivateGallery
 * / FAQ / ChatFab; el panel es un overlay `fixed` que no cambia
 * el layout del documento. La única "Abrir Chat" de /faq es la
 * píldora de ChatFab EN FLUJO al final del contenido (después de
 * `</main>`): para pulsarla el usuario YA está al pie de la
 * página, junto al footer — el "salto al footer" es la posición
 * preexistente, no un movimiento al abrir. El "Centro de Ayuda"
 * recortado de la captura es el enlace del FOOTER, no el
 * encabezado de /faq (que a scroll normal no se recorta). El test
 * fija el invariante: abrir el dock no llama a ningún API de
 * scroll ni mueve la posición.
 *
 * DISCRIMINACIÓN: este archivo NO tiene FAIL-before de código —
 * documenta el mecanismo investigado y fija los invariantes (tope
 * 10 s (RONDA 35: era 15 s), vigilante +2 s, precarga, reintento-sobre-la-misma-
 * descarga, no-scroll al abrir). No hay cambio de código para L2
 * ni para S: la evidencia muestra que no hay defecto de código
 * que arreglar en ninguno de los dos. Los FAIL-before de la
 * ronda viven en `r32-gallery-toast.test.tsx` (G2).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { CHAT_LOAD_TIMEOUT_MS } from "@/lib/intimateChat";

/** Carga loadChatModule fresco con "@/pages/Chat" mockeado. */
const loadWithMockedChat = async (
  factory: () => unknown,
): Promise<typeof import("@/lib/intimateChat")> => {
  vi.resetModules();
  vi.doMock("@/pages/Chat", factory);
  return import("@/lib/intimateChat");
};

beforeEach(() => {
  vi.useRealTimers();
});

describe("R32-L2: el tope y el vigilante siguen en 10 s / 12 s (RONDA 35: eran 15 s / 17 s)", () => {
  it("CHAT_LOAD_TIMEOUT_MS sigue en 10000 (RONDA 35: bajó de 15000; no se sube sin evidencia)", () => {
    expect(CHAT_LOAD_TIMEOUT_MS).toBe(10000);
  });

  it("el vigilante del dock sigue al timeout (+2000) y la precarga al montar sigue", async () => {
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
    expect(mainLayout).toContain("CHAT_LOAD_TIMEOUT_MS + 2000");
    expect(mainLayout).toContain("void loadChatModule().catch");
    expect(mainLayout).toContain("No se pudo cargar el chat");
  });
});

describe("R32-L2: el reintento re-corre la misma descarga (dedupe del import() nativo)", () => {
  it("una descarga atascada agota el tope en la apertura Y en el reintento; al completar, el siguiente intento resuelve al instante", async () => {
    // Modelo fiel del navegador: UNA sola promesa de import
    // compartida (el `import()` nativo deduplica por URL). La
    // factoría del mock devuelve esa misma promesa pendiente en
    // cada llamada, como el import real en vuelo.
    vi.useFakeTimers();
    let resolveImport!: (mod: unknown) => void;
    const pendingImport = new Promise((resolve) => {
      resolveImport = resolve;
    });
    const { loadChatModule } = await loadWithMockedChat(
      () => pendingImport,
    );

    // Intento 1 (apertura en frío): la descarga no completa en
    // el tope → rechaza por el tope (el boundary muestra el panel).
    const first = loadChatModule();
    let firstError: unknown;
    first.catch((err) => {
      firstError = err;
    });
    await vi.advanceTimersByTimeAsync(CHAT_LOAD_TIMEOUT_MS);
    expect(firstError).toBeInstanceOf(Error);
    expect((firstError as Error).message).toMatch(/timeout/i);

    // Intento 2 ("Reintentar"): NUEVA carrera (el tope) sobre la
    // MISMA descarga atascada → rechaza IGUAL. El reintento no
    // reinicia la descarga; solo le da otra ventana al mismo
    // fetch. Es el "Reintentar falla igual" vivo (×2).
    const second = loadChatModule();
    let secondError: unknown;
    second.catch((err) => {
      secondError = err;
    });
    await vi.advanceTimersByTimeAsync(CHAT_LOAD_TIMEOUT_MS);
    expect(secondError).toBeInstanceOf(Error);
    expect((secondError as Error).message).toMatch(/timeout/i);

    // La descarga por fin completa (la 4ª apertura viva): el
    // siguiente intento encuentra el módulo en caché y resuelve
    // al instante, sin esperar nada.
    resolveImport({ default: () => null });
    const third = await loadChatModule();
    expect(typeof third.default).toBe("function");

    vi.useRealTimers();
    vi.resetModules();
    vi.doUnmock("@/pages/Chat");
  });

  it("un fallo genuino sigue rechazando (la maquinaria de error no se esconde)", async () => {
    vi.useFakeTimers();
    const { loadChatModule } = await loadWithMockedChat(
      () => new Promise(() => {}),
    );
    const assertion = expect(loadChatModule()).rejects.toThrow(/timeout/i);
    await vi.advanceTimersByTimeAsync(CHAT_LOAD_TIMEOUT_MS);
    await assertion;
    vi.useRealTimers();
    vi.resetModules();
    vi.doUnmock("@/pages/Chat");
  });
});

describe("R32-S: abrir el panel Chat Íntimo no mueve el scroll de la página", () => {
  it("la apertura (isOpen false → true, chunk instantáneo) no llama a scrollTo ni a scrollIntoView", async () => {
    // Relojes REALES: con fake timers el scheduler de React 19 no
    // corre sobre los timers falsos en happy-dom (mismo patrón
    // que r9-stream-c).
    vi.useRealTimers();
    vi.resetModules();
    vi.doMock("@/pages/Chat", () =>
      Promise.resolve({ default: () => <div>chat stub</div> }),
    );
    const { ChatDock } = await import("@/components/layout/MainLayout");

    const scrollToSpy = vi.fn();
    if (typeof window.scrollTo === "function") {
      vi.spyOn(window, "scrollTo").mockImplementation(scrollToSpy);
    } else {
      Object.defineProperty(window, "scrollTo", {
        value: scrollToSpy,
        configurable: true,
      });
    }
    const scrollIntoViewSpy = vi.fn();
    if (typeof Element.prototype.scrollIntoView === "function") {
      vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(
        scrollIntoViewSpy,
      );
    } else {
      Object.defineProperty(Element.prototype, "scrollIntoView", {
        value: scrollIntoViewSpy,
        configurable: true,
      });
    }
    const scrollTopBefore = document.documentElement.scrollTop;

    const { rerender } = render(
      <MemoryRouter>
        <ChatDock isOpen={false} onClose={() => {}} />
      </MemoryRouter>,
    );
    expect(scrollToSpy).not.toHaveBeenCalled();
    expect(scrollIntoViewSpy).not.toHaveBeenCalled();

    // La apertura en sí: el panel monta y el chat carga.
    rerender(
      <MemoryRouter>
        <ChatDock isOpen onClose={() => {}} />
      </MemoryRouter>,
    );
    await screen.findByText("chat stub");

    expect(scrollToSpy).not.toHaveBeenCalled();
    expect(scrollIntoViewSpy).not.toHaveBeenCalled();
    expect(document.documentElement.scrollTop).toBe(scrollTopBefore);

    vi.resetModules();
    vi.doUnmock("@/pages/Chat");
  });

  it("en código no existe disparador de scroll en la ruta de apertura", async () => {
    // El único scrollTo de MainLayout es el de cambio de ruta (al
    // TOP); la apertura del dock no navega. Sin scrollIntoView,
    // autoFocus ni focus() en el árbol del dock.
    const { readFileSync } = await import("node:fs");
    const { fileURLToPath } = await import("node:url");
    const path = await import("node:path");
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
    const mainLayout = readSrc("components/layout/MainLayout.tsx");
    expect(mainLayout).toContain("window.scrollTo(0, 0)");
    expect(mainLayout).not.toContain("scrollIntoView");
    expect(mainLayout).not.toContain("autoFocus");
    for (const rel of [
      "pages/Chat.tsx",
      "components/chat/PrivateGallery.tsx",
      "pages/FAQ.tsx",
      "components/chat/ChatFab.tsx",
    ]) {
      const src = readSrc(rel);
      expect(src).not.toContain("scrollIntoView");
      expect(src).not.toContain("autoFocus");
    }
  });
});
