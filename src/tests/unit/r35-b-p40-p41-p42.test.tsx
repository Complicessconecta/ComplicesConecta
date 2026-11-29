/**
 * RONDA 35 — STREAM B: P-41 + P-40 (resto) + P-42.
 *
 * Los tres se VERIFICARON en vivo en el test dirigido del PR #96
 * (2026-11-29 00:14–00:29 CST, dispositivo + nube): son defectos de
 * la app, no artefactos del navegador.
 *
 * P-41 — /project-info en tema OSCURO: la pestaña activa queda en
 * texto blanco sobre píldora blanca, casi ilegible ("README",
 * "Moderadores"); en claro sí se lee (píldora rosa). Causa raíz:
 * las pestañas son `Button` con `variant="default"` cuando están
 * activas y TODAS llevan `className="text-white"`. La variante
 * default es `bg-primary text-primary-foreground`, y en `.dark`
 * `--primary` es casi blanco (`210 40% 98%`) con
 * `--primary-foreground` oscuro (`222.2 47.4% 11.2%`) — el par del
 * tema ES legible — pero el `text-white` forzado (que tailwind-merge
 * resuelve por encima de `text-primary-foreground`) lo rompe en
 * oscuro. En claro `--primary` es rosa (`345 85% 65%`) con
 * `--primary-foreground` blanco, así que el mismo `text-white` no
 * se notaba. Fix: la pestaña activa usa `text-primary-foreground`
 * (el par del tema manda en ambos temas; en claro queda idéntico:
 * píldora rosa + texto blanco) y las inactivas conservan
 * `text-white` (fantasma sobre la página morada fija).
 *
 * P-40 (resto) — Misma pérdida literal-ASCII que P-35 (r34),
 * fuera de la pestaña Moderadores: pestaña README, pestaña Notas
 * de Versión (cada ítem) y tarjetas de acción. Verificado en bytes
 * como en r34: el archivo es UTF-8 válido y los "?" son ASCII `?`
 * literales (`od`: `<li> ? Verificador`), mientras "Moderación" en
 * la misma superficie lleva su ó UTF-8 correcta; las tildes
 * perdidas son ASCII plano ("Mxico", "aplicacin"). No es un fallo
 * de codificación en ejecución: las cadenas perdieron los glifos
 * al escribirse. Los emojis originales exactos son irrecuperables
 * (el historial no los rescata, como en P-35); los elegidos
 * restauran la intención por ítem y se documentan en
 * `~/workspace/r35-patches/stream-b-p40-p41-p42.md`. No se toca lo
 * ya restaurado en P-35 salvo el pin de regresión.
 *
 * P-42 — /profiles en tema CLARO: el título "Búsqueda Inteligente
 * por IA" es texto blanco sobre tarjeta blanca, invisible. Causa
 * raíz: la página es morada fija por diseño (`min-h-screen
 * bg-linear-to-br from-gray-900 via-purple-900 to-violet-800`) y
 * todo su contenido es blanco fijo — pero la tarjeta de búsqueda
 * IA es la ÚNICA que usa el `Card` pelado (`bg-card`, blanco en
 * tema claro), mientras la tarjeta hermana "Filtros Avanzados" ya
 * usa la superficie de vidrio oscuro fija (`bg-white/10
 * backdrop-blur-sm border-white/20`). Fix: la tarjeta IA usa la
 * misma superficie fija que su hermana, así que su contenido
 * blanco (título, input, sugerencias) es legible en claro Y en
 * oscuro, sin tocar el resto de la página.
 *
 * DISCRIMINACIÓN: cada describe falla sin su fix (verificado con
 * `git stash push -- <archivos de app>`) y pasa con él. Los tests
 * asertan clases y texto (jsdom no aplica CSS), igual que las
 * rondas anteriores.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getUser: () => Promise.resolve({ data: { user: null }, error: null }),
    },
    from: () => ({
      select: () => Promise.resolve({ data: [], error: null }),
    }),
    storage: {
      from: () => ({
        upload: () =>
          Promise.resolve({ data: { path: "cvs/test.pdf" }, error: null }),
      }),
    },
  },
}));

const authState = vi.hoisted(() => ({
  user: null,
  profile: null,
  isAuthenticated: () => false,
}));

vi.mock("@/features/auth/useAuth", () => ({
  useAuth: () => authState,
}));

vi.mock("@/hooks/useToast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

import { render, screen, fireEvent, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import ProjectInfo from "@/pages/ProjectInfo";
import Profiles from "@/pages/profiles/shared/Profiles";

const srcPath = (...parts: string[]) =>
  path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "..",
    "..",
    ...parts,
  );

/** Tokens de clase de un elemento (split por espacio). */
function tokens(el: Element | null): string[] {
  return (el?.getAttribute("class") ?? "").split(/\s+/).filter(Boolean);
}

