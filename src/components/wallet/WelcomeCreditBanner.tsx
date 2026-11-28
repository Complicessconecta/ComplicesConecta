// SPDX-License-Identifier: MIT
// ComplicesConecta v3.9.36 - WelcomeCreditBanner (ronda 29)
// Descripción: banner persistente y descartable del crédito de
// bienvenida +50 CMPX. GARANTÍA PRIMARIA de entrega cuando el toast
// no se vio (o no se renderizó).

import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import {
  DEMO_WELCOME_CREDIT_EVENT,
  DEMO_WELCOME_NOTICE_FRESHNESS_MS,
  isWelcomeNoticeSeen,
  markWelcomeNoticeSeen,
  peekWelcomeNotice,
  type DemoAccountType,
  type DemoWelcomeNotice,
} from "@/lib/demo-wallet";

/**
 * Ronda 29 — ventana tras la cual el banner puede aparecer.
 *
 * El toast de +50 CMPX tiene un diferido de 4 s
 * (`DEMO_WELCOME_CREDIT_TOAST_DELAY_MS`, MainLayout) y una vida
 * visible de 3,5 s (`TOAST_REMOVE_DELAY`, useToast): 7,5 s desde el
 * crédito hasta que el toast ya no puede estar visible. El banner
 * espera 8 s (7,5 s + 0,5 s de margen) antes de mostrarse, para
 * que el toast — primer intento y segunda oportunidad, ambos con
 * el mismo diferido de 4 s — tenga su oportunidad primero y el
 * banner nunca duplique un aviso que sí se mostró.
 *
 * Si el componente monta cuando el registro ya tiene más de 8 s
 * (reload tardío, navegación tardía al perfil), el retardo es 0:
 * la ventana del toast ya pasó y el banner aparece de inmediato.
 * El retardo nunca supera la frescura restante del registro
 * (60 s): un chequeo programado más allá de la caducidad no
 * encontraría nada.
 */
export const WELCOME_CREDIT_BANNER_DELAY_MS = 8000;

/**
 * Ronda 29 — sonda de entrega del toast.
 *
 * El toast de +50 CMPX falló 3 rondas seguidas en vivo y en la
 * ronda 28 falló TAMBIÉN el banner, porque ambos leían la MISMA
 * marca: el intento de toast la consumía al LLAMAR a `toast()`
 * (4 s) aunque el toast no se renderizara nunca, y el banner a
 * los 8 s ya no encontraba nada. `toast()` llamado ≠ toast visto:
 * ningún estado del módulo de toasts distingue "llamado" de
 * "renderizado". La única señal observable de que el toast llegó
 * al usuario es su presencia en el DOM (el viewport Radix vive
 * en flujo al inicio de <main>, en el mismo documento que este
 * banner). La sonda se hace 1 s después del intento (5 s desde
 * el crédito: el toast, si se renderizó, ya está en el DOM) y
 * OTRA VEZ justo antes de mostrar el banner (8 s: caza un
 * intento tardío, p. ej. segunda oportunidad tras navegación
 * tardía). Si el toast está en el DOM, fue entregado: se marca
 * visto y NO hay banner. Si no está, el toast nunca se
 * renderizó y el banner es la garantía.
 *
 * El título del toast y el del banner son el mismo texto, así que
 * la sonda excluye el subárbol propio del banner (por `rootRef`):
 * cuando la sonda corre, el banner aún no se ha mostrado, pero
 * la exclusión lo hace robusto aunque el orden cambie.
 */
export const WELCOME_CREDIT_TOAST_PROBE_DELAY_MS = 5000;

/** Título exacto del toast +50 CMPX (MainLayout) y de este banner. */
export const WELCOME_CREDIT_TITLE = "🎁 +50 CMPX de bienvenida";

export function isWelcomeCreditToastInDom(
  excludeRoot: HTMLElement | null,
): boolean {
  if (typeof document === "undefined" || !document.body) return false;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node: Text | null;
  while ((node = walker.nextNode() as Text | null)) {
    if (node.textContent?.includes(WELCOME_CREDIT_TITLE)) {
      // El mismo título lo renderiza el banner: fuera de su subárbol.
      if (excludeRoot && excludeRoot.contains(node)) continue;
      return true;
    }
  }
  return false;
}

