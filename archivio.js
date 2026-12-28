// Foto dei ricordi, salvate in questo browser (IndexedDB), e "stato" completo da copiare altrove.
// Drive ed "Esporta tutto" passano solo da qui: per aggiungere o cambiare servizio non serve toccare il resto della guida.
window.ARCHIVIO = (() => {
  const T = window.TIMBRI;
  // foto: { id, v, strada, creata, blob }   oppure, se cancellata, { id, tolta: 1 }
  let aperto = null;
  const apri = () => aperto ||= new Promise((ok, no) => {
    const r = indexedDB.open('guida-foto', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('foto', { keyPath: 'id' });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { aperto = null; no(r.error); };
  });
  const db = async (modo, fa) => {
    const d = await apri();
    return new Promise((ok, no) => {
      const tx = d.transaction('foto', modo), q = fa(tx.objectStore('foto'));
      tx.oncomplete = () => ok(q && q.result);
      tx.onerror = tx.onabort = () => no(tx.error);
    });
  };
  const righe = () => db('readonly', s => s.getAll());
  const metti = f => db('readwrite', s => s.put(f));
  const cancella = id => metti({ id, tolta: 1 });

  // Lato lungo 1600 px, JPEG: circa 0,3 MB. Ridisegnandola si perdono anche i dati nascosti, come la posizione.
  const riduci = async file => {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .8));
      if (!blob) throw new Error('vuota');
      return blob;
    } finally { URL.revokeObjectURL(url); }
  };
  const uuid = () => crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (+c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> +c / 4).toString(16));

  // Aggiunge le foto a un ricordo e dice quante non si sono potute leggere o salvare.
  const aggiungi = async (strada, v, files) => {
    // Chiede al browser di non cancellare i dati da solo quando manca spazio. Se rifiuta, si va avanti lo stesso.
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    let scartate = 0;
    for (const file of files) {
      try { await metti({ id: uuid(), v, strada, creata: Date.now(), blob: await riduci(file) }); } catch { scartate++; }
    }
    return scartate;
  };
  const foto = async () => { const via = new Set(T.tutte().filter(x => x.tolta).map(x => x.v)); return (await righe()).filter(f => !f.tolta && !via.has(f.v)).sort((a, b) => a.creata - b.creata); };
  const di = async v => (await foto()).filter(f => f.v === v);
  // Con il timbro se ne vanno anche le sue foto.
  const togliDi = async v => { for (const f of await righe()) if (f.v === v) await cancella(f.id); };

  // ---- stato completo, uguale per Drive e per il file ZIP
  const stato = async () => ({
    versione: 1,
    visite: T.tutte().map(({ strada, v, t, modo, nota, agg, tolta }) => ({ strada, v, t, modo, nota: nota || '', agg: agg || t, ...(tolta ? { tolta: 1 } : {}) })),
    foto: (await foto()).map(({ id, v, strada, creata }) => ({ id, v, strada, creata })),
    fotoTolte: (await righe()).filter(f => f.tolta).map(f => f.id),
  });
  const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
  // Una copia arriva da fuori: si tiene solo quello che ha la forma giusta.
  const pulisci = s => {
    const strade = new Set((window.STRADE || []).map(x => x.id)), num = n => Number.isFinite(n) && n > 0 && n < 1e14, lista = l => Array.isArray(l) ? l.filter(x => x) : [];
    if (!s || typeof s !== 'object') return null;
    // Le prime copie di "Esporta tutto" avevano solo l'elenco "ricordi".
    const visite = s.visite || (Array.isArray(s.ricordi) ? s.ricordi.map(r => r && ({ strada: r.strada, v: 'c' + Number(r.momento).toString(36), t: r.momento, modo: r.timbro === 'sul posto' ? 'gps' : 'mano', nota: r.ricordo, agg: r.momento })) : null);
    if (!visite) return null;
    return {
      visite: lista(visite).filter(x => strade.has(x.strada) && /^\w{1,40}$/.test(x.v) && num(x.t) && num(x.agg) && (x.modo === 'gps' || x.modo === 'mano'))
        .map(x => ({ strada: x.strada, v: x.v, t: x.t, modo: x.modo, nota: String(x.nota || '').slice(0, 5000), agg: x.agg, ...(x.tolta ? { tolta: 1 } : {}) })),
      foto: lista(s.foto).filter(f => ID.test(f.id) && strade.has(f.strada) && /^\w{1,40}$/.test(f.v) && num(f.creata)).map(({ id, v, strada, creata }) => ({ id, v, strada, creata })),
      fotoTolte: lista(s.fotoTolte).filter(id => ID.test(id)),
    };
  };
  // Unisce una copia a quello che c'è: non cancella niente di più recente. Dà le foto che qui mancano ancora.
  const unisci = async grezzo => {
    const s = pulisci(grezzo);
    if (!s) throw new Error('formato');
    // Copie vecchie senza codice: se quel timbro c'è già, non si raddoppia.
    const ho = new Set(T.tutte().map(x => x.strada + x.t));
    if (!T.unisci(s.visite.filter(x => grezzo.visite || !ho.has(x.strada + x.t)))) throw new Error('memoria');
    const mie = new Map((await righe()).map(f => [f.id, f]));
    for (const id of s.fotoTolte) if (!(mie.get(id) || {}).tolta) { await cancella(id); mie.set(id, { tolta: 1 }); }
    const via = new Set(T.tutte().filter(x => x.tolta).map(x => x.v));
    for (const f of [...mie.values(), ...s.foto]) if (via.has(f.v) && !(mie.get(f.id) || {}).tolta) await cancella(f.id);
    return s.foto.filter(f => !mie.has(f.id) && !via.has(f.v));
  };

  // ---- promemoria: quanti ricordi e foto sono più nuovi dell'ultima copia
  const ULTIMA = 'guida-ultima-copia';
  const ultima = () => { try { return +localStorage.getItem(ULTIMA) || 0; } catch { return 0; } };
  const copiato = quando => { try { localStorage.setItem(ULTIMA, quando); } catch { /* al massimo lo ricorda una volta di più */ } };
  const daCopiare = async () => { const u = ultima(); return T.tutte().filter(x => !x.tolta && (x.agg || x.t) > u).length + (await foto().catch(() => [])).filter(f => f.creata > u).length; };

  return { aggiungi, togli: cancella, togliDi, di, foto, metti, stato, unisci, daCopiare, copiato };
})();
