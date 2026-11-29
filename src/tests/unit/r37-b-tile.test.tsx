/**
 * RONDA 37 (stream B) — la baldosa de foto privada ("Foto privada 1 —
 * Click para solicitar") era un no-op visible.
 *
 * EVIDENCIA (dirigido r36, 2026-11-29 04:35–04:40 CST, dispositivo,
 * preview fix-ronda36, localStorage FRESCO, Single Sofía 609dcb3b):
 * la baldosa "Foto privada 1" estaba en estado inicial LIMPIO
 * ("Foto privada 1 — Click para solicitar", con candado). Dos toques
 * (04:39, 04:40), CERO efecto — sin toast, sin cambio a enviado;
 * tras recargar seguía en "Click para solicitar". Fotos privadas
 * borrosas con candado (correcto), públicas nítidas. El botón (a) NO
 * es alcance de este stream: cambia correctamente a "Solicitud de
 * fotos enviada" y la solicitud se registra (campana 1→2).
 *
 * CAUSA RAÍZ (código, ProfileContent.tsx + friends.ts):
 * 1. El onClick SÍ está cableado: las 3 baldosas (:818, :834, :847)
 *    tienen `onClick={() => void handleRequestPrivatePhotos()}` en
 *    el div exterior y el overlay con candado/texto es hijo de ese
 *    div (el clic burbujea); no hay pointer-events, disabled ni hijo
 *    que se trague el clic. La baldosa tocada ("Foto privada 1",
 *    :818) es la que lleva el texto "Click para solicitar".
 * 2. El handler NO hace short-circuit silencioso: botón y baldosa
 *    usan los MISMOS ids (ProfileDetail pasa el mismo viewerId y
 *    String(profile.id) a ambos), así que tras (a) el envío de la
 *    baldosa cae en la guarda de duplicado de sendPhotoAccessRequest
 *    ({ok:false, error:"Ya pediste acceso a las fotos"}) y el
 *    handler muestra el toast de error con el motivo (6 s). En
 *    limpio el envío es ok:true + toast de éxito. Todos los caminos
 *    del handler toastean (r36-b tests 5 y 6 lo prueban en jsdom).
 * 3. La baldosa NO LEÍA NINGÚN ESTADO: era JSX estático, siempre
 *    "Click para solicitar", sin getPhotoAccessStatusSync ni
 *    suscripción a FRIEND_REQUESTS_CHANGED_EVENT (el botón sí los
 *    tiene, r12/r14). Por eso tras (a) seguía invitando a un clic
 *    que la guarda rechaza, y tras enviar desde la propia baldosa en
 *    limpio tampoco cambiaba: la única confirmación era el toast
 *    (invisible en vivo en el perfil, P-44) + la píldora del botón
 *    en otra zona de la página. Desde donde mira el usuario, el
 *    toque era un no-op en los dos caminos.
 *
 * FIX (solo ProfileContent.tsx): la baldosa lee el estado guardado
 * (getPhotoAccessStatusSync, el mismo que el botón) al montar, tras
 * su propio envío y cuando otra vista cambia el almacén
 * (FRIEND_REQUESTS_CHANGED_EVENT): pendiente → "Solicitud enviada";
 * concedido vigente → "Acceso concedido". El handler y los toasts no
 * cambian (éxito 6 s + error con motivo 6 s, r36-b).
 *
 * Relojes REALES (con fake timers el scheduler de React 19 no corre
 * en happy-dom). Usuaria hoisted estable (lección r34-B). Sin
 * esperas largas: el cambio de la baldosa es síncrono tras el clic
 * o el evento, no depende de la vida del toast.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import { generateDemoUserUUID } from "@/lib/demo-uuid";
import {
  getPhotoAccessStatusSync,
  respondFriendRequest,
  sendPhotoAccessRequest,
} from "@/lib/friends";
import { PhotoAccessRequestButton } from "@/components/profiles/shared/PhotoAccessRequestButton";
import { ProfileContent } from "@/components/profiles/ProfileContent";
import { Toaster } from "@/components/ui/toaster";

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

// Espectadora SOFÍA (cuenta Single canónica, misma que el dirigido).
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
});

const renderTiles = () => {
  render(
    <MemoryRouter>
      <Toaster />
      <ProfileContent
        galleryViewerId={SOFIA_ID}
        galleryOwnerId="owner-1"
        galleryIsDemo
      />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole("tab", { name: "Ver Galería" }));
};

describe("R37-B baldosa privada: el toque cambia la baldosa (no solo el toast)", () => {
  it("baldosa PRIMERO en limpio: el toque envía y la baldosa dice 'Solicitud enviada'", async () => {
    renderTiles();
    fireEvent.click(await screen.findByText("Click para solicitar"));
    await waitFor(() => {
      expect(screen.getByText("Solicitud enviada")).toBeInTheDocument();
    });
    expect(
      screen.queryByText("Click para solicitar"),
    ).not.toBeInTheDocument();
    expect(getPhotoAccessStatusSync(SOFIA_ID, "owner-1")).toBe("pending");
    // El toast de éxito sigue disparándose (r36-b) — la baldosa ya
    // no depende solo de él para confirmar.
    expect(
      screen.getAllByText("Solicitud de fotos enviada").length,
    ).toBeGreaterThanOrEqual(1);
  });

  it("con pendiente previa (recarga tras (a)): la baldosa ya dice 'Solicitud enviada' al montar", async () => {
    const sent = await sendPhotoAccessRequest(
      SOFIA_ID,
      "owner-1",
      undefined,
      true,
    );
    expect(sent.ok).toBe(true);
    renderTiles();
    expect(
      await screen.findByText("Solicitud enviada"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Click para solicitar"),
    ).not.toBeInTheDocument();
  });

  it("secuencia (a)→(b) del dirigido: el botón envía y la baldosa cambia SIN remontar", async () => {
    render(
      <MemoryRouter>
        <Toaster />
        <PhotoAccessRequestButton
          profileId="owner-1"
          profileName="Ana"
          viewerId={SOFIA_ID}
          isOwnProfile={false}
          isDemo
        />
        <ProfileContent
          galleryViewerId={SOFIA_ID}
          galleryOwnerId="owner-1"
          galleryIsDemo
        />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("tab", { name: "Ver Galería" }));
    expect(
      await screen.findByText("Click para solicitar"),
    ).toBeInTheDocument();
    fireEvent.click(
      await screen.findByRole("button", { name: /Solicitar ver fotos/ }),
    );
    // El botón cambia a su píldora (ya funcionaba) Y la baldosa
    // refleja la pendiente sin remontar (antes se quedaba en
    // "Click para solicitar" invitando a un clic condenado a la
    // guarda de duplicado). Píldora + título del toast = 2 nodos
    // con el mismo texto (patrón r36-b).
    await waitFor(() => {
      expect(
        screen.getAllByText("Solicitud de fotos enviada").length,
      ).toBeGreaterThanOrEqual(2);
    });
    await waitFor(() => {
      expect(screen.getByText("Solicitud enviada")).toBeInTheDocument();
    });
    expect(
      screen.queryByText("Click para solicitar"),
    ).not.toBeInTheDocument();
  });

  it("toque a la baldosa con pendiente: toast de error con el motivo y la baldosa NO vuelve a 'Click para solicitar'", async () => {
    const sent = await sendPhotoAccessRequest(
      SOFIA_ID,
      "owner-1",
      undefined,
      true,
    );
    expect(sent.ok).toBe(true);
    renderTiles();
    fireEvent.click(await screen.findByText("Solicitud enviada"));
    await waitFor(() => {
      expect(
        screen.getByText("No se pudo enviar la solicitud"),
      ).toBeInTheDocument();
    });
    expect(
      screen.getByText("Ya pediste acceso a las fotos"),
    ).toBeInTheDocument();
    expect(getPhotoAccessStatusSync(SOFIA_ID, "owner-1")).toBe("pending");
    expect(screen.getByText("Solicitud enviada")).toBeInTheDocument();
    expect(
      screen.queryByText("Click para solicitar"),
    ).not.toBeInTheDocument();
  });

  it("con acceso concedido: la baldosa dice 'Acceso concedido'", async () => {
    const sent = await sendPhotoAccessRequest(
      SOFIA_ID,
      "owner-1",
      undefined,
      true,
    );
    expect(sent.ok).toBe(true);
    const raw = window.localStorage.getItem("friend_requests_demo");
    const stored = JSON.parse(raw ?? "[]") as Array<{ id: string }>;
    const reqId = stored[0]?.id;
    expect(reqId).toBeTruthy();
    const accepted = await respondFriendRequest(reqId as string, "accepted", true);
    expect(accepted.ok).toBe(true);
    expect(getPhotoAccessStatusSync(SOFIA_ID, "owner-1")).toBe("accepted");
    renderTiles();
    expect(
      await screen.findByText("Acceso concedido"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Click para solicitar"),
    ).not.toBeInTheDocument();
  });
});

describe("R37-B baldosa privada: pins de cableado", () => {
  it("pin: ProfileContent lee el estado guardado y se suscribe al cambio de solicitudes", () => {
    const src = readFileSync(
      "src/components/profiles/ProfileContent.tsx",
      "utf8",
    );
    expect(src).toContain("getPhotoAccessStatusSync");
    expect(src).toContain("FRIEND_REQUESTS_CHANGED_EVENT");
    expect(src).toContain("setTilePhotoStatus");
  });

  it("pin: las baldosas siguen cableadas a handleRequestPrivatePhotos (sin re-cableado)", () => {
    const src = readFileSync(
      "src/components/profiles/ProfileContent.tsx",
      "utf8",
    );
    const wired = (src.match(/onClick=\{\(\) => void handleRequestPrivatePhotos\(\)\}/g) ?? [])
      .length;
    expect(wired).toBe(3);
    expect(src).toContain('"Solicitud enviada"');
    expect(src).toContain('"Acceso concedido"');
  });

  it("pin: el handler sigue toasteando éxito y error con motivo (r36-b, sin cambio de textos)", () => {
    const src = readFileSync(
      "src/components/profiles/ProfileContent.tsx",
      "utf8",
    );
    expect(src).toContain('title: "Solicitud de fotos enviada"');
    expect(src).toContain('title: "No se pudo enviar la solicitud"');
    expect(src).toContain("duration: 6000");
  });
});
