/**
 * Kirwa-Dienstplan – Backend für Google Apps Script
 * -------------------------------------------------
 * Speichert alle Einträge in diesem Google Sheet und verschickt
 * Benachrichtigungen per E-Mail (über dein Google-Konto) und
 * WhatsApp (über GREEN-API oder CallMeBot).
 *
 * Einrichtung: siehe README.md im Repository.
 * 1. Funktion "setup" einmal ausführen (Berechtigungen bestätigen)
 * 2. Bereitstellen → Neue Bereitstellung → Web-App
 *    Ausführen als: Ich · Zugriff: Jeder
 */

const SHEET_ENTRIES = 'Eintraege';
const SHEET_LOG = 'Protokoll';
// ID des Google Sheets (steht in dessen URL zwischen /d/ und /edit). Leer lassen,
// wenn das Skript über Erweiterungen → Apps Script direkt im Sheet erstellt wurde.
const SPREADSHEET_ID = '';
const START_PIN = '1234'; // Wird nur beim ersten setup() gesetzt – danach im Organisator-Bereich ändern!

const DEFAULT_SETTINGS = {
  year: String(new Date().getFullYear()),
  eventDate: '',
  locked: false,
  slotOverrides: {},
  notifyEmailOn: true,
  emails: [],
  notifyWaOn: false,
  waRecipients: [],      // [{phone:'+49170...', apikey:'123456'}]
  notifyGreenOn: false,  // WhatsApp über GREEN-API
  greenApiUrl: 'https://api.green-api.com',
  greenId: '',
  greenToken: '',
  greenRecipients: [],   // ['+49170...']
  notifyOnAdd: false
};

// ---------------------------------------------------------------
// Einmalige Einrichtung
// ---------------------------------------------------------------
function setup() {
  const ss = book();
  let sh = ss.getSheetByName(SHEET_ENTRIES);
  if (!sh) sh = ss.insertSheet(SHEET_ENTRIES);
  if (sh.getLastRow() === 0) {
    sh.appendRow(['id', 'shiftId', 'vorname', 'nachname', 'telefon', 'erstellt', 'schicht', 'key']);
    sh.setFrozenRows(1);
  }
  if (sh.getRange(1, 8).getValue() === '') sh.getRange(1, 8).setValue('key');
  let log = ss.getSheetByName(SHEET_LOG);
  if (!log) log = ss.insertSheet(SHEET_LOG);
  if (log.getLastRow() === 0) {
    log.appendRow(['Zeitpunkt', 'Aktion', 'Name', 'Schicht', 'Info']);
    log.setFrozenRows(1);
  }
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('ADMIN_PIN')) props.setProperty('ADMIN_PIN', START_PIN);
  if (!props.getProperty('SETTINGS')) {
    const s = Object.assign({}, DEFAULT_SETTINGS);
    const me = Session.getEffectiveUser().getEmail();
    if (me) s.emails = [me];
    props.setProperty('SETTINGS', JSON.stringify(s));
  }
  // Berechtigungen für Mail + externe Aufrufe einmal anfordern
  MailApp.getRemainingDailyQuota();
  Logger.log('Setup fertig. Start-PIN: ' + props.getProperty('ADMIN_PIN'));
}

// ---------------------------------------------------------------
// HTTP-Endpunkte
// ---------------------------------------------------------------
function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) || 'list';
    if (action === 'list') return json(publicData());
    return json({ error: 'Unbekannte Aktion' });
  } catch (err) {
    return json({ error: String(err.message || err) });
  }
}

function doPost(e) {
  let req;
  try { req = JSON.parse(e.postData.contents); } catch (x) { return json({ error: 'Ungültige Anfrage' }); }
  try { return json(handle(req)); } catch (err) { return json({ error: String(err.message || err) }); }
}

