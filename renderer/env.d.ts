// Build-time values the renderer reads (set by build.mjs).
interface ImportMetaEnv {
  readonly DEV: boolean;
  readonly PROD: boolean;
  readonly MODE: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
  readonly hot?: { accept(): void };
}

declare module "*.css";