function openProjectInfo() {
  render(
    <MemoryRouter initialEntries={["/project-info"]}>
      <ProjectInfo />
    </MemoryRouter>,
  );
}

function openReleasesTab() {
  openProjectInfo();
  fireEvent.click(screen.getByRole("button", { name: /notas de versión/i }));
}

function openModeratorsTab() {
  openProjectInfo();
  fireEvent.click(screen.getByRole("button", { name: /moderadores/i }));
}

/** Renderiza /profiles en modo demo (rama local, sin Supabase). */
async function openProfilesDemo() {
  localStorage.setItem("demo_authenticated", "true");
  render(
    <MemoryRouter initialEntries={["/profiles"]}>
      <Profiles />
    </MemoryRouter>,
  );
  return screen.findByText("Búsqueda Inteligente por IA");
}

describe("r35 P-41: la pestaña activa de /project-info se lee en oscuro y en claro", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it("la pestaña activa (README) usa el par del tema, no text-white forzado", () => {
    openProjectInfo();
    const active = screen.getByRole("button", { name: /^readme$/i });
    expect(tokens(active)).toContain("bg-primary");
    expect(tokens(active)).toContain("text-primary-foreground");
    expect(tokens(active)).not.toContain("text-white");
  });

  it("al cambiar de pestaña, la nueva activa sigue el par del tema y la anterior vuelve a text-white", () => {
    openProjectInfo();
    fireEvent.click(
      screen.getByRole("button", { name: /notas de versión/i }),
    );
    const active = screen.getByRole("button", { name: /notas de versión/i });
    expect(tokens(active)).toContain("bg-primary");
    expect(tokens(active)).toContain("text-primary-foreground");
    expect(tokens(active)).not.toContain("text-white");
    const inactive = screen.getByRole("button", { name: /^readme$/i });
    expect(tokens(inactive)).toContain("text-white");
  });

  it("la pestaña Moderadores activa también usa el par del tema", () => {
    openModeratorsTab();
    const active = screen.getByRole("button", { name: /moderadores/i });
    expect(tokens(active)).toContain("bg-primary");
    expect(tokens(active)).toContain("text-primary-foreground");
    expect(tokens(active)).not.toContain("text-white");
  });

  it("mecanismo: en oscuro --primary es casi blanco con foreground oscuro; en claro es rosa con foreground blanco", () => {
    // src/styles/index.css es el que carga main.tsx (ver nota ronda 5
    // en src/index.css); ambos llevan los mismos tokens.
    for (const cssFile of ["styles/index.css", "index.css"]) {
      const css = readFileSync(srcPath(cssFile), "utf8");
      const darkBlock = css.split(".dark {")[1] ?? "";
      expect(
        darkBlock,
        `${cssFile}: .dark --primary debe ser casi blanco`,
      ).toContain("--primary: 210 40% 98%;");
      expect(
        darkBlock,
        `${cssFile}: .dark --primary-foreground debe ser oscuro`,
      ).toContain("--primary-foreground: 222.2 47.4% 11.2%;");
      const lightBlock = css.split(".dark {")[0] ?? "";
      expect(
        lightBlock,
        `${cssFile}: :root --primary debe ser rosa`,
      ).toContain("--primary: 345 85% 65%;");
      expect(
        lightBlock,
        `${cssFile}: :root --primary-foreground debe ser blanco`,
      ).toContain("--primary-foreground: 0 0% 100%;");
    }
  });
});

