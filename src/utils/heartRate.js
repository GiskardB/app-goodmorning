// Battito cardiaco in tempo reale da smart band, orologio o fascia toracica via Web Bluetooth.
// Usa il profilo standard "Heart Rate" (servizio 0x180D, caratteristica 0x2A37), lo stesso delle
// fasce cardio: lo trasmettono ad esempio Xiaomi Smart Band (Impostazioni → Condividi FC), Garmin,
// Polar, Coros, Huawei, Amazfit. Funziona su Chrome per Android e desktop; non su iPhone.
//
// Calcoli (tutti stime, non misure):
//  - zone: percentuale del battito massimo, con i nomi usati anche da Mi Fitness e dagli orologi
//    (riscaldamento 50-60 %, brucia grassi 60-70 %, aerobica 70-80 %, anaerobica 80-90 %, massimale ≥ 90 %);
//  - calorie: %riserva cardiaca ≈ %riserva di VO2 (Swain 1997); VO2max stimato senza test da età,
//    indice di massa corporea, sesso e livello di attività (Jackson 1990), oppure da battito
//    massimo / a riposo (Uth 2004) se mancano altezza o età. kcal/min = VO2 (ml/kg/min) × kg / 200;
//  - carico della seduta: TRIMP di Banister (minuti × intensità pesata esponenzialmente).

const HR_SERVICE = 'heart_rate';
const HR_CHARACTERISTIC = 'heart_rate_measurement';
const STALE_MS = 6000;          // oltre questo tempo senza dati il valore non è più attendibile
const MAX_RECONNECTS = 5;
const NO_DATA_MS = 12000;       // collegato ma senza battito: la trasmissione non è attiva sul dispositivo
// Molte band non pubblicizzano il servizio cardio: le cerchiamo anche per nome.
const NAME_PREFIXES = ['Xiaomi', 'Mi Smart Band', 'Mi Band', 'Redmi', 'Band', 'Amazfit', 'Zepp', 'HUAWEI', 'HONOR', 'Polar', 'Garmin',
  'Forerunner', 'fenix', 'Venu', 'vivo', 'COROS', 'Suunto', 'Galaxy', 'Wahoo', 'TICKR', 'HRM', 'H10', 'H9', 'OH1', 'Verity', 'Decathlon',
  'Kalenji', 'OPPO', 'OnePlus', 'realme', 'Fitbit', 'Charge', 'Pixel', 'Heart', 'HR'];

export const isHeartRateSupported = () => typeof navigator !== 'undefined' && !!navigator.bluetooth;

/** Decodifica una notifica Heart Rate Measurement (0x2A37). */
export function parseHeartRate(view) {
  const flags = view.getUint8(0);
  const wide = flags & 0x01;
  const bpm = wide ? view.getUint16(1, true) : view.getUint8(1);
  let offset = wide ? 3 : 2;
  const contactSupported = (flags & 0x04) !== 0;
  const contact = contactSupported ? (flags & 0x02) !== 0 : null;
  if (flags & 0x08) offset += 2; // energia spesa, non usata
  const rr = [];
  if (flags & 0x10) for (; offset + 1 < view.byteLength; offset += 2) rr.push(view.getUint16(offset, true) / 1024);
  return { bpm, contact, rr };
}

class HeartRateMonitor {
  constructor() {
    this.status = isHeartRateSupported() ? 'idle' : 'unsupported'; // idle | connecting | connected | reconnecting | error | unsupported
    this.bpm = null;
    this.lastAt = 0;
    this.deviceName = null;
    this.error = null;
    this.detail = null;       // dettaglio tecnico dell'ultimo errore, utile per la diagnosi
    this.noData = false;      // collegato, ma nessun battito ricevuto
    this.noDataTimer = null;
    this.device = null;
    this.characteristic = null;
    this.listeners = new Set();
    this.wantConnected = false;
    this.onValue = (event) => {
      const { bpm } = parseHeartRate(event.target.value);
      if (bpm > 25 && bpm < 240) {
        this.bpm = bpm;
        this.lastAt = Date.now();
        this.noData = false;
        this.emit();
      }
    };
    this.onDisconnected = () => { if (this.wantConnected) this.reconnect(); else this.set('idle'); };
  }

  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { for (const fn of this.listeners) fn(this.snapshot()); }
  snapshot() { return { status: this.status, bpm: this.fresh() ? this.bpm : null, deviceName: this.deviceName, error: this.error, detail: this.detail, noData: this.noData }; }
  set(status, error = null) {
    this.status = status; this.error = error;
    clearTimeout(this.noDataTimer);
    if (status !== 'connected') { this.bpm = null; this.noData = false; }
    else {
      // se entro qualche secondo non arriva nessun valore, il dispositivo non sta trasmettendo il battito
      this.noDataTimer = setTimeout(() => { if (this.status === 'connected' && !this.fresh()) { this.noData = true; this.emit(); } }, NO_DATA_MS);
    }
    this.emit();
  }
  /** true se l'ultimo valore è recente */
  fresh() { return this.bpm != null && Date.now() - this.lastAt < STALE_MS; }

