/**
 * Ronda 30 — stream TEAM: Carreras → "Únete al equipo" + modelo de
 * moderación voluntaria en los Términos.
 *
 * Contexto: la página /careers se llamaba "Apoyo al Proyecto" y su
 * formulario fingía guardar la solicitud: construía un `mockData`,
 * lo logueaba y mostraba el toast de éxito sin persistir nada en
 * ningún sitio (Careers.tsx, comentario "Simular inserción en base de
 * datos (tabla career_applications no existe)" — la tabla SÍ existe
 * en producción, con columnas en español (nombre/correo/telefono/
 * domicilio/puesto/experiencia/referencias/expectativas/cv_url/
 * user_agent) según el esquema remoto 20260122065739, que borró las
 * columnas en inglés de la migración 20250119000000). Además no
 * existía el modelo de moderación voluntaria en los Términos ni la
 * aceptación obligatoria de ese modelo en el formulario.
 *
 * DISCRIMINACIÓN: este archivo FALLA contra el árbol sin tocar
 * (título "Apoyo al Proyecto", sin sección de moderación en los
 * Términos, sin checkbox del modelo, sin registro de aceptación) y
 * PASA con el fix. Verificado con la corrida FAIL-before antes de
 * implementar.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";

const supabaseState = vi.hoisted(() => ({
  /** Error que devuelve el insert (null = éxito). */
  insertError: null as { message: string } | null,
  /** Filas que recibió el insert. */
  insertCalls: [] as unknown[][],
  /** Usuario autenticado (null = visitante anónimo). */
  user: null as { id: string } | null,
}));

const mockToast = vi.hoisted(() => vi.fn());

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getUser: () =>
        Promise.resolve({
          data: { user: supabaseState.user },
          error: null,
        }),
    },
    from: () => ({
      insert: (rows: unknown[]) => {
        supabaseState.insertCalls.push(rows);
        return {
          select: () =>
            supabaseState.insertError
              ? Promise.resolve({ data: null, error: supabaseState.insertError })
              : Promise.resolve({ data: [{ id: "app-1" }], error: null }),
        };
      },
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
  useToast: () => ({ toast: mockToast }),
}));

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import Careers from "@/pages/Careers";
import Terms, { TERMS_VERSION } from "@/pages/Terms";
import { MODERATOR_TERMS_ACCEPTANCE_KEY } from "@/lib/safe-storage";

const ACCEPTANCE_KEY = MODERATOR_TERMS_ACCEPTANCE_KEY;

function renderCareers() {
  return render(
    <MemoryRouter initialEntries={["/careers"]}>
      <Careers />
    </MemoryRouter>,
  );
}

function renderTerms() {
  return render(
    <MemoryRouter initialEntries={["/terms"]}>
      <Terms />
    </MemoryRouter>,
  );
}

async function fillForm(user: ReturnType<typeof userEvent.setup>) {
  await user.type(
    screen.getByPlaceholderText("Tu nombre completo"),
    "Ana Prueba",
  );
  await user.type(
    screen.getByPlaceholderText("+52 55 1234 5678"),
    "5512345678",
  );
  await user.type(screen.getByPlaceholderText("tu@email.com"), "ana@test.com");
  await user.click(screen.getByRole("combobox"));
  await user.click(
    await screen.findByRole("option", { name: "Desarrollador Full Stack" }),
  );
  await user.type(
    screen.getByPlaceholderText(
      "Describe tu experiencia relevante para el puesto...",
    ),
    "5 años de React",
  );
  await user.type(
    screen.getByPlaceholderText(
      "Cuéntanos qué esperas de esta colaboración, tus objetivos y motivaciones...",
    ),
    "Unirme al equipo fundador",
  );
}

