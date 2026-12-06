/*
 * live.js — liga as páginas ao Firebase:
 *   index   -> contador de visitas global + música e descrição (site/profile)
 *   configs -> renderiza as specs  ([data-render="specs"])
 *   storage -> renderiza o storage ([data-render="storage"])
 */
import { loadSite, loadProfile, bumpViews, readViews } from "./firebase.js";
import { isFs, fetchFile, downloadFs, resolveUrl } from "./files.js";
import { loadDb, computeBench, brandLogo, brandName } from "./bench.js";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
/** Só deixa passar http(s) e caminhos relativos (nada de javascript:, data: etc.). */
const safeUrl = (u) => {
  u = String(u ?? "").trim();
  if (!u) return "";
  if (u.startsWith("fs:")) return /^fs:[a-z0-9]+$/.test(u) ? u : "";
  if (/^https?:\/\//i.test(u)) return u;
  if (/^[a-z][a-z0-9+.-]*:/i.test(u) || u.startsWith("//")) return "";
  return u;
};
const isExternal = (u) => /^https?:\/\//i.test(u);
const icon = (name, cls = "") => window.Icons?.svg(name, cls) || "";

export function compact(n) {
  for (const [v, u] of [[1e9, "B"], [1e6, "M"], [1e3, "K"]]) if (n >= v) return (Math.floor((n / v) * 10) / 10).toString().replace(/\.0$/, "") + u;
  return String(n);
}

/* ---------------- specs ---------------- */
export function renderSpecs(data) {
  return (data.sections || []).map((s) => `
    <section class="panel spec ${s.wide ? "spec--wide" : ""}">
      <div class="panel__bar"><span><b>${esc(s.title)}</b>${esc(s.tag)}</span><span>${esc(s.meta)}</span></div>
      <div class="panel__body">
        <dl class="kv ${s.wide ? "kv--cols" : ""}">
          ${(s.items || []).map((it) => `<div><dt>${esc(it.k)}</dt><dd>${esc(it.v)}</dd></div>`).join("")}
        </dl>
      </div>
    </section>`).join("");
}

/* ---------------- score do PC (bloco que abre/fecha na página de specs) ----------------
   Calculado a partir da CPU e da GPU escritas nas specs (scripts/bench.js). */
const BAR_CELLS = 24;
const asciiBar = (v, max) => {
  const n = Math.round((Math.max(0, Math.min(max, v)) / max) * BAR_CELLS);
  return "█".repeat(n) + "░".repeat(BAR_CELLS - n);
};

function scoreCard({ key, part, logo, score, ref, how, total = false, missing = "" }) {
  return `
    <article class="score ${total ? "score--total" : ""} ${score == null ? "is-missing" : ""}" title="${esc(how)}">
      <header>
        <b>${esc(key)}</b>
        <span class="score__part">${logo}<span>${esc(part)}</span></span>
      </header>
      <p class="score__n">${score == null ? "<span>—</span>" : `<span data-count="${score}">0</span>`}<small>/1000</small></p>
      <p class="score__bar" aria-hidden="true" data-bar="${score ?? 0}">${asciiBar(0, 1000)}</p>
      <p class="score__ref">${esc(missing || ref)}</p>
    </article>`;
}

export function renderBench(r) {
  const part = (p, label) => {
    const logo = brandLogo(p.brand);
    if (p.match) return scoreCard({
      key: label, logo, part: p.match.name, score: p.score,
      ref: `${p.ref} = 1000`,
      how: `Detectado em "${p.text}" → ${p.match.name}${p.brand ? " (" + brandName(p.brand) + ")" : ""}. Índice ${p.match.rel} (topo ${p.ref}).`,
    });
    return scoreCard({
      key: label, logo, part: p.text || "não informado", score: null, ref: "",
      missing: p.text ? "modelo fora do banco de peças" : `adicione um item "${label}" nas specs`,
      how: "Sem correspondência em data/hw-db.json.",
    });
  };
  const w = r.weights;
  const fps = r.fps, info = r.fpsInfo || {};
  const axis = Math.max(160, Math.ceil(Math.max(...fps.map((x) => x.fps), 144) / 40) * 40 + 20);
  const pos = (v) => `${((Math.min(v, axis) / axis) * 100).toFixed(2)}%`;
  const marks = [60, 144];
  const gpuName = r.gpu.match?.name || "";
  const cpuName = r.cpu.match?.name || "CPU de topo";

  return `
    <div class="panel__bar"><span><b>BENCH</b>.score</span><span>auto · 0 — 1000</span></div>
    <div class="panel__body bench__body">
      <div class="bench__scores">
        ${part(r.gpu, "GPU")}
        ${part(r.cpu, "CPU")}
        ${scoreCard({
          key: "GERAL", total: true,
          logo: "", part: `peso ${Math.round(w.gpu * 100)}% GPU · ${Math.round(w.cpu * 100)}% CPU`,
          score: r.total, ref: "PC de topo = 1000",
          missing: r.total == null ? "precisa de CPU e GPU reconhecidas" : "",
          how: "Média ponderada para jogos.",
        })}
      </div>

      ${fps.length ? `
      <div class="fps">
        <div class="fps__head"><b>${brandLogo(r.gpu.brand, "brand-logo brand-logo--sm")}${esc(gpuName)} + ${esc(cpuName)} · FPS médio estimado</b><span>${esc(info.settings)}</span></div>
        <div class="fps__rows" role="table" aria-label="FPS médio estimado por resolução">
          ${fps.map((x) => `
            <div class="fps__row" role="row" title="${esc(x.key)} ${esc(x.res)}: ~${x.fps} fps em média">
              <span class="fps__k" role="rowheader"><b>${esc(x.key)}</b><small>${esc(x.res)}</small></span>
              <span class="fps__track" role="cell" aria-label="${x.fps} fps">
                ${marks.map((m) => `<i class="fps__mark" style="left:${pos(m)}" data-m="${m === 144 ? "144Hz" : m}"></i>`).join("")}
                <i class="fps__fill" style="--w:${pos(x.fps)}"></i>
              </span>
              <span class="fps__v" role="cell"><b data-count="${x.fps}">0</b> fps</span>
            </div>`).join("")}
        </div>
        ${info.note ? `<p class="bench__note">${esc(info.note)}</p>` : ""}
      </div>` : `<p class="bench__note">FPS aparece quando a GPU for reconhecida.</p>`}

      <p class="bench__src">fontes: ${r.sources.map((x) => {
        const u = safeUrl(x.url);
        return u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(x.label)}</a>` : esc(x.label);
      }).join(" · ")}</p>
    </div>`;
}

/** Conta os números e enche as barras quando o bloco aparece. */
function animateBench(host) {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const t0 = performance.now(), D = reduce ? 0 : 1100;
  const counts = [...host.querySelectorAll("[data-count]")];
  const bars = [...host.querySelectorAll("[data-bar]")];
  host.classList.remove("is-shown"); void host.offsetWidth; host.classList.add("is-shown");
  const frame = (now) => {
    const p = D ? Math.min(1, (now - t0) / D) : 1;
    const e = 1 - (1 - p) ** 3;
    counts.forEach((el) => (el.textContent = Math.round(+el.dataset.count * e)));
    bars.forEach((el) => (el.textContent = asciiBar(+el.dataset.bar * e, 1000)));
    if (p < 1) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/* O bloco só aparece quando as specs pedem (showBench, controlado pelo painel). */
async function setupBench(specsPromise) {
  const host = $("[data-bench]");
  if (!host) return;
  try {
    const specs = await specsPromise;
    if (!specs || specs.showBench === false) { host.remove(); return; }
    host.hidden = false;
    host.innerHTML = `<div class="panel__body"><p class="loading">&gt; procurando peças<span class="caret">_</span></p></div>`;
    host.innerHTML = renderBench(computeBench(specs, await loadDb()));
    animateBench(host);
  } catch (err) {
    console.warn("[bench]", err);
    host.remove();
  }
}

/* ---------------- storage ---------------- */
const FILE_ICONS = { file: "assets/svg/others/file.svg", zip: "assets/svg/others/zip.svg", exe: "assets/svg/others/exe.svg" };

export function renderStorage(data) {
  return (data.sections || []).map((s) => {
    const files = s.files || [];
    return `
    <section class="panel">
      <div class="panel__bar"><span><b>${esc(s.title)}</b>${esc(s.tag)}</span><span>${files.length} ${files.length === 1 ? "item" : "itens"}</span></div>
      <div class="panel__body files">
        ${files.map((f) => {
          const dl = safeUrl(f.download), link = safeUrl(f.link);
          const dlAttrs = dl ? (f.filename ? `download="${esc(f.filename)}"` : isExternal(dl) ? `target="_blank" rel="noopener"` : "download") : "";
          return `
          <article class="file">
            <img class="file__icon" src="${FILE_ICONS[f.icon] || FILE_ICONS.file}" alt="">
            <div class="file__info"><h3>${esc(f.name)}</h3><p>${esc(f.desc)}</p></div>
            <div class="file__actions">
              ${dl ? (isFs(dl) ? `<button class="btn ih" type="button" data-fsdl="${esc(dl)}" data-name="${esc(f.filename || f.name)}">${icon("download")}<span>Download</span></button>` : `<a class="btn ih" href="${esc(dl)}" ${dlAttrs}>${icon("download")}<span>Download</span></a>`) : ""}
              ${link ? linkButton(f, link, dl) : ""}
            </div>
          </article>`;
        }).join("")}
      </div>
    </section>`;
  }).join("");
}

/* botão secundário: arquivos locais e vídeos do YouTube abrem no popup; o resto em nova aba */
function linkButton(f, link, dl) {
  const label = esc(f.linkLabel || "View");
  if (!isExternal(link) || youtubeId(link)) {
    return `<button class="btn ih" type="button" data-view="${esc(link)}" data-title="${esc(f.name)}" data-dl="${esc(dl)}" data-dlname="${esc(f.filename || "")}">${icon(youtubeId(link) ? "play" : "eye")}<span>${label}</span></button>`;
  }
  return `<a class="btn ih" href="${esc(link)}" target="_blank" rel="noopener">${icon("external-link")}<span>${label}</span></a>`;
}

function youtubeId(u) {
  const m = String(u).match(/(?:youtube\.com\/watch\?[^#]*v=|youtu\.be\/|youtube\.com\/embed\/)([\w-]{11})/);
  return m ? m[1] : null;
}

/* ---------------- popup de visualização ---------------- */
let viewer;
function openViewer({ url, title, dl, dlname }) {
  if (!viewer) {
    viewer = document.createElement("div");
    viewer.className = "modal viewer";
    viewer.innerHTML = `
      <div class="panel viewer__win" role="dialog" aria-modal="true" aria-labelledby="viewer-title">
        <div class="panel__bar">
          <span class="viewer__name"><b id="viewer-title"></b> <span class="viewer__meta"></span></span>
          <span class="viewer__tools">
            <button class="btn btn--icon ih" type="button" data-copy aria-label="Copiar" data-tip="copiar">${icon("copy")}</button>
            <a class="btn btn--icon ih" data-get aria-label="Baixar" data-tip="baixar">${icon("download")}</a>
            <button class="x-btn" type="button" data-close aria-label="Fechar">${icon("x")}</button>
          </span>
        </div>
        <div class="viewer__body"></div>
      </div>`;
    document.body.append(viewer);
    viewer.addEventListener("click", (e) => {
      if (e.target === viewer || e.target.closest("[data-close]")) closeViewer();
      if (e.target.closest("[data-copy]")) {
        const code = viewer.querySelector("code");
        if (code) navigator.clipboard?.writeText(code.textContent).then(() => {
          const b = viewer.querySelector("[data-copy]"); b.dataset.tip = "copiado!"; setTimeout(() => (b.dataset.tip = "copiar"), 1400);
        });
      }
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeViewer(); });
  }
  const body = viewer.querySelector(".viewer__body");
  const get = viewer.querySelector("[data-get]");
  const yt = youtubeId(url);
  viewer.querySelector("#viewer-title").textContent = title;
  const shortName = isFs(url) ? title : url.split("/").pop();
  viewer.querySelector(".viewer__meta").textContent = yt ? "// vídeo" : "// " + shortName;
  viewer.querySelector("[data-copy]").hidden = !!yt;
  get.hidden = !dl;
  get.removeAttribute("data-fsdl");
  if (dl && isFs(dl)) { get.removeAttribute("href"); get.dataset.fsdl = dl; get.dataset.name = dlname || title; }
  else if (dl) { get.href = dl; dlname ? get.setAttribute("download", dlname) : get.removeAttribute("download"); }
  viewer.classList.toggle("viewer--video", !!yt);

  if (yt) {
    const start = (String(url).match(/[?&]t=(\d+)/) || [])[1];
    body.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${yt}?autoplay=1${start ? "&start=" + start : ""}" title="${esc(title)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`;
  } else {
    body.innerHTML = `<p class="loading">&gt; abrindo ${esc(shortName)}<span class="caret">_</span></p>`;
    const load = isFs(url) ? fetchFile(url).then(({ blob }) => blob.text()) : fetch(url).then((r) => (r.ok ? r.text() : Promise.reject(new Error(r.status))));
    load.then((text) => {
      text = text.replace(/\r\n/g, "\n");
      const lines = text.split("\n");
      viewer.querySelector(".viewer__meta").textContent = `// ${shortName} · ${lines.length} linhas`;
      body.innerHTML = `<pre class="viewer__code"><span class="viewer__ln" aria-hidden="true">${lines.map((_, i) => i + 1).join("\n")}</span><code>${esc(text)}</code></pre>`;
    }).catch(() => {
      body.innerHTML = `<p class="loading">&gt; não foi possível abrir este arquivo. <a href="${esc(url)}" target="_blank" rel="noopener">abrir em nova aba</a></p>`;
    });
  }
  viewer.classList.add("is-open");
  document.documentElement.style.overflow = "hidden";
  viewer.querySelector("[data-close]").focus();
}

