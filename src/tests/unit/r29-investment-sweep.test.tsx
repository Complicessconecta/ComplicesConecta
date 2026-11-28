/**
 * RONDA 29 (bloque E) — barrido de inversión + Reintentar del modelo
 * local + "Abrir Chat" del FAQ.
 *
 * Contexto: la sección de inversión está oculta (PR #84) y no debe
 * mencionarse hasta habilitarse. El test de la ronda 28 encontró
 * además: (a) el botón "Abrir Chat" en /faq no abría el chat (clic
 * cubierto/sin efecto; el chat sí abría desde el icono del dock);
 * (b) en /ai-help el "Auditor Legal de Tokens IA LOCAL" mostraba
 * "Error inicializando modelo local" sin botón "Reintentar".
 *
 * Cubre:
 * 1. /ai-help renderiza sin menciones a inversión (encabezado
 *    reescrito sin "invertir").
 * 2. Barrido de código: cero menciones a invertir/inversión/inversor
 *    en los archivos del bloque (fuera comentarios).
 * 3. Cadenas visibles eliminadas (pestaña, nav, secciones).
 * 4. LegalChatBox en error muestra el mensaje y el botón Reintentar,
 *    y el clic llama al reintento del hook.
 * 5. Sin error no hay botón Reintentar.
 * 6. useLocalAI.retry reintenta la inicialización tras el error
 *    (hook real, worker simulado: falla la 1.ª, resuelve la 2.ª).
 * 7. El fondo fijo del FAQ ya no intercepta clics
 *    (pointer-events-none): la píldora "Abrir Chat" recibe el clic.
 * 8. La píldora "Abrir Chat" abre el chat (onOpen).
 * 9. Los módulos editados importan sin errores tras el barrido
 *    (guarda de humo: TokensInfo tras eliminar la sección).
 *
 * Discriminación (verificada 2026-11-28: respaldo a /tmp, `git show
 * HEAD:` sobre mis 9 archivos, corrida, restauración): en el árbol
 * r28 fallan 7 de 11 (héroe, barrido de código, cadenas visibles,
 * Reintentar presente, Reintentar funcional, retry del hook real,
 * fondo del FAQ); pasan en ambos 4 guardas (sin error no hay
 * Reintentar, FAQ sin inversión, píldora onOpen, humo de imports).
 * En r29 pasan 11/11.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

import AIControlCenter from "@/pages/AIControlCenter";
import FAQ from "@/pages/FAQ";
import { LegalChatBox } from "@/components/ai/LegalChatBox";
import { ChatFab } from "@/components/chat/ChatFab";

vi.mock("@/lib/logger", () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
  },
}));

// --- useLocalAI simulado para AIControlCenter / LegalChatBox --------
const mockLocalAI = vi.hoisted(() => ({
  result: {
    messages: [],
    progress: {
      stage: "ready",
      percent: 100,
      message: "Modelo local listo",
    },
    isReady: true,
    sendMessage: vi.fn(),
    retry: vi.fn(),
  } as any,
}));

vi.mock("@/ai/useLocalAI", () => ({
  useLocalAI: () => mockLocalAI.result,
}));

// --- Worker de IA local simulado (solo para el test del hook real) ---
vi.mock("@/ai/AIWorker", () => {
  class FakeWorker {
    private onProgress?: (p: any) => void;
    private attempts = 0;
    constructor(opts?: { onProgress?: (p: any) => void }) {
      this.onProgress = opts?.onProgress;
    }
    async loadModel(): Promise<void> {
      this.attempts += 1;
      if (this.attempts === 1) {
        this.onProgress?.({
          stage: "error",
          percent: 100,
          message: "Error inicializando modelo local",
        });
      } else {
        this.onProgress?.({
          stage: "ready",
          percent: 100,
          message: "Modelo local listo.",
        });
      }
    }
    async generate(): Promise<string> {
      return "";
    }
  }
  return { LocalLegalAIWorker: FakeWorker };
});

// --- FAQ: stubs de piezas pesadas fuera del bloque -------------------
vi.mock("@/components/Footer", () => ({
  Footer: () => <footer data-testid="footer-stub" />,
}));
vi.mock("@/components/WelcomeGuideReopenButton", () => ({
  WelcomeGuideReopenButton: () => null,
}));
vi.mock("@/hooks/useToast", () => ({
  useToast: () => ({ toast: vi.fn() }),
  toast: vi.fn(),
}));

// --- ChatFab: sesión autenticada ------------------------------------
vi.mock("@/features/auth/useAuth", () => ({
  useAuth: () => ({ user: { id: "demo-user" } }),
}));

const INVESTMENT_RE = /invertir|inversión|inversion|inversor/i;

const BLOCK_FILES = [
  "pages/AIControlCenter.tsx",
  "pages/FAQ.tsx",
  "pages/TokensInfo.tsx",
  "pages/TokensTerms.tsx",
  "pages/Support.tsx",
  "components/HeaderNav.tsx",
  "lib/data.ts",
  "components/profiles/single/SinglePrivacySection.tsx",
  "components/ai/LegalChatBox.tsx",
  "ai/useLocalAI.ts",
];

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

/** Quita comentarios JS/JSX: las 2 menciones que quedan en
 *  SinglePrivacySection son comentarios de lógica booleana
 *  ("invertir el estado", "doble inversión"), no copy visible. */
function stripComments(src: string): string {
  return src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|\s)\/\/.*$/gm, "$1");
}

function setLocalAIError(retrySpy: any) {
  mockLocalAI.result = {
    messages: [],
    progress: {
      stage: "error",
      percent: 100,
      message: "Error inicializando modelo local",
    },
    isReady: false,
    sendMessage: vi.fn(),
    retry: retrySpy,
  };
}

