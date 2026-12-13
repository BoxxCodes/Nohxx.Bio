/* ==========================================================================
   common.js — comportamento compartilhado por todas as páginas
   (título animado, relógio do HUD, modal About, menu, chuva ASCII, tilt,
   efeito de "decodificar" texto)
   ========================================================================== */

(() => {
  "use strict";

  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- título da aba digitando ---------- */
  function animateTitle(text) {
    let i = 0;
    const tick = () => {
      i = (i % text.length) + 1;
      document.title = text.slice(0, i) + (i < text.length ? "_" : "");
      setTimeout(tick, i === text.length ? 1800 : text[i - 1] === " " ? 260 : 180);
    };
    tick();
  }

  /* ---------- BOXCODES: separa as letras para a onda do hover ---------- */
  function setupBrandWave() {
    document.querySelectorAll(".brand > span").forEach((span) => {
      const node = [...span.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
      if (!node) return;
      const word = node.textContent.trim();
      const wrap = document.createElement("span");
      wrap.className = "brand__word";
      wrap.setAttribute("aria-label", word);
      wrap.innerHTML = [...word].map((c, i) => `<i aria-hidden="true" style="--i:${i}">${c}</i>`).join("");
      node.replaceWith(wrap);
    });
  }

  /* Logo BoxCodes (o mesmo desenho do svg). A faixa diagonal da tampa divide as duas abas; no hover cada aba dobra para fora na própria borda: a de trás para cima/esquerda, a da frente para cima/direita. */
  const BOX_SVG = `<svg class="brand-box" viewBox="-5.6 -5.6 67.2 67.2" aria-hidden="true" focusable="false">
    <defs>
      <path id="bx-shape" d="M 48.414 42.742 L 30.016 53.195 C 28.656 53.969 27.391 53.992 25.984 53.195 L 7.586 42.742 C 5.406 41.5 4.211 40.234 4.211 36.836 L 4.211 18.273 C 4.211 15.672 5.242 14.195 7.164 13.094 L 23.734 3.672 C 26.617 2.008 29.43 2.031 32.266 3.672 L 48.836 13.094 C 50.758 14.195 51.789 15.672 51.789 18.273 L 51.789 36.836 C 51.789 40.234 50.594 41.5 48.414 42.742 Z M 16.984 19.797 L 34.914 9.672 L 30.602 7.211 C 28.82 6.203 27.227 6.18 25.398 7.211 L 10.141 15.93 Z M 28 26.031 L 45.859 15.93 L 38.852 11.922 L 20.992 22.07 Z M 46.211 39.461 C 47.547 38.711 47.992 37.984 47.992 36.719 L 47.992 19.234 L 29.969 29.523 L 29.969 48.695 Z M 9.789 39.461 L 26.031 48.695 L 26.031 29.523 L 8.008 19.234 L 8.008 36.719 C 8.008 37.984 8.453 38.711 9.789 39.461 Z"/>
      <clipPath id="bx-cut-body"><path d="M-6 9.12 28 28.34 62 9.11V62H-6Z"/></clipPath>
      <clipPath id="bx-cut-back"><path d="M-6 9.12 16.95 22.1 62 -3.4V-14H-6Z"/></clipPath>
      <clipPath id="bx-cut-front"><path d="M16.95 22.1 28 28.34 62 9.11V-3.4Z"/></clipPath>
    </defs>
    <path class="bx-glow" d="M9 16.5 28 5.5 47 16.5 28 27.5Z"/>
    <use href="#bx-shape" clip-path="url(#bx-cut-body)"/>
    <g class="bx-flap bx-flap--back" clip-path="url(#bx-cut-back)"><path class="bx-under" d="M4 16.4 28 2.2 52 16.4 28 28.6Z"/><use href="#bx-shape"/></g>
    <g class="bx-flap bx-flap--front" clip-path="url(#bx-cut-front)"><path class="bx-under" d="M4 16.4 28 2.2 52 16.4 28 28.6Z"/><use href="#bx-shape"/></g>
  </svg>`;
  function setupBrandBox() {
    document.querySelectorAll('.brand img[src*="boxcodes.svg"]').forEach((img) => {
      img.insertAdjacentHTML("afterend", BOX_SVG);
      img.remove();
    });
  }

  /* ---------- relógio do HUD ---------- */
  function startClock() {
    const el = $("[data-clock]");
    if (!el) return;
    const pad = (n) => String(n).padStart(2, "0");
    const tick = () => {
      const d = new Date();
      el.innerHTML = `SYS <b>${pad(d.getHours())}<span class="blink">:</span>${pad(d.getMinutes())}<span class="blink">:</span>${pad(d.getSeconds())}</b> // NODE_${pad(d.getDate())}${pad(d.getMonth() + 1)}`;
    };
    tick();
    setInterval(tick, 1000);
  }

  /* ---------- texto que se "decodifica" ---------- */
  const SCRAMBLE = "!<>-_\\/[]{}=+*^?#01";
  function scramble(el, finalText, duration = 900) {
    if (!el) return Promise.resolve();
    if (reduceMotion) { el.textContent = finalText; return Promise.resolve(); }
    const chars = [...finalText];
    const start = performance.now();
    return new Promise((resolve) => {
      const frame = (now) => {
        const p = Math.min(1, (now - start) / duration);
        el.textContent = chars
          .map((c, i) => (c === " " || i / chars.length < p ? c : SCRAMBLE[(Math.random() * SCRAMBLE.length) | 0]))
          .join("");
        if (p < 1) requestAnimationFrame(frame);
        else { el.textContent = finalText; resolve(); }
      };
      requestAnimationFrame(frame);
    });
  }

  /* ---------- modal About (créditos e licença da BoxCodes) ---------- */
  const ABOUT_HTML = `
    <div class="panel glass" role="dialog" aria-modal="true" aria-labelledby="about-title">
      <div class="panel__bar">
        <span><b id="about-title">ABOUT.txt</b> — boxcodes/license</span>
        <button class="x-btn" data-close aria-label="Fechar"><i data-icon="x"></i></button>
      </div>
      <div class="panel__body">
        <p><strong>BoxCodes</strong> é uma marca fictícia desenvolvida para o site de biografia, criado por Felipe Schmitz. Este site é de uso livre e gratuito, sob as seguintes condições e licenças:</p>
        <ul>
          <li><strong>Crédito e uso obrigatório de logo e nome da BoxCodes:</strong> o logo e o nome <strong>"BoxCodes"</strong> devem ser visivelmente atribuídos à marca quando usados em qualquer conteúdo gerado ou exibido publicamente.</li>
          <li><strong>Crédito ao criador:</strong> sempre que o site ou qualquer conteúdo relacionado for utilizado, o criador Felipe Schmitz deve ser creditado claramente, com a menção ao seu nome ou perfil, conforme a legislação de direitos autorais.</li>
          <li><strong>Proibição de cópia de Badges:</strong> badges e ícones relacionados à BoxCodes são de propriedade exclusiva da marca e não devem ser copiados, alterados ou redistribuídos sem a devida autorização.</li>
          <li><strong>Licença de uso livre:</strong> o conteúdo pode ser acessado, visualizado e compartilhado sem custos, desde que as condições acima sejam atendidas. Leia e concorde: <a href="LICENSE.md" target="_blank" rel="noopener">ver licença CC BY-NC-SA</a> · <a href="LICENSE.md" download="LICENSE.md">baixar licença</a>. Qualquer uso comercial requer autorização prévia por escrito.</li>
          <li><strong>Distribuição e Modificação:</strong> permitidas, desde que as alterações não infrinjam as condições mencionadas e que a origem do conteúdo seja claramente identificada.</li>
          <li><strong>Responsabilidade do usuário:</strong> o usuário é responsável por garantir que o conteúdo seja utilizado de maneira ética e legal, respeitando as leis locais de propriedade intelectual e direitos autorais.</li>
        </ul>
        <p>Animações ASCII feitas com <a href="https://www.ascii-magic.com/ascii" target="_blank" rel="noopener">ascii-magic-art</a> (MIT). Ícones animados de <a href="https://lucide-animated.com/" target="_blank" rel="noopener">lucide-animated</a> (MIT).</p>
      </div>
    </div>`;

  function setupAbout() {
    const triggers = $$("[data-about]");
    if (!triggers.length) return;
    const modal = document.createElement("div");
    modal.className = "modal";
    modal.id = "about";
    modal.innerHTML = ABOUT_HTML;
    document.body.append(modal);
    window.Icons?.hydrate(modal);

    const open = () => { modal.classList.add("is-open"); $(".panel__body", modal).scrollTop = 0; $("[data-close]", modal).focus(); };
    const close = () => modal.classList.remove("is-open");
    triggers.forEach((t) => t.addEventListener("click", open));
    modal.addEventListener("click", (e) => { if (e.target === modal || e.target.closest("[data-close]")) close(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  }

  /* ---------- menu lateral (só existe na index) ---------- */
  function setupMenu() {
    const menu = $("#menu");
    if (!menu) return;
    const shade = $("#menu-shade");
    const set = (open) => {
      menu.classList.toggle("is-open", open);
      shade?.classList.toggle("is-open", open);
      menu.setAttribute("aria-hidden", String(!open));
      $$("[data-menu]").forEach((b) => b.setAttribute("aria-expanded", String(open)));
    };
    $$("[data-menu]").forEach((b) => b.addEventListener("click", () => set(!menu.classList.contains("is-open"))));
    shade?.addEventListener("click", () => set(false));
    // Esc só FECHA o menu (antes ele abria o menu se estivesse fechado)
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") set(false); });
  }

  /* ---------- chuva ASCII de fundo (via ascii-magic-art) ---------- */
  function setupRain() {
    const host = $(".bg .rain");
    if (!host) return;
    // o ponteiro empurra as gotas (posição em 0..1 do host; a peça suaviza o movimento)
    const state = { mx: 0.5, my: 0.5, active: 0 };
    if (!reduceMotion) {
      let idle = 0;
      window.addEventListener("pointermove", (e) => {
        const r = host.getBoundingClientRect();
        if (!r.width || !r.height) return;
        state.mx = (e.clientX - r.left) / r.width;
        state.my = (e.clientY - r.top) / r.height;
        state.active = 1;
        // no toque, o desvio some sozinho pouco depois de soltar o dedo
        clearTimeout(idle);
        if (e.pointerType !== "mouse") idle = setTimeout(() => (state.active = 0), 900);
      }, { passive: true });
      document.documentElement.addEventListener("mouseleave", () => (state.active = 0));
      window.addEventListener("blur", () => (state.active = 0));
    }
    const go = () => window.asciiFX.mount(host, "greyRain", { px: 15, state });
    if (window.asciiFX) go();
    else window.addEventListener("asciifx:ready", go, { once: true });
  }

  /* ---------- parallax 3D suave nos painéis [data-tilt] ----------
     O mouse é lido na janela inteira (sem "pulo" ao entrar/sair do painel) e a
     rotação persegue o alvo com interpolação a cada frame, como uma mola leve. */
  function setupTilt() {
    if (reduceMotion || matchMedia("(hover: none)").matches) return;
    const items = $$("[data-tilt]").map((el) => ({
      el, max: parseFloat(el.dataset.tilt) || 4,
      tx: 0, ty: 0, x: 0, y: 0,
    }));
    if (!items.length) return;

    let raf = 0;
    const SMOOTH = 0.075; // quanto menor, mais suave
    const tick = () => {
      let moving = false;
      for (const it of items) {
        it.x += (it.tx - it.x) * SMOOTH;
        it.y += (it.ty - it.y) * SMOOTH;
        if (Math.abs(it.tx - it.x) > 0.001 || Math.abs(it.ty - it.y) > 0.001) moving = true;
        it.el.style.transform =
          `perspective(1600px) rotateX(${(-it.y * it.max).toFixed(3)}deg) rotateY(${(it.x * it.max).toFixed(3)}deg)` +
          ` translate3d(${(it.x * 4).toFixed(2)}px, ${(it.y * 4).toFixed(2)}px, 0)`;
      }
      raf = moving ? requestAnimationFrame(tick) : 0;
    };
    const kick = () => { if (!raf) raf = requestAnimationFrame(tick); };

    window.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      for (const it of items) {
        const r = it.el.getBoundingClientRect();
        // posição relativa ao centro do painel, limitada a -1..1 e com curva suave
        const nx = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (window.innerWidth / 2)));
        const ny = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / (window.innerHeight / 2)));
        it.tx = Math.sin((nx * Math.PI) / 2);
        it.ty = Math.sin((ny * Math.PI) / 2);
      }
      kick();
    }, { passive: true });
    document.documentElement.addEventListener("mouseleave", () => { items.forEach((it) => (it.tx = it.ty = 0)); kick(); });
  }

  /* ---------- ano do rodapé ---------- */
  function setupYear() {
    $$("[data-year]").forEach((el) => (el.textContent = new Date().getFullYear()));
  }

  /* ---------- aberta dentro da camada da index (música continua tocando lá) ---------- */
  let embedded = false;
  try { embedded = window.parent !== window && window.parent.location.origin === location.origin && /[?&]embed=1/.test(location.search); } catch {}
  if (embedded) document.documentElement.classList.add("is-embedded");

  function setupEmbedded() {
    if (!embedded) return;
    const tell = (nx) => window.parent.postMessage({ nx }, location.origin);
    document.addEventListener("click", (e) => {
      const a = e.target.closest('a[href="index.html"]');
      if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      tell("home");
    });
    document.addEventListener("keydown", (e) => {
      if (e.target.closest?.("input, textarea, button, a, [contenteditable]") || document.querySelector(".modal.is-open")) return;
      if (e.code === "Space") { e.preventDefault(); tell("toggle-audio"); }
    });
  }

  window.Nohxx = { scramble, $, $$, reduceMotion, embedded };

  document.addEventListener("DOMContentLoaded", () => {
    animateTitle(document.body.dataset.title || "N o h x x");
    startClock();
    setupAbout();
    setupMenu();
    setupRain();
    setupTilt();
    setupYear();
    setupEmbedded();
    setupBrandWave();
    setupBrandBox();
  });
})();
