/**
 * Ronda 29 — stream F: botón casa ("Inicio") del dock.
 *
 * Causa (video de Wacko 07:31–07:32 CST + código): el botón nunca tuvo
 * `disabled` (no existe ese atributo en Navigation.tsx), pero se leía
 * como deshabilitado: `handleNavigation("/")` hacía `navigate("/")` y
 * "/" monta Index, cuyo efecto redirige de inmediato al perfil propio
 * cuando hay sesión (Index.tsx:77-90: isAuthenticated() && profile →
 * navigate a /profile-single | /profile-couple). Tocar la casa volvía
 * al mismo perfil, con dos entradas de historial ("/" + perfil) y
 * ningún cambio visible.
 *
 * El fix (Navigation.tsx): con sesión, "Inicio" navega a /feed — el
 * inicio del usuario logueado, demo-seguro (posts demo inmediatos,
 * Feed.tsx:59) — y sin sesión conserva "/" (landing pública).
 *
 * DISCRIMINACIÓN: el test 1 FALLA contra el árbol de la ronda 28
 * (la casa navega a "/" y la ubicación queda en "/"). Pasa con el fix.
 * Lo que solo el test dirigido en dispositivo puede confirmar es que
 * en vivo, en demo, tocar la casa muestra el feed (no el perfil de
 * nuevo) y que Atrás desde el feed vuelve al perfil con una sola
 * entrada, no con el rebote "/" → perfil.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";

const authState = vi.hoisted(() => ({
  demo: true,
  authed: true,
  profileType: "couple",
}));

vi.mock("@/features/auth/useAuth", () => ({
  useAuth: () => ({
    user: authState.authed ? { id: "r29-user" } : null,
    profile: authState.authed ? { profile_type: authState.profileType } : null,
    loading: false,
    signIn: vi.fn(),
    signOut: vi.fn(),
    isAuthenticated: () => authState.authed,
    isAdmin: () => false,
    isDemo: () => authState.demo,
    isDemoMode: () => authState.demo,
    getProfileType: () => authState.profileType,
    shouldUseRealSupabase: () => false,
    appMode: "production" as const,
  }),
}));

vi.mock("@/components/ui/ThemeToggle", () => ({
  ThemeToggle: () => null,
}));

// Precarga en idle del chunk de /settings (Navigation, ronda 16):
// en el test no se descarga el chunk real.
vi.mock("@/pages/Settings", () => ({ default: () => null }));

import { render, fireEvent } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { Navigation } from "@/components/Navigation";

let lastPathname = "";

function LocationSpy() {
  const location = useLocation();
  lastPathname = location.pathname;
  return null;
}

function renderDock(initialPath: string) {
  lastPathname = "";
  const utils = render(
    <MemoryRouter initialEntries={[initialPath]}>
      <LocationSpy />
      <Navigation />
    </MemoryRouter>,
  );
  return utils;
}

function homeButton(container: HTMLElement): HTMLButtonElement {
  const btn = Array.from(container.querySelectorAll("button")).find((b) =>
    (b.textContent ?? "").includes("Inicio"),
  ) as HTMLButtonElement | undefined;
  expect(btn).toBeTruthy();
  return btn!;
}

beforeEach(() => {
  authState.demo = true;
  authState.authed = true;
  authState.profileType = "couple";
});

describe("r29 dock Inicio", () => {
  it("con sesión demo, Inicio navega a /feed (no a /)", () => {
    const { container } = renderDock("/profile-couple");
    expect(lastPathname).toBe("/profile-couple");
    fireEvent.click(homeButton(container));
    expect(lastPathname).toBe("/feed");
  });

  it("con sesión real (no demo), Inicio también navega a /feed", () => {
    authState.demo = false;
    authState.authed = true;
    const { container } = renderDock("/profile-single");
    fireEvent.click(homeButton(container));
    expect(lastPathname).toBe("/feed");
  });

  it("sin sesión, Inicio conserva / (landing pública)", () => {
    authState.demo = false;
    authState.authed = false;
    const { container } = renderDock("/profile-couple");
    fireEvent.click(homeButton(container));
    expect(lastPathname).toBe("/");
  });

  it("el botón Inicio no está deshabilitado (nunca lo estuvo)", () => {
    const { container } = renderDock("/profile-couple");
    const btn = homeButton(container);
    expect(btn.hasAttribute("disabled")).toBe(false);
    expect(btn.getAttribute("aria-disabled")).toBeNull();
  });

  it("en /feed, Inicio queda marcado activo", () => {
    const { container } = renderDock("/profile-couple");
    fireEvent.click(homeButton(container));
    expect(lastPathname).toBe("/feed");
    expect(homeButton(container).className).toContain("bg-purple-100");
  });
});
