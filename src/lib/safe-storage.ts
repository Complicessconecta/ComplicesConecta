/**
 * Utilidad segura para localStorage con validación y sanitización
 * Versión: 3.6.3
 *
 * Proporciona funciones seguras para leer y escribir en localStorage
 * con validación de esquema, sanitización de datos y manejo de errores
 */

import { z } from "zod";
import { logger } from "@/lib/logger";

/**
 * Esquemas de validación comunes para localStorage
 */
export const localStorageSchemas = {
  demo_authenticated: z.enum(["true", "false"]),
  demo_user: z.string().optional(),
  user_id: z.string().uuid().optional(),
  backup_history: z.string().optional(),
  theme: z.enum(["light", "dark", "system"]).optional(),
  language: z.string().min(2).max(5).optional(),
};

/**
 * Tipo para las claves válidas de localStorage
 */
export type LocalStorageKey = keyof typeof localStorageSchemas | string;

/**
 * Opciones para operaciones de localStorage
 */
interface LocalStorageOptions {
  validate?: boolean;
  schema?: z.ZodSchema;
  defaultValue?: unknown;
  sanitize?: boolean;
}

/**
 * Ronda 30 (stream TEAM) — aceptación del modelo de moderación
 * voluntaria y solicitudes de equipo guardadas en local.
 *
 * La aceptación ("Acepto los términos del modelo de moderación
 * voluntaria", formulario /careers) se registra con marca de tiempo y
 * versión de los Términos en `cc_moderator_terms_acceptance_v1`
 * (clave nueva, sin colisiones: no existe ninguna `cc_moderator_*`).
 * Las solicitudes de equipo que no se pueden insertar en Supabase
 * (visitante anónimo: la RLS de `career_applications` exige
 * `auth.uid() = user_id`) se guardan en
 * `cc_career_applications_v1` para no perderlas — ver Careers.tsx.
 */

/** Aceptación del modelo de moderación voluntaria (clave nueva). */
export const MODERATOR_TERMS_ACCEPTANCE_KEY =
  "cc_moderator_terms_acceptance_v1";

export interface ModeratorTermsAcceptance {
  /** ISO de cuándo se aceptó. */
  acceptedAt: string;
  /** Versión de los Términos aceptada (p. ej. "v3.5.0"). */
  termsVersion: string;
}

/** Registra la aceptación del modelo de moderación voluntaria. */
export function recordModeratorTermsAcceptance(
  termsVersion: string,
): ModeratorTermsAcceptance {
  const record: ModeratorTermsAcceptance = {
    acceptedAt: new Date().toISOString(),
    termsVersion,
  };
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(
        MODERATOR_TERMS_ACCEPTANCE_KEY,
        JSON.stringify(record),
      );
    }
  } catch {
    // localStorage bloqueado: la solicitud ya se guardó por su vía;
    // no romper el flujo por el registro de aceptación.
  }
  return record;
}

/** Lee la aceptación registrada del modelo de moderación, si existe. */
export function readModeratorTermsAcceptance(): ModeratorTermsAcceptance | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    const raw = window.localStorage.getItem(MODERATOR_TERMS_ACCEPTANCE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      typeof (parsed as ModeratorTermsAcceptance).acceptedAt === "string" &&
      typeof (parsed as ModeratorTermsAcceptance).termsVersion === "string"
    ) {
      return parsed as ModeratorTermsAcceptance;
    }
    return null;
  } catch {
    return null;
  }
}

/** Solicitudes de equipo guardadas en local (respaldo sin sesión). */
export const CAREER_APPLICATIONS_KEY = "cc_career_applications_v1";

export interface CareerApplicationLocal {
  nombre: string;
  correo: string;
  telefono: string;
  domicilio: string | null;
  puesto: string;
  experiencia: string;
  referencias: string | null;
  expectativas: string;
  cv_url: string | null;
  user_agent: string;
  status: string;
  created_at: string;
}

