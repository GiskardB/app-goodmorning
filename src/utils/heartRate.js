// Battito cardiaco in tempo reale da smart band, orologio o fascia toracica via Web Bluetooth.
// Usa il profilo standard "Heart Rate" (servizio 0x180D, caratteristica 0x2A37), lo stesso delle
// fasce cardio: lo trasmettono ad esempio Xiaomi Smart Band (Impostazioni → Condividi FC), Garmin,
// Polar, Coros, Huawei, Amazfit. Funziona su Chrome per Android e desktop; non su iPhone.
//
// Calcoli (tutti stime, non misure):
//  - intensità: frazione della riserva cardiaca (Karvonen), con le soglie ACSM
//    leggera < 40 %, moderata 40-59 %, vigorosa 60-89 %, massimale ≥ 90 %;
//  - calorie: %riserva cardiaca ≈ %riserva di VO2 (Swain 1997), con VO2max stimato da
//    battito massimo / battito a riposo (Uth 2004). kcal/min = VO2 (ml/kg/min) × kg / 200;
//  - carico della seduta: TRIMP di Banister (minuti × intensità pesata esponenzialmente).

const HR_SERVICE = 'heart_rate';
const HR_CHARACTERISTIC = 'heart_rate_measurement';
const STALE_MS = 6000;          // oltre questo tempo senza dati il valore non è più attendibile
const MAX_RECONNECTS = 5;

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
    this.device = null;
    this.characteristic = null;
    this.listeners = new Set();
    this.wantConnected = false;
    this.onValue = (event) => {
      const { bpm } = parseHeartRate(event.target.value);
      if (bpm > 25 && bpm < 240) {
        this.bpm = bpm;
        this.lastAt = Date.now();
        this.emit();
      }
    };
    this.onDisconnected = () => { if (this.wantConnected) this.reconnect(); else this.set('idle'); };
  }

  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { for (const fn of this.listeners) fn(this.snapshot()); }
  snapshot() { return { status: this.status, bpm: this.fresh() ? this.bpm : null, deviceName: this.deviceName, error: this.error }; }
  set(status, error = null) { this.status = status; this.error = error; if (status !== 'connected') this.bpm = null; this.emit(); }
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
      const device = await navigator.bluetooth.requestDevice(showAll
        ? { acceptAllDevices: true, optionalServices: [HR_SERVICE] }
        : { filters: [{ services: [HR_SERVICE] }] });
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
      this.set('error', /heart_rate|No Services|not found/i.test(e?.message || '')
        ? 'Il dispositivo non trasmette il battito. Attiva la condivisione della frequenza cardiaca sulla band.'
        : 'Collegamento non riuscito. Controlla che il Bluetooth sia acceso e riprova.');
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

/** Parametri personali: battito a riposo e massimo (inseriti o stimati), peso, sesso. */
export const hrProfile = ({ birthDate, weight, gender, hrRest, hrMax } = {}) => {
  const age = ageFromBirthDate(birthDate);
  const max = hrMax > 100 ? hrMax : estimateHrMax(age);
  const rest = clamp(hrRest > 30 ? hrRest : DEFAULT_HR_REST, 35, max - 30);
  return { age, rest, max, maxEstimated: !(hrMax > 100), weight: weight > 0 ? weight : 70, female: gender === 'female' };
};

/** Frazione della riserva cardiaca (0 = riposo, 1 = massimo). */
export const hrReserve = (bpm, p) => clamp((bpm - p.rest) / (p.max - p.rest), 0, 1.05);

export const HR_ZONES = [
  { id: 1, label: 'Leggera', min: 0, color: '#B9AC98' },
  { id: 2, label: 'Moderata', min: 0.4, color: '#DBA94A' },
  { id: 3, label: 'Vigorosa', min: 0.6, color: '#C46A43' },
  { id: 4, label: 'Massimale', min: 0.9, color: '#8E3B24' },
];
export const hrZone = (bpm, p) => {
  const f = hrReserve(bpm, p);
  return [...HR_ZONES].reverse().find(z => f >= z.min) || HR_ZONES[0];
};

/** VO2max stimato (Uth 2004), limitato a valori plausibili. */
export const estimateVo2max = (p) => clamp(15.3 * (p.max / p.rest), 22, 62);

export const hrKcalPerSecond = (bpm, p) => {
  const f = clamp(hrReserve(bpm, p), 0, 1);
  const vo2 = 3.5 + f * (estimateVo2max(p) - 3.5);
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
  const zoneSeconds = [0, 0, 0, 0];
  return {
    add(bpm) {
      seconds += 1; sum += bpm; if (bpm > max) max = bpm;
      zoneSeconds[hrZone(bpm, profile).id - 1] += 1;
      kcal += hrKcalPerSecond(bpm, profile);
      load += trimpPerSecond(bpm, profile);
    },
    get seconds() { return seconds; },
    summary() {
      if (seconds < 30) return null; // troppo pochi dati per dire qualcosa
      return { seconds, avg: Math.round(sum / seconds), max, kcal: Math.round(kcal), load: Math.round(load), zoneSeconds: [...zoneSeconds] };
    },
  };
}

/** true se i dati di battito coprono abbastanza della seduta da sostituire la stima a tabella. */
export const hrCovers = (summary, elapsedSeconds) => Boolean(summary) && summary.seconds >= Math.max(60, elapsedSeconds * 0.6);
