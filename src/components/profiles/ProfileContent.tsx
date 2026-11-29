import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/buttons/Button";
import { Card, CardContent } from "@/components/ui/cards/Card";
import {
  Grid3X3,
  Play,
  Upload,
  Trash2,
  MessageCircle,
  Heart,
  Share,
  MoreHorizontal,
  Sparkles,
  Lock as LockIcon,
} from "lucide-react";
import { motion } from "framer-motion";
import StoriesContainer from "@/components/stories/StoriesContainer";
import { ComingSoonModal } from "@/components/modals/ComingSoonModal";
import { FeatureModal } from "@/components/modals/FeatureModal";
import { NFTMintButton } from "@/components/ui/buttons/NFTMintButton";
import { MatchCard } from "@/components/ui/MatchCard";
import CompatibilityModal from "@/components/modals/CompatibilityModal";
import { logger } from "@/lib/logger";
import { toast } from "@/hooks/useToast";
import { useAuth } from "@/features/auth/useAuth";
import {
  AnonymousOwnGalleryAccess,
  PhotoAccessCountdown,
} from "@/components/profiles/shared/PhotoAccessCountdown";
import {
  canonicalDemoOwnerId,
  FRIEND_REQUESTS_CHANGED_EVENT,
  getPhotoAccessStatusSync,
  sendPhotoAccessRequest,
  type PhotoAccessStatus,
} from "@/lib/friends";
import {
  useSmartMatching,
  type UserProfile,
  type PersonalityTraits,
  type MatchingPreferences,
  type ActivityMetrics,
  type VerificationStatus,
} from "@/lib/ai/smartMatching";
import {
  ProfileNavTabs,
  type TabType,
} from "@/components/profiles/ProfileNavTabs";

// Mock Data Generators for AI Matching
const createMockPersonality = (): PersonalityTraits => ({
  openness: Math.floor(Math.random() * 40) + 60,
  conscientiousness: Math.floor(Math.random() * 40) + 60,
  extraversion: Math.floor(Math.random() * 100),
  agreeableness: Math.floor(Math.random() * 40) + 60,
  neuroticism: Math.floor(Math.random() * 30),
  adventurousness: Math.floor(Math.random() * 50) + 50,
  discretion: Math.floor(Math.random() * 40) + 60,
});

const createMockPreferences = (): MatchingPreferences => ({
  ageRange: { min: 18, max: 99 },
  genderPreference: ["single", "pareja"],
  maxDistance: 50,
  interests: [],
  dealBreakers: [],
  importance: {
    personality: 80,
    interests: 60,
    location: 40,
    activity: 50,
    verification: 70,
  },
});

const createMockActivity = (): ActivityMetrics => ({
  lastActive: new Date(),
  responseRate: 90,
  profileCompleteness: 100,
  photosCount: 5,
  messagesExchanged: 100,
  meetingsArranged: 5,
});

const createMockVerification = (): VerificationStatus => ({
  isVerified: true,
  photoVerified: true,
  phoneVerified: true,
  idVerified: true,
  coupleVerified: false,
});

const mockCurrentUser: UserProfile = {
  id: "current-user",
  name: "Usuario Demo",
  age: 30,
  gender: "single",
  location: { city: "CDMX", coordinates: { lat: 19.4326, lng: -99.1332 } },
  interests: ["Música", "Arte", "Tecnología", "Viajes"],
  personality: createMockPersonality(),
  preferences: createMockPreferences(),
  activity: createMockActivity(),
  verification: createMockVerification(),
};

const mockCandidates: UserProfile[] = [
  {
    id: "match-1",
    name: "Valentina",
    age: 24,
    gender: "single",
    location: { city: "CDMX", coordinates: { lat: 19.4326, lng: -99.1332 } },
    interests: ["Música", "Arte", "Fotografía", "Cine"],
    personality: createMockPersonality(),
    preferences: createMockPreferences(),
    activity: createMockActivity(),
    verification: createMockVerification(),
  },
  {
    id: "match-2",
    name: "Pareja Aventurera",
    age: 28,
    gender: "pareja",
    location: {
      city: "Guadalajara",
      coordinates: { lat: 20.6597, lng: -103.3496 },
    },
    interests: ["Viajes", "Lifestyle", "Gastronomía", "Naturaleza"],
    personality: createMockPersonality(),
    preferences: createMockPreferences(),
    activity: createMockActivity(),
    verification: { ...createMockVerification(), coupleVerified: true },
  },
  {
    id: "match-3",
    name: "Sofía",
    age: 26,
    gender: "single",
    location: {
      city: "Monterrey",
      coordinates: { lat: 25.6866, lng: -100.3161 },
    },
    interests: ["Fitness", "Yoga", "Salud", "Lectura"],
    personality: createMockPersonality(),
    preferences: createMockPreferences(),
    activity: createMockActivity(),
    verification: createMockVerification(),
  },
];

