/**
 * RONDA 35 (stream C) — P-43 + matices G2 del dirigido r34.
 *
 * P-43 (test dirigido r34, 2026-11-29 00:14–00:29 CST, navegador del
 * dispositivo, preview fix-ronda34): en /profiles el botón "Ver
 * Perfil Completo" NO respondió tras 3 clics (los perfiles hubo que
 * abrirlos desde /discover).
 *
 * DIAGNÓSTICO (código, no sospecha): el botón de la tarjeta local de
 * Profiles.tsx solo hacía `logger.info("Ver perfil:", { profileId })`
 * — un log, sin navegación. Las tarjetas de Discover
 * (MainProfileCard / SingleProfileCard / CoupleProfileCard) navegan
 * con `navigate(`/profile/${id}`)`; /profiles no lo hacía. Fix: el
 * botón navega a /profile/:id (misma ruta; ProfileDetailRoute la
 * carga con tope de 15 s, ronda 19, y resuelve los ids demo del
 * roster canónico, así que funciona en demo y en real).
 *
 * G2-a (observación sin numerar del mismo dirigido): en el perfil de
 * Ana el botón "Solicitar ver fotos" cambió de estado pero NO se
 * observó toast. DEFECTO REAL (código): el toast "Solicitud de fotos
 * enviada" solo existía en el `onSent` de Chat (fix r32); las 3
 * páginas de perfil (ProfileDetail / ProfileSingle / ProfileCouple)
 * montan PhotoAccessRequestButton SIN `onSent`, así que el botón
 * cambiaba a su píldora sin ningún toast. Fix: el toast vive ahora
 * DENTRO del botón (tras `result.ok`); el `onSent` de Chat solo
 * conserva su cambio de estado propio, sin duplicar el toast.
 *
 * G2-b (misma observación): el clic en una foto privada ("Click para
 * solicitar") NO hizo nada. DEFECTO REAL (código + test): el clic
 * SÍ llegaba a su handler (lo prueba que, con el fix, el mismo clic
 * en el mismo elemento guarda la solicitud) — pero el handler solo
 * disparaba un toast de aviso ("Contenido privado / Solicita acceso
 * para ver fotos privadas") y nunca enviaba la solicitud que la
 * etiqueta promete: 3,5 s arriba mientras se mira la foto, y la
 * galería sin ningún cambio. No es timing del toast ni un clic que
 * cae en otro elemento: es una etiqueta que promete una acción que
 * el código no ejecuta (misma clase que P-43). Fix: la baldosa envía
 * la solicitud de verdad (sendPhotoAccessRequest, mismo mecanismo
 * que PhotoAccessRequestButton) y el toast confirma el envío; sin
 * dueño conocido se conserva el aviso de antes. Las 3 páginas que
 * montan ProfileContent pasan ahora galleryViewerId / galleryOwnerId
 * / galleryIsDemo.
 *
 * Relojes REALES (ver r27-profiles-demo: con fake timers el
 * scheduler de React 19 no corre en happy-dom). Usuario hoisted
 * estable (lección r34 stream B: un mock de useAuth que devuelve un
 * objeto user NUEVO en cada llamada + efectos con `user` en deps =
 * bucle infinito de renders hasta OOM).
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import {
  MemoryRouter,
  Route,
  Routes,
  useParams,
} from "react-router-dom";
import { readFileSync } from "node:fs";
import { generateDemoProfiles } from "@/demo/demoData";
import { getPhotoAccessStatusSync } from "@/lib/friends";
import { PhotoAccessRequestButton } from "@/components/profiles/shared/PhotoAccessRequestButton";
import { ProfileContent } from "@/components/profiles/ProfileContent";
import { Toaster } from "@/components/ui/toaster";
import Profiles from "@/pages/profiles/shared/Profiles";

// La galería privada de ProfileContent monta StoriesContainer, que
// tira de useFeatures + storyService: fuera del alcance de este
// stream, se sustituye por un stub.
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
          maybeSingle: () =>
            Promise.resolve({ data: null, error: null }),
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

// Usuario hoisted ESTABLE (misma identidad entre renders): Profiles
// tiene un efecto con [isAuthenticated, user, profile, navigate] y
// ProfileContent lee user/profile; un objeto nuevo por render
// re-correría los efectos hasta agotar el heap (lección r34-B).
const authState = vi.hoisted(() => ({
  user: { id: "viewer-1", email: "viewer@demo.local" },
  profile: { id: "viewer-1", display_name: "Viewer" },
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
  document.body.innerHTML = "";
});

function ProfileMarker() {
  const { id } = useParams();
  return <div>DETALLE-{id}</div>;
}

describe("R35-C P-43: 'Ver Perfil Completo' en /profiles navega al perfil", () => {
  it("el clic navega a /profile/:id de la tarjeta (demo, primer perfil del roster)", async () => {
    render(
      <MemoryRouter initialEntries={["/profiles"]}>
        <Routes>
          <Route path="/profiles" element={<Profiles />} />
          <Route path="/profile/:id" element={<ProfileMarker />} />
        </Routes>
      </MemoryRouter>,
    );
    // Roster canónico (Ana es la primera de generateDemoProfiles).
    expect(await screen.findByText("Ana", {}, { timeout: 5_000 }))
      .toBeInTheDocument();
    const buttons = screen.getAllByRole("button", {
      name: "Ver Perfil Completo",
    });
    expect(buttons.length).toBeGreaterThan(0);
    fireEvent.click(buttons[0]);
    const firstId = generateDemoProfiles(20)[0].id;
    expect(
      await screen.findByText(`DETALLE-${firstId}`, {}, { timeout: 5_000 }),
    ).toBeInTheDocument();
  });

  it("pin de cableado: Profiles.tsx navega a /profile/${profile.id} (no solo log)", () => {
    const src = readFileSync(
      "src/pages/profiles/shared/Profiles.tsx",
      "utf8",
    );
    expect(src).toContain("navigate(`/profile/${profile.id}`)");
  });
});

describe("R35-C G2-a: el botón de solicitar fotos dispara su toast también en el perfil", () => {
  it("PhotoAccessRequestButton muestra la píldora Y el toast 'Solicitud de fotos enviada'", async () => {
    render(
      <MemoryRouter>
        <Toaster />
        <PhotoAccessRequestButton
          profileId="owner-1"
          profileName="Ana"
          viewerId="viewer-1"
          isOwnProfile={false}
          isDemo
        />
      </MemoryRouter>,
    );
    fireEvent.click(
      await screen.findByRole("button", { name: /Solicitar ver fotos/ }),
    );
    // Píldora (span) + título del toast: sin el fix solo hay 1 nodo
    // (la píldora); con el fix hay ≥2. El mismo patrón de espera
    // que el test r32 de Chat.
    await waitFor(() => {
      expect(
        screen.getAllByText("Solicitud de fotos enviada").length,
      ).toBeGreaterThanOrEqual(2);
    });
    expect(getPhotoAccessStatusSync("viewer-1", "owner-1")).toBe("pending");
  });

  it("pin de fuente única: el toast vive en el botón, no duplicado en el onSent de Chat", () => {
    const buttonSrc = readFileSync(
      "src/components/profiles/shared/PhotoAccessRequestButton.tsx",
      "utf8",
    );
    const chatSrc = readFileSync("src/pages/Chat.tsx", "utf8");
    expect(buttonSrc).toContain('title: "Solicitud de fotos enviada"');
    expect(chatSrc).not.toContain('title: "Solicitud de fotos enviada"');
    // Chat conserva su cambio de estado propio en el onSent.
    expect(chatSrc).toContain('setPhotoAccessStatus("pending")');
  });
});

describe("R35-C G2-b: la baldosa 'Click para solicitar' envía la solicitud de verdad", () => {
  it("el clic guarda la solicitud pendiente y confirma con toast (no solo avisa)", async () => {
    render(
      <MemoryRouter>
        <Toaster />
        <ProfileContent
          galleryViewerId="viewer-1"
          galleryOwnerId="owner-1"
          galleryIsDemo
        />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("tab", { name: "Ver Galería" }));
    const tile = await screen.findByText("Click para solicitar");
    fireEvent.click(tile);
    await waitFor(() => {
      expect(
        screen.getAllByText("Solicitud de fotos enviada").length,
      ).toBeGreaterThanOrEqual(1);
    });
    expect(getPhotoAccessStatusSync("viewer-1", "owner-1")).toBe("pending");
  });

  it("guarda — sin dueño conocido, el clic conserva el aviso y no guarda nada", async () => {
    render(
      <MemoryRouter>
        <Toaster />
        <ProfileContent />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("tab", { name: "Ver Galería" }));
    const tile = await screen.findByText("Click para solicitar");
    fireEvent.click(tile);
    // El aviso de antes sigue existiendo cuando no se sabe a quién
    // pedir (p. ej. una página que no pasa galleryOwnerId).
    expect(await screen.findByText("Contenido privado")).toBeInTheDocument();
    expect(getPhotoAccessStatusSync("viewer-1", "owner-1")).toBe("none");
  });

  it("pin de cableado: las 3 páginas pasan viewer/dueño/demo a ProfileContent", () => {
    const detailSrc = readFileSync(
      "src/components/profiles/shared/ProfileDetail.tsx",
      "utf8",
    );
    expect(detailSrc).toContain("galleryViewerId={viewerId}");
    expect(detailSrc).toContain("galleryOwnerId={String(profile.id)}");
    expect(detailSrc).toContain("galleryIsDemo={isDemo}");
    const singleSrc = readFileSync(
      "src/pages/profiles/single/ProfileSingle.tsx",
      "utf8",
    );
    expect(singleSrc).toContain("galleryIsDemo={singleIsDemo}");
    const coupleSrc = readFileSync(
      "src/pages/profiles/couple/ProfileCouple.tsx",
      "utf8",
    );
    expect(coupleSrc).toContain("galleryViewerId={user?.id ?? \"\"}");
    expect(coupleSrc).toContain("galleryOwnerId={profile?.id ?? \"\"}");
    expect(coupleSrc).toContain("galleryIsDemo={isDemoMode}");
  });
});
