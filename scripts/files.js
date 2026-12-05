/*
 * files.js — arquivos guardados no próprio Firestore (plano gratuito).
 * Cada arquivo vira files/{id} (metadados) + files/{id}/chunks/{n} (pedaços de ~900 KB).
 * Nos dados do site, um arquivo enviado aparece como "fs:{id}".
 */
import { db } from "./firebase.js";
import {
  collection, doc, getDoc, getDocs, setDoc, deleteDoc, Bytes, serverTimestamp,
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore-lite.js";

export const CHUNK = 900 * 1024;
export const MAX_SIZE = 25 * 1024 * 1024; // 25 MB por arquivo

export const isFs = (u) => typeof u === "string" && u.startsWith("fs:");
export const fsId = (u) => (isFs(u) ? u.slice(3) : null);

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/** Envia um File/Blob; onProgress(0..1). Devolve "fs:{id}". */
export async function uploadFile(file, onProgress = () => {}) {
  if (file.size > MAX_SIZE) throw new Error(`arquivo maior que ${MAX_SIZE / 1024 / 1024} MB`);
  const id = newId();
  const buf = new Uint8Array(await file.arrayBuffer());
  const chunks = Math.max(1, Math.ceil(buf.length / CHUNK));
  // metadados primeiro com complete:false; só vira true no fim
  await setDoc(doc(db, "files", id), {
    name: file.name || "arquivo", type: file.type || "application/octet-stream",
    size: buf.length, chunks, complete: false, createdAt: serverTimestamp(),
  });
  for (let n = 0; n < chunks; n++) {
    const part = buf.subarray(n * CHUNK, (n + 1) * CHUNK);
    await setDoc(doc(db, "files", id, "chunks", String(n).padStart(4, "0")), { data: Bytes.fromUint8Array(part) });
    onProgress((n + 1) / chunks);
  }
  await setDoc(doc(db, "files", id), {
    name: file.name || "arquivo", type: file.type || "application/octet-stream",
    size: buf.length, chunks, complete: true, createdAt: serverTimestamp(),
  });
  return "fs:" + id;
}

export async function fileMeta(ref) {
  const snap = await getDoc(doc(db, "files", fsId(ref)));
  return snap.exists() ? snap.data() : null;
}

const cache = new Map();

/** Baixa e remonta o arquivo; devolve { blob, meta }. */
export function fetchFile(ref, onProgress = () => {}) {
  const id = fsId(ref);
  if (cache.has(id)) return cache.get(id);
  const p = (async () => {
    const meta = await fileMeta(ref);
    if (!meta || !meta.complete) throw new Error("arquivo não encontrado");
    const snaps = await getDocs(collection(db, "files", id, "chunks"));
    const parts = snaps.docs.sort((a, b) => a.id.localeCompare(b.id)).map((d) => d.data().data.toUint8Array());
    onProgress(1);
    return { blob: new Blob(parts, { type: meta.type }), meta };
  })();
  cache.set(id, p);
  p.catch(() => cache.delete(id));
  return p;
}

/** URL utilizável em <img>/<audio>/<a>: caminhos normais passam direto; fs: vira blob: */
export async function resolveUrl(ref) {
  if (!isFs(ref)) return ref;
  const { blob } = await fetchFile(ref);
  return URL.createObjectURL(blob);
}

/** Dispara o download de um arquivo fs: com o nome dado. */
export async function downloadFs(ref, filename, onProgress) {
  const { blob, meta } = await fetchFile(ref, onProgress);
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: filename || meta.name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export async function deleteFile(ref) {
  const id = fsId(ref);
  if (!id) return;
  const snaps = await getDocs(collection(db, "files", id, "chunks"));
  for (const d of snaps.docs) await deleteDoc(d.ref);
  await deleteDoc(doc(db, "files", id));
  cache.delete(id);
}

export const fmtSize = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : n >= 1024 ? Math.round(n / 1024) + " KB" : n + " B");
