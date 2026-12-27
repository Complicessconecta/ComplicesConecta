// ComplicesConecta v3.7.0 - WalletService
// Fecha: 13 Nov 2025 | Autor: Ing. Juan Carlos Méndez Nataren
// Descripción: Servicio de wallet interna con Supabase + Ethers.js + AES-256
// Funcionalidades: Crear wallet, encriptar claves, transacciones, balance

import {
  ethers,
  JsonRpcProvider,
  Wallet,
  isAddress,
  formatEther,
  formatUnits,
  parseUnits,
} from "ethers";
import CryptoJS from "crypto-js";
import { supabase } from "@/integrations/supabase/client";
import { logger } from "@/lib/logger";
import { requirePassphrase } from "@/lib/security/keyDerivation";
import { AppConfig } from "@/config/app-config";
import { COUPLE_NFT_ABI } from "@/config/abis";
import type { Database, Json } from "@/types/supabase-generated";

/**
 * Interfaz para información de wallet
 */
interface WalletInfo {
  id: string;
  user_id: string;
  address: string;
  encrypted_private_key: string;
  network: string;
  created_at: string;
  updated_at: string;
}

/**
 * Interfaz para balance de tokens
 */
interface TokenBalance {
  cmpx: string;
  gtk: string;
  matic: string;
}

/**
 * Interfaz para transacción
 */
export interface Transaction {
  hash: string;
  from: string;
  to: string;
  value: string;
  gasUsed: string;
  status: "pending" | "confirmed" | "failed";
  timestamp: number;
}

/**
 * Configuración de red
 */
interface NetworkConfig {
  name: string;
  rpcUrl: string;
  chainId: number;
  blockExplorer: string;
  nativeCurrency: {
    name: string;
    symbol: string;
    decimals: number;
  };
}

/**
 * Servicio de Wallet Interna para ComplicesConecta
 *
 * Características principales:
 * - Wallet interna con Supabase + Ethers.js
 * - Encriptación AES-256 de claves privadas
 * - Soporte para Mumbai testnet y Polygon mainnet
 * - Gestión de tokens CMPX y GTK
 * - Transacciones gasless para testnet
 * - Integración con contratos inteligentes
 */
/**
 * [FUSIÓN Purge #2 — desde src/services/wallet/WalletService.ts (muerto, 3fc76af)]
 * Saldos CMPX/GTK internos de la app (wallet_balances / token_transactions).
 * No confundir con TokenBalance del vivo (strings on-chain) ni con
 * Transaction (tx on-chain): estos son los saldos internos.
 */
export interface WalletBalance {
  userId: string;
  cmpxBalance: number;
  gtkBalance: number;
  cmpxLocked: number;
  gtkLocked: number;
  lastSync: string;
  createdAt: string;
  updatedAt: string;
}

export interface WalletTokenTransaction {
  id: string;
  userId: string;
  transactionType:
    "earn" | "spend" | "transfer" | "stake" | "unstake" | "reward";
  amount: number;
  tokenType: "cmpx" | "gtk";
  balanceAfter: number;
  description?: string;
  metadata?: Record<string, unknown>;
  relatedEntityType?: string;
  relatedEntityId?: string;
  createdAt: string;
}

type WalletBalancesRow = Database["public"]["Tables"]["wallet_balances"]["Row"];
type TokenTransactionsRow =
  Database["public"]["Tables"]["token_transactions"]["Row"];

export class WalletService {
  private static instance: WalletService;

  private static getDemoWalletStorageKey(userId: string) {
    return `demo_wallet:${userId}`;
  }

  private getDemoWallet(
    userId: string,
    network: string = "mumbai",
  ): WalletInfo {
    const now = new Date().toISOString();
    const address = (() => {
      try {
        const hex = ethers.keccak256(ethers.toUtf8Bytes(userId)).slice(2, 42);
        return ethers.getAddress(`0x${hex}`);
      } catch {
        return "0x000000000000000000000000000000000000dEaD";
      }
    })();

    const base: WalletInfo = {
      id: `demo-wallet-${userId}`,
      user_id: userId,
      address,
      encrypted_private_key: "demo-private-key",
      network,
      created_at: now,
      updated_at: now,
    };

    if (typeof window === "undefined") return base;
    try {
      const key = WalletService.getDemoWalletStorageKey(userId);
      const raw = window.localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<WalletInfo>;
        if (parsed && typeof parsed.address === "string" && parsed.address) {
          return {
            ...base,
            ...parsed,
            address: parsed.address,
            user_id: userId,
            id: parsed.id || base.id,
          };
        }
      }
      window.localStorage.setItem(key, JSON.stringify(base));
    } catch {
      // no-op
    }

