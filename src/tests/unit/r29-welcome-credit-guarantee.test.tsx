/**
 * Ronda 29 — el banner como GARANTÍA PRIMARIA del crédito +50 CMPX.
 *
 * Causa (test dirigido del PR #90, DO NOT MERGE por el ítem 1): el
 * toast "🎁 +50 CMPX de bienvenida" NO apareció en NINGUNA sesión
 * (Pareja 15 s, Single 12 s) Y el banner TAMPOCO apareció (sin
 * "Entendido" en el DOM de ningún perfil). Saldos correctos
 * (2050/1300), sin duplicados al re-entrar. La ronda 28 dejó
 * documentado que el banner consumía la marca AL MOSTRARSE y que
 * las líneas `[toast-diag]` existen pero no se pudieron capturar en
 * el navegador del dispositivo.
 *
 * Mecanismo (evidencia de código, no asumido): el intento de toast
 * de MainLayout consume la marca `cc_demo_welcome_toast_pending_v1`
 * al LLAMAR a `toast()` (4 s, primer intento y segunda oportunidad),
 * no cuando el toast se VE. Si el toast no se renderiza, la marca
 * se pierde antes de la comprobación del banner (8 s desde
 * `claimedAt`): el banner de la ronda 28 leía ESA marca, así que
 * un toast invisible devoraba el aviso. El toast demo SÍ se ve por
 * el mismo viewport: el fallo es específico del camino del +50.
 * El mecanismo exacto por el que el toast +50 no se renderiza en
 * vivo NO se pudo pinchar con evidencia de código (la capa
 * Radix/Toaster funciona en unit tests con discriminación; el
 * viewport en flujo, TOAST_LIMIT=1 y el orden demo-toast vs +50
 * están verificados y no explican la pérdida; el modal de
 * bienvenida es solo de Index y no cubre el perfil; MainLayout no
 * se remonta por AppFactory ni por el login). Sospechoso restante
 * honesto: la capa de renderizado del toast en condiciones de
 * primer inicio (P-21 del registro interno). El banner deja de
 * apostar a esa carrera: es la garantía.
 *
 * El fix (demo-wallet.ts + WelcomeCreditBanner.tsx + DemoWallet.tsx):
 * el banner lee el REGISTRO DEL AVISO (`cc_demo_welcome_notice_v1`),
 * una marca DISTINTA del token de intento del toast
 * (`cc_demo_welcome_toast_pending_v1`), escrita a la vez que él en
 * `notifyDemoWelcomeCredit` (único punto de crédito real) y que el
 * toast NUNCA toca. El banner solo aparece si el registro sigue
 * presente y fresco tras la ventana del toast (8 s), marca VISTO al
 * mostrarse (o al descartar, o si la sonda ve el toast en el DOM) y
 * nunca repite en remontajes, reentradas o navegaciones. La sonda en
 * el DOM (5 s y al mostrar) es la única señal observable de que el
 * toast SÍ se mostró: `toast()` llamado ≠ toast visto.
 *
 * DISCRIMINACIÓN: estos tests FALLAN contra el árbol r28 —
 * (a) el banner lee el token del toast en vez del registro del aviso:
 * los tests 1, 4 y 12 fallan (el intento de toast devora el banner);
 * (b) sin sonda en el DOM: el test 2 falla (el banner duplica un
 * toast que sí se mostró); (c) la línea `<WelcomeCreditBanner />`
 * quitada de DemoWallet: los tests de integración 11-13 fallan.
 * Pasan con el fix. Verificado revirtiendo temporalmente la
 * integración (ver reporte de la ronda).
 *
 * NOTA: este archivo usa el `useToast` REAL (sin mock) y un
 * `<Toaster />` real donde el toast debe RENDERIZARSE de verdad:
 * con el mock, `toast()` llamado no deja nada en el DOM y la sonda
 * no podría distinguir "llamado" de "renderizado" — justo la
 * distinción que prueba esta ronda. Los tests que simulan el fallo
 * en vivo llaman al `toast()` real SIN montar `<Toaster />`: el
 * toast se llama, el token se consume, pero nada llega al DOM.
 * Cada test que llama al `toast()` real avanza el reloj 30 s al
 * final para vaciar el estado del módulo (dismiss + remove).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const anonState = vi.hoisted(() => ({ isAnonymous: false }));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: null,
  isSupabaseConfigured: false,
}));

vi.mock("@/services/payments/NFTService", () => ({
  DEFAULT_DEMO_NFTS: [],
  nftService: {
    getUserNFTs: vi.fn().mockResolvedValue([]),
    mintDemoNFT: vi.fn(),
  },
  DEMO_NFTS_CHANGED_EVENT: "demo-nfts-changed",
  DEMO_MINT_LIMIT: 4,
  countMintedDemoNFTs: () => 0,
}));

vi.mock("@/lib/demo-registration", () => ({
  findLocalDemoAccountById: () =>
    anonState.isAnonymous ? { isAnonymous: true } : undefined,
}));

import { act, render, screen, fireEvent } from "@testing-library/react";
import { Toaster } from "@/components/ui/toaster";
import { toast as realToast } from "@/hooks/useToast";
import { WelcomeCreditBanner } from "@/components/wallet/WelcomeCreditBanner";
import { DemoWallet } from "@/components/wallet/DemoWallet";
import {
  DEMO_WELCOME_NOTICE_FRESHNESS_MS,
  DEMO_WELCOME_NOTICE_KEY,
  DEMO_WELCOME_NOTICE_SEEN_KEY,
  DEMO_WELCOME_TOAST_PENDING_KEY,
  isWelcomeNoticeSeen,
  markWelcomeNoticeSeen,
  notifyDemoWelcomeCredit,
  peekPendingWelcomeToast,
  peekWelcomeNotice,
  takePendingDemoWelcomeCredit,
  takePendingWelcomeToast,
  type DemoWelcomeCreditEventDetail,
} from "@/lib/demo-wallet";

const CREDIT_SINGLE: DemoWelcomeCreditEventDetail = {
  accountType: "single",
  amount: 50,
  balance: 1300,
};

const CREDIT_COUPLE: DemoWelcomeCreditEventDetail = {
  accountType: "couple",
  amount: 50,
  balance: 2050,
};

const TITLE = "🎁 +50 CMPX de bienvenida";

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

/** El intento de toast de MainLayout: consume el token y llama a toast(). */
function simulateToastAttempt(detail: DemoWelcomeCreditEventDetail) {
  const taken = takePendingWelcomeToast();
  act(() => {
    realToast({
      title: TITLE,
      description:
        detail.balance !== null
          ? `Tu saldo ahora es de ${detail.balance} CMPX.`
          : "Se acreditaron 50 CMPX a tu cartera.",
    });
  });
  return taken;
}

