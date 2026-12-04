// Typed IPC client for the GitHub backup backend handlers.

export interface GitHubOwner {
  login: string;
  type: "user" | "org";
}

export interface GitHubBackupStatus {
  connected: boolean;
  viewerLogin: string | null;
  owner: string | null;
  repo: string | null;
  lastBackupAt: number | null;
  lastBackupUrl: string | null;
}

function invoke<T>(channel: string, arg?: unknown): Promise<T> {
  return window.glazeAPI.glaze.ipc.invoke(channel, arg) as Promise<T>;
}

export const githubBackupApi = {
  getStatus(): Promise<GitHubBackupStatus> {
    return invoke<GitHubBackupStatus>("githubBackup:getStatus");
  },

  /** Opens GitHub sign-in in the browser and resolves once the app is authorized. */
  connect(): Promise<GitHubBackupStatus> {
    return invoke<GitHubBackupStatus>("githubBackup:connect");
  },

  disconnect(): Promise<GitHubBackupStatus> {
    return invoke<GitHubBackupStatus>("githubBackup:disconnect");
  },

  /** The signed-in account plus every organization it belongs to. */
  listOwners(): Promise<GitHubOwner[]> {
    return invoke<GitHubOwner[]>("githubBackup:listOwners");
  },

  listRepos(owner: string): Promise<string[]> {
    return invoke<string[]>("githubBackup:listRepos", owner);
  },

  setTarget(owner: string, repo: string | null): Promise<GitHubBackupStatus> {
    return invoke<GitHubBackupStatus>("githubBackup:setTarget", { owner, repo });
  },

  /** Creates the repo (private) if needed and commits the current data as `course-notes-backup.json`. */
  backUpNow(owner: string, repo: string): Promise<GitHubBackupStatus> {
    return invoke<GitHubBackupStatus>("githubBackup:backUpNow", { owner, repo });
  },
};