describe("r35 P-40: glifos restaurados en README, Notas de Versión y tarjetas de acción", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it("la pestaña README recupera sus tildes", () => {
    openProjectInfo();
    expect(
      screen.getByText(/la plataforma de intercambio de parejas más exclusiva/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/segura de México \+18/i)).toBeInTheDocument();
    expect(
      screen.getByText(/algoritmo basado en big five \+ traits específicos swinger/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/geolocalización avanzada con fórmula de haversine/i),
    ).toBeInTheDocument();
    expect(screen.getByText("Políticas RLS")).toBeInTheDocument();
    expect(screen.getByText("Índices Optimizados")).toBeInTheDocument();
  });

  it("cada ítem de Notas de Versión lleva su emoji (ningún '?' literal)", () => {
    openReleasesTab();
    // v3.5.0 — un "?" por ítem.
    const v350: Array<[string, string]> = [
      ["🤖", "Verificador IA de Consentimiento en Chats"],
      ["🖼️", "Galerías NFT-Verificadas con GTK"],
      ["🎯", "Matching Predictivo con Graphs Sociales (Neo4j)"],
      ["🌱", "Eventos Virtuales Sostenibles con Tokens"],
      ["✅", "Neo4j Graph Database 100% operativo"],
      ["📚", "Documentación consolidada y actualizada"],
      ["📖", "Guía de instalación completa"],
      ["🗄️", "107 tablas + 122 políticas RLS"],
    ];
    // v3.2.0 — dos "?" por ítem.
    const v320: Array<[string, string]> = [
      ["🤖", "Algoritmo de matching con IA"],
      ["📍", "Geolocalización avanzada"],
      ["💬", "Chat en tiempo real"],
      ["📹", "Video chat P2P"],
      ["🔔", "Sistema de notificaciones"],
    ];
    // v3.1.0 — dos "?" por ítem, tres en Galerías.
    const v310: Array<[string, string]> = [
      ["👥", "Perfiles de pareja completos"],
      ["📸", "Galerías públicas y privadas"],
      ["✅", "Sistema de verificación"],
      ["🎉", "Eventos y experiencias"],
    ];
    // v3.0.0 — dos "?" por ítem, tres en Supabase.
    const v300: Array<[string, string]> = [
      ["⚛️", "Migración a React 18"],
      ["🎨", "Nuevo diseño con Tailwind CSS"],
      ["🔗", "Integración con Supabase"],
      ["📱", "PWA y capacidades nativas"],
    ];
    for (const [emoji, text] of [...v350, ...v320, ...v310, ...v300]) {
      expect(
        screen.getByText(`${emoji} ${text}`),
        `ítem "${text}" debe llevar ${emoji}`,
      ).toBeInTheDocument();
    }
    // Ningún <li> de la pestaña empieza con "?" (literal ASCII).
    const items = screen.getAllByRole("listitem");
    for (const li of items) {
      expect(li.textContent ?? "").not.toMatch(/^\s*\?/);
    }
  });

  it("las tarjetas de acción recuperan sus tildes", () => {
    openProjectInfo();
    expect(
      screen.getByText("Descarga la aplicación para Android"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Obtén ayuda y reporta problemas"),
    ).toBeInTheDocument();
  });

  it("no quedan formas perdidas en el archivo (fuente)", () => {
    const src = readFileSync(srcPath("pages", "ProjectInfo.tsx"), "utf8");
    for (const lost of [
      "ms exclusiva",
      "Mxico",
      "especficos",
      "Geolocalizacin",
      "frmula",
      "Polticas",
      // "ndices" es subcadena de la forma CORRECTA "Índices", así
      // que se comprueba aparte con el `>` que solo tiene la forma
      // perdida (`>ndices Optimizados` vs `>Índices Optimizados`).
      "Documentacin",
      "instalacin",
      "Gua de",
      "Migracin",
      "diseo",
      "aplicacin",
      "Obten ayuda",
      "envo de solicitud",
    ]) {
      expect(src, `ProjectInfo.tsx no debe contener "${lost}"`).not.toContain(
        lost,
      );
    }
    // Ningún <li> del archivo empieza con "?" literal.
    expect(src).not.toMatch(/<li>\s*\?/);
    expect(src).not.toContain(">ndices Optimizados");
  });

  it("pin de regresión P-35: la pestaña Moderadores sigue intacta", () => {
    openModeratorsTab();
    expect(
      screen.getByRole("heading", { name: /programa de moderadores/i }),
    ).toHaveTextContent("🛡️ Programa de Moderadores");
    expect(
      screen.getByRole("heading", { name: /únete al equipo de moderación/i }),
    ).toHaveTextContent("🤝 Únete al Equipo de Moderación");
    expect(
      screen.getByRole("heading", { name: /qué hace un moderador/i }),
    ).toHaveTextContent("❓ ¿Qué hace un Moderador?");
    expect(
      screen.getByRole("heading", { name: /beneficios/i }),
    ).toHaveTextContent("🎁 Beneficios");
    expect(
      screen.getByRole("heading", { name: /requisitos/i }),
    ).toHaveTextContent("📋 Requisitos");
  });
});

