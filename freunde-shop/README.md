# Der Laden – Spiel-Shop für Freunde

Ein Laden nur zum Spaß: Freunde melden sich mit Name und Wohnort an, bestellen (Preise in €, nur zum Spaß),
und du chattest mit ihnen über jede Bestellung.

- **Laden für Freunde:** https://website-9663a.web.app
- **Chef-Seite:** https://website-9663a.web.app/admin.html

## So funktioniert's

| Wer | Was |
| --- | --- |
| Freunde | Link öffnen, Name und Wohnort (nur Ort) eingeben, aussuchen, bestellen, chatten |
| Du (Chef) | Mit Google anmelden, Bestellungen sehen, Status setzen, antworten, Produkte verwalten, Freunde sperren |

- Wer den Link hat, kann sich anmelden. Gesperrte Freunde können nichts mehr sehen oder bestellen.
- Man bleibt im selben Browser angemeldet, auch nach Schließen des Tabs.
  Neues Gerät, anderer Browser, privater Modus oder gelöschte Browserdaten = neue Anmeldung, alte Bestellungen sind dort nicht zu sehen.
- Jeder Freund sieht nur seine eigenen Bestellungen und Chats.
- Produkte können einen Mengenrabatt haben (Feld „Mengenrabatt“, z. B. `10=6, 20=5`).

## Dateien

| Datei | Inhalt |
| --- | --- |
| `public/index.html`, `public/shop.js` | Laden für Freunde |
| `public/admin.html`, `public/admin.js` | Chef-Seite |
| `public/firebase-init.js` | Firebase-Verbindung, **Ladenname und Währung** (`SHOP`) |
| `public/style.css` | Aussehen |
| `firestore.rules` | Wer was darf (wird bei Firebase geprüft) |

## Daten in Firestore

```
admins/{uid}                     Chefs (nur über die Firebase-Konsole anlegen)
mitglieder/{uid}                 Freunde: name, ort, gesperrt
produkte/{id}                    emoji, bild, name, beschreibung, preis, staffel, aktiv
bestellungen/{id}                uid, name, ort, positionen, summe, notiz, status
bestellungen/{id}/nachrichten/   Chat zur Bestellung
```

## Veröffentlichen

```
cd freunde-shop
npx firebase-tools deploy --only firestore:rules,hosting
```

## Lokal testen (ohne echte Daten)

```
cd freunde-shop
npx firebase-tools emulators:start --only auth,firestore,hosting
```
Dann `http://localhost:5000/?emulator` öffnen (Chef-Seite: `/admin.html?emulator`).
