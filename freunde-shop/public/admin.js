import { auth, db, SHOP, el, preis, euro, ersparnis, datum, wunschtagPill, statusPill, STATUS, zuwenig, zeichneChat } from "./firebase-init.js";
import { GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";
import {
  doc, getDoc, setDoc, updateDoc, deleteDoc, addDoc, collection, query, orderBy, onSnapshot, serverTimestamp, writeBatch, getDocs,
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
document.querySelectorAll(".shopname").forEach((n) => (n.textContent = SHOP.name));
document.querySelectorAll(".waehrung").forEach((n) => (n.textContent = SHOP.waehrung));
const TITEL = `Chef-Seite · ${SHOP.name}`;
document.title = TITEL;

let ich = null;
let abos = [];
let chatAbo = null;
let bestellungen = [];
let produkte = [];
let mitglieder = [];
let filter = "aktiv";
let sortierung = localStorage.getItem("chef-sortierung") || "dringend";
let offen = null;        // offene Bestellung
let bearbeite = null;    // Produkt-ID im Formular

function zeige(bereich) {
  $("laden-wird-geladen").hidden = true;
  $("login").hidden = bereich !== "login";
  $("app").hidden = bereich !== "app";
}

// ---------- Anmeldung ----------
onAuthStateChanged(auth, (user) => pruefe(user));

async function pruefe(user) {
  abos.forEach((u) => u()); abos = [];
  if (chatAbo) chatAbo(); chatAbo = null;
  $("kein-chef").hidden = true;
  $("google-login").hidden = false;
  if (!user || user.isAnonymous) return zeige("login");
  try {
    const snap = await getDoc(doc(db, "admins", user.uid));
    if (snap.exists()) {
      ich = user;
      return starte();
    }
  } catch (e) {
    console.error(e);
  }
  $("meine-uid").textContent = user.uid;
  $("kein-chef").hidden = false;
  $("google-login").hidden = true;
  zeige("login");
}

$("google-login").addEventListener("click", async () => {
  $("login-fehler").textContent = "";
  try {
    await signInWithPopup(auth, new GoogleAuthProvider());
  } catch (e) {
    console.error(e);
    if (e.code !== "auth/popup-closed-by-user" && e.code !== "auth/cancelled-popup-request") {
      $("login-fehler").textContent = "Anmeldung hat nicht geklappt (" + e.code + ").";
    }
  }
});
$("nochmal").addEventListener("click", () => pruefe(auth.currentUser));
$("abmelden").addEventListener("click", () => signOut(auth));
$("abmelden1").addEventListener("click", () => signOut(auth));

function fehlerAbo(e) {
  console.error(e);
  if (zuwenig(e)) toast("Keine Berechtigung. Bist du als Chef eingetragen?");
}

function starte() {
  zeige("app");
  abos.push(onSnapshot(query(collection(db, "bestellungen"), orderBy("erstellt", "desc")), (snap) => {
    bestellungen = snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) }));
    zeichneBestellungen();
  }, fehlerAbo));
  abos.push(onSnapshot(collection(db, "produkte"), (snap) => {
    produkte = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (a.sort ?? 999) - (b.sort ?? 999) || String(a.name).localeCompare(b.name));
    zeichneProdukte();
  }, fehlerAbo));
  abos.push(onSnapshot(collection(db, "mitglieder"), (snap) => {
    mitglieder = snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) }))
      .sort((a, b) => String(a.name).localeCompare(b.name));
    zeichneFreunde();
  }, fehlerAbo));
}

// ---------- Tabs ----------
document.querySelectorAll("nav .tab").forEach((t) => t.addEventListener("click", () => {
  document.querySelectorAll("nav .tab").forEach((x) => x.setAttribute("aria-selected", x === t));
  for (const name of ["bestellungen", "produkte", "freunde"]) $("tab-" + name).hidden = name !== t.dataset.tab;
}));
document.querySelectorAll("[data-sort]").forEach((t) => {
  t.setAttribute("aria-selected", t.dataset.sort === sortierung);
  t.addEventListener("click", () => {
    sortierung = t.dataset.sort;
    localStorage.setItem("chef-sortierung", sortierung);
    document.querySelectorAll("[data-sort]").forEach((x) => x.setAttribute("aria-selected", x === t));
    zeichneBestellungen();
  });
});
document.querySelectorAll("[data-filter]").forEach((t) => t.addEventListener("click", () => {
  filter = t.dataset.filter;
  document.querySelectorAll("[data-filter]").forEach((x) => x.setAttribute("aria-selected", x === t));
  zeichneBestellungen();
}));

