/**
 * RONDA 31 (stream A) — Block L: Chat Íntimo no carga desde /faq.
 *
 * EVIDENCIA VIVA (test dirigido 2026-11-28 13:42–13:54 CST, navegador
 * del dispositivo, preview fix-ronda30, sesión Single demo): desde
 * /faq, "Abrir Chat" abre el panel "Chat Íntimo", muestra "Cargando
 * chat…", luego el error "No se pudo cargar el chat / Revisa tu
 * conexión e inténtalo de nuevo." con "Reintentar" y "Abrir en página
 * completa". "Reintentar" vuelve a "Cargando chat…" y termina en EL
 * MISMO error. NO es conexión: /feed, /faq y perfiles cargaron bien
 * en el mismo momento. /feed carga en <15 s (el fix r30 funciona).
 *
 * DIAGNÓSTICO (código + build real, no sospecha):
 *
 * 1. El panel de error tiene EXACTAMENTE dos productores, ambos
 *    timeouts de carga del chunk — MainLayout.tsx: boundary a
 *    CHAT_LOAD_TIMEOUT_MS (6 s, `loadChatModule` rechaza) y vigilante
 *    del dock a CHAT_LOAD_TIMEOUT_MS + 2000 (8 s). Ninguna llamada de
 *    datos puede producirlo: Chat.tsx en demo NO llama a Supabase en
 *    montaje — el efecto de modo (Chat.tsx:708-750) salta
 *    `matchService.checkExistingMatch` y `loadRealChatData()` cuando
 *    `isDemo`; `useRealtimeChat` no abre canal sin `roomId`
 *    (useRealtimeChat.ts:72 `if (!roomId) return;`);
 *    `loadUnlockedGalleries` retorna antes si `!isProduction`
 *    (Chat.tsx:470-474); y un fetch en efecto ni siquiera podría
 *    lanzar al boundary (solo la fase de render / evaluación del
 *    módulo llega ahí). La hipótesis "falta rama demo" queda
 *    REFUTADA en código.
 * 2. El chunk NO es pequeño: `pages-chat` solo es 89,70 kB
 *    (gzip 24,08 kB), pero importa ESTÁTICAMENTE `pages-large`
 *    (2.499.980 bytes, gzip 641.966 bytes) — medido en el build real
 *    de este árbol (`npm run build`, 2026-11-28). La carga en frío
 *    del chat es ~666 kB gzip + parseo/evaluación de 2,59 MB de JS
 *    en el hilo principal del teléfono. El comentario de la ronda 15
 *    ("pages-chat 1,6 MB") está obsoleto: el problema actual es la
 *    dependencia estática de pages-large, no el tamaño propio.
 * 3. POR QUÉ pages-large: 4 módulos pequeños que el árbol del chat
 *    comparte con ProfileSingle (grupo pages-large, prioridad 25,
 *    mayor que pages-chat 24) — decodificados de los 4 imports
 *    minificados de pages-chat (`import{Gt as da,Qt as ye,Xt as yt,
 *    Zt as kt}from"./pages-large-....js"`):
 *    - `da` = GalleryPrivacyService (`unlockGallery`, `getCMPCost`)
 *    - `ye` = ConsentVerificationService (`getVerification`,
 *      `startMonitoring`)
 *    - `yt` = PhotoAccessRequestButton (props profileId/profileName/
 *      viewerId)
 *    - `kt` = FriendRequestButton (mismas props)
 *    Los dos botones los importa ProfileSingle.tsx:136-137; los dos
 *    servicios llegan vía PrivateGallery / useConsentVerification.
 *    Sus dependencias ya viven en shared-core (supabase, logger,
 *    friends, anonymous, app-config, demo-wallet, TokenService,
 *    WelcomeTokensService), así que moverlos a shared-core no
 *    arrastra nada pesado. PERO eso solo quitó los 4 imports con
 *    nombre: pages-chat conservaba un `import"./pages-large-*.js"`
 *    SIN bindings (efecto lateral). El análisis del grafo (build con
 *    sourcemaps + clausura de imports de Chat/ChatInfo, /tmp/
 *    r31-graph.mjs) mostró el segundo puente: el BARRIL
 *    `@/services/social` (Chat.tsx:77, PrivateGallery.tsx:4)
 *    re-exporta 12 módulos con singletons a nivel de módulo
 *    (VideoChatService, SmartMatchingService → Neo4jService +
 *    smartMatching, PredictiveMatchingService,
 *    ContentModerationService, ReportService,
 *    ReportManagementService, InvitationsService, postsService →
 *    PerformanceMonitoringService, ChatPrivacyService…) que
 *    Rolldown retiene por efecto lateral y asigna a pages-large.
 *    Sin el barril en el árbol del chat, esos 12 módulos salen del
 *    grafo del chat por completo.
 * 4. POR QUÉ el Reintentar falla igual: el reintento re-importa el
 *    MISMO grafo en vuelo (el `import()` nativo deduplica por URL)
 *    con una NUEVA carrera de 6 s; si la descarga+parseo del grafo
 *    tarda >6 s desde que se abrió el dock (y >~12-15 s sumando el
 *    intento anterior), el segundo intento rechaza también. /feed
 *    cargó en <15 s porque su chunk es 13.399 bytes (gzip 4.425) —
 *    ~150× más pequeño que el grafo en frío del chat.
 *
 * FIX (dos piezas, ambas causa raíz):
 * (a) vite.config.ts: los 4 módulos al grupo `shared-core`
 *     (prioridad 26, patrón ronda 15) — shared-core ya es
 *     dependencia estática del entry, así que la apertura del chat
 *     solo descarga pages-chat (24 kB gzip) y deja de arrastrar
 *     pages-large. Y Chat.tsx:77 + PrivateGallery.tsx:4 importan
 *     sus servicios POR RUTA DIRECTA en vez del barril
 *     `@/services/social` (mismo patrón ronda 15: Discover.tsx:55
 *     y SingleDashboard.tsx:15 ya importan matchService directo) —
 *     sin el barril, los 12 módulos con efecto lateral salen del
 *     grafo del chat. Verificado con el build: tras el fix,
 *     pages-chat ya no importa pages-large (ni con nombre ni por
 *     efecto lateral).
 * (b) `CHAT_LOAD_TIMEOUT_MS` 6000 → 15000 en intimateChat.ts: el
 *     tope de 6 s era el atípico (los ImperativeLazyRoute de /feed,
 *     /profiles y /ai-help usan 15 s); el vigilante del dock sigue
 *     automáticamente (CHAT_LOAD_TIMEOUT_MS + 2000 = 17 s). El panel
 *     de error para fallos genuinos sigue existiendo (test 6).
 *     RONDA 35: el tope baja de 15000 a 10000 (decisión de Wacko;
 *     ver r35-dock-chat-diagnosis) y el vigilante pasa a 12 s.
 *
 * DISCRIMINACIÓN: en el árbol sin el fix fallan 5 (pin de
 * shared-core, pin de import directo sin barril, chunk a 7 s,
 * chunk a 14 s (RONDA 35: ahora rechaza por el tope de 10 s), pin
 * 10000); pasan los 6 guardas (grupo pages-chat
 * intacto, chunk a 16 s sigue rechazando, fallo genuino → rechazo,
 * reintentar tras fallo transitorio carga, vigilante + precarga,
 * rama demo sin Supabase). Tras el fix, 11/11.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { CHAT_LOAD_TIMEOUT_MS } from "@/lib/intimateChat";

const readSrc = (rel: string) =>
  readFileSync(
    path.join(
      path.dirname(fileURLToPath(import.meta.url)),
      "..",
      "..",
      rel,
    ),
    "utf-8",
  );

/** Archivos de la raíz del repo (vite.config.ts no vive en src/). */
const readRoot = (rel: string) =>
  readFileSync(
    path.join(
      path.dirname(fileURLToPath(import.meta.url)),
      "..",
      "..",
      "..",
      rel,
    ),
    "utf-8",
  );

