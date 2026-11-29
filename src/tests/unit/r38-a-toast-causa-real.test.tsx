/**
 * RONDA 38 (stream A) — P-44: causa REAL del toast que no se ve en el
 * perfil + la campana que no incrementa.
 *
 * EVIDENCIA (dirigido r37, 2026-11-29 07:30–07:39 CST, dispositivo,
 * preview fix-ronda37, localStorage FRESCO, Single Sofía 609dcb3b):
 * 6 taps de solicitud (baldosa Ana + botones Carlos, Laura, Lucía,
 * Francisco), 8 capturas, 0 toasts visibles; el sistema de toasts SÍ
 * renderiza (el +50 se capturó a las 07:30). El +50 llegó 07:30 ANTES
 * de todos los taps — la carrera r37 nunca se ejerció y el toast
 * falla igual sin +50 en vuelo: el modelo r37 (reemplazo por timer +
 * TOAST_LIMIT=1) es INCOMPLETO. Campana base 2 a las 07:31, sigue en
 * 2 tras 6 solicitudes y recargas; el panel solo lista 2
 * notificaciones semilla, ninguna de solicitud de fotos (en r36 el
 * dirigido registró 1→2). La solicitud actualiza estado
 * (píldora/baldosa) pero no produce ni toast ni notificación: los
 * efectos secundarios de éxito no corren en el camino demo.
 *
 * HIPÓTESIS DISCRIMINADAS (ver stream-a-toast-causa-real.md):
 * - H1 (el toast nunca se dispara en el camino demo): DESCARTADA.
 *   El dispatch es síncrono tras `setSent(true)` en el mismo bloque
 *   de `handleSend`; el camino demo queda probado por la persistencia
 *   de la píldora tras recargar; el almacén arranca vacío (nada
 *   siembra solicitudes salientes), así que el primer tap es ok:true.
 * - H2 (otro toast que no es el +50 lo reemplaza): DESCARTADA.
 *   Ningún otro `toast()` en el camino del clic, en ningún timer ni
 *   intervalo de la ruta del perfil; el +50 es el ÚNICO `toast()`
 *   diferido por timer en la app y su marca ya estaba consumida a
 *   las 07:30; `useAuth` no tiene llamadas a `toast()`; ningún
 *   `dismiss()` en código de app; Radix 1.3.1 verificado (el timer
 *   es 6 s, la pausa solo lo alarga, el cierre temprano es solo
 *   swipe/Escape).
 * - H3 (se dispara y se renderiza invisible): DESCARTADA como
 *   mecanismo en código — un solo `<Toaster />`, portal a
 *   `document.body`, viewport `fixed top-2 z-[60]`, mismo componente
 *   y clases que el +50 que SÍ se vio a las 07:30; build de
 *   producción: `ADD_TOAST` en UN solo chunk (sin duplicado de
 *   módulo). Lo que queda fuera del árbol (despliegue servido ≠
 *   este árbol — STEP 0 del dirigido r37 ya lo marcó como no
 *   verificable desde la UI — o timing de observación) exige
 *   evidencia viva: id/commit del deployment servido + líneas
 *   `[toast-diag]` de consola; este archivo fija el comportamiento
 *   en árbol para que el dirigido lo arbitre.
 *
 * CAUSA RAÍZ DEMOSTRADA (campana): `sendPhotoAccessRequest` guardaba
 * la solicitud pero NUNCA creaba una notificación, en ningún camino
 * (demo ni real), y en demo ni siquiera existía una vía para crearla:
 * `getDemoNotifications()` solo devolvía las 2 semillas estáticas
 * (`demo-1` Anabella & Julio, `demo-2` Carmen & Roberto). La campana
 * NO PODÍA incrementar en demo para ninguna acción. El 1→2 de r36
 * no es reproducible por este camino (no había creación): fue otra
 * notificación llegando tarde o una lectura transitoria; en r37, con
 * origen fresco, la base es 2 y no se mueve. Fix: `addDemoNotification`
 * (`src/lib/notifications.ts`) + llamada desde `sendPhotoAccessRequest`
 * (demo: confirmación de envío visible en la campana del remitente;
 * real: notificación al destinatario vía `NotificationService`).
 *
 * AGUJERO PROBADO (botón, mismo síntoma): el rechazo del botón se
 * avisaba con `window.alert` — en varias webviews móviles el diálogo
 * nativo se descarta solo o ni se muestra (misma familia que el
 * `window.confirm` abandonado en r11) — así que un toque rechazado
 * (doble toque: la segunda llamada cae en la guarda de duplicado)
 * dejaba píldora + silencio. Ahora toastea con el motivo, como la
 * baldosa (r36-B).
 *
 * Relojes REALES (con fake timers el scheduler de React 19 no corre
 * en happy-dom/jsdom para estos árboles). Usuaria hoisted estable
 * (lección r34-B).
 */