function bannerTitle() {
  return screen.queryByText(TITLE);
}

function flushToastModule() {
  // Vaciar dismiss (3,5 s) + remove (3,5 s más) del módulo useToast.
  advance(30000);
}

describe("r29 — banner como garantía primaria del crédito +50 CMPX", () => {
  let consoleInfoSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.useFakeTimers();
    anonState.isAnonymous = false;
    consoleInfoSpy = vi
      .spyOn(console, "info")
      .mockImplementation(() => {});
    takePendingDemoWelcomeCredit();
    window.localStorage.clear();
  });

  afterEach(() => {
    if (vi.isFakeTimers()) {
      act(() => {
        vi.advanceTimersByTime(30000);
      });
    }
    vi.useRealTimers();
    vi.restoreAllMocks();
    takePendingDemoWelcomeCredit();
    window.localStorage.clear();
  });

  it("notify escribe el registro del aviso Y el token del toast; peek no consume; visto marca por tipo", () => {
    expect(peekWelcomeNotice()).toBeNull();
    expect(peekPendingWelcomeToast()).toBeNull();

    notifyDemoWelcomeCredit(CREDIT_SINGLE);

    expect(peekWelcomeNotice()).toEqual(
      expect.objectContaining({
        accountType: "single",
        amount: 50,
        balance: 1300,
      }),
    );
    expect(peekPendingWelcomeToast()).toEqual(
      expect.objectContaining({ accountType: "single", balance: 1300 }),
    );
    // peek no consume: ambos siguen ahí.
    expect(peekWelcomeNotice()).not.toBeNull();
    expect(peekPendingWelcomeToast()).not.toBeNull();

    expect(isWelcomeNoticeSeen("single")).toBe(false);
    expect(isWelcomeNoticeSeen("couple")).toBe(false);
    markWelcomeNoticeSeen("single");
    expect(isWelcomeNoticeSeen("single")).toBe(true);
    expect(isWelcomeNoticeSeen("couple")).toBe(false);
    expect(
      window.localStorage.getItem(DEMO_WELCOME_NOTICE_SEEN_KEY),
    ).not.toBeNull();
  });

  it("MODO DE FALLO r28: toast() llamado pero nada en el DOM → banner aparece tras 8 s", () => {
    notifyDemoWelcomeCredit(CREDIT_SINGLE);
    render(<WelcomeCreditBanner accountType="single" />);

    expect(bannerTitle()).toBeNull();
    advance(4000);
    // El intento de toast de MainLayout: consume SU token y llama
    // a toast(), pero NO hay <Toaster /> montado: nada llega al DOM.
    // Exactamente lo que pasó en vivo en el PR #90.
    expect(simulateToastAttempt(CREDIT_SINGLE)).not.toBeNull();
    expect(peekPendingWelcomeToast()).toBeNull();
    expect(screen.queryByText(TITLE)).toBeNull();
    // La sonda de los 5 s no encuentra el toast: el banner sigue.
    advance(1000);
    expect(bannerTitle()).toBeNull();

    advance(3000);
    expect(bannerTitle()).not.toBeNull();
    expect(
      screen.getByText("Tu saldo ahora es de 1300 CMPX."),
    ).not.toBeNull();
    // El registro del aviso sobrevivió al intento de toast.
    expect(peekWelcomeNotice()).not.toBeNull();
    expect(
      consoleInfoSpy.mock.calls.some(
        (call) =>
          typeof call[0] === "string" &&
          call[0].includes("[toast-diag] banner shown"),
      ),
    ).toBe(true);
    flushToastModule();
  });

  it("toast renderizado de verdad → la sonda lo ve en el DOM y NO hay banner", () => {
    render(
      <>
        <Toaster />
        <WelcomeCreditBanner accountType="single" />
      </>,
    );
    notifyDemoWelcomeCredit(CREDIT_SINGLE);

    advance(4000);
    // El intento de toast, esta vez CON <Toaster /> montado: el
    // toast sí se renderiza (mismo viewport que en vivo).
    expect(simulateToastAttempt(CREDIT_SINGLE)).not.toBeNull();
    expect(screen.queryByText(TITLE)).not.toBeNull();

    advance(1000);
    // Sonda de los 5 s: el toast está en el DOM → visto, sin banner.
    expect(isWelcomeNoticeSeen("single")).toBe(true);
    expect(
      consoleInfoSpy.mock.calls.some(
        (call) =>
          typeof call[0] === "string" &&
          call[0].includes("[toast-diag] banner suppressed"),
      ),
    ).toBe(true);
    // Un solo aviso en el DOM: el toast. Nada de banner. (El
    // conteo se hace a los 6 s: el toast se descarta solo a los
    // 7,5 s y a los 8 s ya no estaría en el DOM.)
    expect(screen.queryAllByText(TITLE)).toHaveLength(1);

    advance(2000);
    expect(screen.queryByText("Entendido")).toBeNull();
    flushToastModule();
  });

  it("sin duplicado: con el toast visible, el banner nunca aparece", () => {
    render(
      <>
        <Toaster />
        <WelcomeCreditBanner accountType="single" />
      </>,
    );
    notifyDemoWelcomeCredit(CREDIT_SINGLE);

    advance(4000);
    expect(simulateToastAttempt(CREDIT_SINGLE)).not.toBeNull();

    advance(2000);
    // A los 6 s el toast sigue visible (se descarta a los 7,5 s):
    // un solo aviso en el DOM, nada de banner.
    expect(screen.queryAllByText(TITLE)).toHaveLength(1);
    expect(screen.queryByText("Entendido")).toBeNull();

    advance(2000);
    expect(screen.queryByText("Entendido")).toBeNull();
    flushToastModule();
  });

  it("intento de toast tardío visible a los 8 s → la sonda al mostrar suprime el banner", () => {
    render(
      <>
        <Toaster />
        <WelcomeCreditBanner accountType="single" />
      </>,
    );
    notifyDemoWelcomeCredit(CREDIT_SINGLE);

    // El primer intento se pierde; la segunda oportunidad dispara
    // tarde (7 s): a los 5 s la sonda no vio nada.
    advance(7000);
    expect(screen.queryByText(TITLE)).toBeNull();
    expect(isWelcomeNoticeSeen("single")).toBe(false);

    expect(simulateToastAttempt(CREDIT_SINGLE)).not.toBeNull();
    expect(screen.queryByText(TITLE)).not.toBeNull();

    advance(1000);
    // A los 8 s el toast sigue visible: la sonda al mostrar lo ve.
    expect(isWelcomeNoticeSeen("single")).toBe(true);
    expect(screen.queryByText("Entendido")).toBeNull();
    expect(screen.queryAllByText(TITLE)).toHaveLength(1);
    flushToastModule();
  });

  it("el token del toast puede consumirse dos veces sin tocar el aviso: el banner aparece igual", () => {
    notifyDemoWelcomeCredit(CREDIT_SINGLE);
    render(<WelcomeCreditBanner accountType="single" />);

    // Primer intento + segunda oportunidad consumiendo el token.
    expect(takePendingWelcomeToast()).not.toBeNull();
    expect(takePendingWelcomeToast()).toBeNull();
    expect(peekWelcomeNotice()).not.toBeNull();

    advance(8000);
    expect(bannerTitle()).not.toBeNull();
    expect(
      screen.getByText("Tu saldo ahora es de 1300 CMPX."),
    ).not.toBeNull();
  });

  it("descartar con «Entendido» marca visto: remontar no lo repite", () => {
    notifyDemoWelcomeCredit(CREDIT_SINGLE);
    const first = render(<WelcomeCreditBanner accountType="single" />);
    advance(8000);
    expect(bannerTitle()).not.toBeNull();

    fireEvent.click(screen.getByText("Entendido"));
    expect(bannerTitle()).toBeNull();
    expect(isWelcomeNoticeSeen("single")).toBe(true);
    expect(
      consoleInfoSpy.mock.calls.some(
        (call) =>
          typeof call[0] === "string" &&
          call[0].includes("[toast-diag] banner dismissed"),
      ),
    ).toBe(true);

    first.unmount();
    render(<WelcomeCreditBanner accountType="single" />);
    advance(8000);
    expect(bannerTitle()).toBeNull();
  });

  it("banner mostrado una sola vez: remontar con el banner visible no lo repite", () => {
    notifyDemoWelcomeCredit(CREDIT_SINGLE);
    const first = render(<WelcomeCreditBanner accountType="single" />);
    advance(8000);
    expect(bannerTitle()).not.toBeNull();

    first.unmount();
    render(<WelcomeCreditBanner accountType="single" />);
    advance(8000);
    // Visto marcado al mostrar: el segundo montaje no tiene nada.
    expect(bannerTitle()).toBeNull();
  });

  it("reentrada (sin crédito nuevo) → sin banner", () => {
    expect(peekWelcomeNotice()).toBeNull();
    render(<WelcomeCreditBanner accountType="single" />);
    advance(8000);
    expect(bannerTitle()).toBeNull();
  });

  it("registro caduco (>60 s) → sin banner y se borra en silencio", () => {
    window.localStorage.setItem(
      DEMO_WELCOME_NOTICE_KEY,
      JSON.stringify({
        ...CREDIT_SINGLE,
        claimedAt: Date.now() - DEMO_WELCOME_NOTICE_FRESHNESS_MS - 1000,
      }),
    );
    render(<WelcomeCreditBanner accountType="single" />);
    advance(8000);
    expect(bannerTitle()).toBeNull();
    expect(window.localStorage.getItem(DEMO_WELCOME_NOTICE_KEY)).toBeNull();
  });

  it("registro corrupto → sin banner y se borra", () => {
    window.localStorage.setItem(DEMO_WELCOME_NOTICE_KEY, "{no-json");
    render(<WelcomeCreditBanner accountType="single" />);
    advance(8000);
    expect(bannerTitle()).toBeNull();
    expect(window.localStorage.getItem(DEMO_WELCOME_NOTICE_KEY)).toBeNull();
  });

  it("registro más viejo que la ventana al montar (20 s) → banner inmediato", () => {
    notifyDemoWelcomeCredit(CREDIT_SINGLE);
    // 20 s después: la ventana del toast (8 s) ya pasó.
    advance(20000);
    render(<WelcomeCreditBanner accountType="single" />);
    advance(1);
    expect(bannerTitle()).not.toBeNull();
    expect(
      screen.getByText("Tu saldo ahora es de 1300 CMPX."),
    ).not.toBeNull();
  });

  it("crédito con el perfil ya montado (evento en vivo) → banner 8 s después del evento", () => {
    render(<WelcomeCreditBanner accountType="single" />);
    advance(8000);
    expect(bannerTitle()).toBeNull();

    act(() => {
      notifyDemoWelcomeCredit(CREDIT_SINGLE);
    });
    advance(4000);
    expect(bannerTitle()).toBeNull();
    advance(4000);
    expect(bannerTitle()).not.toBeNull();
  });

  it("cuenta distinta no hereda el aviso: registro couple, banner single → nada; banner couple → aviso 2050", () => {
    notifyDemoWelcomeCredit(CREDIT_COUPLE);
    const single = render(<WelcomeCreditBanner accountType="single" />);
    advance(8000);
    expect(bannerTitle()).toBeNull();
    expect(isWelcomeNoticeSeen("couple")).toBe(false);

    single.unmount();
    render(<WelcomeCreditBanner accountType="couple" />);
    advance(1);
    expect(bannerTitle()).not.toBeNull();
    expect(
      screen.getByText("Tu saldo ahora es de 2050 CMPX."),
    ).not.toBeNull();
  });

  it("integración DemoWallet: con crédito y el intento de toast fallido, el banner aparece en la billetera", async () => {
    notifyDemoWelcomeCredit(CREDIT_SINGLE);
    render(<DemoWallet userId="demo-user-1" accountType="single" />);
    // Vaciar la carga asíncrona de NFTs (mock resuelve []).
    await act(async () => {});
    expect(bannerTitle()).toBeNull();

    advance(4000);
    // El intento de toast consume su token sin renderizar nada.
    expect(simulateToastAttempt(CREDIT_SINGLE)).not.toBeNull();
    expect(screen.queryByText(TITLE)).toBeNull();

    advance(4000);
    expect(bannerTitle()).not.toBeNull();
    expect(
      screen.getByText("Tu saldo ahora es de 1300 CMPX."),
    ).not.toBeNull();
    // Copy honesto (r29): sin repetición DEMO ni APY prometido
    // ni % aleatorio por render en las tarjetas NFT; GTK sin
    // "inversión" (es el token de recompensas por diseño).
    expect(screen.queryByText("DEMO MODE")).toBeNull();
    expect(screen.queryByText("35% APY")).toBeNull();
    expect(screen.queryByText(/^\+\d+%$/)).toBeNull();
    expect(screen.queryByText("Token de inversión")).toBeNull();
    expect(screen.queryByText("Conectar Wallet Demo")).toBeNull();
    expect(screen.queryByText("Mintear NFT Demo (0/4)")).toBeNull();
    expect(screen.getByText("Wallet")).not.toBeNull();
    expect(screen.getByText("Conectar Wallet")).not.toBeNull();
    expect(screen.getByText("Mintear NFT (0/4)")).not.toBeNull();
    expect(screen.getByText("Token de recompensas")).not.toBeNull();
    flushToastModule();
  });

  it("integración DemoWallet: sin crédito, no hay banner en la billetera", async () => {
    render(<DemoWallet userId="demo-user-1" accountType="single" />);
    await act(async () => {});
    advance(8000);
    expect(bannerTitle()).toBeNull();
  });

  it("integración DemoWallet anónima: ni con crédito hay banner (doble guarda)", async () => {
    anonState.isAnonymous = true;
    notifyDemoWelcomeCredit(CREDIT_SINGLE);
    render(<DemoWallet userId="anon-1" accountType="single" />);
    await act(async () => {});
    advance(8000);
    // La rama anónima de DemoWallet muestra la tarjeta de
    // "Billetera desactivada" y ni siquiera monta el banner: en
    // producción esta combinación es imposible (el anónimo nunca
    // acredita, así que nunca se escribe el registro).
    expect(bannerTitle()).toBeNull();
    expect(screen.getByText(/Billetera desactivada/)).not.toBeNull();
    // La rama anónima ni siquiera monta el banner: el registro
    // queda intacto (en producción esta combinación no existe).
    expect(peekWelcomeNotice()).not.toBeNull();
  });
});
