# Vector Lab

Applicazione web statica per convertire immagini raster in SVG direttamente nel browser.

## Uso

Apri `index.html` nel browser, carica un'immagine e scegli:

- tracciato: `Bezier` per path curvi modificabili o `Pixel` per il fallback rettangolare rapido;
- modalita colore: bianco e nero, toni di grigio o colore;
- sfondo: trasparente o bianco;
- precisione e semplificazione dell'output.

Il pulsante `Genera SVG` crea l'anteprima vettoriale. `Scarica SVG` esporta il file.

## Note tecniche

La conversione e locale: l'immagine viene letta con `canvas`, quantizzata in base alle opzioni scelte e trasformata in path SVG. Il motore `Bezier` usa ImageTracerJS vendorizzato in `vendor/`, mentre `Pixel` conserva il precedente fallback a rettangoli compattati. Non carica file su server e non richiede build step.

Con sfondo `Trasparente`, l'app non inserisce un rettangolo bianco e scarta i tracciati bianchi o quasi bianchi che il motore potrebbe generare come fondo. Questo e utile per loghi e immagini su sfondo bianco, ma significa che dettagli realmente bianchi possono essere rimossi se sono indistinguibili dallo sfondo.
