// ------------------------------------------------------------------
// COMPLIANCE: DIAGRAMAS_FLUJOS_v4.0_DOCUMENTO_MAESTRO_IA.md
// Sistema operando bajo reglas de determinismo y robustez v4.0
// ------------------------------------------------------------------
/**
 * TokenService - Servicio unificado de gestión de tokens CMPX/GTK
 *
 * Centraliza toda la lógica de tokens:
 * - Balances (CMPX y GTK)
 * - Transacciones
 * - Staking
 * - Recompensas
 * - Referidos
 *
 * Integra:
 * - TokenAnalyticsService (analytics)
 * - ReferralTokensService (referidos)
 * - useTokens hook (estado de React)
 *
 * @version 3.5.0
 */

import { supabase } from "@/integrations/supabase/client";
import { logger } from "@/lib/logger";
import { aiIntegrationService } from "@/services/ai/AIIntegrationService";

export interface TokenBalance {
  cmpx: number;
  gtk: number;
  totalValue?: number; // Valor total en USD o moneda fiat
}

export interface TokenTransaction {
  id: string;
  user_id: string;
  transaction_type:
    "earn" | "spend" | "transfer" | "reward" | "stake" | "unstake";
  token_type: "cmpx" | "gtk";
  amount: number;
  balance_after: number;
  description?: string;
  metadata?: Record<string, string | number | boolean>;
  created_at: string;
}

export interface StakingRecord {
  id: string;
  user_id: string;
  token_type: "cmpx" | "gtk";
  amount: number;
  start_date: string;
  end_date: string;
  reward_percentage?: number;
  reward_claimed?: boolean;
  status: "active" | "completed" | "cancelled";
  created_at: string;
  updated_at: string;
}

export interface Reward {
  id: string;
  user_id: string;
  reward_type: "world_id" | "referral" | "daily_login" | "activity" | "premium";
  token_type: "cmpx" | "gtk";
  amount: number;
  claimed: boolean;
  claimed_at?: string;
  expires_at?: string;
  created_at: string;
}

// [FUSIÓN Purge #2 — desde src/services/tokens/TokenService.ts (muerto, 3fc76af)]
export interface StakingRecommendation {
  userId: string;
  recommendedStake: number;
  predictedAPY: number;
  riskLevel: "low" | "medium" | "high";
  timeframe: string;
  confidence: number;
  reasoning: string;
}

// [FUSIÓN Purge #2 — desde el muerto]
export interface TransactionExplanation {
  transactionHash: string;
  transactionType: "stake" | "unstake" | "transfer" | "reward";
  amount: number;
  tokenType: "CMPX" | "GTK";
  explanation: string;
  impact: string;
  timestamp: string;
}

// [FUSIÓN Purge #2 — desde el muerto]
export interface TokenUsagePrediction {
  userId: string;
  currentBalance: number;
  predictedUsage: number;
  recommendedStake: number;
  riskLevel: "low" | "medium" | "high";
  timeframe: string;
  factors: string[];
}

export class TokenService {
  private static instance: TokenService;

  // [FUSIÓN Purge #2] Caché 5 min para los métodos de IA (del muerto).
  private cache = new Map<string, any>();
  private readonly CACHE_DURATION = 5 * 60 * 1000; // 5 minutos

  private constructor() {
    // Singleton pattern
  }

  /**
   * Agrega tokens al balance del usuario (wrapper conveniente)
   */
  async addTokens(
    userId: string,
    type: "cmpx" | "gtk",
    amount: number,
    description = "Token credit",
    metadata: Record<string, string | number | boolean> = {},
  ): Promise<boolean> {
    return this.recordTransaction(
      userId,
      type,
      Math.abs(amount),
      "earn",
      description,
      metadata,
    );
  }

  /**
   * Descuenta tokens del balance del usuario (wrapper conveniente)
   */
  async spendTokens(
    userId: string,
    type: "cmpx" | "gtk",
    amount: number,
    description = "Token debit",
    metadata: Record<string, string | number | boolean> = {},
  ): Promise<boolean> {
    return this.recordTransaction(
      userId,
      type,
      -Math.abs(amount),
      "spend",
      description,
      metadata,
    );
  }

