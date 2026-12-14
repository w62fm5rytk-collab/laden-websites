// Gemeinsame Einrichtung für Shop und Chef-Seite.
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js";
import { getAuth, connectAuthEmulator } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";
import { initializeFirestore, connectFirestoreEmulator } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

// Name des Ladens und der Spielwährung: hier ändern, wirkt überall.
export const SHOP = {
  name: "Der Laden",
  waehrung: "€",
};

// Web-Konfiguration aus der Firebase-Konsole. Das ist kein Passwort:
// geschützt werden die Daten durch firestore.rules.
const firebaseConfig = {
  apiKey: "AIzaSyAxcelqd3-rfACMtljBIkYYdQI5o8agYjE",
  authDomain: "website-9663a.firebaseapp.com",
  projectId: "website-9663a",
  storageBucket: "website-9663a.firebasestorage.app",
  messagingSenderId: "472814985639",
  appId: "1:472814985639:web:0d7dc28bdb8cef3746d682",
};

// Laden und Chef-Seite bekommen getrennte Anmeldungen, damit sich beide
// im selben Browser nicht gegenseitig abmelden.
const istChefSeite = /admin\.html$/.test(location.pathname);
export const app = istChefSeite ? initializeApp(firebaseConfig) : initializeApp(firebaseConfig, "laden");
export const auth = getAuth(app);
// Long-Polling statt Streaming: läuft zuverlässiger in Safari und In-App-Browsern (z. B. Google-App).
export const db = initializeFirestore(app, { experimentalForceLongPolling: true });

// Lokaler Test mit den Firebase-Emulatoren: Seite mit ?emulator öffnen.
const local = ["localhost", "127.0.0.1"].includes(location.hostname);
if (local && new URLSearchParams(location.search).has("emulator")) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
}

// Kleine Helfer für beide Seiten.
export function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k === "text") e.textContent = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    e.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return e;
}

export function preis(n) {
  return euro(n);
}

// Preis pro Stück je nach Menge (Mengenrabatt: staffel = [{ ab: 10, preis: 6 }, …])
export function stueckpreis(p, menge) {
  let best = Number(p.preis) || 0;
  for (const s of p.staffel || []) if (menge >= s.ab && s.preis < best) best = s.preis;
  return best;
}

export function euro(n) {
  return Number(n).toLocaleString("de-DE", { style: "currency", currency: "EUR", minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

// Ersparnis gegenüber dem Normalpreis im echten Laden
export function ersparnis(positionen) {
  return (positionen || []).reduce((s, p) => s + Math.max(0, (p.normalpreis || 0) - (p.preis || 0)) * (p.menge || 0), 0);
}

export function datum(ts) {
  if (!ts) return "gerade eben";
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  const heute = new Date();
  const zeit = d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === heute.toDateString()) return `heute, ${zeit}`;
  return `${d.toLocaleDateString("de-DE", { day: "numeric", month: "short" })}, ${zeit}`;
}

// Wunschtag "2026-12-19" -> { text: "Sa., 19. Dez.", rel: "in 5 Tagen", tage: 5 }
export function wunschtag(iso) {
  if (!iso) return null;
  const [j, m, t] = iso.split("-").map(Number);
  const d = new Date(j, m - 1, t);
  const heute = new Date(); heute.setHours(0, 0, 0, 0);
  const tage = Math.round((d - heute) / 86400000);
  const text = d.toLocaleDateString("de-DE", { weekday: "short", day: "numeric", month: "short" });
  const rel = tage < 0 ? (tage === -1 ? "seit gestern überfällig" : `seit ${-tage} Tagen überfällig`)
    : tage === 0 ? "heute" : tage === 1 ? "morgen" : `in ${tage} Tagen`;
  return { text, rel, tage };
}

export function heuteIso(plusTage = 0) {
  const d = new Date(); d.setDate(d.getDate() + plusTage);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function wunschtagPill(iso) {
  const w = wunschtag(iso);
  if (!w) return null;
  const stufe = w.tage < 0 ? "ueber" : w.tage <= 1 ? "eilig" : w.tage <= 3 ? "bald" : "ruhig";
  return el("span", { class: `pill tag-${stufe}`, title: w.text, text: `📅 ${w.text} · ${w.rel}` });
}

export const STATUS = {
  "offen": "Neu",
  "in-arbeit": "In Arbeit",
  "fertig": "Fertig",
  "abgelehnt": "Abgelehnt",
};

export function statusPill(status) {
  return el("span", { class: `pill pill-${status}`, text: STATUS[status] || status });
}

export function zuwenig(err) {
  return err && (err.code === "permission-denied" || err.code === "unauthenticated");
}

// Chatverlauf zeichnen. "ich" ist "kunde" oder "admin".
export function zeichneChat(box, docs, ich) {
  const unten = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
  box.replaceChildren();
  if (!docs.length) {
    box.append(el("p", { class: "chat-leer", text: "Noch keine Nachrichten. Schreib die erste!" }));
  }
  for (const d of docs) {
    const m = d.data({ serverTimestamps: "estimate" });
    box.append(el("div", { class: `msg ${m.von === ich ? "msg-ich" : "msg-du"}` },
      el("div", { class: "msg-text", text: m.text }),
      el("div", { class: "msg-zeit", text: datum(m.zeit) })));
  }
  if (unten || box.dataset.erst !== "1") {
    box.scrollTop = box.scrollHeight;
    box.dataset.erst = "1";
  }
}
