# Guida delle strade della Toscana

Una guida per motociclisti alle strade e ai passi più belli della Toscana: mappa, e per ogni strada una "carta d'identità" (lunghezza, quota, tornanti, difficoltà, stagione, sosta, storia) con i timbri da raccogliere sul posto e i ricordi.

## Come è fatta
- `index.html` – la pagina (mappa + elenco + schede)
- `strade.js` – **i dati delle strade**: per aggiungere o correggere una strada si modifica solo questo file
- `percorsi.js` e `gpx/` – i percorsi delle strade (calcolati su OpenStreetMap con OSRM) e le tracce GPX da scaricare
- `toscana.js` – il contorno della Toscana (da openpolis/geojson-italy, ISTAT)
- `timbri.js` – timbri e ricordi, salvati nel browser di chi usa la guida
- `online.js`, `config.js`, `supabase/` – login, copia online e foto; `supabase/guida.sql` crea tabelle e permessi. Con `config.js` vuoto questa parte resta spenta
- `esporta.js` – "Esporta tutto": ZIP con timbri, ricordi e foto
- Per cambiare servizio online basta riscrivere `online.js` con le stesse funzioni: il resto della guida non sa chi c'è dietro
- `leaflet/` – la libreria della mappa (Leaflet 1.9.4, licenza BSD)
- `elenco-passi.md` – l'elenco completo dei passi da aggiungere nelle prossime versioni

Sito statico su GitHub Pages. Mappa © OpenStreetMap.

## Prossimi passi
- Aggiungere gli altri passi dell'elenco
- Login, foto e timbri online (con Supabase)
- Versione libretto stampabile
