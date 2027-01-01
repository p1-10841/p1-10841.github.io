# AGENTS.md

Guida per gli agenti che lavorano su questo repository: il sito personale di Mattia Bruscia, <https://p1-10841.github.io>.

## Comandi

```bash
npm ci                  # dipendenze dal lockfile
npm run dev             # http://localhost:4321, bozze visibili
npm run build           # sito statico in dist/
npm run preview         # serve dist/
npm test                # prove automatiche
```

Le prove automatiche coprono lo script di Notion, le fonti, la ricerca nelle notizie, la posizione delle carte e i tasti (`npm test`). Per il resto la prova è `npm run build`, poi la pagina guardata nel browser (computer e telefono, tema chiaro e scuro).

## Pubblicazione

`.github/workflows/site.yml` costruisce il sito a ogni PR senza le notizie e lo pubblica su GitHub Pages dopo una build riuscita su `main`. Il repository è pubblico e **unire in `main` avvia la pubblicazione**.

## Com'è fatto

Astro 5 statico, CSS semplice, nessun framework per l'interfaccia.

| Che cosa | Dove |
|---|---|
| La cornice della pagina principale e degli approfondimenti | `src/components/Shell.astro` |
| La pagina principale, uguale in tutte le lingue | `src/components/Home.astro` |
| Gli approfondimenti: notizie di un tema, guide | `src/components/News.astro`, `Guides.astro` |
| Fatti: link, date, ruoli, progetti, pubblicazioni, letture | `src/data/site.json` |
| Testi, un file per lingua con le stesse chiavi | `src/i18n/*.json` |
| Elenco delle lingue e indirizzi | `src/lib/languages.ts` |
| Immagini a pixel delle lingue, lettere dei titoli | `src/data/emblems.json`, `src/data/letters.json` |
| Archivio delle immagini a pixel dei temi (`ThemeImage.astro` le disegna) | `src/data/themes.json` |
| Colori dei due temi e tutto lo stile | `src/styles/global.css` |
| Post manuali, video, riferimenti | `src/content/posts/*.md` |
| CV scaricabile: italiano per l'italiano e i dialetti, inglese per il resto | `public/CV-Mattia-Bruscia-IT.pdf`, `-EN.pdf` |
| Nota sulla privacy | `src/pages/privacy.astro` |

Script nel browser, in `src/lib/`: `page.ts` (indice, frecce, timeline), `fish.ts` (il pesce palla), `glitch.ts` (il nome e i titoli: un effetto diverso a ogni visita), `portrait.ts` (il ritratto che si spaventa), `gaze.ts` (il ritratto che segue il mouse, batte le palpebre, muove le sopracciglia, ogni tanto si addormenta e si agita quando il puntatore è vicino), `typing.ts` (la scrittura da terminale), `controls.ts` (tema, lingua, modulo), `news.ts` e `search.js` (la ricerca nelle notizie, che tollera errori di battitura), `keys.ts` e `keymap.js` (i tasti in stile Neovim: un tasto nuovo entra in `keymap.js`, con la sua prova, e nella guida `Keys.astro`). `rail.ts` disegna in build la timeline della pagina principale.

## Regole

- **Un testo nuovo dell'interfaccia comune** entra in tutti i file di `src/i18n/`. Nei dialetti le descrizioni di lavori e progetti restano in italiano.
- **Una riga nuova** nella timeline della pagina principale, che finisce agli studi, chiede una voce in `track`, in `Home.astro`, nello stesso ordine: una corsia (`w`, `r`, `p`) disegna un nodo, `null` nessuno.
- **I dialetti** hanno `noindex` e stanno fuori dalla sitemap: il filtro è in `astro.config.mjs`.
- **Descrizioni di sezione** (newsletter, e quella dei Playbooks quando ci sarà): hanno la classe `typed`, che le scrive come in un terminale.
- **Movimento**: ogni animazione rispetta `prefers-reduced-motion`.
- **Senza JavaScript** la pagina si legge per intero.

## Aggiungere un post

Un file Markdown in `src/content/posts/`; i campi sono in `src/content.config.ts`. Con `kind: guide` va in Playbooks. Con `url` la voce rimanda fuori (video, articolo); senza, ha la sua pagina. Gli `example-*.md` sono modelli con `draft: true` e non vengono pubblicati.

## Notizie da Notion

