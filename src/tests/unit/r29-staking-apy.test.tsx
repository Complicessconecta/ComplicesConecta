/**
 * RONDA 29 (bloque B) — Staking a "próximamente", barrido de
 * rendimiento, % NFT y asistente con cifra real.
 *
 * Ítem 13 del test dirigido de la ronda 28 (PR #90, FAIL parcial):
 * (1) el staking CMPX seguía ACTIVO prometiendo rendimiento
 * ("Guardas tus CMPX por 30 días y recibes +10%... 100 CMPX →
 * 110 CMPX", "Tus Stakings: 500 CMPX, 28 días restantes, Activo",
 * botones "Hacer Staking"); (2) un tercer APY ("GTK Staking 35%")
 * vive en DemoWallet.tsx — archivo del Stream A, NO se toca aquí,
 * se reporta; (3) los % de las tarjetas NFT cambiaban en cada carga
 * (+7% a +23%): la fuente es `Math.random()` en DemoWallet.tsx:570
 * (Stream A, se reporta con fix propuesto); en /tokens las tarjetas
 * no muestran % de rendimiento; (4) el asistente respondía al saldo
 * con una evasiva genérica sin cifra.
 *
 * DISCRIMINACIÓN: estos tests FALLAN en el árbol r28 (botones
 * "Hacer Staking" presentes, "100 CMPX → 110 CMPX" presente,
 * "APY" presente en /tokens, asistente con "balance combinado" sin
 * cifra) y PASAN en r29. Verificado revirtiendo temporalmente el
 * cambio (sin git checkout/stash).
 *
 * Cubre: (B1) sin staking activo visible ni botones que creen
 * stakings con retorno; (B2) cero "APY" en /tokens (render y
 * fuente); (B3) % NFT ausentes/deterministas en /tokens;
 * (B4) asistente responde el saldo con la cifra real; (B5) barrido
 * de referencias a inversión en /tokens.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import path from "node:path";
import Tokens from "@/pages/Tokens";
import { TokenAiChat } from "@/components/tokens/TokenAiChat";
import { StakingModal } from "@/components/tokens/StakingModal";
import { StakingSoonModal } from "@/components/tokens/StakingSoonModal";

vi.mock("@/lib/logger", () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
  },
}));

vi.mock("@/features/auth/useAuth", () => ({
  useAuth: () => ({
    isAuthenticated: () => true,
    user: { id: "user-1" },
    shouldUseRealSupabase: () => false,
    profile: null,
  }),
}));

vi.mock("@/hooks/useToast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

// El mock del hook SIEMBRA el staking demo de la ronda 28 (registro
// activo de 500 con 12.5% y 28 días restantes, 30% del saldo "en
// staking"): el test demuestra que /tokens YA NO LO MUESTRA aunque
// el hook lo siga devolviendo.
const { startStakingMock, completeStakingMock } = vi.hoisted(() => ({
  startStakingMock: vi.fn(async () => true),
  completeStakingMock: vi.fn(async () => true),
}));
vi.mock("@/hooks/useTokens", () => ({
  useTokens: () => ({
    balance: {
      cmpxBalance: 1300,
      gtkBalance: 850,
      cmpxStaked: 390,
      gtkStaked: 170,
      cmpxAvailable: 910,
      gtkAvailable: 680,
      monthlyEarned: 65,
      monthlyLimit: 1000,
      monthlyRemaining: 935,
      referralCode: "DEMO2026",
      totalReferrals: 5,
    },
    transactions: [],
    stakingRecords: [
      {
        id: "demo-stake-1",
        user_id: "user-1",
        token_type: "gtk",
        amount: 500,
        start_date: new Date(Date.now() - 604800000).toISOString(),
        end_date: new Date(Date.now() + 2419200000).toISOString(),
        apy: 12.5,
        status: "active",
        created_at: new Date(Date.now() - 604800000).toISOString(),
      },
    ],
    pendingRewards: [],
    loading: false,
    error: null,
    claimWorldIdReward: async () => true,
    startStaking: startStakingMock,
    completeStaking: completeStakingMock,
    refreshTokens: vi.fn(),
    hasActiveStaking: true,
    hasPendingRewards: false,
    isWorldIdEligible: false,
    isAnonymousWalletBlocked: false,
  }),
}));

vi.mock("@/services/payments/NFTService", () => ({
  nftService: { getUserNFTs: async () => [] },
  DEFAULT_DEMO_NFTS: [
    {
      id: "nft-1",
      name: "Cómplice Legendario",
      rarity: "legendary",
      image: "/assets/nfts/imagen4.gif",
      value: 5000,
      is_couple: false,
    },
    {
      id: "nft-2",
      name: "Cómplice Épico",
      rarity: "epic",
      image: "/assets/nfts/imagen3.jpg",
      value: 2000,
      is_couple: true,
    },
    {
      id: "nft-3",
      name: "Cómplice Raro",
      rarity: "rare",
      image: "/assets/nfts/imagen1.jpg",
      value: 750,
      is_couple: false,
    },
    {
      id: "nft-4",
      name: "Cómplice Común",
      rarity: "common",
      image: "/assets/nfts/imagen2.jpg",
      value: 100,
      is_couple: true,
    },
  ],
}));

vi.mock("@/services/payments/WalletService", () => ({
  walletService: { getWalletByUserId: async () => null },
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: null,
}));

const renderTokens = () =>
  render(
    <MemoryRouter>
      <Tokens />
    </MemoryRouter>,
  );

const readSrc = (rel: string) =>
  readFileSync(path.resolve(__dirname, rel), "utf-8");

// Código sin comentarios: las aserciones estáticas verifican lo que
// se EJECUTA/renderiza, no las notas que explican qué se quitó.
const stripComments = (src: string) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|\s)\/\/.*$/gm, "$1");

const MY_FILES = [
  "../../pages/Tokens.tsx",
  "../../components/tokens/TokenAiChat.tsx",
  "../../components/tokens/TokenDashboard.tsx",
  "../../components/tokens/StakingModal.tsx",
  "../../components/tokens/StakingSoonModal.tsx",
];

describe("R29-B: staking a próximamente, sin rendimiento prometido", () => {
  beforeEach(() => {
    localStorage.clear();
    startStakingMock.mockClear();
    completeStakingMock.mockClear();
  });

  it("B1: /tokens sin botones que creen staking ni staking activo visible", () => {
    renderTokens();

    expect(screen.queryByText("Hacer Staking")).not.toBeInTheDocument();
    expect(screen.queryByText(/Iniciar Staking/)).not.toBeInTheDocument();
    expect(screen.queryByText("Tus Stakings:")).not.toBeInTheDocument();
    expect(
      screen.queryByText("🔒 Staking (Alcancía Especial)"),
    ).not.toBeInTheDocument();
    // El registro demo (500, activo, 28 días) lo sigue devolviendo
    // el hook, pero /tokens ya no lo muestra.
    expect(screen.queryByText("500 CMPX")).not.toBeInTheDocument();
    expect(screen.queryByText(/28 días restantes/)).not.toBeInTheDocument();
    expect(screen.queryByText(/en staking/i)).not.toBeInTheDocument();
    expect(startStakingMock).not.toHaveBeenCalled();
    expect(completeStakingMock).not.toHaveBeenCalled();
  });

  it("B1: sin promesa de rendimiento — ni ejemplo 100 → 110 ni +10%", () => {
    renderTokens();

    expect(
      screen.queryByText(/100 CMPX → 110 CMPX/),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/110 CMPX/)).not.toBeInTheDocument();
    expect(screen.queryByText(/\+10%/)).not.toBeInTheDocument();
    expect(
      screen.queryByText(/recibes \+10% de recompensa/),
    ).not.toBeInTheDocument();
    // El saldo completo figura disponible: nada bloqueado.
    expect(
      screen.getByText("1300 disponibles para usar en la app"),
    ).toBeInTheDocument();
  });

  it("B1: el staking queda en próximamente (botón informativo + nota GTK)", async () => {
    renderTokens();

    expect(
      screen.getAllByText("Staking · Próximamente").length,
    ).toBeGreaterThanOrEqual(1);
    expect(
      screen.getByText(/hoy no hay ningún rendimiento vigente/),
    ).toBeInTheDocument();

    // El botón abre el modal INFORMATIVO (sin creación de staking).
    fireEvent.click(
      screen.getByRole("button", { name: /Staking · Próximamente/ }),
    );
    await waitFor(() =>
      expect(screen.getByText("Entendido")).toBeInTheDocument(),
    );
    expect(screen.queryByText(/Iniciar Staking/)).not.toBeInTheDocument();
  });

  it("B2: cero APY en /tokens — ni en render ni en fuente", () => {
    const { container } = renderTokens();

    expect(container.textContent).not.toMatch(/APY/);
    for (const file of MY_FILES) {
      expect(readSrc(file)).not.toMatch(/APY/);
    }
  });

  it("B2 (estático): StakingModal ya no calcula recompensas ni crea stakings", () => {
    const modal = readSrc("../../components/tokens/StakingModal.tsx");
    const soon = readSrc("../../components/tokens/StakingSoonModal.tsx");

    expect(modal).not.toContain("startStaking");
    expect(modal).not.toContain("rewardAmount");
    expect(modal).not.toContain("totalReturn");
    expect(soon).not.toContain("startStaking");
    expect(soon).not.toContain("rewardAmount");
    expect(soon).toContain("StakingSoonModal");
    // El original solo delega en el archivo extraído (regla r29).
    expect(modal).toContain("StakingSoonModal");
  });

  it("B3: tarjetas NFT de /tokens sin % de rendimiento aleatorio", () => {
    const { container } = renderTokens();

    // Ningún "+N%" que parezca rendimiento en toda la página.
    expect(container.textContent).not.toMatch(/\+\d+%/);
    // Las tarjetas muestran valor fijo en CMPX y rareza, no %.
    expect(screen.getByText("Cómplice Legendario")).toBeInTheDocument();
    expect(screen.getByText("5000 CMPX")).toBeInTheDocument();
    // Sin Math.random en el dashboard: nada que cambie por carga.
    expect(
      readSrc("../../components/tokens/TokenDashboard.tsx"),
    ).not.toContain("Math.random");
  });

  it("B5: barrido de inversión — sin proyecciones ni sección de inversores", () => {
    const { container } = renderTokens();

    expect(
      screen.queryByText("Ventajas para Inversores"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("Modelo de Ingresos Proyectado"),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("$700,000")).not.toBeInTheDocument();
    expect(screen.queryByText("$2,900,000")).not.toBeInTheDocument();
    expect(screen.queryByText("$7,500,000")).not.toBeInTheDocument();
    expect(
      screen.queryByText("La Inversión con Futuro Blockchain"),
    ).not.toBeInTheDocument();
    expect(container.textContent).not.toMatch(/inversión/i);
    expect(container.textContent).not.toMatch(/Inversores/);
  });

  it("B4: el asistente responde el saldo CON la cifra real (props)", async () => {
    render(
      <MemoryRouter>
        <TokenAiChat cmpxBalance={1300} gtkBalance={850} />
      </MemoryRouter>,
    );
    const input = screen.getByLabelText("Pregunta al asistente de tokens");

    fireEvent.change(input, { target: { value: "¿cuál es mi saldo?" } });
    fireEvent.submit(input.closest("form")!);

    await waitFor(
      () =>
        expect(screen.getByText(/1,300 CMPX/)).toBeInTheDocument(),
      { timeout: 4000 },
    );
    expect(screen.getByText(/850 GTK/)).toBeInTheDocument();
    expect(
      screen.queryByText(/balance combinado/),
    ).not.toBeInTheDocument();
  });

  it("B4: sin saldo disponible, el asistente lo dice honestamente (no evade)", async () => {
    render(
      <MemoryRouter>
        <TokenAiChat />
      </MemoryRouter>,
    );
    const input = screen.getByLabelText("Pregunta al asistente de tokens");

    fireEvent.change(input, { target: { value: "saldo" } });
    fireEvent.submit(input.closest("form")!);

    await waitFor(
      () =>
        expect(
          screen.getByText(/No puedo leer tu saldo/),
        ).toBeInTheDocument(),
      { timeout: 4000 },
    );
    expect(
      screen.queryByText(/balance combinado/),
    ).not.toBeInTheDocument();
  });

  it("B4 (página completa): en /tokens el asistente da la cifra del dashboard", async () => {
    renderTokens();
    const input = screen.getByLabelText("Pregunta al asistente de tokens");

    fireEvent.change(input, { target: { value: "saldo" } });
    fireEvent.submit(input.closest("form")!);

    await waitFor(
      () =>
        expect(screen.getByText(/1,300 CMPX/)).toBeInTheDocument(),
      { timeout: 4000 },
    );
    expect(screen.getByText(/850 GTK/)).toBeInTheDocument();
  });

  it("B1: el modal de staking es solo informativo (directo y vía wrapper)", () => {
    const { rerender } = render(
      <MemoryRouter>
        <StakingSoonModal isOpen onClose={() => {}} />
      </MemoryRouter>,
    );

    expect(
      screen.getByText("🔒 Staking · Próximamente"),
    ).toBeInTheDocument();
    expect(screen.getByText("Entendido")).toBeInTheDocument();
    expect(screen.queryByText(/Iniciar Staking/)).not.toBeInTheDocument();
    expect(screen.queryByText(/110 CMPX/)).not.toBeInTheDocument();
    expect(screen.queryByText(/APY/)).not.toBeInTheDocument();

    rerender(
      <MemoryRouter>
        <StakingModal isOpen onClose={() => {}} />
      </MemoryRouter>,
    );
    expect(
      screen.getByText("🔒 Staking · Próximamente"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Iniciar Staking/)).not.toBeInTheDocument();
  });

  it("B1 (estático): TokenDashboard ya no renderiza registros de staking", () => {
    const src = stripComments(
      readSrc("../../components/tokens/TokenDashboard.tsx"),
    );

    expect(src).not.toContain("stakingRecords");
    expect(src).not.toContain("startStaking");
    expect(src).not.toContain("completeStaking");
    expect(src).not.toContain("hasActiveStaking");
    expect(src).not.toContain("Tus Stakings");
    expect(src).not.toContain("Iniciar Staking");
    // El asistente recibe el saldo real.
    expect(src).toContain(
      "<TokenAiChat cmpxBalance={totalCMPX} gtkBalance={balance.gtkBalance} />",
    );
  });

  it("B1 (estático, cierre): DemoWallet ya no muestra staking activo con rewards", () => {
    // Cierre de la ronda 29: el Stream A quitó el badge "35% APY" y
    // el % aleatorio de las tarjetas NFT, pero la tarjeta "Staking
    // Activo" (GTK bloqueado, "Rewards acumulados", liberación Ene
    // 2027, botón "Ver en PolygonScan") seguía viva en el perfil.
    // Este test FALLA en el árbol del coordinador (tarjeta presente)
    // y PASA tras el fix de cierre.
    const src = stripComments(
      readSrc("../../components/wallet/DemoWallet.tsx"),
    );

    expect(src).not.toContain("Staking Activo");
    expect(src).not.toContain("Rewards acumulados");
    expect(src).not.toContain("Tokens bloqueados");
    expect(src).not.toContain("Ver en PolygonScan");
    expect(src).not.toContain("gtkRewards");
    expect(src).not.toContain("gtkStaked");
    expect(src).not.toContain("showPolygonModal");
    expect(src).not.toMatch(/35% APY/);
    expect(src).toContain("Staking · Próximamente");
  });
});