function closeViewer() {
  if (!viewer?.classList.contains("is-open")) return;
  viewer.classList.remove("is-open");
  document.documentElement.style.overflow = "";
  setTimeout(() => { if (!viewer.classList.contains("is-open")) viewer.querySelector(".viewer__body").innerHTML = ""; }, 260);
}

/* download de arquivos enviados (fs:) */
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-fsdl]");
  if (!b || b.classList.contains("is-busy")) return;
  e.preventDefault();
  const label = b.querySelector("span");
  const old = label?.textContent;
  b.classList.add("is-busy");
  if (label) label.textContent = "baixando…";
  try { await downloadFs(b.dataset.fsdl, b.dataset.name); }
  catch { if (label) label.textContent = "erro"; await new Promise((r) => setTimeout(r, 1500)); }
  b.classList.remove("is-busy");
  if (label) label.textContent = old;
});

document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-view]");
  if (!b) return;
  e.preventDefault();
  openViewer({ url: b.dataset.view, title: b.dataset.title, dl: b.dataset.dl, dlname: b.dataset.dlname });
});

async function mountSite(name, render) {
  const host = $(`[data-render="${name}"]`);
  if (!host) return;
  const data = await loadSite(name);
  host.innerHTML = render(data);
  host.setAttribute("aria-busy", "false");
  host.dataset.source = data.source;
  return data;
}

