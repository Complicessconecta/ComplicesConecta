/**
 * Ronda 30, stream MODAL — modal de bienvenida + entrada al demo.
 *
 * Bloques:
 * - C: píldora WelcomeSlideBadge visible Y legible en las 8
 *   diapositivas. La presencia en las 8 ya la dejó la ronda 29 (su
 *   test pasa en este árbol: el fix está en el código). Lo que FALTA
 *   es contraste real: el par sky-600 + blanco de la diapositiva 7
 *   da 4.10:1, por debajo del 4.5:1 de WCAG AA para texto normal; el
 *   resto pasa pero con poco margen (4.71–5.70). El reporte en vivo
 *   (píldora ausente en las diapositivas 1 y 6, píldora oscura y
 *   vacía en la 3) coincide EXACTO con el estado pre-r29 — en r28
 *   las diapositivas 1 y 6 NO tenían distintivo y la 3 salía negra
 *   y vacía — así que el despliegue probado en vivo no llevaba el
 *   fix r29 (preview desactualizado o producción), no un defecto
 *   restante del código. Aquí se fija el contraste medible (todos
 *   los pares >= 4.5:1, con margen) y se fija la presencia.
 * - G1: "Crear mi cuenta real" aterriza en /register (en vivo caía
 *   en /dashboard). Causa: /register redirige a /auth?tab=signup y
 *   ProtectedRoute (requireAuth={false}) rebota a /dashboard a
 *   cualquier usuario autenticado — incluido el demo, cuya sesión
 *   ya quedó establecida por handleDemoLogin antes de abrir el
 *   modal. Fix: cerrar la sesión demo ANTES de navegar.
 *   BRECHA UNIT-VS-LIVE (r29): el test r29-demo-discovery
 *   ("Crear mi cuenta real → /register con replace") PASA en este
 *   árbol y el comportamiento en vivo FALLA, porque monta el
 *   DemoSelector con un router de pruebas cuya ruta /register es
 *   un div marcador: nunca ejerce la cadena real de App.tsx
 *   (/register → /auth?tab=signup → ProtectedRoute → /dashboard).
 *   Este archivo monta ESA cadena (con el ProtectedRoute real).
 *   El mock de useAuth es fiel al guard real: useAuth no tiene
 *   contexto compartido (cada llamada tiene su propio useState), así
 *   que la instancia del guard que monta en /auth solo conoce la
 *   autenticación por lo que su efecto init lee de localStorage
 *   (flags demo / sesión Supabase); por eso isAuthenticated del
 *   mock lee SOLO el flag `demo_authenticated`, nunca el estado
 *   compartido del mock (que modela la instancia de DemoSelector).
 * - G2: la mención del demo en la diapositiva 1 existe en el DOM
 *   pero va al final de un párrafo largo y el modal no tiene
 *   desplazamiento: en un teléfono (~916 px de contenido frente a
 *   ~870 px visibles) el final del párrafo — justo la frase del
 *   demo — queda cortado bajo el pliegue sin forma de llegar a él.
 *   Fix: el modal desplaza su contenido + la frase pasa a ser una
 *   línea propia y visible (se MUEVE, no se duplica).
 * - I-FAQ: en la diapositiva 2 "FAQ" era un <span> sin acción
 *   (texto plano). Fix: botón real que cierra el modal y navega
 *   a /faq (mismo patrón que HeaderNav.handleNavigation("/faq")).
 * - I-PREMIUM: la diapositiva 3 repetía el mensaje premium
 *   ("Acceso gratuito a funciones premium con tokens") cuando la 4
 *   ya es entera "Funciones Premium Gratis". Fix: la 3 habla de
 *   beta (acceso anticipado, puede cambiar, reportar errores).
 * - K-MODAL: aviso beta visible en el modal (Wacko, 2026-11-28
 *   11:00 CST): la beta puede cambiar; las funciones pueden
 *   agregarse, quitarse o no llegar al lanzamiento oficial; la
 *   versión oficial será completa y sin cambios estructurales;
 *   después, solo mejoras. Línea persistente, legible, no letra
 *   pequeña ni enterrada.
 *
 * Discriminación: en el árbol sin arreglar FALLAN los tests 2
 * (contraste sky-600), 3 (G1: /dashboard), 5 (G2: sin línea propia
 * ni desplazamiento), 6 (FAQ plano), 7 (premium en la diapositiva
 * 3) y 8 (sin aviso beta); los pines 1 (presencia de la píldora),
 * 4 ("Entendido, explorar") y 9 (8 diapositivas intactas) ya están
 * en verde y quedan como regresión.
 *
 * Relojes REALES (ver r24-admin-timeouts.test.tsx: con fake timers
 * el scheduler de React 19 no corre en happy-dom).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const authState = vi.hoisted(() => ({
  user: null as unknown,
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
    profile: null,
    loading: false,
    // Como el signIn real (useAuth.ts, rama demo / handleDemoAuth):
    // escribe los flags demo en localStorage antes de resolver.
    signIn: async (email: string) => {
      window.localStorage.setItem("demo_authenticated", "true");
      window.localStorage.setItem(
        "demo_user",
        JSON.stringify({
          id: "demo-user-1",
          email,
          first_name: "Demo",
          profile_type: "single",
        }),
      );
      window.localStorage.setItem("userType", "single");
      authState.user = { id: "demo-user-1", email };
      return { user: authState.user, session: {} };
    },
    signOut: vi.fn(),
    // FIEL AL GUARD REAL (ProtectedRoute + useAuth.ts, sin contexto
    // compartido): la instancia del guard monta de cero en /auth y su
    // única fuente de autenticación es lo que su efecto init lee de
    // localStorage. NO consulta authState.user (ese estado es de la
    // instancia de DemoSelector, no del guard).
    isAuthenticated: () =>
      window.localStorage.getItem("demo_authenticated") === "true",
    isAdmin: () => false,
    isDemo: () =>
      window.localStorage.getItem("demo_authenticated") === "true",
    isDemoMode: () =>
      window.localStorage.getItem("demo_authenticated") === "true",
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
  RouterProvider,
  Navigate,
  type Router as RemixRouter,
} from "react-router-dom";
import { WelcomeModal } from "@/components/modals/WelcomeModal";
import { DemoSelector } from "@/components/auth/DemoSelector";
import { ProtectedRoute } from "@/components/ProtectedRoute";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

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

/** Diapositiva (0–7) → texto de la píldora. */
const SLIDE_BADGE_LABELS = [
  "👋 BIENVENIDO",
  "🎁 Recompensas",
  "BETA EXCLUSIVA",
  "⚡ PREMIUM GRATIS",
  "🌍 WORLD ID PRÓXIMAMENTE",
  "🛡️ LEY OLIMPIA",
  "🛡️ MODERACIÓN SEGURA",
  "🎯 EXPLORA TODO",
] as const;

