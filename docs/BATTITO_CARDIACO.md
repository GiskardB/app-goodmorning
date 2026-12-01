# Battito cardiaco da smart band, orologio o fascia

_Dicembre 2026. Codice: `src/utils/heartRate.js`, integrazione in `src/App.jsx`._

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

## Cosa fa l'app con il battito
| Cosa | Come | Fonte |
|---|---|---|
| Zona in diretta | Frazione della riserva cardiaca (Karvonen): leggera < 40 %, moderata 40-59 %, vigorosa 60-89 %, massimale ≥ 90 % | ACSM |
| Battito massimo | 208 − 0,7 × età, sostituibile con il valore reale nelle impostazioni | Tanaka 2001 |
| Calorie (corpo libero ed extra) | %riserva cardiaca ≈ %riserva di VO2; VO2max stimato da massimo/riposo; kcal/min = VO2 × kg / 200 | Swain 1997, Uth 2004 |
| Carico della seduta | TRIMP di Banister: minuti × intensità pesata esponenzialmente | Banister 1991 |
| Sicurezza | Avviso "rallenta" dopo 20 secondi consecutivi sopra il 90 % della riserva (non nel programma a intervalli intensi), al massimo ogni 3 minuti | — |

Il riepilogo (media, massimo, carico, tempo nelle zone) compare a fine seduta e viene salvato con la
sessione (`hr` nei record di storico, tapis roulant ed extra). Le calorie dal battito sostituiscono la
stima a tabella solo se il sensore ha coperto almeno il 60 % della seduta.

## Scelte e limiti dichiarati
- **Tapis roulant: le calorie restano calcolate da velocità e pendenza.** Con velocità nota le equazioni
  metaboliche sbagliano meno della stima dal battito, che senza una misura reale del VO2max ha un errore
  tipico del 15-25 %. Il battito sul tapis serve per zone, carico e avviso di sicurezza.
- **Nessuna misura è "esatta"**: il sensore ottico al polso è affidabile a sforzo costante, meno negli
  esercizi in cui il polso si piega o è in appoggio (push-up, plank). Negli esercizi di forza il battito
  sovrastima il consumo.
- I risultati dipendono dal **battito a riposo** inserito nelle impostazioni (predefinito 65).
- Non ancora fatto: minuti vigorosi contati doppi nella settimana, recupero del battito a fine sforzo,
  uso del battito per proporre lo sforzo percepito.
- **Verificato solo con un sensore simulato** che emette il profilo standard: va provato con la band reale.