function handle(req) {
  const isAdmin = checkPin(req.pin);
  const needAdmin = () => { if (!isAdmin) { Utilities.sleep(800); throw new Error('PIN falsch.'); } };

  switch (req.action) {
    case 'add': return withLock(() => addEntry(req, isAdmin));
    case 'remove': return withLock(() => removeEntry(req, isAdmin));
    case 'adminGet': needAdmin(); return adminData();
    case 'adminSave': needAdmin(); saveSettings(req.settings || {}); return adminData();
    case 'adminUpdate': needAdmin(); return withLock(() => { updateEntry(req); return adminData(); });
    case 'adminReset': needAdmin(); return withLock(() => { resetEntries(); return adminData(); });
    case 'adminSetPin':
      needAdmin();
      if (String(req.newPin || '').length < 4) throw new Error('PIN mindestens 4 Zeichen.');
      PropertiesService.getScriptProperties().setProperty('ADMIN_PIN', String(req.newPin));
      return { ok: true };
    case 'adminTest':
      needAdmin();
      notify('Kirwa-Dienstplan: Test', 'Test-Nachricht vom Kirwa-Dienstplan ✔ – die Benachrichtigungen funktionieren.', true);
      return { ok: true };
  }
  throw new Error('Unbekannte Aktion');
}

// ---------------------------------------------------------------
// Einträge
// ---------------------------------------------------------------
function addEntry(req, isAdmin) {
  const s = getSettings();
  if (s.locked && !isAdmin) throw new Error('Die Eintragung ist geschlossen.');
  const shiftId = clean(req.shiftId, 40);
  const vn = clean(req.vorname, 40), nn = clean(req.nachname, 40), tel = cleanTel(req.telefon);
  if (!shiftId || !/^[a-z0-9-]+$/i.test(shiftId)) throw new Error('Ungültige Schicht.');
  if (!vn || !nn) throw new Error('Bitte Vor- und Nachname angeben.');
  const ov = s.slotOverrides[shiftId];
  const max = ov !== undefined && ov !== null && ov !== '' ? Number(ov) : Math.min(50, Math.max(0, Number(req.max) || 0));

  const rows = readEntries();
  const inShift = rows.filter(r => r.shiftId === shiftId);
  if (inShift.length >= max) throw new Error('Diese Schicht ist leider schon voll.');
  const full = norm(vn + ' ' + nn);
  if (inShift.some(r => norm(r.vorname + ' ' + r.nachname) === full)) throw new Error('Du bist in dieser Schicht schon eingetragen.');

  const lbl = clean(req.label, 200);
  const id = Utilities.getUuid();
  const key = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  sheet(SHEET_ENTRIES).appendRow([id, shiftId, vn, nn, tel ? "'" + tel : '', new Date().toISOString(), lbl, key]);
  log('Eingetragen', vn + ' ' + nn, lbl, tel);
  if (s.notifyOnAdd) {
    notify('Kirwa: Neuer Eintrag – ' + vn + ' ' + nn,
      '✅ Neu eingetragen\n\n' + vn + ' ' + nn + '\n' + lbl + (tel ? '\nTel: ' + tel : '') + '\n\nZeit: ' + now());
  }
  // Schlüssel nur an den Eintragenden zurückgeben – damit kann nur er sich wieder austragen
  return Object.assign(publicData(), { myId: id, myKey: key });
}

function removeEntry(req, isAdmin) {
  const s = getSettings();
  if (s.locked && !isAdmin) throw new Error('Die Eintragung ist geschlossen – bitte beim Organisator melden.');
  const sh = sheet(SHEET_ENTRIES);
  const data = sh.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(req.id)) {
      const name = data[i][2] + ' ' + data[i][3];
      const lbl = data[i][6] || clean(req.label, 200) || data[i][1];
      const tel = String(data[i][4] || '');
      if (!isAdmin && (!data[i][7] || String(data[i][7]) !== String(req.key || ''))) {
        throw new Error('Austragen geht nur von dem Gerät, mit dem du dich eingetragen hast – bitte beim Organisator melden.');
      }
      sh.deleteRow(i + 1);
      log(isAdmin ? 'Gelöscht (Organisator)' : 'Ausgetragen', name, lbl, tel);
      if (!(isAdmin && req.silent)) {
        notify('Kirwa: ' + name + ' hat sich ausgetragen',
          '❌ Ausgetragen\n\n' + name + '\n' + lbl + (tel ? '\nTel: ' + tel : '') +
          '\n\nZeit: ' + now() + '\n\nDer Platz ist jetzt wieder frei.');
      }
      return publicData();
    }
  }
  throw new Error('Eintrag nicht gefunden (evtl. schon gelöscht).');
}

