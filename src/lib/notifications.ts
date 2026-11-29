import { supabase } from "@/integrations/supabase/client";
import { logger } from "@/lib/logger";
import { RealtimeChannel } from "@supabase/supabase-js";
import { trackEvent } from "@/config/posthog.config";
import { oneSignalService } from "@/services/notifications/OneSignalService";
import type { Json } from "@/types/supabase-generated";

export interface CreateNotificationParams {
  userId: string;
  type:
    | "email"
    | "request"
    | "alert"
    | "system"
    | "match"
    | "like"
    | "message"
    | "achievement"
    | "event"
    | "reminder"
    | "security";
  title: string;
  message: string;
  actionUrl?: string;
  senderId?: string;
  senderName?: string;
  metadata?: Record<string, any>;
  priority?: "low" | "normal" | "high" | "urgent";
  scheduledFor?: string;
  expiresAt?: string;
  groupKey?: string;
}

type JsonRecord = { [key: string]: Json | undefined };

const getJsonRecord = (value: Json | null | undefined): JsonRecord =>
  value !== null &&
  value !== undefined &&
  typeof value === "object" &&
  !Array.isArray(value)
    ? value
    : {};

const getJsonString = (value: Json | undefined) =>
  typeof value === "string" ? value : undefined;

export function normalizeNotificationData<T extends { data?: Json | null }>(
  notification: T,
) {
  const payload = getJsonRecord(notification.data);
  return {
    ...notification,
    action_url: getJsonString(payload.action_url),
    sender_id: getJsonString(payload.sender_id),
    sender_name: getJsonString(payload.sender_name),
    priority: getJsonString(payload.priority),
    scheduled_for: getJsonString(payload.scheduled_for),
    expires_at: getJsonString(payload.expires_at),
    group_key: getJsonString(payload.group_key),
    metadata: payload.metadata,
  };
}

export interface NotificationPreferences {
  email_notifications: boolean;
  push_notifications: boolean;
  in_app_notifications: boolean;
  sms_notifications: boolean;
  notification_types: {
    matches: boolean;
    messages: boolean;
    likes: boolean;
    achievements: boolean;
    events: boolean;
    reminders: boolean;
    security: boolean;
  };
  quiet_hours_start: string;
  quiet_hours_end: string;
  timezone: string;
  frequency: "instant" | "hourly" | "daily" | "weekly";
  batch_notifications: boolean;
  sound_enabled: boolean;
  vibration_enabled: boolean;
}

export interface NotificationAnalytics {
  total_sent: number;
  total_read: number;
  total_clicked: number;
  read_rate: number;
  click_rate: number;
  engagement_score: number;
  last_activity: string;
}

export interface RealtimeNotificationHandler {
  onNewNotification: (notification: any) => void;
  onNotificationRead: (notificationId: string) => void;
  onNotificationDeleted: (notificationId: string) => void;
  onUnreadCountChange: (count: number) => void;
}

export class NotificationService {
  private static realtimeChannels: Map<string, RealtimeChannel> = new Map();
  private static notificationHandlers: Map<
    string,
    RealtimeNotificationHandler
  > = new Map();

