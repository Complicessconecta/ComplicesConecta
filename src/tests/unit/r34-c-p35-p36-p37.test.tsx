/**
 * RONDA 34 — STREAM C: P-35 + P-36 + P-37.
 *
 * Los tres se VERIFICARON en vivo en el test dirigido del PR #95
 * (2026-11-28 22:52–22:53 CST, escritorio): son defectos de la app,
 * no artefactos del navegador (el mismo navegador renderiza 🎯 ✅ ⚡ 🤖
 * y tildes —"Información", "políticas", "Moderación"— bien en las
 * mismas páginas, y Wacko vio los mismos "?" en su teléfono).
 *
 * P-35 — Glifos "?" + tildes perdidas en la pestaña Moderadores de
 * /project-info. Causa raíz: el archivo fuente es UTF-8 válido
 * (`file` lo confirma) y los "?" son caracteres ASCII '?' literales
 * en las cadenas (od: `? ? n e t e`), con tildes perdidas en las
 * mismas cadenas mientras otras palabras del mismo archivo las
 * conservan ("Moderación", "Información"). No es un problema de
 * codificación en tiempo de ejecución: las cadenas perdieron los
 * glifos al escribirse (presentes así desde la creación del archivo
 * en git — el original no es recuperable del historial). Fix:
 * restaurar emojis y tildes en las cadenas de la pestaña, del modal
 * y de las superficies listadas en el informe (diálogo técnico y
 * tarjeta "Código Fuente").
 *
 * P-36 — Formulario del modal de moderador casi ilegible: etiquetas y
 * placeholders en blanco sobre panel blanco. Causa raíz: los dos
 * formularios SOBRESCRIBÍAN los primitivos ya theme-aware (Input,
 * Textarea, Select, Label, Checkbox usan bg-background /
 * text-foreground / placeholder:text-muted-foreground por defecto)
 * con clases fijas oscuras (`bg-white/10 border-white/20 text-white
 * placeholder:text-white/50`), y los paneles eran claros fijos o
 * translúcidos (`bg-white/10` en la Card Home; `bg-gray-900` pasado
 * a un DialogContent cuyo default ya es theme-aware). En tema claro
 * eso es texto blanco sobre panel claro. Fix: quitar los overrides
 * y dejar que los primitivos sigan al tema; etiquetas con par
 * explícito `text-slate-900 dark:text-white`.
 *
 * P-37 — Tema inconsistente. Causa raíz, misma que P-36 para el
 * modal; para /settings la auditoría es que NO hay defecto: las
 * tarjetas usan `bg-card` (variable de tema) y las tarjetas claras
 * fijas de Pin/Biometric llevan texto oscuro explícito (patrón
 * deliberado y documentado en r28/r29) — el cuerpo lavanda + tarjetas
 * blancas ES el tema claro diseñado (ronda 5). Lo que sí es defecto
 * es la franja al pie de /project-info: la página es morada fija y
 * su div termina con el contenido, así que bajo él (zona ChatFab +
 * dock) se ve el fondo claro del body/capa fija con la nieve rosa.
 * Fix: capa fija morada a la ventana dentro de ProjectInfo, que
 * extiende el fondo de la página hasta el final.
 *
 * DISCRIMINACIÓN: cada describe falla sin su fix (verificado con
 * `git stash push -- <archivos de app>`) y pasa con él. Los tests
 * asertan clases (jsdom no aplica CSS), igual que las rondas
 * anteriores. Radix renderiza los toasts dos veces (visible +
 * aria-live): aquí no se consultan toasts.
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

vi.mock("@/features/auth/useAuth", () => ({
  useAuth: () => ({ user: { id: "user-1" }, isDemo: () => true }),
}));

vi.mock("@/hooks/useToast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

import { render, screen, fireEvent, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import ProjectInfo from "@/pages/ProjectInfo";
import Settings from "@/pages/Settings";
import { HomeModalsManager } from "@/components/home/HomeModalsManager";

const srcPath = (...parts: string[]) =>
  path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "..",
    "..",
    ...parts,
  );

/** Abre la pestaña Moderadores de /project-info y devuelve su contenido. */
function openModeratorsTab() {
  render(
    <MemoryRouter initialEntries={["/project-info"]}>
      <ProjectInfo />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole("button", { name: /moderadores/i }));
}

function openProjectInfoModal() {
  openModeratorsTab();
  fireEvent.click(
    screen.getByRole("button", { name: /solicitar ser moderador/i }),
  );
  return screen.getByRole("dialog");
}

