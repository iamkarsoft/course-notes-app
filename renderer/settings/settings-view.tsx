import { useState, useEffect } from "react";
import {
  Button,
  Input,
  Label,
  RadioGroup,
  RadioGroupItem,
  ScrollArea,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Toolbar,
  ToolbarContent,
  ToolbarTitle,
  Field,
  FieldContent,
  FieldGroup,
  FieldLabel,
  FieldSet,
  Switch,
  toast,
} from "@glaze/core/components";
import type { NativeThemeInfo } from "@glaze/core/ipc";
import { aiSettingsApi, AI_PROVIDERS, AI_MODELS, type AIProvider } from "../lib/ai-settings-api";
import { calendarAccessApi, type CalendarAuthorizationStatus } from "../lib/calendar-access-api";
import { syncApi, AUTO_SYNC_INTERVAL_OPTIONS, type SyncStatus } from "../lib/sync-api";
import { blogPublishApi, type BlogPublishStatus } from "../lib/blog-publish-api";
import { cvStoreApi, type CvInfo } from "../lib/cv-store-api";
import {
  scrimbaApi,
  formatScrimbaUsage,
  optionLabel,
  TEACHER_LABELS,
  type ScrimbaStatus,
} from "../lib/scrimba-api";
import {
  githubBackupApi,
  type GitHubBackupStatus,
  type GitHubOwner,
} from "../lib/github-backup-api";
import { aiImportApi } from "../lib/ai-import-api";
import { siteSessionApi } from "../lib/site-session-api";
import { useAutoFormatMarkdown } from "../lib/use-auto-format-markdown";
import { MetaTemplatesSection } from "./meta-templates-section";
import { TemplateVariablesSection } from "./template-variables-section";
import { ShortcutsSection } from "./shortcuts-section";
import { CvPreviewButton } from "./cv-preview-button";
import { DraftPromptControl } from "./draft-prompt-control";

function formatWhen(ms: number): string {
  return new Date(ms).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function basename(filePath: string): string {
  return filePath.split("/").pop() || filePath;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex++;
  }
  return `${value.toFixed(1)} ${units[unitIndex]}`;
}

