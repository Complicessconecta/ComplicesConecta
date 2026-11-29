/**
 * RONDA 36 (stream B) — P-44 / G2: el toast "Solicitud de fotos
 * enviada" no se ve en el perfil.
 *
 * EVIDENCIA (dirigido r35, 2026-11-29 02:31–02:48 CST, dispositivo,
 * preview fix-ronda35): en el perfil el botón cambia a su píldora
 * "Solicitud de fotos enviada" pero NO se ve ningún toast — 4
 * perfiles limpios (Ana /profile/20e3165d-1e83-41e8-a300-0001e834eeda,
 * Carlos, Lucía, Laura; en Laura 4 s de espera explícita al texto
 * "quedó registrada" y nunca apareció). En el chat el mismo botón SÍ
 * muestra el toast. Matiz (b) sin verificar en limpio: el clic en la
 * baldosa privada de Ana (solicitud ya enviada por el botón) tampoco
 * mostró el toast de error con el motivo.
 *
 * INVESTIGACIÓN (código + sonda con la página real montada):
 * - El botón del perfil SÍ es PhotoAccessRequestButton (el mismo que
 *   en el chat): ProfileDetail.tsx:857, ProfileSingle.tsx:1577,
 *   ProfileCouple.tsx:1889. El toast vive dentro del botón tras
 *   `result.ok` (fix r35 G2-a) y la sonda con ProfileDetail real
 *   (espectadora Sofía, amiga semilla de Ana) prueba que el toast
 *   LLEGA AL DOM (píldora + título + descripción, estado pending).
 *   No es otra ruta ni un toast perdido en el dispatch.
 * - Descartados: otro toast que lo reemplace (TOAST_LIMIT=1 — ningún
 *   otro toast() en el camino del clic), sonner (la cadena usa el
 *   sistema propio `@/hooks/useToast`), Toaster ausente (uno solo,
 *   MainLayout:503; /profile/:id cuelga de MainLayout vía
 *   ProtectedRoute > ProfileLayout), ancestro con transform (no hay
 *   ninguno entre la raíz y el viewport).
 * - Lo que queda, y lo que el fix ataca: el toast vive 3,5 s (el
 *   temporizador propio de useToast + Radix) en el borde superior de
 *   la pantalla, lejos de donde está la mirada y el dedo (botón del
 *   sidebar / galería, con la página desplazada), dentro de un
 *   <main> con ancestros `overflow-x-hidden`/`relative` — el mismo
 *   modo de fallo que la ronda 32 documenta para el viewport
 *   anterior ("~2000 px por encima del área visible"). En el chat el
 *   botón está arriba y el toast cae junto a la mirada; en el perfil
 *   no. La espera de 4 s del dirigido supera la vida del toast
 *   (3,5 s): aunque se hubiera disparado, a los 4 s ya no estaba.
 * - FIX (2 ejes, mismo sistema, mismo texto, sin duplicar en chat):
 *   (1) el <Toaster /> se renderiza con un portal a document.body
 *   (MainLayout): el viewport `fixed` ya no tiene ningún ancestro
 *   de layout que pueda derrotar su posicionamiento — como hacen
 *   todas las librerías de toasts; (2) el toast de solicitud de
 *   fotos (éxito y error) vive 6000 ms en vez de 3500 ms: la
 *   confirmación "hay que alcanzar a leerla" (mismo criterio que la
 *   variante destructive, 5000 ms) y supera la ventana de 4 s del
 *   dirigido con margen. El chat no cambia: sigue habiendo UN solo
 *   Toaster y UN solo dispatch del toast.
 *
 * Relojes REALES (con fake timers el scheduler de React 19 no corre
 * en happy-dom). Usuario hoisted estable (lección r34-B). Las
 * esperas de ~4,5 s son reales: el test tarda ~15 s en total.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { readFileSync } from "node:fs";
import { generateDemoProfiles } from "@/demo/demoData";
import { generateDemoUserUUID } from "@/lib/demo-uuid";
import {
  getPhotoAccessStatusSync,
  sendPhotoAccessRequest,
} from "@/lib/friends";
import { PhotoAccessRequestButton } from "@/components/profiles/shared/PhotoAccessRequestButton";
import { ProfileContent } from "@/components/profiles/ProfileContent";
import { Toaster } from "@/components/ui/toaster";
import ProfileDetail from "@/pages/profiles/shared/ProfileDetail";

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

const sleep = (ms: number) =>
  new Promise((resolve) => setTimeout(resolve, ms));

// Ventana del dirigido r35 (4 s) + margen: el toast viejo (3,5 s) ya
// no está a los 4,5 s; el nuevo (6 s) sigue vivo.
const AFTER_DIRECTED_WINDOW_MS = 4_500;

describe("R36-B P-44: el toast del botón del perfil sobrevive a la ventana del dirigido", () => {
  it(
    "página real de Ana (Sofía): el toast sigue visible 4,5 s después del clic",
    async () => {
      const ana = generateDemoProfiles(20)[0];
      render(
        <MemoryRouter initialEntries={[`/profile/${ana.id}`]}>
          <Toaster />
          <Routes>
            <Route path="/profile/:id" element={<ProfileDetail />} />
          </Routes>
        </MemoryRouter>,
      );
      fireEvent.click(
        await screen.findByRole(
          "button",
          { name: /Solicitar ver fotos/ },
          { timeout: 5_000 },
        ),
      );
      await waitFor(() => {
        expect(
          screen.getAllByText("Solicitud de fotos enviada").length,
        ).toBeGreaterThanOrEqual(2);
      });
      expect(getPhotoAccessStatusSync(SOFIA_ID, ana.id)).toBe("pending");
      await sleep(AFTER_DIRECTED_WINDOW_MS);
      // La descripción solo la tiene el toast (la píldora no): si
      // sigue en el DOM, el toast sigue vivo pasada la ventana de 4 s.
      expect(
        screen.getByText("Tu solicitud quedó registrada como pendiente."),
      ).toBeInTheDocument();
      expect(
        screen.getAllByText("Solicitud de fotos enviada").length,
      ).toBeGreaterThanOrEqual(2);
    },
    15_000,
  );

  it("pin: el toast de éxito del botón dura 6000 ms (no el 3500 por defecto)", () => {
    const src = readFileSync(
      "src/components/profiles/shared/PhotoAccessRequestButton.tsx",
      "utf8",
    );
    expect(src).toContain('title: "Solicitud de fotos enviada"');
    expect(src).toContain("duration: 6000");
  });

  it("pin: Chat sigue sin duplicar el toast (una sola fuente)", () => {
    const chatSrc = readFileSync("src/pages/Chat.tsx", "utf8");
    expect(chatSrc).not.toContain('title: "Solicitud de fotos enviada"');
    expect(chatSrc).toContain('setPhotoAccessStatus("pending")');
  });
});

describe("R36-B P-44: el <Toaster /> vive en document.body (portal)", () => {
  it("pin: MainLayout portala el Toaster a document.body", () => {
    const src = readFileSync(
      "src/components/layout/MainLayout.tsx",
      "utf8",
    );
    expect(src).toContain("createPortal");
    expect(src).toContain("document.body");
    expect(src).toContain("<Toaster />");
    // Un solo montaje real del Toaster, vía el portal (las demás
    // menciones de "<Toaster />" en el archivo son comentarios).
    const portalMounts = (src.match(/createPortal\(<Toaster \/>,/g) ?? [])
      .length;
    expect(portalMounts).toBe(1);
  });
});

describe("R36-B P-44: matiz (b) en limpio — la baldosa privada", () => {
  it(
    "clic en baldosa en limpio: toast de éxito visible 4,5 s después + pending",
    async () => {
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
      fireEvent.click(await screen.findByText("Click para solicitar"));
      await waitFor(() => {
        expect(
          screen.getAllByText("Solicitud de fotos enviada").length,
        ).toBeGreaterThanOrEqual(1);
      });
      expect(getPhotoAccessStatusSync(SOFIA_ID, "owner-1")).toBe("pending");
      await sleep(AFTER_DIRECTED_WINDOW_MS);
      expect(
        screen.getByText("Tu solicitud quedó registrada como pendiente."),
      ).toBeInTheDocument();
    },
    15_000,
  );

  it(
    "clic en baldosa con solicitud ya pendiente: toast de error con el motivo, visible 4,5 s después",
    async () => {
      const sent = await sendPhotoAccessRequest(SOFIA_ID, "owner-1", undefined, true);
      expect(sent.ok).toBe(true);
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
      // Ronda 37 (stream B): con pendiente previa la baldosa YA dice
      // "Solicitud enviada" al montar (antes decía "Click para
      // solicitar"); el toque va a la baldosa en ese estado y el
      // camino de error con motivo sigue intacto.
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
      await sleep(AFTER_DIRECTED_WINDOW_MS);
      expect(
        screen.getByText("No se pudo enviar la solicitud"),
      ).toBeInTheDocument();
      expect(
        screen.getByText("Ya pediste acceso a las fotos"),
      ).toBeInTheDocument();
    },
    15_000,
  );

  it("pin: los toasts de la baldosa duran 6000 ms", () => {
    const src = readFileSync(
      "src/components/profiles/ProfileContent.tsx",
      "utf8",
    );
    expect(src).toContain('title: "Solicitud de fotos enviada"');
    expect(src).toContain('title: "No se pudo enviar la solicitud"');
    expect(src).toContain("duration: 6000");
  });
});
