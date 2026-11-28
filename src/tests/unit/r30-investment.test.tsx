/**
 * RONDA 30 (bloque E) — residuo del barrido de inversión (ronda 29).
 *
 * La ronda 29 quitó las proyecciones numéricas ($700k/$2.9M/$7.5M) de
 * /tokens, pero quedaron DOS restos cualitativos con el mismo problema
 * (promesa de valor futuro / hoja de ruta de inversión):
 * 1. La tarjeta "Token GTK con Potencial a Largo Plazo" — "Suministro
 *    limitado. Si la adopción crece, la escasez puede darle valor…".
 * 2. El roadmap "Q3 2027 — IDO en Uniswap/PancakeSwap".
 * Además el descargo al pie mencionaba "IDO" entre las funciones
 * blockchain ("staking, IDO y NFTs en cadena").
 *
 * Regla de copy (Wacko): nada de promesas ni proyecciones de valor.
 * La tarjeta se sustituye por copy neutro descriptivo (qué es GTK,
 * sin lenguaje de valor futuro, sin cifras ni fechas); el hito IDO
 * sale del roadmap; el descargo pierde la mención a IDO.
 *
 * Fuera de alcance, por diseño: src/pages/Investors.tsx contiene las
 * MISMAS cadenas (P-17) pero es la sección de inversión OCULTA (PR
 * #84) — NO se toca y este archivo NO afirma nada sobre ella.
 * Tampoco se tocan archivos muertos (StakingWidget, TokenChatBot…):
 * sus menciones no se renderizan.
 *
 * Cubre:
 * 1. /tokens renderiza sin la tarjeta de proyección de valor GTK.
 * 2. /tokens renderiza sin el hito IDO (ni Uniswap/PancakeSwap) y
 *    sin la fase Q3 2027.
 * 3. La tarjeta sustituta con copy neutro está presente.
 * 4. El resto del roadmap sigue intacto (Q2/Q4 2027) y el descargo
 *    al pie ya no menciona IDO.
 * 5. Barrido de código: cero "Potencial a Largo Plazo" / IDO /
 *    Uniswap / PancakeSwap fuera de comentarios en las superficies
 *    de tokens (Tokens, TokensInfo, TokenDashboard, TokenAiChat,
 *    StakingSoonModal, DemoWallet).
 *
 * DISCRIMINACIÓN (verificada 2026-11-28 contra el árbol sin
 * modificar, commit 410ed57b): en el árbol sin el fix fallan 5/5
 * (la tarjeta, el hito IDO, el copy sustituto ausente, el descargo
 * con IDO, y el barrido de código). Con el fix pasan 5/5. El grep
 * manual previo al fix confirmó que "Potencial a Largo Plazo",
 * solo vivían en Tokens.tsx (user-visible) y en Investors.tsx
 * (oculta, P-17, excluida), y que "IDO" como palabra solo aparecía
 * en Tokens.tsx:334 (roadmap) y :1038 (descargo).
 *
 * Bloque F (Atrás desde el perfil Pareja → /404): queda como
 * RESIDUAL con causa documentada en el reporte de la ronda — NO hay
 * test que afirme el fix, porque no lo hay.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import path from "node:path";
import Tokens from "@/pages/Tokens";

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

vi.mock("@/features/auth/useBiometricAuth", () => ({
  useBiometricAuth: () => ({
    authenticate: async () => ({ success: false }),
    verifyPin: async () => false,
    isBiometricAvailable: false,
    isBiometricEnabled: false,
    hasPin: false,
  }),
}));

vi.mock("@/hooks/useToast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock("@/services/payments/NFTService", () => ({
  nftService: { getUserNFTs: async () => [] },
}));

vi.mock("@/services/payments/WalletService", () => ({
  walletService: { getWalletByUserId: async () => null },
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: null,
}));

// TokenDashboard es pesado (wallet, staking, NFTs); para la
// composición de /tokens basta con su pieza relevante, igual que en
// r28-tokens.test.tsx. Las tarjetas y el roadmap viven en Tokens.tsx.
vi.mock("@/components/tokens/TokenDashboard", () => ({
  TokenDashboard: () => null,
}));

const renderTokens = () =>
  render(
    <MemoryRouter>
      <Tokens />
    </MemoryRouter>,
  );

function readSrc(rel: string): string {
  return readFileSync(path.resolve(__dirname, "../../", rel), "utf-8");
}

/** Quita comentarios JS/JSX (mismo patrón que r29-investment-sweep):
 *  la documentación del barrido en comentarios no es copy visible. */
function stripComments(src: string): string {
  return src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|\s)\/\/.*$/gm, "$1");
}

const TOKEN_SURFACES = [
  "pages/Tokens.tsx",
  "pages/TokensInfo.tsx",
  "components/tokens/TokenDashboard.tsx",
  "components/tokens/TokenAiChat.tsx",
  "components/tokens/StakingSoonModal.tsx",
  "components/wallet/DemoWallet.tsx",
];

beforeEach(() => {
  localStorage.clear();
});

describe("R30-E: /tokens sin proyección de valor GTK", () => {
  it("la tarjeta 'Potencial a Largo Plazo' y su copy de escasez/valor ya no existen", () => {
    renderTokens();

    expect(
      screen.queryByText("Token GTK con Potencial a Largo Plazo"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/Si la adopción crece, la escasez puede darle valor/),
    ).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Potencial a Largo Plazo/);
  });

  it("el roadmap ya no promete IDO en Uniswap/PancakeSwap (ni la fase Q3 2027)", () => {
    renderTokens();

    expect(
      screen.queryByText("IDO en Uniswap/PancakeSwap"),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Q3 2027")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Uniswap/);
    expect(document.body.textContent).not.toMatch(/PancakeSwap/);
    expect(document.body.textContent).not.toMatch(/\bIDO\b/);
  });

  it("la tarjeta sustituta describe GTK sin lenguaje de valor futuro", () => {
    renderTokens();

    expect(screen.getByText("GTK, el token blockchain")).toBeInTheDocument();
    expect(
      screen.getByText(/sirve para staking y funciones en cadena/),
    ).toBeInTheDocument();
  });

  it("el resto del roadmap sigue intacto y el descargo ya no menciona IDO", () => {
    renderTokens();

    expect(screen.getByText("Q2 2027")).toBeInTheDocument();
    expect(screen.getByText("Q4 2027")).toBeInTheDocument();
    expect(
      screen.getByText(
        /las funciones blockchain \(staking y NFTs en cadena\) se activarán próximamente/,
      ),
    ).toBeInTheDocument();
  });
});

describe("R30-E: barrido de código en las superficies de tokens", () => {
  it("cero 'Potencial a Largo Plazo' / IDO / Uniswap / PancakeSwap fuera de comentarios", () => {
    for (const rel of TOKEN_SURFACES) {
      const clean = stripComments(readSrc(rel));
      expect(
        clean,
        `${rel} aún menciona la proyección o el IDO (fuera de comentarios)`,
      ).not.toMatch(/Potencial a Largo Plazo/);
      expect(clean, `${rel} aún menciona IDO`).not.toMatch(/\bIDO\b/);
      expect(clean, `${rel} aún menciona Uniswap`).not.toMatch(/Uniswap/);
      expect(clean, `${rel} aún menciona PancakeSwap`).not.toMatch(
        /PancakeSwap/,
      );
    }
  });
});
