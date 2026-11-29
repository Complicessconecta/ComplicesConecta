/**
 * Ronda 38, stream B — P-46, P-47, P-48, P-49 y P-50 (observaciones
 * en vivo de Wacko, 2026-11-29 04:51–04:54 CST).
 *
 * - P-46: badges de /news ilegibles (texto -300 sobre fondo 20%
 *   opaco sobre tarjeta morada). Fix: texto -100 (casi sólido) +
 *   fondo 50% + borde 60% en los 3 badges de cabecera, en
 *   getTypeColor (major/minor/foundation/default) y en los 2 badges
 *   de stats del timeline (mismo patrón, misma página).
 * - P-47: "Info" pasa de categoría "Explorar" a "Ayuda" (donde viven
 *   FAQ, Soporte, Chat (Info)). La ruta /info no cambia.
 * - P-48: la diapositiva Beta (paso 2) del modal de bienvenida tenía
 *   el FAQ como texto plano ("...repórtalos en FAQ."). Fix: el mismo
 *   botón discreto con HelpCircle del paso 1 (cierra el modal y abre
 *   /faq) y la descripción sin "en FAQ.".
 * - P-49: los títulos con emoji (🪙, 👋, 🌍, 🛡️, 🎯) dentro del h2
 *   con `bg-clip-text text-transparent` se renderizan como discos
 *   vacíos. Fix: el emoji sale del título (el icono Lucide de la
 *   diapositiva ya está arriba, en el círculo). Las píldoras de
 *   WelcomeSlideBadge CONSERVAN sus emojis: fondo sólido + texto de
 *   alto contraste, no el patrón gradiente — no se tocan.
 * - P-50: barrido completo de acentos/ñ en News.tsx (misma clase
 *   P-35/P-40; el archivo nació mutilado en el commit 87706360).
 *
 * Discriminación (FAIL-before): con los archivos de app en el árbol
 * base (stash), fallan los tests de contraste (P-46), de categoría
 * (P-47), del botón FAQ en Beta (P-48), de títulos sin emoji (P-49)
 * y de cadenas con acentos (P-50). Pasan con el fix.
 *
 * NO se toca aquí: toast, campana, dock ni mecanismo +50 (stream A).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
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

import { createRoot, type Root } from "react-dom/client";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import {
  MemoryRouter,
  useLocation,
  createMemoryRouter,
  RouterProvider,
  type Router as RemixRouter,
} from "react-router-dom";
import { HeaderNav } from "@/components/HeaderNav";
import { WelcomeModal } from "@/components/modals/WelcomeModal";
import News from "@/pages/News";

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

let lastPathname = "";

function LocationSpy() {
  const location = useLocation();
  lastPathname = location.pathname;
  return null;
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

function openMobileMenu(container: HTMLElement): void {
  const trigger = container.querySelector(
    'button[aria-label="Abrir menú"]',
  ) as HTMLButtonElement | null;
  expect(trigger).toBeTruthy();
  fireEvent.click(trigger!);
}

function renderNews() {
  return render(
    <MemoryRouter initialEntries={["/news"]}>
      <News />
    </MemoryRouter>,
  );
}

function goToStep(step: number) {
  for (let i = 0; i < step; i++) {
    fireEvent.click(screen.getByRole("button", { name: /Siguiente/ }));
  }
}

/** Monta el modal en un router real ("/" + "/faq"). */
function mountModalRouter(): {
  container: HTMLElement;
  root: Root;
  router: RemixRouter;
  onClose: ReturnType<typeof vi.fn>;
} {
  const onClose = vi.fn();
  const router = createMemoryRouter(
    [
      {
        path: "/",
        element: <WelcomeModal isOpen onClose={onClose} />,
      },
      { path: "/faq", element: <div>FAQ (destino)</div> },
    ],
    { initialEntries: ["/"] },
  );
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  root.render(<RouterProvider router={router} />);
  return { container, root, router, onClose };
}

beforeEach(() => {
  authState.authed = false;
  window.localStorage.clear();
  document.body.innerHTML = "";
});

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

