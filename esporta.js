// "Esporta tutto": un file ZIP con timbri, ricordi e foto, leggibile senza la guida e senza il servizio online.
//   ricordi.html  da aprire e sfogliare      ricordi.json  per portare i dati altrove      foto/  le immagini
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

  // Dà { blob, nome, timbri, foto, mancanti }: "mancanti" sono le foto che ora non si riescono a scaricare.
  const prepara = async (strade, T, O) => {
    const enc = new TextEncoder(), foto = [], ricordi = [];
    let mancanti = 0;
    const tutti = strade.flatMap(s => T.visite(s.id).map(x => ({ s, x }))).sort((a, b) => a.x.t - b.x.t);
    for (const { s, x } of tutti) {
      const nomi = [];
      for (const f of O.utente() ? await O.fotoDi(x.v) : []) {
        const nome = `foto/${iso(x.t)}-${s.id}-${f.id.slice(0, 8)}.jpg`;
        try { foto.push({ nome, dati: new Uint8Array(await (await O.immagine(f)).arrayBuffer()) }); nomi.push(nome); } catch { mancanti++; }
      }
      ricordi.push({ strada: s.id, nome: s.nome, zona: s.zona, data: iso(x.t), momento: x.t, timbro: x.modo === 'gps' ? 'sul posto' : 'segnato a mano', ricordo: x.nota || '', foto: nomi });
    }
    const pagina = `<!DOCTYPE html><html lang="it"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>I miei ricordi</title><style>body{font:17px/1.5 system-ui;max-width:720px;margin:auto;padding:20px}article{border-top:1px solid #ccc;padding:16px 0}h2{margin:0}p{white-space:pre-wrap}img{max-width:100%;margin-top:8px}</style><h1>Le mie strade della Toscana</h1>${ricordi.map(r => `<article><h2>${esc(r.nome)}</h2><small>${r.data.split('-').reverse().join('/')} · ${r.timbro}</small>${r.ricordo ? `<p>${esc(r.ricordo)}</p>` : ''}${r.foto.map(n => `<img src="${n}" alt="">`).join('')}</article>`).join('')}</html>`;
    const blob = zip([{ nome: 'ricordi.html', dati: enc.encode(pagina) }, { nome: 'ricordi.json', dati: enc.encode(JSON.stringify({ guida: 'Guida delle strade della Toscana', esportato: new Date().toISOString(), ricordi }, null, 2)) }, ...foto]);
    return { blob, nome: `ricordi-toscana-${iso(Date.now())}.zip`, timbri: ricordi.length, foto: foto.length, mancanti };
  };
  return { prepara };
})();
