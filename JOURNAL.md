# Journal — p1-10841.github.io

Registro append-only delle decisioni di questo repository: le voci non si riscrivono né si cancellano. Le modifiche sostanziali (scope, architettura, capability, processo) richiedono una voce nello stesso commit.

## 2026-10-25 — Journal aperto

Journal aperto il 2026-10-25 (agent-setup#522): da qui le decisioni del repo si registrano in questo file, una voce datata per decisione, aggiunta in fondo.

## 2026-12-24 — Sito rifatto da zero e spostato su GitHub Pages

Il sito racconta un agentic engineer, in una pagina sola con timeline, tema chiaro e scuro, sei lingue e otto dialetti. Escono Tailwind, i componenti e i progetti del sito precedente; entrano CSS semplice, testi in `src/i18n` e fatti in `src/data/site.json`. La pubblicazione passa da Vercel a GitHub Pages, con un workflow che pubblica a ogni push su `main`.

Il repository riparte da qui con una storia nuova: contiene solo il sito attuale.

## 2026-12-24 — Notizie di sicurezza da Notion

GitHub Actions interroga ogni ora il database Notion con una chiave di sola lettura. Il sito pubblica nella sezione Cyber news tutte le voci, tranne quelle con la spunta «Non pubblicare», dopo aver filtrato il testo e copiato le immagini.

Le notizie restano fuori da git. Mettere la spunta le ritira alla ricostruzione successiva. Se Notion non risponde, resta online l'ultima versione pubblicata.

## 2026-12-24 — Approfondimenti e notizie «Falle e toppe»

L'indice ha due rami, Mattia e Approfondimenti, in una cornice comune. Nella pagina principale la timeline termina a Studi. Approfondimenti raccoglie le pagine delle notizie per tema e la pagina Guide e tutorial.

«Falle e toppe» mostra le notizie dell'ultimo giorno disponibile con titolo e riassunto lungo la timeline. Ogni giorno precedente si apre dalla propria riga. La ricerca tollera errori di battitura, non usa nuove dipendenze e carica al bisogno un indice del testo già pubblico.

Gli indirizzi delle singole notizie restano `/posts/cyber-news/<id>/`. Il vecchio indirizzo della raccolta rimanda a `/it/news/cybersecurity/`.

## 2026-12-26 — Newsletter e barra in basso

Le copertine di Cybersecurity e Magi System non hanno più il titolo sovrapposto né la sfumatura; hanno un leggero disturbo dell'immagine e una descrizione sotto. Occupano tutta la larghezza: la linea al centro comincia sotto la ricerca (scelta di Mattia). «Magi System» perde «aka Big 3». La timeline è larga due terzi di prima. Nella barra, lingua, CV e messaggio sono icone; accanto ai comandi compare, piccolo, il tasto Neovim, solo su schermo largo e con i tasti accesi.

La newsletter di sicurezza si chiama «Zero Day» (prima «Falle e toppe»); l'indirizzo resta `/news/cybersecurity/`.

## 2026-12-26 — Timeline a rami nelle notizie, numero di versione sui rilasci

Le notizie stanno ai due lati di una linea al centro, divisa in un ramo per famiglia (scelta di Mattia a voce, mock-up «E · Rami»). I rami nascono nel passato e salgono fino a oggi; aprendo un giorno precedente la linea continua.

Le notizie il cui link porta a una release, a note di rilascio o a un changelog mostrano in alto a destra il numero di versione preso dal tag dell'indirizzo, o un rombo se manca, senza la parola «Rilascio»: non sono notizie vere e proprie.

Quando il pesce palla attraversa la linea di una notizia parte un impulso fino alla carta, che ha una piccola distorsione nel riquadro e nel titolo.

Pulsanti, barre del menu e altri comandi hanno piccoli glitch di natura diversa, a intervalli irregolari.

Nella riga di comando ci sono anche `:home`, `:news`, `:cyber`, `:magi`, `:theme` e `:lang` (o `:l`).

Sotto ogni notizia una freccia apre nella carta il testo completo del database, al posto del link «Scheda»; il titolo porta alla fonte.

Il menu ha tre rami: Portfolio, Newsletters e Playbooks (prima «Guide e tutorial»). L’etichetta «News» non c’è più.

La descrizione delle newsletter si scrive da sola, come il testo di «Chi sono».
In Magi System i loghi dei tre fornitori stanno nella descrizione, davanti al nome; la riga sotto la data non c’è più.

La ricerca nelle notizie è una barra sola, con una lente a pixel e il suggerimento al suo interno.
Al posto della freccia, una linguetta viola nell’angolo della carta apre la notizia.

Aprendo una notizia, la carta si allarga fino all’altro lato della linea.
La ricerca ha un tasto filtro: si scelgono categorie, date e fonti da vedere, anche senza scrivere parole.

## 2026-12-27 — Menu a tre rami, notizie che si aprono, filtri nella ricerca

Il menu passa a tre rami: Portfolio, Newsletters e Playbooks (prima «Guide e tutorial»; l'indirizzo `/guides/` resta). Ogni notizia ha una linguetta viola che apre il testo intero nella carta, mentre il titolo resta il collegamento alla fonte: per questo il testo entra anche in `index.json`. La ricerca ha una barra sola e un filtro per categoria, data e fonte; un filtro senza risultati mostra solo il messaggio. In Magi System i loghi stanno davanti al nome del fornitore e l'icona OpenAI è nuova. Un filtro mostra al massimo 30 notizie. Unito con la PR 32.
