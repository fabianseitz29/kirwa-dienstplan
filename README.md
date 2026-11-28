# 🍺 Kirwa-Dienstplan

Online-Schichtplan für unsere Kirchweih. Jeder kann sich selbst in eine Schicht eintragen oder austragen.
Wenn sich jemand **austrägt**, bekommt der Organisator automatisch eine **E-Mail** und/oder **WhatsApp**.

- 📱 Fürs Handy gemacht, kein Login für Helfer
- 🔢 Schichten wie auf den Papierplänen (Samstag + Montag), Plätze live gezählt
- ⚠️ Warnung, wenn sich jemand in zwei gleichzeitige Schichten einträgt
- 🔑 Organisator-Bereich (PIN): Empfänger für E-Mail/WhatsApp ändern, Plätze anpassen, Einträge bearbeiten, Eintragung schließen
- 📄 Export als PDF (Layout wie die alten Pläne) und Excel (CSV)
- 🔒 Telefonnummern sieht nur der Organisator

**Aufbau (komplett kostenlos):**
Webseite auf GitHub Pages → Google Apps Script (Backend) → Google Sheet (Datenspeicher).
E-Mails gehen über dein Google-Konto raus, WhatsApp über [CallMeBot](https://www.callmebot.com/blog/free-api-whatsapp-messages/).

> Solange kein Backend eingetragen ist, läuft die Seite im **Demo-Modus** (Einträge nur im eigenen Browser, PIN `1234`). So kannst du alles gefahrlos ausprobieren.

---

## Einrichtung (ca. 15 Minuten)

### 1. Webseite einschalten (GitHub Pages)
1. Im Repository auf **Settings → Pages**
2. *Source*: **Deploy from a branch**, *Branch*: **main** / **/(root)** → **Save**
3. Nach 1–2 Minuten ist die Seite erreichbar unter
   **https://fabianseitz29.github.io/kirwa-dienstplan/**

### 2. Backend anlegen (Google Apps Script)
1. Auf [sheets.new](https://sheets.new) ein neues Google Sheet anlegen, z. B. „Kirwa-Dienstplan“
2. Im Sheet: **Erweiterungen → Apps Script**
3. Den kompletten Inhalt von [`backend/Code.gs`](backend/Code.gs) hineinkopieren (alten Code ersetzen) → 💾 Speichern
4. Oben im Funktions-Dropdown **`setup`** auswählen → **Ausführen**
   - Google fragt nach Berechtigungen → Konto wählen → „Erweitert“ → „Zu … wechseln (unsicher)“ → **Zulassen**
     (Das ist normal bei eigenen Skripten.)
   - Danach gibt es im Sheet die Tabellen **Eintraege** und **Protokoll**. Die Start-PIN ist **1234**.
5. **Bereitstellen → Neue Bereitstellung** → Zahnrad → **Web-App**
   - *Ausführen als*: **Ich**
   - *Zugriff*: **Jeder**
   - → **Bereitstellen** und die **Web-App-URL** kopieren (endet auf `/exec`)

### 3. Webseite mit Backend verbinden
1. In GitHub die Datei [`config.js`](config.js) öffnen → ✏️ Bearbeiten
2. Die URL eintragen:
   ```js
   backendUrl: "https://script.google.com/macros/s/XXXX/exec",
   ```
3. **Commit changes** → nach ca. 1 Minute ist die Seite live mit echtem Speicher.

### 4. Benachrichtigungen einstellen
Auf der Webseite ganz unten **„Organisator“** → PIN `1234` → Einstellungen:

- **PIN sofort ändern!**
- **E-Mail:** Adressen eintragen (eine pro Zeile). Deine eigene Google-Adresse ist schon voreingetragen.
- **WhatsApp (CallMeBot, kostenlos):**
  1. Die Nummer **+34 644 51 95 23** im Handy als Kontakt speichern (z. B. „CallMeBot“)
  2. Per WhatsApp an diesen Kontakt schicken: `I allow callmebot to send me messages`
  3. Du bekommst eine Antwort mit deinem **API-Key**
  4. Im Organisator-Bereich eintragen: `+491701234567;123456` (Nummer;API-Key, eine Zeile pro Empfänger)
  - Jeder Empfänger muss Schritt 1–3 selbst einmal machen.
  - Der Dienst ist kostenlos, aber ohne Garantie. Wenn mal nichts ankommt, bleibt die E-Mail als Absicherung.
- **„Test-Nachricht senden“** drücken und prüfen, ob alles ankommt.

Alles, was hier eingestellt wird, liegt im Google-Backend und **nicht** im (öffentlichen) Code.

### 5. Link in die WhatsApp-Gruppe
Unten auf der Seite **„Link teilen“**, oder einfach die URL posten. Es erscheint ein Vorschaubild.

---

## Häufige Aufgaben

| Was | Wie |
|---|---|
| Plätze einer Schicht ändern | Organisator → „Plätze pro Schicht“ → Speichern |
| Eintragung schließen | Organisator → „Eintragung schließen“ anhaken |
| Neues Jahr | Exportieren → „Alle Einträge löschen“ → Jahr ändern |
| Neue Bereiche/Schichten/Tage | In `config.js` ergänzen (jede Schicht braucht eine eindeutige `id`) |
| Wer hat wann was gemacht? | Google Sheet → Tabelle **Protokoll** |
| Backend-Code geändert | Apps Script → Bereitstellen → **Bereitstellungen verwalten** → ✏️ → Version „Neu“ → Bereitstellen (URL bleibt gleich) |

## Hinweise
- Austragen kann jeder jeden. Dafür gibt es die Benachrichtigung und das Protokoll.
- Ist die Eintragung geschlossen, kann nur noch der Organisator ändern. Dann gibt es auch keine Benachrichtigungen.
- Löscht der Organisator selbst etwas, wird keine Benachrichtigung verschickt.
- Google erlaubt mit einem normalen Konto ca. 100 E-Mails pro Tag. Das reicht dicke.
