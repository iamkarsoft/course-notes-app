/**
 * Calendar access IPC handlers
 *
 * Lets the Settings window show/request the app's Calendar permission
 * explicitly, instead of only prompting the first time "Plan from Calendar"
 * runs. Channels namespaced `calendarAccess:*`.
 */

import { calendar, shell, logger, type CalendarAuthorizationStatus } from "@glaze/core/backend";
import { ipcMain } from "@glaze/core/backend";

export function registerCalendarAccessHandlers(): void {
  ipcMain.handle("calendarAccess:getStatus", async (): Promise<CalendarAuthorizationStatus> => {
    return calendar.status();
  });

  ipcMain.handle("calendarAccess:requestAccess", async (): Promise<CalendarAuthorizationStatus> => {
    const status = await calendar.requestAccess("full");
    logger.info("calendar-access", "Requested calendar access", { status });
    return status;
  });

  ipcMain.handle("calendarAccess:openPrivacySettings", async (): Promise<void> => {
    await shell.openExternal("x-apple.systempreferences:com.apple.preference.security?Privacy_Calendars");
  });

  logger.info("handlers", "✓ Calendar access handlers registered");
}