export function SettingsView() {
  const [themeInfo, setThemeInfo] = useState<NativeThemeInfo | null>(null);
  const [_isLoading, setIsLoading] = useState(true);
  const [keyStatus, setKeyStatus] = useState<Record<AIProvider, boolean>>({
    anthropic: false,
    openai: false,
    google: false,
  });
  const [defaultProvider, setDefaultProvider] = useState<AIProvider | null>(null);
  const [modelIds, setModelIds] = useState<Record<AIProvider, string>>({
    anthropic: AI_MODELS.anthropic[0].id,
    openai: AI_MODELS.openai[0].id,
    google: AI_MODELS.google[0].id,
  });
  const [apiKeyInputs, setApiKeyInputs] = useState<Record<AIProvider, string>>({
    anthropic: "",
    openai: "",
    google: "",
  });
  const [savingProvider, setSavingProvider] = useState<AIProvider | null>(null);
  const [scrimbaStatus, setScrimbaStatus] = useState<ScrimbaStatus | null>(null);
  const [scrimbaKeyInput, setScrimbaKeyInput] = useState("");
  const [scrimbaSaving, setScrimbaSaving] = useState(false);
  const [calendarStatus, setCalendarStatus] = useState<CalendarAuthorizationStatus | null>(null);
  const [autoFormatMarkdown, setAutoFormatMarkdown] = useAutoFormatMarkdown();
  const [calendarBusy, setCalendarBusy] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);
  const [blogPublishStatus, setBlogPublishStatus] = useState<BlogPublishStatus | null>(null);
  const [blogPublishBusy, setBlogPublishBusy] = useState(false);
  const [lastBackupPath, setLastBackupPath] = useState<string | null>(null);
  const [cvInfo, setCvInfo] = useState<CvInfo | null>(null);
  const [cvUploading, setCvUploading] = useState(false);
  const [ghStatus, setGhStatus] = useState<GitHubBackupStatus | null>(null);
  const [ghOwners, setGhOwners] = useState<GitHubOwner[]>([]);
  const [ghRepos, setGhRepos] = useState<string[]>([]);
  const [ghOwner, setGhOwner] = useState("");
  const [ghRepo, setGhRepo] = useState("");
  const [ghBusy, setGhBusy] = useState<"connect" | "backup" | null>(null);

  // Close settings window on Escape, unless an interactive element is focused or a popover is open
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (event.defaultPrevented) return;

      const el = document.activeElement;
      if (
        el instanceof HTMLInputElement ||
        el instanceof HTMLTextAreaElement ||
        el instanceof HTMLSelectElement ||
        (el instanceof HTMLElement && el.isContentEditable)
      ) {
        return;
      }

      if (document.querySelector("[data-radix-popper-content-wrapper]")) {
        return;
      }

      event.preventDefault();
      window.glazeAPI.glaze.ipc.invoke("window:closeSettings");
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const refreshThemeInfo = async () => {
    try {
      const info = await window.glazeAPI.nativeTheme.getInfo();
      setThemeInfo(info);
    } catch (error) {
      toast.error(`Failed to get theme info: ${error}`);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    refreshThemeInfo();
    aiSettingsApi
      .getStatus()
      .then((status) => {
        setKeyStatus(status.keyStatus);
        setDefaultProvider(status.defaultProvider);
        if (status.modelIds) setModelIds(status.modelIds);
      })
      .catch(() => {});
    scrimbaApi
      .getStatus()
      .then(setScrimbaStatus)
      .catch(() => setScrimbaStatus({ hasKey: false, account: null, accountError: null }));
    calendarAccessApi
      .getStatus()
      .then(setCalendarStatus)
      .catch(() => setCalendarStatus("unknown"));
    syncApi
      .getStatus()
      .then(setSyncStatus)
      .catch(() =>
        setSyncStatus({
          linked: false,
          filePath: null,
          lastSyncedAt: null,
          hasPendingChanges: false,
          fileSizeBytes: null,
          autoSyncIntervalMinutes: 0,
          lastAutoSyncAt: null,
        }),
      );
    blogPublishApi
      .getStatus()
      .then(setBlogPublishStatus)
      .catch(() => setBlogPublishStatus({ folderPath: null }));
    cvStoreApi
      .getInfo()
      .then(setCvInfo)
      .catch(() => setCvInfo({ content: "", fileName: null, updatedAt: null, hasOriginal: false }));
    githubBackupApi
      .getStatus()
      .then(applyGhStatus)
      .catch(() => setGhStatus(null));
  }, []);

  // Sign-in happens in its own window; refresh when it reports a change.
  useEffect(() => {
    return window.glazeAPI.glaze.ipc.onNotification("scrimba:statusChanged", () => {
      void scrimbaApi
        .getStatus()
        .then(setScrimbaStatus)
        .catch(() => {});
    });
  }, []);

  const ghConnected = ghStatus?.connected ?? false;

  useEffect(() => {
    if (!ghConnected) return;
    githubBackupApi
      .listOwners()
      .then(setGhOwners)
      .catch((error) =>
        toast.error(error instanceof Error ? error.message : "Failed to load GitHub accounts"),
      );
  }, [ghConnected]);

  useEffect(() => {
    if (!ghConnected || !ghOwner) return;
    githubBackupApi
      .listRepos(ghOwner)
      .then(setGhRepos)
      .catch(() => setGhRepos([]));
  }, [ghConnected, ghOwner]);

  function applyGhStatus(status: GitHubBackupStatus) {
    setGhStatus(status);
    setGhOwner(status.owner ?? status.viewerLogin ?? "");
    setGhRepo(status.repo ?? "");
  }

  async function handleGhConnect() {
    setGhBusy("connect");
    try {
      applyGhStatus(await githubBackupApi.connect());
      toast.success("GitHub connected");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to connect GitHub");
    } finally {
      setGhBusy(null);
    }
  }

  async function handleGhDisconnect() {
    try {
      setGhStatus(await githubBackupApi.disconnect());
      setGhOwners([]);
      setGhRepos([]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to disconnect GitHub");
    }
  }

  function saveGhTarget(owner: string, repo: string) {
    githubBackupApi
      .setTarget(owner, repo.trim() || null)
      .then(setGhStatus)
      .catch((error) =>
        toast.error(error instanceof Error ? error.message : "Failed to save GitHub target"),
      );
  }

  function handleGhOwnerChange(owner: string) {
    setGhOwner(owner);
    saveGhTarget(owner, ghRepo);
  }

  async function handleGhBackUpNow() {
    setGhBusy("backup");
    try {
      applyGhStatus(await githubBackupApi.backUpNow(ghOwner, ghRepo.trim()));
      toast.success("Backed up to GitHub");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "GitHub backup failed");
    } finally {
      setGhBusy(null);
    }
  }

  async function handleOpenGhBackup() {
    if (!ghStatus?.lastBackupUrl) return;
    try {
      await window.glazeAPI.shell.openExternal(ghStatus.lastBackupUrl);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to open link");
    }
  }

  const ghOwnerOptions: GitHubOwner[] =
    ghOwner && !ghOwners.some((o) => o.login === ghOwner)
      ? [...ghOwners, { login: ghOwner, type: ghOwner === ghStatus?.viewerLogin ? "user" : "org" }]
      : ghOwners;

  const handleConnectCalendar = async () => {
    setCalendarBusy(true);
    try {
      const status = await calendarAccessApi.requestAccess();
      setCalendarStatus(status);
      if (status === "full-access") {
        toast.success("Calendar connected");
      } else if (status === "denied" || status === "restricted") {
        toast.error("Calendar access denied. Enable it in System Settings.");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to request calendar access");
    } finally {
      setCalendarBusy(false);
    }
  };

  const handleOpenCalendarPrivacySettings = async () => {
    try {
      await calendarAccessApi.openPrivacySettings();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to open System Settings");
    }
  };

  // Wraps a sync action: guards against concurrent runs, surfaces errors as toasts.
  async function runSync(action: () => Promise<void>): Promise<void> {
    setSyncBusy(true);
    try {
      await action();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Sync failed");
    } finally {
      setSyncBusy(false);
    }
  }

  const handleChooseExisting = () =>
    runSync(async () => {
      const filePath = await syncApi.pickOpenPath("Choose a sync file");
      if (!filePath) return;
      setSyncStatus(await syncApi.link(filePath));
      toast.success("Two-way sync is on");
    });

  const handleCreateNew = () =>
    runSync(async () => {
      const filePath = await syncApi.pickSavePath("Create a sync file");
      if (!filePath) return;
      setSyncStatus(await syncApi.link(filePath));
      toast.success("Two-way sync is on");
    });

  const handleSyncNow = () =>
    runSync(async () => {
      setSyncStatus(await syncApi.syncNow());
      toast.success("Synced");
    });

  const handleAutoSyncIntervalChange = (value: string) =>
    runSync(async () => {
      setSyncStatus(await syncApi.setAutoSyncInterval(Number(value)));
    });

  const handleTurnOff = () =>
    runSync(async () => {
      setSyncStatus(await syncApi.unlink());
      toast.success("Two-way sync turned off");
    });

  const handleExport = () =>
    runSync(async () => {
      const filePath = await syncApi.pickSavePath("Export backup");
      if (!filePath) return;
      await syncApi.exportBackup(filePath);
      setLastBackupPath(filePath);
      toast.success("Backup saved");
    });

  const handleImport = () =>
    runSync(async () => {
      const filePath = await syncApi.pickOpenPath("Import backup");
      if (!filePath) return;
      await syncApi.importBackup(filePath);
      setLastBackupPath(filePath);
      toast.success("Backup imported");
    });

  const handleChooseBlogPublishFolder = async () => {
    setBlogPublishBusy(true);
    try {
      const folderPath = await blogPublishApi.pickFolder("Choose a blog post folder");
      if (!folderPath) return;
      setBlogPublishStatus(await blogPublishApi.setFolder(folderPath));
      toast.success("Blog post folder set");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to set folder");
    } finally {
      setBlogPublishBusy(false);
    }
  };

  const handleClearBlogPublishFolder = async () => {
    setBlogPublishBusy(true);
    try {
      setBlogPublishStatus(await blogPublishApi.setFolder(""));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to clear folder");
    } finally {
      setBlogPublishBusy(false);
    }
  };

  const handleOpenBlogPublishFolder = async () => {
    try {
      await blogPublishApi.openFolder();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to open folder");
    }
  };

  const handleOpenBlogPublishFolderInTerminal = async () => {
    try {
      await blogPublishApi.openFolderInTerminal();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to open Terminal");
    }
  };

  async function handleUploadCv() {
    setCvUploading(true);
    try {
      const result = await window.glazeAPI.dialog.showOpenDialog({
        title: "Upload your CV",
        filters: [
          { name: "Text & PDF", extensions: ["txt", "pdf", "md"] },
          { name: "PDF", extensions: ["pdf"] },
          { name: "Text", extensions: ["txt", "md"] },
        ],
      });
      if (result.canceled || result.filePaths.length === 0) return;
      const filePath = result.filePaths[0];
      const fileName = basename(filePath);
      const text = filePath.toLowerCase().endsWith(".pdf")
        ? await aiImportApi.extractPdfText(filePath)
        : await (await fetch(`file://${filePath}`)).text();
      if (!text.trim()) {
        toast.error("Couldn't find any text in that file.");
        return;
      }
      setCvInfo(await cvStoreApi.set({ content: text, fileName, filePath }));
      toast.success("CV uploaded");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to upload CV");
    } finally {
      setCvUploading(false);
    }
  }

  async function handleRemoveCv() {
    try {
      setCvInfo(await cvStoreApi.clear());
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to remove CV");
    }
  }

  async function handleScrimbaKeyBlur() {
    const trimmed = scrimbaKeyInput.trim();
    if (!trimmed) return;
    setScrimbaSaving(true);
    try {
      setScrimbaStatus(await scrimbaApi.setApiKey(trimmed));
      setScrimbaKeyInput("");
      toast.success("Scrimba key saved");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to save Scrimba key");
    } finally {
      setScrimbaSaving(false);
    }
  }

  async function handleScrimbaSignIn() {
    try {
      await scrimbaApi.signIn();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't open the Scrimba sign-in");
    }
  }

  async function handleScrimbaSignOut() {
    try {
      await scrimbaApi.signOut();
      toast.success("Signed out of Scrimba");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to sign out of Scrimba");
    }
  }

  async function handleClearScrimbaKey() {
    setScrimbaSaving(true);
    try {
      await scrimbaApi.clearApiKey();
      setScrimbaStatus({ hasKey: false, account: null, accountError: null });
      toast.success("Scrimba key removed");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to remove Scrimba key");
    } finally {
      setScrimbaSaving(false);
    }
  }

  async function handleApiKeyBlur(provider: AIProvider) {
    const trimmed = (apiKeyInputs[provider] ?? "").trim();
    if (!trimmed) return;
    setSavingProvider(provider);
    try {
      await aiSettingsApi.setApiKey(provider, trimmed);
      setKeyStatus((prev) => ({ ...prev, [provider]: true }));
      setApiKeyInputs((prev) => ({ ...prev, [provider]: "" }));
      setDefaultProvider((prev) => prev ?? provider);
      toast.success("API key saved");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to save API key");
    } finally {
      setSavingProvider(null);
    }
  }

  async function handleClearApiKey(provider: AIProvider) {
    setSavingProvider(provider);
    try {
      await aiSettingsApi.clearApiKey(provider);
      setKeyStatus((prev) => ({ ...prev, [provider]: false }));
      setDefaultProvider((prev) => (prev === provider ? null : prev));
      toast.success("API key removed");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to remove API key");
    } finally {
      setSavingProvider(null);
    }
  }

  async function handleSetModel(provider: AIProvider, modelId: string) {
    setModelIds((prev) => ({ ...prev, [provider]: modelId }));
    try {
      await aiSettingsApi.setModel(provider, modelId);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to save model");
    }
  }

  async function handleDefaultProviderChange(value: string) {
    const provider = value as AIProvider;
    try {
      await aiSettingsApi.setDefaultProvider(provider);
      setDefaultProvider(provider);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to set default AI agent");
    }
  }

  const handleThemeChange = async (value: string) => {
    const source = value as "system" | "light" | "dark";
    try {
      await window.glazeAPI.nativeTheme.setThemeSource(source);
      await refreshThemeInfo();
    } catch (error) {
      toast.error(`Failed to set theme: ${error}`);
    }
  };

  return (
    <ScrollArea
      toolbar={
        <Toolbar>
          <ToolbarContent>
            <ToolbarTitle>Settings</ToolbarTitle>
          </ToolbarContent>
        </Toolbar>
      }
    >
      <div className="px-4 flex flex-col gap-8 mb-8">
        <FieldSet>
          <FieldGroup>
            <Field orientation="horizontal">
              <FieldContent>
                <FieldLabel htmlFor="theme">Theme</FieldLabel>
              </FieldContent>
              <RadioGroup
                value={themeInfo?.themeSource ?? "system"}
                onValueChange={handleThemeChange}
                orientation="horizontal"
              >
                <Label>
                  <RadioGroupItem value="system" />
                  Auto
                </Label>
                <Label>
                  <RadioGroupItem value="light" />
                  Light
                </Label>
                <Label>
                  <RadioGroupItem value="dark" />
                  Dark
                </Label>
              </RadioGroup>
            </Field>
          </FieldGroup>
        </FieldSet>

        <FieldSet
          title="AI Agent Keys"
          description="Add a key for each AI provider you use, then choose which one powers AI import, rephrase, and template suggestions. A Scrimba Explain key adds narrated video explainers for topics, chapters, lessons, and learning paths. Keys are encrypted with your Mac's Keychain, stored only on this device, and never shown again once saved."
        >
          <FieldGroup>
            {AI_PROVIDERS.map((provider) => (
              <Field
                key={provider.id}
                orientation="horizontal"
                label={provider.label}
                description={keyStatus[provider.id] ? "Key saved." : undefined}
              >
                <div className="flex flex-col gap-2">
                  <div className="flex gap-2">
                    <Input
                      type="password"
                      value={apiKeyInputs[provider.id]}
                      onChange={(e) =>
                        setApiKeyInputs((prev) => ({ ...prev, [provider.id]: e.target.value }))
                      }
                      onBlur={() => handleApiKeyBlur(provider.id)}
                      placeholder={
                        keyStatus[provider.id]
                          ? "•••••••• (saved — enter to replace)"
                          : provider.placeholder
                      }
                      disabled={savingProvider === provider.id}
                    />
                    {keyStatus[provider.id] ? (
                      <Button
                        variant="muted"
                        size="small"
                        onClick={() => handleClearApiKey(provider.id)}
                        disabled={savingProvider === provider.id}
                      >
                        Clear
                      </Button>
                    ) : null}
                  </div>
                  {keyStatus[provider.id] ? (
                    <Select
                      value={modelIds[provider.id]}
                      onValueChange={(value) => handleSetModel(provider.id, value)}
                    >
                      <SelectTrigger size="small" variant="transparent">
                        <SelectValue placeholder="Model" />
                      </SelectTrigger>
                      <SelectContent>
                        {AI_MODELS[provider.id].map((model) => (
                          <SelectItem key={model.id} value={model.id}>
                            {model.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : null}
                </div>
              </Field>
            ))}

            <Field
              orientation="horizontal"
              label="Default agent"
              description="Used for AI import, rephrase, and template suggestions."
            >
              <RadioGroup
                value={defaultProvider ?? ""}
                onValueChange={handleDefaultProviderChange}
                orientation="horizontal"
              >
                {AI_PROVIDERS.map((provider) => (
                  <Label key={provider.id}>
                    <RadioGroupItem value={provider.id} disabled={!keyStatus[provider.id]} />
                    {provider.label}
                  </Label>
                ))}
              </RadioGroup>
            </Field>

            <Field
              orientation="horizontal"
              label="Scrimba Explain"
              description={
                scrimbaStatus?.account ? (
                  <span className="block">
                    <span className="block">
                      {scrimbaStatus.account.accountName} ·{" "}
                      {formatScrimbaUsage(scrimbaStatus.account)}
                    </span>
                    <span className="block text-secondary">
                      Up to {scrimbaStatus.account.concurrentGenerations} at a time · Teachers:{" "}
                      {scrimbaStatus.account.teachers
                        .map((t) => optionLabel(TEACHER_LABELS, t))
                        .join(", ")}
                    </span>
                  </span>
                ) : scrimbaStatus?.accountError ? (
                  scrimbaStatus.accountError
                ) : scrimbaStatus?.hasKey ? (
                  "Key saved."
                ) : (
                  <span>
                    Generates video explainers. Create a key in{" "}
                    <a
                      href="https://scrimba.com/me/settings"
                      onClick={(e) => {
                        e.preventDefault();
                        void window.glazeAPI.shell.openExternal("https://scrimba.com/me/settings");
                      }}
                    >
                      Scrimba settings
                    </a>
                    .
                  </span>
                )
              }
            >
              <div className="flex gap-2">
                <Input
                  type="password"
                  value={scrimbaKeyInput}
                  onChange={(e) => setScrimbaKeyInput(e.target.value)}
                  onBlur={handleScrimbaKeyBlur}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleScrimbaKeyBlur();
                  }}
                  placeholder={
                    scrimbaStatus?.hasKey ? "•••••••• (saved — enter to replace)" : "scr_live_…"
                  }
                  disabled={scrimbaSaving}
                />
                {scrimbaStatus?.hasKey ? (
                  <Button
                    variant="muted"
                    size="small"
                    onClick={handleClearScrimbaKey}
                    disabled={scrimbaSaving}
                  >
                    Clear
                  </Button>
                ) : null}
              </div>
            </Field>

            {scrimbaStatus?.hasKey ? (
              <Field
                orientation="horizontal"
                label="Scrimba sign-in"
                description={
                  scrimbaStatus.session?.connected
                    ? "Signed in. Your private videos made on scrimba.com show on the Videos page."
                    : scrimbaStatus.session?.expired
                      ? "Your sign-in expired. Sign in again to include private videos made on scrimba.com."
                      : "Include private videos made on scrimba.com. Close the sign-in window once you're signed in."
                }
              >
                {scrimbaStatus.session?.connected ? (
                  <Button variant="muted" size="small" onClick={handleScrimbaSignOut}>
                    Sign Out
                  </Button>
                ) : (
                  <Button variant="filled" size="small" onClick={handleScrimbaSignIn}>
                    Sign In…
                  </Button>
                )}
              </Field>
            ) : null}
          </FieldGroup>
        </FieldSet>

        <FieldSet
          title="My CV"
          description="Upload your CV/résumé as a PDF or text file — the AI keeps its contents on hand to draft an improved CV and cover letter for each job posting."
        >
          <FieldGroup>
            <Field
              orientation="horizontal"
              label={cvInfo?.content.trim() ? "CV file" : "No CV on file"}
              description={
                cvInfo?.content.trim() ? (
                  <span className="block">
                    <span className="font-mono text-xs break-all">
                      {cvInfo.fileName ?? "Added as pasted text"}
                    </span>
                    {cvInfo.updatedAt ? (
                      <span className="block text-secondary">
                        Updated {formatWhen(cvInfo.updatedAt)}
                      </span>
                    ) : null}
                  </span>
                ) : (
                  "Upload a PDF or text file to get started."
                )
              }
            >
              <div className="flex gap-2">
                {cvInfo?.content.trim() ? (
                  <CvPreviewButton cv={cvInfo} disabled={cvUploading} />
                ) : null}
                <Button
                  variant="filled"
                  size="small"
                  onClick={handleUploadCv}
                  disabled={cvUploading}
                >
                  {cvUploading ? "Uploading…" : cvInfo?.content.trim() ? "Replace…" : "Upload CV…"}
                </Button>
                {cvInfo?.content.trim() ? (
                  <Button
                    variant="muted"
                    size="small"
                    onClick={handleRemoveCv}
                    disabled={cvUploading}
                  >
                    Remove
                  </Button>
                ) : null}
              </div>
            </Field>
            <Field
              orientation="horizontal"
              label="CV drafting prompt"
              description="What the AI should do when drafting your CV for a job."
            >
              <DraftPromptControl kind="cv" />
            </Field>
            <Field
              orientation="horizontal"
              label="Cover letter drafting prompt"
              description="What the AI should do when drafting your cover letter for a job."
            >
              <DraftPromptControl kind="coverLetter" />
            </Field>
          </FieldGroup>
        </FieldSet>

        <FieldSet
          title="Calendar Access"
          description="Used by “Plan from Calendar” to read your upcoming events and add study sessions."
        >
          <FieldGroup>
            {calendarStatus === "full-access" ? (
              <Field
                orientation="horizontal"
                label="Status"
                description="Connected — Course Notes can read your events and add study sessions."
              >
                <Button variant="muted" size="small" onClick={handleOpenCalendarPrivacySettings}>
                  Open System Settings
                </Button>
              </Field>
            ) : calendarStatus === "denied" || calendarStatus === "restricted" ? (
              <Field
                orientation="horizontal"
                label="Status"
                description="Access denied. Enable Calendar access for Course Notes in System Settings → Privacy & Security → Calendars."
              >
                <Button variant="filled" size="small" onClick={handleOpenCalendarPrivacySettings}>
                  Open System Settings
                </Button>
              </Field>
            ) : calendarStatus === "write-only" ? (
              <Field
                orientation="horizontal"
                label="Status"
                description="Write-only access — Course Notes can add events but can't read your schedule to find free time."
              >
                <Button
                  variant="filled"
                  size="small"
                  onClick={handleConnectCalendar}
                  disabled={calendarBusy}
                >
                  Grant full access
                </Button>
              </Field>
            ) : (
              <Field orientation="horizontal" label="Status" description="Not connected yet.">
                <Button
                  variant="filled"
                  size="small"
                  onClick={handleConnectCalendar}
                  disabled={calendarBusy}
                >
                  Connect Calendar
                </Button>
              </Field>
            )}
          </FieldGroup>
        </FieldSet>

        <FieldSet
          title="Course Site Sign-ins"
          description="Sites you signed in to from an import, so lesson lists behind a sign-in can be read."
        >
          <FieldGroup>
            <Field
              orientation="horizontal"
              label="Signed-in sites"
              description="Sign in from Import Courses from Page, or a course's Sign In to Site."
            >
              <Button
                variant="muted"
                size="small"
                onClick={() =>
                  void siteSessionApi
                    .signOutAll()
                    .then(() => toast.success("Signed out of all course sites"))
                    .catch(() => toast.error("Couldn't sign out of course sites"))
                }
              >
                Sign Out of All
              </Button>
            </Field>
          </FieldGroup>
        </FieldSet>

        <FieldSet
          title="Two-way Sync"
          description="Point this Mac and another at the same file in iCloud Drive or Dropbox to keep them in sync. Newest edit wins; deletions carry across."
        >
          <FieldGroup>
            {syncStatus?.linked ? (
              <Field
                orientation="horizontal"
                label="Syncing to"
                description={
                  <span className="block">
                    <span className="font-mono text-xs break-all" title={syncStatus.filePath ?? ""}>
                      {syncStatus.filePath ? basename(syncStatus.filePath) : ""}
                    </span>
                    {syncStatus.lastSyncedAt ? (
                      <span className="block text-secondary">
                        Last synced {formatWhen(syncStatus.lastSyncedAt)}
                        {syncStatus.fileSizeBytes !== null
                          ? ` · ${formatBytes(syncStatus.fileSizeBytes)}`
                          : ""}
                      </span>
                    ) : null}
                  </span>
                }
              >
                <div className="flex gap-2">
                  <Button variant="filled" size="small" onClick={handleSyncNow} disabled={syncBusy}>
                    Sync now
                  </Button>
                  <Button variant="muted" size="small" onClick={handleTurnOff} disabled={syncBusy}>
                    Turn off
                  </Button>
                </div>
              </Field>
            ) : null}
            {syncStatus?.linked ? (
              <Field
                orientation="horizontal"
                label="Auto-sync"
                description={
                  syncStatus.autoSyncIntervalMinutes > 0 && syncStatus.lastAutoSyncAt ? (
                    <span className="block">
                      <span>Automatically run Sync now on a schedule, in the background.</span>
                      <span className="block text-secondary">
                        Last ran {formatWhen(syncStatus.lastAutoSyncAt)}
                      </span>
                    </span>
                  ) : (
                    "Automatically run Sync now on a schedule, in the background."
                  )
                }
              >
                <Select
                  value={String(syncStatus.autoSyncIntervalMinutes)}
                  onValueChange={handleAutoSyncIntervalChange}
                  disabled={syncBusy}
                >
                  <SelectTrigger size="small" variant="transparent">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {AUTO_SYNC_INTERVAL_OPTIONS.map((minutes) => (
                      <SelectItem key={minutes} value={String(minutes)}>
                        {minutes === 0 ? "Off" : `Every ${minutes} minutes`}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            ) : null}
            {!syncStatus?.linked && (
              <Field
                orientation="horizontal"
                label="Sync file"
                description="Choose an existing sync file or create a new one."
              >
                <div className="flex gap-2">
                  <Button
                    variant="filled"
                    size="small"
                    onClick={handleChooseExisting}
                    disabled={syncBusy}
                  >
                    Choose file…
                  </Button>
                  <Button
                    variant="muted"
                    size="small"
                    onClick={handleCreateNew}
                    disabled={syncBusy}
                  >
                    New…
                  </Button>
                </div>
              </Field>
            )}
          </FieldGroup>
        </FieldSet>

        <FieldSet
          title="Backup"
          description="Save a snapshot to a file, or restore one. Importing merges into your current data."
        >
          <FieldGroup>
            <Field
              orientation="horizontal"
              label="Backup file"
              description={
                <span className="block">
                  <span>Export everything to a JSON file, or import a backup.</span>
                  {lastBackupPath ? (
                    <span
                      className="block font-mono text-xs break-all text-secondary"
                      title={lastBackupPath}
                    >
                      {lastBackupPath}
                    </span>
                  ) : null}
                </span>
              }
            >
              <div className="flex gap-2">
                <Button variant="filled" size="small" onClick={handleExport} disabled={syncBusy}>
                  Export…
                </Button>
                <Button variant="muted" size="small" onClick={handleImport} disabled={syncBusy}>
                  Import…
                </Button>
              </div>
            </Field>
          </FieldGroup>
        </FieldSet>

        <FieldSet
          title="GitHub Backup"
          description="Back up your topics, learning paths, job postings and blog posts to a GitHub repository. New repositories are created as private."
        >
          <FieldGroup>
            {ghConnected ? (
              <>
                <Field
                  orientation="horizontal"
                  label="Account"
                  description={
                    ghStatus?.viewerLogin ? `Signed in as @${ghStatus.viewerLogin}` : "Connected"
                  }
                >
                  <Button
                    variant="muted"
                    size="small"
                    onClick={handleGhDisconnect}
                    disabled={ghBusy !== null}
                  >
                    Disconnect
                  </Button>
                </Field>
                <Field
                  orientation="horizontal"
                  label="Save to"
                  description="Your personal account or an organization you belong to."
                >
                  <Select
                    value={ghOwner}
                    onValueChange={handleGhOwnerChange}
                    disabled={ghBusy !== null}
                  >
                    <SelectTrigger size="small" variant="transparent">
                      <SelectValue placeholder="Choose account" />
                    </SelectTrigger>
                    <SelectContent>
                      {ghOwnerOptions.map((owner) => (
                        <SelectItem key={owner.login} value={owner.login}>
                          {owner.type === "user" ? `${owner.login} (you)` : owner.login}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field
                  orientation="horizontal"
                  label="Repository"
                  description="Pick an existing repository or type a new name — it's created if it doesn't exist."
                >
                  <div>
                    <Input
                      list="github-backup-repos"
                      value={ghRepo}
                      onChange={(e) => setGhRepo(e.target.value)}
                      onBlur={() => ghOwner && saveGhTarget(ghOwner, ghRepo)}
                      placeholder="course-notes-backup"
                      className="w-56"
                      disabled={ghBusy !== null}
                    />
                    <datalist id="github-backup-repos">
                      {ghRepos.map((name) => (
                        <option key={name} value={name} />
                      ))}
                    </datalist>
                  </div>
                </Field>
                <Field
                  orientation="horizontal"
                  label="Back up"
                  description={
                    <span className="block">
                      <span>Uploads everything as course-notes-backup.json.</span>
                      {ghStatus?.lastBackupAt ? (
                        <span className="block text-secondary">
                          Last backed up {formatWhen(ghStatus.lastBackupAt)}
                          {ghStatus.lastBackupUrl ? (
                            <>
                              {" · "}
                              <button
                                type="button"
                                className="text-accent hover:underline focus-visible:underline outline-none"
                                onClick={handleOpenGhBackup}
                              >
                                View on GitHub
                              </button>
                            </>
                          ) : null}
                        </span>
                      ) : null}
                    </span>
                  }
                >
                  <Button
                    variant="filled"
                    size="small"
                    onClick={handleGhBackUpNow}
                    disabled={!ghOwner || !ghRepo.trim() || ghBusy !== null}
                  >
                    {ghBusy === "backup" ? "Backing up…" : "Back Up Now"}
                  </Button>
                </Field>
              </>
            ) : (
              <Field
                orientation="horizontal"
                label="GitHub account"
                description="Connect GitHub to choose where your backups are saved."
              >
                <Button
                  variant="filled"
                  size="small"
                  onClick={handleGhConnect}
                  disabled={ghBusy !== null}
                >
                  {ghBusy === "connect" ? "Waiting for GitHub…" : "Connect GitHub…"}
                </Button>
              </Field>
            )}
          </FieldGroup>
        </FieldSet>

        <FieldSet
          title="Editing"
          description="How the lesson, notes, and blog post editors behave."
        >
          <FieldGroup>
            <Field
              orientation="horizontal"
              label="Auto-format markdown on save"
              description="Tidies headings, lists, and spacing whenever you save. Same as the wand button in the editors."
            >
              <Switch
                checked={autoFormatMarkdown}
                onCheckedChange={(checked) => setAutoFormatMarkdown(checked)}
                aria-label="Auto-format markdown on save"
              />
            </Field>
          </FieldGroup>
        </FieldSet>

        <FieldSet
          title="Blog Publishing"
          description="Choose the folder where Publish writes each post as a Markdown file with frontmatter."
        >
          <FieldGroup>
            {blogPublishStatus?.folderPath ? (
              <Field
                orientation="horizontal"
                label="Publish folder"
                description={
                  <span
                    className="font-mono text-xs break-all"
                    title={blogPublishStatus.folderPath}
                  >
                    {basename(blogPublishStatus.folderPath)}
                  </span>
                }
              >
                <div className="flex gap-2">
                  <Button variant="muted" size="small" onClick={handleOpenBlogPublishFolder}>
                    Show in Finder
                  </Button>
                  <Button
                    variant="muted"
                    size="small"
                    onClick={handleOpenBlogPublishFolderInTerminal}
                  >
                    Open in Terminal
                  </Button>
                  <Button
                    variant="filled"
                    size="small"
                    onClick={handleChooseBlogPublishFolder}
                    disabled={blogPublishBusy}
                  >
                    Change…
                  </Button>
                  <Button
                    variant="muted"
                    size="small"
                    onClick={handleClearBlogPublishFolder}
                    disabled={blogPublishBusy}
                  >
                    Clear
                  </Button>
                </div>
              </Field>
            ) : (
              <Field
                orientation="horizontal"
                label="Publish folder"
                description="No folder selected yet."
              >
                <Button
                  variant="filled"
                  size="small"
                  onClick={handleChooseBlogPublishFolder}
                  disabled={blogPublishBusy}
                >
                  Choose folder…
                </Button>
              </Field>
            )}
          </FieldGroup>
        </FieldSet>

        <ShortcutsSection />

        <MetaTemplatesSection />

        <TemplateVariablesSection />
      </div>
    </ScrollArea>
  );
}
