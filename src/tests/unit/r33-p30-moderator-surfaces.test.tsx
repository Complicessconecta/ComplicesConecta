/**
 * RONDA 33 — P-30: las dos superficies de moderador que el test dirigido
 * de la ronda 32 (PR #94, 2026-11-28 20:33–20:49 CST) NO pudo alcanzar.
 *
 * (a) El MODAL "Únete al equipo" / "Solicitud para Moderador": el tester
 * probó varios botones de aplicar y todos navegaron a /moderator-request;
 * el modal nunca se alcanzó. (b) /info no tiene pestaña "Moderadores"
 * según la búsqueda del tester.
 *
 * VEREDICTO DE LA TRAZA (r33, stream C) — ambas son NO VERIFICADAS, no
 * rotas, y la explicación es distinta en cada caso:
 *
 * (a) El modal SÍ EXISTE y su ruta SÍ FUNCIONA, pero solo para visitantes
 * NO autenticados en la Home (/):
 *   - HomeBenefitsSection.tsx:163 "Aplicar Ahora" (tarjeta "Ser
 *     Moderador") llama onOpenModeratorForm.
 *   - Index.tsx:28-29 guarda showModeratorForm en estado; :129 lo
 *     cablea como onOpenModeratorForm={() => setShowModeratorForm(true)}.
 *   - HomeModalsManager.tsx:61-79 renderiza el modal (fixed overlay)
 *     con <ModeratorApplicationForm /> cuando showModeratorForm es true,
 *     con botón "✕ Cerrar" que lo cierra.
 *   - Por qué el tester no lo alcanzó: el test dirigido corre con
 *     sesión demo (autenticado), e Index.tsx:74-93 REDIRIGE a todo
 *     usuario autenticado con perfil de "/" a /profile-single o
 *     /profile-couple. La Home con su sección de beneficios nunca se
 *     muestra logueado; y cada botón de aplicar que SÍ se ve logueado
 *     navega a la página: Footer.tsx:103 ("Ser Moderador") y
 *     Moderators.tsx:217/:540 ("Aplicar Ahora") van a /moderator-request.
 *     El tester fue al lugar equivocado por estar logueado, no porque
 *     el modal falte. No se toca Index.tsx (no es de este stream) ni se
 *     cambia la redirección: es conducta de diseño, se documenta aquí.
 *
 * (b) /info NO tiene pestaña "Moderadores" — y el informe de la ronda 32
 * se EQUIVOCÓ de ruta al atribuir ProjectInfo.tsx a /info:
 *   - App.tsx:614: <Route path="/info" element={<Info />} /> — /info es
 *     src/pages/Info.tsx, una página de marketing SIN pestañas, SIN
 *     mención a moderadores y SIN punto de entrada al programa.
 *   - La pestaña "Moderadores" vive en ProjectInfo.tsx:75-82, servida
 *     en /project-info (App.tsx:496-498), enlazada desde Footer.tsx:142
 *     y HeaderNav.tsx:195. Su contenido (ProjectInfo.tsx:259-320) es la
 *     rama else del ternario readme/releases/moderadores, y el modal se
 *     abre con el botón "Solicitar ser Moderador" (:537-541, Dialog
 *     Radix con el formulario en :442-660).
 *   - El test r32-terms-anchor-abandonment.test.tsx:263 ya cubría el
 *     checkbox de ese modal, pero lo rotulaba "/info (ProjectInfo...)":
 *     el rótulo era incorrecto, la aserción era correcta. Este archivo
 *     lo re-cubre con el rótulo correcto (/project-info) y fija la
 *     verdad de /info (sin pestaña, sin entrada) para que no se vuelva
 *     a buscar ahí.
 *
 * CHECKBOX "términos y condiciones" (verificado en código, sin cambios):
 * las CUATRO superficies ya enlazan a /terms#modelo-moderacion — el
 * fix fue la ronda 32 (commit 75a239ef, "checkbox moderador enlaza en
 * 4 superficies") — y el efecto de hash de Terms.tsx:25-46 aterriza en
 * la §8 (id="modelo-moderacion", Terms.tsx:270; el dirigido de r32 ya
 * lo dio PASS). Por eso este archivo NO cambia ningún checkbox: nada
 * está roto. Se re-verifican aquí los enlaces de las superficies de
 * este stream (modal Home + modal /project-info) y de Careers (:317 y
 * :511, ya enlazadas según el informe r32).
 *
 * DISCRIMINACIÓN: este archivo FALLA si (1) el botón "Aplicar Ahora"
 * de la Home deja de abrir el modal, (2) el modal deja de renderizar
 * el formulario con su enlace a /terms#modelo-moderacion, (3) la
 * pestaña "Moderadores" de /project-info o su modal desaparecen, o
 * (4) /info gana una pestaña "Moderadores" (cambiaría la verdad que
 * este test fija). No depende de sesión: todo se prueba deslogueado,
 * como lo ve un visitante.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getUser: () => Promise.resolve({ data: { user: null }, error: null }),
    },
    from: () => ({
      insert: () => ({
        select: () =>
          Promise.resolve({ data: [{ id: "app-1" }], error: null }),
      }),
    }),
    storage: {
      from: () => ({
        upload: () =>
          Promise.resolve({ data: { path: "cvs/test.pdf" }, error: null }),
      }),
    },
  },
}));

vi.mock("@/hooks/useToast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

import { useState } from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HomeBenefitsSection } from "@/components/home/HomeBenefitsSection";
import { HomeModalsManager } from "@/components/home/HomeModalsManager";
import Info from "@/pages/Info";
import ProjectInfo from "@/pages/ProjectInfo";
import Careers from "@/pages/Careers";

const TERMS_MODERACION_HREF = "/terms#modelo-moderacion";

describe("r33 P-30 (a): el modal 'Solicitud para Moderador' se alcanza desde la Home", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it("la tarjeta 'Ser Moderador' tiene el botón 'Aplicar Ahora' cableado a onOpenModeratorForm", () => {
    const onOpenModeratorForm = vi.fn();
    render(
      <MemoryRouter initialEntries={["/"]}>
        <HomeBenefitsSection
          onOpenModeratorForm={onOpenModeratorForm}
          onOpenInstall={vi.fn()}
          onFeatureClick={vi.fn()}
          isRunningInApp={false}
        />
      </MemoryRouter>,
    );
    expect(
      screen.getByText("Ser Moderador"),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: /aplicar ahora/i }),
    );
    expect(onOpenModeratorForm).toHaveBeenCalledTimes(1);
  });

  it("HomeModalsManager no renderiza el formulario con showModeratorForm=false y sí con true", () => {
    const baseProps = {
      showWelcome: false,
      setShowWelcome: vi.fn(),
      showFeatureModal: false,
      setShowFeatureModal: vi.fn(),
      selectedFeature: "connections" as const,
      showInstallModal: false,
      setShowInstallModal: vi.fn(),
      showActionButtonsModal: false,
      setShowActionButtonsModal: vi.fn(),
      setShowModeratorForm: vi.fn(),
    };
    const { rerender } = render(
      <MemoryRouter initialEntries={["/"]}>
        <HomeModalsManager {...baseProps} showModeratorForm={false} />
      </MemoryRouter>,
    );
    expect(
      screen.queryByText("Solicitud para Moderador"),
    ).not.toBeInTheDocument();

    rerender(
      <MemoryRouter initialEntries={["/"]}>
        <HomeModalsManager {...baseProps} showModeratorForm={true} />
      </MemoryRouter>,
    );
    expect(
      screen.getByText("Solicitud para Moderador"),
    ).toBeInTheDocument();
    // El checkbox del modal enlaza a la §8 de Términos.
    const link = screen.getByRole("link", {
      name: /términos y condiciones/i,
    });
    expect(link.getAttribute("href")).toBe(TERMS_MODERACION_HREF);
  });

  it("el botón '✕ Cerrar' del modal llama a setShowModeratorForm(false)", () => {
    const setShowModeratorForm = vi.fn();
    render(
      <MemoryRouter initialEntries={["/"]}>
        <HomeModalsManager
          showWelcome={false}
          setShowWelcome={vi.fn()}
          showFeatureModal={false}
          setShowFeatureModal={vi.fn()}
          selectedFeature="connections"
          showInstallModal={false}
          setShowInstallModal={vi.fn()}
          showActionButtonsModal={false}
          setShowActionButtonsModal={vi.fn()}
          showModeratorForm={true}
          setShowModeratorForm={setShowModeratorForm}
        />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: /cerrar/i }));
    expect(setShowModeratorForm).toHaveBeenCalledWith(false);
  });

  it("ruta completa: 'Aplicar Ahora' en la Home abre el modal con el formulario", () => {
    const HomeHarness = () => {
      const [showModeratorForm, setShowModeratorForm] = useState(false);
      return (
        <>
          <HomeBenefitsSection
            onOpenModeratorForm={() => setShowModeratorForm(true)}
            onOpenInstall={() => {}}
            onFeatureClick={() => {}}
            isRunningInApp={false}
          />
          <HomeModalsManager
            showWelcome={false}
            setShowWelcome={() => {}}
            showFeatureModal={false}
            setShowFeatureModal={() => {}}
            selectedFeature="connections"
            showInstallModal={false}
            setShowInstallModal={() => {}}
            showActionButtonsModal={false}
            setShowActionButtonsModal={() => {}}
            showModeratorForm={showModeratorForm}
            setShowModeratorForm={setShowModeratorForm}
          />
        </>
      );
    };
    render(
      <MemoryRouter initialEntries={["/"]}>
        <HomeHarness />
      </MemoryRouter>,
    );
    expect(
      screen.queryByText("Solicitud para Moderador"),
    ).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: /aplicar ahora/i }),
    );
    expect(
      screen.getByText("Solicitud para Moderador"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /términos y condiciones/i }),
    ).toHaveAttribute("href", TERMS_MODERACION_HREF);
  });
});

describe("r33 P-30 (b): /info NO tiene pestaña 'Moderadores' (es Info.tsx, no ProjectInfo)", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it("/info renderiza la página de marketing, sin pestaña 'Moderadores' ni entrada al programa", () => {
    render(
      <MemoryRouter initialEntries={["/info"]}>
        <Info />
      </MemoryRouter>,
    );
    // Sanity: es la página de marketing de /info, no ProjectInfo.
    expect(
      screen.getByRole("heading", { name: /información/i }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /moderadores/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /solicitar ser moderador/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/moderador/i)).not.toBeInTheDocument();
    expect(
      document.querySelector(`a[href="${TERMS_MODERACION_HREF}"]`),
    ).toBeNull();
  });
});

describe("r33 P-30 (b): la pestaña 'Moderadores' vive en /project-info (ProjectInfo)", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it("la pestaña 'Moderadores' existe y su botón abre el modal con el checkbox enlazado", () => {
    render(
      <MemoryRouter initialEntries={["/project-info"]}>
        <ProjectInfo />
      </MemoryRouter>,
    );
    // La pestaña existe en /project-info (no en /info).
    fireEvent.click(screen.getByRole("button", { name: /moderadores/i }));
    expect(
      screen.getByText(/programa de moderadores/i),
    ).toBeInTheDocument();
    // El formulario vive dentro de un Dialog Radix: hay que abrirlo.
    fireEvent.click(
      screen.getByRole("button", { name: /solicitar ser moderador/i }),
    );
    const links = screen.getAllByRole("link", {
      name: /términos y condiciones/i,
    });
    expect(
      links.some(
        (link) => link.getAttribute("href") === TERMS_MODERACION_HREF,
      ),
    ).toBe(true);
  });
});

describe("r33 P-30: los enlaces de Careers a la §8 ya existen (:317 y :511)", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it("Careers enlaza 'Términos' a /terms#modelo-moderacion en ambas superficies", () => {
    render(
      <MemoryRouter initialEntries={["/careers"]}>
        <Careers />
      </MemoryRouter>,
    );
    const links = screen.getAllByRole("link", { name: /términos/i });
    expect(
      links.filter(
        (link) => link.getAttribute("href") === TERMS_MODERACION_HREF,
      ).length,
    ).toBeGreaterThanOrEqual(2);
  });
});
