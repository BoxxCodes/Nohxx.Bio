/*
 * firebase.js — conexão com o Firebase (projeto nohxx-webbio).
 * A config web do Firebase é pública por natureza; quem protege os dados
 * são as regras do Firestore (firestore.rules).
 */
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {
  getFirestore, doc, getDoc, setDoc, updateDoc, increment, serverTimestamp,
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore-lite.js";

export const firebaseConfig = {
  apiKey: "AIzaSyDMpsCsicbjd_M1yopGxKUKUE3Pfn0fZ8M",
  authDomain: "nohxx-webbio.firebaseapp.com",
  projectId: "nohxx-webbio",
  storageBucket: "nohxx-webbio.firebasestorage.app",
  messagingSenderId: "464715322230",
  appId: "1:464715322230:web:99e8e707e056972fea6057",
};

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);

const withTimeout = (p, ms = 6000) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);

/* ---------------- conteúdo do site (specs / storage) ---------------- */

/** Lê site/{name} do Firestore; se não existir ou falhar, usa data/{name}.json. */
export async function loadSite(name) {
  try {
    const snap = await withTimeout(getDoc(doc(db, "site", name)));
    if (snap.exists() && Array.isArray(snap.data().sections)) return { ...snap.data(), source: "firestore" };
  } catch (err) {
    console.warn(`[firebase] site/${name} indisponível, usando padrão:`, err.message);
  }
  return { ...(await loadDefault(name)), source: "default" };
}

export async function loadDefault(name) {
  const r = await fetch(`data/${name}.json`, { cache: "no-cache" });
  return r.json();
}

export function saveSite(name, sections, extra = {}) {
  return setDoc(doc(db, "site", name), { sections, ...extra, updatedAt: serverTimestamp() });
}

/** Perfil (descrição + música): site/profile, com reserva em data/profile.json. */
export async function loadProfile() {
  try {
    const snap = await withTimeout(getDoc(doc(db, "site", "profile")));
    if (snap.exists() && snap.data().song) return { ...snap.data(), source: "firestore" };
  } catch (err) {
    console.warn("[firebase] site/profile indisponível, usando padrão:", err.message);
  }
  return { ...(await loadDefault("profile")), source: "default" };
}

export function saveProfile({ quote, song, wallpaper }) {
  const data = { quote, song, updatedAt: serverTimestamp() };
  // só grava o papel de parede quando há um (vazio = padrão; o setDoc substitui o documento todo)
  if (wallpaper?.url) data.wallpaper = { url: wallpaper.url, kind: wallpaper.kind || "" };
  return setDoc(doc(db, "site", "profile"), data);
}

/* ---------------- contador de visitas ---------------- */

const VIEWS = () => doc(db, "stats", "views");

export async function readViews() {
  const snap = await withTimeout(getDoc(VIEWS()));
  return snap.exists() ? snap.data().count || 0 : 0;
}

/** Soma 1 visita (uma vez por sessão do navegador) e devolve o total. */
export async function bumpViews() {
  if (sessionStorage.getItem("nohxx:viewed")) return readViews();
  try {
    await withTimeout(updateDoc(VIEWS(), { count: increment(1) }));
  } catch (err) {
    // documento ausente (as regras respondem "not-found" ou "permission-denied"): a primeira visita cria com 1
    if (err.code === "not-found" || err.code === "permission-denied") await withTimeout(setDoc(VIEWS(), { count: 1 }));
    else throw err;
  }
  sessionStorage.setItem("nohxx:viewed", "1");
  return readViews();
}

export function resetViews(count = 0) {
  return setDoc(VIEWS(), { count });
}

export { doc, getDoc, setDoc, serverTimestamp };
