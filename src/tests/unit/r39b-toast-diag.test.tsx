/**
 * RONDA 39b — P-44: instrumentación [toast-diag] (solo logs, cero
 * cambio de comportamiento).
 *
 * EVIDENCIA (r39, informe round-39-integration-report.md §5 H-N1):
 * `[toast-diag]` NO existía en el camino de solicitud — solo en el
 * pipeline del +50. El §7.3 de r38 exigía "líneas `[toast-diag]` en
 * el instante del tap" como evidencia obligatoria, pero esa
 * instrumentación nunca se hizo: el dirigido r38 no podía recogerla
 * ni con consola. Esta ronda añade exactamente los cuatro logs de
 * §8.1: dispatch en `toast()`, render del Toaster (`toasts.length`),
 * `onOpenChange` y resultado del envío en ambos handlers.
 *
 * FAIL-before: con los 4 archivos de app en stash, todos los tests
 * de logs fallan (los logs no existen); el comportamiento (píldora,
 * baldosa, campana, toast en DOM) sigue pasando. Con el cambio, los
 * logs existen y el comportamiento no cambia.
 *
 * Relojes REALES (con fake timers el scheduler de React 19 no corre
 * en happy-dom/jsdom para estos árboles). Usuaria hoisted estable
 * (lección r34-B).
 */
import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { useRef } from "react";
import { readFileSync } from "node:fs";
import { generateDemoProfiles } from "@/demo/demoData";
import { generateDemoUserUUID } from "@/lib/demo-uuid";
import { getPhotoAccessStatusSync } from "@/lib/friends";
import { toast, useToast } from "@/hooks/useToast";
import { MainLayout } from "@/components/layout/MainLayout";
import { ProfileDetailRoute } from "@/pages/ProfileDetailRoute";
import { ProfileContent } from "@/components/profiles/ProfileContent";
import { Toaster } from "@/components/ui/toaster";
import ProfileLayout from "@/layouts/ProfileLayout";
import ProtectedRoute from "@/components/ProtectedRoute";

vi.mock("@/components/stories/StoriesContainer", () => ({
  default: () => null,
}));

// framer-motion: mismo mock que r38-A (en happy-dom la animación del
// panel deja un rechazo sin manejar al desmontar y tumba el archivo).
const framerMotionMock = vi.hoisted(() => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require("react") as typeof import("react");
  const MOTION_PROPS = new Set([
    "initial",
    "animate",
    "exit",
    "transition",
    "whileHover",
    "whileTap",
    "whileFocus",
    "whileDrag",
    "layout",
    "variants",
  ]);
  const strip = (props: Record<string, unknown>) => {
    const rest: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(props)) {
      if (!MOTION_PROPS.has(key)) rest[key] = value;
    }
    return rest;
  };
  const make = (tag: string) => (props: Record<string, unknown>) =>
    React.createElement(tag, strip(props), props.children);
  const cache = new Map<string, ReturnType<typeof make>>();
  return {
    motion: new Proxy(
      {},
      {
        get: (_target: unknown, tag: string) => {
          if (!cache.has(tag)) cache.set(tag, make(tag));
          return cache.get(tag);
        },
      },
    ),
    AnimatePresence: (props: Record<string, unknown>) =>
      React.createElement(React.Fragment, null, props.children),
  };
});

vi.mock("framer-motion", () => framerMotionMock);

vi.mock("@/lib/logger", () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
  },
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: () => Promise.resolve({ data: null, error: null }),
          single: () => Promise.resolve({ data: null, error: null }),
        }),
        order: () => ({
          range: () => Promise.resolve({ data: [], error: null }),
        }),
      }),
      insert: () => Promise.resolve({ error: null }),
      update: () => ({
        eq: () => Promise.resolve({ error: null }),
      }),
    }),
    rpc: () => Promise.resolve({ data: null, error: null }),
    auth: {
      getSession: () =>
        Promise.resolve({ data: { session: null }, error: null }),
      getUser: () =>
        Promise.resolve({ data: { user: null }, error: null }),
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: vi.fn() } },
      }),
    },
    channel: () => {
      const ch: Record<string, unknown> = {};
      ch.on = () => ch;
      ch.subscribe = () => Promise.resolve({});
      return ch;
    },
    removeChannel: () => Promise.resolve({}),
  },
  isSupabaseConfigured: false,
  isDemoMode: false,
}));

// Espectadora SOFÍA (cuenta Single canónica, amiga semilla de Ana).
const SOFIA_ID = generateDemoUserUUID("single@outlook.es");

