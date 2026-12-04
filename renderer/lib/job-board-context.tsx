import React from "react";

interface JobBoardContextValue {
  open: boolean;
  setOpen: (open: boolean) => void;
}

const JobBoardContext = React.createContext<JobBoardContextValue | null>(null);

export function JobBoardProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = React.useState(false);
  return <JobBoardContext.Provider value={{ open, setOpen }}>{children}</JobBoardContext.Provider>;
}

/** Lives on `RootView` (outside the per-route `Outlet`) so the dialog survives sidebar remounts during navigation, mirroring the roadmap import. */
export function useJobBoard(): JobBoardContextValue {
  const ctx = React.useContext(JobBoardContext);
  if (!ctx) throw new Error("useJobBoard must be used within JobBoardProvider");
  return ctx;
}
