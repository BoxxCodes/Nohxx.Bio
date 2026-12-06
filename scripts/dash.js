/*
 * dash.js — painel (nx.html). Exige sessão com permissão; sem ela, volta ao site.
 */
import { signOut } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { loadSite, loadDefault, saveSite, loadProfile, saveProfile, readViews, resetViews } from "./firebase.js";
import { uploadFile, fileMeta, resolveUrl, deleteFile, isFs, fmtSize, MAX_SIZE } from "./files.js";
import { loadDb, computeBench, brandLogo, brandName } from "./bench.js";
import { auth, authReady, wait, esc, icon, userLabel, verifyAdmin, createTerm, BANNER } from "./term.js";

const $ = (s, r = document) => r.querySelector(s);
const term = createTerm($("#t-out"), $("#t-log"));
const main = $("#t-main");
let current = null; // editor aberto: { name, dirty, save() }

/* ======================================================================
   Entrada
   ====================================================================== */
(async function start() {
  term.print(`<pre class="t-banner t-banner--sm">${esc(BANNER)}</pre>`);
  await term.task("restaurando sessão", authReady);
  const u = auth.currentUser;
  const ok = u && (await term.task("verificando permissões", verifyAdmin(u)).catch(() => false));
  if (!ok) {
    $("#t-state").textContent = "LOCKED";
    term.print(`<span class="t-big t-err">ACCESS DENIED</span>`);
    main.innerHTML = `<p class="t-dim">sem sessão válida. voltando ao site…</p>`;
    await wait(2200);
    location.replace("index.html");
    return;
  }
  document.body.classList.add("is-root");
  $("#t-state").textContent = "ROOT";
  $("#t-user").textContent = userLabel(u);
  term.print(`<span class="t-ok">✓</span> acesso liberado — <b>${esc(userLabel(u))}</b>. digite <b>help</b> ou use as abas.`);
  setupChrome();
  run(location.hash.slice(1) || "specs");
})();

const TABS = [
  ["specs", "cpu", "specs"],
  ["storage", "folder-open", "storage"],
  ["profile", "audio-lines", "música & descrição"],
  ["views", "eye", "views"],
];

function setupChrome() {
  $("#t-tabs").innerHTML = TABS.map(([id, ic, name], i) =>
    `<button class="t-tab ih" data-tab="${id}">${icon(ic)}<span>[${i + 1}] ${name}</span></button>`).join("");
  $("#t-tabs").addEventListener("click", (e) => { const b = e.target.closest("[data-tab]"); if (b) run(b.dataset.tab); });
  $("#t-logout").addEventListener("click", () => run("logout"));
  $("#t-cmd").addEventListener("submit", (e) => {
    e.preventDefault();
    const input = $("#t-cmd input");
    const v = input.value.trim();
    input.value = "";
    if (v) { term.print(`<span class="t-prompt">$</span> ${esc(v)}`, "t-echo"); run(v); }
  });
  window.addEventListener("beforeunload", (e) => { if (current?.dirty) { e.preventDefault(); e.returnValue = ""; } });
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); current?.save?.(); }
  });
}

const HELP = [
  ["specs", "editar a página My Specs"],
  ["storage", "arquivos da página My Storage (upload)"],
  ["profile", "música e descrição do perfil"],
  ["views", "contador de visitas"],
  ["save", "salvar (ou Ctrl+S)"],
  ["clear", "limpar o log"],
  ["site", "abrir o site"],
  ["logout", "encerrar a sessão"],
];

async function run(command) {
  const c = command.toLowerCase().trim();
  const go = (name, fn) => {
    if (current?.dirty && current.name !== name && !confirm("Há alterações não salvas. Continuar mesmo assim?")) return;
    view(name);
    fn();
  };
  switch (c) {
    case "1": case "specs": return go("specs", () => openEditor("specs"));
    case "2": case "storage": return go("storage", () => openEditor("storage"));
    case "3": case "profile": return go("profile", openProfile);
    case "4": case "views": return go("views", openViews);
    case "save": return current?.save ? current.save() : term.print(`<span class="t-dim">nada para salvar aqui.</span>`);
    case "help": return term.print(HELP.map(([k, d]) => `<b>${k.padEnd(8)}</b> <span class="t-dim">${d}</span>`).join("<br>"), "t-pre");
    case "clear": $("#t-out").innerHTML = ""; return;
    case "site": return window.open("index.html", "_blank");
    case "logout": case "exit":
      if (current?.dirty && !confirm("Há alterações não salvas. Sair mesmo assim?")) return;
      current = null;
      await term.task("encerrando sessão", signOut(auth));
      location.replace("index.html");
      return;
    default: term.print(`<span class="t-err">comando não encontrado:</span> ${esc(command)}`);
  }
}

