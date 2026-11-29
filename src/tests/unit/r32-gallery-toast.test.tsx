/**
 * RONDA 32 (stream A) — Block G2: toast de galería del Chat Íntimo
 * + saldo tras desbloquear (100 CMPX).
 *
 * EVIDENCIA VIVA (test dirigido del PR #93, 2026-11-28 18:35–18:45
 * CST, navegador del dispositivo, sesión Single demo): en el hilo
 * privado, "Desbloquear (100 CMPX)" desdifumina la foto pero NO
 * aparece ningún toast; "Solicitar ver fotos" solo cambia el botón
 * a "Solicitud de fotos enviada", sin toast. "Privada" ES un
 * indicador no clicable (PASS — no se toca). El saldo quedó en
 * 1300 CMPX tras un desbloqueo de 100 CMPX (sin deducción).
 *
 * DIAGNÓSTICO (código, no sospecha) — DOS causas distintas:
 *
 * 1. El toast de desbloqueo SÍ se dispara (Chat.tsx,
 *    `handleUnlockGalleryItem`, rama demo: `toast({title:
 *    "Galería desbloqueada (demo)", ...})`) pero es INVISIBLE:
 *    el viewport de toasts es EN FLUJO al inicio de <main>
 *    (`relative z-[60]`, ui/toast.tsx, fix r28-bloque-M). El fix
 *    r28 solo arregló el ORDEN de pintado (z-60 por encima del
 *    modal z-50); no arregló la POSICIÓN: con la página desplazada
 *    el viewport queda FUERA de la vista. Y la página ESTÁ
 *    desplazada cuando se abre el chat: la única "Abrir Chat" de
 *    /faq es la píldora en flujo al FINAL del contenido, así que
 *    el usuario ya está al pie (junto al footer) al abrir el
 *    panel — el toast se renderiza ~2000 px por encima del área
 *    visible. Fix: viewport `fixed` anclado al viewport visible
 *    (sigue z-[60], por encima del modal z-50 y por debajo de los
 *    diálogos Radix z-100). Se revierte a conciencia la decisión
 *    r7 ("no `fixed`, que tapa contenido"): un toast que tapa
 *    contenido 3,5 s entrega su mensaje; uno fuera de vista no
 *    entrega nada — y la saga del +50 (rondas 26–30) ya demostró
 *    que un toast perdido es un fallo de primera clase. `sticky`
 *    no sirve: los ancestros con `overflow-x-hidden` (MainLayout,
 *    FAQ) rompen el sticky.
 * 2. El toast de solicitud de fotos NO EXISTE: ni
 *    `PhotoAccessRequestButton` (handleSend: solo estado local +
 *    `onSent()`, sin `toast()`) ni el `onSent` de Chat (solo
 *    `setPhotoAccessStatus("pending")`) disparan ningún toast.
 *    No es un problema de viewport: es una llamada que falta.
 *    Fix (en Chat.tsx, archivo propio): el `onSent` dispara el
 *    toast "Solicitud de fotos enviada". No se toca
 *    PhotoAccessRequestButton (no es archivo propio): el `onSent`
 *    solo corre tras `result.ok`, así que el toast es solo de
 *    éxito.
 *
 * DEDUCCIÓN (código, no sospecha): la rama demo de Chat
 * (`handleUnlockGalleryItem`) SIMULABA el desbloqueo en local
 * (setState + toast "sin cargo real") SIN llamar al servicio —
 * por eso el saldo no se movía. Pero el servicio YA debita en
 * demo por diseño (r24): `GalleryPrivacyService.unlockGallery`
 * → `unlockGalleryDemo` → `debitDemoWallet(accountType, 100)`
 * + `recordDemoGalleryUnlock` (24 h, sin doble cobro si ya está
 * vigente). Fix (en Chat.tsx): la rama demo llama al servicio
 * en vez de simular; el toast confirma la deducción con el saldo
 * resultante (1300 → 1200 en vivo; 1250 → 1150 en test, sin el
 * crédito de bienvenida). Si el saldo no alcanza, el servicio
 * devuelve `{success:false}` y el chat muestra el error SIN
 * desdifuminar. La rama de producción no cambia (ya debita vía
 * tokenService).
 *
 * DISCRIMINACIÓN: en el árbol sin el fix fallan 3 (viewport
 * fixed, débito 1250 → 1150 + toast de deducción, toast de
 * solicitud de fotos); pasa 1 guarda (la galería en sala pública
 * sigue mostrando el aviso honesto). Tras el fix, 4/4.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { getDemoWalletBalance } from "@/lib/demo-wallet";

// Misma convención que r28-chat-gallery: el cliente real de
// Supabase no se puede importar en vitest.
const makeQueryChain = () => {
  const chain: Record<string, unknown> = {};
  chain.eq = () => chain;
  chain.order = () => chain;
  chain.range = () =>
    Promise.resolve({ data: [], error: null, count: 0 });
  chain.maybeSingle = () =>
    Promise.resolve({ data: null, error: null });
  chain.single = () => Promise.resolve({ data: null, error: null });
  chain.then = (resolve: (v: unknown) => void) =>
    resolve({ data: [], error: null, count: 0 });
  return chain;
};

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({ select: () => makeQueryChain() }),
    rpc: () => Promise.resolve({ data: null, error: null }),
    auth: {
      getSession: () =>
        Promise.resolve({ data: { session: null }, error: null }),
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

// OJO (lección ronda 27): los mocks deben devolver la MISMA identidad
// en cada llamada a useAuth()/etc. Chat tiene efectos con `user` en
// deps: si el mock devolviera un objeto nuevo por render, el efecto
// se re-correría en cada render y el worker se quedaría colgado en
// un bucle síncrono sin salida.
const authStub = vi.hoisted(() => ({
  profile: { name: "Sofía", display_name: "Sofía" },
  user: { id: "demo-user", email: "single@demo.local" },
  isAuthenticated: () => true,
  isDemo: () => true,
  getProfileType: () => "single",
  signOut: async () => {},
}));

const realtimeStub = vi.hoisted(() => ({
  messages: [] as unknown[],
  sendMessage: async () => {},
}));

const consentStub = vi.hoisted(() => ({
  verification: null,
  isPaused: false,
  startMonitoring: () => {},
  stopMonitoring: async () => {},
}));

const featuresStub = vi.hoisted(() => ({
  features: { messagingPrivacy: false, requests: true },
}));

vi.mock("@/features/auth/useAuth", () => ({
  useAuth: () => authStub,
}));

vi.mock("@/features/chat/useRealtimeChat", () => ({
  useRealtimeChat: () => realtimeStub,
}));

vi.mock("@/hooks/useConsentVerification", () => ({
  useConsentVerification: () => consentStub,
}));

vi.mock("@/hooks/useFeatures", () => ({
  useFeatures: () => featuresStub,
}));

vi.mock("@/services/social", () => ({
  matchService: { checkExistingMatch: async () => true },
  galleryPrivacyService: {
    getCMPCost: () => 100,
    unlockGallery: async () => ({ success: true }),
  },
}));

vi.mock("@/services/payments/TokenService", () => ({
  tokenService: {
    getBalance: async () => ({ cmpx: 0 }),
    spendTokens: async () => false,
  },
}));

vi.mock("@/lib/invitations", () => ({
  invitationService: {},
}));

vi.mock("@/services/payments/galleryCommission", () => ({
  recordGalleryCommission: async () => {},
}));

import Chat from "@/pages/Chat";
import { Toaster } from "@/components/ui/toaster";
import { toast } from "@/hooks/useToast";

beforeEach(() => {
  window.localStorage.clear();
  // Ruta demo: el efecto de modo de Chat lee esta bandera.
  window.localStorage.setItem("demo_authenticated", "true");
  vi.useRealTimers();
});

const renderChat = () =>
  render(
    <MemoryRouter>
      <Toaster />
      <Chat embedded />
    </MemoryRouter>,
  );

async function openRoom(roomName: RegExp, tab?: "public") {
  if (tab === "public") {
    fireEvent.click(await screen.findByRole("button", { name: /Público/ }));
  }
  const room = await screen.findByText(roomName);
  fireEvent.click(room);
}

describe("R32-G2: el toast de galería es visible a cualquier scroll", () => {
  it("el viewport de toasts es fixed z-[60] (anclado al viewport visible, por encima del modal z-50)", async () => {
    render(
      <MemoryRouter>
        <Toaster />
      </MemoryRouter>,
    );
    toast({ title: "Aviso de prueba" });
    const title = await screen.findByText("Aviso de prueba");
    const viewport = title.closest("ol");
    expect(viewport).not.toBeNull();
    expect(viewport!.className).toContain("z-[60]");
    expect(viewport!.className).toContain("fixed");
    expect(viewport!.className).not.toContain("relative");
  });
});

describe("R32-G2: desbloquear en demo debita 100 CMPX y lo confirma con toast", () => {
  it("Desbloquear (100 CMPX) debita el saldo demo y muestra el toast con la deducción", async () => {
    // Saldo canónico Single sin crédito de bienvenida: 1250.
    expect(getDemoWalletBalance("single").cmpx).toBe(1250);

    renderChat();
    await openRoom(/^Sofia$/);
    fireEvent.click(await screen.findByText("Galería"));
    await screen.findByText("Galería privada de Sofia");

    fireEvent.click(
      await screen.findByRole("button", { name: /Desbloquear \(100 CMPX\)/ }),
    );

    // La foto se desdifumina (el desbloqueo funcionó)...
    const toastTitle = await screen.findByText("Galería desbloqueada");
    expect(toastTitle).toBeInTheDocument();
    // ...Y el saldo refleja el cobro: 1250 → 1150.
    expect(getDemoWalletBalance("single").cmpx).toBe(1150);
    // RONDA 33 (parent): Radix renderiza el texto del toast DOS veces
    // (toast visible + región aria-live oculta) — un `findByText` global
    // es ambiguo y falla según el timing (flake en la corrida 2 del
    // parent y en 1 de 3 aisladas). Se busca DENTRO del toast visible,
    // mismo patrón que el test de guarda de este archivo.
    const toastItem = toastTitle.closest("li");
    expect(toastItem).not.toBeNull();
    await within(toastItem as HTMLElement).findByText(
      /Se descontaron 100 CMPX\. Saldo: 1150 CMPX/,
    );

    const img = document.querySelector(
      'img[alt="Foto privada 1"]',
    ) as HTMLImageElement | null;
    expect(img).not.toBeNull();
    expect(img!.className).not.toContain("blur-sm");
  });

  it("la solicitud de ver fotos dispara un toast (además de cambiar el botón)", async () => {
    renderChat();
    await openRoom(/^Sofia$/);

    fireEvent.click(
      await screen.findByRole("button", { name: /Solicitar ver fotos/ }),
    );

    // El botón cambia a la píldora de enviada (ya funcionaba) Y
    // ADEMÁS aparece el toast (antes no se disparaba ninguno):
    // píldora (span) + título del toast = dos nodos con el mismo
    // texto. findAllByText resolvería en cuanto aparece la píldora
    // (1 nodo) antes de que monte el toast: se espera con waitFor
    // a que haya ≥2.
    await waitFor(() => {
      expect(
        screen.getAllByText("Solicitud de fotos enviada").length,
      ).toBeGreaterThanOrEqual(2);
    });
  });
});

describe("R32-G2: guarda — la galería en sala pública sigue avisando", () => {
  it("en sala pública muestra el aviso honesto (visible por encima del modal)", async () => {
    renderChat();
    await openRoom(/Singles Lifestyle/, "public");
    fireEvent.click(await screen.findByText("Galería"));

    const toastTitle = await screen.findByText("Sin galería privada");
    expect(toastTitle).toBeInTheDocument();
    // RONDA 32 (verificación del padre): la descripción se busca
    // DENTRO del toast visible. Un `findByText` global es ambiguo:
    // Radix renderiza el mismo texto dos veces (toast visible +
    // región aria-live oculta) y la consulta tira "Found multiple
    // elements" según el momento — este test falló 1 de 2 corridas
    // completas por eso, no por el fix.
    const toastItem = toastTitle.closest("li");
    expect(toastItem).not.toBeNull();
    await waitFor(() => {
      expect(
        within(toastItem as HTMLElement).getByText(
          /Las salas públicas no tienen galería privada/,
        ),
      ).toBeInTheDocument();
    });
  });
});