/** El grupo shared-core de vite.config.ts, recortado por nombre. */
const sharedCoreGroup = (): string => {
  const config = readRoot("vite.config.ts");
  const start = config.indexOf('name: "shared-core"');
  const end = config.indexOf('name: "vendor-utils"', start);
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return config.slice(start, end);
};

beforeEach(() => {
  vi.useRealTimers();
});

/** Carga loadChatModule fresco con "@/pages/Chat" mockeado. */
const loadWithMockedChat = async (
  factory: () => unknown,
): Promise<typeof import("@/lib/intimateChat")> => {
  vi.resetModules();
  vi.doMock("@/pages/Chat", factory);
  return import("@/lib/intimateChat");
};

const mockedChatResolvingAfter = (ms: number) => () =>
  new Promise((resolve) => {
    setTimeout(() => resolve({ default: () => null }), ms);
  });

describe("R31-L: el grafo en frío del chat no arrastra pages-large", () => {
  it("los 4 módulos compartidos chat/perfil viven en shared-core", () => {
    const group = sharedCoreGroup();
    // Los 4 bindings que pages-chat importaba de pages-large
    // (build real: Gt/da, Qt/ye, Xt/yt, Zt/kt).
    expect(group).toContain(
      "src/components/profiles/shared/FriendRequestButton",
    );
    expect(group).toContain(
      "src/components/profiles/shared/PhotoAccessRequestButton",
    );
    expect(group).toContain(
      "src/services/social/social/GalleryPrivacyService",
    );
    expect(group).toContain(
      "src/services/analytics/analytics/ai/ConsentVerificationService",
    );
  });

  it("el árbol del chat importa sus servicios por ruta directa, no por el barril @/services/social", () => {
    // El barril re-exporta 12 módulos con singletons a nivel de
    // módulo (SmartMatchingService → Neo4jService, VideoChatService,
    // PredictiveMatchingService…): Rolldown los retiene por efecto
    // lateral en pages-large y pages-chat se quedaba con un
    // `import"./pages-large-*.js"` aunque los 4 módulos con nombre
    // ya vivieran en shared-core. Import directo = mismo módulo,
    // mismo export, sin el barril en el grafo (patrón ronda 15:
    // Discover y SingleDashboard ya importan matchService directo).
    const chat = readSrc("pages/Chat.tsx");
    expect(chat).toContain(
      'import { matchService } from "@/services/social/social/MatchService"',
    );
    expect(chat).not.toContain('from "@/services/social"');
    const gallery = readSrc("components/chat/PrivateGallery.tsx");
    expect(gallery).toContain(
      'import { galleryPrivacyService } from "@/services/social/social/GalleryPrivacyService"',
    );
    expect(gallery).not.toContain('from "@/services/social"');
  });

  it("el grupo pages-chat sigue siendo solo Chat/ChatInfo (el fix no renombra grupos)", () => {
    const config = readRoot("vite.config.ts");
    expect(config).toContain('name: "pages-chat"');
    expect(config).toContain('id.includes("src/pages/Chat")');
    expect(config).toContain('id.includes("src/pages/ChatInfo")');
  });
});

