/* ==========================================================================
   index.js — perfil: sincronização Steam, tela de revelação com pulso ASCII
   e player de música (o contador de visitas fica em live.js, via Firebase)
   ========================================================================== */

(() => {
  "use strict";

  const STEAM_FALLBACK = { name: "Nohxx", avatar: "assets/avatar.gif", status: "offline", memberSince: "" };
  const MIN_LOADING_MS = 2600;
  const DEFAULT_VOLUME = 0.35;

  const $ = (s) => document.querySelector(s);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  /* ======================================================================
     Steam: nome, avatar e status vêm de data/steam.json, que a GitHub
     Action (.github/workflows/steam-sync.yml) atualiza a cada 3 horas.
     ====================================================================== */
  function loadSteam() {
    return fetch("data/steam.json", { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
      .then((data) => (data && data.name ? { ...data, ok: true } : Promise.reject(new Error("vazio"))))
      .catch(() => ({ ...STEAM_FALLBACK, ok: false }));
  }

  function preloadImage(src) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(src);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  async function applySteam(steam) {
    const sync = $("#sync");
    sync.classList.add(steam.ok ? "is-ok" : "is-fail");
    sync.dataset.tip = steam.ok
      ? `Sincronizado com a Steam${steam.updated ? " em " + new Date(steam.updated).toLocaleDateString("pt-BR") : ""}`
      : "Steam indisponível — usando dados locais";

    const name = $("#name");
    name.textContent = steam.name;
    name.dataset.text = steam.name;

    const status = (steam.status || "offline").toLowerCase();
    $("#avatar-link").dataset.status = status;
    if (steam.profileUrl) $("#avatar-link").href = steam.profileUrl;
    $("#status").textContent = status === "in-game" ? (steam.statusText || "in-game") : status;
    const year = (steam.memberSince || "").match(/\d{4}/);
    $("#since").textContent = year ? `steam since ${year[0]}` : "steam";

    if (steam.avatar) {
      const src = await preloadImage(steam.avatar);
      if (src) $("#avatar").src = src;
    }
  }

  /* ======================================================================
     Player
     ====================================================================== */
  function setupPlayer() {
    const audio = $("#audio");
    const btn = $("#play-btn");
    const player = $(".player");
    const progress = $("#progress");
    const volume = $("#volume");
    const cur = $("#current-time");
    const total = $("#total-time");
    const eq = $("#eq");
    const BARS = "▁▂▃▄▅▆▇█";
    let seeking = false, eqTimer = 0;

    const fmt = (s) => {
      s = Number.isFinite(s) ? s : 0;
      return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
    };
    const paint = (el) => el.style.setProperty("--p", `${((el.value - el.min) / (el.max - el.min)) * 100}%`);

    // volume salvo
    const saved = parseFloat(localStorage.getItem("audioVolume"));
    audio.volume = Number.isFinite(saved) ? Math.min(1, Math.max(0, saved)) : DEFAULT_VOLUME;
    volume.value = Math.round(audio.volume * 100);
    paint(volume);
    const muteBtn = $("#mute-btn");
    const muted = () => {
      const off = audio.muted || audio.volume === 0;
      $("#vol").classList.toggle("is-muted", off);
      muteBtn.setAttribute("aria-pressed", String(off));
      muteBtn.setAttribute("aria-label", off ? "Desmutar" : "Mutar");
    };
    audio.muted = localStorage.getItem("audioMuted") === "1";
    muted();
    muteBtn.addEventListener("click", () => {
      // volume em 0 + clique: volta para o volume padrão em vez de só alternar
      if (audio.volume === 0) {
        audio.volume = DEFAULT_VOLUME;
        volume.value = Math.round(DEFAULT_VOLUME * 100);
        paint(volume);
        localStorage.setItem("audioVolume", audio.volume);
        audio.muted = false;
      } else {
        audio.muted = !audio.muted;
      }
      localStorage.setItem("audioMuted", audio.muted ? "1" : "0");
      muted();
    });

    const setUI = (playing) => {
      btn.classList.toggle("is-playing", playing);
      player.classList.toggle("is-playing", playing);
      btn.setAttribute("aria-label", playing ? "Pausar" : "Tocar");
      clearInterval(eqTimer);
      if (playing) {
        eqTimer = setInterval(() => {
          eq.textContent = Array.from({ length: 8 }, () => BARS[(Math.random() * BARS.length) | 0]).join("");
        }, 130);
      } else {
        eq.textContent = "▁▁▁▁▁▁▁▁";
      }
    };

    audio.addEventListener("play", () => setUI(true));
    audio.addEventListener("pause", () => setUI(false));
    // o metadata pode chegar antes deste script (cache), então confere o estado atual também
    const showTotal = () => { if (Number.isFinite(audio.duration)) total.textContent = fmt(audio.duration); };
    audio.addEventListener("loadedmetadata", showTotal);
    audio.addEventListener("durationchange", showTotal);
    showTotal();
    audio.addEventListener("timeupdate", () => {
      if (seeking || !Number.isFinite(audio.duration)) return;
      if (total.textContent === "00:00") showTotal();
      progress.value = (audio.currentTime / audio.duration) * 100;
      cur.textContent = fmt(audio.currentTime);
      paint(progress);
    });

    progress.addEventListener("input", () => {
      seeking = true;
      paint(progress);
      if (audio.duration) cur.textContent = fmt((progress.value / 100) * audio.duration);
    });
    progress.addEventListener("change", () => {
      if (audio.duration) audio.currentTime = (progress.value / 100) * audio.duration;
      seeking = false;
    });

    volume.addEventListener("input", () => {
      audio.volume = volume.value / 100;
      localStorage.setItem("audioVolume", audio.volume);
      if (audio.muted && audio.volume > 0) { audio.muted = false; localStorage.setItem("audioMuted", "0"); }
      paint(volume);
      muted();
    });

    const play = () => audio.play().catch((err) => console.warn("Não foi possível tocar o áudio:", err));
    const toggle = () => (audio.paused ? play() : audio.pause());
    btn.addEventListener("click", toggle);

    document.addEventListener("keydown", (e) => {
      if (!document.body.classList.contains("is-revealed")) return;
      if (e.target.closest("input, textarea, button, a, [contenteditable]")) return;
      if (e.code === "Space") { e.preventDefault(); toggle(); }
      else if (e.code === "ArrowRight" && audio.duration) audio.currentTime = Math.min(audio.duration, audio.currentTime + 5);
      else if (e.code === "ArrowLeft") audio.currentTime = Math.max(0, audio.currentTime - 5);
    });

    return { play };
  }

  /* ======================================================================
     Tela de revelação: clique -> pulso de círculos ASCII + log de "boot"
     ====================================================================== */
  function setupGate(steamPromise, player) {
    const gate = $("#gate");
    const log = $("#gate-log");
    const bar = $("#gate-bar");
    let started = false;

    const line = (html) => {
      const li = document.createElement("li");
      li.innerHTML = html;
      log.append(li);
      while (log.children.length > 5) log.firstElementChild.remove();
    };

    async function reveal() {
      if (started) return;
      started = true;

      // o áudio precisa começar dentro do gesto do usuário (clique/tecla)
      player.play();

      gate.classList.add("is-loading");
      const state = { energy: 0, flash: 0 };
      let pulse = null;
      const mountPulse = () => (pulse = window.asciiFX.mount($("#gate-pulse"), "pulseRings", { px: 13, state }));
      if (window.asciiFX) mountPulse();
      else window.addEventListener("asciifx:ready", mountPulse, { once: true });

      // energia sobe suavemente durante o carregamento
      const t0 = performance.now();
      let raf = 0;
      const ramp = (now) => {
        const p = Math.min(1, (now - t0) / MIN_LOADING_MS);
        state.energy = p * p;
        bar.style.width = `${Math.round(p * 100)}%`;
        if (p < 1) raf = requestAnimationFrame(ramp);
      };
      raf = requestAnimationFrame(ramp);

      line("iniciando kernel ascii ......... <b>OK</b>");
      await wait(450);
      line("abrindo túnel para steamcommunity ...");
      const [steam] = await Promise.all([steamPromise, wait(550)]);
      line(steam.ok ? "perfil sincronizado ........... <b>OK</b>" : "steam offline — usando <b>cache local</b>");
      await wait(450);
      line(`identidade: <b>${escapeHTML(steam.name)}</b>`);
      await wait(400);
      line("descriptografando payload ......... <b>OK</b>");

      await wait(Math.max(0, MIN_LOADING_MS - (performance.now() - t0)));
      cancelAnimationFrame(raf);
      bar.style.width = "100%";
      line("acesso <b>LIBERADO</b>");

      // flash final dos anéis
      const f0 = performance.now();
      await new Promise((res) => {
        const fl = (now) => {
          state.flash = Math.min(1, (now - f0) / 280);
          state.flash < 1 ? requestAnimationFrame(fl) : res();
        };
        requestAnimationFrame(fl);
      });

      gate.classList.add("is-leaving");
      document.body.classList.add("is-revealed");
      window.dispatchEvent(new Event("nohxx:revealed"));

      window.Nohxx.scramble($("#name"), steam.name, 900);
      window.Nohxx.scramble($("#quote"), $("#quote").textContent, 1400);

      await wait(750);
      pulse?.stop();
      gate.remove();
    }

    gate.addEventListener("click", reveal);
    gate.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); reveal(); }
    });
    gate.focus({ preventScroll: true });
  }

  /* 5 toques seguidos (até 1,8s entre eles) no badge de dono */
  function setupOwnerTap() {
    const badge = $("#owner-badge");
    let taps = 0, timer = 0;
    badge?.addEventListener("click", () => {
      clearTimeout(timer);
      taps++;
      badge.classList.remove("is-tap"); void badge.offsetWidth; badge.classList.add("is-tap");
      if (taps >= 5) { taps = 0; window.dispatchEvent(new Event("nohxx:console")); return; }
      timer = setTimeout(() => (taps = 0), 1800);
    });
  }

  function escapeHTML(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  /* ======================================================================
     Início
     ====================================================================== */
  document.addEventListener("DOMContentLoaded", () => {
    const card = $("#card");
    card.addEventListener("animationend", (e) => { if (e.target === card) card.classList.add("is-in"); });

    const steamPromise = loadSteam();
    steamPromise.then(applySteam);

    const player = setupPlayer();
    setupGate(steamPromise, player);
    setupOwnerTap();
  });
})();
