# Battito cardiaco da smart band, orologio o fascia

_Dicembre 2026. Codice: `src/utils/heartRate.js`, integrazione in `src/App.jsx`._

## Stato (dicembre 2026)
- **Funzione facoltativa, spenta di default.** Si attiva da Impostazioni → Battito cardiaco → "Sensore cardio".
  Da spenta non compare nessun pulsante di collegamento nelle schermate di allenamento.
- **Prova reale con Xiaomi Smart Band 10 non riuscita**: la band non è comparsa nell'elenco dei dispositivi
  di Chrome, né con i filtri né con l'elenco completo. Non è stato accertato se la band stesse davvero
  trasmettendo ("Condividi FC") né verificato con uno scanner Bluetooth generico. Il resto è stato provato
  solo con un sensore simulato che emette il profilo standard.
- Resta utilizzabile con sensori che pubblicizzano il profilo Heart Rate, come le fasce toraciche.

## Come funziona
L'app è una web app: l'unico modo per ricevere dati in tempo reale è il **Web Bluetooth** del browser
(Chrome su Android e su computer; non disponibile su iPhone). Il sensore deve trasmettere il battito
con il profilo standard delle fasce cardio (servizio `heart_rate` 0x180D, caratteristica 0x2A37).

- **Xiaomi Smart Band 10** (app Mi Fitness): sulla band Impostazioni → "Condividi FC" (Share HR) → attiva.
  Fonte: FAQ ufficiale Xiaomi. Mi Fitness non serve per la trasmissione.
- Altri: Garmin, Polar, Coros, Huawei, Amazfit hanno una modalità "trasmetti frequenza cardiaca";
  le fasce toraciche Bluetooth funzionano sempre.
- Non è possibile leggere da una web app i dati già salvati (sonno, battito a riposo, passi): Health
  Connect e servizi simili sono accessibili solo da app native.

Il collegamento si avvia con un tocco ("Collega") da: Impostazioni, dettaglio del giorno, tapis roulant,
sessioni extra, oppure dal pulsante "Collega battito" durante l'allenamento. Il browser richiede di
scegliere il dispositivo a ogni apertura dell'app; se il collegamento cade l'app riprova da sola 5 volte.

## Ricerca del dispositivo
Il selettore di Chrome mostra i dispositivi che pubblicizzano il servizio cardio **oppure** il cui nome inizia
con un prefisso noto (Xiaomi, Mi Band, Amazfit, Garmin, Polar…): molte band non pubblicizzano il servizio e con
il solo filtro per servizio l'elenco restava vuoto. Se la band non compare c'è sempre "Mostra tutti i
dispositivi". Se si collega ma non arriva nessun valore entro 12 secondi, l'app lo dice ("collegata ma non
invia il battito"). In caso di errore viene mostrato il dettaglio tecnico, utile per la diagnosi.

Controlli se l'elenco resta vuoto: trasmissione attiva sulla band (schermata "Condividi FC" aperta), Bluetooth
e posizione del telefono accesi, permesso "Dispositivi nelle vicinanze" a Chrome.

## Cosa fa l'app con il battito
| Cosa | Come | Fonte |
|---|---|---|
| Zona in diretta | Percentuale del battito massimo, con i nomi di Mi Fitness: riscaldamento 50-60 %, brucia grassi 60-70 %, aerobica 70-80 %, anaerobica 80-90 %, massimale ≥ 90 % | Convenzione comune degli orologi |
| Battito massimo | 208 − 0,7 × età, sostituibile con il valore reale nelle impostazioni | Tanaka 2001 |
| Calorie in diretta (tutti gli allenamenti) | %riserva cardiaca ≈ %riserva di VO2; VO2max stimato senza test da età, indice di massa corporea, sesso e livello di attività; kcal/min = VO2 × kg / 200 | Swain 1997, Jackson 1990 |
| Carico della seduta | TRIMP di Banister: minuti × intensità pesata esponenzialmente | Banister 1991 |
| Sicurezza | Avviso "rallenta" dopo 20 secondi consecutivi sopra il 90 % della riserva cardiaca (non nel programma a intervalli intensi), al massimo ogni 3 minuti | — |

Con il battito collegato le calorie seguono lo sforzo reale secondo per secondo, anche sul tapis roulant
(l'app non conosce la velocità effettiva del nastro, solo quella del piano); senza battito restano la stima
da velocità e pendenza (tapis) o a tabella (corpo libero ed extra). Nelle impostazioni c'è la tabella "Le tue
zone" con gli intervalli in bpm.

## Limiti dichiarati
- **"Brucia grassi" non significa dimagrire di più**: in quella zona il corpo usa in proporzione più grassi,
  ma per il peso contano le calorie totali.
- **Nessuna misura è "esatta"**: il consumo dal battito, senza una misura reale del VO2max, ha un errore
  tipico del 15-25 %. Il sensore ottico al polso è affidabile a sforzo costante, meno quando il polso si piega
  o è in appoggio (push-up, plank). Negli esercizi di forza il battito sovrastima il consumo.
- I risultati dipendono dal **battito a riposo** inserito nelle impostazioni (predefinito 65).
- Segnalazioni su band Xiaomi precedenti (7 e 8) parlano di collegamento riuscito ma dati non ricevuti da
  app di terze parti: per la Smart Band 10 Xiaomi dichiara il protocollo standard, ma va verificato.
- Non ancora fatto: minuti vigorosi contati doppi nella settimana, recupero del battito a fine sforzo.
- **Verificato solo con un sensore simulato** che emette il profilo standard: va provato con la band reale.
