# Lennys Laden – Spiel-Shop für Freunde

Ein Laden nur zum Spaß: Freunde kommen mit einem Code rein, bestellen mit Spielgeld (Taler),
und du chattest mit ihnen über jede Bestellung.

- **Laden für Freunde:** https://website-9663a.web.app
- **Chef-Seite:** https://website-9663a.web.app/admin.html

## So funktioniert's

| Wer | Was |
| --- | --- |
| Freunde | Link öffnen (z. B. `…/?code=LENNY`), Namen eingeben, aussuchen, bestellen, chatten |
| Du (Chef) | Mit Google anmelden, Bestellungen sehen, Status setzen, antworten, Produkte und Codes verwalten |

- Ein Code kann für alle gelten oder für jeden einen eigenen geben.
- Wird ein Code gelöscht, kommt keiner mehr damit rein, auch wer schon drin war.
- Jeder Freund sieht nur seine eigenen Bestellungen und Chats.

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
codes/{CODE}                     gültige Zugangscodes
mitglieder/{uid}                 Freunde: name, code
produkte/{id}                    emoji, name, beschreibung, preis, aktiv
bestellungen/{id}                uid, name, positionen, summe, notiz, status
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
