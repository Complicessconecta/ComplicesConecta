import { useEffect, useState } from "react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/cards/Card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/buttons/Button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Shield,
  Eye,
  EyeOff,
  Users,
  AlertTriangle,
  Trash2,
} from "lucide-react";
import { logger } from "@/lib/logger";
import { dataPrivacyService } from "@/services/core/DataPrivacyService";
import { clearDemoMatchHistory } from "@/lib/demoMatchHistory";
import { useAuth } from "@/features/auth/useAuth";
import {
  deleteActiveDemoSession,
  getActiveDemoSession,
} from "@/lib/demo-registration";
import { useToast } from "@/hooks/useToast";
import {
  loadSettingsStateRemote,
  saveSettingsState,
} from "@/components/settings/settingsStorage";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

const DEFAULT_PRIVACY = {
  profile_visibility: "everyone",
  show_online_status: true,
  show_distance: true,
  show_age: true,
  auto_approve_matches: true,
  // RONDA 28 (bloque J): `block_screenshots` ELIMINADO — el bloqueo de
  // capturas no es una opción del usuario: es nativo y siempre activo
  // por diseño (la APK no permite grabar ni capturar pantalla). El
  // interruptor solo persistía un flag que nadie leía en todo src
  // (ContentProtectionService.initialize() nunca se llamaba) y en web
  // no se pueden bloquear capturas del sistema. La explicación vive
  // ahora en el FAQ (Privacidad y Seguridad). La misma opción sigue en
  // Single/CouplePrivacySection (perfil propio) — pendiente de decisión,
  // fuera del alcance de esta ronda.
  incognito_mode: false,
};