/* ------------------------------------------------------------------ */
/* P-46: badges de /news con contraste legible.                       */
/* ------------------------------------------------------------------ */
describe("r38-b P-46: badges de News legibles", () => {
  it("los 3 badges de cabecera usan texto casi sólido (-100) sobre fondo 50%", () => {
    renderNews();
    const cases: Array<[string, string, string]> = [
      ["Production Ready", "text-green-100", "from-green-500/50"],
      ["AI-Native", "text-blue-100", "from-blue-500/50"],
      ["Enterprise Grade", "text-purple-100", "from-purple-500/50"],
    ];
    for (const [label, textClass, bgClass] of cases) {
      const badge = screen.getByText(label);
      expect(badge.className).toContain(textClass);
      expect(badge.className).toContain(bgClass);
      // Sin el texto -300 lavado del estado anterior.
      expect(badge.className).not.toMatch(/text-(green|blue|purple)-300/);
    }
  });

  it("los badges de tipo (getTypeColor) usan el mismo contraste alto", () => {
    renderNews();
    // 7 major, 1 minor, 1 foundation.
    for (const badge of screen.getAllByText("Actualización Mayor")) {
      expect(badge.className).toContain("text-green-100");
      expect(badge.className).toContain("from-green-500/50");
    }
    const minor = screen.getByText("Mejoras y Correcciones");
    expect(minor.className).toContain("text-blue-100");
    expect(minor.className).toContain("from-blue-500/50");
    const foundation = screen.getByText("Versión Fundacional");
    expect(foundation.className).toContain("text-purple-100");
    expect(foundation.className).toContain("from-purple-500/50");
  });

  it("los badges de stats del timeline (mismo patrón) también suben contraste", () => {
    renderNews();
    // "107 tablas" vive en 3 tarjetas (v3.5.0 ×2, v3.4.1).
    for (const tablas of screen.getAllByText("107 tablas")) {
      expect(tablas.className).toContain("text-purple-100");
      expect(tablas.className).toContain("bg-purple-500/40");
    }
    const performance = screen.getByText("50-100x mejora");
    expect(performance.className).toContain("text-blue-100");
    expect(performance.className).toContain("bg-blue-500/40");
  });

  it("fuente: News.tsx ya no usa texto -300 sobre fondo /20 o /10 en badges", () => {
    const news = readSrc("pages/News.tsx");
    expect(news).not.toContain("text-green-300 border-green-400/30");
    expect(news).not.toContain("text-blue-300 border-blue-400/30");
    expect(news).not.toContain("text-purple-300 border-purple-400/30");
    expect(news).not.toContain("bg-purple-500/10");
    expect(news).not.toContain("bg-blue-500/10");
  });
});

/* ------------------------------------------------------------------ */
/* P-47: "Info" en la categoría Ayuda.                               */
/* ------------------------------------------------------------------ */
describe("r38-b P-47: Info vive en Ayuda, no en Explorar", () => {
  it("fuente: el ítem Info tiene categoría Ayuda y la ruta /info se mantiene", () => {
    const headerNav = readSrc("components/HeaderNav.tsx");
    expect(headerNav).toContain(
      '{ name: "Info", path: "/info", icon: Info, category: "Ayuda" }',
    );
    expect(headerNav).not.toContain(
      '{ name: "Info", path: "/info", icon: Info, category: "Explorar" }',
    );
    // Stories y Feed sí siguen en Explorar: solo Info se mueve.
    expect(headerNav).toContain(
      '{ name: "Stories", path: "/stories", icon: Image, category: "Explorar" }',
    );
  });

  it("el menú lateral agrupa Info bajo Ayuda (junto a FAQ y Soporte)", () => {
    const { container } = renderHeaderNav();
    openMobileMenu(container);
    const dialog = screen.getByRole("dialog");
    const ayudaHeading = screen.getByRole("heading", { name: "Ayuda" });
    const ayudaSection = ayudaHeading.closest("div")!;
    expect(ayudaSection.textContent).toContain("Info");
    expect(ayudaSection.textContent).toContain("FAQ");
    expect(ayudaSection.textContent).toContain("Soporte");
    const explorarHeading = screen.getByRole("heading", {
      name: "Explorar",
    });
    const explorarSection = explorarHeading.closest("div")!;
    expect(explorarSection.textContent).not.toContain("Info");
    expect(dialog).toBeTruthy();
    expect(container).toBeTruthy();
  });

  it("Info sigue navegando a /info (solo cambia la categoría)", () => {
    const { container } = renderHeaderNav();
    openMobileMenu(container);
    fireEvent.click(screen.getByText("Info"));
    expect(lastPathname).toBe("/info");
  });
});

