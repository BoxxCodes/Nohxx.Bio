/*
 * dash.js — painel (nx.html). Exige sessão com permissão; sem ela, volta ao site.
 * Abas: Perfil (descrição, música, papel de parede, views + prévia ao vivo), Specs e Storage.
 */
import { signOut } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { loadSite, loadDefault, saveSite, loadProfile, saveProfile, readViews, resetViews } from "./firebase.js";
import { uploadFile, fileMeta, resolveUrl, deleteFile, isFs, fmtSize, MAX_SIZE } from "./files.js";
import { loadDb, computeBench, brandLogo, brandName } from "./bench.js";
import { auth, authReady, wait, esc, icon, userLabel, verifyAdmin } from "./term.js";

const $ = (s, r = document) => r.querySelector(s);
const main = $("#t-main");
let current = null; // editor aberto: { name, dirty, save() }

/* ======================================================================
   Avisos (canto inferior direito)
   ====================================================================== */
const log = (() => {
  const box = $("#toasts");
  function show(html, kind = "", ms = 3200) {
    const t = document.createElement("div");
    t.className = `toast ${kind ? "is-" + kind : ""}`;
    t.innerHTML = `<span>${html}</span>`;
    box.append(t);
    while (box.children.length > 4) box.firstElementChild.remove();
    const close = () => { t.classList.add("is-out"); setTimeout(() => t.remove(), 300); };
    if (ms) setTimeout(close, ms);
    return { t, close };
  }
  return {
    ok: (h) => show(h, "ok"),
    err: (h) => show(h, "err", 5200),
    info: (h) => show(h),
    /** mostra "trabalhando…" enquanto a promessa corre; devolve o resultado */
    async task(label, promise) {
      const { t, close } = show(esc(label) + "…", "busy", 0);
      try {
        const r = await promise;
        t.className = "toast is-ok";
        setTimeout(close, 1400);
        return r;
      } catch (err) {
        t.className = "toast is-err";
        t.firstElementChild.innerHTML = `${esc(label)} — falhou`;
        setTimeout(close, 5200);
        throw err;
      }
    },
  };
})();

/* ======================================================================
   Entrada
   ====================================================================== */
(async function start() {
  await authReady;
  const u = auth.currentUser;
  const ok = u && (await verifyAdmin(u).catch(() => false));
  if (!ok) {
    $("#adm-lock").classList.add("is-denied");
    $("#adm-lock-msg").textContent = "acesso negado — voltando ao site…";
    await wait(1600);
    location.replace("index.html");
    return;
  }
  const name = userLabel(u);
  $("#t-user").textContent = name;
  $("#t-avatar").textContent = name.slice(0, 1);
  document.body.classList.remove("is-locked");
  setupChrome();
  go(location.hash.slice(1) || "profile");
})();

const TABS = [
  ["profile", "user", "Perfil"],
  ["specs", "cpu", "Specs"],
  ["storage", "folder-open", "Storage"],
];

function setupChrome() {
  $("#t-tabs").innerHTML = TABS.map(([id, ic, label]) =>
    `<button class="adm__tab" type="button" data-tab="${id}">${icon(ic)}<span>${label}</span></button>`).join("");
  $("#t-tabs").addEventListener("click", (e) => { const b = e.target.closest("[data-tab]"); if (b) go(b.dataset.tab); });
  $("#t-logout").addEventListener("click", logout);
  window.addEventListener("beforeunload", (e) => { if (current?.dirty) { e.preventDefault(); e.returnValue = ""; } });
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); current?.save?.(); }
  });
}

function go(name) {
  if (!TABS.some(([id]) => id === name)) name = "profile";
  if (current?.dirty && current.name !== name && !confirm("Há alterações não salvas. Continuar mesmo assim?")) return;
  history.replaceState(null, "", "#" + name);
  document.querySelectorAll(".adm__tab").forEach((b) => b.classList.toggle("is-active", b.dataset.tab === name));
  main.onclick = main.oninput = main.onchange = main.onsubmit = null;
  current = null;
  main.scrollTop = 0;
  main.innerHTML = `<p class="adm__loading">carregando…</p>`;
  (name === "profile" ? openProfile() : openEditor(name)).catch(() => {
    main.innerHTML = `<p class="adm__loading t-err">não foi possível carregar.</p>`;
  });
}

