/**
 * RONDA 34 (P-39) — /project-info, `lazy` pelado sin tope.
 *
 * Observación del test dirigido de PR #94 (ronda 33), 2026-11-28
 * 22:49–22:51 CST: /project-info tardó >15 s en resolver una vez
 * y ~10 s tras recargar, sin panel de error. Sin criterio aplicado
 * en la ronda 33 (el tope 15 s/Reintentar era del importador de
 * /terms, que pasó al instante) — quedó como observación P-39.
 *
 * Causa raíz con evidencia: /project-info era `lazyWithDefault`
 * pelado en App.tsx (:111, ruta :525-528) bajo el Suspense de
 * MainLayout (fallback <PageLoader />, key={pathname}), sin tope ni
 * salida — el mismo defecto P-29 ya corregido en /terms y
 * /moderator-request (ronda 33), /feed (ronda 30), /profiles
 * (ronda 27), /ai-help (ronda 28), /requests (ronda 22),
 * /ley-olimpia y /admin/dashboard (ronda 21). El `lazy` de React
 * no tiene timeout; un `import()` que nunca resuelve ni rechaza
 * deja el fallback para siempre, y el reintento de
 * `lazyWithDefault` solo dispara ante rechazo (nunca ante cuelgue).
 * La pestaña "Moderadores" de /project-info es la vía logueada a
 * la solicitud de moderador (P-30, ronda 33), así que el stall aquí
 * bloqueaba ese camino entero. No es tamaño: ProjectInfo es una
 * página de información con pestañas, chunk propio
 * `pages-project-info` (ver build de la ronda).
 *
 * Cubre: (1) el importador resuelve → la página renderiza (sin
 * loader infinito); (2) el importador se cuelga → tras el tope
 * aparece el error con Reintentar, no "Cargando..." para siempre;
 * (3) Reintentar vuelve a cargar el chunk; (4) el cableado de
 * App.tsx usa ImperativeLazyRoute para /project-info (sin `lazy`
 * pelado).
 *
 * Discriminación: los tests de cableado (4) fallan con App.tsx sin
 * el fix (git stash de src/App.tsx) y pasan con el fix.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { ImperativeLazyRoute } from "@/pages/ImperativeLazyRoute";

vi.mock("@/lib/logger", () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
  },
}));

const FakeProjectInfo = () => (
  <div>
    <h1>Información del Proyecto</h1>
    <button type="button">Moderadores</button>
  </div>
);

const CHUNK_NAME = "pages-project-info";
const ERROR_TITLE = "No se pudo cargar la información del proyecto";

const renderRoute = (
  importer: () => Promise<unknown>,
  timeoutMs = 150,
) =>
  render(
    <MemoryRouter>
      <ImperativeLazyRoute
        importer={importer}
        chunkName={CHUNK_NAME}
        chunkTimeoutMs={timeoutMs}
        errorTitle={ERROR_TITLE}
        fallbackPath="/"
        fallbackLabel="Volver al inicio"
      />
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.useRealTimers();
});

describe("R34-P39: /project-info con tope de carga y Reintentar", () => {
  it("el chunk resuelve → la página renderiza, sin loader infinito", async () => {
    renderRoute(() => Promise.resolve({ default: FakeProjectInfo }));
    await screen.findByText("Información del Proyecto");
    expect(screen.queryByText("Cargando...")).not.toBeInTheDocument();
  });

  it("el chunk se cuelga → tras el tope aparece el error con Reintentar", async () => {
    renderRoute(() => new Promise(() => {}));
    // Mientras carga, el PageLoader está visible (comportamiento
    // normal); tras el tope debe salir de ahí.
    await screen.findByText("Cargando...");
    await screen.findByText(ERROR_TITLE, {}, { timeout: 5000 });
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
      return Promise.resolve({ default: FakeProjectInfo });
    };
    renderRoute(flakyImporter);
    await screen.findByText(ERROR_TITLE, {}, { timeout: 5000 });
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await screen.findByText("Información del Proyecto");
    expect(attempts).toBe(2);
  });
});

describe("R34-P39: cableado de /project-info en App.tsx", () => {
  const readAppTsx = () =>
    readFileSync(
      path.join(
        path.dirname(fileURLToPath(import.meta.url)),
        "..",
        "..",
        "App.tsx",
      ),
      "utf-8",
    );

  it("/project-info usa ImperativeLazyRoute, no un lazy pelado", () => {
    const appTsx = readAppTsx();
    // El importador es const a nivel de módulo (identidad estable).
    expect(appTsx).toContain(
      'const importProjectInfoChunk = () => import("@/pages/ProjectInfo")',
    );
    expect(appTsx).toContain('chunkName="pages-project-info"');
    // Ya no hay const lazy de ProjectInfo ni ruta pelada.
    expect(appTsx).not.toContain("const ProjectInfo = lazyWithDefault");
    expect(appTsx).not.toContain("element={<ProjectInfo />}");
  });
});
