// Typed IPC client for the template variables backend handlers.

export interface TemplateVariable {
  id: string;
  name: string;
  value: string;
}

function invoke<T>(channel: string, arg?: unknown): Promise<T> {
  return window.glazeAPI.glaze.ipc.invoke(channel, arg) as Promise<T>;
}

export const templateVariablesApi = {
  list(): Promise<TemplateVariable[]> {
    return invoke<TemplateVariable[]>("templateVariables:list");
  },

  create(name: string, value: string): Promise<TemplateVariable> {
    return invoke<TemplateVariable>("templateVariables:create", { name, value });
  },

  update(id: string, name: string, value: string): Promise<TemplateVariable> {
    return invoke<TemplateVariable>("templateVariables:update", { id, name, value });
  },

  delete(id: string): Promise<void> {
    return invoke<void>("templateVariables:delete", { id });
  },
};

/** Replaces every {{name}} occurrence in `content` with the matching variable's value. */
export function applyTemplateVariables(content: string, variables: Array<{ name: string; value: string }>): string {
  return variables.reduce((text, variable) => text.split(`{{${variable.name}}}`).join(variable.value), content);
}