function view(name) {
  history.replaceState(null, "", "#" + name);
  document.querySelectorAll(".t-tab").forEach((b) => b.classList.toggle("is-active", b.dataset.tab === name));
  main.onclick = main.oninput = main.onchange = null;
  current = null;
  main.scrollTop = 0;
}

function markDirty(ed) {
  if (ed.dirty) return;
  ed.dirty = true;
  $(".ed__dirty", main)?.removeAttribute("hidden");
}

/* ======================================================================
   Upload: zonas de arrastar-e-soltar + seletor de arquivo
   ====================================================================== */
const drops = {}; // chave -> função(files)

function dropHTML(key, { accept = "", multiple = false, label = "solte arquivos aqui", compact = false } = {}) {
  return `
    <div class="drop ${compact ? "drop--compact" : ""}" data-drop="${key}">
      ${icon("upload")}
      <span class="drop__label">${esc(label)}</span>
      <span class="t-dim">ou</span>
      <label class="t-btn ih">${icon("folder-open")}<span>selecionar</span>
        <input type="file" data-drop-input="${key}" ${accept ? `accept="${accept}"` : ""} ${multiple ? "multiple" : ""} hidden>
      </label>
    </div>`;
}

// eventos globais de arrastar (delegados)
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

/** Envia com barra de progresso no topo; devolve "fs:id" ou null. */
async function upload(file) {
  if (file.size > MAX_SIZE) {
    term.print(`<span class="t-err">${esc(file.name)}</span> passa de ${fmtSize(MAX_SIZE)}.`);
    return null;
  }
  const list = $("#t-uploads");
  const row = document.createElement("div");
  row.className = "up";
  row.innerHTML = `${icon("upload")}<span class="up__name">${esc(file.name)}</span><span class="up__bar"><i></i></span><span class="up__pct">0%</span>`;
  list.append(row);
  const bar = $("i", row), pct = $(".up__pct", row);
  try {
    const ref = await term.task(`upload ${file.name} (${fmtSize(file.size)})`, uploadFile(file, (p) => {
      bar.style.width = `${Math.round(p * 100)}%`;
      pct.textContent = `${Math.round(p * 100)}%`;
    }));
    row.classList.add("is-done");
    setTimeout(() => row.remove(), 2500);
    return ref;
  } catch {
    row.classList.add("is-fail");
    pct.textContent = "erro";
    setTimeout(() => row.remove(), 5000);
    return null;
  }
}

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

/* ======================================================================
   Editor genérico (specs / storage)
   ====================================================================== */