/* ------------------------------------------------------------------ */
/* P-48: botón FAQ también en la diapositiva Beta (paso 2).          */
/* ------------------------------------------------------------------ */
describe("r38-b P-48: FAQ como botón en la diapositiva Beta", () => {
  it("la diapositiva Beta tiene el botón FAQ que cierra el modal y abre /faq", async () => {
    const { root, router, container, onClose } = mountModalRouter();
    try {
      expect(
        await screen.findByText("¡Bienvenido", {}, { timeout: 5000 }),
      ).toBeTruthy();
      goToStep(2);
      expect(
        await screen.findByText("Versión Beta Exclusiva", {}, {
          timeout: 5000,
        }),
      ).toBeTruthy();
      // Antes: "FAQ" era texto plano dentro de la descripción —
      // getByRole("button") no lo encontraba y este test fallaba.
      const faqButton = screen.getByRole("button", { name: /FAQ/ });
      fireEvent.click(faqButton);
      expect(onClose).toHaveBeenCalled();
      expect(router.state.location.pathname).toBe("/faq");
      expect(
        await screen.findByText("FAQ (destino)", {}, { timeout: 5000 }),
      ).toBeTruthy();
    } finally {
      root.unmount();
      container.remove();
    }
  });

  it("la descripción Beta ya no dice 'en FAQ.' (el botón es el enlace)", async () => {
    const { root, container } = mountModalRouter();
    try {
      expect(
        await screen.findByText("¡Bienvenido", {}, { timeout: 5000 }),
      ).toBeTruthy();
      goToStep(2);
      expect(
        await screen.findByText("Versión Beta Exclusiva", {}, {
          timeout: 5000,
        }),
      ).toBeTruthy();
      expect(document.body.textContent).toContain(
        "Si encuentras problemas, repórtalos.",
      );
      expect(document.body.textContent).not.toContain("repórtalos en FAQ");
    } finally {
      root.unmount();
      container.remove();
    }
  });

  it("pin: la diapositiva Tokens (paso 1) conserva su botón FAQ", async () => {
    const { root, router, container, onClose } = mountModalRouter();
    try {
      expect(
        await screen.findByText("¡Bienvenido", {}, { timeout: 5000 }),
      ).toBeTruthy();
      goToStep(1);
      expect(
        await screen.findByText("Sistema de Tokens CMPX", {}, {
          timeout: 5000,
        }),
      ).toBeTruthy();
      const faqButton = screen.getByRole("button", { name: /FAQ/ });
      fireEvent.click(faqButton);
      expect(onClose).toHaveBeenCalled();
      expect(router.state.location.pathname).toBe("/faq");
    } finally {
      root.unmount();
      container.remove();
    }
  });
});

/* ------------------------------------------------------------------ */
/* P-49: títulos sin emoji dentro del h2 con gradiente.              */
/* ------------------------------------------------------------------ */
/* Los 5 emojis que vivían al inicio de los títulos del modal (P-49). */
const TITLE_EMOJIS = ["👋", "🪙", "🌍", "🛡️", "🎯"] as const;

const SLIDE_TITLES_SIN_EMOJI = [
  "¡Bienvenido",
  "Sistema de Tokens CMPX",
  "Versión Beta Exclusiva",
  "Funciones Premium Gratis",
  "Próximamente: World ID",
  "Primera App con Ley Olimpia 100%",
  "Sistema de Moderación",
  "¡Todo es Interactivo!",
] as const;

