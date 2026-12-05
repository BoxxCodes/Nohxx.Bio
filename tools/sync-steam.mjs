// Sincroniza nome, avatar e status do perfil Steam em data/steam.json.
// Uso: node tools/sync-steam.mjs [customURL]   (padrão: nohxx)
// Roda sozinho pela GitHub Action .github/workflows/steam-sync.yml.

import { readFile, writeFile, mkdir } from "node:fs/promises";

const ID = process.argv[2] || process.env.STEAM_ID || "nohxx";
const OUT = new URL("../data/steam.json", import.meta.url);
const isNumeric = /^\d{17}$/.test(ID);
const url = `https://steamcommunity.com/${isNumeric ? "profiles" : "id"}/${ID}/?xml=1`;

const res = await fetch(url, { headers: { "User-Agent": "profile-sync/1.0" } });
if (!res.ok) throw new Error(`Steam respondeu ${res.status}`);
const xml = await res.text();

const tag = (name) => {
  const m = xml.match(new RegExp(`<${name}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${name}>`));
  return m ? m[1].trim() : "";
};

if (!tag("steamID64")) throw new Error("Perfil não encontrado ou privado");

const data = {
  steamID64: tag("steamID64"),
  customURL: tag("customURL"),
  name: tag("steamID"),
  status: tag("onlineState"),
  statusText: tag("stateMessage").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
  avatar: tag("avatarFull"),
  avatarMedium: tag("avatarMedium"),
  memberSince: tag("memberSince"),
  profileUrl: `https://steamcommunity.com/${isNumeric ? "profiles" : "id"}/${ID}/`,
};

// Só grava (e muda o "updated") se algo mudou de verdade, para não gerar commits vazios.
let previous = null;
try { previous = JSON.parse(await readFile(OUT, "utf8")); } catch {}
const changed = !previous || Object.keys(data).some((k) => previous[k] !== data[k]);

if (changed) {
  await mkdir(new URL("../data/", import.meta.url), { recursive: true });
  await writeFile(OUT, JSON.stringify({ ...data, updated: new Date().toISOString() }, null, 2) + "\n");
  console.log(`steam.json atualizado: ${data.name} (${data.status})`);
} else {
  console.log("Nada mudou no perfil Steam.");
}
