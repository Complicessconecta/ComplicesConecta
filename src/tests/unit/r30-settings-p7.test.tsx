/**
 * Ronda 30, bloque H (P-7): "Mostrar distancia" — UNA sola fuente de
 * verdad, UN solo control.
 *
 * Antes: el mismo ajuste `show_distance` vivía en CUATRO sitios —
 * /settings → Privacidad (PrivacySettings), /settings → Ubicación
 * (LocationSettings), perfil Single (SinglePrivacySection) y perfil
 * Pareja (CouplePrivacySection) — y los dos de /settings compartían
 * la misma clave `app_settings:<userId>`: el último "Guardar" ganaba
 * y un cambio sin guardar en una pestaña se perdía si se guardaba
 * desde la otra.
 *
 * Después: fuente única de verdad `app_settings:<userId>` (clave
 * `show_distance`, espejo en `profiles.privacy_settings` en real, vía
 * settingsStorage) y control único en /settings → Privacidad. Los
 * otros tres sitios ya no muestran el control; Ubicación ya no lo
 * escribe al guardar (no puede pisar el valor), y las secciones de
 * perfil conservan el campo en su almacén propio sin exponerlo, para
 * no borrar el valor guardado al guardar otro ajuste.
 *
 * DISCRIMINACIÓN (verificada corriendo este archivo contra el árbol
 * sin el fix — commit 410ed57b):
 * - "Ubicación ya no muestra el control" FALLA (LocationSettings lo
 *   renderiza).
 * - "las secciones de perfil ya no muestran el control" FALLA (ambas
 *   lo renderizan como fila).
 * - "la fuente solo tiene el control en Privacidad" FALLA (el rótulo
 *   "Mostrar distancia" aparece en los 4 archivos).
 * - "Guardar desde Ubicación no pisa el valor" FALLA (el parche de
 *   Ubicación reescribe show_distance:true y borra el false guardado
 *   desde Privacidad).
 * - "cambiarlo en Privacidad persiste y se lee de vuelta" y "el valor
 *   guardado se conserva" PASAN antes y después (pins: Privacidad ya
 *   leía/escribía la clave compartida).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

vi.mock("@/features/auth/useAuth", () => ({
  useAuth: () => ({ user: { id: "user-1" }, isDemo: () => true }),
}));

vi.mock("@/hooks/useToast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

import { PrivacySettings } from "@/components/settings/PrivacySettings";
import { LocationSettings } from "@/components/settings/LocationSettings";
import { SinglePrivacySection } from "@/components/profiles/single/SinglePrivacySection";
import { CouplePrivacySection } from "@/components/profiles/couple/CouplePrivacySection";
import { loadSettingsState } from "@/components/settings/settingsStorage";

const SETTINGS_KEY = "app_settings:user-1";

beforeEach(() => {
  window.localStorage.clear();
  // Sin esto, isDemoMode() es false en vitest (VITE_APP_MODE no está
  // definido → mode "production") y load/saveSettingsState toman la
  // rama REAL de Supabase contra la URL dummy. Estos tests ejercitan
  // la ruta DEMO: la bandera la activa (mismo patrón que
  // r28-settings.test.tsx).
  window.localStorage.setItem("demo_authenticated", "true");
});

const readStored = (): Record<string, unknown> =>
  JSON.parse(window.localStorage.getItem(SETTINGS_KEY) ?? "{}");

describe("R30-P7: exactamente UN control 'Mostrar distancia' en ajustes", () => {
  it("Privacidad lo muestra una sola vez; Ubicación y las secciones de perfil, ninguna", async () => {
    const { unmount } = render(<PrivacySettings />);
    expect(screen.getAllByText("Mostrar distancia")).toHaveLength(1);
    expect(screen.getByLabelText("Mostrar distancia")).toBeInTheDocument();
    unmount();

    render(<LocationSettings />);
    expect(
      screen.queryByText("Mostrar distancia"),
    ).not.toBeInTheDocument();
    unmount();

    render(<SinglePrivacySection userId="user-1" isDemoMode />);
    expect(
      screen.queryByText("Mostrar distancia"),
    ).not.toBeInTheDocument();
    unmount();

    render(<CouplePrivacySection userId="user-1" isDemoMode />);
    expect(
      screen.queryByText("Mostrar distancia"),
    ).not.toBeInTheDocument();
  });

  it("la fuente solo tiene el control en Privacidad (los otros 3 archivos no lo declaran)", () => {
    const base = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../../components",
    );
    const files = {
      settingsPrivacy: "settings/PrivacySettings.tsx",
      settingsLocation: "settings/LocationSettings.tsx",
      singleSection: "profiles/single/SinglePrivacySection.tsx",
      coupleSection: "profiles/couple/CouplePrivacySection.tsx",
    } as const;
    const counts: Record<string, number> = {};
    for (const [name, rel] of Object.entries(files)) {
      const src = readFileSync(path.join(base, rel), "utf8");
      // Solo la DECLARACIÓN del control, no los comentarios (los
      // comentarios RONDA 30 que documentan la eliminación mencionan
      // el rótulo por su nombre): el rótulo JSX `>Mostrar distancia<`
      // en los ajustes, o `label: "Mostrar distancia"` en las filas
      // de las secciones de perfil. Las descripciones ("Mostrar tu
      // distancia aproximada...", "Mostrar la distancia en los
      // perfiles") no cuentan.
      counts[name] = (
        src.match(/>Mostrar distancia<|label: "Mostrar distancia"/g) ?? []
      ).length;
    }
    expect(counts.settingsPrivacy).toBe(1);
    expect(counts.settingsLocation).toBe(0);
    expect(counts.singleSection).toBe(0);
    expect(counts.coupleSection).toBe(0);
  });
});

describe("R30-P7: el único control persiste y se lee de vuelta", () => {
  it("cambiarlo en Privacidad persiste en app_settings:<userId> y sobrevive a remontar", async () => {
    // Semilla distinguible de los defaults: la carga asíncrona queda
    // probada cuando "Mostrar edad" aparece apagada.
    window.localStorage.setItem(
      SETTINGS_KEY,
      JSON.stringify({ show_distance: true, show_age: false }),
    );
    const { unmount } = render(<PrivacySettings />);
    await waitFor(() =>
      expect(screen.getByLabelText("Mostrar edad")).not.toBeChecked(),
    );
    expect(screen.getByLabelText("Mostrar distancia")).toBeChecked();

    fireEvent.click(screen.getByLabelText("Mostrar distancia"));
    fireEvent.click(
      screen.getByRole("button", { name: "Guardar Configuración" }),
    );

    await waitFor(() => {
      expect(readStored().show_distance).toBe(false);
    });
    // La lectura por la vía única (settingsStorage) ve el mismo valor.
    expect(loadSettingsState("user-1", { show_distance: true }).show_distance).toBe(false);

    unmount();
    render(<PrivacySettings />);
    await waitFor(() =>
      expect(screen.getByLabelText("Mostrar distancia")).not.toBeChecked(),
    );
  });

  it("Guardar desde Ubicación ya no pisa el valor guardado desde Privacidad (último Guardar ya no gana)", async () => {
    // Ubicación montada con el valor viejo (true): su estado interno
    // queda en true. La carga se prueba con el radio sembrado.
    window.localStorage.setItem(
      SETTINGS_KEY,
      JSON.stringify({ show_distance: true, search_radius: 50 }),
    );
    render(<LocationSettings />);
    expect(
      await screen.findByText("Radio de búsqueda: 50 km"),
    ).toBeInTheDocument();

    // Simula el Guardar de Privacidad cambiando el valor por fuera.
    window.localStorage.setItem(
      SETTINGS_KEY,
      JSON.stringify({ show_distance: false, search_radius: 50 }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Guardar Configuración" }),
    );

    await waitFor(() => {
      expect(readStored().search_radius).toBe(50);
    });
    // El valor de distancia sigue siendo el de Privacidad.
    expect(readStored().show_distance).toBe(false);
    expect(
      loadSettingsState("user-1", { show_distance: true }).show_distance,
    ).toBe(false);
  });
});

describe("R30-P7: el valor guardado se conserva (no se resetea al default)", () => {
  it("Privacidad lee el false guardado y Guardar no lo devuelve a true", async () => {
    window.localStorage.setItem(
      SETTINGS_KEY,
      JSON.stringify({ show_distance: false, show_age: false }),
    );
    render(<PrivacySettings />);
    await waitFor(() =>
      expect(screen.getByLabelText("Mostrar edad")).not.toBeChecked(),
    );
    expect(screen.getByLabelText("Mostrar distancia")).not.toBeChecked();

    // Guardar sin tocar nada (p. ej. tras cambiar otro ajuste) no
    // resetea el valor.
    fireEvent.click(screen.getByLabelText("Mostrar edad"));
    fireEvent.click(
      screen.getByRole("button", { name: "Guardar Configuración" }),
    );
    await waitFor(() => {
      expect(readStored().show_age).toBe(true);
    });
    expect(readStored().show_distance).toBe(false);
  });

  it("la sección de perfil conserva su valor guardado al guardar otro ajuste (no lo borra)", async () => {
    window.localStorage.setItem(
      "single_privacy:user-1",
      JSON.stringify({ show_distance: false, show_age: true }),
    );
    const { container } = render(
      <SinglePrivacySection userId="user-1" isDemoMode />,
    );
    const toggle = container.querySelector(
      "#single-privacy-show_age",
    ) as HTMLElement;
    expect(toggle).toBeTruthy();
    fireEvent.click(toggle);
    const raw = window.localStorage.getItem("single_privacy:user-1");
    expect(raw).toBeTruthy();
    const stored = JSON.parse(raw as string);
    expect(stored.show_age).toBe(false);
    // El valor de distancia guardado antes sigue intacto en su
    // almacén: quitar el control no borra el dato.
    expect(stored.show_distance).toBe(false);
  });
});
