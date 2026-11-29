/**
 * RONDA 33 (P-29) — navegación interna "Cargando…" sin salida.
 *
 * Test dirigido de PR #94 (ronda 32), 2026-11-28 20:33–20:49 CST:
 * el checkbox "términos y condiciones" de /moderator-request (href
 * verificado correcto, /terms#modelo-moderacion, en
 * ModeratorApplicationForm.tsx:377) se quedó en PageLoader
 * ("Cargando...") 60 s+ (intento 1) y 30 s+ (intento 2), 2/2; solo
 * la recarga manual renderizó /terms §8. La navegación "Aplicar
 * Ahora" → /moderator-request (Moderators.tsx:221) también se quedó
 * en "Cargando…" una vez. El ancla en sí funciona: la carga directa
 * de /terms#modelo-moderacion aterriza en §8.
 *
 * Causa raíz con evidencia: /terms y /moderator-request eran
 * `lazyWithDefault` pelados en App.tsx bajo el Suspense de
 * MainLayout (fallback <PageLoader />, key={pathname}), sin tope ni
 * salida. Los chunks son diminutos (build ronda 33: Terms 16.327 B /
 * 4.363 B gzip, ModeratorRequest 17.372 B / 4.539 B gzip) — no es
 * tamaño, es una descarga colgada sin cota. El `lazy` de React no
 * tiene timeout; un `import()` que nunca resuelve ni rechaza deja el
 * fallback para siempre, y el reintento de `lazyWithDefault` solo
 * dispara ante rechazo (nunca ante cuelgue). La navegación interna
 * NO rescata la descarga: el `import()` nativo deduplica por URL, así
 * que un segundo intento se suma al mismo fetch atascado — solo la
 * recarga manual (documento nuevo) lo reinicia, tal como vio el test
 * dirigido. Misma familia que el stall de Chat Íntimo (L2, 0/3 en el
 * mismo test) y misma exposición que /feed (ronda 30), /profiles
 * (ronda 27) y /ai-help (ronda 28). El efecto hash de Terms.tsx
 * (ronda 32) queda descartado: solo desplaza tras renderizar, y aquí
 * la página ni siquiera renderizaba (el loader es el fallback del
 * Suspense, previo al montaje de Terms).
 *
 * Cubre: (1) el importador resuelve → la página renderiza (sin
 * loader infinito); (2) el importador se cuelga → tras el tope
 * aparece el error con Reintentar, no "Cargando..." para siempre;
 * (3) Reintentar vuelve a cargar el chunk; (4) el cableado de
 * App.tsx usa ImperativeLazyRoute para /terms, /docs/legal/terms
 * (reutiliza el mismo importador) y /moderator-request (sin `lazy`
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

const FakeTerms = () => (
  <div>
    <h1>Términos y Condiciones</h1>
    <section id="modelo-moderacion">
      <h2>Modelo de moderación</h2>
    </section>
  </div>
);

const FakeModeratorRequest = () => (
  <div>
    <h1>Solicitud de moderador</h1>
    <p>Únete al equipo de moderación</p>
  </div>
);

const renderRoute = (
  importer: () => Promise<unknown>,
  chunkName: string,
  errorTitle: string,
  timeoutMs = 150,
) =>
  render(
    <MemoryRouter>
      <ImperativeLazyRoute
        importer={importer}
        chunkName={chunkName}
        chunkTimeoutMs={timeoutMs}
        errorTitle={errorTitle}
        fallbackPath="/"
        fallbackLabel="Volver al inicio"
      />
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.useRealTimers();
});

describe.each([
  {
    label: "/terms",
    chunkName: "pages-terms",
    errorTitle: "No se pudo cargar los términos y condiciones",
    FakePage: FakeTerms,
    heading: "Términos y Condiciones",
  },
  {
    label: "/moderator-request",
    chunkName: "pages-moderator-request",
    errorTitle: "No se pudo cargar la solicitud de moderador",
    FakePage: FakeModeratorRequest,
    heading: "Solicitud de moderador",
  },
])("R33-P29: $label con tope de carga y Reintentar", ({
  chunkName,
  errorTitle,
  FakePage,
  heading,
}) => {
  it("el chunk resuelve → la página renderiza, sin loader infinito", async () => {
    renderRoute(() => Promise.resolve({ default: FakePage }), chunkName, errorTitle);
    await screen.findByText(heading);
    expect(screen.queryByText("Cargando...")).not.toBeInTheDocument();
  });

  it("el chunk se cuelga → tras el tope aparece el error con Reintentar", async () => {
    renderRoute(() => new Promise(() => {}), chunkName, errorTitle);
    // Mientras carga, el PageLoader está visible (comportamiento
    // normal); tras el tope debe salir de ahí.
    await screen.findByText("Cargando...");
    await screen.findByText(errorTitle, {}, { timeout: 5000 });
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
      return Promise.resolve({ default: FakePage });
    };
    renderRoute(flakyImporter, chunkName, errorTitle);
    await screen.findByText(errorTitle, {}, { timeout: 5000 });
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await screen.findByText(heading);
    expect(attempts).toBe(2);
  });
});

describe("R33-P29: cableado de /terms y /moderator-request en App.tsx", () => {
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

  it("/terms usa ImperativeLazyRoute, no un lazy pelado", () => {
    const appTsx = readAppTsx();
    // El importador es const a nivel de módulo (identidad estable).
    expect(appTsx).toContain(
      'const importTermsChunk = () => import("@/pages/Terms")',
    );
    expect(appTsx).toContain('chunkName="pages-terms"');
    // Ya no hay const lazy de Terms ni ruta pelada.
    expect(appTsx).not.toContain("const Terms = lazyWithDefault");
    expect(appTsx).not.toContain("element={<Terms />}");
  });

  it("/docs/legal/terms reutiliza el mismo importador imperativo", () => {
    const appTsx = readAppTsx();
    // Dos rutas comparten importTermsChunk: /terms y /docs/legal/terms.
    const uses = appTsx.split("importer={importTermsChunk}").length - 1;
    expect(uses).toBe(2);
    expect(appTsx).toContain('path="/docs/legal/terms"');
  });

  it("/moderator-request usa ImperativeLazyRoute, no un lazy pelado", () => {
    const appTsx = readAppTsx();
    // El importador es const a nivel de módulo (identidad estable).
    expect(appTsx).toContain(
      'const importModeratorRequestChunk = () => import("@/pages/ModeratorRequest")',
    );
    expect(appTsx).toContain('chunkName="pages-moderator-request"');
    // Ya no hay const lazy de ModeratorRequest ni ruta pelada.
    expect(appTsx).not.toContain("const ModeratorRequest = lazyWithDefault");
    expect(appTsx).not.toContain("element={<ModeratorRequest />}");
  });
});