const authState = vi.hoisted(() => ({
  user: { id: "sofia-placeholder", email: "single@outlook.es" },
  profile: { id: "sofia-placeholder", display_name: "Sofía" },
  isAuthenticated: () => true,
  isAdmin: () => false,
  isDemo: () => true,
  getProfileType: () => "single",
  loadProfile: () => {},
  shouldUseProductionAdmin: () => false,
  isDemoMode: () => true,
  shouldUseRealSupabase: () => false,
}));

vi.mock("@/features/auth/useAuth", () => ({
  useAuth: () => ({
    user: authState.user,
    session: null,
    profile: authState.profile,
    loading: false,
    signIn: vi.fn(),
    signOut: vi.fn(),
    isAdmin: authState.isAdmin,
    isDemo: authState.isDemo,
    isAuthenticated: authState.isAuthenticated,
    getProfileType: authState.getProfileType,
    loadProfile: authState.loadProfile,
    shouldUseProductionAdmin: authState.shouldUseProductionAdmin,
    isDemoMode: authState.isDemoMode,
    shouldUseRealSupabase: authState.shouldUseRealSupabase,
    appMode: "production" as const,
  }),
}));

const TITLE = "Solicitud de fotos enviada";
const DESC = "Tu solicitud quedó registrada como pendiente.";

const sleep = (ms: number) =>
  new Promise((resolve) => setTimeout(resolve, ms));

/** Sonda del store: expone la lista actual de toasts (con su onOpenChange). */
const probeRef: { current: Array<{ id: string; onOpenChange?: (open: boolean) => void }> } = {
  current: [],
};

function ToastProbe() {
  const { toasts } = useToast();
  probeRef.current = toasts;
  return null;
}