// ---------- Bestellungen ----------
function zeichneBestellungen() {
  const ungelesen = bestellungen.filter((b) => b.ungelesenAdmin).length;
  $("badge-best").hidden = !ungelesen;
  $("badge-best").textContent = ungelesen;
  document.title = ungelesen ? `(${ungelesen}) ${TITEL}` : TITEL;

  const sichtbar = bestellungen.filter((b) => filter === "alle" || b.status === "offen" || b.status === "in-arbeit" || b.ungelesenAdmin);
  if (sortierung === "dringend") {
    // Erledigte nach unten, dann nach Wunschtag (ohne Tag ganz unten), dann älteste zuerst
    const fertig = (b) => (b.status === "fertig" || b.status === "abgelehnt" ? 1 : 0);
    const ms = (b) => b.erstellt?.toMillis?.() ?? 0;
    sichtbar.sort((a, b) => fertig(a) - fertig(b)
      || (a.bisDatum || "9999").localeCompare(b.bisDatum || "9999")
      || ms(a) - ms(b));
  }
  const liste = $("best-liste");
  liste.replaceChildren();
  if (!sichtbar.length) {
    liste.append(el("div", { class: "leer" }, el("span", { class: "gross", text: "📭" }),
      filter === "alle" ? "Noch keine Bestellungen." : "Gerade nichts zu tun."));
  }
  for (const b of sichtbar) {
    liste.append(el("button", { class: "best", "aria-current": b.id === offen, onclick: () => oeffne(b.id) },
      el("div", { class: "best-kopf" },
        el("b", {}, b.ungelesenAdmin ? el("span", { class: "punkt", title: "Neu" }) : null, b.name, b.ort ? el("span", { class: "hint", text: ` · ${b.ort}` }) : null),
        statusPill(b.status)),
      el("div", { class: "best-was", text: b.positionen.map((p) => `${p.menge}× ${p.name}`).join(", ") }),
      el("div", { class: "best-was", text: `bestellt ${datum(b.erstellt)} · ${preis(b.summe)}` }),
      b.bisDatum ? el("div", {}, wunschtagPill(b.bisDatum)) : null));
  }
  if (offen) {
    if (bestellungen.find((b) => b.id === offen)) zeichneKopf();
    else schliesse();
  }
}

function oeffne(id) {
  offen = id;
  $("best-split").classList.add("offen-detail");
  const chat = el("div", { class: "chat", "aria-live": "polite" });
  const input = el("input", { type: "text", maxlength: "1000", placeholder: "Antwort schreiben …", "aria-label": "Nachricht" });
  const form = el("form", { class: "chat-form", onsubmit: (ev) => { ev.preventDefault(); sende(input); } },
    input, el("button", { class: "btn", type: "submit" }, "Senden"));
  $("best-detail").replaceChildren(el("div", { class: "detail-kopf", id: "detail-kopf" }), chat, form);
  zeichneBestellungen();
  if (chatAbo) chatAbo();
  chatAbo = onSnapshot(query(collection(db, "bestellungen", id, "nachrichten"), orderBy("zeit")),
    (snap) => zeichneChat(chat, snap.docs, "admin"), fehlerAbo);
}

function schliesse() {
  offen = null;
  if (chatAbo) chatAbo(); chatAbo = null;
  $("best-split").classList.remove("offen-detail");
  $("best-detail").replaceChildren(el("p", { class: "chat-leer", style: "padding:40px 16px", text: "Wähl links eine Bestellung aus." }));
  zeichneBestellungen();
}