describe("r34 P-35: la pestaña Moderadores muestra emojis y tildes, no '?'", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it("los encabezados de la pestaña llevan emoji, no '?'", () => {
    openModeratorsTab();
    expect(
      screen.getByRole("heading", { name: /programa de moderadores/i }),
    ).toHaveTextContent("🛡️ Programa de Moderadores");
    expect(
      screen.getByRole("heading", { name: /únete al equipo de moderación/i }),
    ).toHaveTextContent("🤝 Únete al Equipo de Moderación");
    expect(
      screen.getByRole("heading", { name: /qué hace un moderador/i }),
    ).toHaveTextContent("❓ ¿Qué hace un Moderador?");
    expect(
      screen.getByRole("heading", { name: /beneficios/i }),
    ).toHaveTextContent("🎁 Beneficios");
    expect(
      screen.getByRole("heading", { name: /requisitos/i }),
    ).toHaveTextContent("📋 Requisitos");
  });

  it("ningún encabezado de la pestaña empieza con '?' ni lleva '??'", () => {
    openModeratorsTab();
    const headings = screen.getAllByRole("heading");
    for (const h of headings) {
      expect(h.textContent ?? "").not.toMatch(/^\?/);
      expect(h.textContent ?? "").not.toContain("??");
    }
  });

  it("las tildes perdidas están restauradas en la pestaña", () => {
    openModeratorsTab();
    expect(screen.getByText(/ayúdanos a mantener/i)).toBeInTheDocument();
    expect(screen.getByText(/participación en decisiones/i)).toBeInTheDocument();
    expect(screen.getByText(/excelente comunicación/i)).toBeInTheDocument();
  });

  it("el diálogo técnico y la tarjeta de código fuente también recuperan sus tildes", () => {
    render(
      <MemoryRouter initialEntries={["/project-info"]}>
        <ProjectInfo />
      </MemoryRouter>,
    );
    expect(screen.getByText("Información Técnica Detallada")).toBeInTheDocument();
    expect(screen.getByText("Código Fuente")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /ver detalles/i }));
    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByText("Información Técnica del Proyecto"),
    ).toBeInTheDocument();
    expect(within(dialog).getByText("Stack Tecnológico")).toBeInTheDocument();
    expect(within(dialog).getByText(/líneas de código/i)).toBeInTheDocument();
  });

  it("las etiquetas del modal de /project-info llevan sus tildes", () => {
    const dialog = openProjectInfoModal();
    expect(
      within(dialog).getByText("Correo Electrónico *"),
    ).toBeInTheDocument();
    expect(within(dialog).getByText("Teléfono")).toBeInTheDocument();
    expect(
      within(dialog).getByText("¿Por qué quieres ser moderador? *"),
    ).toBeInTheDocument();
  });

  it("spot-check: Moderators.tsx no tiene el patrón de glifos perdidos", () => {
    const src = readFileSync(srcPath("pages", "Moderators.tsx"), "utf8");
    expect(src).not.toContain("???");
    for (const lost of [
      "Participacin",
      "comunicacin",
      "Tcnica",
      "Cdigo",
      "Ayudanos",
    ]) {
      expect(src, `Moderators.tsx no debe contener "${lost}"`).not.toContain(
        lost,
      );
    }
  });
});