const SCHEMAS = {
  specs: {
    title: "SPECS", page: "configs.html",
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
    title: "STORAGE", page: "storage.html", uploads: true,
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
  main.innerHTML = `<p class="t-dim">carregando ${name}…</p>`;
  const data = await term.task(`lendo site/${name}`, loadSite(name));
  const ed = { name, schema, sections: structuredClone(data.sections || []), dirty: false, trash: [] };
  // specs: o bloco de score só aparece na página se estiver ligado aqui
  if (name === "specs") ed.extra = { showBench: data.showBench !== false };
  current = ed;

  ed.render = () => {
    main.innerHTML = `
      ${toolbar(schema.title, `${ed.sections.length} seções`, ed.dirty, schema.page, `<button class="t-btn ih" data-act="add-section">${icon("plus")}<span>seção</span></button>
        <button class="t-btn ih" data-act="defaults">${icon("refresh-cw")}<span>padrão</span></button>`)}
      ${name === "specs" ? `<div class="ed__bench">
        <label class="t-switch"><input type="checkbox" data-bench-show ${ed.extra.showBench ? "checked" : ""}><span class="t-switch__ui" aria-hidden="true"></span><span>exibir o bloco <b>Score</b> na página My Specs</span></label>
        <div class="ed__detect" id="ed-detect" aria-live="polite"></div>
      </div>` : ""}
      ${ed.sections.map((s, i) => sectionHTML(schema, s, i, ed.sections.length)).join("")}`;
    if (name === "specs") detectParts(ed);
    if (schema.uploads) ed.sections.forEach((_, i) => registerSectionDrop(ed, i));
    hydrateFsMeta();
  };

  ed.save = async () => {
    try {
      await term.task(`gravando site/${name}`, saveSite(name, ed.sections, ed.extra));
      ed.dirty = false;
      await purge(ed);
      ed.render();
      term.print(`<span class="t-ok">✓</span> ${name} publicado.`);
    } catch { term.print(`<span class="t-err">não foi possível salvar.</span>`); }
  };

  main.oninput = (e) => {
    const sw = e.target.closest("[data-bench-show]");
    if (sw && ed.extra) {
      if (ed.extra.showBench === sw.checked) return;
      ed.extra.showBench = sw.checked;
      term.print(`<span class="t-dim">score na página: ${sw.checked ? "visível" : "oculto"} (salve para publicar)</span>`);
      markDirty(ed);
      return;
    }
    const el = e.target.closest("[data-path]");
    if (!el) return;
    setPath(ed.sections, el.dataset.path, el.type === "checkbox" ? el.checked : el.value);
    markDirty(ed);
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
    markDirty(ed);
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
        ? `<span class="det is-ok">${brandLogo(p.brand, "det__logo")}<b>${label}</b> ${esc(p.match.name)} <i>${p.score}/1000</i></span>`
        : `<span class="det is-miss">${brandLogo(p.brand, "det__logo")}<b>${label}</b> ${p.text ? `"${esc(p.text)}" não reconhecida${p.brand ? " · marca " + brandName(p.brand) : ""}` : "sem item " + label}</span>`;
      box.innerHTML = `<span class="t-dim">score automático:</span> ${row(r.gpu, "GPU")} ${row(r.cpu, "CPU")}${r.total != null ? ` <span class="det"><b>GERAL</b> <i>${r.total}/1000</i></span>` : ""}`;
    } catch {
      box.innerHTML = `<span class="t-dim">score automático indisponível.</span>`;
    }
  }, 150);
}

function registerSectionDrop(ed, i) {
  drops[`sec:${i}`] = async (files) => {
    for (const f of files) {
      const ref = await upload(f);
      if (!ref) continue;
      const sec = ed.sections[i] || ed.sections.at(-1);
      (sec.files ||= []).push(itemFromFile(f, ref));
      ed.dirty = true;
      ed.render();
    }
    if (ed.dirty) { term.print(`<span class="t-dim">salvando automaticamente para não deixar arquivo solto…</span>`); await ed.save(); }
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
    ed.dirty = true;
    ed.render();
    await ed.save();
  };
}

/** apaga do armazenamento os arquivos que saíram dos dados salvos */
async function purge(ed) {
  const used = new Set(JSON.stringify(ed.sections ?? ed.data).match(/fs:[a-z0-9]+/g) || []);
  const gone = [...new Set(ed.trash.filter((r) => isFs(r) && !used.has(r)))];
  ed.trash = [];
  for (const r of gone) await term.task(`apagando arquivo ${r}`, deleteFile(r)).catch(() => {});
}

function toolbar(title, meta, dirty, page, extra = "") {
  return `
    <div class="ed__bar">
      <span class="ed__title">${title} <span class="t-dim">· ${meta}</span> <span class="ed__dirty" ${dirty ? "" : "hidden"}>● não salvo</span></span>
      <div class="ed__tools">
        ${extra}
        ${page ? `<a class="t-btn ih" href="${page}" target="_blank" rel="noopener">${icon("external-link")}<span>ver página</span></a>` : ""}
        <button class="t-btn t-btn--main ih" data-act="save">${icon("check")}<span>salvar</span></button>
      </div>
    </div>
    <div class="t-uploads" id="t-uploads"></div>`;
}

