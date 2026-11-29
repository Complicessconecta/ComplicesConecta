/**
 * RONDA 36 (stream A, L36) — cerrar/reabrir el dock con el import en
 * vuelo, y reabrir en caliente, montan el chat.
 *
 * Archivo SEPARADO de r36-a-l36-dock-imperative.test.tsx a propósito:
 * este test depende del MOMENTO en que corre la factoría del mock de
 * `@/pages/Chat` (promesa compartida pendiente) y, en la corrida
 * completa de aquel archivo, el runner sirve el módulo mockeado
 * desde caché sin llamar a la factoría — el test fallaba por el
 * harness, no por la app (en aislado pasa en el código viejo y en el
 * nuevo). En su propio archivo corre en un worker fresco y es
 * determinista.
 *
 * Modelo fiel del navegador: UNA sola promesa de import compartida
 * (el `import()` nativo deduplica por URL). La factoría del mock de
 * vitest corre en un tick posterior al import() y dos imports
 * concurrentes del mismo módulo mockeado NO se deduplican en el
 * runner (ver nota en r33-dock-chat-retry) — por eso se espera a que
 * el primer import arranque antes de cerrar/reabrir.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const ChatStub = () => <div>CHAT MONTADO</div>;

beforeEach(() => {
  vi.useRealTimers();
});

afterEach(() => {
  vi.resetModules();
  vi.doUnmock("@/pages/Chat");
});

describe("R36-A: cerrar/reabrir con el import en vuelo y reabrir en caliente", () => {
  it("cerrar y reabrir con el import en vuelo, y reabrir en caliente, montan el chat", async () => {
    let factoryCalls = 0;
    let resolveShared!: (mod: { default: typeof ChatStub }) => void;
    const sharedImport = new Promise<{ default: typeof ChatStub }>(
      (resolve) => {
        resolveShared = resolve;
      },
    );
    const waitForFirstImport = async () => {
      // Margen amplio (3 s nominales; lección r35: rangos, no
      // valores exactos).
      for (let i = 0; i < 150; i++) {
        if (factoryCalls >= 1) return;
        if (screen.queryByText("CHAT MONTADO")) return;
        await new Promise((r) => setTimeout(r, 20));
      }
      throw new Error("el primer import del dock nunca arrancó");
    };
    vi.resetModules();
    vi.doMock("@/pages/Chat", () => {
      factoryCalls += 1;
      return sharedImport;
    });
    const { ChatDock } = await import("@/components/layout/MainLayout");

    const { rerender } = render(
      <MemoryRouter>
        <ChatDock isOpen onClose={() => {}} />
      </MemoryRouter>,
    );
    expect(screen.getByText("Cargando chat…")).toBeTruthy();
    // Cerrar y reabrir con la descarga en vuelo: el intento nuevo
    // comparte la misma descarga y monta al resolverse.
    await waitForFirstImport();
    rerender(
      <MemoryRouter>
        <ChatDock isOpen={false} onClose={() => {}} />
      </MemoryRouter>,
    );
    rerender(
      <MemoryRouter>
        <ChatDock isOpen onClose={() => {}} />
      </MemoryRouter>,
    );
    expect(screen.getByText("Cargando chat…")).toBeTruthy();
    // El segundo import se deduplica con el primero en vuelo (como
    // el navegador: la factoría corre una sola vez) — no se espera
    // una segunda llamada, solo resolver la descarga compartida.
    resolveShared({ default: ChatStub });
    expect(
      await screen.findByText("CHAT MONTADO", {}, { timeout: 5000 }),
    ).toBeTruthy();
    // Reabrir en caliente (módulo ya en el mapa): monta al instante.
    rerender(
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
  }, 30000);
});
