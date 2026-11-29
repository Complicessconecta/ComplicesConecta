/**
 * Neo4jService - Servicio para gestión de grafo social con Neo4j
 *
 * Implementa:
 * - Creación de nodos de usuario
 * - Relaciones sociales (matches, likes, follows)
 * - Queries de grafo (amigos mutuos, friends of friends)
 * - Análisis de red social
 *
 * Arquitectura Híbrida:
 * - PostgreSQL: Datos principales (users, profiles, messages)
 * - Neo4j: Grafo social (relaciones, conexiones, recomendaciones)
 * COMPLIANCE: DIAGRAMAS_FLUJOS_v4.0_DOCUMENTO_MAESTRO_IA.md
 * Sistema operando bajo reglas de determinismo y robustez v4.0
 * @version 3.5.0
 */

import neo4j, { Driver } from "neo4j-driver";
import { logger } from "@/lib/logger";
import { getViteEnv } from "@/lib/env-utils";

export interface Neo4jConfig {
  uri: string;
  user: string;
  password: string;
  database?: string;
}

/**
 * Metadatos de nodo de usuario
 */
export interface NodeMetadata {
  age?: number;
  location?: string;
  gender?: string;
  [key: string]: unknown;
}

export interface UserNode {
  id: string;
  name?: string;
  email?: string;
  createdAt?: string;
  metadata?: NodeMetadata;
}

/**
 * Propiedades de relación
 */
export interface RelationshipProperties {
  created_at?: string;
  match_id?: string;
  score?: number;
  [key: string]: unknown;
}

export interface Relationship {
  type: "MATCHED_WITH" | "LIKED" | "FOLLOWS" | "FRIENDS_WITH" | "BLOCKED";
  properties?: RelationshipProperties;
}

export interface MutualConnection {
  userId: string;
  mutualCount: number;
  mutualFriends: string[];
}

export interface FriendOfFriend {
  userId: string;
  mutualCount: number;
  path: string[];
}

/**
 * [FUSIÓN Purge #2 — desde src/services/neo4j/Neo4jService.ts (muerto, 3fc76af)]
 * Tipos del servicio muerto; los usa AIIntegrationService.
 */
export interface UserProfile {
  id: string;
  username: string;
  interests: string[];
  location: string;
  preferences: Record<string, string | number | boolean>;
  age?: number;
  relationshipType?: string;
  discretionLevel?: number;
}

export interface UserContext {
  userId: string;
  recentInteractions: string[];
  preferences: Record<string, string | number | boolean>;
  behaviorPatterns: string[];
  compatibilityFactors: Record<string, number>;
}

export interface PerformanceMetrics {
  queryTime: number;
  cacheHitRate: number;
  memoryUsage: number;
  connectionPoolUsage: number;
  timestamp: string;
}

export interface SimilarUser {
  id: string;
  username: string;
  compatibilityScore: number;
  sharedInterests: string[];
  recommendations: string[];
  reasoning?: string;
}

export class Neo4jService {
  private driver: Driver | null = null;
  private config: Neo4jConfig;
  private isEnabled: boolean;
  private _initialized: boolean = false;

  // [FUSIÓN Purge #2] Caché y métricas del servicio muerto (las usan los
  // métodos fusionados getUserProfile/getUserContext/getPerformanceMetrics).
  private cache = new Map<
    string,
    {
      data: UserProfile | UserContext | SimilarUser[];
      timestamp: number;
    }
  >();
  private metrics: PerformanceMetrics[] = [];

  get initialized(): boolean {
    return this._initialized;
  }

  constructor() {
    // C4/C5 (2026-11-19): sin contraseña por defecto y sin leer VITE_NEO4J_PASSWORD
    // (las variables VITE_* van al bundle del navegador y no son secretas).
    // La contraseña solo puede venir del servidor (process.env, vía
    // reinitialize()); sin ella el driver NO se inicializa (ver initializeDriver).
    this.config = {
      uri: getViteEnv("NEO4J_URI") || "bolt://localhost:7687",
      user: getViteEnv("NEO4J_USER") || "neo4j",
      password: "",
      database: getViteEnv("NEO4J_DATABASE") || "neo4j",
    };

    this.isEnabled = getViteEnv("NEO4J_ENABLED") === "true";

    // Solo inicializar si las variables están disponibles (contexto Vite)
    // En scripts Node.js, se llamará reinitialize() después de cargar .env
    if (
      this.isEnabled &&
      typeof import.meta !== "undefined" &&
      import.meta.env
    ) {
      this.initializeDriver();
    }
    // No mostrar advertencia en el constructor, se mostrará en reinitialize() si es necesario
  }

