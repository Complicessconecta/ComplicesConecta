/**
 * Ronda 29, stream G — descubrimiento del demo + píldora del badge.
 *
 * (1) Modal de bienvenida: una línea en la diapositiva 1 dice que en
 * Ingresar se pueden probar las versiones Demo (Single y Pareja) sin
 * registrarse. Las 8 diapositivas quedan intactas (mismo orden, sin
 * diapositiva 9).
 *
 * (2) Modal de propósito del demo (sugerencia de Magy, aceptada por
 * Wacko): al seleccionar demo ("Explorar como Single" / "Explorar
 * como Pareja") y cargar los perfiles, aparece un modal corto con el
 * copy de qué ES el demo y qué NO es real, CTA "Entendido, explorar"
 * + secundario "Crear mi cuenta real". El CTA principal lo cierra y
 * continúa al perfil.
 *
 * (3) Bloque F, implementado aquí (mismo flujo/archivo): la entrada
 * a demo usa navegación con reemplazo (`replace: true`) al entrar a
 * demo y al navegar de demo al perfil, para que el Atrás no caiga en
 * la página de despliegue de Vercel ni en /demo intermedia.
 *
 * (4) Píldora del badge del modal de bienvenida: en la ronda 28 la
 * diapositiva 3 salía NEGRA y vacía (evidencia
 * ~/workspace/user/files/433074_28_mekd.jpg) y en la 3–6 no se
 * distinguía. Causa raíz: colores semánticos (`text-accent`,
 * `from-accent/20`, `bg-secondary`) que en modo oscuro resuelven al
 * mismo azul marino oscuro. Fix extraído a WelcomeSlideBadge.tsx:
 * fondo sólido de paleta literal + texto de alto contraste en las 8
 * diapositivas. jsdom no calcula estilos, así que el test verifica
 * las clases renderizadas (fondo sólido presente, tokens semánticos
 * ausentes): con el código r28, `text-accent` / `from-accent` /
 * `bg-secondary` SÍ aparecen y el test falla. El variant es
 * "outline" (sin fondo propio): con "secondary", su
 * `hover:bg-secondary/80` sobrevivía al `twMerge` (grupo distinto)
 * y la píldora se oscurecía al pasar el cursor por encima.
 *
 * Discriminación: con la integración revertida (modal de propósito
 * comentado + navigate pelado restaurado en DemoSelector, línea demo
 * y badges r28 restaurados en WelcomeModal), los tests 1, 3, 4, 5, 6,
 * 7 y 9 FALLAN y el pin de regresión (8) sigue en verde. Ver reporte.
 * ("Volver al inicio" con push: historyAction es "PUSH", no
 * "REPLACE".)
 *
 * Ronda 30, stream MODAL: el modal usa useNavigate (botón FAQ →
 * /faq), así que los renders del modal van dentro de <MemoryRouter>;
 * los fondos de la píldora suben 600 → 700 (contraste WCAG AA).
 *
 * Relojes REALES (ver r24-admin-timeouts.test.tsx: con fake timers
 * el scheduler de React 19 no corre en happy-dom).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const authState = vi.hoisted(() => ({
  user: null as unknown,
  profile: null as unknown,
  isDemo: false,
}));
const mockToast = vi.hoisted(() => vi.fn());

vi.mock("@/lib/logger", () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
  },
}));

vi.mock("@/integrations/supabase/client", () => {
  const stubError = () =>
    Promise.reject(
      new Error("Supabase not configured - using stub client"),
    );
  const makeQuery = (): Record<string, unknown> => {
    const q: Record<string, unknown> = {};
    q.select = () => q;
    q.eq = () => q;
    q.order = () => q;
    q.insert = () => q;
    q.update = () => q;
    q.single = () =>
      Promise.resolve({ data: null, error: { code: "PGRST116" } });
    q.maybeSingle = () => Promise.resolve({ data: null, error: null });
    q.then = (onFulfilled: unknown, onRejected: unknown) =>
      stubError().then(
        onFulfilled as (v: unknown) => unknown,
        onRejected as (e: unknown) => unknown,
      );
    return q;
  };
  return {
    supabase: {
      from: () => makeQuery(),
      rpc: () => stubError(),
      channel: () => ({
        on: () => ({ subscribe: () => ({}) }),
      }),
      removeChannel: vi.fn(),
      functions: { invoke: () => Promise.resolve({ error: null }) },
      auth: {
        getSession: () =>
          Promise.resolve({ data: { session: null }, error: null }),
        getUser: () =>
          Promise.resolve({ data: { user: null }, error: null }),
      },
    },
    isSupabaseConfigured: false,
    isDemoMode: false,
  };
});

vi.mock("@/features/auth/useAuth", () => ({
  useAuth: () => ({
    user: authState.user,
    profile: authState.profile,
    loading: false,
    // Como el signIn real (useAuth.ts, rama demo): resuelve de
    // inmediato y deja el usuario puesto antes de resolver.
    signIn: async (email: string) => {
      authState.user = { id: "demo-user-1", email };
      return { user: authState.user, session: {} };
    },
    signOut: vi.fn(),
    isAuthenticated: () => Boolean(authState.user),
    isAdmin: () => false,
    isDemo: () => authState.isDemo,
    isDemoMode: () => authState.isDemo,
    getProfileType: () => "single",
    shouldUseRealSupabase: () => false,
    appMode: "production" as const,
  }),
}));

vi.mock("@/hooks/useToast", () => ({
  useToast: () => ({ toast: mockToast, toasts: [], dismiss: vi.fn() }),
  toast: mockToast,
}));

import { createRoot, type Root } from "react-dom/client";
import {
  render,
  screen,
  fireEvent,
  cleanup,
} from "@testing-library/react";
import {
  createMemoryRouter,
  MemoryRouter,
  RouterProvider,
  type Router as RemixRouter,
} from "react-router-dom";
import { WelcomeModal } from "@/components/modals/WelcomeModal";
import { DemoSelector } from "@/components/auth/DemoSelector";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const DEMO_LINE =
  "en Ingresar puedes explorar las versiones Demo (Single y Pareja) sin registrarte";

const SLIDE_TITLES = [
  "👋 ¡Bienvenido",
  "🪙 Sistema de Tokens CMPX",
  "Versión Beta Exclusiva",
  "Funciones Premium Gratis",
  "🌍 Próximamente: World ID",
  "Primera App con Ley Olimpia 100%",
  "🛡️ Sistema de Moderación",
  "🎯 ¡Todo es Interactivo!",
] as const;

/** Diapositiva (0–7) → texto de la píldora + fondo sólido esperado.
 * Ronda 30, stream MODAL (bloque C): los fondos suben un tono
 * (600 → 700) salvo el ámbar, para que todos los pares superen
 * WCAG AA 4.5:1 (el sky-600 daba 4.10:1). */