  async open() {
    const server = await this.device.gatt.connect();
    const service = await server.getPrimaryService(HR_SERVICE);
    this.characteristic = await service.getCharacteristic(HR_CHARACTERISTIC);
    this.characteristic.addEventListener('characteristicvaluechanged', this.onValue);
    await this.characteristic.startNotifications();
  }

  /** Va chiamata da un tocco dell'utente. `showAll` elenca tutti i dispositivi vicini (se la band non compare). */
  async connect({ showAll = false } = {}) {
    if (!isHeartRateSupported()) { this.set('unsupported'); return false; }
    try {
      this.set('connecting');
      this.detail = null;
      const device = await navigator.bluetooth.requestDevice(showAll
        ? { acceptAllDevices: true, optionalServices: [HR_SERVICE] }
        : { filters: [{ services: [HR_SERVICE] }, ...NAME_PREFIXES.map(namePrefix => ({ namePrefix }))], optionalServices: [HR_SERVICE] });
      if (this.device && this.device !== device) this.release();
      this.device = device;
      this.deviceName = device.name || 'Sensore cardio';
      device.addEventListener('gattserverdisconnected', this.onDisconnected);
      this.wantConnected = true;
      await this.open();
      this.set('connected');
      return true;
    } catch (e) {
      // l'utente ha chiuso l'elenco dei dispositivi: non è un errore
      if (e?.name === 'NotFoundError') { this.set(this.device?.gatt?.connected ? 'connected' : 'idle'); return false; }
      this.wantConnected = false;
      this.detail = `${e?.name || 'Errore'}: ${(e?.message || '').slice(0, 140)}`;
      const noService = /heart_rate|No Services|not found|0000180d/i.test(e?.message || '');
      try { if (this.device?.gatt?.connected) this.device.gatt.disconnect(); } catch { /* ignora */ }
      this.set('error', noService
        ? 'Il dispositivo si collega ma non espone il battito. Attiva la condivisione della frequenza cardiaca sulla band e riprova.'
        : e?.name === 'SecurityError' || e?.name === 'NotAllowedError'
          ? 'Chrome non ha il permesso di usare il Bluetooth. Controlla i permessi dell’app e riprova.'
          : 'Collegamento non riuscito. Tieni la band vicina, con la condivisione del battito attiva, e riprova.');
      return false;
    }
  }

  async reconnect() {
    this.set('reconnecting');
    for (let attempt = 1; attempt <= MAX_RECONNECTS && this.wantConnected; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 1500 * attempt));
      if (!this.wantConnected) return;
      try { await this.open(); this.set('connected'); return; } catch { /* riprova */ }
    }
    if (this.wantConnected) { this.wantConnected = false; this.set('error', 'Collegamento perso. Tocca per ricollegare.'); }
  }

  release() {
    try { this.characteristic?.removeEventListener('characteristicvaluechanged', this.onValue); } catch { /* ignora */ }
    try { this.device?.removeEventListener('gattserverdisconnected', this.onDisconnected); } catch { /* ignora */ }
    try { if (this.device?.gatt?.connected) this.device.gatt.disconnect(); } catch { /* ignora */ }
    this.characteristic = null;
  }

  disconnect() {
    this.wantConnected = false;
    this.detail = null;
    this.release();
    this.device = null;
    this.deviceName = null;
    this.set(isHeartRateSupported() ? 'idle' : 'unsupported');
  }
}

export const heartRateMonitor = new HeartRateMonitor();

// ===== Calcoli =====
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export const ageFromBirthDate = (birthDate, now = new Date()) => {
  if (!birthDate) return null;
  const b = new Date(birthDate);
  if (Number.isNaN(b.getTime())) return null;
  let age = now.getFullYear() - b.getFullYear();
  if (now.getMonth() < b.getMonth() || (now.getMonth() === b.getMonth() && now.getDate() < b.getDate())) age--;
  return age > 5 && age < 110 ? age : null;
};

/** Battito massimo stimato dall'età (Tanaka 2001: 208 − 0,7 × età). */
export const estimateHrMax = (age) => Math.round(208 - 0.7 * (age || 40));

export const DEFAULT_HR_REST = 65;

const ACTIVITY_RATING = { beginner: 2, intermediate: 4, advanced: 6 }; // scala PA-R 0-7 del modello di Jackson