function updateEntry(req) {
  const sh = sheet(SHEET_ENTRIES);
  const data = sh.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(req.id)) {
      const vn = clean(req.vorname, 40), nn = clean(req.nachname, 40), tel = cleanTel(req.telefon);
      if (!vn || !nn) throw new Error('Bitte Vor- und Nachname angeben.');
      sh.getRange(i + 1, 3, 1, 3).setValues([[vn, nn, tel ? "'" + tel : '']]);
      log('Bearbeitet (Organisator)', vn + ' ' + nn, data[i][6], tel);
      return;
    }
  }
  throw new Error('Eintrag nicht gefunden.');
}

function resetEntries() {
  const sh = sheet(SHEET_ENTRIES);
  if (sh.getLastRow() > 1) sh.deleteRows(2, sh.getLastRow() - 1);
  log('Alle Einträge gelöscht (Organisator)', '', '', '');
}

function readEntries() {
  const data = sheet(SHEET_ENTRIES).getDataRange().getValues();
  const out = [];
  for (let i = 1; i < data.length; i++) {
    const r = data[i];
    if (!r[0]) continue;
    out.push({ id: String(r[0]), shiftId: String(r[1]), vorname: String(r[2]), nachname: String(r[3]),
      telefon: String(r[4] || ''), created: r[5] instanceof Date ? r[5].toISOString() : String(r[5] || '') });
  }
  return out;
}

// ---------------------------------------------------------------
// Antworten
// ---------------------------------------------------------------
function publicData() {
  const s = getSettings();
  return {
    // Telefonnummern werden öffentlich NICHT ausgeliefert
    entries: readEntries().map(e => ({ id: e.id, shiftId: e.shiftId, vorname: e.vorname, nachname: e.nachname, created: e.created })),
    settings: { year: s.year, eventDate: s.eventDate, locked: s.locked, slotOverrides: s.slotOverrides }
  };
}
function adminData() {
  const s = getSettings();
  const pub = publicData();
  return { entries: readEntries(), settings: pub.settings, admin: s };
}

// ---------------------------------------------------------------
// Einstellungen
// ---------------------------------------------------------------
function getSettings() {
  const raw = PropertiesService.getScriptProperties().getProperty('SETTINGS');
  let s = {};
  try { s = raw ? JSON.parse(raw) : {}; } catch (e) {}
  return Object.assign({}, DEFAULT_SETTINGS, s);
}
function saveSettings(input) {
  const s = getSettings();
  const out = {
    year: clean(input.year, 10),
    eventDate: clean(input.eventDate, 120),
    locked: !!input.locked,
    notifyEmailOn: !!input.notifyEmailOn,
    emails: (input.emails || []).map(m => clean(m, 120)).filter(m => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m)).slice(0, 10),
    notifyWaOn: !!input.notifyWaOn,
    waRecipients: (input.waRecipients || []).map(r => ({ phone: clean(r.phone, 30).replace(/[^\d+]/g, ''), apikey: clean(r.apikey, 40) }))
      .filter(r => r.phone && r.apikey).slice(0, 10),
    notifyGreenOn: !!input.notifyGreenOn,
    greenApiUrl: /^https:\/\/[a-z0-9.-]+\.(green-api\.com|greenapi\.com)$/i.test(String(input.greenApiUrl || '').trim().replace(/\/+$/, ''))
      ? String(input.greenApiUrl).trim().replace(/\/+$/, '') : 'https://api.green-api.com',
    greenId: String(input.greenId || '').replace(/\D/g, '').slice(0, 20),
    greenToken: String(input.greenToken || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 100),
    greenRecipients: (input.greenRecipients || []).map(cleanTel).filter(Boolean).slice(0, 10),
    notifyOnAdd: !!input.notifyOnAdd,
    slotOverrides: {}
  };
  Object.keys(input.slotOverrides || {}).forEach(k => {
    if (/^[a-z0-9-]+$/i.test(k)) out.slotOverrides[k] = Math.max(0, Math.min(50, Number(input.slotOverrides[k]) || 0));
  });
  PropertiesService.getScriptProperties().setProperty('SETTINGS', JSON.stringify(Object.assign(s, out)));
  log('Einstellungen gespeichert (Organisator)', '', '', '');
}