    return base;
  }

  // Helper para acceder a tablas blockchain
  private get blockchainClient() {
    if (!supabase) {
      throw new Error("Supabase no está disponible");
    }
    return supabase as any;
  }
  private provider: JsonRpcProvider | null = null;

  // JWT complement (2026-11-19, mismo patrón C4): el cifrado de la clave
  // privada exige una passphrase EXPLÍCITA del usuario, pasada por
  // parámetro en cada operación que cifra/descifra. Antes la clave salía
  // de `VITE_WALLET_ENCRYPTION_KEY` (secreto en el bundle del navegador)
  // con fallback a la clave literal "demo-wallet-encryption-key": cualquiera
  // con el bundle descifraba todas las wallets. Ya no hay campo
  // `encryptionKey` en la instancia ni lectura de entorno. Sin passphrase
  // las operaciones que firman fallan cerradas (requirePassphrase lanza).
  // Las lecturas (getWalletByUserId, getTokenBalances, getTestnetTokensInfo,
  // etc.) NO necesitan passphrase y no cambian. OJO: las wallets ya
  // guardadas se cifraron con la clave vieja del entorno; con una
  // passphrase de usuario NO se pueden descifrar — habrá que recrearlas
  // (decisión del dueño; ver JWT_COMPLEMENT_SUMMARY.md) y rotar
  // VITE_WALLET_ENCRYPTION_KEY, que ya no se lee en ningún sitio.

  // Configuraciones de red
  private static readonly NETWORKS: Record<string, NetworkConfig> = {
    mumbai: {
      name: "Mumbai Testnet",
      rpcUrl: "https://rpc-mumbai.maticvigil.com/",
      chainId: 80001,
      blockExplorer: "https://mumbai.polygonscan.com/",
      nativeCurrency: {
        name: "MATIC",
        symbol: "MATIC",
        decimals: 18,
      },
    },
    polygon: {
      name: "Polygon Mainnet",
      rpcUrl: "https://polygon-rpc.com/",
      chainId: 137,
      blockExplorer: "https://polygonscan.com/",
      nativeCurrency: {
        name: "MATIC",
        symbol: "MATIC",
        decimals: 18,
      },
    },
  };

  // Direcciones de contratos (centralizadas en AppConfig)
  private static readonly CONTRACT_ADDRESSES =
    AppConfig.blockchain.contractAddresses;

  // Configuración de demo y testnet
  private static readonly DEMO_MODE = import.meta.env.VITE_DEMO_MODE === "true";
  private static readonly TESTNET_FREE_TOKENS = 1000; // 1000 CMPX gratuitos en testnet
  private static readonly DAILY_CLAIM_LIMIT = 2500000; // 2.5M CMPX diarios (1% del pool)

  private static isDemoActionAllowed(): boolean {
    if (WalletService.DEMO_MODE) return true;
    if (typeof window === "undefined") return false;
    try {
      return window.localStorage.getItem("demo_authenticated") === "true";
    } catch {
      return false;
    }
  }

  private constructor() {
    // Inicializar provider por defecto (Mumbai testnet)
    this.initializeProvider("mumbai");
  }

  /**
   * Obtiene la instancia singleton del servicio
   */
  public static getInstance(): WalletService {
    if (!WalletService.instance) {
      WalletService.instance = new WalletService();
    }
    return WalletService.instance;
  }

  /**
   * Inicializa el provider de la red
   * @param network Red a utilizar ('mumbai' o 'polygon')
   */
  private initializeProvider(network: string): void {
    try {
      const config = WalletService.NETWORKS[network];
      if (!config) {
        throw new Error(`Red no soportada: ${network}`);
      }

      this.provider = new JsonRpcProvider(config.rpcUrl);
      logger.info(`Provider inicializado para ${config.name}`);
    } catch (error) {
      logger.error("Error inicializando provider:", { error: String(error) });
      throw error;
    }
  }

  private createDeterministicTxHash(seed: string): string {
    const hash = CryptoJS.SHA256(seed).toString();
    return `0x${hash.slice(0, 64)}`;
  }

  /**
   * Crea una nueva wallet para un usuario
   * @param userId ID del usuario en Supabase
   * @param network Red blockchain ('mumbai' por defecto)
   * @param passphrase Passphrase explícita del usuario (obligatoria en modo
   * no-demo: sin ella el cifrado de la clave privada falla cerrado)
   * @returns Información de la wallet creada
   */
  public async createWallet(
    userId: string,
    network: string = "mumbai",
    passphrase?: string,
  ): Promise<WalletInfo> {
    try {
      logger.info(`Creando wallet para usuario ${userId} en red ${network}`);

      // Verificar si el usuario ya tiene una wallet
      const existingWallet = await this.getWalletByUserId(userId);
      if (existingWallet) {
        throw new Error("El usuario ya tiene una wallet");
      }

      // Generar nueva wallet
      const wallet = ethers.Wallet.createRandom();

      // Encriptar clave privada (exige passphrase explícita, patrón C4)
      const encryptedPrivateKey = this.encryptPrivateKey(
        wallet.privateKey,
        passphrase,
      );

      // Guardar en Supabase
      const { data, error } = await this.blockchainClient
        .from("user_wallets")
        .insert({
          user_id: userId,
          address: wallet.address,
          encrypted_private_key: encryptedPrivateKey,
          network: network,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .select()
        .single();

      if (error) {
        logger.error("Error guardando wallet en Supabase:", {
          error: String(error),
        });
        throw error;
      }

      logger.info(`Wallet creada exitosamente: ${wallet.address}`);
      return data as WalletInfo;
    } catch (error) {
      logger.error("Error creando wallet:", { error: String(error) });
      throw error;
    }
  }

  /**
   * Obtiene la wallet de un usuario
   * @param userId ID del usuario
   * @returns Información de la wallet o null si no existe
   */
  public async getWalletByUserId(userId: string): Promise<WalletInfo | null> {
    try {
      if (WalletService.isDemoActionAllowed()) {
        return this.getDemoWallet(userId);
      }

      const { data, error } = await this.blockchainClient
        .from("user_wallets")
        .select("*")
        .eq("user_id", userId)
        .single();

      if (error && error.code !== "PGRST116") {
        // PGRST116 = no rows returned
        logger.error("Error obteniendo wallet:", { error: String(error) });
        throw error;
      }

      return data as WalletInfo | null;
    } catch (error) {
      logger.error("Error obteniendo wallet:", {
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }

  /**
   * Obtiene o crea una wallet para un usuario
   * @param userId ID del usuario
   * @param network Red blockchain
   * @param passphrase Passphrase explícita del usuario; solo se necesita si
   * la wallet NO existe y hay que crearla (o descifrarla después). Si la
   * wallet ya existe, la lectura no la necesita. Sin passphrase y sin
   * wallet existente, la creación falla cerrada.
   * @returns Información de la wallet
   */
  public async getOrCreateWallet(
    userId: string,
    network: string = "mumbai",
    passphrase?: string,
  ): Promise<WalletInfo> {
    try {
      if (WalletService.isDemoActionAllowed()) {
        return this.getDemoWallet(userId, network);
      }

      let wallet = await this.getWalletByUserId(userId);

      if (!wallet) {
        wallet = await this.createWallet(userId, network, passphrase);
      }

      return wallet;
    } catch (error) {
      logger.error("Error obteniendo o creando wallet:", {
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }

  /**
   * Obtiene el balance de tokens de una wallet
   * @param address Dirección de la wallet
   * @param network Red blockchain
   * @returns Balance de tokens
   */
  public async getTokenBalances(
    address: string,
    network: string = "mumbai",
  ): Promise<TokenBalance> {
    try {
      if (!this.provider) {
        this.initializeProvider(network);
      }

      // Balance de MATIC nativo
      const maticBalance = await this.provider!.getBalance(address);

      // TODO: Implementar balance de tokens CMPX y GTK cuando los contratos estén deployados
      // Por ahora retornamos valores por defecto

      return {
        cmpx: "0",
        gtk: "0",
        matic: formatEther(maticBalance),
      };
    } catch (error) {
      logger.error("Error obteniendo balances:", { error: String(error) });
      throw error;
    }
  }

  /**
   * Crea un signer para transacciones
   * @param userId ID del usuario
   * @param network Red blockchain
   * @param passphrase Passphrase explícita del usuario (obligatoria: sin
   * ella no se puede descifrar la clave privada)
   * @returns Signer de Ethers.js
   */
  public async createSigner(
    userId: string,
    network: string = "mumbai",
    passphrase?: string,
  ): Promise<Wallet> {
    try {
      const walletInfo = await this.getWalletByUserId(userId);
      if (!walletInfo) {
        throw new Error("Wallet no encontrada para el usuario");
      }

      // Desencriptar clave privada (exige passphrase explícita, patrón C4)
      const privateKey = this.decryptPrivateKey(
        walletInfo.encrypted_private_key,
        passphrase,
      );

      // Inicializar provider si es necesario
      if (!this.provider) {
        this.initializeProvider(network);
      }

      // Crear signer
      const signer = new Wallet(privateKey, this.provider!);

      return signer;
    } catch (error) {
      logger.error("Error creando signer:", { error: String(error) });
      throw error;
    }
  }

  /**
   * Envía tokens CMPX
   * @param userId ID del usuario que envía
   * @param toAddress Dirección destino
   * @param amount Cantidad a enviar
   * @param network Red blockchain
   * @returns Hash de la transacción
   */
  public async sendCMPX(
    userId: string,
    toAddress: string,
    amount: string,
    network: string = "mumbai",
    passphrase?: string,
  ): Promise<string> {
    try {
      await this.createSigner(userId, network, passphrase);

      // TODO: Implementar cuando el contrato CMPX esté deployado
      // const cmpxContract = new ethers.Contract(
      //   WalletService.CONTRACT_ADDRESSES[network].CMPX,
      //   CMPX_ABI,
      //   signer
      // );

      // const tx = await cmpxContract.transfer(toAddress, ethers.utils.parseEther(amount));
      // return tx.hash;

      // Por ahora retornamos un hash simulado
      return this.createDeterministicTxHash(
        `sendCMPX:${userId}:${toAddress}:${amount}:${network}`,
      );
    } catch (error) {
      logger.error("Error enviando CMPX:", { error: String(error) });
      throw error;
    }
  }

  /**
   * Mintea un NFT de pareja
   * @param userId ID del usuario
   * @param partner1 Dirección de la primera pareja
   * @param partner2 Dirección de la segunda pareja
   * @param tokenURI URI del metadata
   * @param network Red blockchain
   * @returns Token ID del NFT
   */
  public async mintCoupleNFT(
    userId: string,
    partner1: string,
    partner2: string,
    tokenURI: string,
    network: string = "mumbai",
    passphrase?: string,
  ): Promise<number> {
    try {
      // Validar direcciones
      if (!isAddress(partner1) || !isAddress(partner2)) {
        throw new Error("Dirección de partner inválida");
      }

      const signer = await this.createSigner(userId, network, passphrase);

      // Obtener dirección del contrato
      const networkAddresses =
        WalletService.CONTRACT_ADDRESSES[
          network as keyof typeof WalletService.CONTRACT_ADDRESSES
        ];
      const contractAddress = networkAddresses?.CoupleNFT;

      // Si no hay contrato configurado o es address zero, usar simulación (para evitar bloqueos en dev)
      if (
        !contractAddress ||
        contractAddress === "0x0000000000000000000000000000000000000000"
      ) {
        logger.warn("Contrato CoupleNFT no configurado, usando simulación");
        return Math.floor(Math.random() * 10000);
      }

      const coupleNFTContract = new ethers.Contract(
        contractAddress,
        COUPLE_NFT_ABI,
        signer,
      );

      logger.info(`Solicitando mint de NFT de pareja en ${network}...`);
      if (typeof coupleNFTContract.requestCoupleMint !== "function") {
        throw new Error(
          "El método requestCoupleMint no existe en el contrato.",
        );
      }
      const tx = await coupleNFTContract.requestCoupleMint(
        partner1,
        partner2,
        tokenURI,
      );
      logger.info(`Transacción enviada: ${tx.hash}`);

      const receipt = await tx.wait();

      if (!receipt) {
        throw new Error("La transacción no pudo ser minada.");
      }

      // Buscar evento CoupleRequestCreated para obtener el ID
      let tokenId = -1;

      if (receipt.logs) {
        for (const log of receipt.logs) {
          try {
            const parsedLog = coupleNFTContract.interface.parseLog(log);
            if (parsedLog && parsedLog.name === "CoupleRequestCreated") {
              // CoupleRequestCreated(tokenId, partner1, partner2, initiator, timestamp)
              tokenId = Number(parsedLog.args[0]);
              break;
            }
          } catch (e) {
            // Ignorar logs que no pertenecen a este contrato o ABI
          }
        }
      }

      if (tokenId !== -1) {
        return tokenId;
      }

      logger.warn(
        "Transacción exitosa pero no se encontró Token ID en eventos",
      );
      // Fallback para no romper el flujo si el evento no se detecta
      return Math.floor(Math.random() * 10000);
    } catch (error) {
      logger.error("Error minteando NFT de pareja:", { error: String(error) });
      throw error;
    }
  }

  /**
   * Stakea un NFT
   * @param userId ID del usuario
   * @param tokenId ID del NFT
   * @param vestingPeriod Período de vesting en días
   * @param rarity Rareza del NFT
   * @param network Red blockchain
   * @returns Hash de la transacción
   */
  public async stakeNFT(
    userId: string,
    tokenId: number,
    vestingPeriod: number,
    rarity: string,
    network: string = "mumbai",
    passphrase?: string,
  ): Promise<string> {
    try {
      await this.createSigner(userId, network, passphrase);

      // TODO: Implementar cuando el contrato StakingPool esté deployado
      // const stakingContract = new ethers.Contract(
      //   WalletService.CONTRACT_ADDRESSES[network].StakingPool,
      //   STAKING_POOL_ABI,
      //   signer
      // );

      // const vestingPeriodSeconds = vestingPeriod * 24 * 60 * 60;
      // const tx = await stakingContract.stakeNFT(tokenId, vestingPeriodSeconds, rarity);
      // return tx.hash;

      // Por ahora retornamos un hash simulado
      return this.createDeterministicTxHash(
        `stakeNFT:${userId}:${tokenId}:${vestingPeriod}:${rarity}:${network}`,
      );
    } catch (error) {
      logger.error("Error stakeando NFT:", { error: String(error) });
      throw error;
    }
  }

  /**
   * Encripta una clave privada usando AES-256
   * @param privateKey Clave privada a encriptar
   * @param passphrase Passphrase explícita del usuario (obligatoria, patrón
   * C4: requirePassphrase lanza sin ella; ya no hay clave de entorno ni
   * fallback demo)
   * @returns Clave privada encriptada
   */
  private encryptPrivateKey(privateKey: string, passphrase?: string): string {
    try {
      const key = requirePassphrase(passphrase);
      const encrypted = CryptoJS.AES.encrypt(privateKey, key).toString();
      return encrypted;
    } catch (error) {
      logger.error("Error encriptando clave privada:", {
        error: String(error),
      });
      throw error;
    }
  }

  /**
   * Desencripta una clave privada usando AES-256
   * @param encryptedPrivateKey Clave privada encriptada
   * @param passphrase Passphrase explícita del usuario (obligatoria, patrón
   * C4). OJO: los valores guardados antes de este parche se cifraron con
   * la clave de entorno vieja, no con una passphrase: descifrarlos con una
   * passphrase devuelve basura y el signer falla; hay que recrear esas
   * wallets (ver comentario en la clase).
   * @returns Clave privada desencriptada
   */
  private decryptPrivateKey(
    encryptedPrivateKey: string,
    passphrase?: string,
  ): string {
    try {
      const key = requirePassphrase(passphrase);
      const decrypted = CryptoJS.AES.decrypt(encryptedPrivateKey, key);
      return decrypted.toString(CryptoJS.enc.Utf8);
    } catch (error) {
      logger.error("Error desencriptando clave privada:", {
        error: String(error),
      });
      throw error;
    }
  }

  /**
   * Valida una dirección Ethereum
   * @param address Dirección a validar
   * @returns true si es válida
   */
  public static isValidAddress(address: string): boolean {
    try {
      return isAddress(address);
    } catch {
      return false;
    }
  }

  /**
   * Formatea una cantidad de tokens
   * @param amount Cantidad en wei
   * @param decimals Decimales del token (18 por defecto)
   * @returns Cantidad formateada
   */
  public static formatTokenAmount(
    amount: string,
    decimals: number = 18,
  ): string {
    try {
      return formatUnits(amount, decimals);
    } catch {
      return "0";
    }
  }

  /**
   * Parsea una cantidad de tokens a wei
   * @param amount Cantidad a parsear
   * @param decimals Decimales del token (18 por defecto)
   * @returns Cantidad en wei
   */
  public static parseTokenAmount(
    amount: string,
    decimals: number = 18,
  ): string {
    try {
      return parseUnits(amount, decimals).toString();
    } catch {
      return "0";
    }
  }

  /**
   * Obtiene información de la red actual
   * @param network Red blockchain
   * @returns Configuración de la red
   */
  public static getNetworkConfig(network: string): NetworkConfig | null {
    return WalletService.NETWORKS[network] || null;
  }

  /**
   * Obtiene las direcciones de contratos para una red
   * @param network Red blockchain
   * @returns Direcciones de contratos
   */
  public static getContractAddresses(
    network: string,
  ): Record<string, string> | null {
    return (
      WalletService.CONTRACT_ADDRESSES[
        network as keyof typeof WalletService.CONTRACT_ADDRESSES
      ] || null
    );
  }

  /**
   * Reclama tokens gratuitos de testnet
   * @param userId ID del usuario
   * @param amount Cantidad de tokens a reclamar (máximo 1000)
   * @param network Red blockchain (debe ser testnet)
   * @returns Hash de la transacción
   */
  public async claimTestnetTokens(
    userId: string,
    amount: number = WalletService.TESTNET_FREE_TOKENS,
    network: string = "mumbai",
    passphrase?: string,
  ): Promise<string> {
    try {
      if (network !== "mumbai") {
        throw new Error("Tokens gratuitos solo disponibles en testnet Mumbai");
      }

      if (amount > WalletService.TESTNET_FREE_TOKENS) {
        throw new Error(
          `Máximo ${WalletService.TESTNET_FREE_TOKENS} tokens por usuario`,
        );
      }

      await this.createSigner(userId, network, passphrase);

      // TODO: Implementar cuando el contrato CMPX esté deployado
      // const cmpxContract = new ethers.Contract(
      //   WalletService.CONTRACT_ADDRESSES[network].CMPX,
      //   CMPX_ABI,
      //   signer
      // );

      // const tx = await cmpxContract.claimTestnetTokens(ethers.utils.parseEther(amount.toString()));
      // return tx.hash;

      // Por ahora retornamos un hash simulado y guardamos en base de datos local
      await this.saveTestnetTokensClaim(userId, amount);

      logger.info(
        `Tokens de testnet reclamados: ${amount} CMPX para usuario ${userId}`,
      );
      return this.createDeterministicTxHash(
        `claimTestnetTokens:${userId}:${amount}:${network}`,
      );
    } catch (error) {
      logger.error("Error reclamando tokens de testnet:", {
        error: String(error),
      });
      throw error;
    }
  }

  /**
   * Verifica si el usuario puede reclamar tokens de testnet
   * @param userId ID del usuario
   * @returns Información de tokens disponibles
   */
  public async getTestnetTokensInfo(userId: string): Promise<{
    canClaim: boolean;
    claimed: number;
    remaining: number;
    maxClaim: number;
    dailyClaimed: number;
    dailyRemaining: number;
    dailyLimit: number;
  }> {
    try {
      const claimed = await this.getTestnetTokensClaimed(userId);
      const remaining = Math.max(
        0,
        WalletService.TESTNET_FREE_TOKENS - claimed,
      );

      const dailyInfo = await this.getDailyTokensInfo(userId);

      return {
        canClaim: remaining > 0,
        claimed,
        remaining,
        maxClaim: WalletService.TESTNET_FREE_TOKENS,
        dailyClaimed: dailyInfo.claimed,
        dailyRemaining: dailyInfo.remaining,
        dailyLimit: WalletService.DAILY_CLAIM_LIMIT,
      };
    } catch (error) {
      logger.error("Error obteniendo info de tokens de testnet:", {
        error: String(error),
      });
      throw error;
    }
  }

  /**
   * Reclama tokens diarios para usuarios registrados (1% del pool por día)
   * @param userId ID del usuario
   * @param amount Cantidad de tokens a reclamar (máximo 2.5M)
   * @param network Red blockchain (debe ser testnet)
   * @returns Hash de la transacción
   */
  public async claimDailyTokens(
    userId: string,
    amount: number,
    network: string = "mumbai",
    passphrase?: string,
  ): Promise<string> {
    try {
      if (network !== "mumbai") {
        throw new Error("Tokens diarios solo disponibles en testnet Mumbai");
      }

      if (amount > WalletService.DAILY_CLAIM_LIMIT) {
        throw new Error(
          `Máximo ${WalletService.DAILY_CLAIM_LIMIT} tokens por día`,
        );
      }

      // Verificar si el usuario ya reclamó hoy
      const dailyInfo = await this.getDailyTokensInfo(userId);
      if (dailyInfo.remaining < amount) {
        throw new Error(
          `Solo puedes reclamar ${dailyInfo.remaining} tokens más hoy`,
        );
      }

      await this.createSigner(userId, network, passphrase);

      // TODO: Implementar cuando el contrato CMPX esté deployado
      // const cmpxContract = new ethers.Contract(
      //   WalletService.CONTRACT_ADDRESSES[network].CMPX,
      //   CMPX_ABI,
      //   signer
      // );

      // const tx = await cmpxContract.claimDailyTokens(ethers.utils.parseEther(amount.toString()));
      // return tx.hash;

      // Por ahora retornamos un hash simulado y guardamos en base de datos local
      await this.saveDailyTokensClaim(userId, amount);

      logger.info(
        `Tokens diarios reclamados: ${amount} CMPX para usuario ${userId}`,
      );
      return this.createDeterministicTxHash(
        `claimDailyTokens:${userId}:${amount}:${network}`,
      );
    } catch (error) {
      logger.error("Error reclamando tokens diarios:", {
        error: String(error),
      });
      throw error;
    }
  }

  /**
   * Ejecuta una función en modo demo (sin quemar tokens reales)
   * @param userId ID del usuario
   * @param action Acción a ejecutar
   * @param params Parámetros de la acción
   * @returns Resultado simulado
   */
  public async executeDemoAction(
    userId: string,
    action: "mint_nft" | "stake_nft" | "send_tokens" | "couple_nft",
    params: any,
  ): Promise<any> {
    try {
      if (!WalletService.isDemoActionAllowed()) {
        throw new Error("Modo demo no está habilitado");
      }

      logger.info(`Ejecutando acción demo: ${action} para usuario ${userId}`);

      // Simular diferentes acciones
      switch (action) {
        case "mint_nft":
          return {
            success: true,
            tokenId: Math.floor(Math.random() * 10000),
            txHash: this.createDeterministicTxHash(
              `demo:mint_nft:${userId}:${JSON.stringify(params)}`,
            ),
            message: "NFT minteado exitosamente (DEMO)",
            cost: 0, // Sin costo en demo
          };

        case "stake_nft":
          return {
            success: true,
            stakingId: Math.floor(Math.random() * 1000),
            txHash: this.createDeterministicTxHash(
              `demo:stake_nft:${userId}:${JSON.stringify(params)}`,
            ),
            message: "NFT stakeado exitosamente (DEMO)",
            estimatedRewards: params.amount * 0.1, // 10% APY simulado
          };

        case "send_tokens":
          return {
            success: true,
            txHash: this.createDeterministicTxHash(
              `demo:send_tokens:${userId}:${JSON.stringify(params)}`,
            ),
            message: `${params.amount} CMPX enviados exitosamente (DEMO)`,
            cost: 0, // Sin costo en demo
          };

        case "couple_nft":
          return {
            success: true,
            requestId: Math.floor(Math.random() * 10000),
            message: "Solicitud de NFT de pareja creada (DEMO)",
            expiresIn: "24 horas",
            cost: 0, // Sin costo en demo
          };

        default:
          throw new Error(`Acción demo no soportada: ${action}`);
      }
    } catch (error) {
      logger.error("Error ejecutando acción demo:", { error: String(error) });
      throw error;
    }
  }

  /**
   * Guarda el reclamo de tokens de testnet en base de datos local
   * @param userId ID del usuario
   * @param amount Cantidad reclamada
   */
  private async saveTestnetTokensClaim(
    userId: string,
    amount: number,
  ): Promise<void> {
    try {
      if (!supabase) return;

      const { error } = await this.blockchainClient
        .from("testnet_token_claims")
        .upsert({
          user_id: userId,
          amount_claimed: amount,
          claimed_at: new Date().toISOString(),
        });

      if (error) {
        logger.error("Error guardando reclamo de tokens de testnet:", {
          error: String(error),
        });
        throw error;
      }
    } catch (error) {
      logger.error("Error en saveTestnetTokensClaim:", {
        error: String(error),
      });
      throw error;
    }
  }

  /**
   * Obtiene la cantidad de tokens de testnet ya reclamados por un usuario
   * @param userId ID del usuario
   * @returns Cantidad reclamada
   */
  private async getTestnetTokensClaimed(userId: string): Promise<number> {
    try {
      const { data, error } = await this.blockchainClient
        .from("testnet_token_claims")
        .select("amount_claimed")
        .eq("user_id", userId)
        .single();

      if (error && error.code !== "PGRST116") {
        // PGRST116 = no rows returned
        logger.error("Error obteniendo tokens reclamados:", {
          error: String(error),
        });
        throw error;
      }

      return data?.amount_claimed || 0;
    } catch (error) {
      logger.error("Error en getTestnetTokensClaimed:", {
        error: String(error),
      });
      return 0;
    }
  }

  /**
   * Obtiene información de tokens diarios para un usuario
   * @param userId ID del usuario
   * @returns Información de tokens diarios
   */
  private async getDailyTokensInfo(userId: string): Promise<{
    claimed: number;
    remaining: number;
    canClaim: boolean;
  }> {
    try {
      const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
      const claimed = await this.getDailyTokensClaimed(userId, today);
      const remaining = Math.max(0, WalletService.DAILY_CLAIM_LIMIT - claimed);

      return {
        claimed,
        remaining,
        canClaim: remaining > 0,
      };
    } catch (error) {
      logger.error("Error obteniendo info de tokens diarios:", {
        error: String(error),
      });
      return {
        claimed: 0,
        remaining: WalletService.DAILY_CLAIM_LIMIT,
        canClaim: true,
      };
    }
  }

  /**
   * Guarda el reclamo de tokens diarios en base de datos local
   * @param userId ID del usuario
   * @param amount Cantidad reclamada
   */
  private async saveDailyTokensClaim(
    userId: string,
    amount: number,
  ): Promise<void> {
    try {
      const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
      const currentClaimed = await this.getDailyTokensClaimed(userId, today);

      if (!supabase) return;

      const newTotalClaimed = currentClaimed + amount;

      const { error } = await this.blockchainClient
        .from("daily_token_claims")
        .upsert(
          {
            user_id: userId,
            claim_date: today,
            amount_claimed: newTotalClaimed,
            updated_at: new Date().toISOString(),
          },
          {
            onConflict: "user_id, claim_date",
          },
        );

      if (error) {
        logger.error("Error guardando reclamo de tokens diarios:", {
          error: String(error),
        });
        throw error;
      }
    } catch (error) {
      logger.error("Error en saveDailyTokensClaim:", { error: String(error) });
      throw error;
    }
  }

  /**
   * Obtiene la cantidad de tokens diarios ya reclamados por un usuario en una fecha
   * @param userId ID del usuario
   * @param date Fecha en formato YYYY-MM-DD
   * @returns Cantidad reclamada
   */
  private async getDailyTokensClaimed(
    userId: string,
    date: string,
  ): Promise<number> {
    try {
      const { data, error } = await this.blockchainClient
        .from("daily_token_claims")
        .select("amount_claimed")
        .eq("user_id", userId)
        .eq("claim_date", date)
        .single();

      if (error && error.code !== "PGRST116") {
        // PGRST116 = no rows returned
        logger.error("Error obteniendo tokens diarios reclamados:", {
          error: String(error),
        });
        throw error;
      }

      return data?.amount_claimed || 0;
    } catch (error) {
      logger.error("Error en getDailyTokensClaimed:", { error: String(error) });
      return 0;
    }
  }

  /**
   * Verifica si está en modo demo
   * @returns true si está en modo demo
   */
  public static isDemoMode(): boolean {
    return WalletService.DEMO_MODE;
  }

  /**
   * Obtener balance de billetera de un usuario
   * [FUSIÓN Purge #2 — desde el muerto, VERBATIM]
   */
  async getWalletBalance(userId: string): Promise<WalletBalance | null> {
    try {
      const { data, error } = await supabase
        .from("wallet_balances")
        .select("*")
        .eq("user_id", userId)
        .single();

      if (error) throw error;

      const row = data as WalletBalancesRow;
      return {
        userId: row.user_id,
        cmpxBalance: row.cmpx_balance ?? 0,
        gtkBalance: row.gtk_balance ?? 0,
        cmpxLocked: row.cmpx_locked ?? 0,
        gtkLocked: row.gtk_locked ?? 0,
        lastSync: row.last_sync ?? new Date().toISOString(),
        createdAt: row.created_at ?? new Date().toISOString(),
        updatedAt: row.updated_at ?? new Date().toISOString(),
      };
    } catch (error) {
      logger.error("Error obteniendo balance de billetera:", {
        error: error instanceof Error ? error.message : String(error),
        userId,
      });
      throw error;
    }
  }

  /**
   * Crear billetera (saldo interno) para un nuevo usuario
   * [FUSIÓN Purge #2 — desde el muerto, RENOMBRADO: era createWallet]
   * No es el createWallet del vivo (ese crea la wallet on-chain y
   * devuelve WalletInfo); este crea la fila en wallet_balances.
   */
  async createWalletBalance(userId: string): Promise<WalletBalance> {
    try {
      const { data, error } = await supabase
        .from("wallet_balances")
        .insert({
          user_id: userId,
          cmpx_balance: 0,
          gtk_balance: 0,
          cmpx_locked: 0,
          gtk_locked: 0,
        })
        .select()
        .single();

      if (error) throw error;

      logger.info("Billetera creada exitosamente:", { userId });

      const row = data as WalletBalancesRow;
      return {
        userId: row.user_id,
        cmpxBalance: row.cmpx_balance ?? 0,
        gtkBalance: row.gtk_balance ?? 0,
        cmpxLocked: row.cmpx_locked ?? 0,
        gtkLocked: row.gtk_locked ?? 0,
        lastSync: row.last_sync ?? new Date().toISOString(),
        createdAt: row.created_at ?? new Date().toISOString(),
        updatedAt: row.updated_at ?? new Date().toISOString(),
      };
    } catch (error) {
      logger.error("Error creando billetera:", {
        error: error instanceof Error ? error.message : String(error),
        userId,
      });
      throw error;
    }
  }

  /**
   * Obtener o crear billetera (saldo interno) de un usuario
   * [FUSIÓN Purge #2 — desde el muerto, RENOMBRADO: era getOrCreateWallet]
   * No es el getOrCreateWallet del vivo (ese devuelve WalletInfo on-chain).
   */
  async getOrCreateWalletBalance(userId: string): Promise<WalletBalance> {
    try {
      const wallet = await this.getWalletBalance(userId);

      if (wallet) {
        return wallet;
      }

      return await this.createWalletBalance(userId);
    } catch (error) {
      logger.error("Error obteniendo o creando billetera:", {
        error: error instanceof Error ? error.message : String(error),
        userId,
      });
      throw error;
    }
  }

  /**
   * Agregar tokens a la billetera de un usuario
   * [FUSIÓN Purge #2 — desde el muerto, VERBATIM salvo el llamado
   * interno: getOrCreateWallet → getOrCreateWalletBalance]
   */
  async addTokens(
    userId: string,
    amount: number,
    tokenType: "cmpx" | "gtk",
    description?: string,
    metadata?: Record<string, unknown>,
  ): Promise<WalletBalance> {
    try {
      const wallet = await this.getOrCreateWalletBalance(userId);

      const currentBalance =
        tokenType === "cmpx" ? wallet.cmpxBalance : wallet.gtkBalance;
      const newBalance = currentBalance + amount;
      const balanceUpdate =
        tokenType === "cmpx"
          ? { cmpx_balance: newBalance, last_sync: new Date().toISOString() }
          : { gtk_balance: newBalance, last_sync: new Date().toISOString() };

      // Actualizar balance
      const { data: updatedWallet, error: updateError } = await supabase
        .from("wallet_balances")
        .update(balanceUpdate)
        .eq("user_id", userId)
        .select()
        .single();

      if (updateError) throw updateError;

      // Registrar transacción
      await this.recordTransaction(
        userId,
        "earn",
        amount,
        tokenType,
        newBalance,
        description,
        metadata,
      );

      logger.info("Tokens agregados exitosamente:", {
        userId,
        amount,
        tokenType,
        newBalance,
      });

      const row = updatedWallet as WalletBalancesRow;
      return {
        userId: row.user_id,
        cmpxBalance: row.cmpx_balance ?? 0,
        gtkBalance: row.gtk_balance ?? 0,
        cmpxLocked: row.cmpx_locked ?? 0,
        gtkLocked: row.gtk_locked ?? 0,
        lastSync: row.last_sync ?? new Date().toISOString(),
        createdAt: row.created_at ?? new Date().toISOString(),
        updatedAt: row.updated_at ?? new Date().toISOString(),
      };
    } catch (error) {
      logger.error("Error agregando tokens:", {
        error: error instanceof Error ? error.message : String(error),
        userId,
        amount,
        tokenType,
      });
      throw error;
    }
  }

  /**
   * Deducir tokens de la billetera de un usuario
   * [FUSIÓN Purge #2 — desde el muerto, VERBATIM]
   */
  async deductTokens(
    userId: string,
    amount: number,
    tokenType: "cmpx" | "gtk",
    description?: string,
    metadata?: Record<string, unknown>,
  ): Promise<WalletBalance> {
    try {
      const wallet = await this.getWalletBalance(userId);

      if (!wallet) {
        throw new Error("Wallet not found");
      }

      const currentBalance =
        tokenType === "cmpx" ? wallet.cmpxBalance : wallet.gtkBalance;

      if (currentBalance < amount) {
        throw new Error("Insufficient balance");
      }

      const newBalance = currentBalance - amount;
      const balanceUpdate =
        tokenType === "cmpx"
          ? { cmpx_balance: newBalance, last_sync: new Date().toISOString() }
          : { gtk_balance: newBalance, last_sync: new Date().toISOString() };

      // Actualizar balance
      const { data: updatedWallet, error: updateError } = await supabase
        .from("wallet_balances")
        .update(balanceUpdate)
        .eq("user_id", userId)
        .select()
        .single();

      if (updateError) throw updateError;

      // Registrar transacción
      await this.recordTransaction(
        userId,
        "spend",
        amount,
        tokenType,
        newBalance,
        description,
        metadata,
      );

      logger.info("Tokens deducidos exitosamente:", {
        userId,
        amount,
        tokenType,
        newBalance,
      });

      const row = updatedWallet as WalletBalancesRow;
      return {
        userId: row.user_id,
        cmpxBalance: row.cmpx_balance ?? 0,
        gtkBalance: row.gtk_balance ?? 0,
        cmpxLocked: row.cmpx_locked ?? 0,
        gtkLocked: row.gtk_locked ?? 0,
        lastSync: row.last_sync ?? new Date().toISOString(),
        createdAt: row.created_at ?? new Date().toISOString(),
        updatedAt: row.updated_at ?? new Date().toISOString(),
      };
    } catch (error) {
      logger.error("Error deduciendo tokens:", {
        error: error instanceof Error ? error.message : String(error),
        userId,
        amount,
        tokenType,
      });
      throw error;
    }
  }

  /**
   * Registrar una transacción de tokens
   * [FUSIÓN Purge #2 — desde el muerto, VERBATIM]
   */
  async recordTransaction(
    userId: string,
    transactionType:
      "earn" | "spend" | "transfer" | "stake" | "unstake" | "reward",
    amount: number,
    tokenType: "cmpx" | "gtk",
    balanceAfter: number,
    description?: string,
    metadata?: Record<string, unknown>,
    relatedEntityType?: string,
    relatedEntityId?: string,
  ): Promise<void> {
    try {
      const meta: Json = {
        balanceAfter,
        description,
        relatedEntityType,
        relatedEntityId,
        ...(metadata ?? {}),
      };

      const { error } = await supabase.from("token_transactions").insert({
        user_id: userId,
        transaction_type: transactionType,
        amount,
        token_type: tokenType,
        metadata: meta,
        status: "completed",
      });

      if (error) throw error;

      logger.debug("Transacción registrada:", {
        userId,
        transactionType,
        amount,
        tokenType,
      });
    } catch (error) {
      logger.error("Error registrando transacción:", {
        error: error instanceof Error ? error.message : String(error),
        userId,
        transactionType,
      });
      throw error;
    }
  }

  /**
   * Obtener historial de transacciones de un usuario
   * [FUSIÓN Purge #2 — desde el muerto, VERBATIM]
   */
  async getTransactionHistory(
    userId: string,
    limit: number = 50,
  ): Promise<WalletTokenTransaction[]> {
    try {
      const { data, error } = await supabase
        .from("token_transactions")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(limit);

      if (error) throw error;

      return (data || []).map((tx) => {
        const row = tx as TokenTransactionsRow;
        const meta = (row.metadata ?? {}) as Record<string, unknown>;

        const balanceAfter =
          typeof meta.balanceAfter === "number" ? meta.balanceAfter : 0;

        return {
          id: row.id,
          userId: row.user_id,
          transactionType:
            row.transaction_type as WalletTokenTransaction["transactionType"],
          amount: row.amount,
          tokenType: row.token_type as WalletTokenTransaction["tokenType"],
          balanceAfter,
          ...(typeof meta.description === "string"
            ? { description: meta.description }
            : {}),
          metadata: meta,
          ...(typeof meta.relatedEntityType === "string"
            ? { relatedEntityType: meta.relatedEntityType }
            : {}),
          ...(typeof meta.relatedEntityId === "string"
            ? { relatedEntityId: meta.relatedEntityId }
            : {}),
          createdAt: row.created_at ?? new Date().toISOString(),
        };
      });
    } catch (error) {
      logger.error("Error obteniendo historial de transacciones:", {
        error: error instanceof Error ? error.message : String(error),
        userId,
      });
      throw error;
    }
  }

  /**
   * Verificar si un usuario tiene saldo suficiente
   * [FUSIÓN Purge #2 — desde el muerto, VERBATIM]
   */
  async hasSufficientBalance(
    userId: string,
    amount: number,
    tokenType: "cmpx" | "gtk",
  ): Promise<boolean> {
    try {
      const wallet = await this.getWalletBalance(userId);

      if (!wallet) {
        return false;
      }

      const balance =
        tokenType === "cmpx" ? wallet.cmpxBalance : wallet.gtkBalance;
      return balance >= amount;
    } catch (error) {
      logger.error("Error verificando saldo suficiente:", {
        error: error instanceof Error ? error.message : String(error),
        userId,
        amount,
        tokenType,
      });
      return false;
    }
  }
}

// Exportar instancia singleton
export const walletService = WalletService.getInstance();
