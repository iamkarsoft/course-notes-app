/**
 * Stands in for `@glaze/core/oauth`. Glaze signs in to GitHub through its own
 * hosted OAuth app, which a standalone app can't use. Here "Connect GitHub"
 * takes the token the GitHub CLI (`gh`) already holds, or asks for a personal
 * access token. The token is kept encrypted with the macOS keychain (safeStorage).
 */
import { execFile } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";

import { BrowserWindow, app, safeStorage } from "./backend.js";

const tokenFile = () => path.join(app.getPath("userData"), "github-token.json");
const plain = () => process.env.CN_PLAIN_SECRETS === "1" || !safeStorage.isEncryptionAvailable();

function save(token: string) {
  const value = plain() ? `plain:${token}` : safeStorage.encryptString(token).toString("base64");
  fs.mkdirSync(path.dirname(tokenFile()), { recursive: true });
  fs.writeFileSync(tokenFile(), JSON.stringify({ github: value }), { mode: 0o600 });
}
function load(): string | null {
  try {
    const { github } = JSON.parse(fs.readFileSync(tokenFile(), "utf8")) as { github?: string };
    if (!github) return null;
    if (github.startsWith("plain:")) return github.slice(6);
    return safeStorage.decryptString(Buffer.from(github, "base64"));
  } catch {
    return null;
  }
}

/** The token `gh auth login` stored, if the GitHub CLI is installed and signed in. */
function ghToken(): Promise<string | null> {
  const candidates = process.env.CN_GH ? [process.env.CN_GH] : ["/opt/homebrew/bin/gh", "/usr/local/bin/gh", "gh"];
  return new Promise((resolve) => {
    const next = (i: number) => {
      if (i >= candidates.length) return resolve(null);
      execFile(candidates[i], ["auth", "token", "--hostname", "github.com"], { timeout: 15_000 }, (error, stdout) => {
        const token = stdout?.trim();
        if (!error && token) resolve(token);
        else next(i + 1);
      });
    };
    next(0);
  });
}

const PROMPT_HTML = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<style>body{font:13px -apple-system,system-ui;margin:20px;color:#222}@media(prefers-color-scheme:dark){body{color:#eee;background:#262626}input{background:#333;color:#eee;border-color:#555}}
h1{font-size:15px;margin:0 0 8px}p{margin:0 0 12px;color:#777;line-height:1.4}input{width:100%;box-sizing:border-box;padding:7px 8px;border:1px solid #ccc;border-radius:6px;font:12px ui-monospace,Menlo}
.row{display:flex;gap:8px;justify-content:flex-end;margin-top:14px}button{padding:5px 14px;border-radius:6px;border:1px solid #bbb;background:#fff;font:13px -apple-system}button.go{background:#0a84ff;color:#fff;border-color:#0a84ff}</style></head>
<body><h1>Connect GitHub</h1><p>Paste a GitHub token that can create and write to private repositories: a fine-grained token with <b>Administration</b> and <b>Contents</b> read and write, or a classic token with the <b>repo</b> scope. Installing the GitHub CLI and running <code>gh auth login</code> also works, and then no token is needed.</p>
<form id="f"><input id="t" type="password" placeholder="github_pat_… or ghp_…" autofocus aria-label="GitHub token"><div class="row"><button type="button" id="c">Cancel</button><button class="go" type="submit">Connect</button></div></form>
<script>document.getElementById('f').onsubmit=(e)=>{e.preventDefault();const v=document.getElementById('t').value.trim();if(v)document.title='TOKEN:'+v};document.getElementById('c').onclick=()=>{document.title='CANCEL'}</script></body></html>`;

/** A small sheet asking for a token. The page reports back through its title, so it needs no preload. */
function askForToken(): Promise<string | null> {
  return new Promise((resolve) => {
    const parent = BrowserWindow.getFocusedWindow() ?? undefined;
    const win = new BrowserWindow({
      width: 460,
      height: 270,
      parent,
      modal: !!parent,
      resizable: false,
      minimizable: false,
      maximizable: false,
      title: "Connect GitHub",
      show: false,
      webPreferences: { sandbox: true, javascript: true },
    });
    let done = false;
    const finish = (token: string | null) => {
      if (done) return;
      done = true;
      resolve(token);
      if (!win.isDestroyed()) win.close();
    };
    win.on("page-title-updated", (event, title) => {
      event.preventDefault();
      if (title.startsWith("TOKEN:")) finish(title.slice(6));
      else if (title === "CANCEL") finish(null);
    });
    win.on("closed", () => finish(null));
    win.once("ready-to-show", () => win.show());
    void win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(PROMPT_HTML)}`);
  });
}

export class OAuthService {
  private constructor() {}

  static github(_options: { scope?: string } = {}) {
    return new OAuthService();
  }

  async getTokens(): Promise<{ accessToken: string } | null> {
    const token = load();
    return token ? { accessToken: token } : null;
  }

  async getAccessToken(): Promise<string> {
    const token = load();
    if (!token) throw new Error("GitHub isn't connected. Connect it in Settings → Backup.");
    return token;
  }

  async authorize(): Promise<void> {
    const token = process.env.CN_GITHUB_TOKEN || (await ghToken()) || (await askForToken());
    if (!token) throw new Error("GitHub wasn't connected.");
    save(token);
  }

  async removeTokens(): Promise<void> {
    fs.rmSync(tokenFile(), { force: true });
  }
}
