/**
 * Ronda 29, stream G — Modal de propósito del demo.
 *
 * Sugerencia de Magy (válida, aceptada por Wacko): la gente que entra
 * a la página no sabe que existen versiones demo en Ingresar. Al
 * seleccionar demo ("Explorar como Single" / "Explorar como Pareja")
 * y cargar los perfiles, este modal corto explica qué ES el demo y
 * qué NO es real, antes de llegar al perfil. Es la puerta de
 * entrada, no una interrupción: solo tiene dos salidas, explorar o
 * crear la cuenta real.
 *
 * Presentación + navegación: NO toca auth (establishDemoSession en
 * useAuth queda intacto) y las cuentas demo NO usan email/contraseña.
 * Lo dispara DemoSelector tras el signIn demo exitoso; el CTA
 * principal navega al perfil con `replace: true` (bloque F) y el
 * secundario a /register.
 */
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

interface DemoPurposeModalProps {
  open: boolean;
  accountLabel: "Single" | "Pareja";
  onExplore: () => void;
  onCreateAccount: () => void;
}

export const DemoPurposeModal = ({
  open,
  accountLabel,
  onExplore,
  onCreateAccount,
}: DemoPurposeModalProps) => (
  <AlertDialog open={open}>
    <AlertDialogContent className="bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-50">
      <AlertDialogHeader>
        <AlertDialogTitle>Estás entrando a la versión demo</AlertDialogTitle>
        <AlertDialogDescription>
          {`Vas a explorar como ${accountLabel} con perfiles y datos de ejemplo, libremente y sin registrarte. Esto es una demostración: no hay personas reales, ni dinero real, ni matches reales, y nada de lo que hagas se guarda en el servidor.`}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel onClick={onCreateAccount}>
          Crear mi cuenta real
        </AlertDialogCancel>
        <AlertDialogAction
          onClick={onExplore}
          className="bg-purple-600 hover:bg-purple-700 text-white"
        >
          Entendido, explorar
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
);

export default DemoPurposeModal;
