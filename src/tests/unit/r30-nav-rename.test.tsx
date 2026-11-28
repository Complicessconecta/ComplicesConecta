/**
 * Ronda 30 — stream NAV: Blog → Guías, Carreras → Únete al equipo,
 * engranaje Configuración → /settings.
 *
 * Causa (observaciones de Wacko, capturas 433122–433129, 2026-11-28
 * 10:34–10:37 CST):
 * 1. "Blog" es contenido de guías/ayuda para registro y navegación, no
 *    un blog: menú + título de página pasan a "Guías". La ruta /blog NO
 *    se renombra (solo etiquetas/títulos).
 * 2. El engranaje "Configuración" del menú lateral (HeaderNav, Sheet
 *    móvil) mandaba a /info cuando no hay sesión — duplicado del ítem
 *    "Info" que ya existe con su propio nombre en "Explorar". El
 *    destino real es /settings. El engranaje junto a "Tema y fondo"
 *    NO es este: ese abre los ajustes de animación/fondo (evento
 *    OPEN_ANIMATION_SETTINGS_EVENT), no navega a ningún lado.
 * 3. "Carreras" → "Únete al equipo" SOLO como etiqueta de menú (la
 *    página Careers es del stream TEAM; no se toca aquí).
 *
 * Dónde vive el menú: NO en AppSidebar.tsx (ese sidebar solo se usa
 * vía src/layouts/AppLayout.tsx, sin importadores vivos) sino en
 * src/components/HeaderNav.tsx: `secondaryNavItems` (secciones
 * "Contenido & Empresa" / "Explorar"), renderizado en el dropdown
 * "Más" de escritorio y en el Sheet lateral móvil.
 *
 * DISCRIMINACIÓN: contra el árbol sin modificar (410ed57b) este
 * archivo FALLA: el menú dice "Blog"/"Carreras", el título de la
 * página dice "Blog ComplicesConecta" y el engranaje navega a /info.
 * Pasa con el fix. Verificado con la corrida FAIL-before antes de
 * implementar.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const authState = vi.hoisted(() => ({ authed: false }));

vi.mock("@/features/auth/useAuth", () => ({
  useAuth: () => ({
    user: null,
    profile: null,
    loading: false,
    signIn: vi.fn(),
    signOut: vi.fn(),
    isAuthenticated: () => authState.authed,
    isAdmin: () => false,
    isDemo: () => false,
    isDemoMode: () => false,
    getProfileType: () => null,
    shouldUseRealSupabase: () => false,
    appMode: "production" as const,
  }),
}));

vi.mock("@/components/ui/ThemeToggle", () => ({
  ThemeToggle: () => null,
}));

import { render, fireEvent, screen, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { HeaderNav } from "@/components/HeaderNav";
import { Footer } from "@/components/Footer";
import Blog from "@/pages/Blog";

let lastPathname = "";

function LocationSpy() {
  const location = useLocation();
  lastPathname = location.pathname;
  return null;
}

function readSrc(rel: string): string {
  return readFileSync(
    path.join(
      path.dirname(fileURLToPath(import.meta.url)),
      "..",
      "..",
      rel,
    ),
    "utf-8",
  );
}

function renderHeaderNav() {
  lastPathname = "";
  return render(
    <MemoryRouter initialEntries={["/discover"]}>
      <LocationSpy />
      <HeaderNav />
    </MemoryRouter>,
  );
}

/** Abre el Sheet lateral móvil (el "sidebar" con las secciones). */
function openMobileMenu(container: HTMLElement): void {
  const trigger = container.querySelector(
    'button[aria-label="Abrir menú"]',
  ) as HTMLButtonElement | null;
  expect(trigger).toBeTruthy();
  fireEvent.click(trigger!);
}

beforeEach(() => {
  authState.authed = false;
});