describe("R31-L: el tope de carga del chat es 10 s (era 15 s hasta la ronda 35)", () => {
  it("CHAT_LOAD_TIMEOUT_MS es 10000 (RONDA 35: bajó de 15000; ver r35-dock-chat-diagnosis)", () => {
    expect(CHAT_LOAD_TIMEOUT_MS).toBe(10000);
  });

  it("un chunk lento-pero-sano a 7 s resuelve dentro del tope", async () => {
    // RONDA 35: el tope es ahora 10 s (era 15 s); el chunk a 7 s
    // sigue resolviendo dentro. El chunk a 14 s ya no cabe (ver el
    // test siguiente).
    vi.useFakeTimers();
    const { loadChatModule } = await loadWithMockedChat(
      mockedChatResolvingAfter(7000),
    );
    // El resultado se captura con handlers adjuntos ANTES de avanzar
    // los timers: con `expect(pending).resolves` la aserción
    // rechaza DURANTE el avance (antes del `await`) y vitest lo
    // reporta como "unhandled rejection"; con `.then` el rechazo
    // queda recogido y se afirma después, limpio.
    const pending = loadChatModule();
    let resolved: unknown;
    let failure: unknown;
    pending.then(
      (mod) => {
        resolved = mod;
      },
      (err) => {
        failure = err;
      },
    );
    await vi.advanceTimersByTimeAsync(7000);
    expect(failure).toBeUndefined();
    expect(typeof (resolved as { default: unknown }).default).toBe(
      "function",
    );
    vi.useRealTimers();
    vi.resetModules();
    vi.doUnmock("@/pages/Chat");
  });

  it("un chunk a 14 s ya NO resuelve dentro del tope de 10 s (RONDA 35: el tope bajó de 15 s a 10 s)", async () => {
    // Antes de la ronda 35 este test afirmaba que el chunk a 14 s
    // resolvía dentro del tope de 15 s. Con el tope en 10 s, una
    // descarga legítima que necesitara 14 s ya no cabe: rechaza por
    // el tope y el panel ofrece Reintentar (que resuelve al instante
    // si la descarga terminó entretanto). El "lento-pero-sano que
    // resuelve" lo sigue cubriendo el test del chunk a 7 s.
    vi.useFakeTimers();
    const { loadChatModule } = await loadWithMockedChat(
      mockedChatResolvingAfter(14000),
    );
    const assertion = expect(loadChatModule()).rejects.toThrow(/timeout/i);
    await vi.advanceTimersByTimeAsync(CHAT_LOAD_TIMEOUT_MS);
    await assertion;
    vi.useRealTimers();
    vi.resetModules();
    vi.doUnmock("@/pages/Chat");
  });

  it("un chunk a 16 s sigue rechazando: el tope existe, solo se movió", async () => {
    vi.useFakeTimers();
    const { loadChatModule } = await loadWithMockedChat(
      mockedChatResolvingAfter(16000),
    );
    const pending = loadChatModule();
    const assertion = expect(pending).rejects.toThrow(/timeout/i);
    await vi.advanceTimersByTimeAsync(CHAT_LOAD_TIMEOUT_MS);
    await assertion;
    vi.useRealTimers();
    vi.resetModules();
    vi.doUnmock("@/pages/Chat");
  });
});