const SLIDE_BADGES = [
  ["👋 BIENVENIDO", "bg-fuchsia-700", "text-white"],
  ["🎁 Recompensas", "bg-amber-400", "text-amber-950"],
  ["BETA EXCLUSIVA", "bg-violet-700", "text-white"],
  ["⚡ PREMIUM GRATIS", "bg-fuchsia-700", "text-white"],
  ["🌍 WORLD ID PRÓXIMAMENTE", "bg-blue-700", "text-white"],
  ["🛡️ LEY OLIMPIA", "bg-red-700", "text-white"],
  ["🛡️ MODERACIÓN SEGURA", "bg-sky-700", "text-white"],
  ["🎯 EXPLORA TODO", "bg-amber-400", "text-amber-950"],
] as const;

beforeEach(() => {
  window.localStorage.clear();
  authState.user = null;
  authState.profile = null;
  authState.isDemo = true;
  mockToast.mockClear();
  document.body.innerHTML = "";
});

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

/* ------------------------------------------------------------------ */
/* Modal de bienvenida: línea demo + 8 diapositivas intactas +       */
/* píldora visible en las 8.                                          */
/* ------------------------------------------------------------------ */
describe("ronda 29 stream G: modal de bienvenida — línea demo y píldora", () => {
  it("diapositiva 1: la línea del demo existe", async () => {
    render(<MemoryRouter><WelcomeModal isOpen onClose={() => {}} /></MemoryRouter>);
    expect(
      await screen.findByText("👋 ¡Bienvenido", {}, { timeout: 5000 }),
    ).toBeTruthy();
    expect(document.body.textContent).toContain(DEMO_LINE);
  });

  it("las 8 diapositivas siguen intactas, en orden, sin diapositiva 9", async () => {
    render(<MemoryRouter><WelcomeModal isOpen onClose={() => {}} /></MemoryRouter>);
    expect(
      await screen.findByText(SLIDE_TITLES[0], {}, { timeout: 5000 }),
    ).toBeTruthy();
    // 8 puntos de progreso, uno por diapositiva.
    const dots = document.querySelector(".mt-8.mb-6");
    expect(dots?.children.length).toBe(8);
    for (let i = 1; i < SLIDE_TITLES.length; i++) {
      fireEvent.click(
        screen.getByRole("button", { name: /Siguiente/ }),
      );
      expect(
        await screen.findByText(SLIDE_TITLES[i], {}, { timeout: 5000 }),
      ).toBeTruthy();
    }
    // Última diapositiva: el botón pasa a "¡Comenzar!" (no hay 9ª).
    expect(
      screen.getByRole("button", { name: /¡Comenzar!/ }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: /Siguiente/ }),
    ).toBeNull();
  });

  it("la píldora del badge es visible en las 8 diapositivas", async () => {
    render(<MemoryRouter><WelcomeModal isOpen onClose={() => {}} /></MemoryRouter>);
    expect(
      await screen.findByText(SLIDE_TITLES[0], {}, { timeout: 5000 }),
    ).toBeTruthy();
    for (let i = 0; i < SLIDE_BADGES.length; i++) {
      const [label, solidBg, solidText] = SLIDE_BADGES[i]!;
      const badge = await screen.findByText(label, {}, { timeout: 5000 });
      const cls = (badge as HTMLElement).className;
      // Fondo sólido de paleta literal + texto de alto contraste.
      expect(cls).toContain(solidBg);
      expect(cls).toContain(solidText);
      // Sin los tokens semánticos que la dejaban negra y vacía en
      // modo oscuro (r28: `text-accent`, `from-accent/20`,
      // `bg-secondary` del variant).
      expect(cls).not.toContain("bg-secondary");
      expect(cls).not.toContain("hover:bg-secondary");
      expect(cls).not.toContain("text-accent");
      expect(cls).not.toContain("from-accent");
      expect(cls).not.toContain("bg-linear-to-r");
      if (i < SLIDE_BADGES.length - 1) {
        fireEvent.click(
          screen.getByRole("button", { name: /Siguiente/ }),
        );
        expect(
          await screen.findByText(SLIDE_TITLES[i + 1]!, {}, {
            timeout: 5000,
          }),
        ).toBeTruthy();
      }
    }
  });
});

