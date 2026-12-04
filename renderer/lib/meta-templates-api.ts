// Typed IPC client for the meta templates backend handlers.

export interface MetaTemplate {
  id: string;
  name: string;
  content: string;
}

function invoke<T>(channel: string, arg?: unknown): Promise<T> {
  return window.glazeAPI.glaze.ipc.invoke(channel, arg) as Promise<T>;
}

export const metaTemplatesApi = {
  list(): Promise<MetaTemplate[]> {
    return invoke<MetaTemplate[]>("metaTemplates:list");
  },

  create(name: string, content: string): Promise<MetaTemplate> {
    return invoke<MetaTemplate>("metaTemplates:create", { name, content });
  },

  update(id: string, name: string, content: string): Promise<MetaTemplate> {
    return invoke<MetaTemplate>("metaTemplates:update", { id, name, content });
  },

  delete(id: string): Promise<void> {
    return invoke<void>("metaTemplates:delete", { id });
  },
};
