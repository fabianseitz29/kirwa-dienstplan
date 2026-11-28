// =====================================================================
//  Kirwa-Dienstplan – Konfiguration
// =====================================================================
//  backendUrl: Hier die Web-App-URL aus Google Apps Script eintragen
//  (siehe README, Schritt 2). Solange leer, läuft die Seite im
//  DEMO-MODUS: Einträge werden nur im eigenen Browser gespeichert.
// =====================================================================
window.KIRWA = {
  title: "Kirwa-Dienstplan",
  backendUrl: "https://script.google.com/macros/s/AKfycbzTbVZjxYtPyHF-as_BcaJxxoqdebkReLwAIMT3PdB3YyQ9Uy4PjJf-GZ0sK5J4ISU/exec",

  // Zeiten: from/to im Format HH:MM. "Ende" = 03:00 (nur für Überschneidungs-Warnung)
  days: [
    {
      id: "samstag",
      name: "Samstag",
      hints: ["Getränke auffüllen: immer jemand vom Bier/Weizenstand."],
      areas: [
        { id: "sa-grill", name: "Grill + Käse", shifts: [
          { id: "sa-grill-1", nr: 1, time: "18:00–22:00", from: "18:00", to: "22:00", slots: 8 },
          { id: "sa-grill-2", nr: 2, time: "22:00–Ende",  from: "22:00", to: "03:00", slots: 3 }
        ]},
        { id: "sa-bar", name: "Bar", shifts: [
          { id: "sa-bar-1", nr: 1, time: "20:00–00:00", from: "20:00", to: "00:00", slots: 4 },
          { id: "sa-bar-2", nr: 2, time: "00:00–Ende",  from: "00:00", to: "03:00", slots: 4 }
        ]},
        { id: "sa-stamperl", name: "Stamperl-Bar", shifts: [
          { id: "sa-stamperl-1", nr: 1, time: "20:30–00:00", from: "20:30", to: "00:00", slots: 2 },
          { id: "sa-stamperl-2", nr: 2, time: "00:00–Ende",  from: "00:00", to: "03:00", slots: 2 }
        ]},
        { id: "sa-bed", name: "Bedienungen", shifts: [
          { id: "sa-bed-1", nr: 1, time: "18:00–22:00", from: "18:00", to: "22:00", slots: 5 },
          { id: "sa-bed-2", nr: 2, time: "22:00–Ende",  from: "22:00", to: "03:00", slots: 4 }
        ]},
        { id: "sa-bier", name: "Bierausschank + Weizenstand", shifts: [
          { id: "sa-bier-1", nr: 1, time: "18:00–22:30", from: "18:00", to: "22:30", slots: 6 },
          { id: "sa-bier-2", nr: 2, time: "22:30–Ende",  from: "22:30", to: "03:00", slots: 5 }
        ]}
      ]
    },
    {
      id: "montag",
      name: "Montag",
      hints: ["Getränke auffüllen übernimmt die Bier/Weizen-Schicht."],
      areas: [
        { id: "mo-bier", name: "Bier + Weizen", shifts: [
          { id: "mo-bier-1", nr: 1, time: "16:30–20:00", from: "16:30", to: "20:00", slots: 5 },
          { id: "mo-bier-2", nr: 2, time: "20:00–Ende",  from: "20:00", to: "03:00", slots: 5 }
        ]},
        { id: "mo-spuel", name: "Spül- und Abräumdienst / Brote schmieren", shifts: [
          { id: "mo-spuel-1", nr: 1, time: "17:00–21:00", from: "17:00", to: "21:00", slots: 5 }
        ]},
        { id: "mo-essen", name: "Essensausgabe", shifts: [
          { id: "mo-essen-1", nr: 1, time: "16:00–21:00", from: "16:00", to: "21:00", slots: 8 }
        ]},
        { id: "mo-bed", name: "Bedienungen", shifts: [
          { id: "mo-bed-1", nr: 1, time: "16:00–20:00", from: "16:00", to: "20:00", slots: 5 },
          { id: "mo-bed-2", nr: 2, time: "20:00–Ende",  from: "20:00", to: "03:00", slots: 5 }
        ]},
        { id: "mo-band", name: "Band", shifts: [
          { id: "mo-band-1", nr: 1, time: "Ganzer Abend", from: "16:00", to: "03:00", slots: 5 }
        ]},
        { id: "mo-lose", name: "Lose verkaufen", shifts: [
          { id: "mo-lose-1", nr: 1, time: "Ganzer Abend", from: "16:00", to: "03:00", slots: 3 }
        ]},
        { id: "mo-verlosung", name: "Verlosung", shifts: [
          { id: "mo-verlosung-1", nr: 1, time: "Verlosung", slots: 1 }
        ]}
      ]
    }
  ]
};
