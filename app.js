/* Kirwa-Dienstplan – App-Logik */
(function () {
  "use strict";
  const C = window.KIRWA;
  const DEMO = !C.backendUrl;
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };
  const SS = {
    get(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v); } catch (e) {} }
  };

  // ---------- Schicht-Index ----------
  const SHIFTS = {};
  const ORDER = [];
  C.days.forEach(d => d.areas.forEach(a => a.shifts.forEach(s => {
    SHIFTS[s.id] = Object.assign({}, s, { day: d, area: a });
    ORDER.push(s.id);
  })));

  const state = {
    entries: [],
    settings: {},
    admin: null,                 // volle Einstellungen wenn eingeloggt
    pin: SS.get("kirwaPin"),
    view: "plan",
    day: LS.get("kirwaDay", C.days[0].id),
    search: "",
    loadedAt: null,
    busy: false
  };
  if (!C.days.some(d => d.id === state.day)) state.day = C.days[0].id;

  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const norm = s => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
  const fullName = e => (e.vorname + " " + e.nachname).trim();
  const myKeys = () => LS.get("kirwaKeys", {});
  const setMyKey = (id, key) => { const k = myKeys(); if (key) k[id] = key; else delete k[id]; LS.set("kirwaKeys", k); };

  function cap(id) {
    const o = state.settings.slotOverrides || {};
    const v = o[id];
    return v !== undefined && v !== null && v !== "" ? Math.max(0, parseInt(v, 10) || 0) : SHIFTS[id].slots;
  }
  function label(id) {
    const s = SHIFTS[id];
    return s ? `${s.day.name} · ${s.area.name} · Schicht ${s.nr} (${s.time})` : id;
  }
  function entriesFor(id) { return state.entries.filter(e => e.shiftId === id); }
  function mins(t) {
    if (!t) return null;
    const [h, m] = t.split(":").map(Number);
    let v = h * 60 + (m || 0);
    if (h < 12) v += 1440; // nach Mitternacht
    return v;
  }
  function overlaps(a, b) {
    const A = SHIFTS[a], B = SHIFTS[b];
    if (!A || !B || A.day.id !== B.day.id || !A.from || !B.from) return false;
    return mins(A.from) < mins(B.to) && mins(B.from) < mins(A.to);
  }

  // ---------- API ----------
  async function api(action, payload) {
    payload = payload || {};
    if (DEMO) return demoApi(action, payload);
    let r;
    if (action === "list") {
      r = await fetch(C.backendUrl + "?action=list&t=" + Date.now());
    } else {
      r = await fetch(C.backendUrl, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(Object.assign({ action }, payload))
      });
    }
    const j = await r.json();
    if (j.error) throw new Error(j.error);
    return j;
  }

  // ---------- Demo-Backend (nur im Browser) ----------
  function demoDb() {
    return LS.get("kirwaDemo", {
      entries: [],
      pin: "1234",
      settings: { year: String(new Date().getFullYear()), eventDate: "", locked: false, slotOverrides: {},
        notifyEmailOn: true, emails: [], notifyWaOn: false, waRecipients: [], notifyOnAdd: false,
        notifyGreenOn: false, greenApiUrl: "https://api.green-api.com", greenId: "", greenToken: "", greenRecipients: [] }
    });
  }
  function demoPublic(db) {
    const s = db.settings;
    return { entries: db.entries.map(e => ({ id: e.id, shiftId: e.shiftId, vorname: e.vorname, nachname: e.nachname, created: e.created })),
      settings: { year: s.year, eventDate: s.eventDate, locked: s.locked, slotOverrides: s.slotOverrides } };
  }
  function demoNotify(db, text) {
    const s = db.settings, to = [];
    if (s.notifyEmailOn && s.emails.length) to.push("E-Mail an " + s.emails.join(", "));
    if (s.notifyWaOn && s.waRecipients.length) to.push("WhatsApp an " + s.waRecipients.map(r => r.phone).join(", "));
    if (s.notifyGreenOn && (s.greenRecipients || []).length) to.push("WhatsApp (GREEN-API) an " + s.greenRecipients.join(", "));
    if (to.length) setTimeout(() => toast("Demo: " + to.join(" + ") + " würde jetzt gesendet"), 1600);
    console.info("[Demo-Benachrichtigung]", text);
  }
  async function demoApi(action, p) {
    await new Promise(r => setTimeout(r, 150));
    const db = demoDb();
    const isAdmin = p.pin && p.pin === db.pin;
    const needAdmin = () => { if (!isAdmin) throw new Error("PIN falsch."); };
    switch (action) {
      case "list": return demoPublic(db);
      case "add": {
        if (db.settings.locked && !isAdmin) throw new Error("Die Eintragung ist geschlossen.");
        const vn = String(p.vorname || "").trim(), nn = String(p.nachname || "").trim();
        if (!vn || !nn) throw new Error("Bitte Vor- und Nachname angeben.");
        const list = db.entries.filter(e => e.shiftId === p.shiftId);
        const max = db.settings.slotOverrides[p.shiftId] != null ? +db.settings.slotOverrides[p.shiftId] : +p.max;
        if (list.length >= max) throw new Error("Diese Schicht ist leider schon voll.");
        if (list.some(e => norm(fullName(e)) === norm(vn + " " + nn))) throw new Error("Du bist in dieser Schicht schon eingetragen.");
        const nid = "d" + Date.now() + Math.random().toString(36).slice(2, 6), nkey = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
        db.entries.push({ id: nid, key: nkey, shiftId: p.shiftId, vorname: vn, nachname: nn, telefon: String(p.telefon || "").trim(), created: new Date().toISOString() });
        LS.set("kirwaDemo", db);
        if (db.settings.notifyOnAdd) demoNotify(db, "Neu: " + vn + " " + nn + " – " + p.label);
        return Object.assign(demoPublic(db), { myId: nid, myKey: nkey });
      }
      case "remove": {
        if (db.settings.locked && !isAdmin) throw new Error("Die Eintragung ist geschlossen – bitte beim Organisator melden.");
        const e = db.entries.find(x => x.id === p.id);
        if (!e) throw new Error("Eintrag nicht gefunden (evtl. schon gelöscht).");
        if (!isAdmin && (!e.key || e.key !== p.key)) throw new Error("Austragen geht nur von dem Gerät, mit dem du dich eingetragen hast – bitte beim Organisator melden.");
        db.entries = db.entries.filter(x => x.id !== p.id);
        LS.set("kirwaDemo", db);
        if (!isAdmin || !p.silent) demoNotify(db, "Ausgetragen: " + fullName(e) + " – " + p.label);
        return demoPublic(db);
      }
      case "adminGet": needAdmin(); return Object.assign(demoPublic(db), { admin: db.settings, entries: db.entries });
      case "adminSave": needAdmin(); db.settings = Object.assign(db.settings, p.settings); LS.set("kirwaDemo", db);
        return Object.assign(demoPublic(db), { admin: db.settings, entries: db.entries });
      case "adminUpdate": {
        needAdmin();
        const e = db.entries.find(x => x.id === p.id);
        if (!e) throw new Error("Eintrag nicht gefunden.");
        e.vorname = String(p.vorname || "").trim(); e.nachname = String(p.nachname || "").trim(); e.telefon = String(p.telefon || "").trim();
        LS.set("kirwaDemo", db);
        return Object.assign(demoPublic(db), { admin: db.settings, entries: db.entries });
      }
      case "adminReset": needAdmin(); db.entries = []; LS.set("kirwaDemo", db);
        return Object.assign(demoPublic(db), { admin: db.settings, entries: db.entries });
      case "adminSetPin": needAdmin(); if (String(p.newPin || "").length < 4) throw new Error("PIN mindestens 4 Zeichen.");
        db.pin = String(p.newPin); LS.set("kirwaDemo", db); return { ok: true };
      case "adminTest": needAdmin(); demoNotify(db, "Test"); return { ok: true };
    }
    throw new Error("Unbekannte Aktion");
  }

  function apply(res) {
    if (res.entries) state.entries = res.entries;
    if (res.settings) state.settings = res.settings;
    if (res.admin) state.admin = res.admin;
    state.loadedAt = new Date();
  }

  async function load(silent) {
    try {
      const res = state.pin
        ? await api("adminGet", { pin: state.pin }).catch(err => { logoutAdmin(); return api("list"); })
        : await api("list");
      apply(res);
      render();
    } catch (err) {
      if (!silent) $("#main").innerHTML = `<div class="err">Dienstplan konnte nicht geladen werden: ${esc(err.message)}<br><br><button class="btn small" onclick="location.reload()">Nochmal versuchen</button></div>`;
    }
  }

  // ---------- Rendering ----------
  function render() {
    const yr = state.settings.year ? " " + state.settings.year : "";
    $("#title").textContent = C.title + yr;
    document.title = C.title + yr;
    $("#subtitle").textContent = state.settings.eventDate ? state.settings.eventDate + " · Such dir deine Schicht aus und trag dich ein." : "Such dir deine Schicht aus und trag dich ein.";

    let total = 0, filled = 0;
    ORDER.forEach(id => { const c = cap(id); total += c; filled += Math.min(c, entriesFor(id).length); });
    $("#prog").style.width = total ? Math.round(filled / total * 100) + "%" : "0";
    $("#progLabel").textContent = `${filled} von ${total} Plätzen belegt` + (total - filled > 0 ? ` – noch ${total - filled} frei` : " – alles voll 🎉");

    const b = [];
    if (DEMO) b.push(`<div class="banner demo"><b>Demo-Modus:</b> Einträge werden nur in diesem Browser gespeichert. Organisator-PIN: 1234</div>`);
    if (state.settings.locked) b.push(`<div class="banner locked"><b>Die Eintragung ist geschlossen.</b> Änderungen bitte direkt beim Organisator.</div>`);
    if (state.admin) b.push(`<div class="banner admin"><span>🔑 Organisator-Modus</span><span><button class="btn small" data-view="${state.view === "admin" ? "plan" : "admin"}">${state.view === "admin" ? "Zum Plan" : "Einstellungen"}</button> <button class="btn small sec" data-logout>Abmelden</button></span></div>`);
    $("#banners").innerHTML = b.join("");

    $("#tabs").style.display = state.view === "admin" ? "none" : "";
    $("#tabs").innerHTML = C.days.map(d => {
      let t = 0, f = 0;
      d.areas.forEach(a => a.shifts.forEach(s => { const c = cap(s.id); t += c; f += Math.min(c, entriesFor(s.id).length); }));
      return `<button type="button" class="${d.id === state.day ? "active" : ""}" data-day="${d.id}">${esc(d.name)}<small>${t - f} frei</small></button>`;
    }).join("");

    $("#main").innerHTML = state.view === "admin" && state.admin ? renderAdmin() : renderPlan();
    $("#lastUpdate").textContent = state.loadedAt ? "Stand: " + state.loadedAt.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) + " Uhr (aktualisiert sich automatisch)" : "";
  }

  function renderPlan() {
    const d = C.days.find(x => x.id === state.day);
    const me = LS.get("kirwaMe", null);
    const meName = me ? norm(me.vorname + " " + me.nachname) : null;
    const q = norm(state.search);
    const locked = state.settings.locked && !state.admin;
    let h = (d.hints || []).map(t => `<div class="hint">💡 ${esc(t)}</div>`).join("");
    h += `<div class="toolbar"><input type="search" id="search" placeholder="🔍 Namen suchen …" value="${esc(state.search)}" aria-label="Namen suchen"></div>`;
    if (!state.admin) h += `<p class="note">Austragen (✕) geht nur bei deinen eigenen Einträgen, auf dem Gerät, mit dem du dich eingetragen hast.</p>`;
    const keys = myKeys();
    d.areas.forEach(a => {
      h += `<section class="area"><h2>${esc(a.name)}</h2>`;
      a.shifts.forEach(s => {
        const list = entriesFor(s.id), c = cap(s.id), n = list.length;
        const cls = n >= c ? "full" : n === 0 ? "empty" : "part";
        h += `<div class="shift"><div class="shift-head"><div class="shift-title">Schicht ${s.nr} <span>· ${esc(s.time)}</span></div><span class="badge ${cls}">${Math.min(n, c)}/${c}${n >= c ? " ✓" : ""}</span></div><div class="slots">`;
        list.forEach(e => {
          const nm = norm(fullName(e));
          const isMe = !!keys[e.id] || (meName && nm === meName);
          const hit = q && nm.includes(q);
          h += `<div class="slot${isMe ? " me" : ""}${hit ? " hit" : ""}"><div class="who"><b title="${esc(fullName(e))}">${esc(fullName(e))}</b>${state.admin && e.telefon ? `<small>📞 ${esc(e.telefon)}</small>` : isMe ? "<small>Das bist du</small>" : ""}</div><div class="act">` +
            (state.admin ? `<button class="icon-btn" data-edit="${esc(e.id)}" aria-label="Bearbeiten">✏️</button>` : "") +
            (!locked && (state.admin || keys[e.id]) ? `<button class="icon-btn del" data-del="${esc(e.id)}" aria-label="${esc(fullName(e))} austragen">✕</button>` : "") +
            `</div></div>`;
        });
        for (let i = n; i < c; i++) {
          h += `<button type="button" class="free" data-add="${s.id}" ${locked ? "disabled" : ""}>+ Eintragen</button>`;
        }
        h += `</div></div>`;
      });
      h += `</section>`;
    });
    return h;
  }

  function renderAdmin() {
    const s = state.admin;
    const wa = (s.waRecipients || []).map(r => r.phone + ";" + r.apikey).join("\n");
    let caps = "";
    C.days.forEach(d => {
      caps += `<tr><td colspan="3"><b>${esc(d.name)}</b></td></tr>`;
      d.areas.forEach(a => a.shifts.forEach(sh => {
        const ov = (s.slotOverrides || {})[sh.id];
        caps += `<tr><td>${esc(a.name)}</td><td>Schicht ${sh.nr}<br><small>${esc(sh.time)}</small></td><td><input type="number" min="0" max="50" inputmode="numeric" data-cap="${sh.id}" value="${ov != null && ov !== "" ? esc(ov) : sh.slots}"></td></tr>`;
      }));
    });
    return `
    <form id="adminForm">
    <div class="panel"><h2>📣 Benachrichtigungen</h2>
      <p class="help">Wenn sich jemand austrägt, bekommst du sofort Bescheid.</p>
      <label class="chk"><input type="checkbox" id="aMailOn" ${s.notifyEmailOn ? "checked" : ""}> Per E-Mail</label>
      <label class="f" for="aMails">E-Mail-Adressen <small>(eine pro Zeile)</small></label>
      <textarea class="inp" id="aMails" placeholder="name@beispiel.de">${esc((s.emails || []).join("\n"))}</textarea>
      <label class="chk"><input type="checkbox" id="aGreenOn" ${s.notifyGreenOn ? "checked" : ""}> Per WhatsApp (GREEN-API)</label>
      <label class="f" for="aGreenTo">WhatsApp-Empfänger <small>(eine Nummer pro Zeile, max. 3 im Gratis-Tarif)</small></label>
      <textarea class="inp" id="aGreenTo" placeholder="+491701234567">${esc((s.greenRecipients || []).join("\n"))}</textarea>
      <label class="f" for="aGreenId">idInstance</label><input class="inp" id="aGreenId" inputmode="numeric" autocomplete="off" value="${esc(s.greenId || "")}">
      <label class="f" for="aGreenToken">apiTokenInstance</label><input class="inp" id="aGreenToken" autocomplete="off" value="${esc(s.greenToken || "")}">
      <label class="f" for="aGreenUrl">apiUrl <small>(aus der GREEN-API-Konsole)</small></label><input class="inp" id="aGreenUrl" autocomplete="off" value="${esc(s.greenApiUrl || "https://api.green-api.com")}">
      <p class="help">Die drei Werte stehen in der <a href="https://console.green-api.com" target="_blank" rel="noopener">GREEN-API-Konsole</a> bei deiner Instanz. Die Nachrichten kommen von der dort per QR-Code verknüpften WhatsApp-Nummer.</p>
      <details><summary class="help">WhatsApp über CallMeBot (Alternative)</summary>
      <label class="chk"><input type="checkbox" id="aWaOn" ${s.notifyWaOn ? "checked" : ""}> Per WhatsApp (CallMeBot)</label>
      <label class="f" for="aWa">Empfänger <small>(pro Zeile: Nummer;API-Key)</small></label>
      <textarea class="inp" id="aWa" placeholder="+491701234567;123456">${esc(wa)}</textarea>
      <p class="help">API-Key gibt es kostenlos über <a href="https://www.callmebot.com/blog/free-api-whatsapp-messages/" target="_blank" rel="noopener">callmebot.com</a> (ist zeitweise ausgebucht).</p>
      </details>
      <label class="chk"><input type="checkbox" id="aAddOn" ${s.notifyOnAdd ? "checked" : ""}> Auch bei neuen Einträgen benachrichtigen</label>
      <button type="button" class="btn small sec" id="testBtn">Test-Nachricht senden</button>
    </div>
    <div class="panel"><h2>🎪 Kirwa</h2>
      <label class="f" for="aYear">Jahr</label><input class="inp" id="aYear" value="${esc(s.year || "")}" inputmode="numeric">
      <label class="f" for="aDate">Datum / Info-Zeile <small>(z. B. „Sa 22. + Mo 24. August“)</small></label><input class="inp" id="aDate" value="${esc(s.eventDate || "")}">
      <label class="chk"><input type="checkbox" id="aLocked" ${s.locked ? "checked" : ""}> Eintragung schließen (nur noch Organisator kann ändern)</label>
    </div>
    <div class="panel"><h2>👥 Plätze pro Schicht</h2><table class="caps">${caps}</table></div>
    <div class="savebar"><button class="btn" type="submit">Einstellungen speichern</button></div>
    </form>
    <div class="panel"><h2>📄 Export</h2>
      <div class="row-btns" style="justify-content:flex-start"><button class="btn sec" id="pdfBtn" type="button">Als PDF / Drucken</button><button class="btn sec" id="csvBtn" type="button">Excel (CSV)</button></div>
      <p class="help">PDF: Im Druckdialog „Als PDF speichern“ wählen. Layout wie die bisherigen Papierpläne.</p>
    </div>
    <div class="panel"><h2>🔐 PIN ändern</h2>
      <input class="inp" id="newPin" type="password" placeholder="Neue PIN (mind. 4 Zeichen)" autocomplete="new-password">
      <div class="row-btns" style="justify-content:flex-start"><button class="btn sec" id="pinBtn" type="button">PIN ändern</button></div>
    </div>
    <div class="panel"><h2>🧹 Neues Jahr</h2>
      <p class="help">Löscht alle Einträge (ohne Benachrichtigungen). Vorher am besten exportieren!</p>
      <button class="btn danger" id="resetBtn" type="button">Alle Einträge löschen</button>
    </div>`;
  }

  // ---------- Dialoge ----------
  const dlg = $("#dlg");
  function openDlg(html) { dlg.innerHTML = html; if (!dlg.open) dlg.showModal(); const f = dlg.querySelector("[autofocus]"); if (f) f.focus(); }
  function closeDlg() { if (dlg.open) dlg.close(); }
  dlg.addEventListener("click", e => { if (e.target === dlg) closeDlg(); });

  function confirmDlg(title, text, okLabel, danger) {
    return new Promise(resolve => {
      openDlg(`<div class="body"><h3>${esc(title)}</h3><div class="meta">${text}</div><div class="row-btns"><button class="btn sec" data-r="0" type="button">Abbrechen</button><button class="btn ${danger ? "danger" : ""}" data-r="1" type="button">${esc(okLabel)}</button></div></div>`);
      const handler = e => {
        const b = e.target.closest("[data-r]");
        if (!b) return;
        dlg.removeEventListener("click", handler);
        dlg.removeEventListener("close", onClose);
        closeDlg();
        resolve(b.dataset.r === "1");
      };
      const onClose = () => { dlg.removeEventListener("click", handler); resolve(false); };
      dlg.addEventListener("click", handler);
      dlg.addEventListener("close", onClose, { once: true });
    });
  }

  function signupDlg(shiftId) {
    const me = LS.get("kirwaMe", { vorname: "", nachname: "", telefon: "" });
    openDlg(`<form method="dialog" id="signupForm" novalidate>
      <h3>Für Schicht eintragen</h3>
      <div class="meta">${esc(label(shiftId))}</div>
      <label class="f" for="vn">Vorname</label><input class="inp" id="vn" required maxlength="40" autocomplete="given-name" value="${esc(me.vorname)}" ${me.vorname ? "" : "autofocus"}>
      <label class="f" for="nn">Nachname</label><input class="inp" id="nn" required maxlength="40" autocomplete="family-name" value="${esc(me.nachname)}">
      <label class="f" for="tel">Handynummer <small>(optional, sieht nur der Organisator)</small></label><input class="inp" id="tel" type="tel" maxlength="30" autocomplete="tel" value="${esc(me.telefon || "")}">
      <div id="formMsg"></div>
      <div class="row-btns"><button class="btn sec" type="button" data-close>Abbrechen</button><button class="btn" type="submit" id="okBtn" ${me.vorname ? "autofocus" : ""}>Eintragen</button></div>
    </form>`);
    $("#signupForm").addEventListener("submit", async ev => {
      ev.preventDefault();
      const vn = $("#vn").value.trim(), nn = $("#nn").value.trim(), tel = $("#tel").value.trim();
      const msg = $("#formMsg");
      if (!vn || !nn) { msg.innerHTML = `<div class="err">Bitte Vor- und Nachname eintragen.</div>`; return; }
      const name = norm(vn + " " + nn);
      const same = state.entries.filter(e => norm(fullName(e)) === name);
      if (same.some(e => e.shiftId === shiftId)) { msg.innerHTML = `<div class="err">Du bist in dieser Schicht schon eingetragen.</div>`; return; }
      const clash = same.filter(e => overlaps(e.shiftId, shiftId));
      if (clash.length && !msg.dataset.ack) {
        msg.dataset.ack = "1";
        msg.innerHTML = `<div class="warn">⚠️ Achtung: Du bist zur gleichen Zeit schon eingetragen bei:<br><b>${clash.map(e => esc(label(e.shiftId))).join("<br>")}</b><br>Nochmal auf „Trotzdem eintragen“ tippen, wenn das passt.</div>`;
        $("#okBtn").textContent = "Trotzdem eintragen";
        return;
      }
      $("#okBtn").disabled = true; $("#okBtn").textContent = "Wird eingetragen …";
      try {
        const res = await api("add", { shiftId, vorname: vn, nachname: nn, telefon: tel, max: cap(shiftId), label: label(shiftId), pin: state.pin || undefined });
        LS.set("kirwaMe", { vorname: vn, nachname: nn, telefon: tel });
        if (res.myId && res.myKey) setMyKey(res.myId, res.myKey);
        apply(res); closeDlg(); render(); toast("Eingetragen ✔ Danke, " + vn + "!");
      } catch (err) {
        msg.innerHTML = `<div class="err">${esc(err.message)}</div>`;
        $("#okBtn").disabled = false; $("#okBtn").textContent = "Eintragen";
        load(true);
      }
    });
  }

  async function removeEntry(id) {
    const e = state.entries.find(x => x.id === id);
    if (!e) return;
    const ok = await confirmDlg("Austragen?", `<b>${esc(fullName(e))}</b><br>${esc(label(e.shiftId))}<br><br>${state.admin ? "Als Organisator wird keine Benachrichtigung verschickt." : "Der Organisator wird darüber informiert."}`, "Ja, austragen", true);
    if (!ok) return;
    try {
      const res = await api("remove", { id, key: myKeys()[id], label: label(e.shiftId), name: fullName(e), pin: state.pin || undefined, silent: !!state.admin });
      setMyKey(id, null);
      apply(res); render(); toast("Ausgetragen");
    } catch (err) { toast("Fehler: " + err.message); load(true); }
  }

  function editDlg(id) {
    const e = state.entries.find(x => x.id === id);
    if (!e) return;
    openDlg(`<form method="dialog" id="editForm"><h3>Eintrag bearbeiten</h3><div class="meta">${esc(label(e.shiftId))}</div>
      <label class="f" for="evn">Vorname</label><input class="inp" id="evn" value="${esc(e.vorname)}" required>
      <label class="f" for="enn">Nachname</label><input class="inp" id="enn" value="${esc(e.nachname)}" required>
      <label class="f" for="etel">Handynummer</label><input class="inp" id="etel" type="tel" value="${esc(e.telefon || "")}">
      <div id="formMsg"></div>
      <div class="row-btns"><button class="btn sec" type="button" data-close>Abbrechen</button><button class="btn" type="submit">Speichern</button></div></form>`);
    $("#editForm").addEventListener("submit", async ev => {
      ev.preventDefault();
      try {
        const res = await api("adminUpdate", { pin: state.pin, id, vorname: $("#evn").value, nachname: $("#enn").value, telefon: $("#etel").value });
        apply(res); closeDlg(); render(); toast("Gespeichert");
      } catch (err) { $("#formMsg").innerHTML = `<div class="err">${esc(err.message)}</div>`; }
    });
  }

  function loginDlg() {
    openDlg(`<form method="dialog" id="loginForm"><h3>Organisator-Bereich</h3><div class="meta">Bitte PIN eingeben.</div>
      <input class="inp" id="pin" type="password" inputmode="numeric" autocomplete="current-password" autofocus>
      <div id="formMsg"></div>
      <div class="row-btns"><button class="btn sec" type="button" data-close>Abbrechen</button><button class="btn" type="submit">Anmelden</button></div></form>`);
    $("#loginForm").addEventListener("submit", async ev => {
      ev.preventDefault();
      const pin = $("#pin").value;
      try {
        const res = await api("adminGet", { pin });
        state.pin = pin; SS.set("kirwaPin", pin);
        apply(res); state.view = "admin"; closeDlg(); render();
      } catch (err) { $("#formMsg").innerHTML = `<div class="err">${esc(err.message)}</div>`; }
    });
  }
  function logoutAdmin() { state.pin = null; state.admin = null; state.view = "plan"; SS.set("kirwaPin", null); }

  // ---------- Admin-Aktionen ----------
  async function saveAdmin() {
    const lines = v => v.split(/[\n,]/).map(x => x.trim()).filter(Boolean);
    const overrides = {};
    document.querySelectorAll("[data-cap]").forEach(i => {
      const id = i.dataset.cap, v = parseInt(i.value, 10);
      if (!isNaN(v) && v !== SHIFTS[id].slots) overrides[id] = Math.max(0, Math.min(50, v));
    });
    const wa = lines($("#aWa").value.replace(/,/g, "\n")).map(l => { const [phone, apikey] = l.split(";").map(x => (x || "").trim()); return { phone, apikey }; });
    if (wa.some(r => !r.phone || !r.apikey)) { toast("WhatsApp: bitte pro Zeile Nummer;API-Key"); return; }
    const settings = {
      notifyEmailOn: $("#aMailOn").checked, emails: lines($("#aMails").value),
      notifyWaOn: $("#aWaOn").checked, waRecipients: wa,
      notifyGreenOn: $("#aGreenOn").checked, greenRecipients: lines($("#aGreenTo").value),
      greenId: $("#aGreenId").value.trim(), greenToken: $("#aGreenToken").value.trim(), greenApiUrl: $("#aGreenUrl").value.trim(),
      notifyOnAdd: $("#aAddOn").checked,
      year: $("#aYear").value.trim(), eventDate: $("#aDate").value.trim(), locked: $("#aLocked").checked,
      slotOverrides: overrides
    };
    if (settings.notifyGreenOn && (!settings.greenId || !settings.greenToken || !settings.greenRecipients.length)) { toast("GREEN-API: bitte idInstance, apiTokenInstance und Empfänger eintragen"); return; }
    const bad = settings.emails.filter(m => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m));
    if (bad.length) { toast("Ungültige E-Mail: " + bad[0]); return; }
    try { apply(await api("adminSave", { pin: state.pin, settings })); render(); toast("Gespeichert ✔"); }
    catch (err) { toast("Fehler: " + err.message); }
  }

  function exportCsv() {
    const rows = [["Tag", "Bereich", "Schicht", "Uhrzeit", "Platz", "Vorname", "Nachname", "Telefon", "Eingetragen am"]];
    ORDER.forEach(id => {
      const s = SHIFTS[id], list = entriesFor(id), c = Math.max(cap(id), list.length);
      for (let i = 0; i < c; i++) {
        const e = list[i];
        rows.push([s.day.name, s.area.name, s.nr, s.time, i + 1, e ? e.vorname : "", e ? e.nachname : "", e ? e.telefon || "" : "", e && e.created ? new Date(e.created).toLocaleString("de-DE") : ""]);
      }
    });
    const csv = "﻿" + rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(";")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `Kirwa-Dienstplan-${state.settings.year || ""}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
  }

  function buildPrint() {
    const COLS = 5;
    let h = "";
    C.days.forEach(d => {
      h += `<div class="pday"><h1>${esc(d.name)}${state.settings.year ? " " + esc(state.settings.year) : ""}</h1><table class="ptable"><thead><tr><th>Schicht</th><th>Uhrzeit</th><th>Personen</th>${[1, 2, 3, 4, 5].map(n => `<th>${n}</th>`).join("")}</tr></thead><tbody>`;
      d.areas.forEach(a => {
        h += `<tr class="area"><td colspan="${3 + COLS}">${esc(a.name)}</td></tr>`;
        a.shifts.forEach(s => {
          const list = entriesFor(s.id), c = cap(s.id);
          const rows = Math.max(1, Math.ceil(Math.max(c, list.length) / COLS));
          for (let r = 0; r < rows; r++) {
            h += "<tr>" + (r === 0 ? `<td>${s.nr}</td><td>${esc(s.time)}</td><td>${c}</td>` : `<td>X</td><td>X</td><td>X</td>`);
            for (let k = 0; k < COLS; k++) {
              const i = r * COLS + k, e = list[i];
              h += `<td class="n">${e ? esc(e.vorname) + "<br>" + esc(e.nachname) : i < c ? "" : "X"}</td>`;
            }
            h += "</tr>";
          }
        });
      });
      h += `</tbody></table>${(d.hints || []).map(t => `<div class="pnote">${esc(t)}</div>`).join("")}</div>`;
    });
    $("#print").innerHTML = h;
  }

  // ---------- Sonstiges ----------
  let toastT;
  function toast(t) { const el = $("#toast"); el.textContent = t; el.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove("show"), 3200); }

  async function share() {
    const data = { title: document.title, text: "Trag dich für eine Schicht an der Kirwa ein:", url: location.href.split("#")[0] };
    if (navigator.share) { try { await navigator.share(data); } catch (e) {} return; }
    window.open("https://wa.me/?text=" + encodeURIComponent(data.text + " " + data.url), "_blank");
  }

  // ---------- Events ----------
  document.addEventListener("click", async e => {
    const t = e.target.closest("button");
    if (!t) return;
    if (t.dataset.close !== undefined) { closeDlg(); return; }
    if (t.dataset.day) { state.day = t.dataset.day; LS.set("kirwaDay", state.day); render(); window.scrollTo({ top: 0 }); return; }
    if (t.dataset.add) { signupDlg(t.dataset.add); return; }
    if (t.dataset.del) { removeEntry(t.dataset.del); return; }
    if (t.dataset.edit) { editDlg(t.dataset.edit); return; }
    if (t.dataset.view) { state.view = t.dataset.view; render(); window.scrollTo({ top: 0 }); return; }
    if (t.dataset.logout !== undefined) { logoutAdmin(); load(); return; }
    switch (t.id) {
      case "adminBtn": state.admin ? (state.view = "admin", render()) : loginDlg(); break;
      case "shareBtn": share(); break;
      case "csvBtn": exportCsv(); break;
      case "pdfBtn": buildPrint(); setTimeout(() => window.print(), 50); break;
      case "testBtn": try { await api("adminTest", { pin: state.pin }); toast(DEMO ? "Demo: Test ausgelöst" : "Test-Nachricht verschickt – bitte Postfach/WhatsApp prüfen"); } catch (err) { toast("Fehler: " + err.message); } break;
      case "pinBtn": {
        const np = $("#newPin").value;
        try { await api("adminSetPin", { pin: state.pin, newPin: np }); state.pin = np; SS.set("kirwaPin", np); $("#newPin").value = ""; toast("PIN geändert ✔"); }
        catch (err) { toast("Fehler: " + err.message); }
        break;
      }
      case "resetBtn": {
        const ok = await confirmDlg("Wirklich ALLE Einträge löschen?", "Das kann nicht rückgängig gemacht werden. Hast du vorher exportiert?", "Alles löschen", true);
        if (!ok) return;
        try { apply(await api("adminReset", { pin: state.pin })); render(); toast("Alle Einträge gelöscht"); } catch (err) { toast("Fehler: " + err.message); }
        break;
      }
    }
  });
  document.addEventListener("submit", e => { if (e.target.id === "adminForm") { e.preventDefault(); saveAdmin(); } });
  document.addEventListener("input", e => {
    if (e.target.id === "search") {
      state.search = e.target.value;
      const pos = e.target.selectionStart;
      render();
      const s = $("#search"); s.focus(); try { s.setSelectionRange(pos, pos); } catch (x) {}
    }
  });
  window.addEventListener("beforeprint", buildPrint);

  // Auto-Aktualisierung (nicht während Dialog/Admin-Formular offen)
  setInterval(() => { if (!dlg.open && state.view !== "admin" && !document.hidden) load(true); }, 20000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !dlg.open && state.view !== "admin") load(true); });

  load();
})();