describe("r38-b P-49: títulos del modal sin emoji vacío", () => {
  it("los 8 títulos se renderizan sin emoji y conservan el degradado", () => {
    render(
      <MemoryRouter>
        <WelcomeModal isOpen onClose={vi.fn()} />
      </MemoryRouter>,
    );
    for (let i = 0; i < SLIDE_TITLES_SIN_EMOJI.length; i++) {
      const heading = screen.getByRole("heading", {
        name: SLIDE_TITLES_SIN_EMOJI[i]!,
      });
      expect(heading).toBeInTheDocument();
      // El degradado se conserva: solo sale el emoji, no el estilo.
      expect(heading.className).toContain("bg-clip-text");
      for (const emoji of TITLE_EMOJIS) {
        expect(heading.textContent).not.toContain(emoji);
      }
      if (i < SLIDE_TITLES_SIN_EMOJI.length - 1) {
        fireEvent.click(screen.getByRole("button", { name: /Siguiente/ }));
      }
    }
    // Ningún título del modal lleva emoji.
    const headings = screen.getAllByRole("heading");
    for (const h of headings) {
      for (const emoji of TITLE_EMOJIS) {
        expect(h.textContent).not.toContain(emoji);
      }
    }
  });

  it("fuente: ningún title de WelcomeModal lleva emoji al inicio", () => {
    const modal = readSrc("components/modals/WelcomeModal.tsx");
    for (const emoji of TITLE_EMOJIS) {
      expect(modal).not.toContain(`title: "${emoji}`);
    }
    for (const title of SLIDE_TITLES_SIN_EMOJI) {
      expect(modal).toContain(`title: "${title}"`);
    }
  });

  it("pin: las píldoras de WelcomeSlideBadge CONSERVAN sus emojis (fondo sólido, no gradiente)", () => {
    const badge = readSrc("components/modals/WelcomeSlideBadge.tsx");
    expect(badge).toContain('"👋 BIENVENIDO"');
    expect(badge).toContain('"🎁 Recompensas"');
    expect(badge).toContain('"🌍 WORLD ID PRÓXIMAMENTE"');
    expect(badge).toContain('"🛡️ MODERACIÓN SEGURA"');
    expect(badge).toContain('"🎯 EXPLORA TODO"');
  });
});

/* ------------------------------------------------------------------ */
/* P-50: acentos/ñ restaurados en todo News.tsx.                     */
/* ------------------------------------------------------------------ */
const CADENAS_CORREGIDAS = [
  "Evolución Continua de ComplicesConecta",
  "está diseñada",
  "parámetros",
  "rápido",
  "geográficas",
  "gráficos",
  "Optimización",
  "únicos",
  "Selección",
  "detección",
  "Reducción",
  "Geolocalización",
  "fórmula",
  "Consolidación",
  "Políticas RLS",
  "Índices",
  "Próximas Actualizaciones",
  "Expansión internacional (más países)",
  "opinión",
  "Ayúdanos",
  "Puntuación QA",
] as const;

const CADENAS_MUTILADAS = [
  "Evolucin",
  "diseada",
  "parmetros",
  "rpido",
  "geogrficas",
  "grficos",
  "Optimizacin",
  "Seleccin",
  "deteccin",
  "Reduccin",
  "Geolocalizacin",
  "frmula",
  "Consolidacin",
  "Polticas",
  "Prximas",
  "Expansin",
  "pases",
  "opinin",
  "Aydanos",
  "Puntuacin",
  "animacin",
  "Introduccin",
] as const;

describe("r38-b P-50: acentos y ñ en News.tsx", () => {
  it("la página renderiza las cadenas corregidas", () => {
    renderNews();
    const text = document.body.textContent ?? "";
    for (const cadena of CADENAS_CORREGIDAS) {
      expect(text).toContain(cadena);
    }
  });

  it("la página ya no renderiza ninguna cadena mutilada", () => {
    renderNews();
    const text = document.body.textContent ?? "";
    for (const cadena of CADENAS_MUTILADAS) {
      expect(text).not.toContain(cadena);
    }
  });

  it("fuente: barrido completo — ninguna cadena mutilada queda en el archivo", () => {
    const news = readSrc("pages/News.tsx");
    for (const cadena of CADENAS_MUTILADAS) {
      expect(news).not.toContain(cadena);
    }
    // Incluidas las que solo viven en comentarios del archivo.
    expect(news).toContain("{/* Introducción mejorada */}");
    expect(news).toContain("{/* Icon con animación */}");
    // Los identificadores de código (stats.indices) no son texto.
    expect(news).toContain("indices: 209");
  });
});
