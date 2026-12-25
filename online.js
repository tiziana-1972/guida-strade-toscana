// Login, copia online dei timbri e foto dei ricordi (Supabase). Tutto si salva prima sul telefono e poi, quando c'è rete, online.
window.ONLINE = (() => {
  const cfg = window.GUIDA_ONLINE || {};
  if (!cfg.url || !cfg.chiave || !window.supabase) return { attivo: false, utente: () => null };

  const T = window.TIMBRI, CASSETTO = 'guida-foto', CHI = 'guida-utente';
  const sb = window.supabase.createClient(cfg.url, cfg.chiave);
  let utente = null;
  try { utente = JSON.parse(localStorage.getItem(CHI)); } catch { /* nessuno */ }
  if (utente) T.usa(utente.id);

  let stato = utente ? 'attesa' : 'fuori';   // fuori | attesa | invio | salvato | senza-rete | rientra | errore
  const avvisa = dati => window.dispatchEvent(new CustomEvent('online-cambiato', { detail: { dati } }));
  const metti = (s, dati = false) => { stato = s; avvisa(dati); };

  // ---- foto sul telefono (IndexedDB): { id, utente, v, strada, creata, blob, stato: 'da-mandare' | 'online' | 'da-togliere' }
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
  const leggiFoto = async () => (await db('readonly', s => s.getAll())).filter(f => utente && f.utente === utente.id);
  const scriviFoto = f => db('readwrite', s => s.put(f));
  const viaFoto = id => db('readwrite', s => s.delete(id));
  const percorso = f => `${f.utente}/${f.v}/${f.id}.jpg`;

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
  // Aggiunge le foto a un ricordo. Dice quante non si sono potute leggere o salvare.
  const aggiungiFoto = async (strada, v, files) => {
    let scartate = 0;
    for (const file of files) {
      try { await scriviFoto({ id: uuid(), utente: utente.id, v, strada, creata: Date.now(), blob: await riduci(file), stato: 'da-mandare' }); }
      catch { scartate++; }
    }
    avvisa(true); presto(300);
    return scartate;
  };
  const togliFoto = async id => {
    const f = (await leggiFoto()).find(x => x.id === id);
    if (f) await scriviFoto({ ...f, blob: null, stato: 'da-togliere' });
    avvisa(true); presto(300);
  };
  const fotoDi = async v => (await leggiFoto()).filter(f => f.v === v && f.stato !== 'da-togliere').sort((a, b) => a.creata - b.creata);
  // La foto vera e propria: dal telefono, oppure scaricata una volta sola e poi tenuta.
  const immagine = async f => {
    if (f.blob) return f.blob;
    const { data, error } = await sb.storage.from(CASSETTO).download(percorso(f));
    if (error) throw error;
    const ora = (await leggiFoto()).find(x => x.id === f.id);
    if (ora && ora.stato === 'online') await scriviFoto({ ...ora, blob: data }).catch(() => {});
    return data;
  };

  // ---- sincronizzazione
  const buono = ({ data, error }) => { if (error) throw error; return data; };
  // Supabase dà al massimo 1000 righe per volta.
  const scarica = async (tabella, chiave) => {
    const tutto = [];
    for (let da = 0; ; da += 1000) {
      const pezzo = buono(await sb.from(tabella).select('*').order(chiave).range(da, da + 999));
      tutto.push(...pezzo);
      if (pezzo.length < 1000) return tutto;
    }
  };
  const giro = async () => {
    const io = utente.id, ancora = () => utente && utente.id === io;
    const { data: { session }, error } = await sb.auth.getSession();
    if (!ancora()) return;
    if (!session) { metti(!navigator.onLine || (error && error.name === 'AuthRetryableFetchError') ? 'senza-rete' : 'rientra'); return; }
    if (session.user.id !== io) { metti('rientra'); return; }

    const righe = await scarica('guida_visite', 'v');
    if (!ancora()) return;
    if (!T.unisci(righe.map(r => ({ strada: r.strada, v: r.v, t: r.t, modo: r.modo, nota: r.nota, agg: r.agg, ...(r.tolta ? { tolta: 1 } : {}) })))) throw new Error('memoria');
    const mando = T.tutte().filter(x => x.da);
    if (mando.length) {
      buono(await sb.from('guida_visite').upsert(mando.map(x => ({ utente: io, v: x.v, strada: x.strada, t: x.t, modo: x.modo, nota: x.nota || '', agg: x.agg, tolta: !!x.tolta })), { onConflict: 'utente,v' }));
      if (!ancora()) return;
      T.mandate(mando);
    }

    const prima = await leggiFoto(), suServer = await scarica('guida_foto', 'id');
    if (!ancora()) return;
    const ho = new Set(prima.map(f => f.id)), ci = new Set(suServer.map(f => f.id));
    for (const f of suServer) if (!ho.has(f.id)) await scriviFoto({ id: f.id, utente: io, v: f.v, strada: f.strada, creata: f.creata, blob: null, stato: 'online' });
    for (const f of prima) if (f.stato === 'online' && !ci.has(f.id)) await viaFoto(f.id);   // tolta da un altro dispositivo
    const tolte = new Set(T.tutte().filter(x => x.tolta).map(x => x.v));
    for (const f of await leggiFoto()) {
      if (!ancora()) return;
      if (f.stato === 'da-togliere' || tolte.has(f.v)) {
        buono(await sb.storage.from(CASSETTO).remove([percorso(f)]));
        buono(await sb.from('guida_foto').delete().eq('id', f.id));
        await viaFoto(f.id);
      } else if (f.stato === 'da-mandare') {
        buono(await sb.storage.from(CASSETTO).upload(percorso(f), f.blob, { contentType: 'image/jpeg', upsert: true }));
        buono(await sb.from('guida_foto').upsert({ utente: io, id: f.id, v: f.v, strada: f.strada, creata: f.creata }, { onConflict: 'utente,id' }));
        const ora = (await leggiFoto()).find(x => x.id === f.id);
        if (ora && ora.stato === 'da-mandare') await scriviFoto({ ...ora, stato: 'online' });
      }
    }
    metti('salvato', true);
  };
  let inCorso = false, ancoraUno = false, timer = 0;
  const sincronizza = async () => {
    if (!utente) return;
    if (inCorso) { ancoraUno = true; return; }
    inCorso = true;
    metti('invio');
    try { await giro(); }
    catch (e) { console.warn('Copia online non riuscita', e); if (utente) metti(!navigator.onLine || /fetch|network|load failed/i.test(e.message || '') ? 'senza-rete' : 'errore', true); }
    inCorso = false;
    if (ancoraUno) { ancoraUno = false; presto(500); }
  };
  const presto = ms => { clearTimeout(timer); timer = setTimeout(sincronizza, ms); };
  const daMandare = async () => T.tutte().filter(x => x.da).length + (await leggiFoto().catch(() => [])).filter(f => f.stato !== 'online').length;

  // ---- login
  const entra = async (email, password) => {
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) return /invalid/i.test(error.code || error.message) ? 'Email o password non corrette.' : /fetch|network|load failed/i.test(error.message) ? 'Non c\'è rete, oppure l\'archivio online è in pausa. Riprova tra poco.' : 'Accesso non riuscito: ' + error.message;
    utente = { id: data.user.id, email: data.user.email };
    try { localStorage.setItem(CHI, JSON.stringify(utente)); } catch { /* al prossimo avvio chiederà di rientrare */ }
    T.adotta(utente.id);
    metti('attesa', true);
    sincronizza();
    return null;
  };
  const esci = async () => {
    utente = null;
    try { localStorage.removeItem(CHI); } catch { /* niente */ }
    T.usa(null);
    metti('fuori', true);
    await sb.auth.signOut({ scope: 'local' }).catch(() => {});
  };
  const cambiaPassword = async password => {
    const { error } = await sb.auth.updateUser({ password }).catch(error => ({ error }));
    return error ? 'Password non cambiata: ' + error.message : null;
  };

  window.addEventListener('timbri-cambiati', () => { if (utente) { stato = 'attesa'; avvisa(false); presto(2500); } });
  window.addEventListener('online', () => presto(500));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) presto(500); });
  presto(0);

  return { attivo: true, utente: () => utente, stato: () => stato, entra, esci, cambiaPassword, sincronizza, daMandare, aggiungiFoto, togliFoto, fotoDi, immagine };
})();
