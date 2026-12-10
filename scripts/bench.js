/*
 * bench.js — score do PC calculado a partir das peças escritas nas specs.
 * Procura a CPU e a GPU em data/hw-db.json (índice relativo compilado da
 * TechPowerUp), identifica a marca e estima o FPS médio por resolução.
 * Usado pela página My Specs e pelo editor de specs.
 */

/* Logos (Simple Icons, CC0) — herdam a cor do texto. */
const LOGOS = {
  nvidia: "M8.948 8.798v-1.43a6.7 6.7 0 0 1 .424-.018c3.922-.124 6.493 3.374 6.493 3.374s-2.774 3.851-5.75 3.851c-.398 0-.787-.062-1.158-.185v-4.346c1.528.185 1.837.857 2.747 2.385l2.04-1.714s-1.492-1.952-4-1.952a6.016 6.016 0 0 0-.796.035m0-4.735v2.138l.424-.027c5.45-.185 9.01 4.47 9.01 4.47s-4.08 4.964-8.33 4.964c-.37 0-.733-.035-1.095-.097v1.325c.3.035.61.062.91.062 3.957 0 6.82-2.023 9.593-4.408.459.371 2.34 1.263 2.73 1.652-2.633 2.208-8.772 3.984-12.253 3.984-.335 0-.653-.018-.971-.053v1.864H24V4.063zm0 10.326v1.131c-3.657-.654-4.673-4.46-4.673-4.46s1.758-1.944 4.673-2.262v1.237H8.94c-1.528-.186-2.73 1.245-2.73 1.245s.68 2.412 2.739 3.11M2.456 10.9s2.164-3.197 6.5-3.533V6.201C4.153 6.59 0 10.653 0 10.653s2.35 6.802 8.948 7.42v-1.237c-4.84-.6-6.492-5.936-6.492-5.936z",
  amd: "M18.324 9.137l1.559 1.56h2.556v2.557L24 14.814V9.137zM2 9.52l-2 4.96h1.309l.37-.982H3.9l.408.982h1.338L3.432 9.52zm4.209 0v4.955h1.238v-3.092l1.338 1.562h.188l1.338-1.556v3.091h1.238V9.52H10.47l-1.592 1.845L7.287 9.52zm6.283 0v4.96h2.057c1.979 0 2.88-1.046 2.88-2.472 0-1.36-.937-2.488-2.747-2.488zm1.237.91h.792c1.17 0 1.63.711 1.63 1.57 0 .728-.372 1.572-1.616 1.572h-.806zm-10.985.273l.791 1.932H2.008zm17.137.307l-1.604 1.603v2.25h2.246l1.604-1.607h-2.246z",
  intel: "M20.42 7.345v9.18h1.651v-9.18zM0 7.475v1.737h1.737V7.474zm9.78.352v6.053c0 .513.044.945.13 1.292.087.34.235.618.44.828.203.21.475.359.803.451.334.093.754.136 1.255.136h.216v-1.533c-.24 0-.445-.012-.593-.037a.672.672 0 0 1-.39-.173.693.693 0 0 1-.173-.377 4.002 4.002 0 0 1-.037-.606v-2.182h1.193v-1.416h-1.193V7.827zm-3.505 2.312c-.396 0-.76.08-1.082.241-.327.161-.6.384-.822.668l-.087.117v-.902H2.658v6.256h1.639v-3.214c.018-.588.16-1.02.433-1.299.29-.297.642-.445 1.044-.445.476 0 .841.149 1.082.433.235.284.359.686.359 1.2v3.324h1.663V12.97c.006-.89-.229-1.595-.686-2.09-.458-.495-1.1-.742-1.917-.742zm10.065.006a3.252 3.252 0 0 0-2.306.946c-.29.29-.525.637-.692 1.033a3.145 3.145 0 0 0-.254 1.273c0 .452.08.878.241 1.274.161.395.39.742.674 1.032.284.29.637.526 1.045.693.408.173.86.26 1.342.26 1.397 0 2.262-.637 2.782-1.23l-1.187-.904c-.248.297-.841.699-1.583.699-.464 0-.847-.105-1.138-.321a1.588 1.588 0 0 1-.593-.872l-.019-.056h4.915v-.587c0-.451-.08-.872-.235-1.267a3.393 3.393 0 0 0-.661-1.033 3.013 3.013 0 0 0-1.02-.692 3.345 3.345 0 0 0-1.311-.248zm-16.297.118v6.256h1.651v-6.256zm16.278 1.286c1.132 0 1.664.797 1.664 1.255l-3.32.006c0-.458.525-1.255 1.656-1.261z",
};
// recorte de cada logo (os de AMD e Intel são letreiros largos)
const VIEWBOX = { nvidia: "0 3.6 24 16.8", amd: "0 8.9 24 6.2", intel: "0 7.1 24 9.8" };
const BRAND_NAMES = { nvidia: "NVIDIA", amd: "AMD", intel: "Intel" };

export function brandLogo(brand, cls = "brand-logo") {
  const d = LOGOS[brand];
  if (!d) return "";
  return `<svg class="${cls} ${cls}--${brand}" viewBox="${VIEWBOX[brand]}" role="img" aria-label="${BRAND_NAMES[brand]}"><title>${BRAND_NAMES[brand]}</title><path fill="currentColor" d="${d}"/></svg>`;
}
export const brandName = (b) => BRAND_NAMES[b] || "";

