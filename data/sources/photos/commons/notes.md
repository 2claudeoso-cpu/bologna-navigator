# Foto da Wikimedia Commons

- Fonte: API MediaWiki di Commons (https://commons.wikimedia.org/w/api.php), categorie Category:Bologna Centrale train station e sottocategorie fino a profondità 2.
- Letta il 2026-12-11 con `python -I scripts/py/fetch_commons.py`. Risposta grezza: `commons-api.json` (non modificare: per aggiornare si rilancia lo script).
- Categorie lette: Category:Bologna Centrale train station; Category:Bologna Centrale railway depot; Category:Bologna Centrale train station (underground); Category:Bologna Centrale train station - Signal tower; Category:Bologna Centrale train station - Station building; Category:Bologna Centrale train station - Station building - Interior.
- File trovati: 112.
- Immagini: versioni ridotte generate dai server di Commons (1280 px e 330 px, misure standard di Commons), scaricate in `img/` da `python -I scripts/py/build_photos.py --download`. La cartella `img/` non è nel repository: si riscarica con lo stesso comando. Le copie usate dall'app sono in `data/processed/photos/`.
- Licenze ammesse: CC0, pubblico dominio, "Attribution", CC BY, CC BY-SA. In app ogni foto mostra autore, licenza (link) e pagina Commons, come chiedono le licenze.
- Scelte (quali foto, piano, binari citati): `scripts/py/photos_curation.py`. I motivi degli scarti sono in `data/processed/photos.json` → `skipped`.
- Posizione: solo dalle coordinate della fotocamera su Commons, entro 450 m dalla stazione, sempre `approximate`. Nessuna posizione assegnata guardando la foto.
