/*
 * term.js — utilidades de terminal compartilhadas (saída digitada, tarefas com spinner,
 * verificação de acesso).
 */
import { app, db, doc, setDoc, serverTimestamp } from "./firebase.js";
import {
  getAuth, setPersistence, browserSessionPersistence, signOut,
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

export const auth = getAuth(app);
auth.languageCode = "pt";
export const authReady = setPersistence(auth, browserSessionPersistence).catch(() => {}).then(() => auth.authStateReady());

export const USER_DOMAIN = "nohxx.bio";
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const icon = (n, c = "") => window.Icons?.svg(n, c) || "";
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

export const userLabel = (u) => (u.email?.endsWith("@" + USER_DOMAIN) ? u.email.split("@")[0] : u.displayName || u.email || u.uid);

/** Confirma a permissão gravando o log de acesso (as regras só deixam o admin). */
export async function verifyAdmin(u) {
  try {
    await setDoc(doc(db, "access_log", u.uid), { at: serverTimestamp(), via: u.providerData[0]?.providerId || "password" });
    return true;
  } catch {
    await signOut(auth).catch(() => {});
    return false;
  }
}

/** Saída de terminal ligada a um contêiner com rolagem. */
export function createTerm(out, scroller) {
  const scrollEnd = () => { scroller.scrollTop = scroller.scrollHeight; };

  function print(html, cls = "") {
    const line = document.createElement("div");
    line.className = "t-line " + cls;
    line.innerHTML = html;
    out.append(line);
    scrollEnd();
    return line;
  }

  async function type(text, cls = "", speed = 9) {
    const line = print("", cls);
    if (reduce) { line.textContent = text; return line; }
    for (let i = 1; i <= text.length; i++) {
      line.textContent = text.slice(0, i);
      if (i % 2 === 0) await wait(speed);
    }
    scrollEnd();
    return line;
  }

  async function task(label, promise) {
    const FR = "|/-\\";
    const line = print(`<span class="t-dim">[</span><span class="t-spin">|</span><span class="t-dim">]</span> ${esc(label)}`);
    const spin = line.querySelector(".t-spin");
    let k = 0;
    const id = setInterval(() => (spin.textContent = FR[k++ % 4]), 90);
    try {
      const value = await promise;
      clearInterval(id);
      line.innerHTML = `<span class="t-ok">[ ok ]</span> ${esc(label)}`;
      return value;
    } catch (err) {
      clearInterval(id);
      line.innerHTML = `<span class="t-err">[fail]</span> ${esc(label)} <span class="t-dim">— ${esc(err.code || err.message)}</span>`;
      throw err;
    }
  }

  return { print, type, task, scrollEnd };
}

export const BANNER = String.raw`
 ██████╗ ██████╗ ███╗   ██╗████████╗██████╗  ██████╗ ██╗
██╔════╝██╔═══██╗████╗  ██║╚══██╔══╝██╔══██╗██╔═══██╗██║
██║     ██║   ██║██╔██╗ ██║   ██║   ██████╔╝██║   ██║██║
██║     ██║   ██║██║╚██╗██║   ██║   ██╔══██╗██║   ██║██║
╚██████╗╚██████╔╝██║ ╚████║   ██║   ██║  ██║╚██████╔╝███████╗
 ╚═════╝ ╚═════╝ ╚═╝  ╚═══╝   ╚═╝   ╚═╝  ╚═╝ ╚═════╝ ╚══════╝
██████╗  █████╗ ██╗███╗   ██╗███████╗██╗
██╔══██╗██╔══██╗██║████╗  ██║██╔════╝██║
██████╔╝███████║██║██╔██╗ ██║█████╗  ██║
██╔═══╝ ██╔══██║██║██║╚██╗██║██╔══╝  ██║
██║     ██║  ██║██║██║ ╚████║███████╗███████╗
╚═╝     ╚═╝  ╚═╝╚═╝╚═╝  ╚═══╝╚══════╝╚══════╝`;