/** Marca pelo texto, mesmo quando o modelo não está no banco. */
export function detectBrand(text) {
  const s = norm(text);
  if (/ (nvidia|geforce|rtx|gtx|gt|quadro|titan) /.test(s)) return "nvidia";
  if (/ (amd|radeon|ryzen|threadripper|athlon|vega|rx) /.test(s)) return "amd";
  if (/ (intel|core|arc|pentium|celeron|xeon) | i [3579] \d/.test(s)) return "intel";
  return "";
}

/**
 * Normaliza para comparar por "palavras": minúsculas, sem pontuação,
 * letras e números separados ("i7-12700KF" -> " i 7 12700 k ").
 */
export function norm(text) {
  return ` ${String(text || "")
    .toLowerCase()
    .replace(/(\d{4,5})(k?)f\b/g, "$1$2") // Intel F/KF = mesmo desempenho da versão com vídeo
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/(\d)([a-z])/g, "$1 $2")
    .replace(/([a-z])(\d)/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim()} `;
}

let dbPromise = null;
export function loadDb() {
  dbPromise ||= fetch("data/hw-db.json", { cache: "no-cache" }).then((r) => {
    if (!r.ok) throw new Error(`hw-db ${r.status}`);
    return r.json();
  }).then(indexDb);
  return dbPromise;
}

function indexDb(db) {
  const prep = (rows) => rows.map(([brand, name, rel, alias, url]) => ({
    brand, name, rel, url: url || "",
    keys: String(alias || name).split("|").map(norm),
  }));
  return { ...db, gpu: prep(db.gpu), cpu: prep(db.cpu) };
}

/** Acha a peça: o apelido mais longo contido no texto vence ("4070 ti super" > "4070 ti" > "4070"). */
export function findPart(db, kind, text) {
  const s = norm(text);
  let best = null, bestLen = 0;
  for (const item of db[kind]) {
    for (const k of item.keys) {
      if (k.length > bestLen && matchesWhole(s, k)) { best = item; bestLen = k.length; }
    }
  }
  return best;
}

/* Sufixos que mudam o modelo: "9900" não pode valer para "9900 X", nem "4070" para "4070 Ti". */
const SUFFIX = /^(x|xt|xtx|gre|g|gt|ge|k|ks|kf|f|t|s|h|hx|hs|u|ti|super|3|d)$/;
function matchesWhole(s, k) {
  for (let i = s.indexOf(k); i !== -1; i = s.indexOf(k, i + 1)) {
    const next = s.slice(i + k.length).split(" ")[0];
    if (!SUFFIX.test(next)) return true;
  }
  return false;
}

const KIND_KEYS = {
  cpu: /^(cpu|processador|processor|proc)$/i,
  gpu: /^(gpu|placa de v[ií]deo|placa de video|video card|graphics|vga)$/i,
};

/** Pega o texto da CPU e da GPU nas specs (pela chave; se não achar, procura em todos os itens). */
export function partsFromSpecs(specs, db) {
  const items = (specs.sections || []).flatMap((s) => s.items || []);
  const pick = (kind) => {
    const byKey = items.find((it) => KIND_KEYS[kind].test(String(it.k || "").trim()));
    if (byKey) return byKey.v;
    const any = items.find((it) => findPart(db, kind, it.v));
    return any ? any.v : "";
  };
  return { cpu: pick("cpu"), gpu: pick("gpu") };
}

/** Calcula tudo o que o bloco de score mostra. */
export function computeBench(specs, db) {
  const input = partsFromSpecs(specs, db);
  const top = (kind) => Math.max(...db[kind].map((x) => x.rel));
  const part = (kind) => {
    const text = input[kind];
    const match = text ? findPart(db, kind, text) : null;
    const ref = db[kind].find((x) => x.rel === top(kind));
    return {
      kind, text,
      match,
      brand: match?.brand || detectBrand(text),
      score: match ? Math.round((match.rel / top(kind)) * 1000) : null,
      ref: ref?.name || "",
    };
  };
  const gpu = part("gpu"), cpu = part("cpu");
  const w = db.weights || { gpu: 0.6, cpu: 0.4 };
  const total = gpu.score != null && cpu.score != null ? Math.round(gpu.score * w.gpu + cpu.score * w.cpu) : null;

  const f = db.fps;
  const fps = gpu.match
    ? f.rows.map((r) => ({
        ...r,
        fps: Math.round(
          r.fps *
          Math.pow(gpu.match.rel / f.basisRel, r.gpuExp) *
          Math.pow((cpu.match?.rel ?? f.cpuRel) / f.cpuRel, r.cpuExp),
        ),
      }))
    : [];

  // fontes = as peças detectadas nas specs (página de cada uma) + as bases do índice
  const DB_URL = { gpu: "https://www.techpowerup.com/gpu-specs/", cpu: "https://www.techpowerup.com/cpu-specs/" };
  const partSources = [gpu, cpu].filter((p) => p.match).map((p) => ({
    label: `TechPowerUp · ${p.match.name}`,
    url: p.match.url || DB_URL[p.kind],
  }));
  const sources = [...partSources, ...(db.sources || [])];

  return { gpu, cpu, total, weights: w, fps, fpsInfo: f, sources };
}