import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { useEffect, useRef } from "react";
import { readFileSync } from "node:fs";
import { generateDemoProfiles } from "@/demo/demoData";
import { generateDemoUserUUID } from "@/lib/demo-uuid";
import {
  getPhotoAccessStatusSync,
  sendPhotoAccessRequest,
} from "@/lib/friends";
import {
  addDemoNotification,
  deleteDemoNotification,
  getDemoNotifications,
  getDemoUnreadCount,
  markAllDemoNotificationsAsRead,
} from "@/lib/notifications";
import { useToast } from "@/hooks/useToast";
import {
  DEMO_WELCOME_CREDIT_EVENT,
  DEMO_WELCOME_TOAST_PENDING_KEY,
} from "@/lib/demo-wallet";
import { MainLayout } from "@/components/layout/MainLayout";
import { ProfileDetailRoute } from "@/pages/ProfileDetailRoute";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { ProfileContent } from "@/components/profiles/ProfileContent";
import { Toaster } from "@/components/ui/toaster";
import ProfileLayout from "@/layouts/ProfileLayout";
import ProtectedRoute from "@/components/ProtectedRoute";

vi.mock("@/components/stories/StoriesContainer", () => ({
  default: () => null,
}));

// framer-motion (la campana, el botón y el contenido lo usan en este
// árbol): en happy-dom la animación del panel deja un rechazo sin
// manejar (AbortError en Animation.cancel) al desmontar a mitad de
// animación y tumba el archivo. El mock conserva el contenido
// (distintivo, panel, lista) y el TAG real (motion.button sigue siendo
// <button>) sin animar: lo que se prueba aquí es la campana, no la
// animación. Solo se usan `motion` y `AnimatePresence` en este árbol
// (los demás imports son solo tipos y se borran).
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
  // El componente por tag es ESTABLE entre renders: si el Proxy
  // devolviera una función nueva en cada acceso, React remontaría el
  // elemento en cada render y los refs de Radix Popper entrarían en
  // bucle de setState ("Maximum update depth exceeded").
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
const WELCOME_TITLE = "🎁 +50 CMPX de bienvenida";

interface WiretapEvent {
  /** ms desde el montaje del árbol. */
  t: number;
  toasts: Array<{ id: string; title?: string; open?: boolean }>;
}

const wiretap = vi.hoisted(() => ({
  t0: 0,
  tapAt: 0,
  events: [] as WiretapEvent[],
}));

/**
 * Sonda del estado de toasts: se suscribe a `useToast()` (la misma
 * fuente que lee el <Toaster /> real) y registra cada cambio de
 * estado con su marca de tiempo (patrón r37-A).
 */
function ToastWiretap() {
  const { toasts } = useToast();
  const snap = JSON.stringify(
    toasts.map((t) => ({ id: t.id, title: t.title, open: t.open })),
  );
  const lastRef = useRef("");
  useEffect(() => {
    if (snap === lastRef.current) return;
    lastRef.current = snap;
    wiretap.events.push({
      t: Date.now() - wiretap.t0,
      toasts: JSON.parse(snap) as WiretapEvent["toasts"],
    });
  }, [snap]);
  return null;
}