function sectionHTML(schema, s, i, total) {
  const list = s[schema.list] || [];
  if (schema.uploads) list.forEach((_, j) => registerItemDrop(current, i, j));
  return `
    <fieldset class="ed__sec">
      <legend>#${String(i + 1).padStart(2, "0")}</legend>
      <div class="ed__row ed__row--head">
        ${schema.section.map((f) => fieldHTML(f, s[f.key], `${i}.${f.key}`)).join("")}
        <span class="ed__ops">
          ${opBtn("up-section", i, null, "↑", i === 0)}${opBtn("down-section", i, null, "↓", i === total - 1)}
          <button class="t-ico ih t-ico--danger" data-act="del-section" data-i="${i}" aria-label="Remover seção">${icon("delete")}</button>
        </span>
      </div>
      <div class="ed__items ${schema.card ? "ed__items--cards" : ""}">
        ${list.map((it, j) => `
          <div class="ed__row ed__item" ${schema.uploads ? `data-drop="item:${i}:${j}"` : ""}>
            <span class="ed__idx">${String(j + 1).padStart(2, "0")}</span>
            ${schema.item.map((f) => fieldHTML(f, it[f.key], `${i}.${schema.list}.${j}.${f.key}`)).join("")}
            <span class="ed__ops">
              ${opBtn("up-item", i, j, "↑", j === 0)}${opBtn("down-item", i, j, "↓", j === list.length - 1)}
              <button class="t-ico ih t-ico--danger" data-act="del-item" data-i="${i}" data-j="${j}" aria-label="Remover">${icon("delete")}</button>
            </span>
            ${schema.uploads ? `
              <div class="ed__fsrow">
                ${isFs(it.download) ? `<span class="ed__fs" data-fs="${esc(it.download)}">${icon("hard-drive-download")} carregando…</span>` : `<span class="t-dim">${it.download ? "link externo" : "sem arquivo"}</span>`}
                <label class="t-btn t-btn--ghost ih">${icon("upload")}<span>${isFs(it.download) ? "substituir" : "enviar"} arquivo</span>
                  <input type="file" data-drop-input="item:${i}:${j}" hidden>
                </label>
                <span class="t-dim">ou arraste aqui</span>
              </div>` : ""}
          </div>`).join("")}
      </div>
      <div class="ed__foot">
        ${schema.uploads ? dropHTML(`sec:${i}`, { multiple: true, label: "arraste arquivos para esta seção" }) : ""}
        <button class="t-btn t-btn--ghost ih" data-act="add-item" data-i="${i}">${icon("plus")}<span>${schema.itemName}</span></button>
      </div>
    </fieldset>`;
}

function hydrateFsMeta() {
  main.querySelectorAll("[data-fs]").forEach(async (el) => {
    const meta = await fileMeta(el.dataset.fs).catch(() => null);
    el.innerHTML = meta
      ? `${icon("hard-drive-download")} <b>${esc(meta.name)}</b> <span class="t-dim">· ${fmtSize(meta.size)} · armazenado</span>`
      : `<span class="t-err">arquivo não encontrado</span>`;
  });
}

function opBtn(act, i, j, glyph, disabled) {
  return `<button class="t-ico" data-act="${act}" data-i="${i}" ${j !== null ? `data-j="${j}"` : ""} ${disabled ? "disabled" : ""} aria-label="${act}">${glyph}</button>`;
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
  for (let k = 0; k < keys.length - 1; k++) o = o[keys[k]];
  o[keys.at(-1)] = value;
}

/* ======================================================================
   Música & descrição
   ====================================================================== */