  static getInstance(): TokenService {
    if (!TokenService.instance) {
      TokenService.instance = new TokenService();
    }
    return TokenService.instance;
  }

  /**
   * Obtiene balance de tokens del usuario
   */
  async getBalance(userId: string): Promise<TokenBalance | null> {
    try {
      logger.info("💰 Obteniendo balance de tokens", {
        userId: userId.substring(0, 8) + "***",
      });

      if (!supabase) {
        logger.error("Supabase no está disponible");
        return null;
      }
      const { data, error } = await supabase
        .from("user_token_balances")
        .select("cmpx_balance, gtk_balance")
        .eq("user_id", userId)
        .maybeSingle();

      if (error) {
        // Si no existe, creamos uno
        if (error.code === "PGRST116") {
          // Not found (aunque maybeSingle maneja esto devolviendo null, doble check)
          return await this.initializeBalance(userId);
        }
        logger.error("Error fetching token balance", { error });
        return null;
      }

      if (!data) {
        return await this.initializeBalance(userId);
      }

      return {
        cmpx: data.cmpx_balance,
        gtk: data.gtk_balance,
      };
    } catch (error) {
      logger.error("Error getting token balance", { error });
      return null;
    }
  }

  /**
   * Inicializa balance para nuevo usuario
   */
  private async initializeBalance(
    userId: string,
  ): Promise<TokenBalance | null> {
    try {
      if (!supabase) {
        logger.error("Supabase no está disponible");
        return null;
      }
      const { data, error } = await supabase
        .from("user_token_balances")
        .insert({ user_id: userId, cmpx_balance: 0, gtk_balance: 0 })
        .select("cmpx_balance, gtk_balance")
        .single();

      if (error) {
        logger.error("Error initializing token balance", { error });
        return null;
      }

      return {
        cmpx: data.cmpx_balance,
        gtk: data.gtk_balance,
      };
    } catch (error) {
      logger.error("Error initializing token balance", { error });
      return null;
    }
  }

  /**
   * Registra una transacción de tokens
   */
  async recordTransaction(
    userId: string,
    type: "cmpx" | "gtk",
    amount: number,
    transactionType: TokenTransaction["transaction_type"],
    description: string,
    metadata: Record<string, string | number | boolean> = {},
  ): Promise<boolean> {
    try {
      if (!supabase) {
        logger.error("Supabase no está disponible");
        return false;
      }
      // 1. Obtener balance actual
      const balance = await this.getBalance(userId);
      if (!balance) return false;

      const currentBalance = type === "cmpx" ? balance.cmpx : balance.gtk;
      const newBalance = currentBalance + amount;

      if (newBalance < 0) {
        logger.warn("Saldo insuficiente para transacción", {
          userId,
          amount,
          currentBalance,
        });
        return false;
      }

      // 2. Actualizar balance
      const balanceUpdate =
        type === "cmpx"
          ? { cmpx_balance: newBalance, updated_at: new Date().toISOString() }
          : { gtk_balance: newBalance, updated_at: new Date().toISOString() };
      const { error: updateError } = await supabase
        .from("user_token_balances")
        .update(balanceUpdate)
        .eq("user_id", userId);

      if (updateError) {
        logger.error("Error updating balance", { updateError });
        return false;
      }

      // 3. Registrar historial
      const { error: historyError } = await supabase
        .from("token_transactions")
        .insert({
          user_id: userId,
          token_type: type,
          transaction_type: transactionType,
          amount,
          balance_after: newBalance,
          description,
          metadata,
        });

      if (historyError) {
        logger.error("Error recording transaction history", { historyError });
        // No revertimos el balance, pero logueamos el error crítico
      }

      // 4. Analytics - Nota: trackTransaction no existe en TokenAnalyticsService
      // Si se requiere tracking de transacciones, agregar el método correspondiente

      return true;
    } catch (error) {
      logger.error("Error recording transaction", { error });
      return false;
    }
  }

