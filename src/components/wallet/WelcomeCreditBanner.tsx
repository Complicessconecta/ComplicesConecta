// SPDX-License-Identifier: MIT
// ComplicesConecta v3.9.36 - WelcomeCreditBanner (ronda 29, re-trabajo ronda 30)
// Descripción: banner persistente y descartable del crédito de
// bienvenida +50 CMPX. GARANTÍA PRIMARIA de entrega cuando el toast
// no se vio (o no se renderizó).

import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { useToast } from "@/hooks/useToast";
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
 * Ronda 29 — sonda de entrega del toast (legado, ronda 30).
 *
 * En la ronda 29 la sonda corría en DOS instantes fijos (5 s y al
 * mostrar, 8 s). La ronda 30 la sustituye por observación continua
 * (sonda al montar + MutationObserver + suscripción al estado del
 * toast, ver abajo): dos instantes no bastan — el toast vive en el
 * DOM solo ~4–7,5 s y el banner puede montar a los 6 s (la sonda
 * de los 5 s ni se programaba) o el toast puede llamarse tarde
 * (segunda oportunidad tras una navegación). La constante se
 * conserva exportada por compatibilidad; ya no programa ningún
 * temporizador.
 */
export const WELCOME_CREDIT_TOAST_PROBE_DELAY_MS = 5000;

/**
 * Ronda 30 — gracia de renderizado del toast.
 *
 * Cuando un toast de bienvenida entra en el estado de `useToast`,
 * React/Radix lo llevan al DOM en el mismo commit o un fotograma
 * después. Si la decisión de mostrar cae justo en esa ventana (el
 * toast entró hace < 1 s), el banner espera la gracia y vuelve a
 * comprobar antes de decidir: sin ella, el banner podría mostrarse
 * un instante antes de que el toast llegara al DOM y duplicar.
 * Pasada la gracia sin rastro en el DOM, el toast no se renderizó
 * (P-21) y el banner es la garantía.
 */
export const WELCOME_CREDIT_TOAST_RENDER_GRACE_MS = 1000;

/** Re-comprobación mientras la decisión de mostrar está aplazada. */
const SHOW_RECHECK_MS = 500;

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
 * Ronda 30 — supresión del banner por OBSERVACIÓN CONTINUA.
 *
 * La ronda 29 suprimía el banner con DOS sondas en instantes fijos
 * (5 s y 8 s desde `claimedAt`). El test dirigido del 2026-11-28
 * 10:32–10:42 CST mostró el fallo: en la sesión Pareja el toast
 * SÍ se renderizó y el banner TAMBIÉN apareció (doble
 * notificación). El toast vive en el DOM solo ~4–7,5 s y las dos
 * sondas lo pierden cuando el banner monta tarde (la de los 5 s ni
 * se programa si la edad ya supera 5 s; la de los 8 s llega cuando
 * el toast ya se descartó a los 7,5 s) o cuando el toast se llama
 * tarde (segunda oportunidad tras navegar: se renderiza DESPUÉS de
 * la decisión de las 8 s).
 *
 * Ahora el banner OBSERVA desde que monta hasta que el aviso
 * expira, se descarta o se suprime, por tres vías que se refuerzan:
 *
 * 1. Sonda DOM AL MONTAR (y en cada re-comprobación): si el toast
 *    ya está visible, se suprime de inmediato — caza el montaje
 *    tardío con el toast aún en pantalla.
 * 2. MutationObserver sobre document.body (childList +
 *    characterData, subtree): caza cualquier toast que se renderice
 *    mientras el banner espera, y TAMBIÉN después de mostrarse —
 *    si un toast tardío aparece, el banner se esconde (el toast es
 *    el canal primario; el banner es la garantía, no el reemplazo).
 *    La vía rápida mira solo los nodos añadidos que mencionan el
 *    título; la sonda completa confirma excluyendo el subárbol
 *    propio del banner.
 * 3. Suscripción al estado de `useToast()`: cuando un toast de
 *    bienvenida entra en el estado, la sonda DOM corre de inmediato
 *    (el render sigue al estado en el mismo commit o un fotograma
 *    después) y el banner registra haberlo visto vivo. Mientras un
 *    toast vivo tenga menos de 1 s en el estado, la decisión de
 *    mostrar espera la gracia; pasada sin rastro en el DOM, el
 *    toast no se renderizó (P-21) y el banner aparece.
 *
 * Regla del toast descartado en el estado: un toast de bienvenida
 * con `open: false` que sigue en el estado (dismiss a los 7,5 s,
 * remove a los 11 s) y que este montaje NUNCA vio vivo se trata
 * como entregado — fue el toast vivo durante su ventana completa
 * con el <Toaster /> montado. Si el montaje SÍ lo vio vivo y nunca
 * llegó al DOM, no se renderizó y el banner aparece (esa
 * distinción preserva la garantía de la ronda 29: "toast llamado
 * pero nada en el DOM → banner").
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
 * reemplazo. Si el toast se mostró, la observación lo ve en el DOM
 * y este componente no renderiza nada.
 *
 * Límite honesto (r30): si el perfil se abre por PRIMERA vez más
 * de ~11 s después del crédito, el toast ya salió del DOM Y del
 * estado de `useToast` (remove a los 11 s) y no queda ninguna señal
 * observable de que se renderizó: el banner muestra por la
 * garantía y puede duplicar. Inferirlo del token del toast (ya
 * consumido) se descartó a propósito: suprimiría el banner en el
 * caso P-21 (toast llamado pero nunca renderizado) con montaje
 * tardío, que es justo el fallo que la garantía existe para evitar.
 * Un toast descartado a mano por el usuario antes de que el banner
 * lo observara ya no está en el DOM y el banner aparecerá — en el
 * móvil el botón de cierre del toast es invisible hasta hover/focus
 * y ese camino es marginal; el banner sigue siendo descartable.
 */
export function WelcomeCreditBanner({
  accountType,
}: {
  accountType: DemoAccountType;
}) {
  const [detail, setDetail] = useState<DemoWelcomeNotice | null>(null);
  // La suscripción al estado del toast es solo UNA de las tres vías
  // de observación (sonda DOM + MutationObserver son las otras dos):
  // si el hook viene mockeado parcialmente (sin `toasts`, como en
  // los tests r14 del botón de mint) la suscripción queda inerte
  // en vez de romper el render de toda la billetera.
  const { toasts: storeToasts } = useToast();
  const toasts = Array.isArray(storeToasts) ? storeToasts : [];
  const rootRef = useRef<HTMLDivElement | null>(null);
  const showTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recheckTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const observerRef = useRef<MutationObserver | null>(null);
  /** ¿Este montaje vio alguna vez el toast de bienvenida VIVO (open) en el estado? */
  const observedLiveToastRef = useRef(false);
  /** ¿Cuándo entró en el estado el toast vivo actual (gracia de renderizado)? */
  const liveToastSinceRef = useRef<number | null>(null);
  /** Decisión tomada: el banner ya se mostró o ya se suprimió. */
  const decidedRef = useRef<"shown" | "suppressed" | null>(null);
  /** Descartado por el usuario: no volver a observar ni a mostrar. */
  const dismissedRef = useRef(false);

  const clearTimers = useCallback(() => {
    if (showTimerRef.current) {
      clearTimeout(showTimerRef.current);
      showTimerRef.current = null;
    }
    if (recheckTimerRef.current) {
      clearTimeout(recheckTimerRef.current);
      recheckTimerRef.current = null;
    }
  }, []);

  const stopObserver = useCallback(() => {
    if (observerRef.current) {
      observerRef.current.disconnect();
      observerRef.current = null;
    }
  }, []);

  /** Marca visto, oculta el banner y detiene toda observación. */
  const suppress = useCallback(
    (reason: string, balance: number | null = null) => {
      // Ronda 28, bloque B: diagnóstico del pipeline del toast.
      console.info(
        "[toast-diag] banner suppressed,",
        reason,
        accountType,
        balance,
      );
      markWelcomeNoticeSeen(accountType);
      decidedRef.current = "suppressed";
      setDetail(null);
      clearTimers();
      stopObserver();
    },
    [accountType, clearTimers, stopObserver],
  );

  /**
   * ¿El toast de bienvenida está RENDERIZADO en el DOM (fuera del
   * subárbol propio)? Es la única prueba de entrega: `toast()`
   * llamado ≠ toast visto. Si lo está, suprime el banner (también
   * cuando ya estaba visible: un toast tardío desplaza al banner).
   * Solo suprime si hay un registro del aviso para este tipo de
   * cuenta: sin registro no hay nada que suprimir ni que marcar.
   */
  const checkRendered = useCallback((): boolean => {
    const notice = peekWelcomeNotice();
    if (!notice || notice.accountType !== accountType) return false;
    if (!isWelcomeCreditToastInDom(rootRef.current)) return false;
    suppress("toast seen in DOM", notice.balance);
    return true;
  }, [accountType, suppress]);

  /** Toast de bienvenida actualmente en el estado de `useToast` (vivo o descartado). */
  const welcomeToastInStore = useCallback(() => {
    return toasts.find((t) => t.title === WELCOME_CREDIT_TITLE) ?? null;
  }, [toasts]);

  // `evaluate` se invoca desde temporizadores y desde el observer:
  // el ref siempre apunta a la última versión (sincronizado en el
  // efecto sin dependencias de abajo).
  const evaluateRef = useRef<() => void>(() => {});
  const scheduleShowTimer = useCallback((delayMs: number) => {
    if (showTimerRef.current) clearTimeout(showTimerRef.current);
    showTimerRef.current = setTimeout(
      () => {
        showTimerRef.current = null;
        evaluateRef.current();
      },
      Math.max(0, delayMs),
    );
  }, []);

  const scheduleRecheck = useCallback(() => {
    if (recheckTimerRef.current) return;
    recheckTimerRef.current = setTimeout(() => {
      recheckTimerRef.current = null;
      evaluateRef.current();
    }, SHOW_RECHECK_MS);
  }, []);

  /**
   * Decisión de mostrar (o de seguir esperando). Se invoca al
   * montar, al llegar el evento de crédito, en cada cambio del
   * estado de toasts, en cada mutación del DOM que pueda ser el
   * toast y al disparar los temporizadores. El retardo a 8 s es un
   * objetivo absoluto desde `claimedAt` (no desde ahora), así que
   * reprogramarlo no desplaza la decisión.
   */
  const evaluate = useCallback(() => {
    if (decidedRef.current === "suppressed" || dismissedRef.current) return;

    // 1. Toast renderizado → entregado → suprimir (también si el
    //    banner ya estaba visible: el toast tardío lo desplaza).
    if (checkRendered()) return;

    // Ya visible y sin toast en el DOM: nada más que decidir.
    if (decidedRef.current === "shown") return;

    const notice = peekWelcomeNotice();
    if (
      !notice ||
      notice.accountType !== accountType ||
      isWelcomeNoticeSeen(notice.accountType)
    ) {
      return;
    }
    const age = Date.now() - notice.claimedAt;
    if (age >= DEMO_WELCOME_NOTICE_FRESHNESS_MS) return;

    // 2. Antes de la ventana (8 s): programar la decisión para
    //    entonces (el observer y la suscripción al estado siguen
    //    vigilando mientras tanto).
    if (age < WELCOME_CREDIT_BANNER_DELAY_MS) {
      scheduleShowTimer(WELCOME_CREDIT_BANNER_DELAY_MS - age);
      return;
    }

    // 3. En/tras la ventana: puertas de la decisión de mostrar.
    const live = welcomeToastInStore();
    if (live && live.open !== false) {
      // Un toast vivo acaba de entrar en el estado: puede estar a
      // un fotograma de llegar al DOM. Esperar la gracia y volver
      // a comprobar; pasada sin rastro en el DOM, no se renderizó.
      const since = liveToastSinceRef.current ?? Date.now();
      if (Date.now() - since < WELCOME_CREDIT_TOAST_RENDER_GRACE_MS) {
        scheduleRecheck();
        return;
      }
    }
    if (live && live.open === false && !observedLiveToastRef.current) {
      // Descartado en el estado y este montaje nunca lo vio vivo:
      // tuvo su ventana completa antes de que el banner existiera.
      // Fue el toast vivo durante 3,5 s con el <Toaster /> montado:
      // tratarlo como entregado (ver el comentario del componente).
      suppress("dismissed toast never observed live", notice.balance);
      return;
    }

    // 4. Mostrar: marcar visto y renderizar.
    // Ronda 28, bloque B: diagnóstico del pipeline del toast.
    console.info(
      "[toast-diag] banner shown",
      notice.accountType,
      notice.balance,
    );
    markWelcomeNoticeSeen(notice.accountType);
    decidedRef.current = "shown";
    setDetail(notice);
  }, [
    accountType,
    checkRendered,
    scheduleRecheck,
    scheduleShowTimer,
    suppress,
    welcomeToastInStore,
  ]);

  useEffect(() => {
    evaluateRef.current = evaluate;
  });

  /**
   * Vía rápida del observer: ¿este nodo (o su texto) menciona el
   * título del toast? Un toast que se renderiza siempre añade un
   * nodo con ese texto o muta un nodo de texto a él. El subárbol
   * propio del banner se excluye: su título es el mismo texto.
   */
  const nodeMentionsTitle = useCallback((node: Node): boolean => {
    if (node.nodeType === Node.TEXT_NODE) {
      if (rootRef.current && rootRef.current.contains(node)) return false;
      return !!node.textContent?.includes(WELCOME_CREDIT_TITLE);
    }
    if (node.nodeType === Node.ELEMENT_NODE) {
      if (rootRef.current && rootRef.current.contains(node)) return false;
      return !!(node as Element).textContent?.includes(WELCOME_CREDIT_TITLE);
    }
    return false;
  }, []);

  const ensureObserver = useCallback(() => {
    if (
      typeof MutationObserver === "undefined" ||
      typeof document === "undefined" ||
      !document.body
    ) {
      return;
    }
    if (observerRef.current) return;
    if (decidedRef.current === "suppressed" || dismissedRef.current) return;
    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === "childList") {
          for (const node of Array.from(mutation.addedNodes)) {
            if (nodeMentionsTitle(node)) {
              // La sonda completa (con exclusión del subárbol
              // propio) confirma y suprime si es el toast.
              evaluateRef.current();
              return;
            }
          }
        } else if (mutation.type === "characterData") {
          if (nodeMentionsTitle(mutation.target)) {
            evaluateRef.current();
            return;
          }
        }
      }
    });
    observer.observe(document.body, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    observerRef.current = observer;
  }, [nodeMentionsTitle]);

  // Suscripción al estado del toast: un toast de bienvenida que
  // entra en el estado es el aviso de que puede renderizarse en
  // cualquier momento — registrar haberlo visto vivo (para la
  // regla del descartado) y correr la sonda DOM de inmediato.
  useEffect(() => {
    const live = toasts.find((t) => t.title === WELCOME_CREDIT_TITLE);
    if (live && live.open !== false) {
      if (!observedLiveToastRef.current) {
        observedLiveToastRef.current = true;
        liveToastSinceRef.current = Date.now();
      }
    } else if (!live) {
      liveToastSinceRef.current = null;
    }
    evaluate();
  }, [toasts, evaluate]);

  useEffect(() => {
    ensureObserver();
    // Sonda al montar: caza un toast que ya esté visible.
    evaluate();
    // El crédito puede dispararse con el perfil ya montado
    // (restauración de sesión al arrancar): reprogramar el chequeo.
    const onCredit = () => evaluateRef.current();
    window.addEventListener(DEMO_WELCOME_CREDIT_EVENT, onCredit);
    return () => {
      clearTimers();
      stopObserver();
      window.removeEventListener(DEMO_WELCOME_CREDIT_EVENT, onCredit);
    };
  }, [ensureObserver, evaluate, clearTimers, stopObserver]);

  if (!detail) return null;

  const handleDismiss = () => {
    // Ronda 28, bloque B: diagnóstico del pipeline del toast.
    console.info("[toast-diag] banner dismissed", detail.accountType);
    // Defensa: el visto ya se marcó al mostrar; esto es no-op
    // si no queda nada.
    markWelcomeNoticeSeen(detail.accountType);
    dismissedRef.current = true;
    decidedRef.current = "suppressed";
    clearTimers();
    stopObserver();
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
