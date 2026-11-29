/**
 * P-64 (ronda del bug de club, 2026-11-29): `Clubs.tsx` renderizaba
 * `<ClubProfileAdmin>` INCONDICIONAL cuando `selectedClub.id ===
 * "demo"`, sin checar sesión ni rol — mientras la rama gemela para
 * los demás clubs exigía `isAdminUser`. Un club demo que llegara al
 * detalle por Supabase (fila con id "demo", slug
 * "aura-club-privado") mostraba el panel de administración a
 * cualquiera.
 *
 * Fix: la rama demo exige la misma guarda que la gemela
 * (`selectedClub.id === "demo" && isAdminUser`).
 *
 * P-64.6: sin admin, el detalle del club demo NO muestra el panel.
 * P-64.7: con admin, el detalle del club demo SÍ muestra el panel
 *         (control positivo: la guarda no lo esconde siempre).
 */
import { describe, it, expect, beforeEach, vi } from "vitest";

const mockNavigate = vi.hoisted(() => vi.fn());
const mockToast = vi.hoisted(() => vi.fn());
const authState = vi.hoisted(() => ({ isAdmin: false }));

// Fila de BD del club demo: id "demo" con el slug público.
const DEMO_ROW = {
  id: "demo",
  slug: "aura-club-privado",
  name: "Aura Club Privado",
  description: "Club demo",
  address: "Av. Demo 123",
  city: "Ciudad de México",
  state: "CDMX",
  rating_average: 4.8,
  rating_count: 128,
  check_in_count: 0,
};

// Misma convención que r14-stream-b: el cliente real de Supabase no
// se puede importar en vitest. En modo "demo-row" la consulta de
// lista resuelve vacía y `single()` devuelve la fila demo (la BD
// tiene el club demo con ese slug).
vi.mock("@/integrations/supabase/client", () => {
  const makeQuery = (): Record<string, unknown> => {
    const q: Record<string, unknown> = {};
    q.select = () => q;
    q.eq = () => q;
    q.order = () => q;
    q.insert = () => q;
    q.update = () => q;
    q.single = () => Promise.resolve({ data: DEMO_ROW, error: null });
    q.maybeSingle = () => Promise.resolve({ data: null, error: null });
    // La cadena es thenable (como PostgREST): loadClubs la espera.
    q.then = (onFulfilled: unknown, onRejected: unknown) =>
      Promise.resolve({ data: [], error: null }).then(
        onFulfilled as (v: unknown) => unknown,
        onRejected as (e: unknown) => unknown,
      );
    return q;
  };
  return {
    supabase: {
      from: () => makeQuery(),
      rpc: () => Promise.resolve({ data: null, error: null }),
      channel: () => ({
        on: () => ({ subscribe: () => ({}) }),
      }),
      removeChannel: vi.fn(),
      functions: { invoke: () => Promise.resolve({ error: null }) },
      auth: {
        getSession: () =>
          Promise.resolve({ data: { session: null }, error: null }),
      },
    },
    isSupabaseConfigured: false,
    isDemoMode: false,
  };
});

vi.mock("@/features/auth/useAuth", () => ({
  useAuth: () => ({
    user: null,
    profile: null,
    signIn: vi.fn(),
    isAuthenticated: () => authState.isAdmin,
    isAdmin: () => authState.isAdmin,
    isDemo: () => false,
    isDemoMode: () => false,
    shouldUseRealSupabase: () => false,
    appMode: "production" as const,
  }),
}));

vi.mock("@/hooks/useToast", () => ({
  useToast: () => ({ toast: mockToast }),
}));

vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return { ...actual, useNavigate: () => mockNavigate };
});

vi.mock("@/services/clubs/clubContentService", () => ({
  loadClubEvents: vi.fn().mockResolvedValue({ items: [] }),
  loadClubDiscounts: vi.fn().mockResolvedValue({ items: [] }),
}));

import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { Clubs } from "@/pages/Clubs";

const renderClubs = (initialEntry: string) =>
  render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/clubs" element={<Clubs />} />
        <Route path="/clubs/:slug" element={<Clubs />} />
      </Routes>
    </MemoryRouter>,
  );

describe("P-64. Guarda de sesión/rol en el panel admin del club demo (Clubs.tsx)", () => {
  beforeEach(() => {
    authState.isAdmin = false;
    mockNavigate.mockClear();
  });

  it("P-64.6: sin admin, el detalle del club demo NO muestra el panel de administración", async () => {
    renderClubs("/clubs/aura-club-privado");
    // El detalle resolvió por la fila de BD (id "demo").
    expect(
      await screen.findByText("Galería", {}, { timeout: 5000 }),
    ).toBeTruthy();
    expect(screen.getByText("Aura Club Privado")).toBeTruthy();
    // Sin sesión ni rol de admin, el panel no se renderiza.
    expect(screen.queryByText("Panel de Administración")).toBeNull();
    expect(screen.queryByText("Solo Dueño")).toBeNull();
    expect(screen.queryByText("Guardar Cambios")).toBeNull();
  });

  it("P-64.7: con admin, el detalle del club demo SÍ muestra el panel de administración", async () => {
    authState.isAdmin = true;
    renderClubs("/clubs/aura-club-privado");
    expect(
      await screen.findByText("Galería", {}, { timeout: 5000 }),
    ).toBeTruthy();
    expect(screen.getByText("Panel de Administración")).toBeTruthy();
  });
});