/* ---------------- views ---------------- */
function setupViews() {
  const el = $("#views");
  if (!el) return;
  readViews().then((n) => { if (el.textContent === "—") el.textContent = compact(n); }).catch(() => {});
  window.addEventListener("nohxx:revealed", async () => {
    try {
      el.textContent = compact(await bumpViews());
    } catch (err) {
      console.warn("[views] Firebase indisponível:", err.message);
    }
  }, { once: true });
}

/* ---------------- console (carregado só quando chamado) ---------------- */
window.addEventListener("nohxx:console", async () => {
  const mod = await import("./console.js");
  mod.open();
});

/* ---------------- perfil: descrição + música ---------------- */
async function setupProfile() {
  const audio = $("#audio");
  if (!audio) return;
  const p = await loadProfile();
  const s = p.song || {};
  const quote = $("#quote");
  if (p.quote && quote) {
    quote.textContent = p.quote;
    quote.dataset.final = p.quote;
  }
  const setLink = (el, text, href) => {
    if (!el) return;
    if (text) el.textContent = text;
    const u = safeUrl(href);
    if (u && !isFs(u)) el.href = u; else el.removeAttribute("href");
  };
  setLink($("#song-name"), s.title, s.trackUrl);
  setLink($("#artist-name"), s.artist, s.artistUrl);
  const art = $(".player__art");
  if (art && s.cover && safeUrl(s.cover)) {
    resolveUrl(s.cover).then((u) => { art.src = u; art.alt = "Capa: " + (s.title || ""); }).catch(() => {});
  }
  if (s.audio && safeUrl(s.audio) && !audio.src.endsWith(s.audio)) {
    try {
      const url = await resolveUrl(s.audio);
      const wasPlaying = !audio.paused;
      audio.src = url;
      if (wasPlaying) audio.play().catch(() => {});
    } catch (err) { console.warn("[profile] áudio indisponível:", err.message); }
  }
}

setupProfile();
setupViews();
// página restaurada do cache do "voltar" do navegador: busca os dados de novo
if (document.querySelector("[data-render]")) {
  window.addEventListener("pageshow", (e) => { if (e.persisted) location.reload(); });
}

setupBench(mountSite("specs", renderSpecs));
mountSite("storage", renderStorage);
