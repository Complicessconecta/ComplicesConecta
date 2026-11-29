/**
 * Ronda 32 — stream B (Block M2 + Block T): el ancla #modelo-moderacion
 * no aterriza en la §8 + el checkbox del modal de moderador no enlaza
 * a los Términos + falta la cláusula de abandono en la §8.
 *
 * Evidencia viva (test dirigido del PR #93, 2026-11-28 18:35–18:45 CST):
 * cargar /terms#modelo-moderacion directo abre arriba (§1), incluso
 * tras recargar; y el modal "Solicitud para Moderador" (vía "Ser
 * Moderador / Aplicar Ahora") tiene el checkbox "Acepto los términos
 * y condiciones para moderadores..." con el texto en plano, sin enlace.
 *
 * Causa M2 (ancla): React Router no hace scroll nativo al hash, y
 * nada en la app lo gestiona para /terms (grep: solo ProfileSingle /
 * ProfileCouple leen location.hash, para #wallet). Además Terms es
 * lazy: en carga directa el navegador no encuentra el elemento al
 * parsear, y MainLayout.tsx:280-282 hace window.scrollTo(0, 0) en cada
 * cambio de pathname — efecto padre, corre DESPUÉS del efecto hijo —
 * así que un efecto de montaje simple en Terms quedaría anulado.
 * Fix: efecto en Terms sobre location.hash que desplaza a la sección
 * de inmediato Y re-desplaza en el siguiente tick (tras el scrollTo
 * de MainLayout). Sin tocar MainLayout (Stream A) ni App.tsx.
 *
 * Causa M2 (modal): el componente es ModeratorApplicationForm
 * (src/components/forms/ModeratorApplicationForm.tsx:215 "Solicitud
 * para Moderador", renderizado como modal por HomeModalsManager.tsx:75),
 * NO Careers.tsx (que ya enlaza en :317 y :511). Su checkbox
 * (:345-357) tiene el texto en plano. Fix: enlazar "términos y
 * condiciones" a /terms#modelo-moderacion, mismo patrón que Careers.
 * (La página /moderator-request — ModeratorRequest.tsx:529-548 — tiene
 * el mismo defecto en su checkbox, pero ese archivo NO es de este
 * stream: se reporta al coordinador, no se toca.)
 *
 * Block T: Wacko acordó 2026-11-28 17:29/17:31 CST añadir la cláusula
 * de abandono a la §8 como BASE para pulir después: aviso (~7 días) y
 * entrega de reportes pendientes; si abandona sin avisar, el CMPX
 * mensual se detiene de inmediato y los meses de Premium posteriores,
 * la carta de recomendación y la primera opción para roles pagados
 * solo se conservan si avisó y entregó; insignia + listado se retiran
 * al salir. Respaldo: Wacko y Magy cubren la moderación desde la
 * administración, la cola nunca queda realmente abandonada. El tope
 * de 500 CMPX/mes sigue marcado PROPUESTA pendiente de confirmación
 * (P-24, lo define Wacko); no se renumera ninguna sección (1–10).
 *
 * DISCRIMINACIÓN: este archivo FALLA contra el árbol sin tocar
 * (sin scroll al hash, sin enlace en el modal, sin cláusula de
 * abandono) y PASA con el fix. Verificado con la corrida FAIL-before
 * antes de implementar.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getUser: () => Promise.resolve({ data: { user: null }, error: null }) },
    from: () => ({
      insert: () => ({
        select: () => Promise.resolve({ data: [{ id: "app-1" }], error: null }),
      }),
    }),
    storage: {
      from: () => ({
        upload: () => Promise.resolve({ data: { path: "cvs/test.pdf" }, error: null }),
      }),
    },
  },
}));

vi.mock("@/hooks/useToast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Terms, { TERMS_VERSION } from "@/pages/Terms";
import { ModeratorApplicationForm } from "@/components/forms/ModeratorApplicationForm";
import ModeratorRequest from "@/pages/ModeratorRequest";
import ProjectInfo from "@/pages/ProjectInfo";

const tick = () => new Promise((resolve) => setTimeout(resolve, 20));

describe("r32 M2: el hash #modelo-moderacion desplaza a la §8", () => {
  let scrollSpy: ReturnType<typeof vi.fn>;
  let originalScrollIntoView: unknown;

  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    originalScrollIntoView =
      window.HTMLElement.prototype.scrollIntoView;
    scrollSpy = vi.fn();
    // happy-dom no implementa scrollIntoView; se espía su llamada.
    window.HTMLElement.prototype.scrollIntoView = scrollSpy;
  });

  afterEach(() => {
    window.HTMLElement.prototype.scrollIntoView =
      originalScrollIntoView as typeof window.HTMLElement.prototype.scrollIntoView;
  });

  function renderTermsWithHash(hash: string) {
    return render(
      <MemoryRouter initialEntries={[`/terms${hash}`]}>
        <Terms />
      </MemoryRouter>,
    );
  }

  it("con #modelo-moderacion en la URL, el montaje desplaza la §8 a la vista", async () => {
    const { container } = renderTermsWithHash("#modelo-moderacion");
    await tick();
    const anchor = container.querySelector("#modelo-moderacion");
    expect(anchor).not.toBeNull();
    expect(scrollSpy).toHaveBeenCalled();
    // El desplazamiento apunta al elemento de la §8, no a otro.
    expect(scrollSpy.mock.instances).toContain(anchor);
  });

  it("sin hash no se desplaza nada", async () => {
    renderTermsWithHash("");
    await tick();
    expect(scrollSpy).not.toHaveBeenCalled();
  });

  it("un hash desconocido no desplaza ni rompe la página", async () => {
    const { container } = renderTermsWithHash("#no-existe");
    await tick();
    expect(scrollSpy).not.toHaveBeenCalled();
    expect(container.querySelector("#modelo-moderacion")).not.toBeNull();
  });
});

describe("r32 M2: el checkbox del modal de moderador enlaza a los Términos", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it("el modal 'Solicitud para Moderador' enlaza 'términos y condiciones' a /terms#modelo-moderacion", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <ModeratorApplicationForm />
      </MemoryRouter>,
    );
    // El modal que el test dirigido alcanzó: título exacto.
    expect(
      screen.getByText("Solicitud para Moderador"),
    ).toBeInTheDocument();
    // El checkbox existe con su etiqueta.
    expect(
      screen.getByLabelText(
        /Acepto los términos y condiciones para moderadores/i,
      ),
    ).toBeInTheDocument();
    // ...y dentro de esa etiqueta el texto enlaza a la §8 de Términos.
    const link = screen.getByRole("link", {
      name: /términos y condiciones/i,
    });
    expect(link.getAttribute("href")).toBe("/terms#modelo-moderacion");
  });
});

describe("r32 T: la §8 contiene la cláusula de abandono (base)", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  function termsText(): string {
    render(
      <MemoryRouter initialEntries={["/terms"]}>
        <Terms />
      </MemoryRouter>,
    );
    return document.body.textContent ?? "";
  }

  it("exige aviso (~7 días) y entrega de los reportes pendientes", () => {
    const text = termsText();
    expect(text).toMatch(/7 días/);
    expect(text).toMatch(/reportes pendientes/i);
  });

  it("abandono sin aviso: el CMPX mensual se detiene y se pierden los beneficios de salida", () => {
    const text = termsText();
    expect(text).toMatch(/sin avisar/i);
    expect(text).toMatch(/se detiene de inmediato/i);
    expect(text).toMatch(/carta de recomendación/i);
    expect(text).toMatch(/roles remunerados/i);
  });

  it("al salir se retiran la insignia y el listado del equipo; el respaldo cubre la cola", () => {
    const text = termsText();
    expect(text).toMatch(/insignia/i);
    expect(text).toMatch(/listado del equipo/i);
    expect(text).toMatch(/nunca queda realmente abandonada/i);
  });
});

describe("r32: guardas — tope 500 CMPX y numeración 1–10 intactos", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it("el tope de 500 CMPX sigue marcado como PROPUESTA (P-24, lo define Wacko)", () => {
    render(
      <MemoryRouter initialEntries={["/terms"]}>
        <Terms />
      </MemoryRouter>,
    );
    const text = document.body.textContent ?? "";
    expect(text).toMatch(/500 CMPX/);
    expect(text).toMatch(/PROPUESTA pendiente de confirmación/);
    expect(TERMS_VERSION).toBe("v3.5.0");
  });

  it("las secciones siguen siendo 1–10 consecutivas, §8 es el modelo de moderación", () => {
    render(
      <MemoryRouter initialEntries={["/terms"]}>
        <Terms />
      </MemoryRouter>,
    );
    const headings = screen
      .getAllByText(/^\d+\. .+/)
      .map((el) => (el.textContent ?? "").trim());
    expect(headings).toEqual([
      "1. Aceptación de Términos",
      "2. Elegibilidad y Registro",
      "3. Conducta del Usuario",
      "4. Privacidad y Seguridad",
      "5. Servicios Premium y Pagos",
      "6. Limitación de Responsabilidad",
      "7. Modificaciones de los Términos",
      "8. Modelo de Moderación Voluntaria",
      "9. Versión Beta y Cambios",
      "10. Contacto",
    ]);
  });
});

describe("r32 M2 (cierre): las otras dos superficies con el mismo checkbox también enlazan", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it("la página /moderator-request enlaza 'términos y condiciones' a /terms#modelo-moderacion", () => {
    render(
      <MemoryRouter initialEntries={["/moderator-request"]}>
        <ModeratorRequest />
      </MemoryRouter>,
    );
    const links = screen.getAllByRole("link", {
      name: /términos y condiciones/i,
    });
    expect(
      links.some(
        (link) =>
          link.getAttribute("href") === "/terms#modelo-moderacion",
      ),
    ).toBe(true);
  });

  it("el modal de moderador de /info (ProjectInfo, pestaña Moderadores) enlaza 'términos y condiciones' a /terms#modelo-moderacion", () => {
    render(
      <MemoryRouter initialEntries={["/info"]}>
        <ProjectInfo />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: /moderadores/i }));
    // El formulario vive dentro de un Dialog Radix: hay que abrirlo.
    fireEvent.click(
      screen.getByRole("button", { name: /solicitar ser moderador/i }),
    );
    const links = screen.getAllByRole("link", {
      name: /términos y condiciones/i,
    });
    expect(
      links.some(
        (link) =>
          link.getAttribute("href") === "/terms#modelo-moderacion",
      ),
    ).toBe(true);
  });
});