  /**
   * Obtiene el historial de transacciones
   */
  async getTransactions(
    userId: string,
    limit = 20,
  ): Promise<TokenTransaction[]> {
    try {
      if (!supabase) return [];

      const { data, error } = await supabase
        .from("token_transactions")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(limit);

      if (error) throw error;
      return (data || []) as unknown as TokenTransaction[];
    } catch (error) {
      logger.error("Error fetching transactions", { error });
      return [];
    }
  }

  /**
   * Staking de tokens
   */
  async stakeTokens(
    userId: string,
    amount: number,
    durationDays: number,
  ): Promise<boolean> {
    // Implementación simplificada
    return this.recordTransaction(
      userId,
      "cmpx",
      -amount,
      "stake",
      `Staking por ${durationDays} días`,
      { duration: durationDays },
    );
  }

  /**
   * Reclamar recompensa
   */
  async claimReward(userId: string, rewardId: string): Promise<boolean> {
    // Implementación simplificada
    logger.info("Reclamando recompensa", { userId, rewardId });
    return true;
  }

  /**
   * Generar recomendación de staking con IA
   * [FUSIÓN Purge #2 — desde el muerto] Adaptación: balance REAL vía
   * getBalance (BD) e historial REAL vía getTokenUsageHistory (que ahora
   * lee getTransactions); el mock getTokenBalance y el historial
   * simulado del muerto NO se fusionan.
   */
  async getStakingRecommendation(
    userId: string,
  ): Promise<StakingRecommendation> {
    try {
      const cacheKey = `staking_rec_${userId}`;
      if (this.cache.has(cacheKey)) {
        return this.cache.get(cacheKey);
      }

      // Obtener balance REAL y historial REAL
      const balance = await this.getBalance(userId);
      if (!balance) {
        throw new Error("No se pudo obtener el balance de tokens");
      }
      const usageHistory = await this.getTokenUsageHistory(userId);

      // Generar recomendación con IA
      const prompt = `
        Analiza el siguiente perfil de usuario y genera una recomendación de staking:

        Balance actual: ${balance.cmpx} CMPX, ${balance.gtk} GTK
        Historial de uso: ${JSON.stringify(usageHistory.slice(-10))}

        Recomienda:
        1. Cantidad óptima para staking
        2. APY predicho (basado en condiciones del mercado)
        3. Nivel de riesgo (low/medium/high)
        4. Timeframe recomendado
        5. Confianza en la recomendación (0-1)
        6. Razón detallada

        Responde en formato JSON.
      `;

      const aiResponse = await aiIntegrationService.processQuestionAnswering(
        prompt,
        userId,
      );

      let recommendation: StakingRecommendation;
      try {
        const parsed = JSON.parse(aiResponse.answer);
        recommendation = {
          userId,
          recommendedStake:
            parsed.recommendedStake ||
            Math.min(balance.cmpx * 0.3, 1000),
          predictedAPY: parsed.predictedAPY || 15 + Math.random() * 10,
          riskLevel: parsed.riskLevel || "medium",
          timeframe: parsed.timeframe || "30d",
          confidence: parsed.confidence || 0.8,
          reasoning:
            parsed.reasoning ||
            "Basado en tu historial y condiciones actuales del mercado",
        };
      } catch {
        // Fallback si falla el parseo
        recommendation = {
          userId,
          recommendedStake: Math.min(balance.cmpx * 0.3, 1000),
          predictedAPY: 15 + Math.random() * 10,
          riskLevel: "medium",
          timeframe: "30d",
          confidence: 0.7,
          reasoning:
            "Recomendación basada en análisis conservativo de tu perfil",
        };
      }

      // Cache por 10 minutos
      this.cache.set(cacheKey, recommendation);
      setTimeout(() => this.cache.delete(cacheKey), 10 * 60 * 1000);

      return recommendation;
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      const errorStack = error instanceof Error ? error.stack : undefined;
      logger.error("Error generando recomendación de staking:", {
        error: errorMsg,
        stack: errorStack,
      });
      throw error;
    }
  }