async function logout() {
  if (current?.dirty && !confirm("Há alterações não salvas. Sair mesmo assim?")) return;
  current = null;
  await log.task("encerrando sessão", signOut(auth)).catch(() => {});
  location.replace("index.html");
}

function setDirty(ed, on = true) {
  ed.dirty = on;
  $(".ed__dirty", main)?.toggleAttribute("hidden", !on);
}

function toolbar(title, sub, page, extra = "") {
  return `
    <header class="ed__bar">
      <div class="ed__title">
        <h1>${title}</h1>
        <p>${sub} <span class="ed__dirty" hidden>alterações não salvas</span></p>
      </div>
      <div class="ed__tools">
        ${extra}
        ${page ? `<a class="t-btn ih" href="${page}" target="_blank" rel="noopener">${icon("external-link")}<span>ver página</span></a>` : ""}
        <button class="t-btn t-btn--main ih" type="button" data-act="save">${icon("check")}<span>salvar</span></button>
      </div>
    </header>
    <div class="t-uploads" id="t-uploads"></div>`;
}

/* ======================================================================
   Upload: zonas de arrastar-e-soltar + seletor de arquivo
   ====================================================================== */
const drops = {}; // chave -> função(files)

function dropHTML(key, { accept = "", multiple = false, label = "solte arquivos aqui" } = {}) {
  return `
    <div class="drop" data-drop="${key}">
      ${icon("upload")}
      <span>${esc(label)}</span>
      <span class="t-dim">ou</span>
      <label class="t-btn ih">${icon("folder-open")}<span>selecionar</span>
        <input type="file" data-drop-input="${key}" ${accept ? `accept="${accept}"` : ""} ${multiple ? "multiple" : ""} hidden>
      </label>
    </div>`;
}

let dragDepth = 0;
document.addEventListener("dragenter", (e) => { if (e.dataTransfer?.types?.includes("Files")) { dragDepth++; document.body.classList.add("is-dragging"); } });
document.addEventListener("dragleave", () => { if (--dragDepth <= 0) { dragDepth = 0; document.body.classList.remove("is-dragging"); } });
document.addEventListener("dragover", (e) => {
  if (!e.dataTransfer?.types?.includes("Files")) return;
  e.preventDefault();
  document.querySelectorAll("[data-drop].is-drag").forEach((d) => d.classList.remove("is-drag"));
  const zone = e.target.closest?.("[data-drop]");
  zone?.classList.add("is-drag");
  e.dataTransfer.dropEffect = zone ? "copy" : "none";
});
document.addEventListener("drop", (e) => {
  e.preventDefault();
  dragDepth = 0;
  document.body.classList.remove("is-dragging");
  document.querySelectorAll("[data-drop].is-drag").forEach((d) => d.classList.remove("is-drag"));
  const zone = e.target.closest?.("[data-drop]");
  if (zone && e.dataTransfer.files.length) drops[zone.dataset.drop]?.([...e.dataTransfer.files]);
});
document.addEventListener("change", (e) => {
  const input = e.target.closest?.("[data-drop-input]");
  if (input && input.files.length) { drops[input.dataset.dropInput]?.([...input.files]); input.value = ""; }
});

/** Envia com barra de progresso; devolve "fs:id" ou null. */
async function upload(file) {
  if (file.size > MAX_SIZE) {
    log.err(`<b>${esc(file.name)}</b> passa de ${fmtSize(MAX_SIZE)}.`);
    return null;
  }
  const row = document.createElement("div");
  row.className = "up";
  row.innerHTML = `${icon("upload")}<span class="up__name">${esc(file.name)}</span><span class="up__bar"><i></i></span><span class="up__pct">0%</span>`;
  $("#t-uploads")?.append(row);
  const bar = $("i", row), pct = $(".up__pct", row);
  try {
    const ref = await uploadFile(file, (p) => {
      bar.style.width = `${Math.round(p * 100)}%`;
      pct.textContent = `${Math.round(p * 100)}%`;
    });
    row.classList.add("is-done");
    setTimeout(() => row.remove(), 2000);
    return ref;
  } catch {
    row.classList.add("is-fail");
    pct.textContent = "erro";
    log.err(`falha ao enviar <b>${esc(file.name)}</b>.`);
    setTimeout(() => row.remove(), 5000);
    return null;
  }
}

