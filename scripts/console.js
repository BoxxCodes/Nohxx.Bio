/*
 * console.js — terminal de login (carregado sob demanda).
 * Depois do acesso liberado, redireciona para nx.html.
 * Quem decide a permissão são as regras do Firestore, nunca o navegador.
 */
import {
  signInWithEmailAndPassword, signInWithPopup, GoogleAuthProvider,
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { auth, authReady, USER_DOMAIN, wait, esc, icon, userLabel, verifyAdmin, createTerm, BANNER } from "./term.js";

const DASHBOARD = "nx.html";
let root, view, term, pulse, pulseState, booted = false;

const TEMPLATE = `
  <div class="term" role="dialog" aria-modal="true" aria-label="Terminal">
    <div class="term__bar">
      <span class="term__title">${icon("terminal", "is-active")}<b>nohxx@ctrl</b>:~ — tty1</span>
      <span class="term__state" id="t-state">LOCKED</span>
      <button class="x-btn" data-close aria-label="Fechar">${icon("x")}</button>
    </div>
    <div class="term__screen">
      <div class="term__pulse" aria-hidden="true"></div>
      <div class="term__scroll">
        <div class="term__out" aria-live="polite"></div>
        <div class="term__view"></div>
      </div>
    </div>
  </div>`;

function build() {
  root = document.createElement("div");
  root.className = "term-overlay";
  root.innerHTML = TEMPLATE;
  document.body.append(root);
  view = root.querySelector(".term__view");
  term = createTerm(root.querySelector(".term__out"), root.querySelector(".term__scroll"));

  root.addEventListener("click", (e) => { if (e.target === root || e.target.closest("[data-close]")) close(); });
  root.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } });

  if (!document.querySelector('link[href="css/console.css"]')) {
    const l = Object.assign(document.createElement("link"), { rel: "stylesheet", href: "css/console.css" });
    document.head.append(l);
  }
}

export async function open() {
  if (!root) build();
  root.classList.add("is-open");
  document.documentElement.classList.add("term-lock");
  if (!booted) { booted = true; await boot(); }
  else focusFirst();
}

function close() {
  root?.classList.remove("is-open");
  document.documentElement.classList.remove("term-lock");
}

const setState = (t) => (root.querySelector("#t-state").textContent = t);
const focusFirst = () => setTimeout(() => root.querySelector(".term__view input")?.focus(), 30);

/* ---------------- pulso ASCII ao fundo ---------------- */
function startPulse(energy = 0.15) {
  pulseState = { energy, flash: 0 };
  const go = () => (pulse = window.asciiFX?.mount(root.querySelector(".term__pulse"), "pulseRings", { px: 11, state: pulseState }));
  if (window.asciiFX) go(); else window.addEventListener("asciifx:ready", go, { once: true });
}
const energy = (v) => { if (pulseState) pulseState.energy = v; };

/* ---------------- boot ---------------- */
async function boot() {
  startPulse(0.1);
  term.print(`<pre class="t-banner">${esc(BANNER)}</pre>`);
  await term.type("NOHXX//SYS secure shell v2.2 — boxcodes tty1", "t-dim");
  await term.task("carregando módulos de interface", wait(380));
  await term.task("verificando sessão", authReady);

  if (auth.currentUser) {
    term.print(`<span class="t-dim">sessão encontrada:</span> ${esc(userLabel(auth.currentUser))}`);
    if (await term.task("verificando permissões", verifyAdmin(auth.currentUser)).catch(() => false)) return granted();
  }
  await term.type("autenticação necessária.", "t-warn");
  showLogin();
}

// logo oficial do Google (4 cores) para o botão de login
const GOOGLE_LOGO = `<svg class="g-logo" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"/></svg>`;

function showLogin() {
  setState("LOCKED");
  view.innerHTML = `
    <form class="t-login" id="t-login" autocomplete="on">
      <div class="t-login__head">${icon("lock", "is-active")} <span>AUTH // acesso restrito</span></div>
      <label class="t-field ih">
        ${icon("user")}<span>login as</span>
        <input name="user" autocomplete="username" spellcheck="false" required>
      </label>
      <label class="t-field t-field--pass ih">
        ${icon("key")}<span>password</span>
        <input name="pass" type="password" autocomplete="current-password" required>
        <button class="t-eye ih" type="button" data-eye aria-label="Mostrar senha" aria-pressed="false">${icon("eye", "t-eye__on")}${icon("eye-off", "t-eye__off")}</button>
      </label>
      <div class="t-actions">
        <button class="t-btn t-btn--main ih" type="submit">${icon("login")}<span>[ENTER] autenticar</span></button>
        <button class="t-btn t-btn--google ih" type="button" data-google>${GOOGLE_LOGO}<span>continuar com Google</span></button>
      </div>
    </form>`;
  const form = view.querySelector("#t-login");
  const pass = form.querySelector('[name="pass"]');
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    login("password", form.user.value.trim(), pass.value);
  });
  form.querySelector("[data-eye]").addEventListener("click", (e) => {
    const b = e.currentTarget;
    const show = pass.type === "password";
    pass.type = show ? "text" : "password";
    b.setAttribute("aria-pressed", String(show));
    b.setAttribute("aria-label", show ? "Ocultar senha" : "Mostrar senha");
    pass.focus();
  });
  form.querySelector("[data-google]").addEventListener("click", () => login("google"));
  focusFirst();
}

async function login(method, username, password) {
  const form = view.querySelector("#t-login");
  const lock = (on) => { form.classList.toggle("is-busy", on); form.querySelectorAll("input, button").forEach((el) => (el.disabled = on)); };
  lock(true);
  energy(0.6);
  try {
    let cred;
    if (method === "google") {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      cred = await term.task("handshake com Google", signInWithPopup(auth, provider));
    } else {
      cred = await term.task(`autenticando ${username}`, signInWithEmailAndPassword(auth, `${username.toLowerCase()}@${USER_DOMAIN}`, password));
    }
    energy(0.85);
    if (await term.task("verificando permissões", verifyAdmin(cred.user)).catch(() => false)) return granted();
    denied();
  } catch (err) {
    if (err.code === "auth/popup-closed-by-user" || err.code === "auth/cancelled-popup-request") term.print(`<span class="t-dim">login cancelado.</span>`);
    else denied();
  }
  energy(0.1);
  lock(false);
  form.querySelector('[name="pass"]').value = "";
  focusFirst();
}

function denied() {
  const t = root.querySelector(".term");
  t.classList.remove("is-denied"); void t.offsetWidth; t.classList.add("is-denied");
  term.print(`<span class="t-big t-err">ACCESS DENIED</span>`);
}

async function granted() {
  view.innerHTML = "";
  setState("ROOT");
  energy(1);
  const big = term.print(`<span class="t-big">ACCESS GRANTED</span>`, "t-granted");
  window.Nohxx?.scramble(big.querySelector(".t-big"), "ACCESS GRANTED", 700);
  for (let f = 0; f <= 1; f += 0.1) { if (pulseState) pulseState.flash = f; await wait(28); }
  await term.type(`bem-vindo, ${userLabel(auth.currentUser)}. abrindo painel…`, "t-dim");
  await wait(500);
  root.querySelector(".term").classList.add("is-leaving");
  await wait(420);
  location.href = DASHBOARD;
}
