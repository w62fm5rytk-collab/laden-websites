import { auth, db, SHOP, el, preis, stueckpreis, euro, ersparnis, datum, wunschtagPill, heuteIso, statusPill, zuwenig, zeichneChat } from "./firebase-init.js";
import { signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";
import {
  doc, getDoc, setDoc, updateDoc, addDoc, collection, query, where, orderBy, onSnapshot, serverTimestamp,
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
document.title = SHOP.name;
document.querySelectorAll(".shopname").forEach((n) => (n.textContent = SHOP.name));

let ich = null;          // { uid, name, ort }
let produkte = [];
let bestellungen = [];
let korb = {};           // produktId -> menge
let offeneBestellung = null;
let abos = [];           // laufende Live-Abfragen
let chatAbo = null;

function zeige(bereich) {
  $("laden-wird-geladen").hidden = true;
  $("login").hidden = bereich !== "login";
  $("app").hidden = bereich !== "app";
}

function stoppeAlles() {
  abos.forEach((u) => u());
  abos = [];
  if (chatAbo) chatAbo();
  chatAbo = null;
}

// ---------- Anmeldung ----------
let anmeldungLaeuft = false;

onAuthStateChanged(auth, async (user) => {
  if (anmeldungLaeuft) return;
  if (!user) return zeige("login");
  try {
    const snap = await getDoc(doc(db, "mitglieder", user.uid));
    if (snap.exists()) {
      ich = { uid: user.uid, ...snap.data() };
      $("login-name").value = ich.name;
      $("login-ort").value = ich.ort || "";
      if (ich.gesperrt) return gesperrt();
      return betreteLaden();
    }
  } catch (e) {
    console.error(e);
  }
  zeige("login");
});

$("login-form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const name = $("login-name").value.trim();
  const ort = $("login-ort").value.trim();
  const fehler = $("login-fehler");
  fehler.textContent = "";
  if (!name || !ort) return;
  const knopf = ev.submitter;
  knopf.disabled = true;
  anmeldungLaeuft = true;
  try {
    const schonDa = !!auth.currentUser;
    const user = auth.currentUser || (await signInAnonymously(auth)).user;
    const ref = doc(db, "mitglieder", user.uid);
    if (!schonDa) {
      await setDoc(ref, { name, ort, erstellt: serverTimestamp() });
    } else {
      const alt = await getDoc(ref);
      if (alt.exists() && alt.data().gesperrt) return gesperrt();
      if (alt.exists()) await updateDoc(ref, { name, ort });
      else await setDoc(ref, { name, ort, erstellt: serverTimestamp() });
    }
    ich = { uid: user.uid, name, ort };
    betreteLaden();
  } catch (e) {
    console.error(e);
    fehler.textContent = "Das hat nicht geklappt. Versuch es gleich nochmal.";
  } finally {
    knopf.disabled = false;
    anmeldungLaeuft = false;
  }
});

$("name-aendern").addEventListener("click", () => {
  stoppeAlles();
  zeige("login");
  $("login-name").focus();
});

function gesperrt() {
  stoppeAlles();
  $("login-fehler").textContent = "Du bist gerade gesperrt. Frag beim Laden nach!";
  zeige("login");
}

// ---------- Laden ----------
function betreteLaden() {
  stoppeAlles();
  $("wer-name").textContent = ich.name;
  $("wer-ort").textContent = ich.ort;
  korb = JSON.parse(localStorage.getItem("korb-" + ich.uid) || "{}");
  zeige("app");
  $("produkte").replaceChildren(el("div", { class: "leer", style: "grid-column:1/-1" }, "Lade die Regale …"));
  let geladen = false;
  const uhr = setTimeout(() => { if (!geladen) ladeFehler("Die Verbindung hängt."); }, 12000);
  abos.push(() => clearTimeout(uhr));

  // Sperre sofort mitbekommen
  abos.push(onSnapshot(doc(db, "mitglieder", ich.uid), (snap) => {
    if (!snap.exists() || snap.data().gesperrt) gesperrt();
  }, (e) => console.error(e)));

  abos.push(onSnapshot(collection(db, "produkte"), (snap) => {
    geladen = true;
    produkte = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter((p) => p.aktiv !== false)
      .sort((a, b) => (a.sort ?? 999) - (b.sort ?? 999) || String(a.name).localeCompare(b.name));
    for (const id of Object.keys(korb)) if (!produkte.find((p) => p.id === id)) delete korb[id];
    zeichneProdukte();
    zeichneKorb();
  }, (e) => { geladen = true; console.error(e); zuwenig(e) ? gesperrt() : ladeFehler(e.code || e.message); }));

  abos.push(onSnapshot(query(collection(db, "bestellungen"), where("uid", "==", ich.uid)), (snap) => {
    bestellungen = snap.docs
      .map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }), _wartet: d.metadata.hasPendingWrites }))
      .sort((a, b) => (b.erstellt?.toMillis?.() ?? 0) - (a.erstellt?.toMillis?.() ?? 0));
    zeichneBestellungen();
  }, (e) => (zuwenig(e) ? gesperrt() : console.error(e))));
}

