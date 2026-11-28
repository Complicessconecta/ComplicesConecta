/**
 * Modal informativo de Staking (próximamente).
 *
 * RONDA 29 (bloque B, punto 1): el staking CMPX/GTK llega con la
 * blockchain (próximamente) y hoy NO hay ningún rendimiento vigente.
 * Este diálogo NO pide cantidad, no calcula recompensas y no crea
 * stakings — solo informa de que el staking llegará próximamente y
 * de que hoy ningún token está bloqueado por staking.
 *
 * Vive en archivo propio por la regla de Wacko (ronda 29): un fix
 * que toca un archivo entero se extrae a un archivo nuevo y el
 * original lo llama — `StakingModal.tsx` solo delega aquí, sin
 * reescribirse. Si el staking se habilita en el futuro, la creación
 * vuelve aquí, con los niveles y rendimientos que se anuncien
 * entonces (nunca con cifras inventadas).
 */

import React, { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/Modal";
import { Button } from "@/components/ui/buttons/Button";
import { Card, CardContent } from "@/components/ui/cards/Card";
import { Lock, CalendarClock } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

interface StakingSoonModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function StakingSoonModal({ isOpen, onClose }: StakingSoonModalProps) {
  const [touchStartY, setTouchStartY] = useState<number | null>(null);
  const [touchEndY, setTouchEndY] = useState<number | null>(null);

  const minSwipeDistance = 60;

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    setTouchEndY(null);
    const touch = e.targetTouches.item(0);
    if (!touch) return;
    setTouchStartY(touch.clientY);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const touch = e.targetTouches.item(0);
    if (!touch) return;
    setTouchEndY(touch.clientY);
  };

  const handleTouchEnd = () => {
    if (touchStartY === null || touchEndY === null) return;
    const distance = touchEndY - touchStartY;
    if (distance > minSwipeDistance) {
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <Dialog open={isOpen} onOpenChange={onClose}>
          <DialogContent
            className="w-[95vw] max-w-md bg-linear-to-br from-purple-900/95 to-blue-900/95 backdrop-blur-md border border-white/20 text-white sm:w-full"
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              transition={{ duration: 0.2 }}
            >
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-white">
                  <motion.div
                    initial={{ rotate: -10 }}
                    animate={{ rotate: 0 }}
                    transition={{ delay: 0.1, type: "spring", stiffness: 200 }}
                  >
                    <Lock className="h-5 w-5" />
                  </motion.div>
                  🔒 Staking · Próximamente
                </DialogTitle>
              </DialogHeader>

              <div className="space-y-4">
                <Card className="bg-blue-500/20 backdrop-blur-sm border-blue-400/30">
                  <CardContent className="p-4">
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-white">
                        <CalendarClock className="h-4 w-4" />
                        <span className="font-semibold">¿Qué es staking?</span>
                      </div>
                      <p className="text-sm text-white/90 wrap-break-word">
                        Guardar tus tokens por un tiempo para apoyar la red. El
                        staking de CMPX y GTK se activará cuando se defina la
                        cadena y se desplieguen los contratos: hoy no hay ningún
                        rendimiento vigente ni staking activo, y ningún token
                        tuyo está bloqueado por staking.
                      </p>
                      <p className="text-sm text-white/80 wrap-break-word mt-2">
                        💡 Los niveles, mínimos y rendimientos se anunciarán
                        cuando se active la blockchain. Mientras tanto, tus CMPX
                        y GTK siguen disponibles para usarlos en la app.
                      </p>
                    </div>
                  </CardContent>
                </Card>

                <div className="flex gap-2 pt-2">
                  <Button
                    onClick={onClose}
                    className="flex-1 bg-purple-600 hover:bg-purple-700 text-white"
                  >
                    Entendido
                  </Button>
                </div>
              </div>
            </motion.div>
          </DialogContent>
        </Dialog>
      )}
    </AnimatePresence>
  );
}
