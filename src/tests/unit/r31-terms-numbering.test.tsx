/**
 * Ronda 31 — stream B (Block M): la numeración de los Términos saltaba
 * de la sección 7 a la 9 (no existía §8).
 *
 * Causa: la ronda 30 añadió el modelo de moderación voluntaria como §9
 * (id="modelo-moderacion") y la cláusula beta como §10, y renumeró
 * Contacto 8 → 11, dejando el hueco 7 → 9.
 *
 * Fix: modelo de moderación §9 → §8, beta §10 → §9, Contacto §11 → §10.
 * El ancla id="modelo-moderacion" se conserva tal cual (el checkbox de
 * /careers enlaza a /terms#modelo-moderacion). El badge de versión
 * ("Última actualización: Noviembre 2025 - v3.5.0", TERMS_VERSION) no
 * cambia. Ningún contenido de sección cambia — solo números, títulos
 * y referencias cruzadas. El tope de 500 CMPX/mes sigue marcado como
 * PROPUESTA pendiente de confirmación (P-24, lo define Wacko).
 *
 * DISCRIMINACIÓN: este archivo FALLA contra el árbol sin tocar
 * (encabezados 9/10/11 con hueco en el 8) y PASA con el fix.
 * Verificado con la corrida FAIL-before antes de implementar.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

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

import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Terms, { TERMS_VERSION } from "@/pages/Terms";
import Careers from "@/pages/Careers";

function readSrc(rel: string): string {
  return readFileSync(join(process.cwd(), "src", rel), "utf-8");
}

/** Encabezados de sección tal como se renderizan, en orden de aparición. */
function renderedSectionHeadings(): string[] {
  render(
    <MemoryRouter initialEntries={["/terms"]}>
      <Terms />
    </MemoryRouter>,
  );
  return screen
    .getAllByText(/^\d+\. .+/)
    .map((el) => (el.textContent ?? "").trim());
}

const EXPECTED_HEADINGS = [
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
];

describe("r31-terms-numbering: las secciones van del 1 al 10 sin huecos", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it("los encabezados son exactamente 1..10 en orden, con sus títulos", () => {
    expect(renderedSectionHeadings()).toEqual(EXPECTED_HEADINGS);
  });

  it("los números de sección son consecutivos, sin hueco en el 8", () => {
    const numbers = renderedSectionHeadings().map((h) =>
      Number(h.split(".")[0]),
    );
    expect(numbers).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(numbers).not.toContain(11);
  });

  it("no quedan encabezados con los números viejos (9. Modelo / 10. Beta / 11. Contacto)", () => {
    const headings = renderedSectionHeadings();
    expect(headings).not.toContain("9. Modelo de Moderación Voluntaria");
    expect(headings).not.toContain("10. Versión Beta y Cambios");
    expect(headings).not.toContain("11. Contacto");
  });

  it("el modelo de moderación es la §8 y conserva el ancla id=\"modelo-moderacion\"", () => {
    const { container } = render(
      <MemoryRouter initialEntries={["/terms"]}>
        <Terms />
      </MemoryRouter>,
    );
    const anchor = container.querySelector("#modelo-moderacion");
    expect(anchor).not.toBeNull();
    // El ancla está en la tarjeta de la §8: su texto contiene el título §8.
    expect(anchor?.textContent).toMatch(/8\. Modelo de Moderación Voluntaria/);
    expect(anchor?.textContent).toMatch(/500 CMPX/);
  });

  it("la cláusula beta es la §9 y Contacto es la §10", () => {
    const headings = renderedSectionHeadings();
    expect(headings[8]).toBe("9. Versión Beta y Cambios");
    expect(headings[9]).toBe("10. Contacto");
  });

  it("el tope de 500 CMPX sigue marcado como PROPUESTA (contenido intacto, P-24)", () => {
    render(
      <MemoryRouter initialEntries={["/terms"]}>
        <Terms />
      </MemoryRouter>,
    );
    const text = document.body.textContent ?? "";
    expect(text).toMatch(/500 CMPX/);
    expect(text).toMatch(/PROPUESTA pendiente de confirmación/);
  });
});

describe("r31-terms-numbering: referencias cruzadas y versión", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it("el checkbox de /careers enlaza a /terms#modelo-moderacion", () => {
    render(
      <MemoryRouter initialEntries={["/careers"]}>
        <Careers />
      </MemoryRouter>,
    );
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

  it("el badge de versión legal no cambia", () => {
    render(
      <MemoryRouter initialEntries={["/terms"]}>
        <Terms />
      </MemoryRouter>,
    );
    expect(
      screen.getByText("Última actualización: Noviembre 2025 - v3.5.0"),
    ).toBeInTheDocument();
    expect(TERMS_VERSION).toBe("v3.5.0");
  });

  it("en fuente no queda ninguna referencia a las secciones viejas 9/10/11", () => {
    const terms = readSrc("pages/Terms.tsx");
    const careers = readSrc("pages/Careers.tsx");
    for (const src of [terms, careers]) {
      expect(src).not.toMatch(/secci[óo]n 9\b/i);
      expect(src).not.toMatch(/secci[óo]n 10\b/i);
      expect(src).not.toMatch(/secci[óo]n 11\b/i);
      expect(src).not.toMatch(/section 9\b/i);
      expect(src).not.toMatch(/section 10\b/i);
    }
    expect(terms).not.toContain("9. Modelo de Moderación Voluntaria");
    expect(terms).not.toContain("10. Versión Beta y Cambios");
    expect(terms).not.toContain("11. Contacto");
    // El ancla sobrevive a la renumeración.
    expect(terms).toContain('id="modelo-moderacion"');
    expect(careers).toContain("/terms#modelo-moderacion");
    // La versión legal no cambia.
    expect(terms).toContain('TERMS_VERSION = "v3.5.0"');
  });
});
