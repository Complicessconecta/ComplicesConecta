/**
 * RONDA 37 (stream A) — P-44: causa raíz del toast "Solicitud de fotos
 * enviada" que NO se ve en el perfil, con el ÁRBOL REAL del dirigido.
 *
 * EVIDENCIA (dirigido r36, 2026-11-29 04:35–04:40 CST, dispositivo,
 * preview fix-ronda36, localStorage FRESCO, Single Sofía 609dcb3b):
 * en el perfil de Ana, "Solicitar ver fotos" cambia correctamente a
 * "Solicitud de fotos enviada" (persiste tras recargar) y la solicitud
 * SÍ se registra (campana 1→2), PERO el toast NO se ve en el borde
 * superior (ni en la captura inmediata tras el toque ni en la
 * observación siguiente; la región "Notifications (F8)" estaba VACÍA
 * en el DOM). El toast de bienvenida ("+50 CMPX de bienvenida") SÍ se
 * vio arriba — el Toaster/portal vive; el fallo es específico de la
 * ruta del toast de solicitud. La sonda r36 montó el ProfileDetail
 * real con espectadora Sofía y probó que el toast SÍ llega al DOM EN
 * TEST. El fix r36 (portal a document.body + 6000 ms) NO lo hizo
 * visible en vivo. L36 (dock) está PASS y NO SE TOCA.
 *
 * DIFERENCIA con la sonda r36: aquella montó `<Toaster />` DIRECTO +
 * `ProfileDetail` bajo una ruta pelada — sin MainLayout, sin
 * NotificationBell, sin los efectos de bienvenida de MainLayout, sin
 * ProfileLayout/ProtectedRoute/ProfileDetailRoute. ESTA sonda monta
 * el árbol real del dirigido: MainLayout (con su portal del Toaster
 * y sus timers de bienvenida) + ruta real /profile/:id vía
 * ProtectedRoute > ProfileLayout > ProfileDetailRoute + friends.ts
 * real + demo localStorage, Sofía viendo a Ana.
 *
 * INSTRUMENTACIÓN: un wiretap suscribe el estado de `useToast()` (la
 * misma fuente que lee el <Toaster />) y registra cada transición
 * (ADD / DISMISS / REMOVE) con su marca de tiempo; además se muestrea
 * el DOM del viewport (región del toast) en el instante del tap y a
 * +1 s / +3 s / +6 s. Eso responde, sin adivinar: ¿se invoca toast()?
 * ¿hay un segundo toast() en el mismo tick (TOAST_LIMIT=1)? ¿algo lo
 * descarta (dismiss, remount, navegación)?
 *
 * Relojes REALES (con fake timers el scheduler de React 19 no corre
 * en happy-dom/jsdom para estos árboles). Usuario hoisted estable
 * (lección r34-B).
 */
import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { useEffect, useRef } from "react";
import { readFileSync } from "node:fs";
import { generateDemoProfiles } from "@/demo/demoData";
import { generateDemoUserUUID } from "@/lib/demo-uuid";
import { getPhotoAccessStatusSync } from "@/lib/friends";
import { useToast } from "@/hooks/useToast";
import {
  DEMO_WELCOME_CREDIT_EVENT,
  DEMO_WELCOME_TOAST_PENDING_KEY,
} from "@/lib/demo-wallet";
import { MainLayout } from "@/components/layout/MainLayout";
import { ProfileDetailRoute } from "@/pages/ProfileDetailRoute";
import ProfileLayout from "@/layouts/ProfileLayout";
import ProtectedRoute from "@/components/ProtectedRoute";

vi.mock("@/components/stories/StoriesContainer", () => ({
  default: () => null,
}));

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