interface ProfileContentProps {
  isOwnProfile?: boolean;
  onUploadImage?: () => void;
  onDeletePost?: (postId: string) => void;
  onCommentPost?: (postId: string) => void;
  /**
   * Muestra el post de ejemplo de Ana. Solo es de Ana: /profile/3 lo
   * deja en true (default) y los perfiles propio/de pareja lo pasan en
   * false — antes el post de Ana salía en TODOS los perfiles y además
   * el vacío "No hay posts aún" se mostraba debajo de él (punto 13).
   */
  showExamplePost?: boolean;
  /**
   * Ronda 8 (punto 14): el perfil ANÓNIMO no puede publicar posts
   * (solo crear reseñas): con false se oculta "Crear Post" y se
   * explica la regla en el vacío. Default true (resto de perfiles).
   */
  allowCreatePost?: boolean;
  /**
   * Ronda 8 (punto 14): el perfil ANÓNIMO no tiene NFTs: con false
   * se ocultan "Crear NFT" y el botón de mintear de la galería.
   * Default true (resto de perfiles).
   */
  allowNft?: boolean;
  /**
   * Ronda 9 (stream A, punto 1): perfil ANÓNIMO. Su galería es
   * LIMITADA y propia: sin las fotos demo genéricas (2 públicas +
   * 3 privadas borrosas "Click para solicitar" que no eran de nadie)
   * y sin sección "Fotos Privadas" genérica. El resto de la galería
   * exige solicitud de acceso (1 acceso, expira en 24 h).
   */
  isAnonymous?: boolean;
  /**
   * Ronda 10 (stream A, punto A6): quién ve la galería limitada y
   * de quién es. Con acceso concedido y vigente, el bloque muestra
   * la cuenta atrás (24 h desde la aceptación); sin acceso, el aviso
   * de pedirlo. Sin estos ids no hay cuenta atrás que mostrar.
   */
  galleryViewerId?: string | undefined;
  galleryOwnerId?: string | undefined;
  /**
   * Ronda 35 (stream C, G2-b): modo demo de la solicitud que envía
   * la baldosa "Click para solicitar" (misma bandera que recibe
   * PhotoAccessRequestButton en la página que monta este contenido).
   * Sin ella, la solicitud caería en la rama real de Supabase.
   */
  galleryIsDemo?: boolean;
}

