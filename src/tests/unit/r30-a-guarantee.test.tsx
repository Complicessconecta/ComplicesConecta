/**
 * Ronda 30, bloque A — supresión del banner +50 FIABLE.
 *
 * Causa (test dirigido 2026-11-28 10:32–10:42 CST, verdict DO NOT
 * MERGE, ítem A FAIL): en la sesión Pareja el toast "🎁 +50 CMPX de
 * bienvenida" SÍ se renderizó ("Tu saldo ahora es de 2050 CMPX.") Y
 * el banner persistente TAMBIÉN apareció en la billetera con el
 * mismo texto — doble notificación, contra la regla "si el toast
 * aparece, el banner no debe aparecer". En la sesión Single solo
 * apareció el banner (ese lado funcionó — no se rompe). Saldos
 * correctos (2050/1300), "Entendido" funcionó, sin duplicados al
 * re-entrar.
 *
 * Mecanismo (evidencia de código, no asumido): la sonda de la ronda
 * 29 es DOS instantes fijos — a los 5 s desde `claimedAt` y otra vez
 * al mostrar (8 s) — y el toast vive en el DOM solo ~4–7,5 s
 * (`toast()` a los 4 s + `TOAST_REMOVE_DELAY` 3,5 s, useToast):
 *  - (a) Si el banner monta con edad > 5 s (la carga del chunk del
 *    perfil en el móvil), la sonda de los 5 s NI SE PROGRAMA
 *    (`probeDelay <= 0`) y la sonda de los 8 s ya llega tarde: el
 *    toast se descartó a los 7,5 s. El banner aparece aunque el
 *    toast se vio — el doble de la Pareja.
 *  - (b) Si el toast se llama TARDE (segunda oportunidad tras una
 *    navegación tardía, o MainLayout montado tarde en arranque en
 *    frío), el toast se renderiza DESPUÉS de la decisión de las
 *    8 s: el banner ya está visible y nada lo vuelve a comprobar.
 *  - (c) Si el banner monta con edad ∈ [7,5 s, 11 s], el toast ya
 *    no está en el DOM pero SIGUE en el estado de `useToast`
 *    (dismiss a los 7,5 s, remove a los 11 s): la ronda 29 no lo
 *    ve por ningún lado y muestra el banner.
 *
 * El fix (WelcomeCreditBanner.tsx + demo-wallet.ts): la supresión
 * deja de ser dos instantes fijos y pasa a ser OBSERVACIÓN
 * CONTINUA desde el montaje hasta que el aviso expira o se
 * descarta:
 *  - sonda DOM INMEDIATA al montar (caza un toast ya visible);
 *  - MutationObserver sobre document.body (caza cualquier toast
 *    que se renderice mientras el banner espera, y también DESPUÉS
 *    de mostrarse: si un toast tardío aparece, el banner se
 *    esconde — el toast es el canal primario);
 *  - suscripción al estado de `useToast()`: cuando un toast de
 *    bienvenida entra en el estado, la sonda DOM corre de inmediato
 *    y el banner espera una gracia corta (1 s) a que llegue al DOM
 *    antes de decidir;
 *  - re-comprobación en el momento de mostrar (8 s) y en cada
 *    cambio de estado del toast;
 *  - un toast descartado en el estado, que este montaje NUNCA vio
 *    vivo, se trata como entregado (fue el toast vivo durante sus
 *    3,5 s con el <Toaster /> montado); si el montaje SÍ lo vio
 *    vivo y nunca llegó al DOM, no se renderizó (P-21) y el banner
 *    es la garantía — esa distinción es lo que preserva el test
 *    "MODO DE FALLO r28" de la ronda 29.
 *
 * LÍMITE HONESTO (residual documentado, no fingido): si el perfil
 * se abre por PRIMERA vez más de ~11 s después del crédito, el
 * toast ya salió del DOM Y del estado de `useToast` (remove a los
 * 11 s) y no queda ninguna señal observable de que se renderizó:
 * el banner muestra por la garantía y puede duplicar. La
 * alternativa (inferir "renderizado" de que el token del toast ya
 * se consumió) se descartó a propósito: suprimiría el banner en el
 * caso P-21 (toast llamado pero nunca renderizado) con montaje
 * tardío, que es justo el fallo que la garantía existe para evitar.
 *
 * DISCRIMINACIÓN: contra el árbol r29 estos tests FALLAN —
 * (a) test 1 (montaje tardío a los 6 s con el toast visible): el
 * banner aparece a los 8 s; (b) test 3 (toast a los 9 s, banner ya
 * visible): el banner se queda y hay DOS títulos en el DOM;
 * (c) test 4 (montaje a los 9 s, toast descartado pero en estado):
 * el banner aparece al montar; (d) test 5 (lo mismo sin
 * renderizar): el banner aparece al montar — la r29 lo muestra,
 * la r30 lo suprime por la regla del descartado-no-observado
 * (ver comentario del test); (e) test 10 (gracia de 1 s): la r29
 * muestra el banner a los 8 s, la r30 espera a los ~8,5 s;
 * (f) test 11 (nodo con el título añadido al DOM a los 9 s): la
 * r29 deja el banner visible. Los tests 2, 6, 7, 8, 9 y 12 pasan
 * en r29 y son guardas de no-regresión. Verificado revirtiendo
 * temporalmente el fix (ver reporte de la ronda).
 *
 * NOTA: como en la ronda 29, este archivo usa el `useToast` REAL
 * (sin mock) y un `<Toaster />` real donde el toast debe
 * RENDERIZARSE de verdad. Los tests que simulan el fallo en vivo
 * llaman al `toast()` real SIN montar `<Toaster />`: el toast se
 * llama, el token se consume, pero nada llega al DOM. Cada test
 * que llama al `toast()` real avanza el reloj 30 s al final para
 * vaciar el estado del módulo (dismiss + remove).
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
  creditDemoWallet,
  isWelcomeNoticeSeen,
  notifyDemoWelcomeCredit,
  peekPendingWelcomeToast,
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

/**
 * ¿El banner está visible? "Entendido" solo lo renderiza el banner;
 * el título lo comparten el banner Y el toast, así que queryByText
 * del título no distingue ambos (y lanza si hay dos).
 */