/** apaga do armazenamento os arquivos que saíram dos dados salvos */
async function purge(ed) {
  const used = new Set(JSON.stringify(ed.sections ?? ed.data).match(/fs:[a-z0-9]+/g) || []);
  const gone = [...new Set(ed.trash.filter((r) => isFs(r) && !used.has(r)))];
  ed.trash = [];
  for (const r of gone) await deleteFile(r).catch(() => {});
}

function fieldHTML(f, value, path) {
  const cls = `ed__f ${f.grow ? "ed__f--grow" : ""}`;
  if (f.type === "bool") return `<label class="${cls} ed__f--bool"><input type="checkbox" data-path="${path}" ${value ? "checked" : ""}><span>${f.label}</span></label>`;
  if (f.type === "select") return `<label class="${cls}"><span>${f.label}</span><select data-path="${path}">${f.options.map((o) => `<option ${o === value ? "selected" : ""}>${o}</option>`).join("")}</select></label>`;
  if (f.type === "textarea") return `<label class="${cls} ed__f--area"><span>${f.label}</span><textarea data-path="${path}" rows="${f.rows || 3}" maxlength="${f.max || 300}" spellcheck="false">${esc(value)}</textarea></label>`;
  return `<label class="${cls}" ${f.size ? `style="--w:${f.size}ch"` : ""}><span>${f.label}</span><input data-path="${path}" value="${esc(value)}" spellcheck="false" ${f.placeholder ? `placeholder="${esc(f.placeholder)}"` : ""}></label>`;
}

function setPath(obj, path, value) {
  const keys = path.split(".");
  let o = obj;
  for (let k = 0; k < keys.length - 1; k++) o = o[keys[k]] ??= {};
  o[keys.at(-1)] = value;
}

/* ======================================================================
   Perfil: descrição, música, papel de parede, views + prévia ao vivo
   ====================================================================== */