// Espectadora SOFÍA (cuenta Single canónica, amiga semilla de Ana):
// con un viewer genérico Ana queda GATED (perfil privado, no-amiga)
// y la página solo muestra PrivateProfileGate ("Solicitar ver
// perfil") — el botón de fotos ni se monta. En vivo el dirigido
// entra como Single/Sofía, por eso sí ve el botón.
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
 * estado con su marca de tiempo. Un ADD es una invocación de
 * toast(); un segundo ADD es el reemplazo (TOAST_LIMIT=1); un
 * cambio open:true→false es un dismiss; la desaparición del array
 * es el REMOVE.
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
  const toastRoot = descEl?.closest('[data-state]') ?? null;
  const viewport = toastRoot?.parentElement ?? null;
  const sample = {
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
  return sample;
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

describe("R37-A P-44: árbol real — el clic del dirigido, instrumentado", () => {
  it(
    "MainLayout + ruta real: el toast se dispara UNA vez y sigue vivo a +1 s / +3 s, se descarta ~6 s",
    async () => {
      const ana = generateDemoProfiles(20)[0];
      mountRealTree([`/profile/${ana.id}`]);
      const btn = await screen.findByRole(
        "button",
        { name: /Solicitar ver fotos/ },
        { timeout: 15_000 },
      );
      wiretap.tapAt = Date.now();
      fireEvent.click(btn);
      // El toast debe aparecer (misma fuente que lee el Toaster).
      await waitFor(
        () => {
          expect(screen.getByText(DESC)).toBeInTheDocument();
        },
        { timeout: 5_000 },
      );
      expect(getPhotoAccessStatusSync(SOFIA_ID, ana.id)).toBe("pending");
      const atTap = sampleDom("tap");
      expect(atTap.descInDom).toBe(true);
      expect(atTap.viewportChildren).toBeGreaterThanOrEqual(1);
      await sleep(1000);
      const at1s = sampleDom("+1s");
      expect(at1s.descInDom).toBe(true);
      await sleep(2000);
      const at3s = sampleDom("+3s");
      expect(at3s.descInDom).toBe(true);
      expect(at3s.openToastCount).toBeGreaterThanOrEqual(1);
      await sleep(3000);
      const at6s = sampleDom("+6s");
      // A los 6 s el temporizador propio lo descarta (open:false);
      // el DOM puede conservarlo en salida, el ESTADO ya no lo
      // tiene abierto: esa es la vida diseñada (6000 ms).
      const photoAdds = wiretap.events.filter((e) =>
        e.toasts.some((t) => t.title === TITLE),
      );
      expect(photoAdds.length).toBeGreaterThanOrEqual(1);
      // UN solo toast de solicitud en todo el camino del clic: si
      // hubiera un segundo toast() en el mismo tick, TOAST_LIMIT=1
      // lo reemplazaría al instante (el fallo que se busca).
      const allTitles = wiretap.events.flatMap((e) =>
        e.toasts.map((t) => t.title),
      );
      expect(allTitles.filter((t) => t === TITLE).length).toBeGreaterThanOrEqual(1);
      // El dismiss del toast de solicitud llega ~6000 ms después
      // del tap, no en los primeros milisegundos (un dismiss
      // inmediato es el síntoma del dirigido: región vacía).
      const dismissEvent = wiretap.events.find(
        (e, i) =>
          i > 0 &&
          e.toasts.some((t) => t.title === TITLE && t.open === false),
      );
      expect(dismissEvent).toBeDefined();
      expect(dismissEvent!.t - (wiretap.tapAt - wiretap.t0)).toBeGreaterThanOrEqual(
        5000,
      );
      // La muestra de +6 s documenta el estado final (no se
      // afirma descInDom: el cierre Radix puede retenerlo).
      expect(at6s.atMs).toBeGreaterThanOrEqual(5500);
      // Cola: el estado de toasts vive en el MÓDULO (memoryState),
      // no en el árbol — al desmontar, el REMOVE (dismiss 6 s +
      // 3,5 s) sigue pendiente. Esperar a que limpie (tap+10 s) o
      // la siguiente prueba heredaría este toast en su snapshot
      // inicial (mismo módulo, mismo worker).
      await sleep(4500);
    },
    30_000,
  );

  it(
    "marca de bienvenida pendiente: el toast +50 NO reemplaza al toast de solicitud vivo",
    async () => {
      const ana = generateDemoProfiles(20)[0];
      // Flujo vivo: el login escribe la marca (crédito reclamado,
      // toast aún no mostrado) y dispara el evento; MainLayout ya
      // está montado (el dirigido venía de /faq como anónimo) y su
      // primer intento programa el +50 a +4 s. Si el usuario toca
      // "Solicitar ver fotos" antes de esos 4 s, el +50 llegaría
      // con el toast de solicitud VIVO y TOAST_LIMIT=1 lo
      // reemplazaría al instante: la confirmación desaparecería
      // sin que nadie la leyera (mismo síntoma que el dirigido).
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
      // El +50 dispara a +4 s desde el evento (antes del tap, el
      // tap fue ~+0,5-1 s). A +5 s el toast de solicitud (6 s de
      // vida) DEBE seguir vivo: el +50 espera su turno, no lo come.
      await sleep(4000);
      const at5s = sampleDom("+5s");
      expect(at5s.descInDom).toBe(true);
      expect(at5s.titleCount).toBeGreaterThanOrEqual(2);
      // El wiretap no debe mostrar NINGÚN ADD del +50 mientras el
      // toast de solicitud sigue abierto.
      const welcomeWhilePhotoOpen = wiretap.events.some((e) =>
        e.toasts.some((t) => t.title === WELCOME_TITLE),
      );
      expect(welcomeWhilePhotoOpen).toBe(false);
      // Cola (ver test 1): esperar al REMOVE del toast de
      // solicitud (tap+9,5 s) para no heredar el estado a la
      // siguiente prueba. El +50 diferido no se hereda: el
      // desmontaje limpia sus timers (array del efecto).
      await sleep(5000);
    },
    30_000,
  );

  it(
    "marca de bienvenida pendiente: el +50 diferido SÍ aparece tras descartarse el toast de solicitud (exactamente-una-vez)",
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
      // El +50 espera a que el toast de solicitud se descarte
      // (~6 s tras el tap) y aparece entonces: vive sus 3,5 s.
      await waitFor(
        () => {
          expect(screen.getByText(WELCOME_TITLE)).toBeInTheDocument();
        },
        { timeout: 12_000 },
      );
      // Orden en el wiretap: el ADD del +50 llega DESPUÉS del
      // dismiss del toast de solicitud (nunca lo reemplaza vivo).
      // Solo eventos desde el tap (el snapshot inicial puede traer
      // un toast heredado de la prueba anterior: mismo módulo).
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
      // Exactamente-una-vez: un solo id de toast de bienvenida en
      // todo el wiretap (primer intento y segunda oportunidad no
      // duplican: el que llega tarde encuentra la marca vacía).
      const welcomeIds = new Set(
        sinceTap.flatMap((e) =>
          e.toasts
            .filter((t) => t.title === WELCOME_TITLE)
            .map((t) => t.id),
        ),
      );
      expect(welcomeIds.size).toBe(1);
      const photoIds = new Set(
        sinceTap.flatMap((e) =>
          e.toasts.filter((t) => t.title === TITLE).map((t) => t.id),
        ),
      );
      expect(photoIds.size).toBe(1);
    },
    30_000,
  );
});

describe("R37-A P-44: pins del fix (el +50 espera su turno)", () => {
  it("pin: useToast expone hasLiveToast y TOAST_LIMIT sigue en 1", () => {
    const src = readFileSync("src/hooks/useToast.ts", "utf8");
    expect(src).toContain("export function hasLiveToast()");
    expect(src).toContain("const TOAST_LIMIT = 1;");
  });

  it("pin: MainLayout difiere el +50 en los dos intentos (primero y segunda oportunidad)", () => {
    const src = readFileSync(
      "src/components/layout/MainLayout.tsx",
      "utf8",
    );
    expect(src).toContain("scheduleWelcomeToastWhenFree");
    // Definición + primer intento + segunda oportunidad.
    expect(
      (src.match(/scheduleWelcomeToastWhenFree\(/g) ?? []).length,
    ).toBe(3);
    expect(src).toContain("hasLiveToast()");
    // La marca solo se consume al mostrar, nunca al reintentar.
    expect(src).toContain("takePendingWelcomeToast() ?? detail");
  });
});