/* ------------------------------------------------------------------ */
/* DemoSelector: modal de propósito + navegación con reemplazo.       */
/* ------------------------------------------------------------------ */

/** Monta /demo con el DemoSelector REAL y destinos con marcador. */
async function mountDemo(): Promise<{
  container: HTMLElement;
  root: Root;
  router: RemixRouter;
}> {
  const router = createMemoryRouter(
    [
      { path: "/demo", element: <DemoSelector /> },
      {
        path: "/profile-single",
        element: <div>Perfil single (destino)</div>,
      },
      {
        path: "/profile-couple",
        element: <div>Perfil pareja (destino)</div>,
      },
      { path: "/register", element: <div>Registro (destino)</div> },
      { path: "/", element: <div>Inicio (destino)</div> },
    ],
    { initialEntries: ["/demo"] },
  );
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  root.render(<RouterProvider router={router} />);
  await screen.findByText("Modo Demo", {}, { timeout: 5000 });
  return { container, root, router };
}

async function openPurposeModal(
  router: RemixRouter,
  buttonLabel: "Explorar como Single" | "Explorar como Pareja",
) {
  expect(router.state.location.pathname).toBe("/demo");
  expect(
    screen.queryByText("Estás entrando a la versión demo"),
  ).toBeNull();
  fireEvent.click(
    screen.getByRole("button", { name: buttonLabel }),
  );
  expect(
    await screen.findByText(
      "Estás entrando a la versión demo",
      {},
      { timeout: 5000 },
    ),
  ).toBeTruthy();
  // Copy del modal: qué ES el demo y qué NO es real.
  expect(document.body.textContent).toContain(
    "con perfiles y datos de ejemplo",
  );
  expect(document.body.textContent).toContain("no hay personas reales");
  expect(document.body.textContent).toContain("ni dinero real");
  expect(document.body.textContent).toContain("ni matches reales");
  expect(document.body.textContent).toContain(
    "nada de lo que hagas se guarda en el servidor",
  );
  // Los dos CTAs.
  expect(
    screen.getByRole("button", { name: "Entendido, explorar" }),
  ).toBeTruthy();
  expect(
    screen.getByRole("button", { name: "Crear mi cuenta real" }),
  ).toBeTruthy();
  // Todavía NO se ha navegado: el modal es la puerta, no una
  // interrupción tras llegar al perfil.
  expect(router.state.location.pathname).toBe("/demo");
}