export const ProfileContent: React.FC<ProfileContentProps> = ({
  isOwnProfile = false,
  onUploadImage,
  onDeletePost,
  onCommentPost,
  showExamplePost = true,
  allowCreatePost = true,
  allowNft = true,
  isAnonymous = false,
  galleryViewerId,
  galleryOwnerId,
  galleryIsDemo = false,
}) => {
  const navigate = useNavigate();
  const { user, profile, isAuthenticated } = useAuth();
  const currentUserId = user?.id ?? profile?.id ?? "current-user";

  // Ronda 35 (stream C, G2-b): la baldosa "Click para solicitar"
  // de la galería privada SOLO disparaba un toast de aviso
  // ("Contenido privado / Solicita acceso...") y nunca enviaba la
  // solicitud que su etiqueta promete — en vivo se ve como un clic
  // que no hace nada: el toast dura 3,5 s arriba mientras se mira
  // la foto, y la galería no cambia en nada (ni solicitud guardada,
  // ni estado). Ahora el clic SOLICITA de verdad por el mismo
  // mecanismo que PhotoAccessRequestButton (sendPhotoAccessRequest):
  // en éxito, toast "Solicitud de fotos enviada" y el botón de
  // solicitud de la página cambia solo a su píldora de enviada
  // (writeLocalRequests dispara FRIEND_REQUESTS_CHANGED_EVENT y el
  // botón re-lee). Sin dueño conocido (la página no pasó
  // galleryOwnerId) o siendo el propio dueño, se conserva el aviso
  // de antes: no se puede pedir acceso sin saber a quién.
  const handleRequestPrivatePhotos = async () => {
    const viewerId = galleryViewerId ?? currentUserId;
    if (!galleryOwnerId || viewerId === galleryOwnerId) {
      toast({
        title: "Contenido privado",
        description: "Solicita acceso para ver fotos privadas",
      });
      return;
    }
    const result = await sendPhotoAccessRequest(
      viewerId,
      galleryOwnerId,
      undefined,
      galleryIsDemo,
    );
    // Ronda 39b (P-44, instrumentación [toast-diag]): si este log
    // falta en la consola viva, el handler no llegó al toast (C1).
    console.info(
      "[toast-diag] request result",
      result.ok,
      result.error ?? null,
    );
    if (result.ok) {
      // Ronda 37 (stream B, baldosa privada): el estado de la
      // baldosa se fija desde el resultado. En real no hay evento
      // local que la re-lea (el insert es Supabase); en demo el
      // evento de writeLocalRequests ya la re-leyó al mismo valor.
      setTilePhotoStatus("pending");
      toast({
        title: "Solicitud de fotos enviada",
        description: "Tu solicitud quedó registrada como pendiente.",
        // Ronda 36 (stream B, P-44): 6000 ms como el botón
        // (PhotoAccessRequestButton): el toast debe seguir vivo
        // pasada la ventana de 4 s del dirigido r35.
        duration: 6000,
      });
    } else {
      // Duplicado u otro rechazo: re-leer el estado guardado para
      // que la baldosa refleje la pendiente que ya existe (o la
      // concesión viva) y nunca vuelva a "Click para solicitar"
      // cuando ya hay una solicitud. En real sin duplicado local el
      // estado queda en "none" y la baldosa no cambia.
      setTilePhotoStatus(getPhotoAccessStatusSync(viewerId, galleryOwnerId));
      toast({
        title: "No se pudo enviar la solicitud",
        description: result.error ?? "Inténtalo de nuevo.",
        // Ronda 36 (stream B, P-44): el motivo también "hay que
        // alcanzar a leerlo" (misma duración que el éxito).
        duration: 6000,
      });
    }
  };

  // Ronda 37 (stream B, baldosa privada): la baldosa "Click para
  // solicitar" era JSX estático — nunca leía el estado de la
  // solicitud. Tras enviar desde el botón (a) seguía invitando a un
  // clic que la guarda de duplicado de sendPhotoAccessRequest
  // rechaza ("Ya pediste acceso a las fotos"), y tras enviar desde
  // la propia baldosa en limpio tampoco cambiaba: la única
  // confirmación era el toast (invisible en vivo en el perfil,
  // P-44) + la píldora del botón en otra zona de la página. En vivo
  // el toque se veía como un no-op (dirigido r36 (b): dos toques,
  // cero efecto). Ahora la baldosa lee el estado guardado
  // (getPhotoAccessStatusSync, el mismo que lee el botón) al montar,
  // tras su propio envío y cuando otra vista cambia el almacén
  // (FRIEND_REQUESTS_CHANGED_EVENT, mismo patrón r14 F3 del botón):
  // pendiente → "Solicitud enviada"; concedido vigente → "Acceso
  // concedido". Sin dueño conocido o siendo el propio dueño, el
  // estado queda en "none" y la baldosa no cambia (el aviso de
  // "Contenido privado" del handler sigue como antes).
  const tileViewerId = galleryViewerId ?? currentUserId;
  const [tilePhotoStatus, setTilePhotoStatus] =
    useState<PhotoAccessStatus>("none");
  useEffect(() => {
    if (!galleryOwnerId || tileViewerId === galleryOwnerId) {
      setTilePhotoStatus("none");
      return;
    }
    setTilePhotoStatus(getPhotoAccessStatusSync(tileViewerId, galleryOwnerId));
  }, [tileViewerId, galleryOwnerId]);
  useEffect(() => {
    if (!galleryOwnerId || tileViewerId === galleryOwnerId) return;
    const refreshTileStatus = () =>
      setTilePhotoStatus(
        getPhotoAccessStatusSync(tileViewerId, galleryOwnerId),
      );
    window.addEventListener(FRIEND_REQUESTS_CHANGED_EVENT, refreshTileStatus);
    return () =>
      window.removeEventListener(
        FRIEND_REQUESTS_CHANGED_EVENT,
        refreshTileStatus,
      );
  }, [tileViewerId, galleryOwnerId]);

  // Ronda 11 (stream A, 1f): la cuenta atrás del acceso concedido a
  // la galería limitada vive en PhotoAccessCountdown (tick de 1 s,
  // HH:MM:SS). El bloque anterior calculaba los ms restantes con un
  // tick de 30 s y formato "23 h 12 min" (cambia cada minuto): en un
  // test corto parecía texto estático. Además, siendo el DUEÑO
  // (viewer === owner) el helper devuelve null y siempre caía en el
  // texto estático: el dueño ve ahora la lista de accesos que él
  // concedió (GrantedGalleryAccessList).
  const isAnonymousGalleryOwner =
    isAnonymous &&
    !!galleryViewerId &&
    !!galleryOwnerId &&
    canonicalDemoOwnerId(galleryViewerId) ===
      canonicalDemoOwnerId(galleryOwnerId);
  const isAuthFn =
    typeof isAuthenticated === "function"
      ? isAuthenticated()
      : !!isAuthenticated;
  const loginLabel = "Configuración";

  const nftFileInputRef = useRef<HTMLInputElement | null>(null);
  const [nftImageFile, setNftImageFile] = useState<File | undefined>(undefined);

  // State lifted or managed here
  const [activeTab, setActiveTab] = useState<TabType>("posts");
  const [showComingSoon, setShowComingSoon] = useState(false);
  const [showFeatureModal, setShowFeatureModal] = useState(false);
  const [likeCount, setLikeCount] = useState(24);
  const [isLiked, setIsLiked] = useState(false);
  const [demoPost, setDemoPost] = useState<any>(null);
  const [demoPostLikes, setDemoPostLikes] = useState(0);
  const [demoPostComments, setDemoPostComments] = useState(0);
  const [showComments, setShowComments] = useState(false);
  const { findMatches } = useSmartMatching();
  const [matches, setMatches] = useState<any[]>([]);
  const [selectedMatch, setSelectedMatch] = useState<any>(null);

  useEffect(() => {
    // Simular carga de matches con IA
    const results = findMatches(mockCurrentUser, mockCandidates, { limit: 10 });

    const formattedMatches = results.matches.map((match) => {
      const candidate = mockCandidates.find((c) => c.id === match.userId);
      return {
        id: match.userId,
        name: candidate?.name || "Usuario",
        age: candidate?.age || 25,
        bio: candidate?.interests.join(" • ") || "Sin bio",
        location: candidate?.location.city,
        avatar: `https://images.unsplash.com/photo-${match.userId === "match-1" ? "1531123897727-8f129e1688ce" : match.userId === "match-2" ? "1522071820081-009f0129c71c" : "1534528741775-53994a69daeb"}?w=400&h=400&fit=crop`,
        compatibility: match.totalScore,
        reasons: match.reasons.slice(0, 3),
        fullReasons: match.reasons,
        breakdown: match.breakdown,
        variant: "grid" as const,
        accountType: (candidate?.gender === "pareja" ? "couple" : "single") as
          "single" | "couple",
        verified: candidate?.verification.isVerified,
      };
    });

    setMatches(formattedMatches);
  }, []);

  const handleMatchAction = (
    id: string,
    action: "like" | "pass" | "super-like",
  ) => {
    // En un caso real, aquí se llamaría a la API
    logger.info("Match action en ProfileNavTabs", { id, action });

    if (action === "super-like") {
      toast({
        title: "Super Like enviado",
        description:
          "✨ ¡Has dado Super Like a este perfil! Se notificará al usuario inmediatamente.",
      });
    }

    setMatches((prev) => prev.filter((m) => m.id !== id));
  };

  const renderTabContent = () => {
    switch (activeTab) {
      case "posts":
        return (
          <div className="space-y-4">
            {/* Posts Grid */}
            <div className="grid grid-cols-1 gap-4">
              {/* Post Example - Perfil Single (Ana). Solo se renderiza
                  cuando showExamplePost (es el post DE Ana: en /profile/3
                  sí, en el perfil propio o de pareja no). */}
              {showExamplePost && (
                <Card className="bg-white dark:bg-white/10 backdrop-blur-md border-slate-200 dark:border-white/20">
                  <CardContent className="p-4">
                    <div className="flex items-start gap-3 mb-3">
                      <div className="w-10 h-10 rounded-full bg-linear-to-br from-fuchsia-400 to-purple-600 flex items-center justify-center text-white font-bold">
                        A
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            Ana
                          </span>
                          <span className="text-slate-500 dark:text-white/60 text-sm">
                            hace 2h
                          </span>
                        </div>
                        <p className="text-slate-700 dark:text-white/90 text-sm">
                          Disfrutando de un día increíble y conociendo nuevos
                          lugares ✨
                        </p>
                      </div>
                      {isOwnProfile && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-slate-500 dark:text-white/60 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10"
                          onClick={() => onDeletePost?.("post-1")}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      )}
                    </div>

                    {/* Post Image */}
                    <div className="aspect-video bg-linear-to-br from-purple-400 to-fuchsia-600 rounded-lg mb-3 overflow-hidden">
                      <img
                        src="https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=600&h=400&fit=crop"
                        alt="Post"
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          e.currentTarget.src =
                            "https://images.unsplash.com/photo-1529626455594-4ff0802cfb7e?w=600&h=400&fit=crop";
                        }}
                      />
                    </div>

                    {/* Post Actions */}
                    <div className="flex items-center gap-4">
                      <motion.div
                        whileTap={{ scale: 0.9 }}
                        animate={isLiked ? { scale: [1, 1.2, 1] } : {}}
                        transition={{ duration: 0.3 }}
                      >
                        <Button
                          variant="ghost"
                          size="sm"
                          className={`flex items-center gap-2 transition-colors ${
                            isLiked
                              ? "text-fuchsia-400 hover:text-fuchsia-500"
                              : "text-slate-500 dark:text-white/60 hover:text-fuchsia-500 dark:hover:text-fuchsia-400"
                          } hover:bg-white/10`}
                          onClick={() => {
                            setIsLiked(!isLiked);
                            setLikeCount((prev) =>
                              isLiked ? prev - 1 : prev + 1,
                            );
                          }}
                        >
                          <Heart
                            className={`w-4 h-4 ${
                              isLiked ? "fill-fuchsia-400" : ""
                            }`}
                          />
                          <span className="text-sm">{likeCount}</span>
                        </Button>
                      </motion.div>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-slate-500 dark:text-white/60 hover:text-blue-500 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2"
                        onClick={() => onCommentPost?.("post-1")}
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span className="text-sm">8</span>
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-slate-500 dark:text-white/60 hover:text-green-500 dark:hover:text-green-400 hover:bg-slate-100 dark:hover:bg-white/10"
                        onClick={() => {
                          toast({
                            title: "Compartir",
                            description: "🔗 Compartir post (Función demo)",
                          });
                        }}
                      >
                        <Share className="w-4 h-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-slate-500 dark:text-white/60 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 ml-auto"
                        onClick={() => {
                          const options = window.confirm(
                            "⚙️ MÁS OPCIONES\n\n✅ Guardar post\n✅ Reportar\n✅ Ocultar\n\n(Función demo)",
                          );
                          if (options) {
                            toast({
                              title: "Acción guardada",
                              description: "✅ Acción guardada",
                            });
                          }
                        }}
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Post Demo Creado */}
              {demoPost && (
                <Card className="bg-white dark:bg-white/10 backdrop-blur-md border-slate-200 dark:border-white/20 mb-4">
                  <CardContent className="p-4">
                    <div className="flex items-start gap-3 mb-3">
                      <div className="w-10 h-10 rounded-full bg-linear-to-br from-blue-400 to-purple-600 flex items-center justify-center text-white font-bold">
                        D
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            Demo User
                          </span>
                          <span className="text-slate-500 dark:text-white/60 text-sm">
                            hace 1 min
                          </span>
                        </div>
                        <p className="text-slate-700 dark:text-white/90 text-sm">
                          {demoPost.content}
                        </p>
                      </div>
                    </div>
                    <div className="aspect-video bg-linear-to-br from-blue-400 to-purple-600 rounded-lg mb-3 flex items-center justify-center">
                      <Sparkles className="h-14 w-14 text-white" />
                    </div>
                    <div className="flex items-center gap-4">
                      <motion.div whileTap={{ scale: 0.9 }}>
                        <Button
                          variant="ghost"
                          size="sm"
                          className={`flex items-center gap-2 ${demoPostLikes > 0 ? "text-fuchsia-400" : "text-slate-500 dark:text-white/60 hover:text-fuchsia-500 dark:hover:text-fuchsia-400"}`}
                          onClick={() => setDemoPostLikes((prev) => prev + 1)}
                        >
                          <Heart
                            className={`w-4 h-4 ${demoPostLikes > 0 ? "fill-fuchsia-400" : ""}`}
                          />
                          <span className="text-sm">{demoPostLikes}</span>
                        </Button>
                      </motion.div>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-slate-500 dark:text-white/60 hover:text-blue-500 dark:hover:text-blue-400 flex items-center gap-2"
                        onClick={() => {
                          setShowComments(!showComments);
                          if (!showComments) {
                            setDemoPostComments((prev) => prev + 1);
                          }
                        }}
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span className="text-sm">{demoPostComments}</span>
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-slate-500 dark:text-white/60 hover:text-green-500 dark:hover:text-green-400"
                      >
                        <Share className="w-4 h-4" />
                      </Button>
                    </div>
                    {showComments && (
                      <div className="mt-4 p-3 bg-slate-100 dark:bg-white/5 rounded-lg">
                        <p className="text-slate-500 dark:text-white/70 text-sm mb-2">
                          💬 Comentarios demo:
                        </p>
                        <div className="space-y-2">
                          <div className="text-xs text-slate-500 dark:text-white/60">
                            <span className="font-semibold text-slate-900 dark:text-white">
                              Usuario 1:
                            </span>{" "}
                            ¡Me encanta! 😍
                          </div>
                          <div className="text-xs text-slate-500 dark:text-white/60">
                            <span className="font-semibold text-slate-900 dark:text-white">
                              Usuario 2:
                            </span>{" "}
                            Genial 👏
                          </div>
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}

              {/* Empty State: solo cuando NO hay ningún post visible.
                  Antes solo miraba `demoPost` y el post de ejemplo de Ana
                  se renderizaba siempre: en /profile/3 salía el post de
                  Ana seguido de "No hay posts aún" (punto 13). */}
              {!demoPost && !showExamplePost && (
                <div className="text-center py-12">
                  <Grid3X3 className="w-12 h-12 mx-auto mb-4 text-slate-300 dark:text-white/40" />
                  <p className="text-slate-500 dark:text-white/60 mb-4">
                    No hay posts aún
                  </p>
                  {isOwnProfile && allowCreatePost && (
                    <Button
                      onClick={() => {
                        onUploadImage?.();
                        setDemoPost({
                          id: `demo-${Date.now()}`,
                          content: "¡Nuevo post demo creado!",
                          timestamp: new Date().toISOString(),
                        });
                      }}
                      className="bg-linear-to-r from-fuchsia-500 to-purple-600 hover:from-fuchsia-600 hover:to-purple-700 text-white"
                    >
                      <Upload className="w-4 h-4 mr-2" />
                      Crear Post
                    </Button>
                  )}
                  {isOwnProfile && !allowCreatePost && (
                    <p className="text-slate-500 dark:text-white/60 text-sm">
                      Las cuentas anónimas no publican posts: solo pueden crear
                      reseñas.
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        );

      case "stories":
        return (
          <div className="space-y-4">
            <StoriesContainer />
            <div className="text-center py-8">
              <Play className="w-12 h-12 mx-auto mb-4 text-slate-300 dark:text-white/40" />
              <p className="text-slate-500 dark:text-white/60 mb-4">
                Tus historias aparecerán aquí
              </p>
              {isOwnProfile && (
                <Button
                  onClick={onUploadImage}
                  className="bg-linear-to-r from-fuchsia-500 to-purple-600 hover:from-fuchsia-600 hover:to-purple-700 text-white"
                >
                  <Upload className="w-4 h-4 mr-2" />
                  Crear Historia
                </Button>
              )}
            </div>
          </div>
        );

      case "gallery":
        return (
          <div className="space-y-6">
            {/* Add Photo / Mint NFT Actions.
                Ronda 8 (punto 14): sin NFTs en el perfil anónimo:
                se ocultan "Crear NFT" y el minteo (queda "Subir Foto"). */}
            {isOwnProfile && (
              <div className="flex flex-wrap gap-4 mb-4 p-4 bg-slate-100 dark:bg-white/5 rounded-xl border border-slate-200 dark:border-white/10">
                <Button
                  onClick={onUploadImage}
                  className="flex-1 bg-linear-to-r from-fuchsia-500 to-purple-600 hover:from-fuchsia-600 hover:to-purple-700 text-white"
                >
                  <Upload className="w-4 h-4 mr-2" />
                  Subir Foto
                </Button>

                {allowNft && (
                  <>
                    <input
                      ref={nftFileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      aria-label="Seleccionar archivo de imagen NFT"
                      title="Seleccionar archivo de imagen para NFT (JPEG, PNG, WebP)"
                      placeholder="Imagen NFT"
                      onChange={(e) => {
                        const file = e.currentTarget.files?.[0];
                        if (!file) return;
                        setNftImageFile(file);
                        logger.info("NFT image selected", {
                          name: file.name,
                          size: file.size,
                          type: file.type,
                        });
                      }}
                    />

                    <Button
                      onClick={() => nftFileInputRef.current?.click()}
                      className="flex-1 bg-linear-to-r from-purple-600 to-blue-600 hover:from-purple-700 hover:to-blue-700 text-white"
                    >
                      Crear NFT
                    </Button>
                  </>
                )}
              </div>
            )}

            {isOwnProfile && allowNft && nftImageFile && (
              <div className="p-4 bg-slate-100 dark:bg-white/5 rounded-xl border border-slate-200 dark:border-white/10 space-y-3">
                <div className="text-sm text-slate-500 dark:text-white/80">
                  Imagen seleccionada:{" "}
                  <span className="text-slate-900 dark:text-white font-semibold">
                    {nftImageFile.name}
                  </span>
                </div>

                <NFTMintButton
                  userId={currentUserId || "current-user"}
                  type="single"
                  nftName={nftImageFile.name.replace(/\.[^.]+$/, "")}
                  nftDescription="NFT creado desde galería"
                  imageFile={nftImageFile}
                  buttonText="Mintear NFT"
                  onMintSuccess={(nft) => {
                    setNftImageFile(undefined);
                    toast({
                      title: "NFT creado",
                      description: `NFT Creado: ${nft.token_id}`,
                    });
                  }}
                  className="w-full"
                />
              </div>
            )}

            {/* Gallery Grid Pública.
                Ronda 9 (stream A, punto 1): el perfil anónimo NO
                muestra las 2 fotos demo genéricas (no son suyas): su
                galería pública es limitada y propia; sin fotos subidas
                aún, vacío explícito en vez de contenido ajeno. */}
            {isAnonymous ? (
              <div>
                <h4 className="text-slate-900 dark:text-white font-semibold mb-3 flex items-center gap-2">
                  <Upload className="w-4 h-4" />
                  Fotos Públicas
                </h4>
                <p className="text-center text-sm text-slate-500 dark:text-white/60 py-8">
                  {isOwnProfile
                    ? "Tu galería anónima aún no tiene fotos públicas. Sube tu primera foto con el botón de arriba."
                    : "Este perfil anónimo aún no tiene fotos públicas."}
                </p>
              </div>
            ) : (
              <div>
                <h4 className="text-slate-900 dark:text-white font-semibold mb-3 flex items-center gap-2">
                  <Upload className="w-4 h-4" />
                  Fotos Públicas
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  <div className="aspect-square bg-linear-to-br from-fuchsia-400 to-purple-600 rounded-lg overflow-hidden">
                    <img
                      src="https://images.unsplash.com/photo-1531123897727-8f129e1688ce?w=400&h=400&fit=crop&crop=faces&auto=format&q=80"
                      alt="Galería 1"
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        e.currentTarget.src =
                          "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400&h=400&fit=crop&crop=face";
                      }}
                    />
                  </div>
                  <div className="aspect-square bg-linear-to-br from-purple-400 to-blue-600 rounded-lg overflow-hidden">
                    <img
                      src="https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&h=400&fit=crop&crop=faces&auto=format&q=80"
                      alt="Galería 2"
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        e.currentTarget.src =
                          "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400&h=400&fit=crop&crop=face";
                      }}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Gallery Privada con Lock.
                Ronda 9 (stream A, punto 1): en el perfil anónimo NO
                existe la sección genérica "Fotos Privadas" con 3 fotos
                demo borrosas ("Click para solicitar") que no eran de
                nadie (hallazgo del test ronda 8). En su lugar, la
                superficie de galería LIMITADA: el resto de fotos exige
                solicitud de acceso — 1 acceso que expira a las 24 h y
                se vuelve a pedir al expirar (TTL en friends.ts). El
                botón de solicitud vive en el perfil
                (PhotoAccessRequestButton); aquí va el aviso, no fotos
                ajenas. */}
            {isAnonymous ? (
              <div>
                <h4 className="text-slate-900 dark:text-white font-semibold mb-3 flex items-center gap-2">
                  <Upload className="w-4 h-4" />
                  <span className="inline-flex items-center gap-2">
                    <span>Galería limitada</span>
                    <LockIcon className="w-4 h-4" />
                  </span>
                </h4>
                <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 p-4 text-sm text-slate-500 dark:text-white/70">
                  <p>
                    Esta galería es limitada: solo se ven algunas fotos
                    públicas. Para ver el resto, pide acceso al dueño del
                    perfil.
                  </p>
                  {/* Ronda 11 (stream A, 1f): con acceso concedido y
                      vigente, la cuenta atrás EN VIVO (1 s, HH:MM:SS);
                      el dueño ve los accesos que él concedió; sin
                      acceso, el aviso de pedirlo. Antes el formato era
                      "23 h 12 min" con tick de 30 s y el dueño siempre
                      veía el texto estático (test ronda 10: "sin cuenta
                      atrás visible").
                      Ronda 12 (stream A, 3a): siendo el DUEÑO, la
                      pestaña también muestra los accesos que LE
                      concedieron a él (AnonymousOwnGalleryAccess): la
                      lista de concedidos-por-él estaba vacía y la
                      pestaña no mostraba ninguna cuenta atrás. */}
                  {isAnonymousGalleryOwner ? (
                    <AnonymousOwnGalleryAccess
                      ownerId={galleryOwnerId ?? ""}
                      viewerId={galleryViewerId ?? ""}
                      className="mt-2 font-semibold text-slate-900 dark:text-white"
                    />
                  ) : (
                    <PhotoAccessCountdown
                      viewerId={galleryViewerId ?? ""}
                      ownerId={galleryOwnerId ?? ""}
                      className="mt-2 font-semibold text-slate-900 dark:text-white"
                      fallback={
                        <p className="mt-2">
                          1 acceso concedido expira a las 24 h; al expirar
                          tienes que volver a pedirlo.
                        </p>
                      }
                    />
                  )}
                </div>
              </div>
            ) : (
              <div>
                <h4 className="text-slate-900 dark:text-white font-semibold mb-3 flex items-center gap-2">
                  <Upload className="w-4 h-4" />
                  <span className="inline-flex items-center gap-2">
                    <span>Fotos Privadas</span>
                    <LockIcon className="w-4 h-4" />
                  </span>
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  <div
                    className="aspect-square rounded-lg overflow-hidden relative cursor-pointer"
                    onClick={() => void handleRequestPrivatePhotos()}
                  >
                    <img
                      src="https://images.unsplash.com/photo-1529626455594-4ff0802cfb7e?w=400&h=400&fit=crop"
                      alt="Foto privada 1"
                      className="w-full h-full object-cover filter blur-lg"
                    />
                    <div className="absolute inset-0 bg-black/60 flex flex-col items-center justify-center">
                      <LockIcon className="w-14 h-14 text-white mb-2" />
                      <span className="text-white text-sm">
                        {/* Ronda 37 (stream B): la baldosa refleja el
                            estado guardado — nunca "Click para
                            solicitar" cuando ya hay una solicitud
                            pendiente o el acceso está concedido. */}
                        {tilePhotoStatus === "pending"
                          ? "Solicitud enviada"
                          : tilePhotoStatus === "accepted"
                            ? "Acceso concedido"
                            : "Click para solicitar"}
                      </span>
                    </div>
                  </div>
                  <div
                    className="aspect-square rounded-lg overflow-hidden relative cursor-pointer"
                    onClick={() => void handleRequestPrivatePhotos()}
                  >
                    <img
                      src="https://images.unsplash.com/photo-1522071820081-009f0129c71c?w=400&h=400&fit=crop"
                      alt="Foto privada 2"
                      className="w-full h-full object-cover filter blur-lg"
                    />
                    <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                      <LockIcon className="w-14 h-14 text-white" />
                    </div>
                  </div>
                  <div
                    className="aspect-square rounded-lg overflow-hidden relative cursor-pointer"
                    onClick={() => void handleRequestPrivatePhotos()}
                  >
                    <img
                      src="https://images.unsplash.com/photo-1511632765486-a01980e01a18?w=400&h=400&fit=crop"
                      alt="Foto privada 3"
                      className="w-full h-full object-cover filter blur-lg"
                    />
                    <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                      <LockIcon className="w-14 h-14 text-white" />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Upload Button for Own Profile */}
            {isOwnProfile && (
              <div className="text-center py-8">
                <Button
                  onClick={onUploadImage}
                  className="bg-linear-to-r from-fuchsia-500 to-purple-600 hover:from-fuchsia-600 hover:to-purple-700 text-white"
                >
                  <Upload className="w-4 h-4 mr-2" />
                  Subir Imagen
                </Button>
              </div>
            )}
          </div>
        );

      case "matches":
        return (
          <div className="space-y-4">
            {matches.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {matches.map((match) => (
                  <MatchCard
                    key={match.id}
                    id={match.id}
                    name={match.name}
                    age={match.age}
                    bio={match.bio}
                    location={match.location}
                    avatar={match.avatar}
                    compatibility={match.compatibility}
                    reasons={match.reasons}
                    accountType={match.accountType}
                    variant="grid"
                    onLike={() => handleMatchAction(match.id, "like")}
                    onPass={() => handleMatchAction(match.id, "pass")}
                    onSuperLike={() =>
                      handleMatchAction(match.id, "super-like")
                    }
                    onViewDetails={() => setSelectedMatch(match)}
                  />
                ))}
              </div>
            ) : (
              <div className="text-center py-12">
                <div className="w-16 h-16 bg-slate-100 dark:bg-white/5 rounded-full flex items-center justify-center mx-auto mb-4 border border-slate-200 dark:border-white/10">
                  <Sparkles className="h-8 w-8 text-slate-300 dark:text-white/20" />
                </div>
                <p className="text-slate-500 dark:text-white/60 mb-2">
                  ¡Estás al día!
                </p>
                <p className="text-sm text-slate-400 dark:text-white/40">
                  Vuelve más tarde para ver nuevos matches
                </p>
              </div>
            )}

            <CompatibilityModal
              isOpen={!!selectedMatch}
              onClose={() => setSelectedMatch(null)}
              compatibilityScore={selectedMatch?.compatibility}
              reasons={selectedMatch?.fullReasons}
              breakdown={selectedMatch?.breakdown}
            />
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div className="space-y-6">
      {/* Ronda 21 (stream C): el botón "Configuración" (a la
          configuración propia) solo existe en el perfil propio. En un
          perfil ajeno (/profile/:id de otro usuario) no debe aparecer:
          `ProfileDetail` renderiza este contenido sin `isOwnProfile`
          (default false) y los perfiles propios lo pasan en true. */}
      {isOwnProfile && (
        <div className="flex items-center justify-end">
          <Button
            onClick={() => {
              if (isAuthFn) {
                navigate("/settings");
                return;
              }
              navigate("/auth");
            }}
            className="bg-linear-to-r from-purple-600 to-blue-600 hover:from-purple-700 hover:to-blue-700 text-white font-semibold"
          >
            {isAuthFn ? loginLabel : "Ingresar"}
          </Button>
        </div>
      )}

      {/* Tab Navigation */}
      <ProfileNavTabs
        activeTab={activeTab}
        onTabChange={setActiveTab}
        isOwnProfile={isOwnProfile}
        // Punto 14d (ronda 7): el badge es la suma de lo que la pestaña
        // "posts" realmente renderiza: el post de ejemplo de Ana (solo
        // cuando showExamplePost) + el post demo creado con "Crear Post".
        // Antes el badge era un 12 fijo y en el perfil propio decía 12
        // mientras el contenido decía "No hay posts aún". Ahora: /profile/3
        // (Ana) muestra 1 con su post; perfil propio/pareja muestra 0 con
        // el vacío y el botón Crear Post, sin contradicción. El vacío sigue
        // condicionado a `!demoPost && !showExamplePost`, que es exactamente
        // lo mismo que este conteo (0).
        postsCount={(showExamplePost ? 1 : 0) + (demoPost ? 1 : 0)}
      />

      {/* Tab Content */}
      <div className="min-h-[400px]">{renderTabContent()}</div>

      {/* Modales */}
      <ComingSoonModal
        isOpen={showComingSoon}
        onClose={() => setShowComingSoon(false)}
        title="Galería Privada"
        feature="Galería Privada"
      />

      <FeatureModal
        isOpen={showFeatureModal}
        onClose={() => setShowFeatureModal(false)}
        feature="connections"
      />
    </div>
  );
};
