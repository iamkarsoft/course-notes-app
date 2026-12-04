/**
 * Exposes `window.glazeAPI`, the bridge the Glaze app's renderer and the Glaze UI
 * library expect, on top of Electron's ipcRenderer. Only the parts this app uses
 * are wired; handlers answer with an envelope so errors arrive with their own message.
 */
import { contextBridge, ipcRenderer, webUtils } from "electron";

type Reply = { ok: true; value: unknown } | { ok: false; error: string };

async function invoke<T = unknown>(channel: string, ...args: unknown[]): Promise<T> {
  const reply = (await ipcRenderer.invoke(channel, ...args)) as Reply;
  if (!reply || typeof reply !== "object" || !("ok" in reply)) return reply as T;
  if (!reply.ok) throw new Error(reply.error);
  return reply.value as T;
}

type NotificationListener = (params: unknown) => void;
const listeners = new Map<string, Set<NotificationListener>>();
ipcRenderer.on("glaze:notification", (_event, channel: string, params: unknown) => {
  for (const fn of listeners.get(channel) ?? []) {
    try {
      fn(params);
    } catch (error) {
      console.error(error);
    }
  }
});
function onNotification(channel: string, fn: NotificationListener) {
  if (!listeners.has(channel)) listeners.set(channel, new Set());
  listeners.get(channel)!.add(fn);
  return () => {
    listeners.get(channel)?.delete(fn);
  };
}

const glazeAPI = {
  dialog: {
    showOpenDialog: (options?: unknown) => invoke("dialog:showOpenDialog", options),
    showSaveDialog: (options?: unknown) => invoke("dialog:showSaveDialog", options),
    showMessageBox: (options: unknown) => invoke("dialog:showMessageBox", options),
    showErrorBox: (title: string, content: string) => invoke("dialog:showErrorBox", title, content),
    showDatePicker: (options: unknown) => invoke("dialog:showDatePicker", options),
  },
  shell: {
    beep: () => void invoke("shell:beep").catch(() => {}),
    beepAsync: () => invoke("shell:beep"),
    openExternal: async (url: string) => {
      const opened = await invoke<boolean>("shell:openExternalWithResult", url);
      if (!opened) throw new Error("Failed to open URL");
    },
  },
  webUtils: {
    getPathForFile: (file: File) => webUtils.getPathForFile(file),
  },
  nativeTheme: {
    getInfo: () => invoke("nativeTheme:getInfo"),
    setThemeSource: (source: "system" | "light" | "dark") => invoke<boolean>("nativeTheme:setThemeSource", source),
    getShouldUseDarkColors: () => invoke<boolean>("nativeTheme:getShouldUseDarkColors"),
    getThemeSource: () => invoke("nativeTheme:getThemeSource"),
  },
  systemPreferences: {
    getPreferredScrollerStyle: () => invoke("systemPreferences:getPreferredScrollerStyle"),
    subscribeLocalNotification: async () => 0,
    unsubscribeLocalNotification: async () => undefined,
    getMediaAccessStatus: (type: string) => invoke("systemPreferences:getMediaAccessStatus", type),
    getAuthorizationStatus: (type: string) => invoke("systemPreferences:getAuthorizationStatus", type),
  },
  Menu: {
    popup: (options: unknown) => invoke("Menu:popup", options),
    setApplicationMenu: (template: unknown) => invoke("Menu:setApplicationMenu", template),
  },
  glaze: {
    ipc: {
      invoke,
      send: (channel: string, ...args: unknown[]) => ipcRenderer.send(channel, ...args),
      on: (channel: string, fn: (event: { channel?: string; ports: MessagePort[] }, ...args: unknown[]) => void) => {
        const listener = (_e: unknown, ...args: unknown[]) => fn({ channel, ports: [] }, ...args);
        ipcRenderer.on(channel, listener);
        return () => void ipcRenderer.removeListener(channel, listener);
      },
      once: (channel: string, fn: (event: { channel?: string; ports: MessagePort[] }, ...args: unknown[]) => void) => {
        const listener = (_e: unknown, ...args: unknown[]) => fn({ channel, ports: [] }, ...args);
        ipcRenderer.once(channel, listener);
        return () => void ipcRenderer.removeListener(channel, listener);
      },
      onNotification,
      isConnected: () => true,
      waitForReady: async () => undefined,
      disconnect: () => undefined,
    },
  },
};

contextBridge.exposeInMainWorld("glazeAPI", glazeAPI);

// The Glaze UI library styles some controls by macOS version, as the Glaze host does.
const darwin = Number(process.getSystemVersion?.().split(".")[0] ?? 0);
window.addEventListener("DOMContentLoaded", () => {
  const root = document.documentElement;
  root.classList.add("electron");
  if (darwin >= 26) root.classList.add("is-tahoe-plus");
  if (darwin >= 27) root.classList.add("is-macos-27-plus");
});

export type GlazeAPI = typeof glazeAPI;
