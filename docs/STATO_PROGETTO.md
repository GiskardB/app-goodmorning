# Stato del progetto Rise — checkpoint

_Aggiornato: 2026-10-22_

## Cos'è
PWA React/Vite "Rise – 28 Giorni Calisthenics": allenamenti giornalieri a corpo libero
in 3 fasi da 28 giorni, con check-in pre-allenamento (readiness), adattamento
automatico dell'intensità, 7 programmi tapis roulant, libreria esercizi (157 voci con GIF), sessioni extra (cardio a corpo libero, pause attive, respiro).

- **Live**: https://giskardb.github.io/app-goodmorning/ (deploy automatico da `main` via GitHub Pages)
- **Branch di lavoro**: solo `main`. Il vecchio `claude/exercise-db-review-weights-ul3y2k` è stato
  eliminato in locale; quello remoto va rimosso a mano da GitHub (il proxy blocca il delete).
- **Dati**: `public/exercises.json` (registro), `public/workouts-phase{1,2,3}.json` (piani),
  `public/workout_treadmill.json`, `public/warmup_cooldown.json`.
  Le fasi si auto-rilevano: basta aggiungere `workouts-phaseN.json`.

## Fatto finora (ordine cronologico)
1. Revisione delle 208 GIF vs registro; campo `difficulty` 1–5; correzioni descrizioni/muscoli.
2. Difficoltà in UI (libreria + allenamento). Adattamento del workout al readiness score e alle
   zone indolenzite (DOMS), con anteprima delle sostituzioni.
3. Riprogettazione fasi 1–2 (split tematico e progressione). Rinomina app → "Rise".
4. Disclaimer medico (Informazioni + consenso obbligatorio in onboarding).
5. Identità visiva calda: palette **terracotta/ocra soft** (`--primary #C46A43`), niente emoji/stock,
   hero tipografiche, ombre ambient, sunburst SVG, texture, illustrazione sunrise (Stitch) in
   header home e card allenamento. Integrazione Stitch (mockup + design system).
6. **Calorie tapis roulant** corrette (formula ACSM: peso × velocità × pendenza).
7. **Fase 3**: 28 giorni ricostruiti da screenshot + 6 esercizi nuovi (GIF placeholder:
   `squat_kickback, squat_heel_raise, box_jump_4point, glute_bridge_abduction, plank_commando, plank_jack`).
8. **Tapis roulant**: le sessioni chiuse a metà vengono salvate come "parziale"; tracciamento
   della distanza (km) live e in cronologia.
9. **Play Store (prep)**: icona brandizzata "Rise", manifest allineato (colori, `id`),
   `twa/assetlinks.json` + `twa/README.md` con la procedura TWA/Bubblewrap.

## Aperto / prossimi passi
- Play Store: creare repo `giskardb.github.io` con `.well-known/assetlinks.json` (serve il
  fingerprint SHA-256 da Bubblewrap/Play Console); account Play Console; AAB.
- GIF reali per i 6 esercizi placeholder della Fase 3.
10. **Rise 2.0 (ridisegno piani)**: studio su letteratura + audit → 3 fasi riscritte con
   settimana "3 forza + 3 leggeri + 1 recupero", 5 pattern fissi × 2 giri, tirata in ogni seduta,
   scalette a gradini, scarico + test in settimana 4, sedute sempre ≤ 15 min. 12 esercizi nuovi
   con GIF generate (`assets/rise2/`), generatori in `scripts/`. Dettagli: `docs/PIANO_RISE2.md`.
   Giorni leggeri/recupero senza check-in né warm-up/cool-down; warm-up scelto dal tema del giorno.
11. **Test di fase con ripetizioni**, **streak settimanale** (2 sedute di forza su 3 = settimana valida), **minimo vitale** (~8 min).
12. **Catalogo consolidato**: 71 voci doppie unite (226 → 152), riscaldamenti/defaticamenti rimappati.
13. **Tapis roulant 2.0**: 7 programmi (camminata→corsa, camminata attiva, dimagrimento, 5 km, intervalli,
   recupero attivo, salita) con sedute A/B/C per settimana, pendenza, legenda con sensazioni e consigli
   anti-abbandono. Generatore `scripts/build-treadmill.mjs`, metodo in `docs/PIANO_TREADMILL.md`.
   Domanda "il tapis ha la pendenza?": senza pendenza i tratti in salita diventano tratti più veloci
   in piano e "Camminata in salita" non è selezionabile.
