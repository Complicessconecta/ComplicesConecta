/**
 * P-64 (ronda del bug de club, 2026-11-29): /clubs/demo abría en la
 * rama admin en cada visita porque `showAdminPanel` se inicializaba
 * desde la marca persistida `demo_club_admin` (localStorage). Una vez
 * que Wacko tocaba "Panel Admin", TODA visita posterior — botón
 * "Clubs" del dock, tarjeta "Club Demo" o URL — abría directo en
 * admin sin nada que lo indicara.
 *
 * Fix: el admin es solo de la visita actual. `showAdminPanel`
 * inicializa en `false` siempre; la marca persistida ya no se lee ni
 * se escribe en ClubsDemo (queda como limpieza defensiva de marcas
 * heredadas); la entrada explícita vive en la sección de
 * administración (/admin/dashboard, "Vista previa del panel del club
 * demo") y llega como pase de una visita en `location.state`
 * (`{ enterAdmin: true }`), que se consume al montar (replace sin
 * state) para que una recarga vuelva a la vista pública.
 *
 * P-64.1: con marca heredada, /clubs/demo abre en pública.
 * P-64.2: la cabecera pública no ofrece "Panel Admin".
 * P-64.3: el pase de una visita entra al admin; visita nueva abre
 *         en pública.
 * P-64.4: el pase se consume al montar (no sobrevive a la recarga).
 * P-64.5: el botón de salida se lee "Salir del panel del club".
 */
import { describe, it, expect, beforeEach, vi } from "vitest";

// Misma convención que r14-stream-e: el cliente real de Supabase no
// se puede importar en vitest. La cadena es thenable porque
// ClubAdminPanel hace `await supabase.from("clubs").select(...)
// .order(...)` (Promise.race contra un timeout de 3 s) y
// clubContentService encadena `.eq().eq().order()`; con isDemoMode
// true el servicio devuelve el respaldo demo sin tocar Supabase.
const makeQuery = () => {
  const q = {
    data: null,
    error: null,
  } as unknown as Record<string, unknown> & {
    then: (resolve: (v: { data: null; error: null }) => void) => void;
  };
  q.then = (resolve) => resolve({ data: null, error: null });
  q.select = () => q;
  q.insert = () => q;
  q.update = () => q;
  q.delete = () => q;
  q.eq = () => q;
  q.order = () => q;
  q.limit = () => q;
  q.single = () => Promise.resolve({ data: null, error: null });
  q.maybeSingle = () => Promise.resolve({ data: null, error: null });
  return q;
};

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => makeQuery(),
    rpc: () => Promise.resolve({ data: null, error: null }),
    auth: {
      getSession: () =>
        Promise.resolve({ data: { session: null }, error: null }),
    },
  },
  isSupabaseConfigured: false,
  isDemoMode: true,
}));

import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";
import { ClubsDemo } from "@/pages/ClubsDemo";
import { CLUB_DEMO_ADMIN_SESSION_KEY } from "@/lib/clubDemoSession";

/** Sonda: registra el `location.state` vigente tras cada render. */
let lastLocationState: unknown = undefined;
const LocationProbe = () => {
  const location = useLocation();
  lastLocationState = location.state;
  return null;
};

const renderClubsDemo = (
  entries: Array<string | { pathname: string; state?: unknown }> = [
    "/clubs/demo",
  ],
) =>
  render(
    <MemoryRouter initialEntries={entries}>
      <LocationProbe />
      <Routes>
        <Route path="/clubs/demo" element={<ClubsDemo />} />
        <Route path="/clubs-public" element={<div>Lista pública</div>} />
        <Route path="/clubs" element={<div>Directorio de clubs</div>} />
        <Route
          path="/clubs-public/demo"
          element={<div>Perfil público demo</div>}
        />
      </Routes>
    </MemoryRouter>,
  );

describe("P-64. /clubs/demo abre siempre en vista pública", () => {
  beforeEach(() => {
    window.localStorage.clear();
    lastLocationState = undefined;
  });

  it("P-64.1: con marca de admin heredada, abre en vista pública, no en admin", () => {
    window.localStorage.setItem(CLUB_DEMO_ADMIN_SESSION_KEY, "true");
    renderClubsDemo();
    expect(screen.getByText("Escribe una reseña")).toBeTruthy();
    expect(
      screen.queryByText("Vista de creador — Modo Demo"),
    ).toBeNull();
    expect(screen.queryByText("Panel de Administración")).toBeNull();
  });

  it("P-64.2: la cabecera pública no ofrece Panel Admin ni botón de cierre del club", () => {
    renderClubsDemo();
    expect(
      screen.queryByRole("button", { name: "Panel Admin" }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Salir del panel del club" }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Cerrar sesión del club" }),
    ).toBeNull();
  });

  it("P-64.3: el pase de una visita entra al admin; una visita nueva abre en pública", () => {
    const { unmount } = renderClubsDemo([
      { pathname: "/clubs/demo", state: { enterAdmin: true } },
    ]);
    expect(screen.getByText("Vista de creador — Modo Demo")).toBeTruthy();
    expect(screen.getByText("Panel de Administración")).toBeTruthy();
    unmount();

    // Visita nueva, sin pase: pública, no admin.
    renderClubsDemo();
    expect(screen.getByText("Escribe una reseña")).toBeTruthy();
    expect(
      screen.queryByText("Vista de creador — Modo Demo"),
    ).toBeNull();
  });

  it("P-64.4: el pase se consume al montar (no sobrevive a una recarga)", () => {
    renderClubsDemo([
      { pathname: "/clubs/demo", state: { enterAdmin: true } },
    ]);
    // El componente reemplaza la entrada sin state al entrar al
    // admin: el `location.state` vigente ya no trae el pase.
    expect(
      (lastLocationState as { enterAdmin?: boolean } | null)?.enterAdmin,
    ).toBeUndefined();
  });

  it("P-64.5: en admin el botón se lee 'Salir del panel del club' y cierra solo el club", () => {
    window.localStorage.setItem("demo_authenticated", "true");
    renderClubsDemo([
      { pathname: "/clubs/demo", state: { enterAdmin: true } },
    ]);
    expect(
      screen.getByRole("button", { name: "Salir del panel del club" }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Cerrar sesión del club" }),
    ).toBeNull();

    fireEvent.click(
      screen.getByRole("button", { name: "Salir del panel del club" }),
    );

    expect(screen.getByText("Lista pública")).toBeTruthy();
    // La sesión demo de la app sobrevive al cierre del club.
    expect(window.localStorage.getItem("demo_authenticated")).toBe(
      "true",
    );
  });
});