/** Muestra del DOM del viewport en un instante dado. */
function sampleDom(label: string) {
  const descEl = screen.queryByText(DESC);
  const toastRoot = descEl?.closest("[data-state]") ?? null;
  const viewport = toastRoot?.parentElement ?? null;
  return {
    label,
    atMs: Date.now() - wiretap.tapAt,
    descInDom: descEl !== null,
    titleCount: screen.queryAllByText(TITLE).length,
    openToastCount: document.querySelectorAll('[data-state="open"]').length,
    viewportChildren: viewport ? viewport.childElementCount : -1,
    viewportHasFixedClass: viewport
      ? viewport.className.includes("fixed")
      : false,
  };
}

const sleep = (ms: number) =>
  new Promise((resolve) => setTimeout(resolve, ms));

function mountRealTree(initialEntries: string[]) {
  wiretap.t0 = Date.now();
  wiretap.tapAt = 0;
  wiretap.events = [];
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <ToastWiretap />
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
  wiretap.events = [];
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("R38-A P-44: árbol real — tap del dirigido + campana", () => {
  it(
    "tap en 'Solicitar ver fotos': toast visible a +1 s / +3 s y campana 2→3 con la notificación creada",
    async () => {
      const ana = generateDemoProfiles(20)[0];
      // Base del dirigido r37: 2 semillas, ninguna de solicitud.
      expect(getDemoNotifications().length).toBe(2);
      expect(getDemoUnreadCount()).toBe(2);
      mountRealTree([`/profile/${ana.id}`]);
      const btn = await screen.findByRole(
        "button",
        { name: /Solicitar ver fotos/ },
        { timeout: 15_000 },
      );
      wiretap.tapAt = Date.now();
      fireEvent.click(btn);
      await waitFor(
        () => {
          expect(screen.getByText(DESC)).toBeInTheDocument();
        },
        { timeout: 5_000 },
      );
      expect(getPhotoAccessStatusSync(SOFIA_ID, ana.id)).toBe("pending");
      expect(sampleDom("tap").descInDom).toBe(true);
      await sleep(1000);
      expect(sampleDom("+1s").descInDom).toBe(true);
      await sleep(2000);
      const at3s = sampleDom("+3s");
      expect(at3s.descInDom).toBe(true);
      expect(at3s.openToastCount).toBeGreaterThanOrEqual(1);
      // La campana: 2 semillas + 1 creada por el envío.
      expect(getDemoUnreadCount()).toBe(3);
      const created = getDemoNotifications().find(
        (n) => n.title === TITLE,
      );
      expect(created).toBeDefined();
      expect(created!.message).toContain("Ana");
      expect(created!.sender_name).toBe("Ana");
      expect(created!.read).toBe(false);
      // El dismiss llega ~6 s después del tap, no en los primeros
      // milisegundos (el síntoma del dirigido: región vacía).
      await sleep(3000);
      const dismissEvent = wiretap.events.find(
        (e, i) =>
          i > 0 &&
          e.toasts.some((t) => t.title === TITLE && t.open === false),
      );
      expect(dismissEvent).toBeDefined();
      expect(
        dismissEvent!.t - (wiretap.tapAt - wiretap.t0),
      ).toBeGreaterThanOrEqual(5000);
      // Cola (lección r37-A): el estado de toasts vive en el
      // MÓDULO; esperar al REMOVE (tap+10 s) o la siguiente prueba
      // hereda el toast en su snapshot inicial.
      await sleep(7000);
    },
    30_000,
  );

  it(
    "la campana montada pasa de 2 a 3 sin recargar y su panel lista el envío",
    async () => {
      const ana = generateDemoProfiles(20)[0];
      render(
        <MemoryRouter>
          <NotificationBell />
        </MemoryRouter>,
      );
      // Solo la campana montada: el distintivo es el único "2".
      expect(await screen.findByText("2")).toBeInTheDocument();
      const sent = await sendPhotoAccessRequest(
        SOFIA_ID,
        ana.id,
        undefined,
        true,
      );
      expect(sent.ok).toBe(true);
      // El evento DEMO_NOTIFICATIONS_CHANGED_EVENT refresca la
      // campana montada sin recargar (mismo patrón r21).
      await waitFor(
        () => {
          expect(screen.getByText("3")).toBeInTheDocument();
        },
        { timeout: 5_000 },
      );
      expect(screen.queryByText("2")).not.toBeInTheDocument();
      const bellBtn = screen.getByRole("button");
      fireEvent.click(bellBtn);
      await waitFor(
        () => {
          expect(screen.getByText(TITLE)).toBeInTheDocument();
        },
        { timeout: 5_000 },
      );
      expect(
        screen.getByText(
          "Tu solicitud para ver las fotos de Ana quedó registrada como pendiente.",
        ),
      ).toBeInTheDocument();
      expect(screen.getByText("No leídas (3)")).toBeInTheDocument();
      // Las 2 semillas siguen ahí (el dirigido r37 las vio en el
      // panel: Anabella & Julio, Carmen & Roberto).
      expect(
        screen.getByText("Anabella & Julio quieren conectar contigo"),
      ).toBeInTheDocument();
      // Cerrar el panel antes de terminar (con framer-motion mockeado
      // no hay animación que cancelar; el clic solo restaura el
      // estado cerrado).
      fireEvent.click(bellBtn);
    },
    30_000,
  );

  it(
    "baldosa PRIMERO en limpio: el toque crea la notificación y la campana 2→3",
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
      expect(getPhotoAccessStatusSync(SOFIA_ID, ana.id)).toBe("pending");
      expect(getDemoUnreadCount()).toBe(3);
      expect(
        getDemoNotifications().some((n) => n.title === TITLE),
      ).toBe(true);
      // El toast de éxito sigue disparándose (r36-b/r37-B).
      expect(screen.getByText(DESC)).toBeInTheDocument();
      await sleep(7000);
    },
    30_000,
  );

  it(
    "doble toque en el botón: el segundo cae en la guarda y avisa con toast (no window.alert)",
    async () => {
      const ana = generateDemoProfiles(20)[0];
      // happy-dom no trae window.alert: se define el espía a mano.
      const alertSpy = vi.fn();
      window.alert = alertSpy as unknown as typeof window.alert;
      mountRealTree([`/profile/${ana.id}`]);
      const btn = await screen.findByRole(
        "button",
        { name: /Solicitar ver fotos/ },
        { timeout: 15_000 },
      );
      wiretap.tapAt = Date.now();
      // Doble toque ANTES de que React re-renderice a píldora: el
      // segundo envío lee el almacén ya escrito por el primero y cae
      // en la guarda de duplicado. `btn.click()` nativo (no
      // fireEvent): cada fireEvent hace su propio act() y vacía la
      // cola de microtareas entre clics — el primer envío ya habría
      // completado y el botón sería una píldora (span) sin handler
      // al llegar el segundo clic. Con el clic nativo los dos
      // handleSend corren síncronos hasta su `await` en el mismo
      // tick.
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
      expect(
        screen.getByText("No se pudo enviar la solicitud"),
      ).toBeInTheDocument();
      expect(alertSpy).not.toHaveBeenCalled();
      // Una sola solicitud y una sola notificación (el duplicado no
      // crea otra).
      expect(getPhotoAccessStatusSync(SOFIA_ID, ana.id)).toBe("pending");
      expect(getDemoUnreadCount()).toBe(3);
      expect(
        getDemoNotifications().filter((n) => n.title === TITLE).length,
      ).toBe(1);
      delete (window as unknown as Record<string, unknown>).alert;
      await sleep(7000);
    },
    30_000,
  );

  it(
    "carrera +50 (no regresión r37): tap en la ventana +4 s → primero la solicitud, luego el +50, exactamente una vez",
    async () => {
      const ana = generateDemoProfiles(20)[0];
      window.localStorage.setItem(
        DEMO_WELCOME_TOAST_PENDING_KEY,
        JSON.stringify({
          accountType: "single",
          amount: 50,
          balance: 1300,
          claimedAt: Date.now(),
        }),
      );
      mountRealTree([`/profile/${ana.id}`]);
      window.dispatchEvent(
        new CustomEvent(DEMO_WELCOME_CREDIT_EVENT, {
          detail: { accountType: "single", amount: 50, balance: 1300 },
        }),
      );
      const btn = await screen.findByRole(
        "button",
        { name: /Solicitar ver fotos/ },
        { timeout: 15_000 },
      );
      wiretap.tapAt = Date.now();
      fireEvent.click(btn);
      await waitFor(
        () => {
          expect(screen.getByText(DESC)).toBeInTheDocument();
        },
        { timeout: 5_000 },
      );
      await sleep(1000);
      expect(sampleDom("+1s").descInDom).toBe(true);
      // El +50 dispara a +4 s desde el evento. A +5 s el toast de
      // solicitud (6 s de vida) DEBE seguir vivo: el +50 espera su
      // turno, no lo come (fix r37-A intacto).
      await sleep(4000);
      expect(sampleDom("+5s").descInDom).toBe(true);
      expect(
        wiretap.events.some((e) =>
          e.toasts.some((t) => t.title === WELCOME_TITLE),
        ),
      ).toBe(false);
      // El +50 diferido SÍ aparece tras descartarse el toast de
      // solicitud, exactamente una vez.
      await waitFor(
        () => {
          expect(screen.getByText(WELCOME_TITLE)).toBeInTheDocument();
        },
        { timeout: 12_000 },
      );
      const tapRel = wiretap.tapAt - wiretap.t0;
      const sinceTap = wiretap.events.filter((e) => e.t >= tapRel);
      const photoDismissAt = sinceTap.find((e) =>
        e.toasts.some((t) => t.title === TITLE && t.open === false),
      )?.t;
      const welcomeAddAt = sinceTap.find((e) =>
        e.toasts.some((t) => t.title === WELCOME_TITLE && t.open === true),
      )?.t;
      expect(photoDismissAt).toBeDefined();
      expect(welcomeAddAt).toBeDefined();
      expect(welcomeAddAt!).toBeGreaterThan(photoDismissAt!);
      const welcomeIds = new Set(
        sinceTap.flatMap((e) =>
          e.toasts
            .filter((t) => t.title === WELCOME_TITLE)
            .map((t) => t.id),
        ),
      );
      expect(welcomeIds.size).toBe(1);
      // La campana también subió por este envío (no solo por el
      // toast).
      expect(getDemoUnreadCount()).toBe(3);
      await sleep(4000);
    },
    30_000,
  );
});