function zeichneKopf() {
  const b = bestellungen.find((x) => x.id === offen);
  const kopf = $("detail-kopf");
  if (!b || !kopf) return;
  if (b.ungelesenAdmin) updateDoc(doc(db, "bestellungen", b.id), { ungelesenAdmin: false }).catch(console.error);
  const status = el("select", { "aria-label": "Status", style: "width:auto", onchange: (ev) =>
    updateDoc(doc(db, "bestellungen", b.id), { status: ev.target.value }).catch((e) => { console.error(e); toast("Ging nicht."); }) },
    Object.entries(STATUS).map(([k, v]) => el("option", { value: k, selected: k === b.status, text: v })));
  kopf.replaceChildren(
    el("button", { class: "btn btn-ghost btn-small zurueck", onclick: schliesse }, "← Alle Bestellungen"),
    el("div", { class: "best-kopf" }, el("h3", { text: `${b.name}${b.ort ? " aus " + b.ort : ""} · ${datum(b.erstellt)}` }), status),
    b.bisDatum ? el("div", {}, "Gebraucht: ", wunschtagPill(b.bisDatum)) : null,
    el("ul", { class: "zeilen" }, b.positionen.map((p) => el("li", {},
      el("span", {}, `${p.menge} × ${p.emoji} ${p.name}`), el("span", { text: preis(p.menge * p.preis) })))),
    el("div", { class: "summe", style: "margin:0;font-size:16px" }, el("span", { text: "Zusammen" }), el("span", { text: preis(b.summe) })),
    ersparnis(b.positionen) > 0 ? el("div", { class: "summe spar", style: "margin:0;font-size:16px" }, el("span", { text: "Kunde spart" }), el("span", { text: euro(ersparnis(b.positionen)) })) : null,
    b.notiz ? el("div", { class: "notiz", text: `Nachricht: ${b.notiz}` }) : null,
    el("div", { class: "knopfreihe" },
      el("button", { class: "btn btn-bad btn-small", onclick: () => loescheBestellung(b) }, "Bestellung löschen")));
}

async function sende(input) {
  const text = input.value.trim();
  if (!text || !offen) return;
  input.value = "";
  try {
    await addDoc(collection(db, "bestellungen", offen, "nachrichten"), { von: "admin", uid: ich.uid, text, zeit: serverTimestamp() });
    await updateDoc(doc(db, "bestellungen", offen), { letzteNachricht: serverTimestamp(), ungelesenKunde: true });
  } catch (e) {
    console.error(e);
    input.value = text;
    toast("Nachricht ging nicht raus.");
  }
}

async function loescheBestellung(b) {
  if (!confirm(`Bestellung von ${b.name} wirklich löschen? Der Chat wird auch gelöscht.`)) return;
  try {
    const msgs = await getDocs(collection(db, "bestellungen", b.id, "nachrichten"));
    const batch = writeBatch(db);
    msgs.forEach((m) => batch.delete(m.ref));
    batch.delete(doc(db, "bestellungen", b.id));
    await batch.commit();
    schliesse();
  } catch (e) {
    console.error(e);
    toast("Löschen ging nicht.");
  }
}

// ---------- Produkte ----------
function zeichneProdukte() {
  const box = $("prod-liste");
  box.replaceChildren();
  if (!produkte.length) {
    box.append(el("div", { class: "leer" },
      el("span", { class: "gross", text: "📦" }),
      el("p", { text: "Noch keine Produkte. Leg oben eins an." })));
    return;
  }
  for (const p of produkte) {
    const aus = p.aktiv === false;
    box.append(el("div", { class: `reihe${aus ? " aus" : ""}` },
      el("span", { class: "gross", "aria-hidden": "true" }, p.bild ? el("img", { src: p.bild, alt: "" }) : (p.emoji || "🎁")),
      el("div", { class: "mitte" }, el("b", { text: p.name }), el("div", { class: "mut", text: `${preis(p.preis || 0)}${p.normalpreis ? " · normal " + euro(p.normalpreis) : ""}${staffelText(p.staffel) ? " · Rabatt " + staffelText(p.staffel) : ""}${p.beschreibung ? " · " + p.beschreibung : ""}${aus ? " · ausgeblendet" : ""}` })),
      el("div", { class: "knopfreihe" },
        el("button", { class: "btn btn-ghost btn-small", onclick: () => bearbeiten(p) }, "Bearbeiten"),
        el("button", { class: "btn btn-ghost btn-small", onclick: () => updateDoc(doc(db, "produkte", p.id), { aktiv: aus }).catch(console.error) }, aus ? "Einblenden" : "Ausblenden"),
        el("button", { class: "btn btn-bad btn-small", onclick: () => confirm(`„${p.name}“ löschen?`) && deleteDoc(doc(db, "produkte", p.id)).catch(console.error) }, "Löschen"))));
  }
}

function staffelText(st) {
  return (st || []).map((x) => `${x.ab}=${x.preis}`).join(", ");
}

function staffelLesen(text) {
  if (!text.trim()) return [];
  const teile = text.split(/;|,(?=\s*\d+\s*=)/).map((t) => t.trim()).filter(Boolean);
  const out = [];
  for (const t of teile) {
    const m = t.match(/^(\d+)\s*=\s*(\d+(?:[.,]\d{1,2})?)$/);
    if (!m) return null;
    out.push({ ab: Number(m[1]), preis: Number(m[2].replace(",", ".")) });
  }
  return out.sort((a, b) => a.ab - b.ab);
}

