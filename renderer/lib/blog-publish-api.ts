// Typed IPC client for the blog publish backend handlers.

export interface BlogPublishStatus {
  folderPath: string | null;
}

function invoke<T>(channel: string, arg?: unknown): Promise<T> {
  return window.glazeAPI.glaze.ipc.invoke(channel, arg) as Promise<T>;
}

export const blogPublishApi = {
  getStatus(): Promise<BlogPublishStatus> {
    return invoke<BlogPublishStatus>("blogPublish:getStatus");
  },

  setFolder(folderPath: string): Promise<BlogPublishStatus> {
    return invoke<BlogPublishStatus>("blogPublish:setFolder", { folderPath });
  },

  publish(postId: string): Promise<{ filePath: string; publishedAt: number; lastPublishedAt: number }> {
    return invoke<{ filePath: string; publishedAt: number; lastPublishedAt: number }>("blogPublish:publish", {
      postId,
    });
  },

  openFolder(): Promise<void> {
    return invoke<void>("blogPublish:openFolder");
  },

  openFolderInTerminal(): Promise<void> {
    return invoke<void>("blogPublish:openFolderInTerminal");
  },

  revealFile(postId: string): Promise<void> {
    return invoke<void>("blogPublish:revealFile", { postId });
  },

  /** Native "choose folder" dialog. Returns null if cancelled. */
  async pickFolder(title: string): Promise<string | null> {
    const result = await window.glazeAPI.dialog.showOpenDialog({
      title,
      properties: ["openDirectory", "createDirectory"],
    });
    return result.canceled || result.filePaths.length === 0 ? null : result.filePaths[0];
  },
};