describe("R38-A P-44: notificaciones demo creadas (lib)", () => {
  it("addDemoNotification: semillas + creada, marcar todas cubre la creada, borrar la quita", () => {
    expect(getDemoNotifications().length).toBe(2);
    expect(getDemoUnreadCount()).toBe(2);
    const created = addDemoNotification({
      type: "request",
      title: TITLE,
      message: "Tu solicitud para ver las fotos de Ana quedó registrada.",
      sender_name: "Ana",
    });
    expect(created.id).toMatch(/^demo-created-/);
    expect(created.read).toBe(false);
    expect(getDemoNotifications().length).toBe(3);
    expect(getDemoUnreadCount()).toBe(3);
    expect(getDemoNotifications()[0]!.id).toBe(created.id);
    markAllDemoNotificationsAsRead();
    expect(getDemoUnreadCount()).toBe(0);
    deleteDemoNotification(created.id);
    expect(getDemoNotifications().length).toBe(2);
    expect(
      getDemoNotifications().some((n) => n.id === created.id),
    ).toBe(false);
  });

  it("pin: existe la vía de creación y sendPhotoAccessRequest la usa; el botón ya no usa window.alert", () => {
    const notificationsSrc = readFileSync(
      "src/lib/notifications.ts",
      "utf8",
    );
    expect(notificationsSrc).toContain(
      "export function addDemoNotification",
    );
    const friendsSrc = readFileSync("src/lib/friends.ts", "utf8");
    expect(friendsSrc).toContain("addDemoNotification({");
    expect(friendsSrc).toContain(
      "NotificationService.createNotification({",
    );
    const buttonSrc = readFileSync(
      "src/components/profiles/shared/PhotoAccessRequestButton.tsx",
      "utf8",
    );
    expect(buttonSrc).not.toContain("window.alert");
    expect(buttonSrc).toContain("No se pudo enviar la solicitud");
  });
});
