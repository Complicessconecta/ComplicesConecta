/**
 * Ronda 29, stream G — Píldora del badge de cada diapositiva del
 * modal de bienvenida, extraída de WelcomeModal.tsx.
 *
 * Regla de Wacko (ronda 29): un fix que altera muchos elementos de
 * un archivo se extrae a un archivo nuevo y se llama desde el
 * original, en vez de reescribir el archivo completo. La píldora se
 * repetía en 8 bloques condicionales dentro de WelcomeModal; ahora
 * vive aquí, en un solo mapa paso → (texto, estilo).
 *
 * Causa raíz del bug (evidencia ronda 28,
 * ~/workspace/user/files/433074_28_mekd.jpg): en la diapositiva 3
 * la píldora salía NEGRA y vacía, y en la 3–6 no se distinguía. Los
 * badges usaban colores semánticos (`text-accent`, `from-accent/20`,
 * `bg-secondary` del variant) y en modo oscuro `--accent` y
 * `--secondary` resuelven al mismo azul marino oscuro
 * (`217.2 32.6% 17.5%`, src/styles/index.css): fondo translúcido
 * oscuro sobre la tarjeta púrpura + texto oscuro sobre fondo oscuro
 * = píldora negra vacía. Fix: fondo SÓLIDO de paleta literal +
 * texto de alto contraste en las 8 diapositivas (las 2 sin badge —
 * 1 y 6 — ahora tienen uno), sin tokens semánticos ni gradientes
 * translúcidos. El variant del Badge es "outline" (sin fondo
 * propio): con "secondary", su `hover:bg-secondary/80` sobrevivía
 * al `twMerge` (grupo distinto al del fondo base) y la píldora se
 * oscurecía al pasar el cursor.
 *
 * RONDA 30, stream MODAL (bloque C): el fondo sube un tono
 * (600 → 700) salvo el ámbar, que ya era excelente: el par
 * sky-600 + blanco daba 4.10:1, por debajo del 4.5:1 de WCAG AA
 * para texto normal, y el resto pasaba con poco margen (4.71–
 * 5.70). Con -700 todos los pares quedan >= 5.9:1 (fucsia 6.32,
 * violeta 7.10, azul 6.70, rojo 6.47, cielo 5.93, ámbar 8.97).
 * El reporte en vivo (sin píldora en las diapositivas 1 y 6,
 * píldora oscura y vacía en la 3) coincide exacto con el estado
 * pre-r29 — en r28 las diapositivas 1 y 6 no tenían distintivo y
 * la 3 salía negra y vacía — así que el despliegue probado no
 * llevaba este fix; el contraste es el defecto medible que
 * quedaba en el código.
 */
import { Badge } from "@/components/ui/badge";

const BADGE_BASE =
  "px-4 py-2 rounded-full border shadow-[0_0_20px_rgba(0,0,0,0.35)] backdrop-blur-sm text-sm font-semibold";

/** Paso (0–7) → texto y estilo sólido de alto contraste. */
const SLIDE_BADGES: Record<number, { label: string; className: string }> = {
  0: {
    label: "👋 BIENVENIDO",
    className: `${BADGE_BASE} bg-fuchsia-700 text-white border-white/40 animate-bounce`,
  },
  1: {
    label: "🎁 Recompensas",
    className: `${BADGE_BASE} bg-amber-400 text-amber-950 border-amber-200/60 animate-bounce`,
  },
  2: {
    label: "BETA EXCLUSIVA",
    className: `${BADGE_BASE} bg-violet-700 text-white border-white/40 animate-bounce`,
  },
  3: {
    label: "⚡ PREMIUM GRATIS",
    className: `${BADGE_BASE} bg-fuchsia-700 text-white border-white/40 ring-1 ring-white/30 animate-pulse`,
  },
  4: {
    label: "🌍 WORLD ID PRÓXIMAMENTE",
    className: `${BADGE_BASE} bg-blue-700 text-white border-white/40 animate-bounce`,
  },
  5: {
    label: "🛡️ LEY OLIMPIA",
    className: `${BADGE_BASE} bg-red-700 text-white border-white/40 animate-bounce`,
  },
  6: {
    label: "🛡️ MODERACIÓN SEGURA",
    className: `${BADGE_BASE} bg-sky-700 text-white border-white/40 animate-bounce`,
  },
  7: {
    label: "🎯 EXPLORA TODO",
    className: `${BADGE_BASE} bg-amber-400 text-amber-950 border-amber-200/60 animate-bounce`,
  },
};

export const WelcomeSlideBadge = ({ step }: { step: number }) => {
  const badge = SLIDE_BADGES[step];
  if (!badge) return null;
  return (
    <div className="mb-4">
      <Badge variant="outline" className={badge.className}>
        {badge.label}
      </Badge>
    </div>
  );
};

export default WelcomeSlideBadge;
