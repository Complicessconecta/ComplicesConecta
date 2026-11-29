import type { FC } from "react";
import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { Shield, Users, Heart, Lock, FileText } from "lucide-react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/cards/Card";
import { Badge } from "@/components/ui/badge";

/**
 * Versión de los Términos (la del badge "Última actualización").
 * Ronda 30: la aceptación del modelo de moderación voluntaria
 * (formulario /careers) registra esta versión; es la versión LEGAL,
 * no confundirla con la versión de la app.
 */
export const TERMS_VERSION = "v3.5.0";

const Terms: FC = () => {
  const location = useLocation();

  /**
   * RONDA 32 (M2): React Router no desplaza al hash de forma nativa y
   * nada en la app lo gestiona para /terms (grep: solo ProfileSingle /
   * ProfileCouple leen location.hash, para #wallet). En carga directa
   * Terms es lazy: el navegador no encuentra el elemento al parsear.
   * Y MainLayout hace window.scrollTo(0, 0) al cambiar de pathname
   * con un efecto padre — que corre DESPUÉS del efecto hijo — así que
   * un desplazamiento solo en el montaje quedaría anulado. Por eso se
   * desplaza de inmediato Y se re-desplaza en el siguiente tick,
   * cuando el scrollTo de MainLayout ya ocurrió.
   */
  useEffect(() => {
    if (!location.hash) return;
    const scrollToHash = () => {
      const element = document.getElementById(location.hash.slice(1));
      if (element) {
        element.scrollIntoView({ behavior: "auto", block: "start" });
      }
    };
    scrollToHash();
    const timer = window.setTimeout(scrollToHash, 0);
    return () => window.clearTimeout(timer);
  }, [location.hash]);

  return (
    <div className="min-h-dvh bg-linear-to-br from-purple-900 via-purple-800 to-blue-900 relative overflow-x-hidden">
      {/* Animated Background */}
      <div className="fixed inset-0 z-0">
        <div className="absolute inset-0 bg-linear-to-br from-purple-900/20 via-purple-800/20 to-blue-900/20"></div>

        {/* Animated Gradient Orbs */}
        <div className="absolute top-20 left-10 w-96 h-96 bg-linear-to-r from-primary/20 to-accent/20 rounded-full mix-blend-multiply filter blur-xl opacity-70 animate-blob"></div>
        <div className="absolute top-40 right-10 w-96 h-96 bg-linear-to-r from-accent/20 to-secondary/20 rounded-full mix-blend-multiply filter blur-xl opacity-70 animate-blob animation-delay-2000"></div>
        <div className="absolute -bottom-32 left-20 w-96 h-96 bg-linear-to-r from-secondary/20 to-primary/20 rounded-full mix-blend-multiply filter blur-xl opacity-70 animate-blob animation-delay-4000"></div>
      </div>

      <div className="relative z-10">
        <main className="container mx-auto px-4 py-8">
          <div className="text-center mb-12">
            <h1 className="text-4xl md:text-5xl font-bold text-white mb-4">
              Términos y Condiciones
              <span className="block bg-linear-to-r from-fuchsia-400 via-purple-400 to-blue-400 bg-clip-text text-transparent">
                ComplicesConecta
              </span>
            </h1>
            <p className="text-xl text-white font-medium max-w-2xl mx-auto">
              Condiciones de uso para nuestra plataforma de conexiones para
              adultos
            </p>
            <Badge className="mt-4 bg-white/10 border-white/30 text-white backdrop-blur-sm">
              <FileText className="h-4 w-4 mr-1" />
              Última actualización: Noviembre 2025 - {TERMS_VERSION}
            </Badge>
          </div>

          <div className="max-w-4xl mx-auto space-y-8">
            {/* Aceptación de Términos */}
            <Card className="bg-white/10 backdrop-blur-xl border border-white/20 shadow-xl">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-white">
                  <Shield className="h-5 w-5 text-purple-300" />
                  1. Aceptación de Términos
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-white/80">
                  Al acceder y utilizar ComplicesConecta, usted acepta estar
                  sujeto a estos términos y condiciones. Si no está de acuerdo
                  con alguna parte de estos términos, no debe utilizar nuestro
                  servicio.
                </p>
                <p className="text-white/80">
                  Esta plataforma está destinada exclusivamente para adultos
                  mayores de 18 años que buscan conexiones dentro del estilo de
                  vida alternativo para parejas.
                </p>
              </CardContent>
            </Card>

            {/* Elegibilidad */}
            <Card className="bg-white/10 backdrop-blur-xl border border-white/20 shadow-xl">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-white">
                  <Users className="h-5 w-5 text-purple-300" />
                  2. Elegibilidad y Registro
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-white/80">
                  <strong className="text-white">Requisitos de edad:</strong>{" "}
                  Debe tener al menos 18 años para usar este servicio.
                </p>
                <p className="text-white/80">
                  <strong className="text-white">Verificación:</strong> Nos
                  reservamos el derecho de solicitar verificación de identidad y
                  edad en cualquier momento.
                </p>
                <p className="text-white/80">
                  <strong className="text-white">Información veraz:</strong>{" "}
                  Debe proporcionar información precisa y actualizada durante el
                  registro.
                </p>
                <p className="text-white/80">
                  <strong className="text-white">
                    Una cuenta por persona:
                  </strong>{" "}
                  No está permitido crear múltiples cuentas.
                </p>
              </CardContent>
            </Card>

            {/* Conducta del Usuario */}
            <Card className="bg-white/10 backdrop-blur-xl border border-white/20 shadow-xl">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-white">
                  <Heart className="h-5 w-5 text-purple-300" />
                  3. Conducta del Usuario
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-white/80">
                  <strong className="text-white">Respeto mutuo:</strong>{" "}
                  Mantenga siempre un trato respetuoso hacia otros usuarios.
                </p>
                <p className="text-white/80">
                  <strong className="text-white">Consentimiento:</strong> Todas
                  las interacciones deben ser consensuales. No se tolerará el
                  acoso o comportamiento no deseado.
                </p>
                <p className="text-white/80">
                  <strong className="text-white">Contenido apropiado:</strong>{" "}
                  No publique contenido ilegal, ofensivo o que viole los
                  derechos de terceros.
                </p>
                <p className="text-white/80">
                  <strong className="text-white">Privacidad:</strong> Respete la
                  privacidad de otros usuarios. No comparta información personal
                  sin consentimiento.
                </p>
              </CardContent>
            </Card>

            {/* Privacidad y Seguridad */}
            <Card className="bg-white/10 backdrop-blur-xl border border-white/20 shadow-xl">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-white">
                  <Lock className="h-5 w-5 text-purple-300" />
                  4. Privacidad y Seguridad
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-white/80">
                  <strong className="text-white">Protección de datos:</strong>{" "}
                  Implementamos medidas de seguridad para proteger su
                  información personal.
                </p>
                <p className="text-white/80">
                  <strong className="text-white">Uso de información:</strong> Su
                  información se utiliza únicamente para mejorar su experiencia
                  en la plataforma.
                </p>
                <p className="text-white/80">
                  <strong className="text-white">Terceros:</strong> No vendemos
                  ni compartimos su información personal con terceros sin su
                  consentimiento explícito.
                </p>
                <p className="text-white/80">
                  <strong className="text-white">Cookies:</strong> Utilizamos
                  cookies para mejorar la funcionalidad del sitio.
                </p>
              </CardContent>
            </Card>

            {/* Servicios Premium */}
            <Card className="bg-white/10 backdrop-blur-xl border border-white/20 shadow-xl">
              <CardHeader>
                <CardTitle className="text-white">
                  5. Servicios Premium y Pagos
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-white/80">
                  <strong className="text-white">Suscripciones:</strong> Los
                  servicios premium requieren suscripción mensual o anual.
                </p>
                <p className="text-white/80">
                  <strong className="text-white">Tokens CMPX:</strong> Sistema
                  de tokens para funciones especiales y eventos exclusivos.
                </p>
                <p className="text-white/80">
                  <strong className="text-white">Reembolsos:</strong> Las
                  políticas de reembolso se aplican según las leyes locales.
                </p>
                <p className="text-white/80">
                  <strong className="text-white">Cancelación:</strong> Puede
                  cancelar su suscripción en cualquier momento desde su perfil.
                </p>
              </CardContent>
            </Card>

            {/* Limitación de Responsabilidad */}
            <Card className="bg-white/10 backdrop-blur-xl border border-white/20 shadow-xl">
              <CardHeader>
                <CardTitle className="text-white">
                  6. Limitación de Responsabilidad
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-white/80">
                  ComplicesConecta actúa como plataforma de conexión. No somos
                  responsables de:
                </p>
                <ul className="list-disc list-inside text-white/80 space-y-2">
                  <li>
                    Encuentros o relaciones que se desarrollen fuera de la
                    plataforma
                  </li>
                  <li>Verificación de la identidad de todos los usuarios</li>
                  <li>Contenido generado por usuarios</li>
                  <li>Problemas técnicos o interrupciones del servicio</li>
                </ul>
              </CardContent>
            </Card>

            {/* Modificaciones */}
            <Card className="bg-white/10 backdrop-blur-xl border border-white/20 shadow-xl">
              <CardHeader>
                <CardTitle className="text-white">
                  7. Modificaciones de los Términos
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-white/80">
                  Nos reservamos el derecho de modificar estos términos en
                  cualquier momento. Los cambios importantes serán notificados
                  con al menos 30 días de anticipación.
                </p>
                <p className="text-white/80">
                  El uso continuado del servicio después de las modificaciones
                  constituye la aceptación de los nuevos términos.
                </p>
              </CardContent>
            </Card>

            {/* Modelo de Moderación Voluntaria — NUEVO (BETA) */}
            <Card
              id="modelo-moderacion"
              className="bg-white/10 backdrop-blur-xl border border-white/20 shadow-xl"
            >
              <CardHeader>
                <CardTitle className="text-white">
                  8. Modelo de Moderación Voluntaria
                </CardTitle>
                <Badge className="mt-2 w-fit bg-amber-400/20 border-amber-300/40 text-amber-200">
                  Nuevo · BETA — texto interno sin revisión legal
                </Badge>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-white/80">
                  <strong className="text-white">Sección nueva (BETA):</strong>{" "}
                  texto interno redactado para esta versión, sin revisión legal,
                  igual que el resto de los documentos legales de la plataforma.
                  Describe el modelo con el que se invita a formar parte del
                  equipo de moderación; quien aplica en "Únete al equipo" acepta
                  estos términos y su aceptación queda registrada con fecha y
                  versión de los Términos.
                </p>
                <p className="text-white/80">
                  <strong className="text-white">
                    La moderación es voluntaria:
                  </strong>{" "}
                  las personas moderadoras colaboran sin pago en efectivo. No es
                  un empleo ni una relación laboral: es una colaboración con la
                  comunidad a cambio de los beneficios siguientes.
                </p>
                <p className="text-white/80">
                  <strong className="text-white">
                    Qué recibe quien modera:
                  </strong>
                </p>
                <ul className="list-disc list-inside text-white/80 space-y-2">
                  <li>
                    <strong className="text-white">Premium gratuito</strong>{" "}
                    mientras formes parte del equipo de moderación y durante los
                    meses posteriores a tu salida.
                  </li>
                  <li>
                    <strong className="text-white">
                      Bono mensual en CMPX con tope:
                    </strong>{" "}
                    tope propuesto de 500 CMPX al mes. Esta cifra es una
                    PROPUESTA pendiente de confirmación por parte de
                    ComplicesConecta: el número final lo define el equipo y se
                    publicará aquí cuando se confirme. Hasta entonces, ningún
                    bono mensual por una cifra concreta está garantizado.
                  </li>
                  <li>
                    <strong className="text-white">
                      Insignia verificada "Moderador"
                    </strong>{" "}
                    en tu perfil y en el listado del equipo.
                  </li>
                  <li>
                    <strong className="text-white">Acceso anticipado</strong> a
                    las funciones nuevas y voz en las decisiones del producto.
                  </li>
                  <li>
                    <strong className="text-white">
                      50 CMPX por referido verificado
                    </strong>
                    , dentro del sistema de referidos existente.
                  </li>
                  <li>
                    <strong className="text-white">
                      Primera opción para los roles remunerados
                    </strong>{" "}
                    cuando la app genere ingresos.
                  </li>
                  <li>
                    <strong className="text-white">
                      Posible participación accionaria (equity):
                    </strong>{" "}
                    posible si la app alcanza los hitos que el equipo defina en
                    el futuro. No es una promesa ni un derecho adquirido por
                    moderar.
                  </li>
                  <li>
                    <strong className="text-white">
                      Carta de recomendación
                    </strong>{" "}
                    y experiencia documentada al terminar tu colaboración.
                  </li>
                </ul>
                <p className="text-white/80">
                  <strong className="text-white">Sobre el token GTK:</strong> el
                  token GTK no forma parte de la compensación de moderación.
                  Cuando se lance, las condiciones de cualquier beneficio en GTK
                  se publicarán aparte; nada de lo descrito en esta sección
                  promete GTK.
                </p>
                <p className="text-white/80">
                  <strong className="text-white">
                    Si dejas el equipo o abandonas sin avisar:
                  </strong>{" "}
                  la moderación es voluntaria y puedes dejarla cuando quieras,
                  pero si decides salir avisa con unos 7 días de antelación y
                  entrega tus reportes pendientes a quien te sustituya, para que
                  ningún reporte quede sin atender.
                </p>
                <p className="text-white/80">
                  <strong className="text-white">Abandono sin aviso:</strong> si
                  abandonas sin avisar y dejas la plataforma sin moderación, el
                  bono mensual en CMPX se detiene de inmediato. Los meses de
                  Premium posteriores a tu salida, la carta de recomendación y
                  la primera opción para los roles remunerados solo se conservan
                  si avisaste con antelación y entregaste tus reportes
                  pendientes. En todos los casos, al salir se retiran la
                  insignia verificada "Moderador" y el listado del equipo.
                </p>
                <p className="text-white/80">
                  <strong className="text-white">Respaldo:</strong> Wacko y Magy
                  cubren la moderación desde la administración, por lo que la
                  cola de reportes nunca queda realmente abandonada.
                </p>
              </CardContent>
            </Card>

            {/* Versión Beta y Cambios — NUEVO (BETA) */}
            <Card className="bg-white/10 backdrop-blur-xl border border-white/20 shadow-xl">
              <CardHeader>
                <CardTitle className="text-white">
                  9. Versión Beta y Cambios
                </CardTitle>
                <Badge className="mt-2 w-fit bg-amber-400/20 border-amber-300/40 text-amber-200">
                  Nuevo · BETA — texto interno sin revisión legal
                </Badge>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-white/80">
                  <strong className="text-white">
                    ComplicesConecta está en versión beta.
                  </strong>{" "}
                  Lo decimos claro y desde el principio, no en letra pequeña: la
                  plataforma puede cambiar. Las funciones pueden añadirse,
                  eliminarse o no estar en el lanzamiento oficial. Si algo
                  cambia durante la beta, es porque la plataforma todavía se
                  está construyendo, no porque se te haya ocultado.
                </p>
                <p className="text-white/80">
                  El lanzamiento oficial será una versión completa y en
                  funcionamiento, sin cambios estructurales respecto a lo
                  prometido; después del lanzamiento habrá actualizaciones, no
                  retrocesos.
                </p>
                <p className="text-white/80">
                  Durante la versión beta, ComplicesConecta se reserva el
                  derecho de modificar funciones, criterios y estos términos sin
                  previo aviso; todos los derechos reservados.
                </p>
              </CardContent>
            </Card>

            {/* Contacto */}
            <Card className="bg-white/10 backdrop-blur-xl border border-white/20 shadow-xl">
              <CardHeader>
                <CardTitle className="text-white">10. Contacto</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-white/80">
                  Para preguntas sobre estos términos, contacte con nosotros a
                  través de:
                </p>
                <p className="text-white/80 mt-2">
                  <strong className="text-white">Email:</strong>{" "}
                  <a
                    href="mailto:legal@complicesconecta.com"
                    className="text-purple-300 hover:underline hover:text-purple-200"
                  >
                    legal@complicesconecta.com
                  </a>
                  <br />
                  <strong className="text-white">Dirección:</strong> Madrid,
                  España
                </p>
              </CardContent>
            </Card>
          </div>
        </main>
      </div>

      {/* Custom Styles */}
      <style>{`
        @keyframes blob {
          0%, 100% { transform: translate(0px, 0px) scale(1); }
          33% { transform: translate(30px, -50px) scale(1.1); }
          66% { transform: translate(-20px, 20px) scale(0.9); }
        }
        
        .animate-blob {
          animation: blob 7s infinite;
        }
        
        .animation-delay-2000 {
          animation-delay: 2s;
        }
        
        .animation-delay-4000 {
          animation-delay: 4s;
        }
      `}</style>
    </div>
  );
};

export default Terms;