// ---------------------------------------------------------------
// Benachrichtigungen
// ---------------------------------------------------------------
function notify(subject, text, throwErrors) {
  const s = getSettings();
  const errors = [];
  if (s.notifyEmailOn && s.emails.length) {
    try { MailApp.sendEmail({ to: s.emails.join(','), subject: subject, body: text, name: 'Kirwa-Dienstplan' }); }
    catch (e) { errors.push('E-Mail: ' + e.message); }
  }
  if (s.notifyWaOn) {
    s.waRecipients.forEach(r => {
      try {
        const url = 'https://api.callmebot.com/whatsapp.php?phone=' + encodeURIComponent(r.phone) +
          '&text=' + encodeURIComponent(text) + '&apikey=' + encodeURIComponent(r.apikey);
        const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
        if (res.getResponseCode() >= 300) errors.push('WhatsApp ' + r.phone + ': HTTP ' + res.getResponseCode());
      } catch (e) { errors.push('WhatsApp ' + r.phone + ': ' + e.message); }
    });
  }
  if (s.notifyGreenOn && s.greenId && s.greenToken) {
    const url = s.greenApiUrl + '/waInstance' + s.greenId + '/sendMessage/' + s.greenToken;
    s.greenRecipients.forEach(nr => {
      try {
        const res = UrlFetchApp.fetch(url, {
          method: 'post', contentType: 'application/json', muteHttpExceptions: true,
          payload: JSON.stringify({ chatId: waChatId(nr), message: text })
        });
        if (res.getResponseCode() >= 300) errors.push('GREEN-API ' + nr + ': HTTP ' + res.getResponseCode() + ' ' + res.getContentText().slice(0, 150));
      } catch (e) { errors.push('GREEN-API ' + nr + ': ' + e.message); }
    });
  }
  if (errors.length) {
    log('Benachrichtigungsfehler', '', '', errors.join(' | '));
    if (throwErrors) throw new Error(errors.join(' | '));
  }
  if (throwErrors && !(s.notifyEmailOn && s.emails.length) && !(s.notifyWaOn && s.waRecipients.length) &&
      !(s.notifyGreenOn && s.greenId && s.greenToken && s.greenRecipients.length)) {
    throw new Error('Kein Kanal aktiv – bitte E-Mail oder WhatsApp einschalten und speichern.');
  }
}

