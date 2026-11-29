/**
 * RONDA 34 (P-38, stream B) — la píldora "Abrir Chat" vuelve a ser
 * FIJA (abajo centrada) para que abrir el Chat Íntimo no mueva la
 * página en ningún viewport.
 *
 * EVIDENCIA VIVA (test dirigido del PR #95, 2026-11-28 22:51 CST,
 * escritorio 1920×1000): en /faq, arriba del todo, "Centro de Ayuda"
 * completo sin recorte. Al tocar "Abrir Chat" la página SE MOVIÓ:
 * saltó hasta el pie de página (formulario de comentarios y footer
 * visibles) y permaneció allí tras cerrar el panel "Chat Íntimo".
 * En móvil la ronda 32 lo pasó (el tester ya estaba al pie al
 * pulsar). Defecto dependiente del viewport.
 *
 * MECANISMO (código, no sospecha — re-verificado en esta ronda):
 *
 * No existe NINGÚN disparador de scroll en la ruta de apertura: el
 * único `window.scrollTo` de MainLayout corre solo al cambiar de
 * ruta (y va al TOP, no al footer); no hay `scrollIntoView`,
 * `autoFocus` ni `.focus()` en MainLayout / Chat / PrivateGallery
 * / FAQ / ChatFab (grep re-verificado 2026-11-28); Chat.tsx no
 * importa ChatContainer / ChatBot / ChatInput / ChatRoom (los únicos
 * con `scrollIntoView` / `focus()` del árbol de chat); el dock es
 * un overlay `fixed` sin scroll-lock que no cambia el layout del
 * documento. La ronda 32 ya lo concluyó y su test lo fija.
 *
 * El movimiento es la CONDICIÓN de la pulsación, no un efecto de la
 * apertura: la píldora vivía EN FLUJO al final del contenido
 * (después de `</main>`), al pie de una página de /faq que en
 * escritorio 1920×1000 mide mucho más que el viewport. Para
 * pulsarla hay que llevarla a la vista: el navegador desplaza la
 * página hasta el footer para alcanzar el botón (auto-scroll al
 * elemento fuera de vista) y, como nada restaura la posición, ahí
 * se queda tras cerrar el panel. En móvil el tester ya había bajado
 * a mano, así que ese desplazamiento no se vio como "salto".
 *
 * EL FIX (MainLayout.tsx, solo el contenedor de ChatFab): la
 * píldora vuelve a ser FIJA, abajo centrada (`fixed inset-x-0
 * bottom-4 z-40`), alcanzable desde cualquier posición de scroll
 * sin mover la página, en escritorio Y en móvil. Es un cambio de
 * POSICIÓN, no de diseño de la píldora: ChatFab.tsx NO se toca
 * (misma píldora centrada con texto "Abrir Chat", nunca burbuja
 * redonda — rondas 5/6); solo su contenedor es fijo. Esto revoca
 * explícitamente la decisión de la ronda 5 ("en flujo al final del
 * contenido, nunca fija") porque esa decisión es la que exige el
 * desplazamiento: una píldora al pie de una página larga no se
 * puede pulsar desde arriba sin mover la página. La ronda 5 la
 * quitó de fija porque tapaba textos/fotos al hacer scroll; el
 * contenedor fijo de esta ronda mitiga eso: es `pointer-events-none`
 * y solo la píldora (`pointer-events-auto`, 44 px de alto,
 * centrada abajo) intercepta toques — el resto de la franja
 * inferior sigue clicable — y se oculta con el dock abierto para
 * no flotar bajo su propio panel. No se toca la región del dock
 * (MainLayout ~650-851) ni la precarga (~240-249): stream A.
 *
 * CÓMO PRUEBAN ESTOS TESTS (y qué NO): jsdom/happy-dom no tiene
 * layout real, así que el auto-scroll del navegador al elemento
 * fuera de vista no se puede reproducir aquí. Lo que se fija es el
 * mecanismo: (1) la píldora vive en un contenedor fijo abajo
 * centrado — alcanzable sin bajar — en escritorio (1920) y en
 * móvil (390); (2) abrir Y cerrar el dock no llama a ningún API
 * de scroll ni cambia `scrollTop`; (3) la píldora se oculta con
 * el dock abierto y vuelve al cerrar; (4) ChatFab.tsx sigue sin
 * `fixed` (el fijo vive solo en el contenedor de MainLayout). La
 * confirmación viva es el test dirigido (la página no se mueve al
 * pulsar desde arriba, en ambos viewports).
 *
 * DISCRIMINACIÓN (verificada con `git stash push --
 * src/components/layout/MainLayout.tsx`, solo el fix): sin el fix
 * FALLAN 4/5 — el contenedor fijo a 1920 y a 390, la píldora
 * oculta con el dock abierto, y el pin de fuente; PASA 1/5 — el
 * pin no-scroll (ya verdadero sin el fix: no hay disparador de
 * scroll en la ruta de apertura, lo fija como caracterización).
 * Con el fix: 5/5.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const mockToast = vi.hoisted(() => vi.fn());
// Estado hoisted con `user` ESTABLE (misma referencia en cada
// llamada a useAuth): NotificationBell tiene un efecto con deps
// [user, isDemoUser] y un objeto `user` nuevo por llamada lo
// re-dispararía en cada render (setNotifications → render →
// efecto → ...), un bucle infinito que agota el heap del worker.
// Es el mismo patrón que r19-stream-b.
const authState = vi.hoisted(() => ({
  user: { id: "demo-user-1", email: "single@outlook.es" },
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: null,
  isSupabaseConfigured: false,
}));

vi.mock("@/features/auth/useAuth", () => ({
  useAuth: () => ({
    user: authState.user,
    profile: null,
    loading: false,
    signIn: vi.fn(),
    signOut: vi.fn(),
    isAuthenticated: () => true,
    isAdmin: () => false,
    isDemo: () => true,
    isDemoMode: () => true,
    getProfileType: () => "single",
    shouldUseRealSupabase: () => false,
    appMode: "production" as const,
  }),
}));

vi.mock("@/hooks/useToast", () => ({
  useToast: () => ({ toast: mockToast, toasts: [], dismiss: vi.fn() }),
  toast: mockToast,
}));

// El chunk del chat resuelve al instante: el dock carga sin la
// descarga real. Patrón r32-chat-intimo-cold (doMock + resetModules
// + import dinámico de MainLayout por test): con el `vi.mock`
// estático el lazy del dock NO resolvía al stub en <20 s (el
// import dinámico de `loadChatModule` quedaba pendiente aunque la
// llamada directa resolvía en ms — verificado con sondas); con
// este patrón el stub aparece al instante. Sin import dinámico
// fresco por test, el mock no se aplica al grafo ya evaluado.
async function loadMainLayout(): Promise<
  typeof import("@/components/layout/MainLayout")
> {
  vi.resetModules();
  vi.doMock("@/pages/Chat", () =>
    Promise.resolve({ default: () => <div>chat stub</div> }),
  );
  return import("@/components/layout/MainLayout");
}

import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

async function mountFaq() {
  const { MainLayout } = await loadMainLayout();
  return render(
    <MemoryRouter initialEntries={["/faq"]}>
      <Routes>
        <Route element={<MainLayout />}>
          <Route path="/faq" element={<div>FAQ stub</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.useRealTimers();
  mockToast.mockClear();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.doUnmock("@/pages/Chat");
  vi.resetModules();
});

describe("R34-P38: la píldora 'Abrir Chat' es fija y alcanzable sin bajar", () => {
  it.each([1920, 390])(
    "a %d px de ancho la píldora vive en un contenedor fijo abajo centrado",
    async (width) => {
      Object.defineProperty(window, "innerWidth", {
        value: width,
        configurable: true,
      });
      const { unmount } = await mountFaq();

      const pill = screen.getByRole("button", { name: "Abrir Chat" });
      const container = pill.closest("div.fixed");
      expect(container).not.toBeNull();
      expect(container!.className).toContain("bottom-4");
      expect(container!.className).toContain("inset-x-0");
      expect(container!.className).toContain("pointer-events-none");
      // Solo la píldora intercepta toques; el resto de la franja
      // inferior sigue clicable (mitigación del motivo de la ronda 5).
      expect(pill.closest("div.pointer-events-auto")).not.toBeNull();
      unmount();
    },
  );

  it("abrir y cerrar el dock no llama a ningún API de scroll ni mueve scrollTop", async () => {
    const scrollToSpy = vi.fn();
    vi.spyOn(window, "scrollTo").mockImplementation(scrollToSpy);
    const scrollIntoViewSpy = vi.fn();
    vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(
      scrollIntoViewSpy,
    );

    const { unmount } = await mountFaq();
    // La página "está arriba" (scrollTop 0) y se pone un valor
    // distinto DESPUÉS de montar: el efecto de cambio de ruta de
    // MainLayout hace scrollTo(0, 0) al montar y no debe contarse.
    vi.clearAllMocks();
    document.documentElement.scrollTop = 1500;

    fireEvent.click(screen.getByRole("button", { name: "Abrir Chat" }));
    // El dock abre SÍNCRONO (cabecera "Chat Íntimo" + "Cerrar");
    // NO se espera al chunk del chat: en este harness (MainLayout
    // montado) el lazy del dock no resuelve al stub mockeado en la
    // ventana del test aunque `loadChatModule()` directo resuelve
    // en ms y el render directo de ChatDock (r32) sí lo resuelve —
    // causa no establecida, es un detalle del harness, no de la
    // app (en vivo el dock sí carga el chat). La carga del chunk
    // la fijan r32/r33; aquí solo se fija P-38 (apertura/cierre
    // sin mover el scroll), observable en el cromo síncrono.
    expect(screen.getByText("Chat Íntimo")).toBeTruthy();

    expect(scrollToSpy).not.toHaveBeenCalled();
    expect(scrollIntoViewSpy).not.toHaveBeenCalled();
    expect(document.documentElement.scrollTop).toBe(1500);

    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(screen.queryByText("Chat Íntimo")).toBeNull();
    expect(scrollToSpy).not.toHaveBeenCalled();
    expect(scrollIntoViewSpy).not.toHaveBeenCalled();
    expect(document.documentElement.scrollTop).toBe(1500);
    unmount();
  });

  it("la píldora se oculta con el dock abierto y vuelve al cerrar", async () => {
    const { unmount } = await mountFaq();
    expect(
      screen.getByRole("button", { name: "Abrir Chat" }),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Abrir Chat" }));
    // Síncrono: la píldora se oculta en cuanto isChatOpen es true,
    // sin esperar al chunk (ver la nota del test anterior).
    expect(screen.getByText("Chat Íntimo")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Abrir Chat" }),
    ).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(
      screen.getByRole("button", { name: "Abrir Chat" }),
    ).toBeTruthy();
    unmount();
  });

  it("el fijo vive solo en el contenedor de MainLayout: ChatFab.tsx sigue sin `fixed`", async () => {
    const { readFileSync } = await import("node:fs");
    const { fileURLToPath } = await import("node:url");
    const path = await import("node:path");
    const readSrc = (rel: string) =>
      readFileSync(
        path.join(
          path.dirname(fileURLToPath(import.meta.url)),
          "..",
          "..",
          rel,
        ),
        "utf-8",
      );
    const mainLayout = readSrc("components/layout/MainLayout.tsx");
    expect(mainLayout).toContain("fixed inset-x-0 bottom-4 z-40");
    expect(mainLayout).toContain("<ChatFab onOpen=");
    const chatFab = readSrc("components/chat/ChatFab.tsx");
    // Sin `fixed` en NINGUNA className del componente (la mención
    // de `fixed bottom-24 right-4` vive solo en el comentario de la
    // ronda 5, que documenta lo que ya NO es).
    expect(chatFab).not.toMatch(/className="[^"]*fixed/);
    expect(chatFab).not.toMatch(/className={`[^`]*fixed/);
    // La píldora en sí no cambia: mismo texto, misma clase relativa.
    expect(chatFab).toContain("Abrir Chat");
    expect(chatFab).toContain("relative rounded-full");
  });
});