  /**
   * Create a new notification for a user
   */
  static async createNotification(
    params: CreateNotificationParams,
  ): Promise<string | null> {
    try {
      if (!supabase) {
        logger.error("Supabase no está disponible");
        return null;
      }

      const notificationData = {
        user_id: params.userId,
        type: params.type,
        title: params.title,
        message: params.message,
        data: {
          action_url: params.actionUrl ?? null,
          sender_id: params.senderId ?? null,
          sender_name: params.senderName ?? null,
          metadata: params.metadata ?? null,
          priority: params.priority ?? "normal",
          scheduled_for: params.scheduledFor ?? null,
          expires_at: params.expiresAt ?? null,
          group_key: params.groupKey ?? null,
        },
        read: false,
        created_at: new Date().toISOString(),
      };

      const { data, error } = await supabase
        .from("notifications")
        .insert(notificationData)
        .select()
        .single();

      if (error) {
        logger.error("Error creating notification:", { error: error.message });
        return null;
      }

      // Enviar push notification vía OneSignal
      if (data?.id) {
        oneSignalService
          .sendNotification(params.userId, params.title, params.message)
          .catch((err: unknown) => {
            logger.warn("Error enviando push notification", {
              error: err instanceof Error ? err.message : String(err),
            });
          });
      }

      // Track event en PostHog
      trackEvent("notification_created", {
        type: params.type,
        priority: params.priority || "normal",
        userId: params.userId.substring(0, 8) + "***",
      });

      return data?.id ? String(data.id) : null;
    } catch (error) {
      logger.error("Error in createNotification:", {
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }

  /**
   * Notify user about a new match
   */
  static async notifyMatch(
    userId: string,
    matchedUserId: string,
    matchedUserName: string,
  ): Promise<void> {
    await this.createNotification({
      userId,
      type: "match",
      title: "¡Nuevo Match! 💕",
      message: `Tienes un nuevo match con ${matchedUserName}`,
      actionUrl: `/profile/${matchedUserId}`,
      senderId: matchedUserId,
      senderName: matchedUserName,
      metadata: { match_type: "mutual_like" },
    });

    // Track en PostHog
    trackEvent("match_notification", {
      userId: userId.substring(0, 8) + "***",
      matchedUserId: matchedUserId.substring(0, 8) + "***",
    });
  }

  /**
   * Notify user about a new like
   */
  static async notifyLike(
    userId: string,
    likerUserId: string,
    likerUserName: string,
  ): Promise<void> {
    await this.createNotification({
      userId,
      type: "like",
      title: "¡Alguien te dio Like! ❤️",
      message: `${likerUserName} mostró interés en tu perfil`,
      actionUrl: `/profile/${likerUserId}`,
      senderId: likerUserId,
      senderName: likerUserName,
      metadata: { like_type: "profile_like" },
    });
  }

  /**
   * Notify user about a new message
   */
  static async notifyMessage(
    userId: string,
    senderUserId: string,
    senderUserName: string,
    messagePreview: string,
  ): Promise<void> {
    await this.createNotification({
      userId,
      type: "message",
      title: `Nuevo mensaje de ${senderUserName}`,
      message: messagePreview,
      actionUrl: `/chat/${senderUserId}`,
      senderId: senderUserId,
      senderName: senderUserName,
      metadata: { message_preview: messagePreview },
    });

    // Track en PostHog
    trackEvent("message_notification", {
      userId: userId.substring(0, 8) + "***",
      senderUserId: senderUserId.substring(0, 8) + "***",
    });
  }

  /**
   * Notify user about an achievement
   *
   * Ronda 8 (punto 10): el actionUrl era "/achievements" y NO EXISTE
   * esa ruta (ni página) en el router: al tocar la notificación, el
   * `window.location.href` del centro de notificaciones hacía una
   * navegación completa a una ruta sin match y el catch-all mostraba
   * la página 404. Los logros viven en la pestaña "Logros" del
   * Dashboard (/dashboard), así que esa es la ruta correcta.
   */
  static async notifyAchievement(
    userId: string,
    achievementTitle: string,
    achievementDescription: string,
  ): Promise<void> {
    await this.createNotification({
      userId,
      type: "achievement",
      title: `¡Logro desbloqueado! 🏆`,
      message: `${achievementTitle}: ${achievementDescription}`,
      actionUrl: "/dashboard",
      metadata: { achievement_title: achievementTitle },
    });
  }

  /**
   * Notify user about email verification
   */
  static async notifyEmailVerification(
    userId: string,
    verificationUrl: string,
  ): Promise<void> {
    await this.createNotification({
      userId,
      type: "email",
      title: "Verifica tu email",
      message:
        "Por favor verifica tu dirección de email para completar tu registro",
      actionUrl: verificationUrl,
      metadata: { verification_type: "email" },
    });
  }

  /**
   * Notify user about a connection request
   *
   * Ronda 8 (punto 10): el actionUrl era "/connections" y NO EXISTE
   * esa ruta en el router (mismo 404 que /achievements, ver
   * notifyAchievement). Las solicitudes de conexión/amistad viven en
   * /requests, así que esa es la ruta correcta.
   */
  static async notifyConnectionRequest(
    userId: string,
    requesterUserId: string,
    requesterUserName: string,
  ): Promise<void> {
    await this.createNotification({
      userId,
      type: "request",
      title: "Nueva solicitud de conexión",
      message: `${requesterUserName} quiere conectarse contigo`,
      actionUrl: `/requests`,
      senderId: requesterUserId,
      senderName: requesterUserName,
      metadata: { request_type: "connection" },
    });
  }

  /**
   * Notify user about a system alert
   */
  static async notifySystemAlert(
    userId: string,
    alertTitle: string,
    alertMessage: string,
    actionUrl?: string,
  ): Promise<void> {
    const payload = {
      userId,
      type: "alert" as const,
      title: alertTitle,
      message: alertMessage,
      metadata: { alert_type: "system" },
      ...(actionUrl ? { actionUrl } : {}),
    };
    await this.createNotification(payload);
  }

  /**
   * Notify user about a system message
   */
  static async notifySystem(
    userId: string,
    title: string,
    message: string,
    actionUrl?: string,
  ): Promise<void> {
    const payload = {
      userId,
      type: "system" as const,
      title,
      message,
      metadata: { system_type: "general" },
      ...(actionUrl ? { actionUrl } : {}),
    };
    await this.createNotification(payload);
  }

  /**
   * Get user notification preferences
   */
  static async getUserPreferences(userId: string) {
    try {
      if (!supabase) {
        logger.error("Supabase no está disponible");
        return {
          email_notifications: true,
          push_notifications: true,
          in_app_notifications: true,
          notification_types: {
            matches: true,
            messages: true,
            likes: true,
            achievements: true,
          },
          quiet_hours_start: "22:00",
          quiet_hours_end: "08:00",
          timezone: "America/Mexico_City",
        };
      }

      const { data: _data, error } = await supabase
        .from("profiles")
        .select("notification_preferences")
        .eq("user_id", userId)
        .single();

      if (error) {
        logger.error("Error getting user preferences:", {
          error: error.message,
        });
        return {
          email_notifications: true,
          push_notifications: true,
          in_app_notifications: true,
          notification_types: {
            matches: true,
            messages: true,
            likes: true,
            achievements: true,
          },
          quiet_hours_start: "22:00",
          quiet_hours_end: "08:00",
          timezone: "America/Mexico_City",
        };
      }

      return {
        email_notifications: true,
        push_notifications: true,
        in_app_notifications: true,
        notification_types: {
          matches: true,
          messages: true,
          likes: true,
          achievements: true,
        },
        quiet_hours_start: "22:00",
        quiet_hours_end: "08:00",
        timezone: "America/Mexico_City",
      };
    } catch (error) {
      logger.error("Error in getUserPreferences:", {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        email_notifications: true,
        push_notifications: true,
        in_app_notifications: true,
        notification_types: {
          matches: true,
          messages: true,
          likes: true,
          achievements: true,
        },
        quiet_hours_start: "22:00",
        quiet_hours_end: "08:00",
        timezone: "America/Mexico_City",
      };
    }
  }

  /**
   * Update user notification preferences
   */
  static async updateUserPreferences(
    userId: string,
    _preferences: Partial<{
      email_notifications: boolean;
      push_notifications: boolean;
      in_app_notifications: boolean;
      notification_types: Record<string, boolean>;
      quiet_hours_start: string;
      quiet_hours_end: string;
      timezone: string;
    }>,
  ) {
    try {
      if (!supabase) {
        logger.error("Supabase no está disponible");
        return false;
      }

      const { error } = await supabase
        .from("profiles")
        .update({
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", userId);

      if (error) {
        logger.error("Error updating user preferences:", {
          error: error.message,
        });
        return false;
      }

      return true;
    } catch (error) {
      logger.error("Error in updateUserPreferences:", {
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }

  /**
   * Mark notification as read
   */
  static async markAsRead(
    notificationId: string,
    userId: string,
  ): Promise<boolean> {
    try {
      if (!supabase) {
        logger.error("Supabase no está disponible");
        return false;
      }

      const { error } = await supabase
        .from("notifications")
        .update({
          read: true,
          read_at: new Date().toISOString(),
        })
        .eq("id", Number(notificationId))
        .eq("user_id", userId);

      if (error) {
        logger.error("Error marking notification as read:", {
          error: error.message,
        });
        return false;
      }

      return true;
    } catch (error) {
      logger.error("Error in markAsRead:", {
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }

  /**
   * Mark all notifications as read for a user
   */
  static async markAllAsRead(userId: string): Promise<boolean> {
    try {
      if (!supabase) {
        logger.error("Supabase no está disponible");
        return false;
      }

      const { error } = await supabase
        .from("notifications")
        .update({
          read: true,
          read_at: new Date().toISOString(),
        })
        .eq("user_id", userId)
        .eq("read", false);

      if (error) {
        logger.error("Error marking all notifications as read:", {
          error: error.message,
        });
        return false;
      }

      return true;
    } catch (error) {
      logger.error("Error in markAllAsRead:", {
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }

  /**
   * Delete a notification
   */
  static async deleteNotification(notificationId: string): Promise<boolean> {
    try {
      if (!supabase) {
        logger.error("Supabase no está disponible");
        return false;
      }

      const { error } = await supabase
        .from("notifications")
        .delete()
        .eq("id", Number(notificationId));

      if (error) {
        logger.error("Error deleting notification:", { error: error.message });
        return false;
      }

      return true;
    } catch (error) {
      logger.error("Error in deleteNotification:", {
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }

  /**
   * Get user notifications
   */
  static async getUserNotifications(
    userId: string,
    limit: number = 50,
    offset: number = 0,
  ) {
    try {
      if (!supabase) {
        logger.error("Supabase no está disponible");
        return { notifications: [], total: 0 };
      }

      const { data, error } = await supabase
        .from("notifications")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .range(offset, offset + limit - 1);

      if (error) {
        // Silenciar errores de API key inválido para evitar spam en consola
        if (!error.message.includes("Invalid API key")) {
          logger.error("Error getting user notifications:", {
            error: error.message,
          });
        }
        return { notifications: [], total: 0 };
      }

      return {
        notifications: (data || []).map(normalizeNotificationData),
        total: (data || []).length,
      };
    } catch (error) {
      logger.error("Error in getUserNotifications:", {
        error: error instanceof Error ? error.message : String(error),
      });
      return { notifications: [], total: 0 };
    }
  }

  /**
   * Get unread notification count
   */
  static async getUnreadCount(userId: string): Promise<number> {
    try {
      if (!supabase) {
        logger.error("Supabase no está disponible");
        return 0;
      }

      const { count, error } = await supabase
        .from("notifications")
        .select("*", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("read", false);

      if (error) {
        // Silenciar errores de API key inválido para evitar spam en consola
        if (
          !error.message.includes("Invalid API key") &&
          error.message.trim() !== ""
        ) {
          logger.error("Error getting unread count:", { error: error.message });
        }
        return 0;
      }

      return count || 0;
    } catch (error) {
      logger.error("Error in getUnreadCount:", {
        error: error instanceof Error ? error.message : String(error),
      });
      return 0;
    }
  }

  /**
   * Subscribe to realtime notifications for a user
   */
  static subscribeToNotifications(
    userId: string,
    handler: RealtimeNotificationHandler,
  ): RealtimeChannel | null {
    try {
      if (!supabase) {
        logger.error("Supabase no está disponible");
        return null;
      }

      // Cancel existing subscription if any
      this.unsubscribeFromNotifications(userId);

      const channel = supabase
        .channel(`notifications:${userId}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "notifications",
            filter: `user_id=eq.${userId}`,
          },
          (payload) => {
            logger.info("🔔 Nueva notificación recibida:", {
              notification: payload.new,
            });
            handler.onNewNotification(normalizeNotificationData(payload.new));
            this.updateUnreadCount(userId, handler);
          },
        )
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "notifications",
            filter: `user_id=eq.${userId}`,
          },
          (payload) => {
            if (payload.new.read && !payload.old.read) {
              logger.info("📖 Notificación marcada como leída:", {
                notificationId: payload.new.id,
              });
              handler.onNotificationRead(payload.new.id);
              this.updateUnreadCount(userId, handler);
            }
          },
        )
        .on(
          "postgres_changes",
          {
            event: "DELETE",
            schema: "public",
            table: "notifications",
            filter: `user_id=eq.${userId}`,
          },
          (payload) => {
            logger.info("🗑️ Notificación eliminada:", {
              notificationId: payload.old.id,
            });
            handler.onNotificationDeleted(payload.old.id);
            this.updateUnreadCount(userId, handler);
          },
        )
        .subscribe();

      this.realtimeChannels.set(userId, channel);
      this.notificationHandlers.set(userId, handler);

      logger.info("✅ Suscripción a notificaciones activada", { userId });
      return channel;
    } catch (error) {
      logger.error("Error subscribing to notifications:", {
        error: String(error),
      });
      return null;
    }
  }

  /**
   * Unsubscribe from realtime notifications
   */
  static unsubscribeFromNotifications(userId: string): void {
    const channel = this.realtimeChannels.get(userId);
    if (channel && supabase) {
      try {
        supabase.removeChannel(channel);
        this.realtimeChannels.delete(userId);
        this.notificationHandlers.delete(userId);
        logger.info("❌ Suscripción a notificaciones cancelada", { userId });
      } catch (error) {
        logger.error("Error al cancelar suscripción:", { error, userId });
      }
    }
  }

  /**
   * Update unread count and notify handler
   */
  private static async updateUnreadCount(
    userId: string,
    handler: RealtimeNotificationHandler,
  ): Promise<void> {
    try {
      const count = await this.getUnreadCount(userId);
      handler.onUnreadCountChange(count);
    } catch (error) {
      logger.error("Error updating unread count:", { error: String(error) });
    }
  }

  /**
   * Send push notification using Service Worker
   */
  static async sendPushNotification(notification: any): Promise<boolean> {
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        logger.info("Push notifications not supported");
        return false;
      }

      const registration = await navigator.serviceWorker.ready;

      await registration.showNotification(notification.title, {
        body: notification.message,
        icon: "/icon-192x192.png",
        badge: "/badge-72x72.png",
        tag: notification.id,
        data: {
          url:
            notification.action_url ||
            getJsonString(getJsonRecord(notification.data).action_url),
          notificationId: notification.id,
        },
        // actions: [
        //   {
        //     action: 'view',
        //     title: 'Ver',
        //     icon: '/icons/view.png'
        //   },
        //   {
        //     action: 'dismiss',
        //     title: 'Descartar',
        //     icon: '/icons/dismiss.png'
        //   }
        // ],
        requireInteraction:
          (notification.priority ||
            getJsonString(getJsonRecord(notification.data).priority)) ===
          "urgent",
        silent:
          (notification.priority ||
            getJsonString(getJsonRecord(notification.data).priority)) === "low",
      });

      logger.info("📱 Push notification sent:", {
        notificationId: notification.id,
      });
      return true;
    } catch (error) {
      logger.error("Error sending push notification:", {
        error: String(error),
      });
      return false;
    }
  }

  /**
   * Group similar notifications together
   */
  static async groupNotifications(
    userId: string,
    groupKey: string,
    limit: number = 5,
  ): Promise<any[]> {
    try {
      if (!supabase) {
        logger.error("Supabase no está disponible");
        return [];
      }

      const { data, error } = await supabase
        .from("notifications")
        .select("*")
        .eq("user_id", userId)
        .contains("data", { group_key: groupKey })
        .eq("read", false)
        .order("created_at", { ascending: false })
        .limit(limit);

      if (error) {
        logger.error("Error grouping notifications:", { error: error.message });
        return [];
      }

      return data || [];
    } catch (error) {
      logger.error("Error in groupNotifications:", { error: String(error) });
      return [];
    }
  }

  /**
   * Create grouped notification
   */
  static async createGroupedNotification(
    userId: string,
    groupKey: string,
    notifications: CreateNotificationParams[],
  ): Promise<string | null> {
    try {
      // Check if there are existing notifications in this group
      const existingGroup = await this.groupNotifications(userId, groupKey, 1);

      if (existingGroup.length > 0) {
        // Update existing grouped notification
        const existingNotification = existingGroup[0];
        const existingData = getJsonRecord(existingNotification.data);
        const existingMetadata = getJsonRecord(existingData.metadata);
        const existingCount =
          typeof existingMetadata.count === "number"
            ? existingMetadata.count
            : 1;
        const updatedCount = existingCount + notifications.length;

        if (!supabase) {
          logger.error("Supabase no está disponible");
          return null;
        }

        const { error } = await supabase
          .from("notifications")
          .update({
            message: `${updatedCount} nuevas notificaciones`,
            data: {
              ...existingData,
              metadata: {
                ...existingMetadata,
                count: updatedCount,
                latest_notifications: notifications.map((n) => ({
                  type: n.type,
                  title: n.title,
                  sender: n.senderName ?? null,
                })),
              },
            },
          })
          .eq("id", existingNotification.id);

        if (error) {
          logger.error("Error updating grouped notification:", {
            error: error.message,
          });
          return null;
        }

        return existingNotification.id;
      } else {
        // Create new grouped notification
        const groupedNotification: CreateNotificationParams = {
          userId,
          type: "system",
          title: `${notifications.length} nuevas notificaciones`,
          message: `${notifications.length} nuevas notificaciones`,
          groupKey,
          priority: "normal",
          metadata: {
            count: notifications.length,
            latest_notifications: notifications.map((n) => ({
              type: n.type,
              title: n.title,
              sender: n.senderName,
            })),
          },
        };

        return await this.createNotification(groupedNotification);
      }
    } catch (error) {
      logger.error("Error creating grouped notification:", {
        error: String(error),
      });
      return null;
    }
  }

  /**
   * Schedule notification for later delivery
   */
  static async scheduleNotification(
    params: CreateNotificationParams,
    scheduledFor: string,
  ): Promise<string | null> {
    try {
      const scheduledParams = {
        ...params,
        scheduledFor,
        priority: params.priority || "normal",
      };

      return await this.createNotification(scheduledParams);
    } catch (error) {
      logger.error("Error scheduling notification:", { error: String(error) });
      return null;
    }
  }

  /**
   * Process scheduled notifications
   */
  static async processScheduledNotifications(): Promise<void> {
    try {
      if (!supabase) {
        logger.error("Supabase no está disponible");
        return;
      }

      const now = new Date().toISOString();

      const { data, error } = await supabase
        .from("notifications")
        .select("*")
        .eq("read", false)
        .filter("data->>scheduled_for", "not.is", "null")
        .filter("data->>scheduled_for", "lte", now);

      if (error) {
        logger.error("Error processing scheduled notifications:", {
          error: error.message,
        });
        return;
      }

      for (const notification of data || []) {
        // Send the notification
        await this.sendPushNotification(notification);

        // Mark as processed
        if (supabase) {
          await supabase
            .from("notifications")
            .update({
              read: true,
            })
            .eq("id", notification.id);
        }
      }

      logger.info("⏰ Procesadas notificaciones programadas:", {
        count: (data || []).length,
      });
    } catch (error) {
      logger.error("Error in processScheduledNotifications:", {
        error: String(error),
      });
    }
  }

  /**
   * Get notification analytics for a user
   */
  static async getNotificationAnalytics(
    userId: string,
  ): Promise<NotificationAnalytics> {
    try {
      if (!supabase) {
        logger.error("Supabase no está disponible");
        return {
          total_sent: 0,
          total_read: 0,
          total_clicked: 0,
          read_rate: 0,
          click_rate: 0,
          engagement_score: 0,
          last_activity: new Date().toISOString(),
        };
      }

      const { data, error } = await supabase
        .from("notifications")
        .select("*")
        .eq("user_id", userId);

      if (error) {
        logger.error("Error getting notification analytics:", {
          error: error.message,
        });
        return {
          total_sent: 0,
          total_read: 0,
          total_clicked: 0,
          read_rate: 0,
          click_rate: 0,
          engagement_score: 0,
          last_activity: new Date().toISOString(),
        };
      }

      const notifications = data || [];
      const totalSent = notifications.length;
      const totalRead = notifications.filter((n) => n.read).length;
      const totalClicked = notifications.filter((n) => {
        try {
          const notifData = n.data as any;
          return notifData?.clicked === true;
        } catch {
          return false;
        }
      }).length;
      const readRate = totalSent > 0 ? (totalRead / totalSent) * 100 : 0;
      const clickRate = totalSent > 0 ? (totalClicked / totalSent) * 100 : 0;
      const engagementScore = (readRate + clickRate) / 2;

      return {
        total_sent: totalSent,
        total_read: totalRead,
        total_clicked: totalClicked,
        read_rate: Math.round(readRate * 100) / 100,
        click_rate: Math.round(clickRate * 100) / 100,
        engagement_score: Math.round(engagementScore * 100) / 100,
        last_activity: notifications[0]?.created_at || new Date().toISOString(),
      };
    } catch (error) {
      logger.error("Error in getNotificationAnalytics:", {
        error: String(error),
      });
      return {
        total_sent: 0,
        total_read: 0,
        total_clicked: 0,
        read_rate: 0,
        click_rate: 0,
        engagement_score: 0,
        last_activity: new Date().toISOString(),
      };
    }
  }

  /**
   * Check if user is in quiet hours
   */
  static isInQuietHours(preferences: NotificationPreferences): boolean {
    try {
      const now = new Date();
      const timezone = preferences.timezone || "America/Mexico_City";

      // Convert to user's timezone
      const userTime = new Date(
        now.toLocaleString("en-US", { timeZone: timezone }),
      );
      const currentTime = userTime.getHours() * 60 + userTime.getMinutes();

      const quietStart = this.timeToMinutes(preferences.quiet_hours_start);
      const quietEnd = this.timeToMinutes(preferences.quiet_hours_end);

      if (quietStart <= quietEnd) {
        return currentTime >= quietStart && currentTime <= quietEnd;
      } else {
        // Quiet hours span midnight
        return currentTime >= quietStart || currentTime <= quietEnd;
      }
    } catch (error) {
      logger.error("Error checking quiet hours:", { error: String(error) });
      return false;
    }
  }

  /**
   * Convert time string to minutes
   */
  private static timeToMinutes(timeString: string): number {
    const parts = timeString.split(":");
    const hours = Number(parts[0]);
    const minutes = Number(parts[1]);

    const safeHours = Number.isFinite(hours) ? hours : 0;
    const safeMinutes = Number.isFinite(minutes) ? minutes : 0;

    return safeHours * 60 + safeMinutes;
  }

  /**
   * Clean up expired notifications
   */
  static async cleanupExpiredNotifications(): Promise<void> {
    try {
      if (!supabase) {
        logger.error("Supabase no está disponible");
        return;
      }

      const now = new Date().toISOString();

      const { error } = await supabase
        .from("notifications")
        .delete()
        .filter("data->>expires_at", "not.is", "null")
        .filter("data->>expires_at", "lte", now);

      if (error) {
        logger.error("Error cleaning up expired notifications:", {
          error: error.message,
        });
      } else {
        logger.info("🧹 Notificaciones expiradas eliminadas");
      }
    } catch (error) {
      logger.error("Error in cleanupExpiredNotifications:", {
        error: String(error),
      });
    }
  }
}

/**
 * Ronda 21 (stream C) — fuente compartida de las 2 notificaciones demo.
 *
 * Antes las 2 demo vivían SOLO dentro de `NotificationBell`
 * (`loadDemoNotifications`, estado local): la campana marcaba
 * `unreadCount = 2` mientras `/notifications` era una página estática
 * vacía que nunca leía esa lista. Ahora ambas superficies leen de
 * aquí (mismo contenido, sin inventar notificaciones nuevas).
 *
 * La lectura/ borrado se persiste en localStorage
 * (`cc_demo_notifications_state`): marcar una demo como leída en la
 * página baja el distintivo de la campana (y viceversa). Cada cambio
 * emite `DEMO_NOTIFICATIONS_CHANGED_EVENT` para que la otra
 * superficie montada se refresque sin recargar.
 */
export interface DemoNotification {
  id: string;
  type: string;
  title: string;
  message: string;
  read: boolean;
  created_at: string | null;
  sender_name?: string;
}

export const DEMO_NOTIFICATIONS_CHANGED_EVENT = "cc:demo-notifications-changed";

const DEMO_NOTIFICATIONS_STATE_KEY = "cc_demo_notifications_state";

interface DemoNotificationState {
  readIds: string[];
  deletedIds: string[];
  /**
   * Ronda 38 (stream A, P-44) — notificaciones demo CREADAS por la
   * app, no semillas: hasta esta ronda la lista demo era SOLO las 2
   * semillas estáticas y NO existía ninguna función para crear una,
   * así que ninguna acción demo (tampoco `sendPhotoAccessRequest`)
   * podía hacer incrementar la campana: el dirigido r37 vio base 2
   * y 2 tras 6 solicitudes. Las creadas se persisten en el mismo
   * estado (`cc_demo_notifications_state`) y se listan junto a las
   * semillas; `readIds`/`deletedIds` ya trabajan por id, así que
   * marcar/borrar una creada funciona sin más cambios.
   */
  created: DemoNotification[];
}

const DEMO_NOTIFICATION_SEEDS: Array<{
  id: string;
  type: string;
  title: string;
  message: string;
  sender_name: string;
  /** ms restados a `Date.now()` para `created_at`. */
  ageMs: number;
}> = [
  {
    id: "demo-1",
    type: "request",
    title: "Nueva solicitud de conexión",
    message: "Anabella & Julio quieren conectar contigo",
    sender_name: "Anabella & Julio",
    ageMs: 0,
  },
  {
    id: "demo-2",
    type: "email",
    title: "Nuevo mensaje",
    message: "Tienes un mensaje nuevo de Carmen & Roberto",
    sender_name: "Carmen & Roberto",
    ageMs: 3600000,
  },
];

function readDemoNotificationState(): DemoNotificationState {
  const empty: DemoNotificationState = {
    readIds: [],
    deletedIds: [],
    created: [],
  };
  try {
    if (typeof window === "undefined") return empty;
    const raw = window.localStorage.getItem(DEMO_NOTIFICATIONS_STATE_KEY);
    if (!raw) return empty;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return empty;
    const { readIds, deletedIds, created } =
      parsed as Partial<DemoNotificationState>;
    return {
      readIds: Array.isArray(readIds)
        ? readIds.filter((v): v is string => typeof v === "string")
        : [],
      deletedIds: Array.isArray(deletedIds)
        ? deletedIds.filter((v): v is string => typeof v === "string")
        : [],
      // Estado viejo (sin `created`, anterior a r38): lista vacía.
      created: Array.isArray(created)
        ? created.filter(
            (n): n is DemoNotification =>
              !!n &&
              typeof n === "object" &&
              typeof (n as DemoNotification).id === "string",
          )
        : [],
    };
  } catch {
    return empty;
  }
}

function writeDemoNotificationState(state: DemoNotificationState): void {
  try {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(
      DEMO_NOTIFICATIONS_STATE_KEY,
      JSON.stringify(state),
    );
    window.dispatchEvent(new Event(DEMO_NOTIFICATIONS_CHANGED_EVENT));
  } catch {
    // Sin almacenamiento: la lista sigue sirviendo en memoria.
  }
}

export function getDemoNotifications(): DemoNotification[] {
  const state = readDemoNotificationState();
  const seeds = DEMO_NOTIFICATION_SEEDS.filter(
    (seed) => !state.deletedIds.includes(seed.id),
  ).map((seed) => ({
    id: seed.id,
    type: seed.type,
    title: seed.title,
    message: seed.message,
    read: state.readIds.includes(seed.id),
    created_at: new Date(Date.now() - seed.ageMs).toISOString(),
    sender_name: seed.sender_name,
  }));
  // Ronda 38 (stream A, P-44): las creadas, las más recientes
  // primero, sin las borradas; su `read` vive en `readIds` como el
  // de las semillas.
  const created = state.created
    .filter((n) => !state.deletedIds.includes(n.id))
    .map((n) => ({ ...n, read: state.readIds.includes(n.id) }));
  return [...created, ...seeds];
}

/**
 * Ronda 38 (stream A, P-44) — crear una notificación demo.
 *
 * Primera vía de creación demo que existe en la app: hasta esta
 * ronda `getDemoNotifications()` solo devolvía las 2 semillas y
 * ninguna acción podía incrementar la campana. La crea `sendPhotoAccessRequest`
 * (camino demo) al guardar la solicitud, así que la campana
 * incrementa y el panel lista el envío. El `id` lleva sufijo
 * aleatorio: dos envíos en el mismo milisegundo no deben colisionar.
 * Devuelve la notificación creada. No lanza: sin almacenamiento la
 * notificación solo vive en memoria y la solicitud ya quedó guardada.
 */
export function addDemoNotification(input: {
  type: string;
  title: string;
  message: string;
  sender_name?: string;
}): DemoNotification {
  const created: DemoNotification = {
    id: `demo-created-${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`,
    type: input.type,
    title: input.title,
    message: input.message,
    read: false,
    created_at: new Date().toISOString(),
    // Sin remitente no se escribe la llave (exactOptionalPropertyTypes:
    // `sender_name: undefined` explícito no compila).
    ...(input.sender_name ? { sender_name: input.sender_name } : {}),
  };
  try {
    const state = readDemoNotificationState();
    state.created = [created, ...state.created];
    writeDemoNotificationState(state);
  } catch {
    // Sin almacenamiento: la lista sigue sirviendo en memoria.
  }
  return created;
}

export function getDemoUnreadCount(): number {
  return getDemoNotifications().filter((n) => !n.read).length;
}

export function markDemoNotificationAsRead(id: string): void {
  const state = readDemoNotificationState();
  if (!state.readIds.includes(id)) {
    state.readIds.push(id);
    writeDemoNotificationState(state);
  }
}

export function markAllDemoNotificationsAsRead(): void {
  const state = readDemoNotificationState();
  // Ronda 38 (stream A, P-44): también las creadas, no solo las
  // semillas (antes de las creadas, solo había semillas que marcar).
  state.readIds = [
    ...DEMO_NOTIFICATION_SEEDS.map((seed) => seed.id),
    ...state.created.map((n) => n.id),
  ];
  writeDemoNotificationState(state);
}

export function deleteDemoNotification(id: string): void {
  const state = readDemoNotificationState();
  if (!state.deletedIds.includes(id)) {
    state.deletedIds.push(id);
    writeDemoNotificationState(state);
  }
}

export default NotificationService;