function ladeFehler(grund) {
  $("produkte").replaceChildren(el("div", { class: "leer", style: "grid-column:1/-1" },
    el("span", { class: "gross", text: "😕" }),
    el("p", { text: "Die Regale laden gerade nicht." }),
    el("p", { class: "hint", text: `(${grund})` }),
    el("button", { class: "btn", onclick: () => location.reload() }, "Neu laden")));
}

function zeichneProdukte() {
  const box = $("produkte");
  box.replaceChildren();
  if (!produkte.length) {
    box.append(el("div", { class: "leer", style: "grid-column:1/-1" },
      el("span", { class: "gross", text: "📦" }),
      "Die Regale sind noch leer. Schau bald wieder vorbei!"));
    return;
  }
  for (const p of produkte) {
    const menge = korb[p.id] || 0;
    box.append(el("article", { class: "prod" },
      el("div", { class: "prod-emoji", "aria-hidden": "true" },
        p.bild ? el("img", { src: p.bild, alt: "", loading: "lazy" }) : (p.emoji || "🎁")),
      el("h3", { text: p.name }),
      el("p", { text: p.beschreibung || "" }),
      p.normalpreis ? el("div", { class: "spar-zeile" },
        el("span", {}, "Sonst ", el("s", { text: euro(p.normalpreis * Math.max(menge, 1)) }), " im Laden"),
        menge > 0 ? el("b", { class: "spar", text: `${euro(Math.max(0, p.normalpreis - stueckpreis(p, menge)) * menge)} gespart` }) : null) : null,
      (p.staffel || []).length ? el("div", { class: "staffel" },
        el("span", { class: "staffel-titel", text: "Mengenrabatt" }),
        p.staffel.map((st) => el("button", {
          class: `chip${menge >= st.ab ? " chip-an" : ""}`,
          onclick: () => setze(p.id, st.ab),
          "aria-label": `${st.ab} Stück für ${preis(st.ab * st.preis)} in den Korb`,
        }, `${st.ab} Stück · ${preis(st.ab * st.preis)}`))) : null,
      el("div", { class: "prod-unten" },
        el("span", { class: "preis" }, menge && stueckpreis(p, menge) < (p.preis || 0)
          ? [el("s", { class: "alt", text: preis(p.preis) }), " ", `je ${preis(stueckpreis(p, menge))}`]
          : preis(p.preis || 0)),
        el("span", { class: "stepper" },
          el("button", { class: "icon-btn", "aria-label": `${p.name}: eins weniger`, disabled: menge === 0, onclick: () => aendere(p.id, -1) }, "−"),
          el("output", { "aria-live": "polite", text: menge }),
          el("button", { class: "icon-btn", "aria-label": `${p.name}: eins mehr`, disabled: menge >= 99, onclick: () => aendere(p.id, 1) }, "+")))));
  }
}

