// Typed IPC client for the calendar access backend handlers.

export type CalendarAuthorizationStatus =
  | "not-determined"
  | "denied"
  | "restricted"
  | "write-only"
  | "full-access"
  | "unknown";

function invoke<T>(channel: string, arg?: unknown): Promise<T> {
  return window.glazeAPI.glaze.ipc.invoke(channel, arg) as Promise<T>;
}

export const calendarAccessApi = {
  /** Current Calendar authorization status, without prompting. */
  getStatus(): Promise<CalendarAuthorizationStatus> {
    return invoke<CalendarAuthorizationStatus>("calendarAccess:getStatus");
  },

  /** Prompts for full (read + write) Calendar access. */
  requestAccess(): Promise<CalendarAuthorizationStatus> {
    return invoke<CalendarAuthorizationStatus>("calendarAccess:requestAccess");
  },

  /** Opens System Settings → Privacy & Security → Calendars. */
  openPrivacySettings(): Promise<void> {
    return invoke<void>("calendarAccess:openPrivacySettings");
  },
};