describe("ronda 29 stream G: modal de propósito del demo + replace", () => {
  it("'Explorar como Single': aparece el modal con su copy y sus dos CTAs, sin navegar aún", async () => {
    const { root, router, container } = await mountDemo();
    try {
      await openPurposeModal(router, "Explorar como Single");
      expect(document.body.textContent).toContain(
        "Vas a explorar como Single",
      );
    } finally {
      root.unmount();
      container.remove();
    }
  });

  it("'Entendido, explorar' (Single): cierra el modal y navega a /profile-single con replace", async () => {
    const { root, router, container } = await mountDemo();
    try {
      await openPurposeModal(router, "Explorar como Single");
      fireEvent.click(
        screen.getByRole("button", { name: "Entendido, explorar" }),
      );
      await sleep(50);
      expect(
        screen.queryByText("Estás entrando a la versión demo"),
      ).toBeNull();
      expect(router.state.location.pathname).toBe("/profile-single");
      expect(router.state.historyAction).toBe("REPLACE");
      expect(
        await screen.findByText("Perfil single (destino)", {}, {
          timeout: 5000,
        }),
      ).toBeTruthy();
    } finally {
      root.unmount();
      container.remove();
    }
  });

  it("'Crear mi cuenta real': cierra el modal y navega a /register con replace", async () => {
    const { root, router, container } = await mountDemo();
    try {
      await openPurposeModal(router, "Explorar como Single");
      fireEvent.click(
        screen.getByRole("button", { name: "Crear mi cuenta real" }),
      );
      await sleep(50);
      expect(
        screen.queryByText("Estás entrando a la versión demo"),
      ).toBeNull();
      expect(router.state.location.pathname).toBe("/register");
      expect(router.state.historyAction).toBe("REPLACE");
      expect(
        await screen.findByText("Registro (destino)", {}, {
          timeout: 5000,
        }),
      ).toBeTruthy();
    } finally {
      root.unmount();
      container.remove();
    }
  });

  it("'Explorar como Pareja': modal + 'Entendido, explorar' navega a /profile-couple con replace", async () => {
    const { root, router, container } = await mountDemo();
    try {
      await openPurposeModal(router, "Explorar como Pareja");
      expect(document.body.textContent).toContain(
        "Vas a explorar como Pareja",
      );
      fireEvent.click(
        screen.getByRole("button", { name: "Entendido, explorar" }),
      );
      await sleep(50);
      expect(router.state.location.pathname).toBe("/profile-couple");
      expect(router.state.historyAction).toBe("REPLACE");
      expect(
        await screen.findByText("Perfil pareja (destino)", {}, {
          timeout: 5000,
        }),
      ).toBeTruthy();
    } finally {
      root.unmount();
      container.remove();
    }
  });

  it("'Volver al inicio': navega a / con replace (nota del stream F: no ensucia el Atrás con /demo)", async () => {
    const { root, router, container } = await mountDemo();
    try {
      fireEvent.click(
        screen.getByRole("button", { name: "Volver al inicio" }),
      );
      await sleep(50);
      expect(router.state.location.pathname).toBe("/");
      expect(router.state.historyAction).toBe("REPLACE");
      expect(
        await screen.findByText("Inicio (destino)", {}, {
          timeout: 5000,
        }),
      ).toBeTruthy();
    } finally {
      root.unmount();
      container.remove();
    }
  });

  it("pin de regresión: 'Explorar como Single' sigue disparando el toast 'Modo Demo Activado'", async () => {
    const { root, router, container } = await mountDemo();
    try {
      fireEvent.click(
        screen.getByRole("button", { name: "Explorar como Single" }),
      );
      expect(
        await screen.findByText(
          "Estás entrando a la versión demo",
          {},
          { timeout: 5000 },
        ),
      ).toBeTruthy();
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "🎭 Modo Demo Activado",
          description: "Bienvenido al modo demo como Usuario Single",
        }),
      );
      expect(router.state.location.pathname).toBe("/demo");
    } finally {
      root.unmount();
      container.remove();
    }
  });
});