function aendere(id, d) {
  setze(id, (korb[id] || 0) + d);
}

function setze(id, wert) {
  const n = Math.max(0, Math.min(99, wert));
  if (n) korb[id] = n; else delete korb[id];
  localStorage.setItem("korb-" + ich.uid, JSON.stringify(korb));
  zeichneProdukte();
  zeichneKorb();
}

function korbZeilen() {
  return Object.entries(korb)
    .map(([id, menge]) => ({ p: produkte.find((x) => x.id === id), menge }))
    .filter((z) => z.p)
    .map((z) => ({ ...z, stueck: stueckpreis(z.p, z.menge) }));
}

function zeichneKorb() {
  const zeilen = korbZeilen();
  const anzahl = zeilen.reduce((s, z) => s + z.menge, 0);
  const summe = zeilen.reduce((s, z) => s + z.menge * z.stueck, 0);
  const imShop = !$("tab-shop").hidden;
  $("korb-bar").hidden = !anzahl || !imShop;
  $("korb-anzahl").textContent = anzahl === 1 ? "1 Sache" : `${anzahl} Sachen`;
  $("korb-summe").textContent = preis(summe);
  const sparBar = zeilen.reduce((s, z) => s + Math.max(0, (z.p.normalpreis || 0) - z.stueck) * z.menge, 0);
  $("korb-bar-spar").hidden = !sparBar;
  $("korb-bar-spar").textContent = `${euro(sparBar)} gespart`;
  $("korb-summe2").textContent = preis(summe);
  const spar = zeilen.reduce((s, z) => s + Math.max(0, (z.p.normalpreis || 0) - z.stueck) * z.menge, 0);
  $("korb-spar").hidden = !spar;
  $("korb-spar-wert").textContent = euro(spar);
  $("korb-zeilen").replaceChildren(...zeilen.map((z) => el("li", {},
    el("span", {}, `${z.menge} × ${z.p.emoji || "🎁"} ${z.p.name}`,
      z.stueck < (z.p.preis || 0) ? el("span", { class: "hint", text: ` (Rabatt: je ${preis(z.stueck)})` }) : null),
    el("span", { text: preis(z.menge * z.stueck) }))));
}

$("korb-oeffnen").addEventListener("click", () => {
  $("korb-fehler").textContent = "";
  $("korb-tag").min = heuteIso();
  if (!$("korb-tag").value || $("korb-tag").value < heuteIso()) $("korb-tag").value = heuteIso(1);
  $("korb-dialog").showModal();
});
$("korb-zu").addEventListener("click", () => $("korb-dialog").close());

$("korb-senden").addEventListener("click", async () => {
  const zeilen = korbZeilen();
  if (!zeilen.length) return;
  const tag = $("korb-tag").value;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tag)) { $("korb-fehler").textContent = "Bitte wähl aus, wann du es brauchst."; return; }
  if (tag < heuteIso()) { $("korb-fehler").textContent = "Der Tag liegt in der Vergangenheit."; return; }
  const knopf = $("korb-senden");
  knopf.disabled = true;
  try {
    const ref = await addDoc(collection(db, "bestellungen"), {
      uid: ich.uid,
      name: ich.name,
      ort: ich.ort,
      positionen: zeilen.map((z) => ({ id: z.p.id, name: z.p.name, emoji: z.p.emoji || "🎁", preis: z.stueck, normalpreis: z.p.normalpreis || 0, menge: z.menge })),
      summe: zeilen.reduce((s, z) => s + z.menge * z.stueck, 0),
      notiz: $("korb-notiz").value.trim(),
      bisDatum: tag,
      status: "offen",
      erstellt: serverTimestamp(),
      letzteNachricht: serverTimestamp(),
      ungelesenAdmin: true,
      ungelesenKunde: false,
    });
    korb = {};
    localStorage.removeItem("korb-" + ich.uid);
    $("korb-notiz").value = "";
    $("korb-dialog").close();
    zeichneProdukte();
    wechsleTab("meine");
    oeffneBestellung(ref.id);
    toast("Bestellung ist raus! 🎉");
  } catch (e) {
    console.error(e);
    $("korb-fehler").textContent = zuwenig(e) ? "Du darfst gerade nicht bestellen." : "Das hat nicht geklappt. Versuch es nochmal.";
  } finally {
    knopf.disabled = false;
  }
});

