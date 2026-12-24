// Timbri e ricordi, salvati in questo browser (localStorage). Con il login, online.js li copia anche su Supabase.
// Formato: { idStrada: [ {v, t, modo, nota, agg, da, tolta} ] }
//   t = data in millisecondi, modo = "gps" (sul posto) | "mano" (segnata dopo),
//   agg = ultima modifica, da = 1 se è ancora da mandare online, tolta = 1 se cancellata (serve a dirlo agli altri dispositivi).
// Ogni persona ha il suo cassetto: senza login la chiave è "guida-timbri-v1", con il login ci si aggiunge il codice utente.
window.TIMBRI = (() => {
  const BASE = 'guida-timbri-v1';
  let utente = null, dati = {};
  const chiave = u => u ? BASE + ':' + u : BASE;
  const leggi = u => { try { return JSON.parse(localStorage.getItem(chiave(u))) || {}; } catch { return {}; } };
  const usa = u => { utente = u || null; dati = leggi(utente); };
  usa(null);

  const visite = id => (dati[id] || []).filter(x => !x.tolta);
  const tutte = () => Object.entries(dati).flatMap(([strada, l]) => l.map(x => ({ ...x, strada })));
  // Salva e dice se è andata bene: se il browser rifiuta, si resta allo stato di prima.
  const scrivi = nuovo => {
    try { localStorage.setItem(chiave(utente), JSON.stringify(nuovo)); } catch { return false; }
    dati = nuovo;
    return true;
  };
  const giorno = t => new Date(t).toDateString();
  // Un'altra scheda del browser può aver salvato nel frattempo: prima di scrivere si rilegge.
  const rileggi = () => { dati = leggi(utente); };
  const avvisa = ok => { if (ok) window.dispatchEvent(new Event('timbri-cambiati')); return ok; };

  // Un solo timbro per strada al giorno: se c'è già, si riapre quello. null = non salvato.
  const aggiungi = (id, t, modo) => {
    rileggi();
    const gia = visite(id).find(x => giorno(x.t) === giorno(t));
    if (gia) {
      if (modo === 'gps' && gia.modo !== 'gps') cambia(id, gia.v, { modo, t });
      return { visita: visite(id).find(x => x.v === gia.v), nuova: false };
    }
    const ora = Date.now();
    const visita = { v: ora.toString(36) + Math.random().toString(36).slice(2, 8), t, modo, nota: '', agg: ora, da: 1 };
    const ok = scrivi({ ...dati, [id]: [...(dati[id] || []), visita].sort((a, b) => a.t - b.t) });
    return avvisa(ok) ? { visita, nuova: true } : null;
  };
  const cambia = (id, v, campi) => {
    rileggi();
    return avvisa(scrivi({ ...dati, [id]: (dati[id] || []).map(x => x.v === v ? { ...x, ...campi, agg: Date.now(), da: 1 } : x) }));
  };
  const togli = (id, v) => {
    if (utente) return cambia(id, v, { tolta: 1, nota: '' });
    rileggi();
    const nuovo = { ...dati, [id]: (dati[id] || []).filter(x => x.v !== v) };
    if (!nuovo[id].length) delete nuovo[id];
    return avvisa(scrivi(nuovo));
  };

  // Al login i timbri fatti prima, senza account, passano nel cassetto della persona.
  const adotta = u => {
    const prima = leggi(null);
    usa(u);
    const nuovo = { ...dati };
    for (const [id, l] of Object.entries(prima)) {
      const ho = new Set((nuovo[id] || []).map(x => x.v));
      nuovo[id] = [...(nuovo[id] || []), ...l.filter(x => !ho.has(x.v)).map(x => ({ ...x, agg: x.agg || Date.now(), da: 1 }))].sort((a, b) => a.t - b.t);
    }
    if (scrivi(nuovo)) try { localStorage.removeItem(chiave(null)); } catch { /* resta una copia, non fa danni */ }
  };

  // Unisce quello che arriva da online: vince la modifica più recente. Le righe mandate con successo non sono più "da mandare".
  const unisci = righe => {
    rileggi();
    const nuovo = { ...dati };
    for (const { strada, ...r } of righe) {
      const l = nuovo[strada] || [], mio = l.find(x => x.v === r.v);
      if (mio && (mio.agg || 0) >= r.agg) continue;
      nuovo[strada] = [...l.filter(x => x.v !== r.v), r].sort((a, b) => a.t - b.t);
    }
    return scrivi(nuovo);
  };
  const mandate = righe => {
    rileggi();
    const fatte = new Map(righe.map(r => [r.v, r.agg])), nuovo = {};
    for (const [id, l] of Object.entries(dati)) nuovo[id] = l.map(x => { if (fatte.get(x.v) !== x.agg) return x; const { da, ...resto } = x; return resto; });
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

  return { visite, aggiungi, cambia, togli, vicine, fatta: id => visite(id).length > 0, usa, adotta, tutte, unisci, mandate };
})();
