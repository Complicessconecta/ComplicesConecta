import * as React from "react";
import { useToast } from "@/hooks/useToast";
import {
  Toast,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from "@/components/ui/toast";

export function Toaster() {
  const { toasts } = useToast();

  // Ronda 39b (P-44, instrumentación [toast-diag]): log cuando cambia
  // la lista que el Toaster ve — si el dispatch loguea y aquí se ven
  // 0, el defecto es C1 (el store/Toaster no lo ve); si se ve 1 y no
  // hay nodo en el DOM, es render Radix/viewport.
  React.useEffect(() => {
    console.info(
      "[toast-diag] toaster render, toasts:",
      toasts.length,
      toasts.map((t) => t.id),
    );
  }, [toasts]);

  return (
    <ToastProvider>
      {toasts.map(function ({ id, title, description, action, ...props }) {
        return (
          <Toast key={id} {...props}>
            <div className="grid gap-1">
              {title && <ToastTitle>{title}</ToastTitle>}
              {description && (
                <ToastDescription>{description}</ToastDescription>
              )}
            </div>
            {action}
            <ToastClose />
          </Toast>
        );
      })}
      {/* RONDA 6 (punto 17): el viewport vive arriba con margen (ver
          ui/toast.tsx); el offset inferior del dock de la ronda 5 ya no
          aplica y se eliminó la prop `dockOffset`. */}
      <ToastViewport />
    </ToastProvider>
  );
}
