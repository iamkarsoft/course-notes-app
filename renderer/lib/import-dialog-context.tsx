import React from "react";

interface ImportDialogContextValue {
  open: boolean;
  setOpen: (open: boolean) => void;
}

const ImportDialogContext = React.createContext<ImportDialogContextValue | null>(null);

export function ImportDialogProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = React.useState(false);
  return <ImportDialogContext.Provider value={{ open, setOpen }}>{children}</ImportDialogContext.Provider>;
}

/** Lives on `RootView` (outside the per-route `Outlet`) so the import dialog survives
 * topic/lesson navigation instead of being unmounted along with `TopicsSidebar`. */
export function useImportDialog(): ImportDialogContextValue {
  const ctx = React.useContext(ImportDialogContext);
  if (!ctx) throw new Error("useImportDialog must be used within ImportDialogProvider");
  return ctx;
}
