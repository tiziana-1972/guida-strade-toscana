// Timbri e ricordi, salvati solo in questo browser (localStorage).
// Formato: { idStrada: [ {v, t, modo, nota} ] }  t = data in millisecondi, modo = "gps" (sul posto) | "mano" (segnata dopo).
window.TIMBRI = (() => {
  const CHIAVE = 'guida-timbri-v1';
  let dati = {};
  try { dati = JSON.parse(localStorage.getItem(CHIAVE)) || {}; } catch { dati = {}; }

  const visite = id => dati[id] || [];
  // Salva e dice se è andata bene: se il browser rifiuta, si torna allo stato di prima.
  const scrivi = nuovo => {
    try { localStorage.setItem(CHIAVE, JSON.stringify(nuovo)); } catch { return false; }
    dati = nuovo;
    return true;
  };
  const giorno = t => new Date(t).toDateString();

  // Un solo timbro per strada al giorno: se c'è già, si riapre quello. null = non salvato.
  const aggiungi = (id, t, modo) => {
    const gia = visite(id).find(x => giorno(x.t) === giorno(t));
    if (gia) {
      if (modo === 'gps' && gia.modo !== 'gps') cambia(id, gia.v, { modo, t });
      return { visita: visite(id).find(x => x.v === gia.v), nuova: false };
    }
    const visita = { v: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), t, modo, nota: '' };
    const ok = scrivi({ ...dati, [id]: [...visite(id), visita].sort((a, b) => a.t - b.t) });
    return ok ? { visita, nuova: true } : null;
  };
  const cambia = (id, v, campi) => scrivi({ ...dati, [id]: visite(id).map(x => x.v === v ? { ...x, ...campi } : x) });
  const togli = (id, v) => {
    const nuovo = { ...dati, [id]: visite(id).filter(x => x.v !== v) };
    if (!nuovo[id].length) delete nuovo[id];
    return scrivi(nuovo);
  };

  // Distanze in km, abbastanza precise per la Toscana.
  const RAD = Math.PI / 180;
  const piano = (p, o) => [(p[1] - o[1]) * 111.32 * Math.cos(o[0] * RAD), (p[0] - o[0]) * 110.95];
  const distanza = (a, b) => Math.hypot(...piano(b, a));
  const distanzaLinea = (o, linea) => {
    let min = Infinity;
    for (let i = 1; i < linea.length; i++) {
      const [ax, ay] = piano(linea[i - 1], o), [bx, by] = piano(linea[i], o);
      const dx = bx - ax, dy = by - ay, q = dx * dx + dy * dy;
      const k = q ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / q)) : 0;
      min = Math.min(min, Math.hypot(ax + k * dx, ay + k * dy));
    }
    return min;
  };

  const RAGGIO_PASSO = 1.5, RAGGIO_STRADA = 0.5;
  // Passi di cui non abbiamo la posizione esatta della cima: vale tutto il percorso.
  const CIMA_INDICATIVA = new Set(['paretaio', 'carnevale', 'sugame', 'forche', 'lumespento']);

  // Strade vicine a un punto. "qui" = si può timbrare; prima i passi, poi le strade, dal più vicino.
  const vicine = (strade, percorsi, punto, precisioneKm = 0) => {
    const margine = Math.min(precisioneKm, 0.5);
    return strade.map(s => {
      const passo = (s.tipo || 'passo') === 'passo' && !CIMA_INDICATIVA.has(s.id);
      const km = passo || !percorsi[s.id] ? distanza(punto, [s.lat, s.lng]) : distanzaLinea(punto, percorsi[s.id]);
      return { s, km, passo, qui: km <= (passo ? RAGGIO_PASSO : RAGGIO_STRADA) + margine };
    }).sort((a, b) => (b.qui - a.qui) || (a.qui && b.qui ? b.passo - a.passo : 0) || a.km - b.km);
  };

  return { visite, aggiungi, cambia, togli, vicine, fatta: id => visite(id).length > 0 };
})();
