// Ronda 29 (stream C, bloques C + D): contraste de perfil + una sola
// marca DEMO por pantalla.
//
// Discriminación: estos tests deben FALLAR en el árbol r28 y PASAR en
// r29. Se comprueba revirtiendo temporalmente el cambio (comentar la
// integración, correr, restaurar) — nunca con git checkout/stash.
//
// Alcance: solo archivos del stream C. <DemoWallet> (Stream A) se
// sustituye por un stub: sus "Wallet Demo / DEMO MODE / Mintear NFT
// Demo / Conectar Wallet Demo" NO se cuentan aquí. La única marca DEMO
// que queda en la pantalla real es la barra del encabezado
// (ProfileLayout: "Demo User ID: …" + "Modo demostración"), que se
// verifica presente; todo lo demás (botón grande DEMO, chips DEMO junto
// al nombre, badges DEMO de "Sobre nosotros/mí", "Suscripción" y
// "Blockchain & NFTs", "Válido hasta: Demo") debe haber desaparecido.
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { vi, describe, beforeEach, test, expect } from "vitest";
import React from "react";
import ProfileCouple from "@/pages/profiles/couple/ProfileCouple";
import ProfileSingle from "@/pages/profiles/single/ProfileSingle";
import { ProfileLayout } from "@/layouts/ProfileLayout";
import { PinSettings } from "@/components/settings/PinSettings";
import { CoupleAboutSection } from "@/components/profiles/couple/CoupleAboutSection";
import { SingleAboutSection } from "@/components/profiles/single/SingleAboutSection";
import { CoupleSubscriptionCard } from "@/components/profiles/couple/CoupleSubscriptionCard";
import { SingleSubscriptionCard } from "@/components/profiles/single/SingleSubscriptionCard";
import { useAuth } from "@/features/auth/useAuth";
import { useToast } from "@/hooks/useToast";

// DemoWallet es del Stream A: fuera de alcance, se sustituye por un stub
// para que sus marcas DEMO no contaminen el conteo de esta pantalla.
vi.mock("@/components/wallet/DemoWallet", () => ({
  DemoWallet: () => <div data-testid="demo-wallet-stub" />,
}));

vi.mock("@/components/ui/vanish-search-input", () => ({
  VanishSearchInput: () => (
    <div data-testid="vanish-search-input">Search Input</div>
  ),
}));

vi.mock("@/components/modals/animated-modal", () => ({
  Modal: ({ isOpen, children }: any) => (isOpen ? <>{children}</> : null),
  ModalBody: ({ children }: any) => <>{children}</>,
  ModalContent: ({ children }: any) => <>{children}</>,
  ModalFooter: ({ children }: any) => <>{children}</>,
  ModalTrigger: ({ children }: any) => <>{children}</>,
}));

vi.mock("@/features/profile/useProfileScore", () => ({
  useProfileScore: () => ({
    score: 95,
    label: "Excelente",
    color: "text-green-500",
    icon: "🏆",
  }),
}));

vi.mock("sonner", () => ({
  toast: {
    info: vi.fn(),
    error: vi.fn(),
    success: vi.fn(),
  },
}));

vi.mock("@/features/auth/useAuth", () => ({
  useAuth: vi.fn(),
}));

vi.mock("@/hooks/useToast", () => ({
  useToast: vi.fn(),
}));

const COUPLE_USER_ID = "48bb1f12-ff99-4ff9-a900-0000ff99c6cb";
const SINGLE_USER_ID = "609dcb3b-23f7-423f-a700-00023f74b708";

const coupleAuth = () => ({
  user: { id: COUPLE_USER_ID, email: "pareja@demo.com" },
  profile: {
    id: "demo-couple-456",
    profile_id: "CC-DEMO-001",
    profile_type: "couple",
    email: "pareja@demo.com",
    is_demo: true,
  },
  isAuthenticated: () => true,
  loading: false,
  login: vi.fn(),
  logout: vi.fn(),
  register: vi.fn(),
  updateProfile: vi.fn(),
  resetPassword: vi.fn(),
  verifyEmail: vi.fn(),
  checkAuth: vi.fn(() => true),
  deleteAccount: vi.fn(),
  error: null,
  getProfileType: () => "couple",
  isDemoMode: () => true,
  isDemo: () => true,
  isAdmin: () => false,
  signOut: vi.fn(),
});