describe("r35 P-42: el título de búsqueda por IA se lee en claro y en oscuro", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it("la tarjeta de búsqueda IA usa la superficie oscura fija, como su hermana de filtros", async () => {
    const title = await openProfilesDemo();
    expect(title).toBeInTheDocument();
    // La raíz del Card es el primer ancestro con rounded-lg.
    const card = title.closest(".rounded-lg");
    expect(card).not.toBeNull();
    expect(tokens(card)).toContain("bg-white/10");
    expect(tokens(card)).toContain("backdrop-blur-sm");
    expect(tokens(card)).toContain("border-white/20");
    expect(tokens(card)).not.toContain("bg-card");
    // El título sigue siendo blanco: legible porque la superficie
    // ya es oscura fija en ambos temas.
    expect(tokens(title)).toContain("text-white");
  });

  it("la tarjeta hermana de filtros ya usaba esa superficie (convención del archivo)", async () => {
    await openProfilesDemo();
    // "Filtros Avanzados" es el encabezado HERMANO de la tarjeta
    // (no su hijo): se sube desde una etiqueta que sí vive dentro
    // de la tarjeta ("Ubicación").
    const locationLabel = screen.getByText("Ubicación");
    const card = locationLabel.closest(".rounded-lg");
    expect(card).not.toBeNull();
    expect(tokens(card)).toContain("bg-white/10");
    expect(tokens(card)).toContain("backdrop-blur-sm");
    expect(tokens(card)).toContain("border-white/20");
  });

  it("mecanismo: la página es oscura fija pero bg-card es blanco en claro", () => {
    const src = readFileSync(
      srcPath("pages", "profiles", "shared", "Profiles.tsx"),
      "utf8",
    );
    expect(src).toContain(
      "bg-linear-to-br from-gray-900 via-purple-900 to-violet-800",
    );
    const css = readFileSync(srcPath("styles", "index.css"), "utf8");
    const lightBlock = css.split(".dark {")[0] ?? "";
    expect(lightBlock).toContain("--card: 0 0% 100%;");
    // El título es texto blanco fijo: solo es legible si su
    // superficie es oscura fija, no bg-card.
    expect(src).toContain("Búsqueda Inteligente por IA");
    expect(src).toMatch(
      /<h3 className="text-lg font-semibold text-white drop-shadow-md">\s*Búsqueda Inteligente por IA/,
    );
  });
});