function bearbeiten(p) {
  bearbeite = p.id;
  $("p-emoji").value = p.emoji || "";
  $("p-name").value = p.name || "";
  $("p-preis").value = p.preis ?? 0;
  $("p-beschreibung").value = p.beschreibung || "";
  $("p-bild").value = p.bild || "";
  $("p-staffel").value = staffelText(p.staffel);
  $("p-normal").value = p.normalpreis || "";
  $("prod-titel").textContent = "Produkt bearbeiten";
  $("p-speichern").textContent = "Speichern";
  $("p-abbrechen").hidden = false;
  $("p-name").focus();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function formLeeren() {
  bearbeite = null;
  $("prod-form").reset();
  $("prod-titel").textContent = "Neues Produkt";
  $("p-speichern").textContent = "Hinzufügen";
  $("p-abbrechen").hidden = true;
}
$("p-abbrechen").addEventListener("click", formLeeren);

$("prod-form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const daten = {
    emoji: $("p-emoji").value.trim() || "🎁",
    name: $("p-name").value.trim(),
    preis: Math.max(0, Math.round((Number($("p-preis").value) || 0) * 100) / 100),
    beschreibung: $("p-beschreibung").value.trim(),
    bild: $("p-bild").value.trim(),
    staffel: staffelLesen($("p-staffel").value),
    normalpreis: Math.max(0, Math.round((Number($("p-normal").value) || 0) * 100) / 100),
  };
  if (!daten.staffel) return toast("Mengenrabatt bitte so schreiben: 10=6, 20=5");
  if (!daten.name) return;
  if (daten.bild && !/^(https:\/\/|bilder\/)/.test(daten.bild)) return toast("Bild-Link muss mit https:// oder bilder/ anfangen.");
  try {
    if (bearbeite) await updateDoc(doc(db, "produkte", bearbeite), daten);
    else await addDoc(collection(db, "produkte"), { ...daten, aktiv: true, sort: produkte.length });
    toast(bearbeite ? "Gespeichert" : "Ist im Regal!");
    formLeeren();
  } catch (e) {
    console.error(e);
    toast("Speichern ging nicht.");
  }
});

// ---------- Link ----------
function shopLink() {
  return location.origin + location.pathname.replace(/admin\.html$/, "");
}
$("shop-link").textContent = shopLink();
$("link-teilen").addEventListener("click", async () => {
  const url = shopLink();
  try {
    if (navigator.share && matchMedia("(pointer: coarse)").matches) await navigator.share({ title: SHOP.name, url });
    else { await navigator.clipboard.writeText(url); toast("Link kopiert!"); }
  } catch (e) {
    if (e.name !== "AbortError") prompt("Link zum Kopieren:", url);
  }
});

// ---------- Freunde ----------
function zeichneFreunde() {
  const box = $("freunde-liste");
  box.replaceChildren();
  if (!mitglieder.length) {
    box.append(el("p", { class: "hint", text: "Noch niemand. Schick deinen Freunden den Link von oben." }));
    return;
  }
  for (const m of mitglieder) {
    const anzahl = bestellungen.filter((b) => b.uid === m.id).length;
    const gespart = bestellungen.filter((b) => b.uid === m.id && b.status !== "abgelehnt").reduce((s, b) => s + ersparnis(b.positionen), 0);
    const zu = m.gesperrt === true;
    box.append(el("div", { class: `reihe${zu ? " aus" : ""}` },
      el("span", { class: "gross", "aria-hidden": "true", text: zu ? "🚫" : "🙂" }),
      el("div", { class: "mitte" }, el("b", { text: m.name }),
        el("div", { class: "mut", text: `${m.ort || "?"} · dabei seit ${datum(m.erstellt)} · ${anzahl === 1 ? "1 Bestellung" : anzahl + " Bestellungen"}${gespart ? " · " + euro(gespart) + " gespart" : ""}${zu ? " · gesperrt" : ""}` })),
      el("button", {
        class: zu ? "btn btn-ghost btn-small" : "btn btn-bad btn-small",
        onclick: () => (zu || confirm(`${m.name} sperren?`)) &&
          updateDoc(doc(db, "mitglieder", m.id), { gesperrt: !zu }).catch((e) => { console.error(e); toast("Ging nicht."); }),
      }, zu ? "Entsperren" : "Sperren")));
  }
}

function toast(text) {
  const t = el("div", { class: "toast", role: "status", text });
  document.body.append(t);
  setTimeout(() => t.remove(), 2600);
}