const singleAuth = () => ({
  user: { id: SINGLE_USER_ID, email: "sofia@demo.com" },
  profile: {
    id: SINGLE_USER_ID,
    user_id: SINGLE_USER_ID,
    is_demo: true,
    profile_type: "single",
    first_name: "Sofía",
    display_name: "Sofía",
    age: 28,
    bio: "Hola, soy Sofía.",
    gender: "female",
    is_verified: true,
    is_premium: false,
    is_online: false,
    avatar_url: "",
  },
  isAuthenticated: () => true,
  loading: false,
  login: vi.fn(),
  logout: vi.fn(),
  register: vi.fn(),
  updateProfile: vi.fn(),
  resetPassword: vi.fn(),
  verifyEmail: vi.fn(),
  checkAuth: vi.fn(() => true),
  deleteAccount: vi.fn(),
  error: null,
  getProfileType: () => "single",
  isDemoMode: () => true,
  isDemo: () => true,
  isAdmin: () => false,
  signOut: vi.fn(),
});

const seedCoupleDemoSession = () => {
  localStorage.setItem("demo_authenticated", "true");
  localStorage.setItem(
    "demo_user",
    JSON.stringify({
      id: COUPLE_USER_ID,
      name: "Carmen & Roberto",
      profile_type: "couple",
      email: "pareja@demo.com",
    }),
  );
};

const seedSingleDemoSession = () => {
  localStorage.setItem("demo_authenticated", "true");
  localStorage.setItem(
    "demo_user",
    JSON.stringify({
      id: SINGLE_USER_ID,
      name: "Sofía",
      profile_type: "single",
      email: "sofia@demo.com",
      age: 28,
    }),
  );
};

const renderCoupleScreen = () =>
  render(
    <MemoryRouter initialEntries={["/profile-couple"]}>
      <Routes>
        <Route element={<ProfileLayout />}>
          <Route path="/profile-couple" element={<ProfileCouple />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );

const renderSingleScreen = () =>
  render(
    <MemoryRouter initialEntries={["/profile-single"]}>
      <Routes>
        <Route element={<ProfileLayout />}>
          <Route path="/profile-single" element={<ProfileSingle />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );

// Botón de la fila de iconos que contiene un icono lucide dado: el
// primero en orden de documento es el de la fila (la fila se renderiza
// antes que los botones de acción / suscripción que reutilizan el icono).
const findIconRowButton = (container: HTMLElement, iconClass: string) => {
  const buttons = [...container.querySelectorAll("button")].filter((b) =>
    b.querySelector(`svg.${iconClass}`),
  );
  return buttons[0] ?? null;
};

describe("r29 perfil pareja: contraste + una sola marca DEMO", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    global.ResizeObserver = vi.fn().mockImplementation(() => ({
      observe: vi.fn(),
      unobserve: vi.fn(),
      disconnect: vi.fn(),
    })) as unknown as typeof ResizeObserver;
    vi.mocked(useToast).mockReturnValue({
      toast: vi.fn(),
      toasts: [],
      dismiss: vi.fn(),
    } as unknown as ReturnType<typeof useToast>);
    vi.mocked(useAuth).mockReturnValue(
      coupleAuth() as unknown as ReturnType<typeof useAuth>,
    );
    seedCoupleDemoSession();
  });

  test("fila de iconos: engranaje y corona tienen fondo de contraste", async () => {
    const { container } = renderCoupleScreen();
    await waitFor(
      () =>
        expect(screen.getAllByText("Carmen & Roberto").length).toBeGreaterThan(
          0,
        ),
      { timeout: 5000 },
    );

    // R28: los botones 3.º (engranaje) y 4.º (corona) solo tenían
    // hover:bg — en oscuro heredan el fondo casi blanco de la variante
    // default del Button y el icono blanco se pierde (cuadros blancos
    // vacíos de la captura 433075_27_a1bx). R29: mismo fondo explícito
    // que los dos primeros botones.
    const gearButton = findIconRowButton(container, "lucide-settings");
    const crownButton = findIconRowButton(container, "lucide-crown");
    expect(gearButton).not.toBeNull();
    expect(crownButton).not.toBeNull();
    for (const button of [gearButton, crownButton]) {
      expect(button?.className).toMatch(/bg-slate-900\/5/);
      expect(button?.className).toMatch(/dark:bg-white\/10/);
    }
  });

  test("una sola marca DEMO: queda solo la barra del encabezado", async () => {
    renderCoupleScreen();
    await waitFor(
      () =>
        expect(screen.getAllByText("Carmen & Roberto").length).toBeGreaterThan(
          0,
        ),
      { timeout: 5000 },
    );

    // La única marca que queda: el chip del encabezado (ProfileLayout).
    expect(screen.getByText(/Demo User/)).toBeTruthy();
    expect(screen.getByText("Modo demostración")).toBeTruthy();
    // Ronda 30 (stream D): la línea "ID: CC-DEMO-001" ya no se
    // renderiza en demo (el dato se conserva como clave); el chip del
    // encabezado es la única marca.
    expect(screen.queryByText("ID: CC-DEMO-001")).toBeNull();
    // Ninguna otra etiqueta DEMO en mayúsculas en toda la pantalla:
    // ni el botón grande (ahora "Cuenta"), ni badges de "Sobre
    // nosotros", "Suscripción" o "Blockchain & NFTs de Pareja".
    expect(screen.queryByText("DEMO")).toBeNull();
    expect(screen.queryByText(/^Demo$/)).toBeNull();
    // El botón grande abre el menú de cuenta: dice lo que hace.
    expect(screen.getAllByText("Cuenta").length).toBeGreaterThan(0);
    expect(screen.getByText("Sobre nosotros")).toBeTruthy();
    expect(screen.getByText("Suscripción")).toBeTruthy();
    expect(screen.getByText("Blockchain & NFTs de Pareja")).toBeTruthy();
    expect(screen.getByText("Sin fecha registrada")).toBeTruthy();
  });

  test("sin APY ni 'Token de inversión' en el perfil de pareja", async () => {
    renderCoupleScreen();
    await waitFor(
      () =>
        expect(screen.getAllByText("Carmen & Roberto").length).toBeGreaterThan(
          0,
        ),
      { timeout: 5000 },
    );
    expect(screen.queryByText(/APY/)).toBeNull();
    expect(screen.queryByText(/Token de inversión/)).toBeNull();
  });
});