  /**
   * Explicar transacción con IA
   * [FUSIÓN Purge #2 — desde el muerto, VERBATIM salvo el comentario]
   */
  async explainTransaction(
    transactionHash: string,
    transactionType: "stake" | "unstake" | "transfer" | "reward",
    amount: number,
    tokenType: "CMPX" | "GTK",
    userId: string,
  ): Promise<TransactionExplanation> {
    try {
      const prompt = `
        Explica esta transacción de blockchain en términos simples para un usuario de CómplicesConecta:

        Tipo: ${transactionType}
        Cantidad: ${amount} ${tokenType}
        Hash: ${transactionHash}

        Explica:
        1. Qué significa esta transacción
        2. Cómo afecta al usuario
        3. Cuáles son los próximos pasos si aplica

        Sé claro, conciso y amigable. Máximo 100 palabras.
      `;

      const aiResponse = await aiIntegrationService.processQuestionAnswering(
        prompt,
        userId,
      );

      const explanation: TransactionExplanation = {
        transactionHash,
        transactionType,
        amount,
        tokenType,
        explanation: aiResponse.answer,
        impact: this.getTransactionImpact(transactionType, amount, tokenType),
        timestamp: new Date().toISOString(),
      };

      return explanation;
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      const errorStack = error instanceof Error ? error.stack : undefined;
      logger.error("Error explicando transacción:", {
        error: errorMsg,
        stack: errorStack,
      });
      throw error;
    }
  }

  /**
   * Predecir uso de tokens con IA
   * [FUSIÓN Purge #2 — desde el muerto] Adaptación: balance REAL vía
   * getBalance (BD) e historial REAL vía getTokenUsageHistory (que ahora
   * lee getTransactions); el mock getTokenBalance y el historial
   * simulado del muerto NO se fusionan.
   */
  async predictTokenUsage(userId: string): Promise<TokenUsagePrediction> {
    try {
      const cacheKey = `usage_pred_${userId}`;
      if (this.cache.has(cacheKey)) {
        return this.cache.get(cacheKey);
      }

      const balance = await this.getBalance(userId);
      if (!balance) {
        throw new Error("No se pudo obtener el balance de tokens");
      }
      const usageHistory = await this.getTokenUsageHistory(userId);

      // Usar el servicio de IA para predicción
      const prediction = await aiIntegrationService.predictTokenUsage(userId);

      const tokenPrediction: TokenUsagePrediction = {
        userId,
        currentBalance: balance.cmpx,
        predictedUsage: prediction.predictedUsage,
        recommendedStake: prediction.recommendedStake,
        riskLevel: prediction.riskLevel,
        timeframe: prediction.timeframe,
        factors: this.analyzeUsageFactors(usageHistory),
      };

      // Cache por 15 minutos
      this.cache.set(cacheKey, tokenPrediction);
      setTimeout(() => this.cache.delete(cacheKey), 15 * 60 * 1000);

      return tokenPrediction;
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      const errorStack = error instanceof Error ? error.stack : undefined;
      logger.error("Error prediciendo uso de tokens:", {
        error: errorMsg,
        stack: errorStack,
      });
      throw error;
    }
  }

  /**
   * Simular staking (en producción esto interactuaría con contratos)
   * [FUSIÓN Purge #2 — desde el muerto] Adaptación: balance REAL vía
   * getBalance (BD). El hash sigue siendo simulado (es una simulación
   * por diseño). ADAPTACIÓN: el TokenBalance vivo no lleva staked total,
   * así que stakedAmount reporta el monto simulado de este stake (no un
   * total de BD). Ya no se escribe el balance mock en caché: getBalance
   * lee la BD en vivo.
   */
  async simulateStake(
    userId: string,
    amount: number,
  ): Promise<{
    success: boolean;
    transactionHash: string;
    newBalance: number;
    stakedAmount: number;
    estimatedAPY: number;
  }> {
    try {
      const balance = await this.getBalance(userId);
      if (!balance) {
        throw new Error("No se pudo obtener el balance de tokens");
      }

      if (amount > balance.cmpx) {
        throw new Error("Saldo insuficiente");
      }

      // Simular transacción
      const transactionHash = "0x" + Math.random().toString(16).substr(2, 64);
      const newBalance = balance.cmpx - amount;
      const newStakedAmount = amount;
      const estimatedAPY = 15 + Math.random() * 10;

      logger.info(`Stake simulado: ${amount} CMPX para usuario ${userId}`);

      return {
        success: true,
        transactionHash,
        newBalance,
        stakedAmount: newStakedAmount,
        estimatedAPY,
      };
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      const errorStack = error instanceof Error ? error.stack : undefined;
      logger.error("Error en stake simulado:", {
        error: errorMsg,
        stack: errorStack,
      });
      throw error;
    }
  }

