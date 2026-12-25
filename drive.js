// Copia facoltativa sul Google Drive di chi usa la guida: una cartella con ricordi.json e le foto.
// Con il permesso "drive.file" la guida vede solo i file creati da lei. Niente passa da altri server.
window.DRIVE = (() => {
  const client = (window.GUIDA_DRIVE || {}).client;
  // Su iPhone, se la guida è aperta dall'icona in Home, la finestra di Google non riesce a tornare qui: restano le altre copie.
  if (!client || navigator.standalone) return { attivo: false };
  const A = window.ARCHIVIO, PERMESSO = 'https://www.googleapis.com/auth/drive.file', API = 'https://www.googleapis.com/';
  const errore = (tipo, dettaglio) => Object.assign(new Error(dettaglio || tipo), { tipo });

  // Il programma di Google si carica solo quando si apre la finestra della copia, non a ogni visita.
  let pronto = null, gettone = null, scade = 0;
  const prepara = () => pronto ||= new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.onload = ok;
    s.onerror = () => { pronto = null; s.remove(); no(errore('rete')); };
    document.head.append(s);
  });
  // Va chiamata direttamente dal tocco, altrimenti il browser blocca la finestra di Google.
  const accedi = () => Date.now() < scade ? Promise.resolve() : new Promise((ok, no) => {
    google.accounts.oauth2.initTokenClient({
      client_id: client, scope: PERMESSO, prompt: '',
      callback: r => {
        if (r.error) return no(errore('rifiutato', r.error));
        if (!google.accounts.oauth2.hasGrantedAllScopes(r, PERMESSO)) return no(errore('permesso'));
        gettone = r.access_token; scade = Date.now() + (r.expires_in - 60) * 1000; ok();
      },
      error_callback: e => no(errore(e.type === 'popup_failed_to_open' ? 'finestra' : 'rifiutato', e.type)),
    }).requestAccessToken();
  });

  const chiedi = async (percorso, opzioni = {}) => {
    let r;
    try { r = await fetch(API + percorso, { ...opzioni, headers: { ...opzioni.headers, authorization: 'Bearer ' + gettone } }); } catch { throw errore('rete'); }
    if (r.ok) return r;
    const testo = await r.text().catch(() => '');
    if (r.status === 401) { scade = 0; throw errore('scaduto'); }
    throw errore(/storageQuotaExceeded/.test(testo) ? 'pieno' : 'google', r.status + ' ' + testo.slice(0, 200));
  };
  const json = async (...a) => (await chiedi(...a)).json();
  const elenco = async () => {
    const tutti = [];
    let pagina = '';
    do {
      const r = await json('drive/v3/files?' + new URLSearchParams({ q: 'trashed=false', spaces: 'drive', pageSize: 1000, orderBy: 'createdTime', fields: 'nextPageToken,files(id,appProperties)', ...(pagina && { pageToken: pagina }) }));
      tutti.push(...r.files);
      pagina = r.nextPageToken;
    } while (pagina);
    return tutti;
  };
  const crea = (scheda, blob) => {
    const confine = 'guida' + Math.random().toString(36).slice(2);
    return json('upload/drive/v3/files?uploadType=multipart&fields=id', {
      method: 'POST', headers: { 'content-type': 'multipart/related; boundary=' + confine },
      body: new Blob([`--${confine}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(scheda)}\r\n--${confine}\r\ncontent-type: ${blob.type}\r\n\r\n`, blob, `\r\n--${confine}--`]),
    });
  };
  const nomeFoto = f => { const d = new Date(f.creata), due = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${due(d.getMonth() + 1)}-${due(d.getDate())}-${f.strada}-${f.id.slice(0, 8)}.jpg`; };

  // Unisce telefono e Drive: prima legge la copia, poi manda quello che manca, infine riporta qui le foto che non ci sono.
  const copia = async dimmi => {
    const inizio = Date.now();
    dimmi('Leggo la tua copia…');
    const file = await elenco(), che = (k, x) => (x.appProperties || {})[k];
    const cartella = (file.find(x => che('guida', x) === 'cartella') || await json('drive/v3/files?fields=id', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Guida delle strade della Toscana', mimeType: 'application/vnd.google-apps.folder', appProperties: { guida: 'cartella' } }) })).id;
    const dati = file.filter(x => che('guida', x) === 'dati');
    const mancano = new Map();
    for (const x of dati) for (const f of await A.unisci(await json(`drive/v3/files/${x.id}?alt=media`))) mancano.set(f.id, f);

    const suDrive = new Map(file.filter(x => che('foto', x)).map(x => [che('foto', x), x.id]));
    const mie = await A.foto(), daMandare = mie.filter(f => !suDrive.has(f.id));
    let n = 0;
    for (const f of daMandare) {
      dimmi(`Salvo la foto ${++n} di ${daMandare.length}…`);
      suDrive.set(f.id, (await crea({ name: nomeFoto(f), parents: [cartella], appProperties: { foto: f.id } }, f.blob)).id);
    }
    // Le foto da riportare qui restano nell'elenco: se la rete cade a metà, si riprende la volta dopo.
    const riporto = [...mancano.values()].filter(f => suDrive.has(f.id));
    const stato = await A.stato();
    const miei = new Set(stato.foto.map(f => f.id));
    stato.foto.push(...riporto.filter(f => !miei.has(f.id)));
    dimmi('Salvo i ricordi…');
    const testo = new Blob([JSON.stringify(stato)], { type: 'application/json' });
    if (dati.length) await chiedi(`upload/drive/v3/files/${dati[0].id}?uploadType=media`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: testo });
    else await crea({ name: 'ricordi.json', parents: [cartella], appProperties: { guida: 'dati' } }, testo);
    A.copiato(inizio);

    // Quello che è stato tolto dalla guida va nel cestino di Drive, da dove si può recuperare.
    const vive = new Set(stato.foto.map(f => f.id)), tolte = new Set(stato.fotoTolte);
    for (const [id, drive] of suDrive) if (!vive.has(id) && tolte.has(id)) await chiedi('drive/v3/files/' + drive, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: '{"trashed":true}' });
    n = 0;
    for (const f of riporto) {
      dimmi(`Riporto qui la foto ${++n} di ${riporto.length}…`);
      const b = await (await chiedi(`drive/v3/files/${suDrive.get(f.id)}?alt=media`)).blob();
      await A.metti({ ...f, blob: new Blob([b], { type: 'image/jpeg' }) });
    }
    return { mandate: daMandare.length, riportate: riporto.length, cartella };
  };
  return { attivo: true, prepara, accedi, copia };
})();