/** Parametri personali: battito a riposo e massimo (inseriti o stimati), peso, sesso, VO2max stimato. */
export const hrProfile = ({ birthDate, weight, height, gender, experience, hrRest, hrMax } = {}) => {
  const age = ageFromBirthDate(birthDate);
  const max = hrMax > 100 ? hrMax : estimateHrMax(age);
  const rest = clamp(hrRest > 30 ? hrRest : DEFAULT_HR_REST, 35, max - 30);
  const kg = weight > 0 ? weight : 70;
  const female = gender === 'female';
  // VO2max senza test da sforzo (Jackson 1990, versione con BMI); in mancanza di dati, Uth 2004
  const bmi = height > 100 ? kg / ((height / 100) ** 2) : null;
  const vo2max = age && bmi
    ? clamp(56.363 + 1.921 * (ACTIVITY_RATING[experience] ?? 2) - 0.381 * age - 0.754 * bmi + (female ? 0 : 10.987), 18, 62)
    : clamp(15.3 * (max / rest), 22, 55);
  return { age, rest, max, maxEstimated: !(hrMax > 100), weight: kg, female, vo2max };
};

/** Frazione della riserva cardiaca (0 = riposo, 1 = massimo). */
export const hrReserve = (bpm, p) => clamp((bpm - p.rest) / (p.max - p.rest), 0, 1.05);

// Zone come percentuale del battito massimo: gli stessi nomi e soglie di Mi Fitness e della maggior parte degli orologi.
// "Brucia grassi" indica che lì il corpo usa in proporzione più grassi come carburante, non che si dimagrisca di più:
// per il peso contano le calorie totali.
export const HR_ZONES = [
  { id: 0, label: 'Molto leggera', short: 'Molto leggera', min: 0, color: '#CFC6B8' },
  { id: 1, label: 'Riscaldamento', short: 'Riscaldamento', min: 0.5, color: '#D9C39A' },
  { id: 2, label: 'Brucia grassi', short: 'Brucia grassi', min: 0.6, color: '#DBA94A' },
  { id: 3, label: 'Aerobica', short: 'Aerobica', min: 0.7, color: '#CF8A45' },
  { id: 4, label: 'Anaerobica', short: 'Anaerobica', min: 0.8, color: '#C46A43' },
  { id: 5, label: 'Massimale', short: 'Massimale', min: 0.9, color: '#8E3B24' },
];
export const hrZone = (bpm, p) => {
  const f = bpm / p.max;
  return [...HR_ZONES].reverse().find(z => f >= z.min) || HR_ZONES[0];
};
/** Intervalli in bpm di ogni zona per questo profilo, es. { label: 'Brucia grassi', from: 106, to: 122 }. */
export const hrZoneRanges = (p) => HR_ZONES.slice(1).map((z, i, list) => ({
  ...z,
  from: Math.round(z.min * p.max),
  to: list[i + 1] ? Math.round(list[i + 1].min * p.max) - 1 : p.max,
}));

export const hrKcalPerSecond = (bpm, p) => {
  const f = clamp(hrReserve(bpm, p), 0, 1);
  const vo2 = 3.5 + f * (p.vo2max - 3.5);
  return (vo2 * p.weight) / 200 / 60;
};

const trimpPerSecond = (bpm, p) => {
  const f = clamp(hrReserve(bpm, p), 0, 1);
  return (f * (p.female ? 0.86 * Math.exp(1.67 * f) : 0.64 * Math.exp(1.92 * f))) / 60;
};

export const loadLabel = (load) => (load < 20 ? 'leggero' : load < 50 ? 'moderato' : load < 90 ? 'impegnativo' : 'molto impegnativo');

/** Accumula un campione al secondo durante una seduta e ne restituisce il riepilogo. */
export function createHrAccumulator(profile) {
  let seconds = 0, sum = 0, max = 0, kcal = 0, load = 0;
  const zoneSeconds = HR_ZONES.map(() => 0);
  return {
    add(bpm) {
      seconds += 1; sum += bpm; if (bpm > max) max = bpm;
      zoneSeconds[hrZone(bpm, profile).id] += 1;
      kcal += hrKcalPerSecond(bpm, profile);
      load += trimpPerSecond(bpm, profile);
    },
    get seconds() { return seconds; },
    get kcal() { return kcal; },
    summary() {
      if (seconds < 30) return null; // troppo pochi dati per dire qualcosa
      return { seconds, avg: Math.round(sum / seconds), max, kcal: Math.round(kcal), load: Math.round(load), zoneSeconds: [...zoneSeconds] };
    },
  };
}

/** true se i dati di battito coprono abbastanza della seduta da sostituire la stima a tabella. */
export const hrCovers = (summary, elapsedSeconds) => Boolean(summary) && summary.seconds >= Math.max(60, elapsedSeconds * 0.6);