describe("r30-nav: Blog → Guías (menú, pie y título de página)", () => {
  it("el menú lateral muestra Guías y ya no Blog", () => {
    const { container } = renderHeaderNav();
    openMobileMenu(container);
    expect(screen.getByText("Guías")).toBeInTheDocument();
    expect(screen.queryByText("Blog")).toBeNull();
  });

  it("el título de la página dice Guías ComplicesConecta", () => {
    render(
      <MemoryRouter initialEntries={["/blog"]}>
        <Blog />
      </MemoryRouter>,
    );
    expect(
      screen.getByRole("heading", { level: 1 }),
    ).toHaveTextContent("Guías ComplicesConecta");
    expect(screen.queryByText("Blog ComplicesConecta")).toBeNull();
  });

  it("el pie muestra Guías enlazando a /blog", () => {
    render(
      <MemoryRouter initialEntries={["/discover"]}>
        <Footer />
      </MemoryRouter>,
    );
    const link = screen.getByText("Guías");
    expect(link.closest("a")?.getAttribute("href")).toBe("/blog");
    expect(screen.queryByText("Blog")).toBeNull();
  });

  it("la ruta /blog se mantiene (solo cambian etiquetas)", () => {
    const app = readSrc("App.tsx");
    expect(app).toContain('path="/blog"');
    const headerNav = readSrc("components/HeaderNav.tsx");
    expect(headerNav).toContain('path: "/blog"');
  });

  it("fuente: HeaderNav/Blog/Footer ya no contienen el nombre Blog", () => {
    expect(readSrc("components/HeaderNav.tsx")).toContain('name: "Guías"');
    expect(readSrc("components/HeaderNav.tsx")).not.toContain(
      'name: "Blog"',
    );
    expect(readSrc("pages/Blog.tsx")).toContain("Guías ComplicesConecta");
    expect(readSrc("pages/Blog.tsx")).not.toContain("Blog ComplicesConecta");
    expect(readSrc("components/Footer.tsx")).not.toContain("Blog");
  });
});

describe("r30-nav: Carreras → Únete al equipo (solo etiqueta de menú)", () => {
  it("el menú lateral muestra Únete al equipo y ya no Carreras", () => {
    const { container } = renderHeaderNav();
    openMobileMenu(container);
    expect(screen.getByText("Únete al equipo")).toBeInTheDocument();
    expect(screen.queryByText("Carreras")).toBeNull();
  });

  it("el pie muestra Únete al equipo enlazando a /careers", () => {
    render(
      <MemoryRouter initialEntries={["/discover"]}>
        <Footer />
      </MemoryRouter>,
    );
    const link = screen.getByText("Únete al equipo");
    expect(link.closest("a")?.getAttribute("href")).toBe("/careers");
    expect(screen.queryByText("Carrera")).toBeNull();
  });

  it("fuente: HeaderNav ya no contiene Carreras y la ruta /careers se mantiene", () => {
    const headerNav = readSrc("components/HeaderNav.tsx");
    expect(headerNav).toContain('name: "Únete al equipo"');
    expect(headerNav).not.toContain('name: "Carreras"');
    expect(headerNav).toContain('path: "/careers"');
  });
});

describe("r30-nav: engranaje Configuración → /settings", () => {
  it("el engranaje Configuración del menú lateral navega a /settings (no a /info)", () => {
    const { container } = renderHeaderNav();
    openMobileMenu(container);
    const configBtn = screen.getByText("Configuración");
    fireEvent.click(configBtn);
    expect(lastPathname).toBe("/settings");
  });

  it("no se crea una entrada Información duplicada por el engranaje", () => {
    const { container } = renderHeaderNav();
    openMobileMenu(container);
    // "Info" existe UNA sola vez: el ítem propio de "Explorar".
    expect(screen.getAllByText("Info")).toHaveLength(1);
    // Y el engranaje no apunta a /info en la fuente.
    expect(readSrc("components/HeaderNav.tsx")).not.toContain(
      'handleNavigation("/info")',
    );
  });

  it("el engranaje de Tema y fondo sigue abriendo ajustes de animación (no navega)", () => {
    const { container } = renderHeaderNav();
    openMobileMenu(container);
    // Hay dos engranajes de animación con el mismo aria-label (header de
    // escritorio + Sheet móvil): el del Sheet es el que está junto a
    // "Tema y fondo" al pie del menú lateral.
    const dialog = screen.getByRole("dialog");
    const themeGear = within(dialog).getByLabelText(
      "Ajustes de animación y fondo",
    );
    expect(themeGear).toBeInTheDocument();
    fireEvent.click(themeGear);
    expect(lastPathname).toBe("/discover");
  });
});
