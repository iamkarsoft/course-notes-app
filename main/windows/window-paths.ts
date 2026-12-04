import * as path from "path";
import { fileURLToPath, pathToFileURL } from "url";

// The main process is built to out/main/index.mjs; the windows' HTML and the preload sit in out/.
const BUILD_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Absolute path to the build directory that contains HTML entry points. */
export function getBuildRoot(): string {
  return BUILD_ROOT;
}

/** Absolute path to the built preload script. */
export function getPreloadPath(): string {
  return path.join(BUILD_ROOT, "preload.cjs");
}

/** The file:// URL of a built window. */
export async function getWindowUrl(htmlFileName: string): Promise<string> {
  return pathToFileURL(path.join(BUILD_ROOT, htmlFileName)).toString();
}
