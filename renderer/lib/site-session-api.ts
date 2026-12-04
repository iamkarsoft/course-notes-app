// Typed IPC client for signing in to course sites used by imports.

function invoke<T>(channel: string, arg?: unknown): Promise<T> {
  return window.glazeAPI.glaze.ipc.invoke(channel, arg) as Promise<T>;
}

export const siteSessionApi = {
  /**
   * Opens the site in a window where the user can sign in. Resolves when they close it; imports
   * from that site then read pages as the signed-in user.
   */
  signIn(url: string): Promise<void> {
    return invoke<void>("siteSession:signIn", url);
  },

  /** Signs out of every course site the app's imports were signed in to. */
  signOutAll(): Promise<void> {
    return invoke<void>("siteSession:signOutAll");
  },
};
