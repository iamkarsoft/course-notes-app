/**
 * Browser export service
 *
 * Writes a fully-rendered HTML document to a temp file and opens it in the
 * user's default browser via the native shell. Used to "open in browser" a
 * lesson's markdown content that the renderer has already converted to HTML.
 */

import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { randomUUID } from "crypto";

import { shell, logger } from "@glaze/core/backend";

/**
 * Persist `html` to a temp `.html` file and open it in the default browser.
 * Returns the file path that was opened.
 */
export async function openHtmlInBrowser(html: string): Promise<string> {
  const dir = path.join(os.tmpdir(), "course-notes-exports");
  await fs.promises.mkdir(dir, { recursive: true });

  const filePath = path.join(dir, `note-${randomUUID()}.html`);
  await fs.promises.writeFile(filePath, html, "utf-8");

  logger.info("browser-export", "Opening rendered note in browser", { filePath });

  const error = await shell.openPath(filePath);
  if (error) {
    throw new Error(`Could not open note in browser: ${error}`);
  }

  return filePath;
}