function bannerVisible() {
  return screen.queryByText("Entendido");
}

function flushToastModule() {
  // Vaciar dismiss (3,5 s) + remove (3,5 s más) del módulo useToast.
  advance(30000);
}

describe("r30 — supresión del banner +50 fiable (observación continua)", () => {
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
    // Nodos de título añadidos a mano por los tests del observer.
    document
      .querySelectorAll("[data-r30-toast-sim]")
      .forEach((node) => node.remove());
  });

  it("1. DISCRIMINADOR (a): Pareja, banner monta a los 6 s con el toast visible → NO hay banner", () => {
    render(<Toaster />);
    notifyDemoWelcomeCredit(CREDIT_COUPLE);

    advance(4000);
    // El intento de toast, CON <Toaster />: se renderiza de verdad.
    expect(simulateToastAttempt(CREDIT_COUPLE)).not.toBeNull();
    expect(screen.queryByText(TITLE)).not.toBeNull();

    // El perfil (y su billetera) termina de cargar a los 6 s: el
    // toast sigue visible (se descarta a los 7,5 s). La ronda 29
    // aquí NI programa la sonda de los 5 s (edad 6 s > 5 s).
    advance(2000);
    expect(screen.queryByText(TITLE)).not.toBeNull();
    render(<WelcomeCreditBanner accountType="couple" />);
    // La sonda al montar lo ve: suprimido, visto marcado.
    expect(isWelcomeNoticeSeen("couple")).toBe(true);

    advance(2000);
    // A los 8 s la ronda 29 mostraba el banner (la sonda al
    // mostrar ya no encontraba el toast, descartado a los 7,5 s).
    expect(screen.queryByText("Entendido")).toBeNull();
    expect(bannerVisible()).toBeNull();

    advance(4000);
    expect(screen.queryByText("Entendido")).toBeNull();
    expect(bannerVisible()).toBeNull();
    flushToastModule();
  });

  it("2. GUARDA: toast tardío llamado a los 7 s, renderizado → banner suprimido", () => {
    render(
      <>
        <Toaster />
        <WelcomeCreditBanner accountType="single" />
      </>,
    );
    notifyDemoWelcomeCredit(CREDIT_SINGLE);

    // Sin intento hasta los 7 s (segunda oportunidad tardía).
    advance(7000);
    expect(screen.queryByText(TITLE)).toBeNull();
    expect(isWelcomeNoticeSeen("single")).toBe(false);

    expect(simulateToastAttempt(CREDIT_SINGLE)).not.toBeNull();
    expect(screen.queryByText(TITLE)).not.toBeNull();

    advance(1000);
    // A los 8 s el toast sigue visible (se descarta a los 10,5 s):
    // un solo aviso en el DOM, nada de banner.
    expect(isWelcomeNoticeSeen("single")).toBe(true);
    expect(screen.queryByText("Entendido")).toBeNull();
    expect(screen.queryAllByText(TITLE)).toHaveLength(1);
    flushToastModule();
  });

  it("3. DISCRIMINADOR (b): toast a los 9 s, banner ya visible a los 8 s → el banner se ESCONDE", async () => {
    render(<WelcomeCreditBanner accountType="single" />);
    notifyDemoWelcomeCredit(CREDIT_SINGLE);

    advance(8000);
    // A los 8 s el toast no se ha renderizado: el banner es la
    // garantía y aparece (saldo Single 1300).
    expect(bannerVisible()).not.toBeNull();
    expect(
      screen.getByText("Tu saldo ahora es de 1300 CMPX."),
    ).not.toBeNull();

    // La segunda oportunidad dispara tarde: el <Toaster /> se
    // monta ahora (en vivo siempre estuvo montado; aquí se monta
    // tarde para aislar el caso) y el toast se llama a los 9 s.
    render(<Toaster />);
    advance(1000);
    expect(simulateToastAttempt(CREDIT_SINGLE)).not.toBeNull();
    // El toast se llamó: hay al menos un título en el DOM. El
    // banner puede seguir visible un microtask más (son dos raíces
    // React en este test: el efecto del banner puede correr antes
    // de que la raíz del Toaster confirme el nodo); el observer lo
    // esconde al vaciarse la cola.
    expect(screen.queryAllByText(TITLE).length).toBeGreaterThan(0);
    // Vaciar la cola de microtareas (MutationObserver).
    await act(async () => {});

    // El toast es el canal primario: el banner cede y se esconde.
    // Queda UN solo aviso visible: el toast. La ronda 29 dejaba
    // los dos (banner + toast).
    expect(screen.queryByText("Entendido")).toBeNull();
    expect(bannerVisible()).toBeNull();
    expect(screen.queryAllByText(TITLE)).toHaveLength(1);
    expect(isWelcomeNoticeSeen("single")).toBe(true);
    flushToastModule();
  });

  it("4. DISCRIMINADOR (c): banner monta a los 9 s, toast renderizado y ya descartado (sigue en estado) → NO hay banner", () => {
    render(<Toaster />);
    notifyDemoWelcomeCredit(CREDIT_COUPLE);

    advance(4000);
    expect(simulateToastAttempt(CREDIT_COUPLE)).not.toBeNull();
    expect(screen.queryByText(TITLE)).not.toBeNull();

    // A los 9 s el toast ya se descartó (7,5 s) pero sigue en el
    // estado de useToast hasta los 11 s (open:false). El banner
    // monta ahora: nunca lo vio vivo.
    advance(5000);
    expect(screen.queryByText(TITLE)).toBeNull();
    render(<WelcomeCreditBanner accountType="couple" />);
    advance(1);
    // La ronda 29 mostraba el banner al montar (delay 0, sonda
    // al mostrar sin nada en el DOM). La r30 lo suprime: el toast
    // fue el toast vivo durante su ventana.
    expect(screen.queryByText("Entendido")).toBeNull();
    expect(bannerVisible()).toBeNull();
    expect(isWelcomeNoticeSeen("couple")).toBe(true);

    advance(4000);
    expect(screen.queryByText("Entendido")).toBeNull();
    flushToastModule();
  });

  it("5. DISCRIMINADOR (d): banner monta a los 9 s, toast llamado pero NUNCA renderizado → se suprime (trade-off documentado)", () => {
    // AMBIGÜEDAD REAL: a los 9 s este estado es IDÉNTICO al del
    // test 4 (toast descartado en el estado, nada en el DOM) — el
    // banner no puede distinguir "renderizado y descartado" de
    // "llamado pero nunca renderizado" si monta después de la
    // ventana. La r30 elige suprimir: un toast en el estado fue el
    // toast vivo durante sus 3,5 s con el <Toaster /> montado en
    // vivo, así que lo más probable es que se viera; y mostrar
    // reabriría el doble observado de la Pareja para cualquier
    // carga de perfil más lenta de 7,5 s. La garantía (el banner
    // SÍ aparece si el toast no se renderiza) se mantiene cuando
    // el banner estaba montado mientras el toast estaba vivo
    // (test 6): ahí el banner lo observó no-renderizar.
    notifyDemoWelcomeCredit(CREDIT_SINGLE);

    advance(4000);
    // Llamado sin <Toaster />: nunca llega al DOM (P-21).
    expect(simulateToastAttempt(CREDIT_SINGLE)).not.toBeNull();
    expect(screen.queryByText(TITLE)).toBeNull();

    advance(5000);
    render(<WelcomeCreditBanner accountType="single" />);
    advance(1);
    expect(screen.queryByText("Entendido")).toBeNull();
    expect(bannerVisible()).toBeNull();
    expect(isWelcomeNoticeSeen("single")).toBe(true);
    flushToastModule();
  });

  it("6. GUARDA (garantía): toast llamado pero NUNCA renderizado, banner montado desde el inicio → el banner SÍ aparece (2050 Pareja)", () => {
    render(<WelcomeCreditBanner accountType="couple" />);
    notifyDemoWelcomeCredit(CREDIT_COUPLE);

    advance(4000);
    // El intento de toast, SIN <Toaster />: el toast se llama,
    // el token se consume, pero nada llega al DOM (P-21). El
    // banner observó toda la ventana en vivo y nunca lo vio.
    expect(simulateToastAttempt(CREDIT_COUPLE)).not.toBeNull();
    expect(peekPendingWelcomeToast()).toBeNull();
    expect(screen.queryByText(TITLE)).toBeNull();

    advance(4000);
    expect(bannerVisible()).not.toBeNull();
    expect(
      screen.getByText("Tu saldo ahora es de 2050 CMPX."),
    ).not.toBeNull();
    flushToastModule();
  });

  it("7. GUARDA: descartar con «Entendido» marca visto — remontar y re-entrar no lo repiten", () => {
    notifyDemoWelcomeCredit(CREDIT_COUPLE);
    const first = render(<WelcomeCreditBanner accountType="couple" />);
    advance(8000);
    expect(bannerVisible()).not.toBeNull();
    expect(
      screen.getByText("Tu saldo ahora es de 2050 CMPX."),
    ).not.toBeNull();

    fireEvent.click(screen.getByText("Entendido"));
    expect(bannerVisible()).toBeNull();
    expect(isWelcomeNoticeSeen("couple")).toBe(true);

    first.unmount();
    render(<WelcomeCreditBanner accountType="couple" />);
    advance(8000);
    expect(bannerVisible()).toBeNull();

    // Reentrada sin crédito nuevo: tampoco.
    first.unmount();
    render(<WelcomeCreditBanner accountType="couple" />);
    advance(8000);
    expect(bannerVisible()).toBeNull();
  });

  it("8. GUARDA: integración DemoWallet anónima — ni con crédito hay banner", async () => {
    anonState.isAnonymous = true;
    notifyDemoWelcomeCredit(CREDIT_SINGLE);
    render(<DemoWallet userId="anon-1" accountType="single" />);
    await act(async () => {});
    advance(8000);
    expect(bannerVisible()).toBeNull();
    expect(screen.getByText(/Billetera desactivada/)).not.toBeNull();
  });

  it("9. GUARDA: registro caduco (>60 s) → sin banner y se borra en silencio", () => {
    window.localStorage.setItem(
      DEMO_WELCOME_NOTICE_KEY,
      JSON.stringify({
        ...CREDIT_SINGLE,
        claimedAt: Date.now() - DEMO_WELCOME_NOTICE_FRESHNESS_MS - 1000,
      }),
    );
    render(<WelcomeCreditBanner accountType="single" />);
    advance(8000);
    expect(bannerVisible()).toBeNull();
    expect(window.localStorage.getItem(DEMO_WELCOME_NOTICE_KEY)).toBeNull();
  });

  it("10. DISCRIMINADOR (e): toast vivo en el estado, aún sin renderizar → el banner espera la gracia (1 s) y luego aparece", () => {
    render(<WelcomeCreditBanner accountType="single" />);
    notifyDemoWelcomeCredit(CREDIT_SINGLE);

    // El toast se llama a los 7,5 s, sin <Toaster /> (no llega
    // al DOM). A los 8 s está vivo en el estado (se descarta a
    // los 11 s) y entró hace 0,5 s: el banner espera a que llegue
    // al DOM antes de decidir.
    advance(7500);
    expect(simulateToastAttempt(CREDIT_SINGLE)).not.toBeNull();
    expect(screen.queryByText(TITLE)).toBeNull();

    advance(500);
    // A los 8 s la ronda 29 ya mostraba el banner; la r30 espera
    // la gracia de renderizado.
    expect(bannerVisible()).toBeNull();

    advance(1000);
    // Gracia pasada (1 s desde que entró en el estado) y sigue
    // sin estar en el DOM: no se renderizó, el banner es la
    // garantía y aparece.
    expect(bannerVisible()).not.toBeNull();
    expect(
      screen.getByText("Tu saldo ahora es de 1300 CMPX."),
    ).not.toBeNull();
    flushToastModule();
  });

  it("11. DISCRIMINADOR (f): el título aparece en el DOM a los 9 s (observer) → el banner visible se esconde", async () => {
    render(<WelcomeCreditBanner accountType="single" />);
    notifyDemoWelcomeCredit(CREDIT_SINGLE);

    advance(8000);
    expect(bannerVisible()).not.toBeNull();

    // Un toast que se renderiza tarde por un camino que el estado
    // no ve (aquí simulado con un nodo DOM directo con el título):
    // el MutationObserver lo caza y el banner cede.
    const node = document.createElement("div");
    node.setAttribute("data-r30-toast-sim", "1");
    node.textContent = TITLE;
    act(() => {
      document.body.appendChild(node);
    });
    // Vaciar la cola de microtareas (MutationObserver).
    await act(async () => {});

    expect(screen.queryByText("Entendido")).toBeNull();
    expect(bannerVisible()).toBeNull();
    // Queda solo el nodo simulado (el toast), no el banner.
    expect(screen.queryAllByText(TITLE)).toHaveLength(1);
    expect(isWelcomeNoticeSeen("single")).toBe(true);
  });

  it("12. GUARDA: supresión por toast renderizado — remontar no resucita el banner (visto persiste)", () => {
    render(<Toaster />);
    notifyDemoWelcomeCredit(CREDIT_COUPLE);

    advance(4000);
    expect(simulateToastAttempt(CREDIT_COUPLE)).not.toBeNull();

    advance(2000);
    const first = render(<WelcomeCreditBanner accountType="couple" />);
    expect(isWelcomeNoticeSeen("couple")).toBe(true);
    expect(bannerVisible()).toBeNull();

    first.unmount();
    render(<WelcomeCreditBanner accountType="couple" />);
    advance(8000);
    expect(bannerVisible()).toBeNull();
    flushToastModule();
  });

  it("13. GUARDA: integración DemoWallet — banner monta a los 6 s con el toast visible (Pareja) → NO hay banner en la billetera", async () => {
    render(<Toaster />);
    // Flujo real: el crédito se acredita en la billetera y luego se
    // notifica (ensureDemoWelcomeCredit hace ambas cosas).
    creditDemoWallet("couple", { cmpx: 50 });
    notifyDemoWelcomeCredit(CREDIT_COUPLE);

    advance(4000);
    expect(simulateToastAttempt(CREDIT_COUPLE)).not.toBeNull();
    expect(screen.queryByText(TITLE)).not.toBeNull();

    // La billetera (y su banner) monta a los 6 s, con el toast
    // aún visible.
    advance(2000);
    render(<DemoWallet userId="demo-user-1" accountType="couple" />);
    await act(async () => {});
    expect(isWelcomeNoticeSeen("couple")).toBe(true);

    advance(2000);
    expect(screen.queryByText("Entendido")).toBeNull();
    expect(bannerVisible()).toBeNull();
    // El saldo de la billetera sigue siendo el correcto (2050).
    expect(screen.getByText("2,050")).not.toBeNull();
    flushToastModule();
  });
});