`site.yml` controlla ogni cinque minuti i soli metadati delle voci pubblicabili in `scripts/notion-sync.mjs`. Se cambia il fingerprint opaco rispetto all'ultimo deploy, lancia `scripts/notion.mjs`: scarica le voci pubblicabili e ne fa post in `src/content/posts/<sezione>/`, fuori da git. Il fingerprint è un HMAC che non contiene gli ID, i testi o la chiave Notion. Un controllo completo al minuto :03 di ogni ora UTC, gli altri undici controlli ai minuti :08–:58 con passo di cinque minuti; i push su `main` e l'avvio manuale ricostruiscono comunque. Prima del deploy si verificano la presenza del fingerprint nella build e l'assenza di modifiche sopravvenute. GitHub può ritardare i job schedulati. Modifiche e ritiri compaiono dopo una build/deploy riuscita; se l'importazione fallisce resta online la versione precedente. Per le newsletter escono le voci senza «Non pubblicare», senza ulteriore approvazione.

- **La pagina di un tema con notizie** è `/<lingua>/news/<topic>/`, senza il prefisso per l'inglese. Ogni notizia ha il suo indirizzo in `/posts/<sezione>/<id>/`. La ricerca legge `/posts/<sezione>/index.json`, scaricato al bisogno.
- **Link delle notizie**: titolo e riassunto portano alla fonte ufficiale; la linguetta nell’angolo apre il testo intero nella carta, anche nei risultati della ricerca. `sourceUrl` deriva dal campo Fonte ufficiale quando presente, altrimenti dal primo bollettino o fonte pubblica nel corpo filtrato. Lo stesso vale per tutte le newsletter e i risultati di ricerca.
- **Fonti utilizzate**: la pagina News ricava in build i domini e le organizzazioni GitHub/GitLab dai link HTML dei soli post pubblici, raggruppati per newsletter. Il numero è il conteggio degli articoli distinti che citano quella fonte; clic sul dominio apre la fonte, «Ultima citazione» apre il riferimento originale più recente. Nessun accesso aggiuntivo a Notion o a fonti esterne.
- **Il riassunto** viene dalla colonna «Riassunto», soggetta al filtro `hold`. Se è vuota, si saltano i titoli iniziali e si cerca il primo blocco dopo le eventuali immagini. Da quel blocco si prendono le prime frasi solo se è un paragrafo.
- **Seconda fonte, versione, rilasci**: le colonne «Seconda fonte» (indirizzo) e «Versione» (testo) e il tema `note-di-rilascio`. Con due fonti la carta mostra entrambi i collegamenti; le colonne devono esistere su Notion prima di pubblicare il codice che le chiede.
- **Una sezione nuova** è una voce in `src/data/notion.json`, con titolo, `topic` (l'indirizzo) e `topicName` (la voce dell'indice), `image` (un nome di `themes.json`) e `byline`, la firma in fondo a ogni notizia; la connessione Notion «Sito Brus» deve poter leggere quel database.
- **Più sezioni sulla stessa raccolta**: `only` (`property`, `value`) fa leggere a una sezione solo le voci con quel valore in un campo a scelta singola, per esempio «Fornitore». Domini ammessi, `keep` e `hold` restano della sezione. Una voce con un altro valore ferma l'importazione.
- **Indirizzo stabile**: l'indirizzo di una notizia di Magi o di un Playbook nasce dall'ID della pagina Notion, che cambia se la pagina viene copiata. `address` in `properties` nomina il campo di testo con l'indirizzo già in uso (24 cifre esadecimali minuscole); se è vuoto vale l'ID, se non è valido la voce non esce.
- **Magi System** raggruppa tre sezioni con il topic `magi-system`, che leggono la stessa raccolta Notion filtrata per «Fornitore»; restano cartelle separate per gli articoli, con un indice e una ricerca comuni. Le immagini brand in `public/magi/` sono emblemi a 16×16 pixel; `cover.png` è la copertina fornita dal proprietario, ritagliata e senza la scritta in alto a destra, mostrata in un banner orizzontale largo quanto la pagina, con la linea della timeline che comincia sotto la ricerca (il disegno di Magi intero, con il suo giallo ai lati), senza bordi, con resa pixelata e link «Avanti» alla rassegna. Cybersecurity usa la sua copertina orizzontale in `public/cyber/cover.png`; entrambe non hanno un titolo visibile (il nome è già nell’indice), hanno un leggero disturbo dell’immagine (`Glitch.flicker`), e sotto il banner la descrizione (`newsAbout` in `src/i18n/`) e la data. Fonte ufficiale obbligatoria e verificata contro i domini/organizzazioni configurati; se manca la data di pubblicazione, si usa la data di rilevamento. Gli ID sono stabili e non espongono l’UUID della pagina Notion. Un campo `onboarding` temporaneo consente di non bloccare il resto del sito se la connessione di sola lettura a una nuova fonte non è ancora concessa: va rimosso appena verificata la connessione.
- **Escono le sezioni di `keep` e i sottotitoli datati al loro interno.** Il filtro accetta titoli, paragrafi, elenchi semplici, immagini isolate e codice. Un formato sconosciuto nel testo da pubblicare o un termine di `hold` nel titolo, nell'ID o nel testo da pubblicare ferma la voce. Il registro riporta l'ID della pagina e il motivo, senza testo della voce.
- **Per anticipare il ritiro di una notizia**, metti la spunta e avvia il workflow Site dalla scheda Actions sul ramo `main`.
- **La chiave** `NOTION_TOKEN` sta nei segreti di Actions, è di sola lettura e arriva solo ai passi di controllo dei metadati e importazione Notion.
- GitHub spegne le corse a orario dopo 60 giorni senza attività nel repository: si riaccendono dalla scheda Actions.