// ---------- Tabs ----------
document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => wechsleTab(t.dataset.tab)));
function wechsleTab(name) {
  document.querySelectorAll(".tab").forEach((t) => t.setAttribute("aria-selected", t.dataset.tab === name));
  $("tab-shop").hidden = name !== "shop";
  $("tab-meine").hidden = name !== "meine";
  zeichneKorb();
}

// ---------- Meine Bestellungen + Chat ----------
function zeichneBestellungen() {
  const ungelesen = bestellungen.filter((b) => b.ungelesenKunde).length;
  $("badge-meine").hidden = !ungelesen;
  $("badge-meine").textContent = ungelesen;

  const gesamt = bestellungen.filter((b) => b.status !== "abgelehnt").reduce((s, b) => s + ersparnis(b.positionen), 0);
  zeigeErsparnis(gesamt);
  const liste = $("meine-liste");
  liste.replaceChildren();
  $("spar-meine").replaceChildren(gesamt > 0 ? sparBanner(gesamt, bestellungen.filter((b) => b.status !== "abgelehnt").length) : "");
  if (!bestellungen.length) {
    liste.append(el("div", { class: "leer" }, el("span", { class: "gross", text: "🛒" }), "Du hast noch nichts bestellt."));
    $("meine-detail").replaceChildren(el("p", { class: "chat-leer", style: "padding:40px 16px", text: "Hier siehst du deine Bestellung und kannst mit dem Laden schreiben." }));
    return;
  }
  for (const b of bestellungen) {
    liste.append(el("button", { class: "best", "aria-current": b.id === offeneBestellung, onclick: () => oeffneBestellung(b.id) },
      el("div", { class: "best-kopf" },
        el("b", {}, b.ungelesenKunde ? el("span", { class: "punkt", title: "Neue Nachricht" }) : null, datum(b.erstellt)),
        statusPill(b.status)),
      el("div", { class: "best-was", text: b.positionen.map((p) => `${p.menge}× ${p.name}`).join(", ") }),
      b.bisDatum ? el("div", {}, wunschtagPill(b.bisDatum)) : null,
      ersparnis(b.positionen) > 0 ? el("div", { class: "spar", text: `${euro(ersparnis(b.positionen))} gespart` }) : null));
  }
  if (offeneBestellung) zeichneDetailKopf();
  else if (window.matchMedia("(min-width: 761px)").matches) {
    // Nur Bestellungen öffnen, die schon gespeichert sind, sonst lehnt die Datenbank den Chat ab.
    const erste = bestellungen.find((b) => !b._wartet);
    if (erste) oeffneBestellung(erste.id);
  }
}

function sparBanner(betrag, anzahl) {
  return el("div", { class: "spar-banner" },
    el("span", { class: "spar-banner-text", text: "Du hast insgesamt" }),
    el("b", { text: euro(betrag) }),
    el("span", { class: "spar-banner-text", text: "gespart" }),
    anzahl ? el("span", { class: "spar-banner-klein", text: anzahl === 1 ? "mit 1 Bestellung" : `mit ${anzahl} Bestellungen` }) : null);
}

function zeigeErsparnis(betrag) {
  const box = $("spar-oben");
  box.replaceChildren();
  if (betrag > 0) box.append(sparBanner(betrag, bestellungen.filter((b) => b.status !== "abgelehnt").length));
}

function oeffneBestellung(id) {
  offeneBestellung = id;
  $("meine-split").classList.add("offen-detail");
  const detail = $("meine-detail");
  const chat = el("div", { class: "chat", id: "chat", "aria-live": "polite" });
  const input = el("input", { type: "text", maxlength: "1000", placeholder: "Nachricht schreiben …", "aria-label": "Nachricht" });
  const form = el("form", { class: "chat-form", onsubmit: (ev) => { ev.preventDefault(); sende(input); } },
    input, el("button", { class: "btn", type: "submit" }, "Senden"));
  detail.replaceChildren(el("div", { class: "detail-kopf", id: "detail-kopf" }), chat, form);
  zeichneDetailKopf();
  zeichneBestellungen();

  hoereChat(id, chat, 0);
}

function hoereChat(id, chat, versuch) {
  if (chatAbo) chatAbo();
  chatAbo = onSnapshot(query(collection(db, "bestellungen", id, "nachrichten"), orderBy("zeit")),
    (snap) => zeichneChat(chat, snap.docs, "kunde"),
    (e) => {
      console.warn("Chat:", e.code);
      if (versuch < 5 && offeneBestellung === id) setTimeout(() => offeneBestellung === id && hoereChat(id, chat, versuch + 1), 1000 * (versuch + 1));
      else chat.replaceChildren(el("p", { class: "chat-leer", text: "Chat lädt gerade nicht. Bitte Seite neu laden." }));
    });
}

function zeichneDetailKopf() {
  const b = bestellungen.find((x) => x.id === offeneBestellung);
  const kopf = $("detail-kopf");
  if (!b || !kopf) return;
  if (b.ungelesenKunde) updateDoc(doc(db, "bestellungen", b.id), { ungelesenKunde: false }).catch(console.error);
  kopf.replaceChildren(
    el("button", { class: "btn btn-ghost btn-small zurueck", onclick: () => { offeneBestellung = null; $("meine-split").classList.remove("offen-detail"); zeichneBestellungen(); } }, "← Alle Bestellungen"),
    el("div", { class: "best-kopf" }, el("h3", { text: `Bestellung vom ${datum(b.erstellt)}` }), statusPill(b.status)),
    b.bisDatum ? el("div", {}, "Gebraucht: ", wunschtagPill(b.bisDatum)) : null,
    el("ul", { class: "zeilen" }, b.positionen.map((p) => el("li", {},
      el("span", {}, `${p.menge} × ${p.emoji} ${p.name}`), el("span", { text: preis(p.menge * p.preis) })))),
    el("div", { class: "summe", style: "margin:0;font-size:16px" }, el("span", { text: "Zusammen" }), el("span", { text: preis(b.summe) })),
    ersparnis(b.positionen) > 0 ? el("div", { class: "summe spar", style: "margin:0;font-size:16px" }, el("span", { text: "Gespart" }), el("span", { text: euro(ersparnis(b.positionen)) })) : null,
    b.notiz ? el("div", { class: "notiz", text: `Deine Nachricht: ${b.notiz}` }) : null);
}

async function sende(input) {
  const text = input.value.trim();
  if (!text || !offeneBestellung) return;
  input.value = "";
  try {
    await addDoc(collection(db, "bestellungen", offeneBestellung, "nachrichten"), {
      von: "kunde", uid: ich.uid, text, zeit: serverTimestamp(),
    });
    await updateDoc(doc(db, "bestellungen", offeneBestellung), { letzteNachricht: serverTimestamp(), ungelesenAdmin: true });
  } catch (e) {
    console.error(e);
    input.value = text;
    toast("Nachricht ging nicht raus.");
  }
}

function toast(text) {
  const t = el("div", { class: "toast", role: "status", text });
  document.body.append(t);
  setTimeout(() => t.remove(), 2600);
}