describe("r29 perfil single: una sola marca DEMO", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    global.ResizeObserver = vi.fn().mockImplementation(() => ({
      observe: vi.fn(),
      unobserve: vi.fn(),
      disconnect: vi.fn(),
    })) as unknown as typeof ResizeObserver;
    vi.mocked(useToast).mockReturnValue({
      toast: vi.fn(),
      toasts: [],
      dismiss: vi.fn(),
    } as unknown as ReturnType<typeof useToast>);
    vi.mocked(useAuth).mockReturnValue(
      singleAuth() as unknown as ReturnType<typeof useAuth>,
    );
    seedSingleDemoSession();
  });

  test("una sola marca DEMO: queda solo la barra del encabezado", async () => {
    renderSingleScreen();
    await waitFor(
      () => expect(screen.getAllByText("Sofía").length).toBeGreaterThan(0),
      { timeout: 5000 },
    );

    expect(screen.getByText(/Demo User/)).toBeTruthy();
    expect(screen.getByText("Modo demostración")).toBeTruthy();
    // Ni el botón grande, ni el chip junto al nombre, ni los badges
    // de "Sobre mí", "Suscripción" o "Blockchain & NFTs".
    expect(screen.queryByText("DEMO")).toBeNull();
    expect(screen.queryByText(/^Demo$/)).toBeNull();
    expect(screen.getAllByText("Cuenta").length).toBeGreaterThan(0);
    expect(screen.getByText("Sobre mí")).toBeTruthy();
    expect(screen.getByText("Suscripción")).toBeTruthy();
    expect(screen.getByText("Blockchain & NFTs")).toBeTruthy();
    expect(screen.getByText("Sin fecha registrada")).toBeTruthy();
  });

  test("sin APY ni 'Token de inversión' en el perfil single", async () => {
    renderSingleScreen();
    await waitFor(
      () => expect(screen.getAllByText("Sofía").length).toBeGreaterThan(0),
      { timeout: 5000 },
    );
    expect(screen.queryByText(/APY/)).toBeNull();
    expect(screen.queryByText(/Token de inversión/)).toBeNull();
  });
});

