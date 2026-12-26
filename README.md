# Guida delle strade della Toscana

Una guida per motociclisti alle strade e ai passi più belli della Toscana: mappa, e per ogni strada una "carta d'identità" (lunghezza, quota, tornanti, difficoltà, stagione, sosta, storia) con i timbri da raccogliere sul posto e i ricordi.

## Come è fatta
- `index.html` – la pagina (mappa + elenco + schede). Le note si possono dettare con la voce dove il browser lo permette
- `strade.js` – **i dati delle strade**: per aggiungere o correggere una strada si modifica solo questo file
- `percorsi.js` e `gpx/` – i percorsi delle strade (calcolati su OpenStreetMap con OSRM) e le tracce GPX da scaricare
- `toscana.js` – il contorno della Toscana (da openpolis/geojson-italy, ISTAT)
- `timbri.js` – timbri e ricordi, salvati nel browser di chi usa la guida
- `archivio.js` – le foto (rimpicciolite) salvate nel browser e lo "stato" completo da copiare altrove
- `drive.js`, `config.js` – copia facoltativa sul Google Drive di chi usa la guida. Con `config.js` vuoto il pulsante non compare
- `esporta.js` – "Esporta tutto": ZIP con timbri, ricordi e foto, e "Riprendi da una copia"
- Per cambiare servizio online si riscrive solo `drive.js`: deve leggere una copia con `ARCHIVIO.unisci()` e scriverla con `ARCHIVIO.stato()`
- `leaflet/` – la libreria della mappa (Leaflet 1.9.4, licenza BSD)
- `elenco-passi.md` – l'elenco completo dei passi da aggiungere nelle prossime versioni

Sito statico su GitHub Pages. Mappa © OpenStreetMap.

## Prossimi passi
- Aggiungere gli altri passi dell'elenco
- Versione libretto stampabile