function setLocalAIReady() {
  mockLocalAI.result = {
    messages: [],
    progress: { stage: "ready", percent: 100, message: "Modelo local listo" },
    isReady: true,
    sendMessage: vi.fn(),
    retry: vi.fn(),
  };
}

beforeEach(() => {
  setLocalAIReady();
  vi.clearAllMocks();
});

describe("R29-E: /ai-help sin menciones a inversión", () => {
  it("el héroe ya no dice 'invertir' y el texto visible no menciona inversión", () => {
    render(<AIControlCenter />);
    expect(
      screen.getByText(/resolver dudas antes de firmar un contrato/i),
    ).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(INVESTMENT_RE);
  });
});

describe("R29-E: barrido de código en los archivos del bloque", () => {
  it("cero menciones a invertir/inversión/inversor fuera de comentarios", () => {
    for (const rel of BLOCK_FILES) {
      const clean = stripComments(readSrc(rel));
      expect(
        clean,
        `${rel} aún menciona inversión (fuera de comentarios)`,
      ).not.toMatch(INVESTMENT_RE);
    }
  });

  it("cadenas visibles eliminadas: sin rastro de las secciones de inversión", () => {
    const aiHelp = readSrc("pages/AIControlCenter.tsx");
    expect(aiHelp).not.toContain("antes de firmar o invertir");
    expect(aiHelp).not.toContain("Inversión Proyectada");
    expect(aiHelp).not.toContain("¿Inversión segura?");

    const tokensInfo = readSrc("pages/TokensInfo.tsx");
    expect(tokensInfo).not.toContain("Para Inversores");
    expect(tokensInfo).not.toContain("Información para Inversores");
    expect(tokensInfo).not.toContain("Modelo de Ingresos Proyectado");
    expect(tokensInfo).not.toContain("para staking e inversión");
    expect(tokensInfo).not.toContain("Usuario invierte");
    expect(tokensInfo).not.toContain('"investors"');
    expect(tokensInfo).not.toContain("activeSection === \"investors\"");

    const tokensTerms = readSrc("pages/TokensTerms.tsx");
    expect(tokensTerms).not.toContain("Decisiones de inversión");

    const support = readSrc("pages/Support.tsx");
    expect(support).not.toContain("para staking e inversión");

    const headerNav = readSrc("components/HeaderNav.tsx");
    expect(headerNav).not.toContain("Inversionistas");
    expect(headerNav).not.toContain("/invest");

    const data = readSrc("lib/data.ts");
    expect(data).not.toContain("Inversores");
    expect(data).not.toContain("/investors");
  });
});

describe("R29-E: Reintentar del modelo local en /ai-help", () => {
  it("en error muestra el mensaje y el botón Reintentar", () => {
    setLocalAIError(vi.fn());
    render(<LegalChatBox />);
    expect(
      screen.getByText("Error inicializando modelo local"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Reintentar" }),
    ).toBeInTheDocument();
  });

  it("clic en Reintentar llama al reintento del hook", () => {
    const retrySpy = vi.fn();
    setLocalAIError(retrySpy);
    render(<LegalChatBox />);
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(retrySpy).toHaveBeenCalledTimes(1);
  });

  it("sin error no hay botón Reintentar", () => {
    setLocalAIReady();
    render(<LegalChatBox />);
    expect(
      screen.queryByRole("button", { name: "Reintentar" }),
    ).not.toBeInTheDocument();
  });

  it("useLocalAI.retry reintenta la inicialización tras el error (hook real)", async () => {
    const { useLocalAI: realUseLocalAI } =
      await vi.importActual<typeof import("@/ai/useLocalAI")>(
        "@/ai/useLocalAI",
      );
    function RetryHarness() {
      const { progress, retry } = realUseLocalAI();
      return (
        <div>
          <p>stage:{progress.stage}</p>
          <button onClick={retry}>Reintentar</button>
        </div>
      );
    }
    render(<RetryHarness />);
    // 1.ª carga falla → error.
    await screen.findByText("stage:error");
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    // El reintento vuelve a inicializar y resuelve → ready.
    await screen.findByText("stage:ready");
  });
});

describe("R29-E: los módulos editados importan sin errores", () => {
  it("TokensInfo, Support, TokensTerms, HeaderNav y data.ts cargan tras el barrido", async () => {
    const tokensInfo = await import("@/pages/TokensInfo");
    expect(tokensInfo.default).toBeDefined();
    const support = await import("@/pages/Support");
    expect(support.default).toBeDefined();
    const tokensTerms = await import("@/pages/TokensTerms");
    expect(tokensTerms.default).toBeDefined();
    const headerNav = await import("@/components/HeaderNav");
    expect(headerNav).toBeDefined();
    const data = await import("@/lib/data");
    expect(data.premiumItems).toBeDefined();
  }, 60000);
});

describe("R29-E: botón Abrir Chat del FAQ", () => {
  it("el fondo fijo del FAQ no intercepta clics (pointer-events-none)", () => {
    const { container } = render(
      <MemoryRouter initialEntries={["/faq"]}>
        <FAQ />
      </MemoryRouter>,
    );
    const bg = container.querySelector(".fixed.inset-0");
    expect(bg).not.toBeNull();
    expect(bg!.classList.contains("pointer-events-none")).toBe(true);
  });

  it("el FAQ no menciona inversión", () => {
    render(
      <MemoryRouter initialEntries={["/faq"]}>
        <FAQ />
      </MemoryRouter>,
    );
    expect(document.body.textContent).not.toMatch(INVESTMENT_RE);
  });

  it("la píldora Abrir Chat abre el chat (onOpen)", () => {
    const onOpen = vi.fn();
    render(
      <MemoryRouter initialEntries={["/faq"]}>
        <ChatFab onOpen={onOpen} />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Abrir Chat" }));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});