  /**
   * Historial de uso REAL desde token_transactions (vivo getTransactions),
   * mapeado a la forma { date, amount, type, balance } que usa
   * analyzeUsageFactors. Sustituye al getTokenUsageHistory SIMULADO
   * (aleatorio) del muerto — ese mock NO se fusiona.
   * [FUSIÓN Purge #2 — helper nuevo, usa código vivo existente]
   */
  private async getTokenUsageHistory(
    userId: string,
  ): Promise<{ date: string; amount: number; type: string; balance: number }[]> {
    const transactions = await this.getTransactions(userId, 30);
    return transactions.map((tx) => ({
      date: tx.created_at,
      amount: tx.amount,
      type: tx.transaction_type,
      balance: tx.balance_after,
    }));
  }

  /**
   * Analizar factores de uso
   * [FUSIÓN Purge #2 — desde el muerto, VERBATIM]
   */
  private analyzeUsageFactors(usageHistory: any[]): string[] {
    const factors: string[] = [];

    if (usageHistory.length === 0) {
      return ["Nuevo usuario", "Sin historial"];
    }

    // Analizar patrones
    const recentUsage = usageHistory.slice(0, 7);
    const avgDailyUsage =
      recentUsage.reduce((sum, tx) => sum + tx.amount, 0) / 7;

    if (avgDailyUsage > 100) {
      factors.push("Alto uso diario");
    } else if (avgDailyUsage > 50) {
      factors.push("Uso moderado");
    } else {
      factors.push("Bajo uso diario");
    }

    // Analizar tipos de transacción
    const stakeCount = recentUsage.filter((tx) => tx.type === "stake").length;
    if (stakeCount > 3) {
      factors.push("Usuario activo en staking");
    }

    // Analizar tendencia
    const lastWeek = usageHistory
      .slice(0, 7)
      .reduce((sum, tx) => sum + tx.amount, 0);
    const previousWeek = usageHistory
      .slice(7, 14)
      .reduce((sum, tx) => sum + tx.amount, 0);

    if (lastWeek > previousWeek * 1.2) {
      factors.push("Tendencia creciente");
    } else if (lastWeek < previousWeek * 0.8) {
      factors.push("Tendencia decreciente");
    } else {
      factors.push("Uso estable");
    }

    return factors;
  }

  /**
   * Obtener impacto de transacción
   * [FUSIÓN Purge #2 — desde el muerto, VERBATIM]
   */
  private getTransactionImpact(
    type: "stake" | "unstake" | "transfer" | "reward",
    amount: number,
    tokenType: string,
  ): string {
    switch (type) {
      case "stake":
        return `Has staked ${amount} ${tokenType}. Comenzarás a generar rewards basados en el APY actual.`;
      case "unstake":
        return `Has unstaked ${amount} ${tokenType}. Los fondos estarán disponibles en tu wallet.`;
      case "transfer":
        return `Has transferido ${amount} ${tokenType}. La transacción será procesada en la red.`;
      case "reward":
        return `Has recibido ${amount} ${tokenType} como reward de staking. Los fondos están disponibles.`;
      default:
        return "Transacción procesada exitosamente.";
    }
  }

  /**
   * Limpiar cache
   * [FUSIÓN Purge #2 — desde el muerto, VERBATIM]
   */
  clearCache(): void {
    this.cache.clear();
    logger.info("Cache de TokenService limpiado");
  }
}

export const tokenService = TokenService.getInstance();
