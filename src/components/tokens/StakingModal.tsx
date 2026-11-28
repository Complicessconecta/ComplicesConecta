/**
 * Modal de Staking — punto de entrada que usa /tokens.
 *
 * RONDA 29 (bloque B, punto 1 + regla de Wacko de extraer en vez
 * de reescribir): la versión anterior de este archivo CREABA
 * stakings con retorno prometido (+10% en 30 días, ejemplo 100 CMPX
 * → 110 CMPX, "hasta 18% de rendimiento anual" para GTK) y mostraba un resumen de
 * recompensas. Ese código se descarta entero — no se reescribe aquí
 * ni se parcha: el diálogo informativo ("próximamente", sin cifras
 * ni creación de stakings) vive en `StakingSoonModal.tsx` y este
 * archivo solo lo llama, para que /tokens siga importando el mismo
 * nombre con la misma firma. Si el staking se habilita en el futuro,
 * la creación vuelve en el archivo extraído, no aquí.
 */

import { StakingSoonModal } from "@/components/tokens/StakingSoonModal";

interface StakingModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function StakingModal({ isOpen, onClose }: StakingModalProps) {
  return <StakingSoonModal isOpen={isOpen} onClose={onClose} />;
}