function mountRealTree(initialEntries: string[]) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <Routes>
        <Route element={<MainLayout />}>
          <Route
            element={
              <ProtectedRoute>
                <ProfileLayout />
              </ProtectedRoute>
            }
          >
            <Route path="/profile/:id" element={<ProfileDetailRoute />} />
          </Route>
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.useRealTimers();
  window.localStorage.clear();
  window.localStorage.setItem("demo_authenticated", "true");
  authState.user.id = SOFIA_ID;
  authState.profile.id = SOFIA_ID;
  window.localStorage.setItem(
    "demo_user",
    JSON.stringify({
      id: SOFIA_ID,
      first_name: "Sofía",
      email: "single@outlook.es",
    }),
  );
  document.body.innerHTML = "";
  probeRef.current = [];
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("R39b P-44: [toast-diag] existe en el camino de solicitud", () => {
  it(
    "toast() directo: log dispatched + Toaster loguea render con toasts: 1 + onOpenChange loguea al cerrar",
    async () => {
      render(
        <MemoryRouter>
          <Toaster />
          <ToastProbe />
        </MemoryRouter>,
      );
      const handle = toast({ title: "Diag directo", duration: 60000 });
      await waitFor(
        () => {
          expect(console.info).toHaveBeenCalledWith(
            "[toast-diag] toast dispatched",
            handle.id,
            "Diag directo",
            60000,
          );
        },
        { timeout: 5_000 },
      );
      await waitFor(
        () => {
          expect(console.info).toHaveBeenCalledWith(
            "[toast-diag] toaster render, toasts:",
            1,
            expect.arrayContaining([handle.id]),
          );
        },
        { timeout: 5_000 },
      );
      expect(probeRef.current).toHaveLength(1);
      expect(probeRef.current[0]!.id).toBe(handle.id);
      // Cierre vía onOpenChange (el camino que Radix recorre al
      // descartar): loguea y descarta.
      probeRef.current[0]!.onOpenChange!(false);
      expect(console.info).toHaveBeenCalledWith(
        "[toast-diag] toast openChange",
        handle.id,
        false,
      );
      // Limpieza: el REMOVE llega a +3,5 s del dismiss; esperar a
      // que el store del módulo quede vacío para la siguiente prueba.
      handle.dismiss();
      await sleep(4000);
    },
    30_000,
  );

  it(
    "botón en árbol real: el tap loguea request result + dispatched + render del Toaster, y el toast sigue en el DOM",
    async () => {
      const ana = generateDemoProfiles(20)[0];
      mountRealTree([`/profile/${ana.id}`]);
      const btn = await screen.findByRole(
        "button",
        { name: /Solicitar ver fotos/ },
        { timeout: 15_000 },
      );
      fireEvent.click(btn);
      await waitFor(
        () => {
          expect(console.info).toHaveBeenCalledWith(
            "[toast-diag] request result",
            true,
            null,
          );
        },
        { timeout: 5_000 },
      );
      expect(console.info).toHaveBeenCalledWith(
        "[toast-diag] toast dispatched",
        expect.any(String),
        TITLE,
        6000,
      );
      await waitFor(
        () => {
          expect(console.info).toHaveBeenCalledWith(
            "[toast-diag] toaster render, toasts:",
            1,
            expect.arrayContaining([expect.any(String)]),
          );
        },
        { timeout: 5_000 },
      );
      // Pin sin regresión: el toast sigue disparándose y la píldora
      // se fija (comportamiento intacto, solo se añaden logs).
      expect(screen.getByText(DESC)).toBeInTheDocument();
      expect(getPhotoAccessStatusSync(SOFIA_ID, ana.id)).toBe("pending");
      // Cola (lección r37-A/r38-A): el estado de toasts vive en el
      // MÓDULO; esperar al REMOVE (tap + 9,5 s) o la siguiente prueba
      // hereda el toast en su snapshot inicial.
      await sleep(7000);
    },
    30_000,
  );

  it(
    "baldosa en limpio: el toque loguea request result + dispatched y la baldosa pasa a 'Solicitud enviada'",
    async () => {
      const ana = generateDemoProfiles(20)[0];
      render(
        <MemoryRouter>
          <Toaster />
          <ProfileContent
            galleryViewerId={SOFIA_ID}
            galleryOwnerId={ana.id}
            galleryIsDemo
          />
        </MemoryRouter>,
      );
      fireEvent.click(screen.getByRole("tab", { name: "Ver Galería" }));
      fireEvent.click(await screen.findByText("Click para solicitar"));
      await waitFor(() => {
        expect(screen.getByText("Solicitud enviada")).toBeInTheDocument();
      });
      expect(console.info).toHaveBeenCalledWith(
        "[toast-diag] request result",
        true,
        null,
      );
      expect(console.info).toHaveBeenCalledWith(
        "[toast-diag] toast dispatched",
        expect.any(String),
        TITLE,
        6000,
      );
      expect(screen.getByText(DESC)).toBeInTheDocument();
      await sleep(7000);
    },
    30_000,
  );

  it(
    "doble toque en el botón: el segundo cae en la guarda y loguea request result false con el motivo (no window.alert)",
    async () => {
      const ana = generateDemoProfiles(20)[0];
      const alertSpy = vi.fn();
      window.alert = alertSpy as unknown as typeof window.alert;
      mountRealTree([`/profile/${ana.id}`]);
      const btn = await screen.findByRole(
        "button",
        { name: /Solicitar ver fotos/ },
        { timeout: 15_000 },
      );
      // Clic nativo (lección r38-A test 4): los dos handleSend
      // corren síncronos hasta su `await` en el mismo tick.
      btn.click();
      btn.click();
      await waitFor(
        () => {
          expect(
            screen.getByText("Ya pediste acceso a las fotos"),
          ).toBeInTheDocument();
        },
        { timeout: 5_000 },
      );
      expect(console.info).toHaveBeenCalledWith(
        "[toast-diag] request result",
        false,
        "Ya pediste acceso a las fotos",
      );
      expect(alertSpy).not.toHaveBeenCalled();
      expect(getPhotoAccessStatusSync(SOFIA_ID, ana.id)).toBe("pending");
      delete (window as unknown as Record<string, unknown>).alert;
      await sleep(7000);
    },
    30_000,
  );

  it("pin en fuente: los 4 archivos contienen su log [toast-diag]", () => {
    const useToastSrc = readFileSync("src/hooks/useToast.ts", "utf8");
    expect(useToastSrc).toContain('"[toast-diag] toast dispatched"');
    expect(useToastSrc).toContain('"[toast-diag] toast openChange"');
    const toasterSrc = readFileSync(
      "src/components/ui/toaster.tsx",
      "utf8",
    );
    expect(toasterSrc).toContain('"[toast-diag] toaster render, toasts:"');
    const buttonSrc = readFileSync(
      "src/components/profiles/shared/PhotoAccessRequestButton.tsx",
      "utf8",
    );
    expect(buttonSrc).toContain('"[toast-diag] request result"');
    const tileSrc = readFileSync(
      "src/components/profiles/ProfileContent.tsx",
      "utf8",
    );
    expect(tileSrc).toContain('"[toast-diag] request result"');
  });
});