export const PrivacySettings = () => {
  const { user, isDemo } = useAuth();
  const { toast } = useToast();
  const [isDeletingMatches, setIsDeletingMatches] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const [privacy, setPrivacy] = useState(DEFAULT_PRIVACY);

  // Cargar los valores guardados (localStorage en demo, BD en real).
  // Antes el estado siempre arrancaba en los defaults y Guardar solo
  // mostraba un toast sin persistir: al recargar todo se perdía.
  useEffect(() => {
    if (!user?.id || loaded) return;
    let cancelled = false;
    void loadSettingsStateRemote(user.id, DEFAULT_PRIVACY).then((stored) => {
      if (cancelled) return;
      setPrivacy(stored);
      setLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [user?.id, loaded]);

  const handlePrivacyChange = (key: string, value: boolean | string) => {
    setPrivacy((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = async () => {
    logger.info("Privacy settings saved:", privacy);
    const saved = await saveSettingsState(user?.id, privacy);
    if (!saved) {
      toast({
        title: "Error",
        description: "No se pudo guardar: debes estar autenticado",
        variant: "destructive",
      });
      return;
    }
    toast({
      title: "Configuración guardada",
      description: "Tus preferencias de privacidad han sido guardadas",
    });
  };

  const handleDeleteMatches = async () => {
    if (!user?.id) {
      toast({
        title: "Error",
        description: "Debes estar autenticado",
        variant: "destructive",
      });
      return;
    }

    // Ronda 21 (stream B, FAIL 6): en sesión demo los matches son
    // SOLO la semilla local de /matches (`src/pages/Matches.tsx`,
    // sin almacén ni fila en Supabase): borrarlos es marcarlos como
    // eliminados en local (`cc_demo_matches_cleared:<userId>`) y
    // /matches ya no recarga la semilla. El camino anterior llamaba
    // siempre a `dataPrivacyService.deleteMatchHistory`, que consulta
    // la tabla Supabase `matches` para un UUID demo que no existe:
    // fallaba tras ~8 s con toast de error y el historial seguía
    // intacto. Mismo patrón que la rama demo de `handleDeleteAccount`
    // (ronda 15). Solo usuarios reales van al servicio Supabase.
    if (isDemo()) {
      setIsDeletingMatches(true);
      const { deletedCount } = clearDemoMatchHistory(user.id);
      setIsDeletingMatches(false);
      toast({
        title: "✅ Historial eliminado",
        description: `Se eliminaron ${deletedCount} matches de tu historial`,
      });
      return;
    }

    try {
      setIsDeletingMatches(true);
      logger.warn("Requesting to delete match history...");

      const result = await dataPrivacyService.deleteMatchHistory(user.id);

      if (result.success) {
        toast({
          title: "✅ Historial eliminado",
          description: `Se eliminaron ${result.deletedCount} matches de tu historial`,
        });
      } else {
        throw new Error(result.error || "Error desconocido");
      }
    } catch (error) {
      logger.error("Error eliminando historial de matches:", {
        error: error instanceof Error ? error.message : String(error),
      });
      toast({
        title: "Error",
        description: "No se pudo eliminar el historial de matches",
        variant: "destructive",
      });
    } finally {
      setIsDeletingMatches(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (!user?.id) {
      toast({
        title: "Error",
        description: "Debes estar autenticado",
        variant: "destructive",
      });
      return;
    }

    // Ronda 15 (stream C): en sesión demo la cuenta es LOCAL
    // (registro `cc_local_demo_accounts_v1` en localStorage) y NO
    // existe en Supabase. El camino anterior llamaba a
    // `dataPrivacyService.deleteUserAccount`, que encadena ~8 idas y
    // vueltas a Supabase para un UUID que no está allí: en el test
    // del PR #74 el botón se quedó en "Eliminando…" más de 13 s y
    // la cuenta siguió existiendo. Mismo camino que el Eliminar de
    // /demo (`deleteActiveDemoSession`, síncrono, probado en
    // r14-stream-b): borra la cuenta del registro si es registrada
    // no canónica, o solo cierra la sesión si es canónica (Sofía /
    // Carmen & Roberto, fixture no borrable).
    if (isDemo()) {
      const session = getActiveDemoSession();
      setIsDeletingAccount(true);
      const result = deleteActiveDemoSession();
      setIsDeletingAccount(false);
      if (!result.deleted) {
        toast({
          title: "Error",
          description: result.reason ?? "No se pudo eliminar la cuenta demo.",
          variant: "destructive",
        });
        return;
      }
      toast({
        title: "✅ Cuenta eliminada",
        description: session?.isRegistered
          ? `Se eliminó "${session.nickname}" de este navegador.`
          : `Se cerró la sesión demo de "${session?.nickname ?? "la cuenta demo"}".`,
      });
      setTimeout(() => {
        window.location.href = "/";
      }, 1500);
      return;
    }

    try {
      setIsDeletingAccount(true);
      logger.error("Requesting permanent account deletion...");

      const result = await dataPrivacyService.deleteUserAccount(user.id);

      if (result.success) {
        toast({
          title: "✅ Cuenta eliminada",
          description:
            "Tu cuenta ha sido eliminada permanentemente. Serás redirigido...",
          variant: "default",
        });

        // Redirigir a logout o página principal después de un delay
        setTimeout(() => {
          window.location.href = "/";
        }, 3000);
      } else {
        throw new Error(result.errors?.join(", ") || "Error desconocido");
      }
    } catch (error) {
      logger.error("Error eliminando cuenta:", {
        error: error instanceof Error ? error.message : String(error),
      });
      toast({
        title: "Error",
        description:
          "No se pudo eliminar la cuenta completamente. Algunos datos pueden no haberse eliminado.",
        variant: "destructive",
      });
    } finally {
      setIsDeletingAccount(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Profile Visibility */}
      <Card className="shadow-soft">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Eye className="h-5 w-5" />
            Visibilidad del Perfil
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-2">
            <Label>¿Quién puede ver tu perfil?</Label>
            {/* Ronda 22 (stream B): la descripción vivía DEBAJO del
                trigger. El contenido de Radix Select se monta en un Portal
                (src/components/ui/select.tsx) con position="popper" y
                side="bottom": al abrirse, la lista cae justo sobre el texto
                de abajo y lo tapa. Ningún z-index ni sideOffset lo evita,
                porque es un overlay por diseño — el fondo opaco de la
                ronda 21 solo tapó el síntoma (ya no se transparentaba, pero
                la descripción seguía quedando cubierta). La descripción
                ahora va ENCIMA del trigger, fuera de la zona donde cae la
                lista, así que sigue visible con el desplegable abierto. */}
            <p className="text-sm text-muted-foreground">
              Controla quién puede encontrar y ver tu perfil completo
            </p>
            <Select
              value={privacy.profile_visibility}
              onValueChange={(value: string) =>
                handlePrivacyChange("profile_visibility", value)
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="everyone">Todos los usuarios</SelectItem>
                <SelectItem value="matches">Solo mis matches</SelectItem>
                <SelectItem value="premium">Solo usuarios premium</SelectItem>
                <SelectItem value="verified">
                  Solo usuarios verificados
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center justify-between">
            <div>
              <Label htmlFor="show-online">Mostrar estado en línea</Label>
              <p className="text-sm text-muted-foreground">
                Otros usuarios pueden ver si estás activo
              </p>
            </div>
            <Switch
              id="show-online"
              checked={privacy.show_online_status}
              onCheckedChange={(value) =>
                handlePrivacyChange("show_online_status", value)
              }

              className="shrink-0 data-[state=checked]:bg-emerald-500 data-[state=unchecked]:bg-slate-300 dark:data-[state=unchecked]:bg-white/25 [&>span]:bg-white"
            />
          </div>

          {/* RONDA 30 (bloque H, P-7): este es el ÚNICO control de
              "Mostrar distancia" — fuente de verdad
              `app_settings:<userId>` (clave `show_distance`, espejo
              en `profiles.privacy_settings` en real, vía
              settingsStorage). Los duplicados de Ubicación y de las
              secciones de perfil se quitaron: compartían la clave y
              el último "Guardar" ganaba. */}
          <div className="flex items-center justify-between">
            <div>
              <Label htmlFor="show-distance">Mostrar distancia</Label>
              <p className="text-sm text-muted-foreground">
                Mostrar tu distancia aproximada a otros usuarios
              </p>
            </div>
            <Switch
              id="show-distance"
              checked={privacy.show_distance}
              onCheckedChange={(value) =>
                handlePrivacyChange("show_distance", value)
              }

              className="shrink-0 data-[state=checked]:bg-emerald-500 data-[state=unchecked]:bg-slate-300 dark:data-[state=unchecked]:bg-white/25 [&>span]:bg-white"
            />
          </div>

          <div className="flex items-center justify-between">
            <div>
              <Label htmlFor="show-age">Mostrar edad</Label>
              <p className="text-sm text-muted-foreground">
                Mostrar tu edad en el perfil
              </p>
            </div>
            <Switch
              id="show-age"
              checked={privacy.show_age}
              onCheckedChange={(value) =>
                handlePrivacyChange("show_age", value)
              }

              className="shrink-0 data-[state=checked]:bg-emerald-500 data-[state=unchecked]:bg-slate-300 dark:data-[state=unchecked]:bg-white/25 [&>span]:bg-white"
            />
          </div>
        </CardContent>
      </Card>

      {/* Advanced Privacy */}
      <Card className="shadow-soft">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-5 w-5" />
            Privacidad Avanzada
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <Label htmlFor="auto-approve">
                Aprobar matches automáticamente
              </Label>
              <p className="text-sm text-muted-foreground">
                Crear matches automáticamente cuando alguien te gusta
              </p>
            </div>
            <Switch
              id="auto-approve"
              checked={privacy.auto_approve_matches}
              onCheckedChange={(value) =>
                handlePrivacyChange("auto_approve_matches", value)
              }

              className="shrink-0 data-[state=checked]:bg-emerald-500 data-[state=unchecked]:bg-slate-300 dark:data-[state=unchecked]:bg-white/25 [&>span]:bg-white"
            />
          </div>

          {/* RONDA 28 (bloque J): el interruptor "Bloquear capturas de
              pantalla" vivía aquí — eliminado, ver DEFAULT_PRIVACY. */}

          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <EyeOff className="h-4 w-4 text-primary" />
              <div>
                <Label htmlFor="incognito">Modo incógnito</Label>
                <p className="text-sm text-muted-foreground">
                  Navegar sin dejar rastro de visualizaciones
                </p>
              </div>
            </div>
            <Switch
              id="incognito"
              checked={privacy.incognito_mode}
              onCheckedChange={(value) =>
                handlePrivacyChange("incognito_mode", value)
              }

              className="shrink-0 data-[state=checked]:bg-emerald-500 data-[state=unchecked]:bg-slate-300 dark:data-[state=unchecked]:bg-white/25 [&>span]:bg-white"
            />
          </div>
        </CardContent>
      </Card>

      {/* Blocked Users */}
      <Card className="shadow-soft">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5" />
            Usuarios Bloqueados
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-center py-8">
            <Users className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
            <p className="text-sm text-muted-foreground">
              No tienes usuarios bloqueados
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Data Management */}
      <Card className="shadow-soft border-destructive/20">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-destructive">
            <AlertTriangle className="h-5 w-5" />
            Gestión de Datos
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="bg-destructive/5 rounded-lg p-4">
            <h4 className="font-medium text-destructive mb-2">
              Zona Peligrosa
            </h4>
            <p className="text-sm text-muted-foreground mb-4">
              Estas acciones son permanentes y no se pueden deshacer.
            </p>

            <div className="space-y-3">
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    variant="outline"
                    className="w-full justify-start"
                    size="sm"
                    disabled={isDeletingMatches}
                  >
                    <Trash2 className="h-4 w-4 mr-2" />
                    {isDeletingMatches
                      ? "Eliminando..."
                      : "Eliminar historial de matches"}
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>
                      ¿Eliminar historial de matches?
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                      Esta acción eliminará permanentemente tu historial de
                      matches. Esta acción no se puede deshacer.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                    <AlertDialogAction onClick={handleDeleteMatches}>
                      Eliminar
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>

              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    variant="destructive"
                    className="w-full justify-start"
                    size="sm"
                    disabled={isDeletingAccount}
                  >
                    <Trash2 className="h-4 w-4 mr-2" />
                    {isDeletingAccount
                      ? "Eliminando..."
                      : "Eliminar cuenta permanentemente"}
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>
                      ⚠️ ¿Eliminar cuenta permanentemente?
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                      Esta acción eliminará TODOS tus datos de forma permanente:
                      <ul className="list-disc list-inside mt-2 space-y-1">
                        <li>Tu perfil y datos personales</li>
                        <li>Tus imágenes y galería</li>
                        <li>Tu historial de matches</li>
                        <li>Tus mensajes (anonimizados)</li>
                        <li>Tus posts y stories</li>
                        <li>Todas tus preferencias</li>
                      </ul>
                      <strong className="block mt-3 text-destructive">
                        Esta acción NO se puede deshacer.
                      </strong>
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={handleDeleteAccount}
                      className="bg-destructive hover:bg-destructive/90"
                    >
                      Sí, eliminar mi cuenta
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Save Button */}
      <div className="flex justify-end">
        <Button variant="love" size="lg" onClick={handleSave}>
          Guardar Configuración
        </Button>
      </div>
    </div>
  );
};
