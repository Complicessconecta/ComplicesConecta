/**
 * P-64 (ronda del bug de club, 2026-11-29): la cabecera pública del
 * club demo ya no ofrece "Panel Admin" a visitantes — la entrada
 * explícita al admin vive en la sección de administración. El
 * Resumen de /admin/dashboard gana una tarjeta "Clubs" con el botón
 * "Vista previa del panel del club demo", que navega a /clubs/demo
 * con el pase de una visita `{ enterAdmin: true }`.
 *
 * La tarjeta NO usa `p.text-2xl` (r23-admin-demo-stats lee TODOS
 * los `p.text-2xl` del Resumen para las stats: 20/20/4/2).
 *
 * P-64.8: el Resumen muestra la tarjeta Clubs con el botón.
 * P-64.9: el botón navega a /clubs/demo con `{ enterAdmin: true }`.
 */
import { describe, it, expect, vi } from "vitest";

const authState = vi.hoisted(() => ({
  user: { id: "p64-demo", email: "sofia@demo.local" } as unknown,
  profile: { id: "p64-demo", display_name: "Sofía" } as unknown,
  session: null as unknown,
  loading: false,
  isDemo: true,
  isAdmin: false,
  isAuthenticated: true,
  getProfileType: () => "single",
  isDemoMode: () => true,
  shouldUseRealSupabase: () => false,
  signIn: vi.fn(),
  signOut: vi.fn(),
  loadProfile: vi.fn(),
  shouldUseProductionAdmin: () => false,
  appMode: "demo" as const,
}));
const mockToast = vi.hoisted(() => vi.fn());
const sbCalls = vi.hoisted(() => ({ from: 0, then: 0 }));

vi.mock("@/lib/logger", () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
  },
}));

// Mismo Supabase encadenable de r22-stream-a / r23: la rama demo no
// debe tocarlo (sbCalls.from === 0); la rama real no se prueba aquí.
vi.mock("@/integrations/supabase/client", () => {
  const COUNT_BY_TABLE: Record<string, number> = {
    profiles: 1247,
    matches: 93,
    clubs: 2,
    worldid_verifications: 5,
    club_applications: 1,
  };
  const DATA_BY_TABLE: Record<string, unknown[]> = {
    profiles: [],
    invitations: [],
    wallet_balances: [],
    reports: [],
    moderation_logs: [],
    user_suspensions: [],
    permanent_bans: [],
    club_applications: [],
    clubs: [],
  };
  const makeQuery = (table: string): Record<string, unknown> => {
    const q: Record<string, unknown> = {
      _count: null as number | null,
      _data: [] as unknown[],
    };
    q.select = (_cols: string, opts?: { count?: string }) => {
      if (opts?.count === "exact") {
        q._count = COUNT_BY_TABLE[table] ?? 0;
        q._data = [];
      } else {
        q._count = null;
        q._data = DATA_BY_TABLE[table] ?? [];
      }
      return q;
    };
    q.eq = () => q;
    q.gte = () => q;
    q.or = () => q;
    q.in = () => q;
    q.order = () => q;
    q.limit = () => q;
    q.insert = () => Promise.resolve({ data: null, error: null });
    q.update = () => q;
    q.single = () => Promise.resolve({ data: null, error: null });
    q.maybeSingle = () => Promise.resolve({ data: null, error: null });
    q.then = (onFulfilled: unknown, onRejected: unknown) => {
      sbCalls.then++;
      const result =
        q._count !== null
          ? { data: null, error: null, count: q._count }
          : { data: q._data, error: null, count: null };
      return Promise.resolve(result).then(
        onFulfilled as (v: unknown) => unknown,
        onRejected as (e: unknown) => unknown,
      );
    };
    return q;
  };
  return {
    supabase: {
      from: (table: string) => {
        sbCalls.from++;
        return makeQuery(table);
      },
      rpc: () => Promise.resolve({ data: false, error: null }),
      channel: () => ({
        on: () => ({ subscribe: () => ({}) }),
      }),
      removeChannel: vi.fn(),
      functions: { invoke: () => Promise.resolve({ error: null }) },
      auth: {
        getSession: () =>
          Promise.resolve({ data: { session: null }, error: null }),
        getUser: () =>
          Promise.resolve({
            data: { user: { id: "p64-demo" } },
            error: null,
          }),
        onAuthStateChange: () => ({
          data: { subscription: { unsubscribe: vi.fn() } },
        }),
      },
    },
    isSupabaseConfigured: false,
    isDemoMode: true,
  };
});

// Como el hook real, useAuth devuelve un objeto NUEVO con funciones
// NUEVAS en cada llamada (sin memoizar).
vi.mock("@/features/auth/useAuth", () => ({
  useAuth: () => ({
    user: authState.user,
    session: authState.session,
    profile: authState.profile,
    loading: authState.loading,
    signIn: authState.signIn,
    signOut: authState.signOut,
    isAdmin: () => authState.isAdmin,
    isDemo: () => authState.isDemo,
    isAuthenticated: () => authState.isAuthenticated,
    getProfileType: () => authState.getProfileType(),
    loadProfile: authState.loadProfile,
    shouldUseProductionAdmin: () => authState.shouldUseProductionAdmin(),
    isDemoMode: () => authState.isDemoMode(),
    shouldUseRealSupabase: () => authState.shouldUseRealSupabase(),
    appMode: authState.appMode,
  }),
}));

vi.mock("@/hooks/useToast", () => ({
  useToast: () => ({ toast: mockToast, toasts: [], dismiss: vi.fn() }),
  toast: mockToast,
}));

import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { Admin } from "@/pages/admin/Admin";

/** Sonda: /clubs/demo muestra el `location.state` que recibió. */
const ClubsDemoProbe = () => {
  const location = useLocation();
  return <div>Estado: {JSON.stringify(location.state)}</div>;
};

const renderAdminAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/admin/dashboard" element={<Admin />} />
        <Route path="/clubs/demo" element={<ClubsDemoProbe />} />
        <Route path="/discover" element={<div>Discover</div>} />
        <Route path="/auth" element={<div>Auth</div>} />
      </Routes>
    </MemoryRouter>,
  );

describe("P-64. Entrada al admin del club demo desde /admin/dashboard", () => {
  it("P-64.8: el Resumen muestra la tarjeta Clubs con el botón de vista previa", async () => {
    renderAdminAt("/admin/dashboard");
    // El Resumen demo cargó (aviso de datos de respaldo).
    expect(
      await screen.findByText("Panel demo — datos de respaldo"),
    ).toBeTruthy();
    expect(screen.getByText("Clubs")).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: "Vista previa del panel del club demo",
      }),
    ).toBeTruthy();
  });

  it("P-64.9: el botón navega a /clubs/demo con el pase { enterAdmin: true }", async () => {
    renderAdminAt("/admin/dashboard");
    expect(
      await screen.findByText("Panel demo — datos de respaldo"),
    ).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Vista previa del panel del club demo",
      }),
    );

    // La sonda /clubs/demo muestra el state con el que se navegó.
    expect(
      await screen.findByText(/"enterAdmin":\s*true/),
    ).toBeTruthy();
  });
});