describe("r34 P-36: el formulario de moderador es legible en ambos temas", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  const homeModalProps = {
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

  it("el panel del modal Home usa bg-card (variable de tema), no bg-white/10", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <HomeModalsManager {...homeModalProps} showModeratorForm={true} />
      </MemoryRouter>,
    );
    const card = screen
      .getByText("Solicitud para Moderador")
      .closest("div.rounded-lg");
    expect(card).not.toBeNull();
    expect(card!.className).toContain("bg-card");
    expect(card!.className).not.toContain("bg-white/10");
    expect(card!.className).not.toContain("border-white/20");
  });

  it("las etiquetas del modal Home son oscuras en claro y blancas en oscuro", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <HomeModalsManager {...homeModalProps} showModeratorForm={true} />
      </MemoryRouter>,
    );
    for (const label of [
      "Nombre Completo *",
      "Correo Electrónico *",
      "Teléfono *",
      "Experiencia en Moderación *",
    ]) {
      const el = screen.getByText(label);
      expect(el.className).toContain("text-slate-900");
      expect(el.className).toContain("dark:text-white");
      expect(el.className).not.toMatch(/(^|\s)text-white(\s|$)/);
    }
  });

  it("los campos del modal Home usan los defaults theme-aware, no blanco fijo", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <HomeModalsManager {...homeModalProps} showModeratorForm={true} />
      </MemoryRouter>,
    );
    const nameInput = screen.getByPlaceholderText("Tu nombre completo");
    expect(nameInput.className).toContain("bg-background");
    expect(nameInput.className).toContain(
      "placeholder:text-muted-foreground",
    );
    expect(nameInput.className).not.toContain("bg-white/10");
    expect(nameInput.className).not.toContain("placeholder:text-white/50");
    expect(nameInput.className).not.toMatch(/(^|\s)text-white(\s|$)/);
    const emailInput = screen.getByPlaceholderText("tu@email.com");
    expect(emailInput.className).toContain("bg-background");
    expect(emailInput.className).not.toContain("text-white");
    // El botón de envío sigue existiendo y el enlace a la §8 sigue ahí.
    expect(
      screen.getByRole("button", { name: /enviar solicitud de moderador/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /términos y condiciones/i }),
    ).toHaveAttribute("href", "/terms#modelo-moderacion");
  });

  it("el panel del modal /project-info usa el default theme-aware de DialogContent", () => {
    const dialog = openProjectInfoModal();
    // Default de Modal.tsx: gradiente blanco en claro, gris-900 en
    // oscuro. El override fijo bg-gray-900 ya no está.
    expect(dialog.className).toContain("dark:from-gray-900/95");
    expect(dialog.className).not.toMatch(/(^|\s)bg-gray-900(\s|$)/);
  });

  it("las etiquetas del modal /project-info son oscuras en claro y blancas en oscuro", () => {
    const dialog = openProjectInfoModal();
    for (const label of [
      "Nombre Completo *",
      "Correo Electrónico *",
      "Teléfono",
      "Experiencia en Moderación *",
      "Disponibilidad Semanal",
    ]) {
      const el = within(dialog).getByText(label);
      expect(el.className).toContain("text-slate-900");
      expect(el.className).toContain("dark:text-white");
      expect(el.className).not.toMatch(/(^|\s)text-white(\s|$)/);
    }
    const nameInput = within(dialog).getByPlaceholderText(
      "Tu nombre completo",
    );
    expect(nameInput.className).toContain("bg-background");
    expect(nameInput.className).not.toContain("bg-white/10");
    expect(nameInput.className).not.toContain("placeholder:text-white/50");
  });
});

describe("r34 P-37: superficies con variables de tema y fondo hasta el final", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it("/project-info extiende su fondo morado fijo hasta el final de la página", () => {
    const { container } = render(
      <MemoryRouter initialEntries={["/project-info"]}>
        <ProjectInfo />
      </MemoryRouter>,
    );
    const backdrop = container.querySelector(
      "div.pointer-events-none.fixed.inset-0[aria-hidden='true']",
    );
    expect(backdrop).not.toBeNull();
    expect(backdrop!.className).toContain("from-purple-900");
    expect(backdrop!.className).toContain("via-purple-800");
    expect(backdrop!.className).toContain("to-blue-900");
    expect(backdrop!.className).toContain("-z-10");
  });

  it("el diálogo técnico de /project-info ya no fija bg-gray-900", () => {
    render(
      <MemoryRouter initialEntries={["/project-info"]}>
        <ProjectInfo />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: /ver detalles/i }));
    const dialog = screen.getByRole("dialog");
    expect(dialog.className).toContain("dark:from-gray-900/95");
    expect(dialog.className).not.toMatch(/(^|\s)bg-gray-900(\s|$)/);
  });

  it("/settings: las tarjetas usan bg-card (variable de tema), no blanco fijo", () => {
    render(
      <MemoryRouter initialEntries={["/settings"]}>
        <Settings />
      </MemoryRouter>,
    );
    const card = screen
      .getByText("Visibilidad del Perfil")
      .closest("div.rounded-lg");
    expect(card).not.toBeNull();
    expect(card!.className).toContain("bg-card");
    expect(card!.className).not.toContain("bg-white");
  });

  it("/settings: la capa fija de fondo lleva variantes dark: (mecanismo del tema)", () => {
    const src = readFileSync(
      srcPath("components", "ui", "backgrounds", "UnifiedBackground.tsx"),
      "utf8",
    );
    expect(src).toContain("dark:from-slate-900");
    expect(src).toContain("dark:via-purple-950");
    expect(src).toContain("dark:to-slate-900");
    // Y el body sigue al token bg-background (claro en claro, oscuro
    // en oscuro): la lavanda de /settings es el tema claro diseñado.
    const css = readFileSync(srcPath("index.css"), "utf8");
    expect(css).toContain("--background: 350 20% 99%");
    expect(css).toContain("--background: 222.2 84% 4.9%");
  });
});