## Playbooks da Notion

Playbooks usa la stessa importazione, ma una politica di pubblicazione diversa: la casella «Pubblica» deve essere esplicitamente vera e lo stato deve essere «Pronto» o «Pubblicato». Una proposta, anche se la casella è assente, non genera alcuna pagina. La fonte originale deve essere il permalink HTTPS di un articolo del produttore approvato (per ora Elevate di Addy Osmani), con titolo, autore, data, riassunto ed etichette; non si genera una URL dalla bozza. Sono importati come guide, non come nuove newsletter. Gli ID sono hash stabili della pagina, non l'UUID di Notion.

Solo H1 «Playbook operativo» e le rubriche H2 previste in `notion.json` sono pubbliche. Un nuovo H1 conclude la sezione; eventuali note private o proposte editoriali fuori da questa radice vengono ignorate. Per le guide sono ammesse soltanto le immagini originali del sito e diagrammi testuali in blocchi di codice, non copie o collegamenti alle illustrazioni degli autori. Il solo link ammesso nel corpo filtrato è il permalink originale verificato. Il titolo delle schede porta alla fonte originale; il pulsante «Scheda» apre il testo operativo indipendente del sito. La data indicata è quella dell'articolo originale. Il workflow esistente importando Playbooks richiede la connessione Notion «Sito Brus» in sola lettura al nuovo database; non si modifica il token.

## Podcast

La quarta area dell'indice apre `/podcast/` (con la lingua quando prevista). La raccolta personale Ascolta è privata e distinta: nessun accesso API, iframe, prefetch, token o dato privato. Nessun collegamento al sito privato nella pagina pubblica. Il player integrato nella pagina usa un solo elemento audio e seleziona esclusivamente episodi pubblicati; se non ci sono episodi, presenta controlli disattivati senza sorgenti né link. Il catalogo pubblico si popola **solo dopo approvazione esplicita di Mattia per quello specifico episodio**: esportare esclusivamente il file MP3 finale autorizzato in `public/podcast/audio/<id>.mp3` e la rispettiva riga in `src/data/podcasts.json` (non scaricare automaticamente dal sito privato). Il repository è pubblico anche prima del merge: non committare file, metadati o bozze non approvati. Nessuna voce di esempio. `approved: true` e `releasedAt` documentano l'approvazione già ricevuta, non la sostituiscono.

Schema: identificativo slug stabile `id`, `title`, `sourceTitle`, `author`, `sourceUrl` HTTPS pubblico canonico senza parametri, `date` originale YYYY-MM-DD, `duration` in secondi interi, `summary`, `audioUrl` esattamente /podcast/audio/<id>.mp3, `approved: true`, `releasedAt` UTC ISO con secondi, e facoltativo `chapters` di oggetti {title,start} (secondi). La validazione rifiuta l'intero build se una voce è incompleta, non approvata, extra, con URL non ammesso oppure se i file MP3 non corrispondono al catalogo. Non includere campioni vocali, credenziali, indirizzi di storage privato né note interne. Verificare sempre diritti e finalità della pubblicazione prima di esportare. Per ritirare un episodio rimuovere riga e MP3; ciò non può revocare copie già scaricate.

## Timeline a rami delle notizie

Nelle pagine dei temi la linea sta al centro, con un ramo per famiglia (`News.astro`, `NewsTree.astro`, `src/lib/tree.ts`).

- **Famiglie:** in Zero Day vengono dai «Temi» di Notion (`families` in `notion.json`; la prima senza `match` è quella di ripiego); in Magi System sono i fornitori.
- **Etichette:** ogni etichetta ha la sua immagine a pixel in `themes.json` (scelta di Mattia). Un’etichetta nuova arriva con il suo disegno.
- **Rilasci:** una notizia il cui link porta a un rilascio (`isRelease` in `src/lib/sources.mjs`) mostra in alto a destra il numero di versione, senza parole (`releaseNumber`); senza numero, un piccolo rombo.
- **Rami:** ognuno nasce dal tronco nel giorno della sua prima notizia e sale fino a oggi. I giorni chiusi non hanno linea, tranne quelli sopra un giorno aperto.

## Messaggi

Il modulo invia a Formspree (indirizzo in `site.json`), che inoltra per email. Il piano gratuito accetta 50 invii al mese.