const VIDEO_EXT = /\.(webm|mp4|m4v|mov|ogv)(\?|#|$)/i;
const wallKind = (wp) => (!wp?.url ? "" : wp.kind === "video" || wp.kind === "image" ? wp.kind : VIDEO_EXT.test(wp.url) ? "video" : "image");

// a prévia (index.html?preview=1) avisa quando está pronta para receber o rascunho
window.addEventListener("message", (e) => {
  if (e.origin === location.origin && e.data?.nx === "preview-ready") current?.onPreviewReady?.(e.source);
});

async function openProfile() {
  const [data, views] = await Promise.all([loadProfile(), readViews().catch(() => 0)]);
  const ed = {
    name: "profile", dirty: false, trash: [], views,
    data: { quote: data.quote || "", song: { ...data.song }, wallpaper: { url: data.wallpaper?.url || "", kind: data.wallpaper?.kind || "" } },
  };
  current = ed;

  main.innerHTML = `
    ${toolbar("Perfil", "descrição, música, papel de parede e views", "index.html")}
    <div class="pf-grid">
      <div class="pf-col" id="pf-form"></div>
      <aside class="pv" aria-label="Prévia do perfil">
        <div class="pv__bar">
          <h2>prévia ao vivo</h2>
          <div class="pv__seg" role="group" aria-label="Tamanho da prévia">
            <button type="button" data-pv="desktop" aria-pressed="true">desktop</button>
            <button type="button" data-pv="mobile" aria-pressed="false">celular</button>
          </div>
        </div>
        <div class="pv__frame" id="pv-frame"><iframe src="index.html?preview=1" title="Prévia do perfil" tabindex="-1" loading="eager"></iframe></div>
        <p class="pv__note">mostra o rascunho — só vai para o site ao salvar.</p>
      </aside>
    </div>`;

  /* ---- prévia ---- */
  const frame = $("#pv-frame"), iframe = $("iframe", frame);
  const fit = () => {
    const pw = parseFloat(getComputedStyle(frame).getPropertyValue("--pw")) || 1280;
    frame.style.setProperty("--k", (frame.clientWidth / pw).toFixed(4));
  };
  new ResizeObserver(fit).observe(frame);
  frame.addEventListener("transitionend", fit);
  let pvTimer = 0;
  ed.post = (now) => {
    clearTimeout(pvTimer);
    pvTimer = setTimeout(() => {
      iframe.contentWindow?.postMessage({ nx: "preview", profile: structuredClone(ed.data), views: ed.views }, location.origin);
    }, now ? 0 : 160);
  };
  ed.onPreviewReady = (src) => {
    if (src !== iframe.contentWindow) return;
    frame.classList.add("is-ready");
    ed.post(true);
  };

  /* ---- formulário ---- */
  const form = $("#pf-form");
  ed.render = () => {
    const s = ed.data.song, wp = ed.data.wallpaper, kind = wallKind(wp);
    form.innerHTML = `
      <section class="ed__sec">
        <h2 class="ed__lg">Descrição</h2>
        ${fieldHTML({ label: "frase do perfil", type: "textarea", grow: true, max: 300 }, ed.data.quote, "quote")}
      </section>

      <section class="ed__sec">
        <h2 class="ed__lg">Música</h2>
        <div class="pf">
          <div class="pf__media">
            <div class="pf__cover" data-drop="cover">
              <img data-res="cover" alt="Capa">
              <span class="pf__hint">${icon("upload")} arraste</span>
            </div>
            <label class="t-btn ih">${icon("folder-open")}<span>trocar capa</span><input type="file" accept="image/*" data-drop-input="cover" hidden></label>
          </div>
          <div class="pf__fields">
            <div class="ed__row">
              ${fieldHTML({ label: "título", grow: true }, s.title, "song.title")}
              ${fieldHTML({ label: "artista", grow: true }, s.artist, "song.artist")}
            </div>
            <div class="ed__row">
              ${fieldHTML({ label: "link da faixa", grow: true, placeholder: "https://open.spotify.com/track/..." }, s.trackUrl, "song.trackUrl")}
              ${fieldHTML({ label: "link do artista", grow: true, placeholder: "https://open.spotify.com/artist/..." }, s.artistUrl, "song.artistUrl")}
            </div>
            <div class="pf__audio">
              <audio controls preload="none" data-res="audio"></audio>
              <span class="ed__fs t-dim" data-audio-meta>${isFs(s.audio) ? "arquivo enviado" : esc(s.audio)}</span>
            </div>
            ${dropHTML("audio", { accept: "audio/*", label: "trocar áudio (mp3, ogg, opus, wav…)" })}
          </div>
        </div>
      </section>

      <section class="ed__sec">
        <h2 class="ed__lg">Papel de parede</h2>
        <div class="wp">
          <div class="wp__thumb" id="wp-thumb"><span>${kind ? (kind === "video" ? "vídeo" : "imagem") : "padrão"}</span></div>
          <div class="wp__body">
            <div class="wp__url">
              ${fieldHTML({ label: "link (webm, mp4, jpg, png, gif, webp)", placeholder: "https://… ou deixe vazio para o padrão" }, isFs(wp.url) ? "" : wp.url, "wallpaper.url")}
              <button class="t-btn ih" type="button" data-act="wp-default" ${wp.url ? "" : "disabled"}>${icon("refresh-cw")}<span>padrão</span></button>
            </div>
            ${isFs(wp.url) ? `<span class="ed__fs" data-fs="${esc(wp.url)}">${icon("hard-drive-download")} carregando…</span>` : ""}
            ${dropHTML("wallpaper", { accept: "image/*,video/webm,video/mp4", label: "ou envie um arquivo" })}
          </div>
        </div>
      </section>

      <section class="ed__sec">
        <h2 class="ed__lg">Views</h2>
        <div class="vw">
          <p class="vw__n" id="t-vn">${ed.views.toLocaleString("pt-BR")}</p>
          <span class="t-dim">visitas totais<br>(uma por sessão)</span>
          <form class="vw__set" id="t-vset">
            <label class="t-field"><input name="n" type="number" min="0" step="1" value="${ed.views}" aria-label="Novo valor"></label>
            <button class="t-btn ih" type="submit">${icon("check")}<span>definir</span></button>
            <button class="t-btn t-btn--danger ih" type="button" data-act="zero">${icon("refresh-cw")}<span>zerar</span></button>
          </form>
        </div>
      </section>`;

    resolveUrl(s.cover).then((u) => { const img = $('[data-res="cover"]', form); if (img) img.src = u; }).catch(() => {});
    resolveUrl(s.audio).then((u) => { const a = $('[data-res="audio"]', form); if (a) a.src = u; }).catch(() => {});
    if (isFs(s.audio)) fileMeta(s.audio).then((m) => { const el = $("[data-audio-meta]", form); if (el && m) el.textContent = `${m.name} · ${fmtSize(m.size)}`; }).catch(() => {});
    hydrateFsMeta(form);
    thumb();
    ed.post();
  };

  // miniatura do papel de parede
  let thumbRef = null;
  const thumb = async () => {
    const box = $("#wp-thumb", form);
    if (!box) return;
    const wp = ed.data.wallpaper, kind = wallKind(wp);
    const label = kind ? (kind === "video" ? "vídeo" : "imagem") : "padrão";
    box.lastElementChild.textContent = label;
    const ref = wp.url || "assets/backgrounds/within-monochrome.webm";
    if (thumbRef === ref && box.querySelector("img,video")) return;
    thumbRef = ref;
    box.querySelector("img,video")?.remove();
    let url;
    try { url = await resolveUrl(ref); } catch { return; }
    if (thumbRef !== ref) return;
    const el = document.createElement(kind === "image" ? "img" : "video");
    if (el.tagName === "VIDEO") Object.assign(el, { muted: true, loop: true, autoplay: true, playsInline: true });
    el.alt = "";
    el.src = url;
    box.prepend(el);
  };

  ed.save = async () => {
    try {
      await log.task("salvando perfil", saveProfile(ed.data));
      setDirty(ed, false);
      await purge(ed);
      log.ok("perfil publicado.");
    } catch { log.err("não foi possível salvar."); }
  };

  const replace = (key, ok, what) => async ([f]) => {
    if (!f) return;
    if (!ok(f)) return log.err(`<b>${esc(f.name)}</b> não parece ser ${what}.`);
    const ref = await upload(f);
    if (!ref) return;
    if (key === "wallpaper") {
      ed.trash.push(ed.data.wallpaper.url);
      ed.data.wallpaper = { url: ref, kind: f.type.startsWith("video/") ? "video" : "image" };
    } else {
      ed.trash.push(ed.data.song[key]);
      ed.data.song[key] = ref;
    }
    ed.render();
    await ed.save(); // salva na hora para não deixar arquivo solto
  };
  drops.cover = replace("cover", (f) => f.type.startsWith("image/"), "uma imagem");
  drops.audio = replace("audio", (f) => f.type.startsWith("audio/"), "um áudio");
  drops.wallpaper = replace("wallpaper", (f) => /^(image|video)\//.test(f.type), "uma imagem ou vídeo");

  main.oninput = (e) => {
    const el = e.target.closest("[data-path]");
    if (!el) return;
    if (el.dataset.path === "wallpaper.url") {
      if (isFs(ed.data.wallpaper.url)) ed.trash.push(ed.data.wallpaper.url);
      ed.data.wallpaper = { url: el.value.trim(), kind: "" };
      $('[data-act="wp-default"]', form).disabled = !ed.data.wallpaper.url;
      $("[data-fs]", form)?.remove();
      clearTimeout(ed.thumbTimer);
      ed.thumbTimer = setTimeout(thumb, 400);
    } else {
      setPath(ed.data, el.dataset.path, el.value);
    }
    setDirty(ed);
    ed.post();
  };

  const applyViews = async (n) => {
    try {
      await log.task(`views = ${n}`, resetViews(n));
      ed.views = n;
      $("#t-vn").textContent = n.toLocaleString("pt-BR");
      $('#t-vset [name="n"]').value = n;
      ed.post(true);
    } catch { /* aviso já mostrado */ }
  };
  main.onsubmit = (e) => {
    if (e.target.id !== "t-vset") return;
    e.preventDefault();
    applyViews(Math.max(0, parseInt(new FormData(e.target).get("n"), 10) || 0));
  };

  main.onclick = (e) => {
    const pv = e.target.closest("[data-pv]");
    if (pv) {
      frame.classList.toggle("is-mobile", pv.dataset.pv === "mobile");
      document.querySelectorAll("[data-pv]").forEach((b) => b.setAttribute("aria-pressed", b === pv));
      requestAnimationFrame(fit);
      return;
    }
    const b = e.target.closest("[data-act]");
    if (!b) return;
    if (b.dataset.act === "save") return ed.save();
    if (b.dataset.act === "zero") return confirm("Zerar o contador de views?") && applyViews(0);
    if (b.dataset.act === "wp-default") {
      ed.trash.push(ed.data.wallpaper.url);
      ed.data.wallpaper = { url: "", kind: "" };
      setDirty(ed);
      ed.render();
    }
  };

  ed.render();
}

function hydrateFsMeta(root = main) {
  root.querySelectorAll("[data-fs]").forEach(async (el) => {
    const meta = await fileMeta(el.dataset.fs).catch(() => null);
    el.innerHTML = meta
      ? `${icon("hard-drive-download")} <b>${esc(meta.name)}</b> <span class="t-dim">· ${fmtSize(meta.size)} · enviado</span>`
      : `<span class="t-err">arquivo não encontrado</span>`;
  });
}

/* ======================================================================
   Editor genérico (specs / storage)
   ====================================================================== */
const TEXT_EXT = /\.(cfg|txt|ini|json|md|log|bat|ps1|sh|xml|yml|yaml|csv|vcfg)$/i;
const ZIP_EXT = /\.(zip|rar|7z|tar|gz)$/i;
const ext = (n) => (n.match(/\.([^.]+)$/)?.[1] || "file").toUpperCase();

function itemFromFile(file, ref) {
  const text = TEXT_EXT.test(file.name) || (file.type.startsWith("text/") && file.size < 1048576);
  return {
    name: file.name,
    desc: `${ext(file.name)} · ${fmtSize(file.size)}`,
    icon: ZIP_EXT.test(file.name) ? "zip" : /\.(exe|msi)$/i.test(file.name) ? "exe" : "file",
    download: ref, filename: file.name,
    link: text ? ref : "", linkLabel: text ? "View" : "",
  };
}

const SCHEMAS = {
  specs: {
    title: "Specs", sub: "página My Specs", page: "configs.html",
    section: [
      { key: "title", label: "título", size: 12 },
      { key: "tag", label: "tag", size: 10 },
      { key: "meta", label: "meta", size: 14 },
      { key: "wide", label: "largura total", type: "bool" },
    ],
    list: "items", itemName: "linha",
    item: [
      { key: "k", label: "chave", size: 18 },
      { key: "v", label: "valor", grow: true },
    ],
    newSection: () => ({ title: "NOVA SEÇÃO", tag: ".sys", meta: "", wide: false, items: [{ k: "", v: "" }] }),
    newItem: () => ({ k: "", v: "" }),
  },
  storage: {
    title: "Storage", sub: "página My Storage", page: "storage.html", uploads: true,
    section: [
      { key: "title", label: "título", size: 14 },
      { key: "tag", label: "tag", size: 12 },
    ],
    list: "files", itemName: "link manual", card: true,
    item: [
      { key: "name", label: "nome", grow: true },
      { key: "desc", label: "descrição", grow: true },
      { key: "icon", label: "ícone", type: "select", options: ["file", "zip", "exe"] },
      { key: "download", label: "download", grow: true, placeholder: "arquivo enviado ou https://..." },
      { key: "filename", label: "salvar como", size: 22, placeholder: "vazio = abre o link" },
      { key: "link", label: "view / tutorial", grow: true, placeholder: "arquivo de texto, YouTube ou https://..." },
      { key: "linkLabel", label: "rótulo", size: 10 },
    ],
    newSection: () => ({ title: "~/storage", tag: "/novo", files: [] }),
    newItem: () => ({ name: "novo-item", desc: "", icon: "file", download: "", filename: "", link: "", linkLabel: "View" }),
  },
};

async function openEditor(name) {
  const schema = SCHEMAS[name];
  const data = await loadSite(name);
  const ed = { name, schema, sections: structuredClone(data.sections || []), dirty: false, trash: [] };
  // specs: o bloco de score só aparece na página se estiver ligado aqui
  if (name === "specs") ed.extra = { showBench: data.showBench !== false };
  current = ed;

  main.innerHTML = `${toolbar(schema.title, schema.sub, schema.page,
    `<button class="t-btn t-btn--ghost ih" type="button" data-act="defaults">${icon("refresh-cw")}<span>padrão</span></button>`)}
    <div id="ed-body"></div>`;
  const body = $("#ed-body");

  ed.render = () => {
    body.innerHTML = `
      ${name === "specs" ? `<section class="ed__sec ed__bench">
        <label class="t-switch"><input type="checkbox" data-bench-show ${ed.extra.showBench ? "checked" : ""}><span class="t-switch__ui" aria-hidden="true"></span><span>exibir o bloco <b>Score</b> na página</span></label>
        <div class="ed__detect" id="ed-detect" aria-live="polite"></div>
      </section>` : ""}
      ${ed.sections.map((s, i) => sectionHTML(schema, s, i, ed.sections.length)).join("")}
      <button class="t-btn ih" type="button" data-act="add-section">${icon("plus")}<span>nova seção</span></button>`;
    if (name === "specs") detectParts(ed);
    if (schema.uploads) ed.sections.forEach((_, i) => registerSectionDrop(ed, i));
    hydrateFsMeta(body);
  };

  ed.save = async () => {
    try {
      await log.task(`salvando ${name}`, saveSite(name, ed.sections, ed.extra));
      setDirty(ed, false);
      await purge(ed);
      ed.render();
      log.ok(`${schema.title} publicado.`);
    } catch { log.err("não foi possível salvar."); }
  };

  main.oninput = (e) => {
    const sw = e.target.closest("[data-bench-show]");
    if (sw && ed.extra) {
      if (ed.extra.showBench === sw.checked) return;
      ed.extra.showBench = sw.checked;
      setDirty(ed);
      return;
    }
    const el = e.target.closest("[data-path]");
    if (!el) return;
    setPath(ed.sections, el.dataset.path, el.type === "checkbox" ? el.checked : el.value);
    setDirty(ed);
    if (name === "specs") detectParts(ed);
  };
  main.onchange = main.oninput;

  main.onclick = async (e) => {
    const b = e.target.closest("[data-act]");
    if (!b) return;
    const i = +b.dataset.i, j = +b.dataset.j, list = schema.list, S = ed.sections;
    switch (b.dataset.act) {
      case "save": return ed.save();
      case "add-section": S.push(schema.newSection()); break;
      case "del-section": {
        if (!confirm(`Remover a seção "${S[i].title}${S[i].tag}"?`)) return;
        (S[i][list] || []).forEach((it) => ed.trash.push(it.download, it.link));
        S.splice(i, 1);
        break;
      }
      case "up-section": if (i > 0) [S[i - 1], S[i]] = [S[i], S[i - 1]]; break;
      case "down-section": if (i < S.length - 1) [S[i + 1], S[i]] = [S[i], S[i + 1]]; break;
      case "add-item": (S[i][list] ||= []).push(schema.newItem()); break;
      case "del-item": {
        const it = S[i][list][j];
        if (schema.uploads && (isFs(it.download) || isFs(it.link)) && !confirm(`Remover "${it.name}"? O arquivo enviado também será apagado ao salvar.`)) return;
        ed.trash.push(it.download, it.link);
        S[i][list].splice(j, 1);
        break;
      }
      case "up-item": if (j > 0) [S[i][list][j - 1], S[i][list][j]] = [S[i][list][j], S[i][list][j - 1]]; break;
      case "down-item": if (j < S[i][list].length - 1) [S[i][list][j + 1], S[i][list][j]] = [S[i][list][j], S[i][list][j + 1]]; break;
      case "defaults":
        if (!confirm("Carregar os valores padrão do projeto? (só vale depois de salvar)")) return;
        ed.sections = structuredClone((await loadDefault(name)).sections);
        break;
      default: return;
    }
    setDirty(ed);
    ed.render();
  };

  ed.render();
}

/* Mostra, enquanto edita, qual CPU/GPU o score vai reconhecer e com que nota. */
let detectTimer = 0;
function detectParts(ed) {
  clearTimeout(detectTimer);
  detectTimer = setTimeout(async () => {
    const box = $("#ed-detect");
    if (!box) return;
    try {
      const r = computeBench({ sections: ed.sections }, await loadDb());
      const row = (p, label) => p.match
        ? `<span class="det is-ok">${brandLogo(p.brand, "det__logo")}<b>${label}</b> ${esc(p.match.name)} <i>${p.score}</i></span>`
        : `<span class="det is-miss">${brandLogo(p.brand, "det__logo")}<b>${label}</b> ${p.text ? `"${esc(p.text)}" não reconhecida${p.brand ? " · " + brandName(p.brand) : ""}` : "sem item " + label}</span>`;
      box.innerHTML = `${row(r.gpu, "GPU")} ${row(r.cpu, "CPU")}${r.total != null ? ` <span class="det"><b>GERAL</b> <i>${r.total}</i></span>` : ""}`;
    } catch {
      box.innerHTML = `<span class="t-dim">score automático indisponível.</span>`;
    }
  }, 150);
}

function registerSectionDrop(ed, i) {
  drops[`sec:${i}`] = async (files) => {
    let added = false;
    for (const f of files) {
      const ref = await upload(f);
      if (!ref) continue;
      const sec = ed.sections[i] || ed.sections.at(-1);
      (sec.files ||= []).push(itemFromFile(f, ref));
      added = true;
      ed.render();
    }
    if (added) await ed.save(); // salva na hora para não deixar arquivo solto
  };
}

function registerItemDrop(ed, i, j) {
  drops[`item:${i}:${j}`] = async ([f]) => {
    if (!f) return;
    const ref = await upload(f);
    if (!ref) return;
    const it = ed.sections[i].files[j];
    const sameView = it.link && it.link === it.download;
    ed.trash.push(it.download);
    if (sameView) ed.trash.push(it.link);
    const fresh = itemFromFile(f, ref);
    Object.assign(it, { download: ref, filename: f.name, desc: it.desc || fresh.desc });
    if (sameView || (!it.link && fresh.link)) Object.assign(it, { link: fresh.link, linkLabel: it.linkLabel || "View" });
    ed.render();
    await ed.save();
  };
}

function sectionHTML(schema, s, i, total) {
  const list = s[schema.list] || [];
  if (schema.uploads) list.forEach((_, j) => registerItemDrop(current, i, j));
  return `
    <section class="ed__sec">
      <div class="ed__row ed__row--head">
        ${schema.section.map((f) => fieldHTML(f, s[f.key], `${i}.${f.key}`)).join("")}
        <span class="ed__ops">
          ${opBtn("up-section", i, null, "↑", i === 0)}${opBtn("down-section", i, null, "↓", i === total - 1)}
          <button class="t-ico t-ico--danger" type="button" data-act="del-section" data-i="${i}" aria-label="Remover seção">${icon("delete")}</button>
        </span>
      </div>
      <div class="ed__items ${schema.card ? "ed__items--cards" : ""}">
        ${list.map((it, j) => `
          <div class="ed__row ed__item" ${schema.uploads ? `data-drop="item:${i}:${j}"` : ""}>
            <span class="ed__idx">${String(j + 1).padStart(2, "0")}</span>
            ${schema.item.map((f) => fieldHTML(f, it[f.key], `${i}.${schema.list}.${j}.${f.key}`)).join("")}
            <span class="ed__ops">
              ${opBtn("up-item", i, j, "↑", j === 0)}${opBtn("down-item", i, j, "↓", j === list.length - 1)}
              <button class="t-ico t-ico--danger" type="button" data-act="del-item" data-i="${i}" data-j="${j}" aria-label="Remover">${icon("delete")}</button>
            </span>
            ${schema.uploads ? `
              <div class="ed__fsrow">
                ${isFs(it.download) ? `<span class="ed__fs" data-fs="${esc(it.download)}">${icon("hard-drive-download")} carregando…</span>` : `<span>${it.download ? "link externo" : "sem arquivo"}</span>`}
                <label class="t-btn t-btn--ghost ih">${icon("upload")}<span>${isFs(it.download) ? "substituir" : "enviar"} arquivo</span>
                  <input type="file" data-drop-input="item:${i}:${j}" hidden>
                </label>
              </div>` : ""}
          </div>`).join("")}
      </div>
      <div class="ed__foot">
        <button class="t-btn t-btn--ghost ih" type="button" data-act="add-item" data-i="${i}">${icon("plus")}<span>${schema.itemName}</span></button>
        ${schema.uploads ? dropHTML(`sec:${i}`, { multiple: true, label: "arraste arquivos para esta seção" }) : ""}
      </div>
    </section>`;
}

function opBtn(act, i, j, glyph, disabled) {
  return `<button class="t-ico" type="button" data-act="${act}" data-i="${i}" ${j !== null ? `data-j="${j}"` : ""} ${disabled ? "disabled" : ""} aria-label="${act}">${glyph}</button>`;
}