  /**
   * Reinicializa el servicio con nuevas variables de entorno
   * Útil para scripts Node.js que cargan .env después de la importación
   */
  reinitialize(): void {
    // Cerrar driver existente de forma síncrona si es posible
    if (this.driver) {
      // Cerrar el driver de forma síncrona (no esperamos el cierre completo)
      this.driver.close().catch(() => {
        // Ignorar errores al cerrar
      });
      this.driver = null;
    }

    // Intentar obtener valores de múltiples fuentes
    const uri =
      getViteEnv("NEO4J_URI") ||
      process.env.VITE_NEO4J_URI ||
      process.env.NEO4J_URI ||
      "bolt://localhost:7687";

    const user =
      getViteEnv("NEO4J_USER") ||
      process.env.VITE_NEO4J_USER ||
      process.env.NEO4J_USER ||
      "neo4j";

    // C4/C5 (2026-11-19): la contraseña solo se lee del entorno del servidor
    // (process.env.NEO4J_PASSWORD). Sin VITE_NEO4J_PASSWORD y sin fallback
    // literal: sin contraseña del servidor el driver NO se inicializa.
    const password = process.env.NEO4J_PASSWORD || "";

    const database =
      getViteEnv("NEO4J_DATABASE") ||
      process.env.VITE_NEO4J_DATABASE ||
      process.env.NEO4J_DATABASE ||
      "neo4j";

    this.config = { uri, user, password, database };

    // Verificar si está habilitado desde múltiples fuentes
    const enabledVite = getViteEnv("NEO4J_ENABLED");
    const enabledProcess =
      process.env.VITE_NEO4J_ENABLED || process.env.NEO4J_ENABLED;

    this.isEnabled =
      enabledVite === "true" ||
      enabledProcess === "true" ||
      enabledProcess === "1";

    if (this.isEnabled) {
      this.initializeDriver();
      this._initialized = this.driver !== null;
    } else {
      logger.warn(
        "Neo4j está deshabilitado. Set VITE_NEO4J_ENABLED=true para habilitar.",
      );
      this._initialized = false;
    }
  }

  /**
   * Inicializa el driver de Neo4j.
   * C4/C5 (2026-11-19): fail-closed — sin contraseña del servidor el driver
   * no se inicializa (antes usaba el fallback literal "complices2025").
   */
  private initializeDriver(): void {
    if (!this.config.password) {
      logger.warn(
        "Neo4j sin contraseña del servidor (NEO4J_PASSWORD). Driver no inicializado.",
      );
      this.isEnabled = false;
      this.driver = null;
      return;
    }

    try {
      this.driver = neo4j.driver(
        this.config.uri,
        neo4j.auth.basic(this.config.user, this.config.password),
        {
          maxConnectionLifetime: 3 * 60 * 60 * 1000, // 3 horas
          maxConnectionPoolSize: 50,
          connectionAcquisitionTimeout: 2 * 60 * 1000, // 2 minutos
        },
      );

      logger.info("✅ Neo4j driver inicializado", {
        uri: this.config.uri.replace(/:[^:]*@/, ":****@"),
        database: this.config.database || "neo4j",
      });
    } catch (error) {
      logger.error("❌ Error inicializando Neo4j driver:", {
        error: error instanceof Error ? error.message : String(error),
      });
      this.isEnabled = false;
    }
  }