describe("r30-team: Careers es Únete al equipo", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    supabaseState.insertError = null;
    supabaseState.insertCalls = [];
    supabaseState.user = null;
  });

  it("el título principal es Únete al equipo, no Apoyo al Proyecto", () => {
    renderCareers();
    expect(
      screen.getByRole("heading", { level: 1, name: "Únete al equipo" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", {
        level: 1,
        name: /Apoyo al Proyecto/,
      }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Apoyo al Proyecto")).not.toBeInTheDocument();
  });

  it("el checkbox del modelo de moderación voluntaria existe y enlaza a los Términos", () => {
    renderCareers();
    const checkbox = screen.getByLabelText(
      /Acepto los términos del modelo de moderación voluntaria/i,
    );
    expect(checkbox).toBeInTheDocument();
    const links = screen.getAllByRole("link", { name: /términos/i });
    expect(links.length).toBeGreaterThanOrEqual(1);
    for (const link of links) {
      expect(link.getAttribute("href")).toContain("/terms");
      expect(link.getAttribute("href")).toContain("#modelo-moderacion");
    }
  });

  it("sin el checkbox el formulario NO se envía", async () => {
    const user = userEvent.setup();
    renderCareers();
    await fillForm(user);
    await user.click(
      screen.getByRole("button", { name: /Enviar solicitud/i }),
    );
    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({ title: "Términos requeridos" }),
      ),
    );
    expect(supabaseState.insertCalls).toHaveLength(0);
    expect(localStorage.getItem(ACCEPTANCE_KEY)).toBeNull();
    expect(localStorage.getItem("cc_career_applications_v1")).toBeNull();
  });

  it("con el checkbox, usuario logueado: insert real en career_applications + aceptación registrada", async () => {
    supabaseState.user = { id: "user-123" };
    const user = userEvent.setup();
    renderCareers();
    await fillForm(user);
    await user.click(
      screen.getByLabelText(
        /Acepto los términos del modelo de moderación voluntaria/i,
      ),
    );
    await user.click(
      screen.getByRole("button", { name: /Enviar solicitud/i }),
    );
    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Solicitud enviada exitosamente!",
        }),
      ),
    );
    expect(supabaseState.insertCalls).toHaveLength(1);
    const row = supabaseState.insertCalls[0][0] as Record<string, unknown>;
    expect(row.nombre).toBe("Ana Prueba");
    expect(row.correo).toBe("ana@test.com");
    expect(row.puesto).toBe("Desarrollador Full Stack");
    expect(row.status).toBe("pending");
    expect(row.user_id).toBe("user-123");
    // Sin columnas inventadas: el esquema remoto no tiene las columnas
    // en inglés de la migración 20250119000000 (borradas en 20260122).
    expect(row).not.toHaveProperty("full_name");
    expect(row).not.toHaveProperty("email");
    expect(row).not.toHaveProperty("position");

    const acceptance = JSON.parse(
      localStorage.getItem(ACCEPTANCE_KEY) ?? "null",
    ) as { acceptedAt: string; termsVersion: string } | null;
    expect(acceptance).not.toBeNull();
    expect(acceptance?.termsVersion).toBe("v3.5.0");
    expect(acceptance?.termsVersion).toBe(TERMS_VERSION);
    expect(Number.isNaN(Date.parse(acceptance?.acceptedAt ?? ""))).toBe(false);
  });

  it("sin sesión (insert rechazado por RLS): la solicitud queda guardada en localStorage, no se pierde", async () => {
    supabaseState.insertError = {
      message: "new row violates row-level security policy",
    };
    const user = userEvent.setup();
    renderCareers();
    await fillForm(user);
    await user.click(
      screen.getByLabelText(
        /Acepto los términos del modelo de moderación voluntaria/i,
      ),
    );
    await user.click(
      screen.getByRole("button", { name: /Enviar solicitud/i }),
    );
    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: expect.stringMatching(/guardada en este dispositivo/i),
        }),
      ),
    );
    const saved = JSON.parse(
      localStorage.getItem("cc_career_applications_v1") ?? "null",
    ) as Array<Record<string, unknown>> | null;
    expect(Array.isArray(saved)).toBe(true);
    expect(saved?.[0]?.nombre).toBe("Ana Prueba");
    expect(saved?.[0]?.correo).toBe("ana@test.com");
    expect(saved?.[0]?.puesto).toBe("Desarrollador Full Stack");
    // La aceptación también queda registrada aunque el insert fallara.
    expect(localStorage.getItem(ACCEPTANCE_KEY)).not.toBeNull();
  });
});

describe("r30-team: Términos — modelo de moderación voluntaria", () => {
  it("la sección del modelo existe, con ancla, y cubre todos los beneficios", () => {
    const { container } = renderTerms();
    expect(container.querySelector("#modelo-moderacion")).not.toBeNull();
    const text = document.body.textContent ?? "";
    expect(text).toMatch(/Modelo de Moderación Voluntaria/i);
    expect(text).toMatch(/voluntari/i);
    expect(text).toMatch(/sin pago en efectivo/i);
    expect(text).toMatch(/Premium gratuito/i);
    expect(text).toMatch(/500 CMPX/i);
    expect(text).toMatch(/Moderador/i);
    expect(text).toMatch(/acceso anticipado/i);
    expect(text).toMatch(/50 CMPX por referido/i);
    expect(text).toMatch(/roles remunerados/i);
    expect(text).toMatch(/equity/i);
    expect(text).toMatch(/carta de recomendación/i);
  });

  it("el tope de 500 CMPX está marcado como PROPUESTA pendiente de confirmación", () => {
    renderTerms();
    const text = document.body.textContent ?? "";
    expect(text).toMatch(/500 CMPX/);
    expect(text).toMatch(/propuesta/i);
    expect(text).toMatch(/pendiente de confirmación/i);
  });

  it("no promete GTK ni equity como garantizados", () => {
    renderTerms();
    const text = document.body.textContent ?? "";
    expect(text).not.toMatch(/GTK garantizado/i);
    expect(text).not.toMatch(/equity garantizado/i);
    expect(text).not.toMatch(/garantizamos.*equity/i);
    expect(text).not.toMatch(/garantizamos.*GTK/i);
    // Lo condicionado se dice como condicionado.
    expect(text).toMatch(/cuando se lance|si la app/i);
  });

  it("el texto nuevo está marcado como BETA interno sin revisión legal", () => {
    renderTerms();
    expect(screen.getAllByText(/BETA/i).length).toBeGreaterThanOrEqual(1);
    expect(document.body.textContent).toMatch(/sin revisión legal/i);
  });

  it("la cláusula beta y la frase exacta de derechos reservados", () => {
    renderTerms();
    const text = document.body.textContent ?? "";
    expect(text).toMatch(/versión beta/i);
    expect(text).toMatch(/pueden añadirse, eliminarse/i);
    expect(text).toMatch(/lanzamiento oficial/i);
    expect(text).toMatch(/actualizaciones, no retrocesos/i);
    expect(text).toContain(
      "ComplicesConecta se reserva el derecho de modificar funciones, criterios y estos términos sin previo aviso; todos los derechos reservados",
    );
  });

  it("el badge de versión legal no cambia (no se confunde con la versión de la app)", () => {
    renderTerms();
    expect(
      screen.getByText("Última actualización: Noviembre 2025 - v3.5.0"),
    ).toBeInTheDocument();
    expect(TERMS_VERSION).toBe("v3.5.0");
  });
});