async function openProfile() {
  main.innerHTML = `<p class="t-dim">carregando perfil…</p>`;
  const data = await term.task("lendo site/profile", loadProfile());
  const ed = { name: "profile", data: { quote: data.quote || "", song: { ...data.song } }, dirty: false, trash: [] };
  current = ed;

  ed.render = () => {
    const s = ed.data.song;
    main.innerHTML = `
      ${toolbar("MÚSICA & DESCRIÇÃO", "perfil", ed.dirty, "index.html")}
      <fieldset class="ed__sec">
        <legend>DESCRIÇÃO</legend>
        ${fieldHTML({ key: "quote", label: "frase do perfil", type: "textarea", grow: true, max: 300 }, ed.data.quote, "quote")}
      </fieldset>
      <fieldset class="ed__sec">
        <legend>MÚSICA</legend>
        <div class="pf">
          <div class="pf__media">
            <div class="pf__cover" data-drop="cover">
              <img data-res="cover" alt="Capa">
              <span class="pf__hint">${icon("upload")} arraste a capa</span>
            </div>
            <label class="t-btn ih">${icon("folder-open")}<span>trocar capa</span><input type="file" accept="image/*" data-drop-input="cover" hidden></label>
          </div>
          <div class="pf__fields">
            <div class="ed__row">
              ${fieldHTML({ key: "title", label: "título", grow: true }, s.title, "song.title")}
              ${fieldHTML({ key: "artist", label: "artista", grow: true }, s.artist, "song.artist")}
            </div>
            <div class="ed__row">
              ${fieldHTML({ key: "trackUrl", label: "link da faixa", grow: true, placeholder: "https://open.spotify.com/track/..." }, s.trackUrl, "song.trackUrl")}
              ${fieldHTML({ key: "artistUrl", label: "link do artista", grow: true, placeholder: "https://open.spotify.com/artist/..." }, s.artistUrl, "song.artistUrl")}
            </div>
            <div class="pf__audio">
              <span class="ed__f"><span>áudio atual</span></span>
              <audio controls preload="none" data-res="audio"></audio>
              <span class="ed__fs t-dim" data-audio-meta>${isFs(s.audio) ? "arquivo enviado" : esc(s.audio)}</span>
            </div>
            ${dropHTML("audio", { accept: "audio/*", label: "arraste um áudio (mp3, ogg, opus, wav…)" })}
          </div>
        </div>
      </fieldset>`;
    // pré-visualização (resolve fs: para blob)
    resolveUrl(s.cover).then((u) => { const img = $('[data-res="cover"]', main); if (img) img.src = u; }).catch(() => {});
    resolveUrl(s.audio).then((u) => { const a = $('[data-res="audio"]', main); if (a) a.src = u; }).catch(() => {});
    if (isFs(s.audio)) fileMeta(s.audio).then((m) => { const el = $("[data-audio-meta]", main); if (el && m) el.textContent = `${m.name} · ${fmtSize(m.size)}`; });
  };

  ed.save = async () => {
    try {
      await term.task("gravando site/profile", saveProfile(ed.data));
      ed.dirty = false;
      await purge(ed);
      ed.render();
      term.print(`<span class="t-ok">✓</span> perfil publicado. recarregue o site para ver.`);
    } catch { term.print(`<span class="t-err">não foi possível salvar.</span>`); }
  };

  const replace = (key, accept) => async ([f]) => {
    if (!f) return;
    if (!f.type.startsWith(accept)) return term.print(`<span class="t-err">${esc(f.name)}</span> não parece ser ${accept === "image/" ? "uma imagem" : "um áudio"}.`);
    const ref = await upload(f);
    if (!ref) return;
    ed.trash.push(ed.data.song[key]);
    ed.data.song[key] = ref;
    ed.dirty = true;
    ed.render();
    await ed.save();
  };
  drops.cover = replace("cover", "image/");
  drops.audio = replace("audio", "audio/");

  main.oninput = (e) => {
    const el = e.target.closest("[data-path]");
    if (!el) return;
    setPath(ed.data, el.dataset.path, el.value);
    markDirty(ed);
  };
  main.onclick = (e) => { if (e.target.closest('[data-act="save"]')) ed.save(); };
  ed.render();
}

/* ======================================================================
   Views
   ====================================================================== */
async function openViews() {
  const count = await term.task("lendo stats/views", readViews()).catch(() => 0);
  main.innerHTML = `
    <div class="ed__bar"><span class="ed__title">VIEWS <span class="t-dim">· contador global</span></span></div>
    <div class="t-views">
      <p class="t-dim">visitas totais (contadas uma vez por sessão do navegador)</p>
      <p class="t-views__n" id="t-vn">${count}</p>
      <form class="t-views__set" id="t-vset">
        <label class="t-field ih">${icon("eye")}<span>definir</span><input name="n" type="number" min="0" step="1" value="${count}"></label>
        <button class="t-btn t-btn--main ih" type="submit">${icon("check")}<span>aplicar</span></button>
        <button class="t-btn ih" type="button" data-zero>${icon("refresh-cw")}<span>zerar</span></button>
      </form>
    </div>`;
  const apply = async (n) => {
    try { await term.task(`stats/views = ${n}`, resetViews(n)); $("#t-vn").textContent = n; }
    catch { term.print(`<span class="t-err">não foi possível alterar.</span>`); }
  };
  $("#t-vset").addEventListener("submit", (e) => { e.preventDefault(); apply(Math.max(0, parseInt(new FormData(e.target).get("n"), 10) || 0)); });
  $("[data-zero]", main).addEventListener("click", () => confirm("Zerar o contador?") && apply(0));
}