const DEMO_SENTENCE =
  "Si prefieres probar primero, en Ingresar puedes explorar las versiones Demo (Single y Pareja) sin registrarte";

/* ------------------------------------------------------------------ */
/* Contraste WCAG: hex de la paleta Tailwind usada por la píldora.    */
/* ------------------------------------------------------------------ */
const TAILWIND_HEX: Record<string, string> = {
  "bg-fuchsia-600": "#c026d3",
  "bg-fuchsia-700": "#a21caf",
  "bg-violet-600": "#7c3aed",
  "bg-violet-700": "#6d28d9",
  "bg-blue-600": "#2563eb",
  "bg-blue-700": "#1d4ed8",
  "bg-red-600": "#dc2626",
  "bg-red-700": "#b91c1c",
  "bg-sky-600": "#0284c7",
  "bg-sky-700": "#0369a1",
  "bg-amber-400": "#fbbf24",
  "text-white": "#ffffff",
  "text-amber-950": "#451a03",
};

function relativeLuminance(hex: string): number {
  const channel = (i: number) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return (
    0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
  );
}

function contrastRatio(bgHex: string, textHex: string): number {
  const l1 = relativeLuminance(bgHex);
  const l2 = relativeLuminance(textHex);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

beforeEach(() => {
  window.localStorage.clear();
  authState.user = null;
  mockToast.mockClear();
  document.body.innerHTML = "";
});

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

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

/** Monta /demo con el DemoSelector REAL y la cadena REAL de App.tsx. */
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
      // Cadena REAL de App.tsx: /register no es una página, redirige
      // a /auth?tab=signup; /auth va tras ProtectedRoute
      // requireAuth={false} (rebota a /dashboard si hay sesión).
      {
        path: "/register",
        element: <Navigate to="/auth?tab=signup" replace />,
      },
      {
        path: "/auth",
        element: (
          <ProtectedRoute requireAuth={false}>
            <div>Auth registro (destino)</div>
          </ProtectedRoute>
        ),
      },
      { path: "/dashboard", element: <div>Dashboard (rebote)</div> },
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

async function openPurposeModal(router: RemixRouter) {
  expect(router.state.location.pathname).toBe("/demo");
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
  expect(
    screen.getByRole("button", { name: "Crear mi cuenta real" }),
  ).toBeTruthy();
  expect(router.state.location.pathname).toBe("/demo");
}

/* ------------------------------------------------------------------ */
/* Bloque C: píldora visible y legible en las 8 diapositivas.        */
/* ------------------------------------------------------------------ */
describe("r30 modal bloque C: píldora visible y legible", () => {
  it("la píldora está presente en las 8 diapositivas, con fondo sólido y texto de contraste", async () => {
    const { root, container } = mountModalRouter();
    try {
      expect(
        await screen.findByText(SLIDE_TITLES[0], {}, { timeout: 5000 }),
      ).toBeTruthy();
      for (let i = 0; i < SLIDE_BADGE_LABELS.length; i++) {
        const badge = await screen.findByText(
          SLIDE_BADGE_LABELS[i]!,
          {},
          { timeout: 5000 },
        );
        const cls = (badge as HTMLElement).className;
        // Fondo sólido de paleta literal + texto de alto contraste.
        expect(cls).toMatch(/bg-(fuchsia|violet|blue|red|sky|amber)-\d+/);
        expect(cls).toMatch(/text-(white|amber-950)/);
        // Sin los tokens semánticos que la dejaban negra y vacía en
        // modo oscuro (r28).
        expect(cls).not.toContain("bg-secondary");
        expect(cls).not.toContain("text-accent");
        expect(cls).not.toContain("from-accent");
        if (i < SLIDE_BADGE_LABELS.length - 1) {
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
    } finally {
      root.unmount();
      container.remove();
    }
  });

  it("cada píldora supera WCAG AA 4.5:1 (fondo → texto)", async () => {
    const { root, container } = mountModalRouter();
    try {
      expect(
        await screen.findByText(SLIDE_TITLES[0], {}, { timeout: 5000 }),
      ).toBeTruthy();
      for (let i = 0; i < SLIDE_BADGE_LABELS.length; i++) {
        const badge = await screen.findByText(
          SLIDE_BADGE_LABELS[i]!,
          {},
          { timeout: 5000 },
        );
        const cls = (badge as HTMLElement).className;
        const bgClass = cls
          .split(/\s+/)
          .find((c) => /^bg-(fuchsia|violet|blue|red|sky|amber)-\d+$/.test(c));
        const textClass = cls
          .split(/\s+/)
          .find((c) => /^text-(white|amber-950)$/.test(c));
        expect(bgClass).toBeTruthy();
        expect(textClass).toBeTruthy();
        const bgHex = TAILWIND_HEX[bgClass!];
        const textHex = TAILWIND_HEX[textClass!];
        expect(bgHex).toBeTruthy();
        expect(textHex).toBeTruthy();
        const ratio = contrastRatio(bgHex!, textHex!);
        // En el árbol sin arreglar, la diapositiva 7 (sky-600 +
        // blanco) da 4.10:1 y este test falla.
        expect(ratio).toBeGreaterThanOrEqual(4.5);
        if (i < SLIDE_BADGE_LABELS.length - 1) {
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
    } finally {
      root.unmount();
      container.remove();
    }
  });
});

/* ------------------------------------------------------------------ */
/* Bloque G1: "Crear mi cuenta real" aterriza en /register.          */
/* ------------------------------------------------------------------ */
describe("r30 modal bloque G1: crear cuenta real", () => {
  it("'Crear mi cuenta real' cierra la sesión demo y aterriza en /auth (registro), no en /dashboard", async () => {
    const { root, router, container } = await mountDemo();
    try {
      await openPurposeModal(router);
      fireEvent.click(
        screen.getByRole("button", { name: "Crear mi cuenta real" }),
      );
      // La sesión demo debe estar cerrada ANTES de navegar: si no,
      // ProtectedRoute rebota a /dashboard (fallo en vivo).
      expect(
        window.localStorage.getItem("demo_authenticated"),
      ).toBeNull();
      expect(
        await screen.findByText("Auth registro (destino)", {}, {
          timeout: 5000,
        }),
      ).toBeTruthy();
      expect(router.state.location.pathname).toBe("/auth");
      expect(screen.queryByText("Dashboard (rebote)")).toBeNull();
    } finally {
      root.unmount();
      container.remove();
    }
  });

  it("pin de regresión: 'Entendido, explorar' sigue navegando a /profile-single con replace", async () => {
    const { root, router, container } = await mountDemo();
    try {
      await openPurposeModal(router);
      fireEvent.click(
        screen.getByRole("button", { name: "Entendido, explorar" }),
      );
      await sleep(50);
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
});

/* ------------------------------------------------------------------ */
/* Bloques G2, I-FAQ, I-PREMIUM y K-MODAL: copy y visibilidad.       */
/* ------------------------------------------------------------------ */
describe("r30 modal: demo, FAQ, premium y aviso beta", () => {
  it("diapositiva 1: la mención del demo es una línea propia y visible, no el final de un párrafo largo", async () => {
    const { root, container } = mountModalRouter();
    try {
      expect(
        await screen.findByText(SLIDE_TITLES[0], {}, { timeout: 5000 }),
      ).toBeTruthy();
      const note = screen.getByTestId("welcome-demo-note");
      expect(note.textContent).toContain(DEMO_SENTENCE);
      // La línea propia no vive dentro del párrafo de descripción.
      expect(note.tagName.toLowerCase()).toBe("p");
    } finally {
      root.unmount();
      container.remove();
    }
  });

  it("el modal desplaza su contenido: nada queda cortado bajo el pliegue en pantallas cortas", async () => {
    const { root, container } = mountModalRouter();
    try {
      expect(
        await screen.findByText(SLIDE_TITLES[0], {}, { timeout: 5000 }),
      ).toBeTruthy();
      const dialog = screen.getByRole("dialog");
      const scroller = dialog.querySelector(":scope > div");
      expect(scroller).not.toBeNull();
      // Antes: "w-full max-w-xl animate-modal-in" sin tope ni scroll.
      expect(scroller!.className).toContain("overflow-y-auto");
      expect(scroller!.className).toMatch(/max-h-\[/);
    } finally {
      root.unmount();
      container.remove();
    }
  });

  it("diapositiva 2: FAQ es un botón real que abre /faq", async () => {
    const { root, router, container, onClose } = mountModalRouter();
    try {
      expect(
        await screen.findByText(SLIDE_TITLES[0], {}, { timeout: 5000 }),
      ).toBeTruthy();
      goToStep(1);
      expect(
        await screen.findByText(SLIDE_TITLES[1], {}, { timeout: 5000 }),
      ).toBeTruthy();
      // Antes: un <span> sin acción — getByRole("button") no lo
      // encuentra y este test falla.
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

  it("diapositiva 3: sin promesa premium (la 4 ya es entera premium)", async () => {
    const { root, container } = mountModalRouter();
    try {
      expect(
        await screen.findByText(SLIDE_TITLES[0], {}, { timeout: 5000 }),
      ).toBeTruthy();
      goToStep(2);
      expect(
        await screen.findByText(SLIDE_TITLES[2], {}, { timeout: 5000 }),
      ).toBeTruthy();
      // Antes: "Acceso gratuito a funciones premium con tokens".
      expect(document.body.textContent?.toLowerCase()).not.toContain(
        "premium",
      );
      expect(document.body.textContent).toContain("pueden cambiar");
    } finally {
      root.unmount();
      container.remove();
    }
  });

  it("aviso beta presente y visible en la primera y en la última diapositiva", async () => {
    const { root, container } = mountModalRouter();
    try {
      expect(
        await screen.findByText(SLIDE_TITLES[0], {}, { timeout: 5000 }),
      ).toBeTruthy();
      const betaLine = /Versión beta: las funciones pueden cambiar/;
      expect(screen.getByText(betaLine)).toBeTruthy();
      expect(document.body.textContent).toContain(
        "sin cambios estructurales",
      );
      expect(document.body.textContent).toContain("solo mejoras");
      goToStep(7);
      expect(
        await screen.findByText(SLIDE_TITLES[7], {}, { timeout: 5000 }),
      ).toBeTruthy();
      // Persistente: sigue en la última diapositiva.
      expect(screen.getByText(betaLine)).toBeTruthy();
    } finally {
      root.unmount();
      container.remove();
    }
  });

  it("pin de regresión: las 8 diapositivas siguen intactas, en orden, sin diapositiva 9", async () => {
    const { root, container } = mountModalRouter();
    try {
      expect(
        await screen.findByText(SLIDE_TITLES[0], {}, { timeout: 5000 }),
      ).toBeTruthy();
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
      expect(
        screen.getByRole("button", { name: /¡Comenzar!/ }),
      ).toBeTruthy();
      expect(
        screen.queryByRole("button", { name: /Siguiente/ }),
      ).toBeNull();
    } finally {
      root.unmount();
      container.remove();
    }
  });
});