/**
 * Ronda 29 — banner persistente del crédito de bienvenida.
 *
 * El toast de +50 CMPX falló 3 rondas seguidas en vivo en el primer
 * inicio como Single (tests dirigidos de las PR #87, #88 y #89: toast
 * de demo sí, +50 no, saldo correcto 1,300; la segunda oportunidad
 * de la ronda 27 tampoco funcionó al recargar en el test del PR #89)
 * mientras la Pareja sí lo veía; en la ronda 28 falló TAMBIÉN el
 * banner (PR #90: ni toast ni banner en ninguna sesión). La entrega
 * está probada en unit tests con discriminación dos veces, pero en
 * vivo el toast no llega al DOM en el primer inicio — y un aviso que
 * se puede perder por tiempos es el UI equivocado para un crédito
 * que el usuario acaba de ganar. Este banner es la garantía PRIMARIA:
 * si el toast no se mostró (ni se renderizó), el usuario VE su
 * crédito aquí, en la billetera, hasta que lo descarta.
 *
 * Semántica exactamente-una-vez (r29, ver demo-wallet.ts): el banner
 * lee el REGISTRO DEL AVISO (`cc_demo_welcome_notice_v1`), una marca
 * distinta del token de intento del toast
 * (`cc_demo_welcome_toast_pending_v1`). El toast consume SU token al
 * llamar a `toast()` y NUNCA toca este registro: un toast invisible
 * ya no puede devorar el aviso. El banner solo aparece si el
 * registro sigue presente y fresco tras la ventana del toast (8 s),
 * y marca VISTO al mostrarse — no al descartar — porque si solo se
 * marcara al descartar, una navegación con el banner visible
 * reprogramaría la segunda oportunidad del toast y el usuario vería
 * el aviso dos veces (banner + toast). La marca de visto
 * (`cc_demo_welcome_notice_seen_v1`, por tipo de cuenta) también se
 * escribe si la sonda encuentra el toast en el DOM (el toast SÍ se
 * mostró: no hay banner) y al descartar (defensa, no-op si ya se
 * marcó al mostrar). Un remontaje, una reentrada o una navegación
 * posterior nunca repiten: el registro ya está marcado visto y un
 * crédito reclamado no vuelve a escribirlo. Registro caduco (>60 s)
 * o corrupto: `peek` lo borra en silencio y no hay banner.
 * Anonymous: nunca se escribe el registro (sin billetera hasta
 * verificar) y además DemoWallet ni siquiera renderiza este
 * componente en su rama anónima — doble guarda.
 *
 * El toast como primer intento (diferido 4 s + segunda oportunidad,
 * rondas 26/27) queda INTACTO: el banner es la garantía, no el
 * reemplazo. Si el toast se mostró, la sonda lo ve en el DOM y este
 * componente no renderiza nada.
 *
 * Límite honesto: la sonda ve el toast mientras está en el DOM. Un
 * toast descartado a mano por el usuario antes de la sonda (5 s)
 * ya no está en el DOM y el banner aparecerá a los 8 s — en el
 * móvil el botón de cierre del toast es invisible hasta hover/focus
 * y ese camino es marginal; el banner sigue siendo descartable.
 */