describe("r29 subcomponentes de perfil: sin badges DEMO", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.mocked(useToast).mockReturnValue({
      toast: vi.fn(),
      toasts: [],
      dismiss: vi.fn(),
    } as unknown as ReturnType<typeof useToast>);
  });

  test("CoupleAboutSection: 'Sobre nosotros' sin badge DEMO", () => {
    // El prop isDemoMode existía en r28 (con él se pintaba el badge) y
    // se eliminó en r29: se pasa por spread con cast para que el test
    // discrimine (falla en r28, pasa en r29) sin romper el tipado r29.
    render(
      <CoupleAboutSection
        members={[
          {
            name: "Carmen",
            age: 25,
            gender: "female",
            avatarGradient: "from-pink-400 to-purple-600",
            details: { height: "165 cm" },
          },
          {
            name: "Roberto",
            age: 28,
            gender: "male",
            avatarGradient: "from-blue-400 to-purple-600",
            details: { height: "180 cm" },
          },
        ]}
        {...({ isDemoMode: true } as Record<string, unknown>)}
      />,
    );
    expect(screen.getByText("Sobre nosotros")).toBeTruthy();
    expect(screen.queryByText("DEMO")).toBeNull();
  });

  test("SingleAboutSection: 'Sobre mí' sin badge DEMO", () => {
    // Igual que CoupleAboutSection: isDemoMode existía en r28 y se
    // eliminó en r29; el spread con cast hace discriminar el test.
    render(
      <SingleAboutSection
        member={{
          name: "Sofía",
          age: 28,
          gender: "female",
          avatarGradient: "from-pink-400 to-purple-600",
          details: { height: "168 cm" },
        }}
        {...({ isDemoMode: true } as Record<string, unknown>)}
      />,
    );
    expect(screen.getByText("Sobre mí")).toBeTruthy();
    expect(screen.queryByText("DEMO")).toBeNull();
  });

  test("CoupleSubscriptionCard: sin badge DEMO ni 'Válido hasta: Demo'", () => {
    render(
      <CoupleSubscriptionCard
        isPremium={false}
        isDemoMode
        isOwnProfile
        cmpx="2000"
        gtk="1500"
        nftCount={2}
        onManage={() => {}}
      />,
    );
    expect(screen.getByText("Suscripción")).toBeTruthy();
    expect(screen.queryByText("DEMO")).toBeNull();
    expect(screen.queryByText(/^Demo$/)).toBeNull();
    expect(screen.getByText("Sin fecha registrada")).toBeTruthy();
  });

  test("SingleSubscriptionCard: sin badge DEMO ni 'Válido hasta: Demo'", () => {
    render(
      <SingleSubscriptionCard
        isPremium={false}
        isDemoMode
        isOwnProfile
        cmpx="1250"
        gtk="850"
        nftCount={4}
        onManage={() => {}}
      />,
    );
    expect(screen.getByText("Suscripción")).toBeTruthy();
    expect(screen.queryByText("DEMO")).toBeNull();
    expect(screen.queryByText(/^Demo$/)).toBeNull();
    expect(screen.getByText("Sin fecha registrada")).toBeTruthy();
  });
});

describe("r29 formulario PIN: botón Cancelar legible", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.mocked(useToast).mockReturnValue({
      toast: vi.fn(),
      toasts: [],
      dismiss: vi.fn(),
    } as unknown as ReturnType<typeof useToast>);
  });

  test("Cancelar tiene texto oscuro explícito sobre la tarjeta clara", () => {
    render(<PinSettings />);
    fireEvent.click(screen.getByText("Configurar PIN"));
    const cancelButton = screen.getByText("Cancelar").closest("button");
    expect(cancelButton).not.toBeNull();
    // R28: variante ghost sin color de texto — heredaba el blanco del
    // tema oscuro sobre la tarjeta bg-gray-50 (clara en ambos temas).
    // R29: texto oscuro explícito en ambos temas.
    expect(cancelButton?.className).toMatch(/text-gray-700/);
    expect(cancelButton?.className).not.toMatch(/(^|\s)text-white(\s|$)/);
  });
});