14. **Coach motivazionale** (`src/utils/coach.js`): frasi brevi nei momenti chiave (avvio del blocco
   principale, esercizio più difficile, ultimi 10 s delle tenute, riposo a metà, ultimo esercizio,
   chiusura; sul tapis: metà dei tratti lunghi, ultimo minuto di corsa, traguardi 5/10/15/20/30 min).
   Massimo una frase ogni 2 min e 6 per seduta, nessuna ripetizione; tono morbido con check-in basso,
   solo frase finale nel minimo vitale, silenzio nei giorni leggeri/recupero. Interruttore in
   Impostazioni → Audio ("Coach motivazionale"); letto dalla voce se attiva.
15. **Tapis roulant a livelli**: le "settimane" dei programmi sono presentate come **Livelli** (i campi
   dati restano `week`/`totalWeeks`), perché si scelgono per tempo e intensità e non per calendario.
   Ogni livello e ogni seduta mostra durata e **indicatore di intensità** a 5 tacche (Leggera →
   Intensa), calcolato dal MET medio corretto verso il picco. Lo storico "Le tue sessioni" è un
   elenco unico dalla più recente, con totali, etichetta "Livello N · seduta" e "Mostra tutte".
16. **Revisione scientifica dei livelli tapis**: progressione della corsa mai oltre +30 %, camminata
   continua mai oltre 6 km/h (intensità con la pendenza), dimagrimento entro 45′ a seduta, resistenza
   con lunga fino a 40′ e ripetute da 3′, riga "Perché" su ogni seduta, calorie coerenti con l'intensità.
   Regole verificate dal generatore. Corretti il selettore programmi (ora scorre) e gli interruttori
   delle impostazioni (stessa dimensione anche con testo su due righe).
17. **Tapis: sessioni interrotte sempre registrate**. Il tasto X e il tasto indietro del telefono aprono
   "Vuoi fermarti qui?" (timer in pausa) e "Termina e salva" registra la sessione come parziale. Durante
   l'allenamento un checkpoint (`treadmillInProgress`) viene scritto ogni 5 s e quando l'app va in
   background: se l'app viene chiusa, al riavvio la sessione è recuperata nello storico (una volta sola,
   grazie a `startedAt`). Un avviso conferma l'esito: completata, salvata, recuperata o non registrata
   (sotto i 30 s). Il tasto indietro ora apre la conferma anche negli allenamenti a corpo libero.
18. **Valutazione complessiva e sessioni extra** (`docs/VALUTAZIONE_APP.md`): nuovo allenamento "Cardio a
   corpo libero" a basso impatto (3 livelli), "Pause attive" (4 sessioni da 3-4 min), "Respiro e
   rilassamento" con respiro guidato; card "La tua settimana" con minuti di cardio a obiettivo graduale
   (30 → 150), giorni di forza e giorni attivi; equilibrio nei giorni leggeri; indicazione di sforzo nei
   giorni di forza; statistiche del piano ripulite da tapis ed extra. Catalogo a 157 esercizi.
   Generatore `scripts/build-extras.mjs` → `public/extra_sessions.json`.
19. **Battito cardiaco in tempo reale** via Web Bluetooth (`src/utils/heartRate.js`, `docs/BATTITO_CARDIACO.md`):
   collegamento a smart band, orologi e fasce con profilo Heart Rate standard (Xiaomi Smart Band 10:
   Impostazioni → Condividi FC). Battito e zona in diretta in tutti gli allenamenti, riepilogo a fine
   seduta (media, massimo, carico, zone), calorie dal battito per corpo libero ed extra, avviso di
   sicurezza vicino al massimo, ricollegamento automatico. Verificato con sensore simulato.
   Aggiornamento: nella prova reale la Xiaomi Smart Band 10 non è comparsa nella ricerca Bluetooth. La
   funzione è ora facoltativa e spenta di default (Impostazioni → Sensore cardio); calorie dal battito e
   zone con nome (brucia grassi, aerobica…) restano disponibili per chi collega un sensore compatibile.