describe("R31-L: la maquinaria de error/reintento sigue intacta", () => {
  it("un fallo genuino del chunk sigue rechazando (el panel de error no se esconde)", async () => {
    // Un chunk que NUNCA llega (descarga colgada / 404 persistente)
    // debe rechazar por el tope: ese rechazo es lo que dispara el
    // boundary y el panel "No se pudo cargar el chat". No se mockea
    // el módulo con una factoría que lance: vitest envuelve ese
    // error en su propio "[vitest] There was an error when mocking
    // a module", así que el fallo genuino se modela como un import
    // que nunca resuelve.
    vi.useFakeTimers();
    const { loadChatModule } = await loadWithMockedChat(
      () => new Promise(() => {}),
    );
    const assertion = expect(loadChatModule()).rejects.toThrow(/timeout/i);
    await vi.advanceTimersByTimeAsync(CHAT_LOAD_TIMEOUT_MS);
    await assertion;
    vi.useRealTimers();
    vi.resetModules();
    vi.doUnmock("@/pages/Chat");
  });

  it("Reintentar tras un fallo transitorio carga el chat", async () => {
    // Secuencia viva: primer intento con el chunk lento (20 s) →
    // rechaza por el tope; reintento con el chunk ya en vuelo /
    // caliente → resuelve al instante. Es el mismo camino que el
    // botón "Reintentar" del dock (recrea el lazy y vuelve a
    // importar).
    vi.useFakeTimers();
    const { loadChatModule: loadSlow } = await loadWithMockedChat(
      mockedChatResolvingAfter(20000),
    );
    const firstAttempt = expect(loadSlow()).rejects.toThrow(/timeout/i);
    await vi.advanceTimersByTimeAsync(CHAT_LOAD_TIMEOUT_MS);
    await firstAttempt;
    vi.resetModules();
    vi.doUnmock("@/pages/Chat");
    const { loadChatModule: loadRetrying } = await loadWithMockedChat(
      () => Promise.resolve({ default: () => null }),
    );
    const mod = await loadRetrying();
    expect(typeof mod.default).toBe("function");
    vi.useRealTimers();
    vi.resetModules();
    vi.doUnmock("@/pages/Chat");
  });

  it("el vigilante del dock sigue al timeout (CHAT_LOAD_TIMEOUT_MS + 2000) y la precarga al montar sigue", () => {
    const mainLayout = readSrc("components/layout/MainLayout.tsx");
    expect(mainLayout).toContain("CHAT_LOAD_TIMEOUT_MS + 2000");
    expect(mainLayout).toContain("void loadChatModule().catch");
    expect(mainLayout).toContain("No se pudo cargar el chat");
    expect(mainLayout).toContain("Revisa tu conexión e inténtalo de nuevo.");
  });
});

describe("R31-L: en demo el chat no depende de Supabase (hipótesis refutada, fijada)", () => {
  it("el efecto de modo salta la verificación de match y la carga real cuando es demo", () => {
    const chat = readSrc("pages/Chat.tsx");
    // La verificación de match solo corre fuera de demo.
    expect(chat).toContain("if (!isDemo && user && chatPartnerId)");
    // La carga real solo corre fuera de demo; en demo usa mocks.
    expect(chat).toContain("if (!isDemo) {");
    expect(chat).toContain("Modo demo - usar datos mock SIEMPRE");
    // Sin sala no hay canal realtime (el hook retorna antes).
    const realtime = readSrc("features/chat/useRealtimeChat.ts");
    expect(realtime).toContain("if (!roomId) return;");
    // Sin producción no hay lectura de desbloqueos de galería.
    expect(chat).toContain("if (!isProduction) return;");
  });
});
