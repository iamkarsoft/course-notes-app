import React from "react";

interface RoadmapImportContextValue {
  open: boolean;
  setOpen: (open: boolean) => void;
}

const RoadmapImportContext = React.createContext<RoadmapImportContextValue | null>(null);

export function RoadmapImportProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = React.useState(false);
  return <RoadmapImportContext.Provider value={{ open, setOpen }}>{children}</RoadmapImportContext.Provider>;
}

/** Lives on `RootView` (outside the per-route `Outlet`) so the roadmap import dialog
 * survives sidebar remounts during navigation, mirroring the learning-plan import. */
export function useRoadmapImport(): RoadmapImportContextValue {
  const ctx = React.useContext(RoadmapImportContext);
  if (!ctx) throw new Error("useRoadmapImport must be used within RoadmapImportProvider");
  return ctx;
}