  /**
   * Verifica la conexión con Neo4j
   */
  async verifyConnection(): Promise<boolean> {
    if (!this.isEnabled || !this.driver) {
      return false;
    }

    try {
      const session = this.driver.session({
        database: this.config.database || "neo4j",
      });
      const result = await session.run("RETURN 1 as test");
      await session.close();
      return result.records.length > 0;
    } catch (error) {
      logger.error("❌ Error verificando conexión Neo4j:", {
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }

  /**
   * Crea o actualiza un nodo de usuario
   */
  async createUser(
    userId: string,
    metadata: Partial<UserNode> = {},
  ): Promise<void> {
    if (!this.isEnabled || !this.driver) {
      logger.warn("⚠️ Neo4j deshabilitado. No se creó usuario:", { userId });
      return;
    }

    const session = this.driver.session({
      database: this.config.database || "neo4j",
    });
    try {
      // Aplanar metadata para Neo4j (no soporta objetos anidados)
      const flatMetadata: Record<string, unknown> = {
        id: userId,
      };

      if (metadata.name) flatMetadata.name = metadata.name;
      if (metadata.email) flatMetadata.email = metadata.email;
      if (metadata.createdAt) flatMetadata.created_at = metadata.createdAt;
      if (metadata.metadata) {
        // Aplanar metadata anidado
        if (metadata.metadata.age !== undefined)
          flatMetadata.age = metadata.metadata.age;
        if (metadata.metadata.location)
          flatMetadata.location = metadata.metadata.location;
        if (metadata.metadata.gender)
          flatMetadata.gender = metadata.metadata.gender;
      }

      await session.run(
        `
        MERGE (u:User {id: $userId})
        ON CREATE SET u.created_at = datetime(),
                     u += $metadata
        ON MATCH SET u += $metadata,
                     u.updated_at = datetime()
        `,
        {
          userId,
          metadata: flatMetadata,
        },
      );

      logger.info("✅ Usuario creado/actualizado en Neo4j", {
        userId: userId.substring(0, 8) + "***",
      });
    } catch (error) {
      logger.error("❌ Error creando usuario en Neo4j:", {
        userId,
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      await session.close();
    }
  }

  /**
   * Crea una relación de match entre dos usuarios
   */
  async createMatch(
    user1Id: string,
    user2Id: string,
    metadata: RelationshipProperties = {},
  ): Promise<void> {
    if (!this.isEnabled || !this.driver) {
      logger.warn("⚠️ Neo4j deshabilitado. No se creó match:", {
        user1Id,
        user2Id,
      });
      return;
    }

    const session = this.driver.session({
      database: this.config.database || "neo4j",
    });
    try {
      await session.run(
        `
        MATCH (u1:User {id: $user1Id})
        MATCH (u2:User {id: $user2Id})
        MERGE (u1)-[r:MATCHED_WITH]-(u2)
        SET r.created_at = datetime(),
            r += $metadata
        `,
        {
          user1Id,
          user2Id,
          metadata: {
            ...metadata,
            created_at: new Date().toISOString(),
          },
        },
      );

      logger.info("✅ Match creado en Neo4j", {
        user1Id: user1Id.substring(0, 8) + "***",
        user2Id: user2Id.substring(0, 8) + "***",
      });
    } catch (error) {
      logger.error("❌ Error creando match en Neo4j:", {
        user1Id,
        user2Id,
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      await session.close();
    }
  }

  /**
   * Crea una relación de like
   */
  async createLike(
    likerId: string,
    likedId: string,
    metadata: RelationshipProperties = {},
  ): Promise<void> {
    if (!this.isEnabled || !this.driver) {
      return;
    }

    const session = this.driver.session({
      database: this.config.database || "neo4j",
    });
    try {
      await session.run(
        `
        MATCH (liker:User {id: $likerId})
        MATCH (liked:User {id: $likedId})
        MERGE (liker)-[r:LIKED]->(liked)
        SET r.created_at = datetime(),
            r += $metadata
        `,
        {
          likerId,
          likedId,
          metadata: {
            ...metadata,
            created_at: new Date().toISOString(),
          },
        },
      );

      logger.info("✅ Like creado en Neo4j", {
        likerId: likerId.substring(0, 8) + "***",
        likedId: likedId.substring(0, 8) + "***",
      });
    } catch (error) {
      logger.error("❌ Error creando like en Neo4j:", {
        likerId,
        likedId,
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      await session.close();
    }
  }

  /**
   * Obtiene amigos mutuos entre dos usuarios
   */
  async getMutualFriends(user1Id: string, user2Id: string): Promise<string[]> {
    if (!this.isEnabled || !this.driver) {
      return [];
    }

    const session = this.driver.session({
      database: this.config.database || "neo4j",
    });
    try {
      const result = await session.run(
        `
        MATCH (u1:User {id: $user1Id})-[:FRIENDS_WITH]-(mutual)-[:FRIENDS_WITH]-(u2:User {id: $user2Id})
        WHERE u1 <> u2 AND mutual <> u1 AND mutual <> u2
        RETURN DISTINCT mutual.id AS friendId
        `,
        { user1Id, user2Id },
      );

      const mutualFriends = result.records.map(
        (record) => record.get("friendId") as string,
      );

      logger.info("✅ Amigos mutuos obtenidos", {
        user1Id: user1Id.substring(0, 8) + "***",
        user2Id: user2Id.substring(0, 8) + "***",
        count: mutualFriends.length,
      });

      return mutualFriends;
    } catch (error) {
      logger.error("❌ Error obteniendo amigos mutuos:", {
        user1Id,
        user2Id,
        error: error instanceof Error ? error.message : String(error),
      });
      return [];
    } finally {
      await session.close();
    }
  }

  /**
   * Obtiene recomendaciones "amigos de amigos" para un usuario
   */
  async getFriendsOfFriends(
    userId: string,
    limit: number = 10,
    excludeMatched: boolean = true,
  ): Promise<FriendOfFriend[]> {
    if (!this.isEnabled || !this.driver) {
      return [];
    }

    const session = this.driver.session({
      database: this.config.database || "neo4j",
    });
    try {
      const excludeClause = excludeMatched
        ? "AND NOT (u)-[:MATCHED_WITH]-(fof)"
        : "";

      const result = await session.run(
        `
        MATCH path = (u:User {id: $userId})-[:FRIENDS_WITH*2]-(fof:User)
        WHERE u <> fof
        ${excludeClause}
        WITH fof, count(DISTINCT path) AS mutualCount
        RETURN fof.id AS userId, mutualCount
        ORDER BY mutualCount DESC
        LIMIT $limit
        `,
        { userId, limit },
      );

      const friendsOfFriends = result.records.map((record) => ({
        userId: record.get("userId") as string,
        mutualCount: Number(record.get("mutualCount")),
        path: [], // TODO: Extraer path completo si es necesario
      }));

      logger.info("✅ Friends of friends obtenidos", {
        userId: userId.substring(0, 8) + "***",
        count: friendsOfFriends.length,
      });

      return friendsOfFriends;
    } catch (error) {
      logger.error("❌ Error obteniendo friends of friends:", {
        userId,
        error: error instanceof Error ? error.message : String(error),
      });
      return [];
    } finally {
      await session.close();
    }
  }

  /**
   * Obtiene el camino más corto entre dos usuarios
   */
  async getShortestPath(
    user1Id: string,
    user2Id: string,
  ): Promise<string[] | null> {
    if (!this.isEnabled || !this.driver) {
      return null;
    }

    const session = this.driver.session({
      database: this.config.database || "neo4j",
    });
    try {
      const result = await session.run(
        `
        MATCH path = shortestPath((u1:User {id: $user1Id})-[*]-(u2:User {id: $user2Id}))
        WHERE length(path) > 0
        RETURN [n IN nodes(path) | n.id] AS path
        LIMIT 1
        `,
        { user1Id, user2Id },
      );

      if (result.records.length === 0) {
        return null;
      }

      const record = result.records[0];
      if (!record) {
        return null;
      }

      const path = record.get("path") as string[];
      return path;
    } catch (error) {
      logger.error("❌ Error obteniendo shortest path:", {
        user1Id,
        user2Id,
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    } finally {
      await session.close();
    }
  }

  /**
   * Sincroniza un usuario desde PostgreSQL a Neo4j
   */
  async syncUserFromPostgres(
    userId: string,
    profileData: {
      name?: string;
      first_name?: string;
      last_name?: string;
      email?: string;
      created_at?: string;
      age?: number;
      location?: string;
      gender?: string;
      [key: string]: unknown;
    },
  ): Promise<void> {
    // Usar name si existe, sino usar first_name + last_name
    const displayName =
      profileData.name ||
      (profileData.first_name && profileData.last_name
        ? `${profileData.first_name} ${profileData.last_name}`
        : profileData.first_name || profileData.last_name || null);

    const userData: Partial<UserNode> = {};
    if (displayName !== undefined && displayName !== null)
      userData.name = displayName;
    if (profileData.email !== undefined) userData.email = profileData.email;
    if (profileData.created_at !== undefined)
      userData.createdAt = profileData.created_at;

    const metadata: { age?: number; location?: string; gender?: string } = {};
    if (profileData.age !== undefined) metadata.age = profileData.age;
    if (profileData.location !== undefined)
      metadata.location = profileData.location;
    if (profileData.gender !== undefined) metadata.gender = profileData.gender;

    if (Object.keys(metadata).length > 0) {
      userData.metadata = metadata;
    }

    await this.createUser(userId, userData);
  }

  /**
   * Sincroniza un match desde PostgreSQL a Neo4j
   */
  async syncMatchFromPostgres(
    user1Id: string,
    user2Id: string,
    matchData: {
      id?: string;
      created_at?: string;
      score?: number;
      [key: string]: unknown;
    },
  ): Promise<void> {
    await this.createMatch(user1Id, user2Id, {
      ...(matchData.id !== undefined && { match_id: matchData.id }),
      ...(matchData.created_at !== undefined && {
        created_at: matchData.created_at,
      }),
      ...(matchData.score !== undefined && { score: matchData.score }),
    });
  }

  /**
   * Cierra la conexión con Neo4j
   */
  async close(): Promise<void> {
    if (this.driver) {
      await this.driver.close();
      this.driver = null;
      logger.info("✅ Conexión Neo4j cerrada");
    }
  }

  /**
   * Obtiene estadísticas del grafo
   */
  async getGraphStats(): Promise<{
    userCount: number;
    matchCount: number;
    likeCount: number;
    friendCount: number;
  }> {
    if (!this.isEnabled || !this.driver) {
      return {
        userCount: 0,
        matchCount: 0,
        likeCount: 0,
        friendCount: 0,
      };
    }

    const session = this.driver.session({
      database: this.config.database || "neo4j",
    });
    try {
      // Query optimizado para obtener estadísticas
      const result = await session.run(
        `
        MATCH (u:User)
        WITH count(DISTINCT u) AS userCount
        MATCH ()-[r1:MATCHED_WITH]-()
        WITH userCount, count(DISTINCT r1) / 2 AS matchCount
        MATCH ()-[r2:LIKED]->()
        WITH userCount, matchCount, count(DISTINCT r2) AS likeCount
        MATCH ()-[r3:FRIENDS_WITH]-()
        RETURN 
          userCount,
          matchCount,
          likeCount,
          count(DISTINCT r3) / 2 AS friendCount
        `,
      );

      if (result.records.length === 0) {
        return {
          userCount: 0,
          matchCount: 0,
          likeCount: 0,
          friendCount: 0,
        };
      }

      const record = result.records[0];
      if (!record) {
        return {
          userCount: 0,
          matchCount: 0,
          likeCount: 0,
          friendCount: 0,
        };
      }

      return {
        userCount: Number(record.get("userCount")),
        matchCount: Number(record.get("matchCount")),
        likeCount: Number(record.get("likeCount")),
        friendCount: Number(record.get("friendCount")),
      };
    } catch (error) {
      logger.error("❌ Error obteniendo estadísticas del grafo:", {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        userCount: 0,
        matchCount: 0,
        likeCount: 0,
        friendCount: 0,
      };
    } finally {
      await session.close();
    }
  }

  /**
   * Obtener perfil completo de usuario desde Neo4j
   * [FUSIÓN Purge #2 — desde el muerto] Adaptación: la puerta es la del
   * vivo (!isEnabled || !driver); la sesión usa el patrón del vivo
   * (database + try/finally). La rama mock cuando Neo4j está apagado es
   * el comportamiento actual de AIIntegrationService (hoy recibe ese
   * mock del muerto); se conserva verbatim, no se inventa otra cosa.
   */
  async getUserProfile(userId: string): Promise<UserProfile> {
    try {
      const cacheKey = `profile_${userId}`;
      const cached = this.cache.get(cacheKey);

      if (cached && Date.now() - cached.timestamp < 5 * 60 * 1000) {
        return cached.data as UserProfile;
      }

      if (!this.isEnabled || !this.driver) {
        // Simular perfil si Neo4j no está conectado
        const mockProfile: UserProfile = {
          id: userId,
          username: `user_${userId}`,
          interests: ["matching", "ia", "tokens"],
          location: "Mexico City",
          preferences: { privacy: "high", matching: "ai-driven" },
          age: 25,
          relationshipType: "single",
          discretionLevel: 8,
        };

        // Cache por 5 minutos
        this.cache.set(cacheKey, { data: mockProfile, timestamp: Date.now() });
        setTimeout(() => this.cache.delete(cacheKey), 5 * 60 * 1000);

        return mockProfile;
      }

      const session = this.driver.session({
        database: this.config.database || "neo4j",
      });
      try {
        const query = "MATCH (u:User {id: $id}) RETURN u LIMIT 1";
        const result = await session.run(query, { id: userId });

        const record = result.records[0];
        if (!record) {
          throw new Error(`Usuario ${userId} no encontrado`);
        }

        const userProfile: UserProfile = {
          id: record.get("u").properties.id,
          username: record.get("u").properties.username,
          interests: record.get("u").properties.interests || [],
          location: record.get("u").properties.location || "Unknown",
          preferences: record.get("u").properties.preferences || {},
          age: record.get("u").properties.age,
          relationshipType: record.get("u").properties.relationshipType,
          discretionLevel: record.get("u").properties.discretionLevel || 5,
        };

        // Cache por 5 minutos
        this.cache.set(cacheKey, { data: userProfile, timestamp: Date.now() });
        setTimeout(() => this.cache.delete(cacheKey), 5 * 60 * 1000);

        return userProfile;
      } finally {
        await session.close();
      }
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      const errorStack = error instanceof Error ? error.stack : undefined;
      logger.error("Error obteniendo perfil de usuario:", {
        error: errorMsg,
        stack: errorStack,
      });
      throw error;
    }
  }

  /**
   * Obtener contexto enriquecido del usuario
   * [FUSIÓN Purge #2 — desde el muerto, VERBATIM] MOCK PURO: nunca
   * consulta Neo4j. Se conserva porque AIIntegrationService lo llama
   * hoy y recibe este mismo mock del muerto. La implementación real
   * con Cypher queda como trabajo futuro (no inventada aquí).
   */
  async getUserContext(userId: string): Promise<UserContext> {
    try {
      const cacheKey = `context_${userId}`;
      const cached = this.cache.get(cacheKey);

      if (cached && Date.now() - cached.timestamp < 3 * 60 * 1000) {
        return cached.data as UserContext;
      }

      // Simular contexto si Neo4j no está conectado
      const mockContext: UserContext = {
        userId,
        recentInteractions: ["user_2", "user_3", "user_4"],
        preferences: { privacy: "high", matching: "ai-driven" },
        behaviorPatterns: ["active", "social", "verified"],
        compatibilityFactors: {
          interests: 0.8,
          location: 0.9,
          preferences: 0.7,
        },
      };

      // Cache por 3 minutos
      this.cache.set(cacheKey, { data: mockContext, timestamp: Date.now() });
      setTimeout(() => this.cache.delete(cacheKey), 3 * 60 * 1000);

      return mockContext;
    } catch (error: unknown) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      const errorStack = error instanceof Error ? error.stack : undefined;
      logger.error("Error obteniendo contexto de usuario:", {
        error: errorMsg,
        stack: errorStack,
      });
      throw error;
    }
  }

  /**
   * Encontrar usuarios similares para matching
   * [FUSIÓN Purge #2 — desde el muerto, VERBATIM] MOCK PURO: nunca
   * consulta Neo4j. Se conserva porque AIIntegrationService lo llama
   * hoy y recibe este mismo mock del muerto. La implementación real
   * con Cypher queda como trabajo futuro (no inventada aquí).
   */
  async findSimilarUsers(
    _userId: string,
    criteria: {
      interests: string[];
      location: string;
      preferences: Record<string, string | number | boolean>;
      compatibilityThreshold: number;
    },
  ): Promise<SimilarUser[]> {
    try {
      // Simular usuarios similares
      const mockUsers: SimilarUser[] = [
        {
          id: "user_2",
          username: "match_candidate_1",
          compatibilityScore: 0.85,
          sharedInterests: ["matching", "ia"],
          recommendations: ["Chat avanzado", "Tokens premium"],
          reasoning: "Alta compatibilidad en intereses y preferencias",
        },
        {
          id: "user_3",
          username: "match_candidate_2",
          compatibilityScore: 0.78,
          sharedInterests: ["tokens", "web3"],
          recommendations: ["Staking rewards", "NFT access"],
          reasoning: "Buena compatibilidad en intereses financieros",
        },
      ];

      return mockUsers.filter(
        (user) => user.compatibilityScore >= criteria.compatibilityThreshold,
      );
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      const errorStack = error instanceof Error ? error.stack : undefined;
      logger.error("Error encontrando usuarios similares:", {
        error: errorMsg,
        stack: errorStack,
      });
      throw error;
    }
  }

  /**
   * Actualizar interacciones del usuario en el grafo
   * [FUSIÓN Purge #2 — desde el muerto] Adaptación: la puerta es la del
   * vivo (!isEnabled || !driver). El cuerpo solo loguea e invalida la
   * caché (así era en el muerto: nunca ejecutaba Cypher).
   */
  async updateUserInteractions(
    userId: string,
    entities: string[],
  ): Promise<void> {
    try {
      if (!this.isEnabled || !this.driver) {
        logger.warn("Neo4j no está conectado, omitiendo actualización");
        return;
      }

      // Simular actualización
      logger.info(
        `Actualizadas ${entities.length} interacciones para usuario ${userId}`,
      );

      // Invalidar cache
      this.cache.delete(`context_${userId}`);
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      const errorStack = error instanceof Error ? error.stack : undefined;
      logger.error("Error obteniendo relaciones:", {
        error: errorMsg,
        stack: errorStack,
      });
      throw error;
    }
  }

  /**
   * Obtener métricas de rendimiento
   * [FUSIÓN Purge #2 — desde el muerto, VERBATIM] Reserva: memoria y
   * uso del pool son simulados con Math.random() (preexistente en el
   * muerto); queryTime y cacheHitRate sí se calculan de metrics/cache.
   */
  async getPerformanceMetrics(): Promise<PerformanceMetrics> {
    try {
      const now = new Date();
      const queryTime = this.calculateAverageQueryTime();
      const cacheHitRate = this.calculateCacheHitRate();
      const memoryUsage = this.calculateMemoryUsage();
      const connectionPoolUsage = this.calculateConnectionPoolUsage();

      const metrics: PerformanceMetrics = {
        queryTime,
        cacheHitRate,
        memoryUsage,
        connectionPoolUsage,
        timestamp: now.toISOString(),
      };

      // Guardar métricas históricas (últimas 100)
      this.metrics.push(metrics);
      if (this.metrics.length > 100) {
        this.metrics = this.metrics.slice(-100);
      }

      return metrics;
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      const errorStack = error instanceof Error ? error.stack : undefined;
      logger.error("Error obteniendo métricas de rendimiento:", {
        error: errorMsg,
        stack: errorStack,
      });
      throw error;
    }
  }

  // Métodos privados de ayuda [FUSIÓN Purge #2 — desde el muerto, VERBATIM]
  private calculateAverageQueryTime(): number {
    if (this.metrics.length === 0) return 0;
    const sum = this.metrics.reduce((acc, m) => acc + m.queryTime, 0);
    return sum / this.metrics.length;
  }

  private calculateCacheHitRate(): number {
    const cacheSize = this.cache.size;
    return Math.min(cacheSize / 100, 1.0); // Normalizado a 0-1
  }

  private calculateMemoryUsage(): number {
    return Math.random() * 0.8 + 0.1; // Simulación entre 0.1 y 0.9
  }

  private calculateConnectionPoolUsage(): number {
    return Math.random() * 0.7 + 0.2; // Simulación entre 0.2 y 0.9
  }
}

// Exportar instancia singleton
export const neo4jService = new Neo4jService();