/** Añade una solicitud de equipo al registro local. Devuelve false si no se pudo guardar. */
export function saveCareerApplicationLocal(
  application: CareerApplicationLocal,
): boolean {
  try {
    if (typeof window === "undefined" || !window.localStorage) return false;
    const raw = window.localStorage.getItem(CAREER_APPLICATIONS_KEY);
    const list: CareerApplicationLocal[] = raw
      ? (JSON.parse(raw) as CareerApplicationLocal[])
      : [];
    list.push(application);
    window.localStorage.setItem(CAREER_APPLICATIONS_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

/**
 * Lee un valor de localStorage de forma segura
 *
 * @param key - Clave del valor a leer
 * @param options - Opciones de lectura (validación, esquema, valor por defecto)
 * @returns Valor leído o valor por defecto si no existe o es inválido
 */
export function safeGetItem<T = unknown>(
  key: LocalStorageKey,
  options: LocalStorageOptions = {},
): T | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) {
      return (options.defaultValue as T) ?? null;
    }

    const rawValue = window.localStorage.getItem(key);

    if (rawValue === null) {
      return (options.defaultValue as T) ?? null;
    }

    // Intentar parsear JSON SOLO cuando el valor parece JSON.
    // Esto evita que strings simples como "true"/"false" se conviertan a boolean
    // y fallen la validación zod (demo_authenticated espera "true" | "false").
    const trimmed = rawValue.trim();
    const looksLikeJson =
      trimmed.startsWith("{") ||
      trimmed.startsWith("[") ||
      (trimmed.startsWith('"') && trimmed.endsWith('"'));

    let parsedValue: unknown = rawValue;
    if (looksLikeJson) {
      try {
        parsedValue = JSON.parse(rawValue);
      } catch {
        parsedValue = rawValue;
      }
    }

    // Validar con esquema si se proporciona
    if (options.validate && options.schema) {
      const validationResult = options.schema.safeParse(parsedValue);
      if (!validationResult.success) {
        logger.warn(`⚠️ Valor inválido en localStorage para clave "${key}":`, {
          error: validationResult.error,
        });
        return (options.defaultValue as T) ?? null;
      }
      return validationResult.data as T;
    }

    // Validar con esquema predefinido si existe
    if (
      options.validate &&
      localStorageSchemas[key as keyof typeof localStorageSchemas]
    ) {
      const schema =
        localStorageSchemas[key as keyof typeof localStorageSchemas];
      const validationResult = schema.safeParse(parsedValue);
      if (!validationResult.success) {
        logger.warn(`⚠️ Valor inválido en localStorage para clave "${key}":`, {
          error: validationResult.error,
        });
        return (options.defaultValue as T) ?? null;
      }
      return validationResult.data as T;
    }

    return parsedValue as T;
  } catch (error) {
    logger.error(`❌ Error leyendo de localStorage para clave "${key}":`, {
      error,
    });
    return (options.defaultValue as T) ?? null;
  }
}

/**
 * Escribe un valor en localStorage de forma segura
 *
 * @param key - Clave del valor a escribir
 * @param value - Valor a escribir
 * @param options - Opciones de escritura (validación)
 * @returns true si se escribió correctamente, false si hubo error
 */
export function safeSetItem(
  key: LocalStorageKey,
  value: unknown,
  options: LocalStorageOptions = {},
): boolean {
  try {
    if (typeof window === "undefined" || !window.localStorage) {
      return false;
    }

    // Validar con esquema si se proporciona o existe predefinido
    if (options.validate) {
      const schema =
        options.schema ||
        localStorageSchemas[key as keyof typeof localStorageSchemas];
      if (schema) {
        const validationResult = schema.safeParse(value);
        if (!validationResult.success) {
          logger.error(
            `❌ Intento de escribir valor inválido en localStorage para clave "${key}":`,
            { error: validationResult.error },
          );
          return false;
        }
      }
    }

    const serializedValue =
      typeof value === "string" ? value : JSON.stringify(value);
    window.localStorage.setItem(key, serializedValue);
    return true;
  } catch (error) {
    logger.error(`❌ Error escribiendo en localStorage para clave "${key}":`, {
      error,
    });
    return false;
  }
}

/**
 * Elimina un valor de localStorage
 */
export function safeRemoveItem(key: LocalStorageKey): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.removeItem(key);
    }
  } catch (error) {
    logger.error(`❌ Error eliminando de localStorage clave "${key}":`, {
      error,
    });
  }
}

/**
 * Limpia todo el localStorage
 */
export function safeClear(): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.clear();
    }
  } catch (error) {
    logger.error("❌ Error limpiando localStorage:", { error });
  }
}