// ---------------------------------------------------------------
// Wöchentlicher Check (Trigger: weeklyCheck, wöchentlich)
// Hält die WhatsApp-Verbindung aktiv und meldet per E-Mail, wenn sie getrennt wurde.
// ---------------------------------------------------------------
function weeklyCheck() {
  const s = getSettings();
  if (!(s.notifyGreenOn && s.greenId && s.greenToken)) return;
  const base = s.greenApiUrl + '/waInstance' + s.greenId;
  let state = 'unbekannt';
  try {
    const res = UrlFetchApp.fetch(base + '/getStateInstance/' + s.greenToken, { muteHttpExceptions: true });
    state = res.getResponseCode() < 300 ? (JSON.parse(res.getContentText()).stateInstance || 'unbekannt') : 'HTTP ' + res.getResponseCode();
  } catch (e) { state = 'Fehler: ' + e.message; }

  if (state === 'authorized') {
    const errors = [];
    s.greenRecipients.forEach(nr => {
      try {
        const res = UrlFetchApp.fetch(base + '/sendMessage/' + s.greenToken, {
          method: 'post', contentType: 'application/json', muteHttpExceptions: true,
          payload: JSON.stringify({ chatId: waChatId(nr), message: 'Kirwa-Dienstplan läuft ✔ (wöchentlicher Check)' })
        });
        if (res.getResponseCode() >= 300) errors.push(nr + ': HTTP ' + res.getResponseCode());
      } catch (e) { errors.push(nr + ': ' + e.message); }
    });
    log('Wochen-Check', '', '', errors.length ? 'Senden fehlgeschlagen: ' + errors.join(' | ') : 'WhatsApp verbunden');
    if (!errors.length) return;
    state = 'verbunden, aber Senden fehlgeschlagen (' + errors.join(' | ') + ')';
  } else {
    log('Wochen-Check', '', '', 'WhatsApp NICHT verbunden: ' + state);
  }
  const to = s.emails.length ? s.emails.join(',') : Session.getEffectiveUser().getEmail();
  if (to) {
    MailApp.sendEmail({
      to: to, name: 'Kirwa-Dienstplan',
      subject: 'Kirwa-Dienstplan: WhatsApp-Verbindung prüfen',
      body: 'Der wöchentliche Check hat ein Problem mit der WhatsApp-Verbindung gefunden.\n\nStatus: ' + state +
        '\n\nSo verbindest du neu (1 Minute):\n1. https://console.green-api.com öffnen → Instanz ' + s.greenId + ' → „Get QR“\n' +
        '2. WhatsApp auf dem Handy → Verknüpfte Geräte → Gerät hinzufügen → QR-Code scannen\n\n' +
        'Bis dahin kommen die Benachrichtigungen nur per E-Mail.'
    });
  }
}

// ---------------------------------------------------------------
// Hilfsfunktionen
// ---------------------------------------------------------------
function checkPin(pin) {
  const p = PropertiesService.getScriptProperties().getProperty('ADMIN_PIN') || START_PIN;
  return !!pin && String(pin) === p;
}
function withLock(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) throw new Error('Gerade viel los – bitte nochmal versuchen.');
  try { return fn(); } finally { lock.releaseLock(); }
}
function sheet(name) {
  const sh = book().getSheetByName(name);
  if (!sh) throw new Error('Tabelle "' + name + '" fehlt – bitte setup() ausführen.');
  return sh;
}
function book() {
  const ss = SPREADSHEET_ID ? SpreadsheetApp.openById(SPREADSHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Kein Google Sheet gefunden – bitte SPREADSHEET_ID oben im Code eintragen.');
  return ss;
}
function log(action, name, shift, info) {
  try { sheet(SHEET_LOG).appendRow([new Date(), action, name, shift, info || '']); } catch (e) {}
}
function clean(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max || 100).replace(/^[=+\-@]/, "'$&"); }
function cleanTel(v) { return String(v == null ? '' : v).replace(/[^\d+ /()-]/g, '').trim().slice(0, 30); }
// +49 170 123 / 0170 123 / 0049170123 → 49170123@c.us
function waChatId(nr) {
  let d = String(nr || '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  else if (d.startsWith('0')) d = '49' + d.slice(1);
  return d + '@c.us';
}
function norm(s) { return String(s || '').trim().toLowerCase().replace(/\s+/g, ' '); }
function now() { return Utilities.formatDate(new Date(), 'Europe/Berlin', 'dd.MM.yyyy HH:mm') + ' Uhr'; }
function json(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }
