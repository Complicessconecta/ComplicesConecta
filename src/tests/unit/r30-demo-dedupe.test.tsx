// Ronda 30 (stream D) — dedupe DEMO en perfiles y wallet.
//
// Test dirigido 2026-11-28, ítem D FAIL: el chip del encabezado es
// correcto ("Demo User" / "Modo demostración") y "Wallet" /
// "Mintear NFT (0/4)" también, pero en los perfiles quedan textos
// DEMO que deben irse — el chip del encabezado es la ÚNICA marca:
//   - "Ciudad Demo" (ProfileCouple, objeto demo de pareja)
//   - "ID: CC-DEMO-001" (ProfileCouple, línea de ID del encabezado)
//   - "Usuario de demostración." (bios de los miembros, pareja +
//     EditProfileCouple DEMO_PARTNER_BIO)
//   - "Perfil de demostración. Regístrate para crear tu perfil real."
//     (couple_bio de pareja + bios de la vista pública /profile/[id])
//   - "Esta es una wallet demo con datos mock para familiarizarte con
//     el ecosistema." (DemoWallet, pie — también en Single)
//
// El ID "CC-DEMO-001" se conserva como DATO (profile_id): lo usan
// como fallback de userId las secciones de privacidad y la lectura
// de país (ProfileCouple 241/704/2419/2435). Lo que se quita es solo
// su RENDER en demo (la línea "ID: …" se oculta en demo; en real
// sigue mostrándose). La ciudad pasa a "Ciudad de México" y las bios
// a copy neutro sin la palabra demostración.
//
// Discriminación (verificada 2026-11-28: este archivo corrido contra
// el árbol r30 sin modificar, antes de implementar): 10 failed / 3
// passed de 13. Fallan los 3 de pareja en render, el de single en
// render (la frase de la wallet vive en el perfil vía DemoWallet
// real), los 2 de wallet y 4 de fuente (ProfileCouple,
// EditProfileCouple, ProfileDetail, DemoWallet). Pasan los 3 guardas
// (identidad demo pareja, ubicación/bio single, fuente ProfileSingle
// — el single no tenía equivalente). Tras el fix: 13/13.
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { vi, describe, beforeEach, test, expect } from "vitest";
import React from "react";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import ProfileCouple from "@/pages/profiles/couple/ProfileCouple";
import ProfileSingle from "@/pages/profiles/single/ProfileSingle";
import { ProfileLayout } from "@/layouts/ProfileLayout";
import { DemoWallet } from "@/components/wallet/DemoWallet";
import { useAuth } from "@/features/auth/useAuth";
import { useToast } from "@/hooks/useToast";

// DemoWallet REAL en este archivo (su frase del pie es parte del
// alcance): no se sustituye por stub como en r29.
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

// Misma sesión demo que r29-profile-contrast-demo.test.tsx.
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

const setupMocks = () => {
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
};

// Textos DEMO que no deben aparecer en ningún perfil ni en la wallet.
// Se comprueban como cadenas exactas (no /demo/i): el chip del
// encabezado "Demo User" / "Modo demostración" ES la marca permitida.
const FORBIDDEN_DEMO_STRINGS = [
  "Ciudad Demo",
  "CC-DEMO-001",
  "Usuario de demostración",
  "Perfil de demostración",
  "wallet demo",
  "datos mock",
];

const expectNoDemoStrings = () => {
  const body = document.body.textContent ?? "";
  for (const s of FORBIDDEN_DEMO_STRINGS) {
    expect(body).not.toContain(s);
  }
};

function readSrc(rel: string): string {
  return readFileSync(
    path.join(
      path.dirname(fileURLToPath(import.meta.url)),
      "..",
      "..",
      rel,
    ),
    "utf-8",
  );
}

/** Quita comentarios JS/JSX (mismo patrón que r29-investment-sweep):
 *  en DemoWallet vive un comentario "aviso de la wallet demo" (r16)
 *  que no es copy visible y no debe contar. */
function stripComments(src: string): string {
  return src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|\s)\/\/.*$/gm, "$1");
}

describe("r30 dedupe DEMO: perfil de pareja", () => {
  beforeEach(() => {
    setupMocks();
    vi.mocked(useAuth).mockReturnValue(
      coupleAuth() as unknown as ReturnType<typeof useAuth>,
    );
    seedCoupleDemoSession();
  });

  test("sin textos DEMO: solo queda el chip del encabezado", async () => {
    renderCoupleScreen();
    await waitFor(
      () => expect(screen.getAllByText("Carmen & Roberto").length).toBeGreaterThan(0),
      { timeout: 5000 },
    );

    // La única marca permitida: el chip del encabezado.
    expect(screen.getByText(/Demo User/)).toBeTruthy();
    expect(screen.getByText("Modo demostración")).toBeTruthy();
    expectNoDemoStrings();
  });

  test("la ciudad demo es ahora una ciudad real", async () => {
    renderCoupleScreen();
    await waitFor(
      () => expect(screen.getAllByText("Carmen & Roberto").length).toBeGreaterThan(0),
      { timeout: 5000 },
    );
    expect(screen.getByText("Ciudad de México")).toBeTruthy();
  });

  test("las bios son neutras, sin 'demostración'", async () => {
    renderCoupleScreen();
    await waitFor(
      () => expect(screen.getAllByText("Carmen & Roberto").length).toBeGreaterThan(0),
      { timeout: 5000 },
    );
    expect(
      screen.getByText(
        "Una pareja aventurera que busca nuevas experiencias y conexiones auténticas.",
      ),
    ).toBeTruthy();
    expect(
      screen.getAllByText(
        "Me encantan los viajes, la buena comida y conocer gente nueva.",
      ).length,
    ).toBeGreaterThan(0);
  });

  test("la identidad demo sigue cargando con sus datos", async () => {
    renderCoupleScreen();
    await waitFor(
      () => expect(screen.getAllByText("Carmen & Roberto").length).toBeGreaterThan(0),
      { timeout: 5000 },
    );
    expect(screen.getByText("@pareja_demo")).toBeTruthy();
    expect(screen.getByText("Sobre nosotros")).toBeTruthy();
  });
});

describe("r30 dedupe DEMO: perfil single", () => {
  beforeEach(() => {
    setupMocks();
    vi.mocked(useAuth).mockReturnValue(
      singleAuth() as unknown as ReturnType<typeof useAuth>,
    );
    seedSingleDemoSession();
  });

  test("sin textos DEMO: solo queda el chip del encabezado", async () => {
    renderSingleScreen();
    await waitFor(
      () => expect(screen.getAllByText("Sofía").length).toBeGreaterThan(0),
      { timeout: 5000 },
    );

    expect(screen.getByText(/Demo User/)).toBeTruthy();
    expect(screen.getByText("Modo demostración")).toBeTruthy();
    expectNoDemoStrings();
  });

  test("la ubicación single es real (CDMX, México) y la bio es neutra", async () => {
    renderSingleScreen();
    await waitFor(
      () => expect(screen.getAllByText("Sofía").length).toBeGreaterThan(0),
      { timeout: 5000 },
    );
    expect(screen.getByText("CDMX, México")).toBeTruthy();
    expect(screen.getByText("Hola, soy Sofía.")).toBeTruthy();
  });
});

describe("r30 dedupe DEMO: wallet (DemoWallet real)", () => {
  beforeEach(() => {
    setupMocks();
  });

  test("single: sin 'wallet demo' ni 'datos mock', con línea neutra", () => {
    render(<DemoWallet userId="wallet-r30-single" accountType="single" />);
    expect(screen.queryByText(/wallet demo/i)).toBeNull();
    expect(screen.queryByText(/datos mock/i)).toBeNull();
    expect(
      screen.getByText("Explora tu wallet y familiarízate con el ecosistema."),
    ).toBeTruthy();
    expect(
      screen.getByText(/podrás conectar tu wallet real de MetaMask/),
    ).toBeTruthy();
  });

  test("couple: sin 'wallet demo' ni 'datos mock', con línea neutra", () => {
    render(<DemoWallet userId="wallet-r30-couple" accountType="couple" />);
    expect(screen.queryByText(/wallet demo/i)).toBeNull();
    expect(screen.queryByText(/datos mock/i)).toBeNull();
    expect(
      screen.getByText("Explora tu wallet y familiarízate con el ecosistema."),
    ).toBeTruthy();
  });
});

describe("r30 dedupe DEMO: fuente (sin comentarios)", () => {
  test("ProfileCouple: sin ciudad/bios DEMO; el ID queda solo como dato", () => {
    const src = stripComments(
      readSrc("pages/profiles/couple/ProfileCouple.tsx"),
    );
    expect(src).not.toContain("Ciudad Demo");
    expect(src).not.toContain("Usuario de demostración");
    expect(src).not.toContain("Perfil de demostración");
    // El ID se conserva como clave de datos (fallback de userId en
    // privacidad / país); lo que se quita es su render en demo.
    expect(src).toContain('profile_id: "CC-DEMO-001"');
    expect(src).not.toContain('"ID: CC-DEMO-001"');
  });

  test("EditProfileCouple: sin bio DEMO de respaldo", () => {
    const src = stripComments(
      readSrc("pages/profiles/couple/EditProfileCouple.tsx"),
    );
    expect(src).not.toContain("Usuario de demostración");
  });

  test("ProfileDetail (vista pública /profile/[id]): sin bio DEMO", () => {
    const src = stripComments(
      readSrc("pages/profiles/shared/ProfileDetail.tsx"),
    );
    expect(src).not.toContain("Perfil de demostración");
    expect(src).not.toContain("Usuario de demostración");
  });

  test("DemoWallet: sin frase de wallet demo / datos mock", () => {
    const src = stripComments(readSrc("components/wallet/DemoWallet.tsx"));
    expect(src).not.toMatch(/wallet demo/i);
    expect(src).not.toMatch(/datos mock/i);
    expect(src).toContain(
      "Explora tu wallet y familiarízate con el ecosistema.",
    );
  });

  test("ProfileSingle: sin equivalente de ciudad/bio DEMO", () => {
    const src = stripComments(
      readSrc("pages/profiles/single/ProfileSingle.tsx"),
    );
    expect(src).not.toContain("Ciudad Demo");
    expect(src).not.toContain("Usuario de demostración");
    expect(src).not.toContain("Perfil de demostración");
  });
});
