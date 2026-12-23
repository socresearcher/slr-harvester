/**
 * SLR Harvester Web — Start view, speed, zoom steps and labels of the globe. Global: window.GLX
 */
window.GLX = {
  /* Ausgangsansicht: Mitte 10° Ost, 25° Nord (Europa und Afrika im Blick), Zoom 1 = Kugel füllt 94 % der kleineren Seite der Bühne */
  STANDARD: { lon: 10, lat: 25, zoom: 1 },
  /* Auto-Drehung: 5° je Sekunde nach Osten; ein Eingriff (Ziehen, Zoomen, Land wählen, Taste) schaltet sie aus, der Knopf schaltet sie wieder ein; bei „reduzierte Bewegung“ aus */
  TEMPO: 0.005,            // Grad je Millisekunde
  SCHRITT: 1.6,            // Faktor je Druck auf + oder −
  MIN: 0.8, MAX: 14,
  FUELLUNG: 0.47,          // Kugelradius = 0,47 × kleinere Seite der Bühne × Zoom
  ICON: {
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    heim: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3"/><circle cx="12" cy="12" r="1.6"/>',
    auto: '<path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 4v5h-5"/>',
    modus: ''
  },
  TEXT: (window.SLRLang && SLRLang.de) ? {
    plus: "Näher heran", minus: "Weiter weg", heim: "Ansicht zurücksetzen", auto: "Globus dreht sich von allein",
    modus3: "Zur flachen Karte (2D) wechseln", modus2: "Zum Globus (3D) wechseln", gruppe: "Globus steuern"
  } : {
    plus: "Zoom in", minus: "Zoom out", heim: "Reset view", auto: "Globe turns by itself",
    modus3: "Switch to the flat map (2D)", modus2: "Switch to the globe (3D)", gruppe: "Globe controls"
  },
  MODUS_KEY: "slr-globe-mode",
  flachAn() { try { return localStorage.getItem(this.MODUS_KEY) === "2d"; } catch { return false; } },
  flachMerke(an) { try { localStorage.setItem(this.MODUS_KEY, an ? "2d" : "3d"); } catch { } },
  knopf(aktion, aus) {
    const t = this.TEXT[aktion], b = aktion === "auto" ? ` aria-pressed="${aus === false ? "false" : "true"}"` : "";
    if (aktion === "modus") { const f = !!aus; return `<button type="button" class="glx-b" data-glx="modus" aria-label="${f ? this.TEXT.modus2 : this.TEXT.modus3}" title="${f ? this.TEXT.modus2 : this.TEXT.modus3}">${f ? "3D" : "2D"}</button>`; }
    return `<button type="button" class="glx-b" data-glx="${aktion}"${b} aria-label="${t}" title="${t}"><svg viewBox="0 0 24 24" aria-hidden="true">${this.ICON[aktion]}</svg></button>`;
  },
  /* extra: zusätzliche Knöpfe nach den vier gemeinsamen (Lernwelt: Zufall), schon fertig als HTML */
  reglerHTML(extra, flach) {
    return `<div class="glx-ctl" role="group" aria-label="${this.TEXT.gruppe}">${["plus", "minus", "heim", "auto"].map(a => this.knopf(a)).join("")}${this.knopf("modus", flach)}${extra || ""}</div>`;
  }
};
