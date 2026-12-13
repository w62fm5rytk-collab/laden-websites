import { auth, db, SHOP, el, preis, stueckpreis, datum, statusPill, zuwenig, zeichneChat } from "./firebase-init.js";
import { signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";
import {
  doc, getDoc, setDoc, updateDoc, addDoc, collection, query, where, orderBy, onSnapshot, serverTimestamp,
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
document.title = SHOP.name;
document.querySelectorAll(".shopname").forEach((n) => (n.textContent = SHOP.name));

// Code aus dem Link übernehmen (…/?code=ABC)
const params = new URLSearchParams(location.search);
if (params.get("code")) $("login-code").value = params.get("code").toUpperCase();

let ich = null;          // { uid, name, code }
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
onAuthStateChanged(auth, async (user) => {
  if (!user) return zeige("login");
  try {
    const snap = await getDoc(doc(db, "mitglieder", user.uid));
    if (snap.exists()) {
      ich = { uid: user.uid, ...snap.data() };
      $("login-name").value = ich.name;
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
  const code = $("login-code").value.trim().toUpperCase();
  const fehler = $("login-fehler");
  fehler.textContent = "";
  if (!name || !code) return;
  if (!/^[A-Z0-9-]{3,30}$/.test(code)) {
    fehler.textContent = "Der Code stimmt nicht.";
    return;
  }
  const knopf = ev.submitter;
  knopf.disabled = true;
  try {
    const user = auth.currentUser || (await signInAnonymously(auth)).user;
    const ref = doc(db, "mitglieder", user.uid);
    const alt = await getDoc(ref);
    if (alt.exists()) await updateDoc(ref, { name, code });
    else await setDoc(ref, { name, code, erstellt: serverTimestamp() });
    ich = { uid: user.uid, name, code };
    if (params.has("code")) history.replaceState(null, "", location.pathname + (params.has("emulator") ? "?emulator" : ""));
    betreteLaden();
  } catch (e) {
    console.error(e);
    fehler.textContent = zuwenig(e)
      ? "Der Code stimmt nicht. Frag nochmal nach!"
      : "Das hat nicht geklappt. Versuch es gleich nochmal.";
  } finally {
    knopf.disabled = false;
  }
});

$("name-aendern").addEventListener("click", () => {
  stoppeAlles();
  $("login-code").value = ich?.code || "";
  zeige("login");
  $("login-name").focus();
});

function rausgeflogen() {
  stoppeAlles();
  $("login-fehler").textContent = "Dein Code gilt nicht mehr. Frag nach einem neuen!";
  $("login-code").value = "";
  zeige("login");
}

// ---------- Laden ----------
function betreteLaden() {
  stoppeAlles();
  $("wer-name").textContent = ich.name;
  korb = JSON.parse(localStorage.getItem("korb-" + ich.uid) || "{}");
  zeige("app");

  abos.push(onSnapshot(collection(db, "produkte"), (snap) => {
    produkte = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter((p) => p.aktiv !== false)
      .sort((a, b) => (a.sort ?? 999) - (b.sort ?? 999) || String(a.name).localeCompare(b.name));
    for (const id of Object.keys(korb)) if (!produkte.find((p) => p.id === id)) delete korb[id];
    zeichneProdukte();
    zeichneKorb();
  }, (e) => (zuwenig(e) ? rausgeflogen() : console.error(e))));

  abos.push(onSnapshot(query(collection(db, "bestellungen"), where("uid", "==", ich.uid)), (snap) => {
    bestellungen = snap.docs
      .map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) }))
      .sort((a, b) => (b.erstellt?.toMillis?.() ?? 0) - (a.erstellt?.toMillis?.() ?? 0));
    zeichneBestellungen();
  }, (e) => (zuwenig(e) ? rausgeflogen() : console.error(e))));
}

function zeichneProdukte() {
  const box = $("produkte");
  box.replaceChildren();
  if (!produkte.length) {
    box.append(el("div", { class: "leer", style: "grid-column:1/-1" },
      el("span", { class: "gross", text: "🐕" }),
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
  $("korb-summe2").textContent = preis(summe);
  $("korb-zeilen").replaceChildren(...zeilen.map((z) => el("li", {},
    el("span", {}, `${z.menge} × ${z.p.emoji || "🎁"} ${z.p.name}`,
      z.stueck < (z.p.preis || 0) ? el("span", { class: "hint", text: ` (Rabatt: je ${preis(z.stueck)})` }) : null),
    el("span", { text: preis(z.menge * z.stueck) }))));
}

$("korb-oeffnen").addEventListener("click", () => {
  $("korb-fehler").textContent = "";
  $("korb-dialog").showModal();
});
$("korb-zu").addEventListener("click", () => $("korb-dialog").close());

$("korb-senden").addEventListener("click", async () => {
  const zeilen = korbZeilen();
  if (!zeilen.length) return;
  const knopf = $("korb-senden");
  knopf.disabled = true;
  try {
    const ref = await addDoc(collection(db, "bestellungen"), {
      uid: ich.uid,
      name: ich.name,
      positionen: zeilen.map((z) => ({ id: z.p.id, name: z.p.name, emoji: z.p.emoji || "🎁", preis: z.stueck, menge: z.menge })),
      summe: zeilen.reduce((s, z) => s + z.menge * z.stueck, 0),
      notiz: $("korb-notiz").value.trim(),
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
    $("korb-fehler").textContent = zuwenig(e) ? "Du darfst gerade nicht bestellen. Ist dein Code noch gültig?" : "Das hat nicht geklappt. Versuch es nochmal.";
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

  const liste = $("meine-liste");
  liste.replaceChildren();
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
      el("div", { class: "best-was", text: b.positionen.map((p) => `${p.menge}× ${p.name}`).join(", ") })));
  }
  if (offeneBestellung) zeichneDetailKopf();
  else if (window.matchMedia("(min-width: 761px)").matches) oeffneBestellung(bestellungen[0].id);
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

  if (chatAbo) chatAbo();
  chatAbo = onSnapshot(query(collection(db, "bestellungen", id, "nachrichten"), orderBy("zeit")),
    (snap) => zeichneChat(chat, snap.docs, "kunde"),
    (e) => console.error(e));
}

function zeichneDetailKopf() {
  const b = bestellungen.find((x) => x.id === offeneBestellung);
  const kopf = $("detail-kopf");
  if (!b || !kopf) return;
  if (b.ungelesenKunde) updateDoc(doc(db, "bestellungen", b.id), { ungelesenKunde: false }).catch(console.error);
  kopf.replaceChildren(
    el("button", { class: "btn btn-ghost btn-small zurueck", onclick: () => { offeneBestellung = null; $("meine-split").classList.remove("offen-detail"); zeichneBestellungen(); } }, "← Alle Bestellungen"),
    el("div", { class: "best-kopf" }, el("h3", { text: `Bestellung vom ${datum(b.erstellt)}` }), statusPill(b.status)),
    el("ul", { class: "zeilen" }, b.positionen.map((p) => el("li", {},
      el("span", {}, `${p.menge} × ${p.emoji} ${p.name}`), el("span", { text: preis(p.menge * p.preis) })))),
    el("div", { class: "summe", style: "margin:0;font-size:16px" }, el("span", { text: "Zusammen" }), el("span", { text: preis(b.summe) })),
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