export function WelcomeCreditBanner({
  accountType,
}: {
  accountType: DemoAccountType;
}) {
  const [detail, setDetail] = useState<DemoWelcomeNotice | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const probeRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimers = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (probeRef.current) {
      clearTimeout(probeRef.current);
      probeRef.current = null;
    }
  }, []);

  const scheduleCheck = useCallback(() => {
    clearTimers();
    const notice = peekWelcomeNotice();
    if (!notice) return;
    // El registro es del último crédito: solo vale para su propio
    // tipo de cuenta (Single 1300 / Pareja 2050 son créditos
    // distintos; un cambio de cuenta no hereda el aviso de la otra).
    if (notice.accountType !== accountType) return;
    if (isWelcomeNoticeSeen(notice.accountType)) return;
    const age = Date.now() - notice.claimedAt;
    // Sonda de entrega del toast (5 s desde el crédito): si el
    // toast está en el DOM, fue entregado — marcar visto y no hay
    // banner. Solo se programa si la ventana aún está por delante.
    const probeDelay = WELCOME_CREDIT_TOAST_PROBE_DELAY_MS - age;
    if (probeDelay > 0) {
      probeRef.current = setTimeout(() => {
        probeRef.current = null;
        if (isWelcomeCreditToastInDom(rootRef.current)) {
          // Ronda 29, bloque A: diagnóstico del pipeline del toast.
          // (no-console está en "off" en eslint.config.ts: el log va
          // directo a consola para que sea visible en el preview.)
          console.info(
            "[toast-diag] banner suppressed, toast seen in DOM",
            notice.accountType,
            notice.balance,
          );
          markWelcomeNoticeSeen(notice.accountType);
        }
      }, probeDelay);
    }
    const delay = Math.max(
      0,
      Math.min(
        WELCOME_CREDIT_BANNER_DELAY_MS - age,
        DEMO_WELCOME_NOTICE_FRESHNESS_MS - age,
      ),
    );
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      // Sonda al mostrar: un intento tardío (segunda oportunidad
      // tras navegación tardía) aún visible ahora también es un
      // toast entregado — marcar visto y no duplicar.
      if (isWelcomeCreditToastInDom(rootRef.current)) {
        console.info(
          "[toast-diag] banner suppressed at show time, toast in DOM",
          notice.accountType,
          notice.balance,
        );
        markWelcomeNoticeSeen(notice.accountType);
        return;
      }
      const current = peekWelcomeNotice();
      if (
        !current ||
        current.accountType !== accountType ||
        isWelcomeNoticeSeen(current.accountType)
      ) {
        return;
      }
      // Ronda 28, bloque B: diagnóstico del pipeline del toast.
      console.info(
        "[toast-diag] banner shown",
        current.accountType,
        current.balance,
      );
      markWelcomeNoticeSeen(current.accountType);
      setDetail(current);
    }, delay);
  }, [accountType, clearTimers]);

  useEffect(() => {
    scheduleCheck();
    // El crédito puede dispararse con el perfil ya montado
    // (restauración de sesión al arrancar): reprogramar el chequeo.
    const onCredit = () => scheduleCheck();
    window.addEventListener(DEMO_WELCOME_CREDIT_EVENT, onCredit);
    return () => {
      clearTimers();
      window.removeEventListener(DEMO_WELCOME_CREDIT_EVENT, onCredit);
    };
  }, [scheduleCheck, clearTimers]);

  if (!detail) return null;

  const handleDismiss = () => {
    // Ronda 28, bloque B: diagnóstico del pipeline del toast.
    console.info("[toast-diag] banner dismissed", detail.accountType);
    // Defensa: el visto ya se marcó al mostrar; esto es no-op
    // si no queda nada.
    markWelcomeNoticeSeen(detail.accountType);
    setDetail(null);
  };

  return (
    <div
      ref={rootRef}
      role="status"
      className="flex items-start gap-3 p-4 bg-emerald-500/15 border border-emerald-400/50 rounded-lg shadow-lg"
    >
      <div className="flex-1 min-w-0">
        <p className="text-base font-semibold text-emerald-900 dark:text-emerald-100">
          {WELCOME_CREDIT_TITLE}
        </p>
        <p className="text-sm text-emerald-800 dark:text-emerald-200/90 mt-1">
          {detail.balance !== null
            ? `Tu saldo ahora es de ${detail.balance} CMPX.`
            : "Se acreditaron 50 CMPX a tu cartera."}
        </p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={handleDismiss}
          className="px-3 py-1.5 text-sm font-semibold text-emerald-900 dark:text-emerald-100 bg-emerald-500/25 hover:bg-emerald-500/40 rounded-md transition-colors"
        >
          Entendido
        </button>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Cerrar aviso de bienvenida"
          className="p-1.5 text-emerald-800 dark:text-emerald-200/90 hover:bg-emerald-500/25 rounded-md transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
