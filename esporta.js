// "Esporta tutto": timbri, ricordi e foto in due file, leggibili senza la guida.
//   pagina  un solo file .html con le foto dentro: si apre con un tocco e si sfoglia
//   copia   uno .zip con la pagina, ricordi.json (per portare i dati altrove) e le foto separate
//   La copia .zip si può anche riprendere nella guida, su questo o su un altro telefono.
window.ESPORTA = (() => {
  const TAB = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n; });
  const crc = b => { let c = ~0; for (const x of b) c = TAB[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
  // ZIP senza compressione: le foto JPEG sono già compresse.
  const zip = file => {
    const enc = new TextEncoder(), pezzi = [], indice = [], d = new Date();
    const ora = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, giorno = d.getFullYear() - 1980 << 9 | d.getMonth() + 1 << 5 | d.getDate();
    const testa = (firma, campi) => { const v = new DataView(new ArrayBuffer(4 + campi.reduce((s, [n]) => s + n, 0))); let p = 4; v.setUint32(0, firma, true); for (const [n, x] of campi) { n === 2 ? v.setUint16(p, x, true) : v.setUint32(p, x, true); p += n; } return new Uint8Array(v.buffer); };
    let pos = 0;
    for (const { nome, dati } of file) {
      const n = enc.encode(nome), comuni = [[2, 0x0800], [2, 0], [2, ora], [2, giorno], [4, crc(dati)], [4, dati.length], [4, dati.length], [2, n.length], [2, 0]];
      const t = testa(0x04034b50, [[2, 20], ...comuni]);
      pezzi.push(t, n, dati);
      indice.push(testa(0x02014b50, [[2, 20], [2, 20], ...comuni, [2, 0], [2, 0], [2, 0], [4, 0], [4, pos]]), n);
      pos += t.length + n.length + dati.length;
    }
    const lungo = indice.reduce((s, x) => s + x.length, 0);
    return new Blob([...pezzi, ...indice, testa(0x06054b50, [[2, 0], [2, 0], [2, file.length], [2, file.length], [4, lungo], [4, pos], [2, 0]])], { type: 'application/zip' });
  };

  const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const due = n => String(n).padStart(2, '0');
  const iso = t => { const d = new Date(t); return `${d.getFullYear()}-${due(d.getMonth() + 1)}-${due(d.getDate())}`; };

  const inTesto = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
  const pagina = (ricordi, src) => `<!DOCTYPE html><html lang="it"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Le mie strade della Toscana</title><style>body{font:17px/1.5 system-ui,sans-serif;max-width:720px;margin:auto;padding:20px;color:#22160f}h1{color:#a8441f;line-height:1.1}article{border-top:1px solid #ddd;padding:16px 0}h2{margin:0;font-size:22px}small{color:#6d5a4d}p{white-space:pre-wrap;overflow-wrap:anywhere;margin:6px 0 0}img{max-width:100%;border-radius:8px;margin-top:8px}</style><h1>Le mie strade della Toscana</h1><p>${ricordi.length === 1 ? '1 timbro' : ricordi.length + ' timbri'}, dal più vecchio al più recente. Copia del ${iso(Date.now()).split('-').reverse().join('/')}.</p>${ricordi.map(r => `<article><h2>${esc(r.nome)}</h2><small>${r.data.split('-').reverse().join('/')} · ${r.timbro}</small>${r.ricordo ? `<p>${esc(r.ricordo)}</p>` : ''}${r.foto.map(n => `<img src="${src(n)}" alt="">`).join('')}</article>`).join('')}</html>`;

  // Dà { pagina, copia, nome, timbri, foto }.
  const prepara = async (strade, T, A) => {
    const enc = new TextEncoder(), foto = [], ricordi = [], dentro = new Map(), stato = await A.stato();
    const tutti = strade.flatMap(s => T.visite(s.id).map(x => ({ s, x }))).sort((a, b) => a.x.t - b.x.t);
    const tutte = await A.foto();
    for (const { s, x } of tutti) {
      const nomi = [];
      for (const f of tutte.filter(f => f.v === x.v)) {
        const nome = `foto/${iso(x.t)}-${s.id}-${f.id}.jpg`;
        dentro.set(nome, await inTesto(f.blob));
        foto.push({ nome, dati: new Uint8Array(await f.blob.arrayBuffer()) });
        nomi.push(nome);
      }
      ricordi.push({ strada: s.id, nome: s.nome, zona: s.zona, data: iso(x.t), momento: x.t, timbro: x.modo === 'gps' ? 'sul posto' : 'segnato a mano', ricordo: x.nota || '', foto: nomi });
    }
    const copia = zip([{ nome: 'ricordi.html', dati: enc.encode(pagina(ricordi, n => n)) }, { nome: 'ricordi.json', dati: enc.encode(JSON.stringify({ guida: 'Guida delle strade della Toscana', esportato: new Date().toISOString(), ricordi, ...stato }, null, 2)) }, ...foto]);
    return { pagina: new Blob([pagina(ricordi, n => dentro.get(n))], { type: 'text/html' }), copia, nome: `ricordi-toscana-${iso(Date.now())}`, timbri: ricordi.length, foto: foto.length };
  };

  // Legge gli ZIP creati qui sopra (senza compressione): { nome: Blob }.
  const apri = async file => {
    const fine = new DataView(await file.slice(Math.max(0, file.size - 22)).arrayBuffer()), dec = new TextDecoder();
    if (fine.byteLength < 22 || fine.getUint32(0, true) !== 0x06054b50) throw new Error('formato');
    const ind = new DataView(await file.slice(fine.getUint32(16, true), fine.getUint32(16, true) + fine.getUint32(12, true)).arrayBuffer()), dentro = new Map();
    for (let p = 0; p + 46 <= ind.byteLength && ind.getUint32(p, true) === 0x02014b50;) {
      const n = ind.getUint16(p + 28, true), nome = dec.decode(new Uint8Array(ind.buffer, p + 46, n)), da = ind.getUint32(p + 42, true) + 30 + n;
      if (ind.getUint16(p + 10, true) !== 0) throw new Error('formato');
      dentro.set(nome, file.slice(da, da + ind.getUint32(p + 24, true)));
      p += 46 + n + ind.getUint16(p + 30, true) + ind.getUint16(p + 32, true);
    }
    return dentro;
  };
  // Riprende una copia: unisce i timbri e aggiunge le foto che qui mancano.
  const riprendi = async (file, A) => {
    const dentro = await apri(file), testo = dentro.get('ricordi.json');
    if (!testo) throw new Error('formato');
    const mancano = await A.unisci(JSON.parse(await testo.text())), nomi = [...dentro.keys()];
    let foto = 0, perse = 0;
    for (const f of mancano) {
      const nome = nomi.find(n => n.startsWith('foto/') && n.endsWith(f.id + '.jpg'));
      if (!nome) { perse++; continue; }
      await A.metti({ ...f, blob: new Blob([await dentro.get(nome).arrayBuffer()], { type: 'image/jpeg' }) });
      foto++;
    }
    return { foto, perse };
  };
  return { prepara, riprendi };
})();
