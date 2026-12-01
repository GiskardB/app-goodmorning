import { useState, useEffect, useCallback, useRef } from 'react';

// Build info
const APP_VERSION = '1.0.0';
const BUILD_DATE = new Date().toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
import {
  initDB,
  getCompletedDays,
  markDayCompleted,
  getCurrentDay,
  setCurrentDay,
  addWorkoutHistory,
  getWorkoutHistory,
  isOnboardingCompleted,
  getUserProfile,
  getTrainingStats,
  getSetting,
  setSetting,
  getGlobalSetting,
  setGlobalSetting,
  getCurrentPhase,
  setCurrentPhase,
  getCompletedPhases,
  markPhaseCompleted,
  getCompletedDaysForPhase,
  saveSession,
  saveTreadmillSession,
  getTreadmillSessions,
  saveExtraSession,
  getExtraSessions
} from './db';
import audioManager from './audio/AudioManager';
import { TrainingProvider, useTraining } from './context/TrainingContext';
import OnboardingWizard from './components/onboarding/OnboardingWizard';
import PreWorkoutAssessment from './components/assessment/PreWorkoutAssessment';
import PostWorkoutFeedback from './components/assessment/PostWorkoutFeedback';
import ProfileScreen from './components/profile/ProfileScreen';
import { adaptWorkoutToReadiness } from './utils/workoutAdaptation';
import { getReadinessLevel } from './utils/calculations';
import { createCoach, runMilestone, isHoldExercise, COACH_SHOW_SECONDS } from './utils/coach';
import { heartRateMonitor, hrProfile, hrZone, hrZoneRanges, hrReserve, hrKcalPerSecond, HR_ZONES, createHrAccumulator, hrCovers, loadLabel, DEFAULT_HR_REST } from './utils/heartRate';
import { DISCLAIMER_TITLE, DISCLAIMER_INTRO, DISCLAIMER_POINTS } from './utils/disclaimer';

// Day to focus mapping (from GUIDA_MAPPATURA_WARMUP_COOLDOWN.md)
const DAY_FOCUS_MAP = {
  1: 'full_body', 2: 'upper_body', 3: 'core', 4: 'full_body',
  5: 'lower_body', 6: 'lower_body', 7: 'core', 8: 'lower_body',
  9: 'upper_body', 10: 'lower_body', 11: 'cardio', 12: 'core',
  13: 'upper_body', 14: 'lower_body', 15: 'core', 16: 'lower_body',
  17: 'upper_body', 18: 'core', 19: 'core', 20: 'full_body',
  21: 'full_body', 22: 'upper_body', 23: 'cardio', 24: 'lower_body',
  25: 'upper_body', 26: 'full_body', 27: 'upper_body', 28: 'cardio'
};

// Rise 2.0: il riscaldamento/defaticamento si sceglie dal tema del giorno (image),
// con DAY_FOCUS_MAP come ripiego per piani senza tema
const THEME_FOCUS = {
  totalbody: 'full_body', upper: 'upper_body', legs: 'lower_body',
  glutes: 'lower_body', core: 'core', cardio: 'cardio', test: 'full_body'
};

// Icons as SVG components
const PlayIcon = () => (
  <svg width="20" height="20" fill="currentColor" viewBox="0 0 20 20">
    <path d="M6.3 2.841A1.5 1.5 0 004 4.11v11.78a1.5 1.5 0 002.3 1.269l9.344-5.89a1.5 1.5 0 000-2.538L6.3 2.84z" />
  </svg>
);

const PauseIcon = () => (
  <svg width="20" height="20" fill="currentColor" viewBox="0 0 20 20">
    <path d="M5.75 3a.75.75 0 00-.75.75v12.5c0 .414.336.75.75.75h1.5a.75.75 0 00.75-.75V3.75A.75.75 0 007.25 3h-1.5zM12.75 3a.75.75 0 00-.75.75v12.5c0 .414.336.75.75.75h1.5a.75.75 0 00.75-.75V3.75a.75.75 0 00-.75-.75h-1.5z" />
  </svg>
);

const SkipIcon = () => (
  <svg width="20" height="20" fill="currentColor" viewBox="0 0 20 20">
    <path d="M15.75 3a.75.75 0 01.75.75v12.5a.75.75 0 01-1.5 0V3.75a.75.75 0 01.75-.75zM4.278 3.218a.75.75 0 01.772.04l8.25 5.5a.75.75 0 010 1.248l-8.25 5.5A.75.75 0 014 14.75V5.25a.75.75 0 01.278-.582z" />
  </svg>
);

const CloseIcon = () => (
  <svg width="24" height="24" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
  </svg>
);

const BackIcon = () => (
  <svg width="24" height="24" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
  </svg>
);

const CheckIcon = () => (
  <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
  </svg>
);

const TimerIcon = () => (
  <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
  </svg>
);

const FlameIcon = () => (
  <svg width="16" height="16" fill="currentColor" viewBox="0 0 20 20">
    <path fillRule="evenodd" d="M12.395 2.553a1 1 0 00-1.45-.385c-.345.23-.614.558-.822.88-.214.33-.403.713-.57 1.116-.334.804-.614 1.768-.84 2.734a31.365 31.365 0 00-.613 3.58 2.64 2.64 0 01-.945-1.067c-.328-.68-.398-1.534-.398-2.654A1 1 0 005.05 6.05 6.981 6.981 0 003 11a7 7 0 1011.95-4.95c-.592-.591-.98-.985-1.348-1.467-.363-.476-.724-1.063-1.207-2.03zM12.12 15.12A3 3 0 017 13s.879.5 2.5.5c0-1 .5-4 1.25-4.5.5 1 .786 1.293 1.371 1.879A2.99 2.99 0 0113 13a2.99 2.99 0 01-.879 2.121z" clipRule="evenodd" />
  </svg>
);

// Audio icons - separate components for clarity
const VolumeOnIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" />
    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
    <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
  </svg>
);

const VolumeOffIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" />
    <line x1="23" y1="9" x2="17" y2="15" />
    <line x1="17" y1="9" x2="23" y2="15" />
  </svg>
);

// Navigation icons
const HomeIcon = ({ active }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill={active ? "currentColor" : "none"} stroke="currentColor" strokeWidth={active ? "0" : "1.5"}>
    {active ? (
      <path d="M11.47 3.84a.75.75 0 011.06 0l8.69 8.69a.75.75 0 101.06-1.06l-8.689-8.69a2.25 2.25 0 00-3.182 0l-8.69 8.69a.75.75 0 001.061 1.06l8.69-8.69z" />
    ) : (
      <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12l8.954-8.955c.44-.439 1.152-.439 1.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75M8.25 21h8.25" />
    )}
    {active && (
      <path d="M12 5.432l8.159 8.159c.03.03.06.058.091.086v6.198c0 1.035-.84 1.875-1.875 1.875H15a.75.75 0 01-.75-.75v-4.5a.75.75 0 00-.75-.75h-3a.75.75 0 00-.75.75V21a.75.75 0 01-.75.75H5.625a1.875 1.875 0 01-1.875-1.875v-6.198a2.29 2.29 0 00.091-.086L12 5.43z" />
    )}
  </svg>
);

const ListIcon = ({ active }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill={active ? "currentColor" : "none"} stroke="currentColor" strokeWidth={active ? "0" : "1.5"}>
    {active ? (
      <>
        <path fillRule="evenodd" d="M2.625 6.75a1.125 1.125 0 112.25 0 1.125 1.125 0 01-2.25 0zm4.875 0A.75.75 0 018.25 6h12a.75.75 0 010 1.5h-12a.75.75 0 01-.75-.75zM2.625 12a1.125 1.125 0 112.25 0 1.125 1.125 0 01-2.25 0zM7.5 12a.75.75 0 01.75-.75h12a.75.75 0 010 1.5h-12A.75.75 0 017.5 12zm-4.875 5.25a1.125 1.125 0 112.25 0 1.125 1.125 0 01-2.25 0zm4.875 0a.75.75 0 01.75-.75h12a.75.75 0 010 1.5h-12a.75.75 0 01-.75-.75z" clipRule="evenodd" />
      </>
    ) : (
      <>
        <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 6.75h12M8.25 12h12m-12 5.25h12M3.75 6.75h.007v.008H3.75V6.75zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zM3.75 12h.007v.008H3.75V12zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm-.375 5.25h.007v.008H3.75v-.008zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z" />
      </>
    )}
  </svg>
);

const SettingsIcon = ({ active }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
    <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 12a.75.75 0 11-1.5 0 .75.75 0 011.5 0zM12.75 12a.75.75 0 11-1.5 0 .75.75 0 011.5 0zM18.75 12a.75.75 0 11-1.5 0 .75.75 0 011.5 0z" />
  </svg>
);

// Format seconds to MM:SS
const formatTime = (totalSeconds) => {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
};

// Check if URL is a video
const isVideo = (url) => {
  if (!url) return false;
  const videoExtensions = ['.mp4', '.webm', '.ogg', '.mov'];
  return videoExtensions.some(ext => url.toLowerCase().includes(ext));
};

// Get the full URL for media (handles both external URLs and local assets)
const getMediaUrl = (url) => {
  if (!url) return '';
  // If it's already a full URL, return as-is
  if (url.startsWith('http://') || url.startsWith('https://')) {
    return url;
  }
  // For local assets, prepend the base URL
  return `${import.meta.env.BASE_URL}${url}`;
};

// Media component that handles both images and videos
const ExerciseMedia = ({ src, alt, className, style }) => {
  const mediaSrc = getMediaUrl(src);
  if (isVideo(src)) {
    return (
      <video
        src={mediaSrc}
        className={className}
        style={style}
        autoPlay
        loop
        muted
        playsInline
      />
    );
  }
  return (
    <img
      src={mediaSrc}
      alt={alt}
      className={className}
      style={style}
    />
  );
};

const MedalIcon = ({ size = 56 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="9" r="6" />
    <path d="M9.2 9l1.8 1.8L14.8 7" />
    <path d="M8.6 14.2L7 21l5-2.4L17 21l-1.6-6.8" />
  </svg>
);

const ActivityIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
  </svg>
);

const LockIcon = () => (
  <svg width="12" height="12" fill="currentColor" viewBox="0 0 20 20">
    <path fillRule="evenodd" d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2v2H7V7a3 3 0 016 0z" clipRule="evenodd" />
  </svg>
);

// Workout theme labels (slug in workouts JSON "image" field)
const THEME_LABELS = {
  totalbody: 'Total Body',
  upper: 'Parte superiore',
  legs: 'Gambe',
  core: 'Core',
  cardio: 'Cardio',
  glutes: 'Glutei',
  recovery: 'Recupero attivo',
  light: 'Giorno leggero',
  test: 'Test di fase'
};

const getThemeLabel = (slug) => THEME_LABELS[slug] || 'Allenamento';

// Treadmill energy expenditure: kcal al secondo per un segmento (velocità, pendenza, tipo di passo) e peso.
// Usa lo stesso MET dell'indicatore di intensità (treadmillSegmentMet): equazioni ACSM per corsa e camminata,
// con raccordo verso il Compendium per la camminata oltre 6 km/h. kcal/min = MET × 3,5 × kg / 200.
const treadmillKcalPerSecond = (seg, weightKg) => {
  if (!seg?.speed || seg.speed <= 0) return 0;
  const weight = weightKg && weightKg > 0 ? weightKg : 70; // fallback 70 kg
  return (treadmillSegmentMet(seg) * 3.5 * weight) / 200 / 60;
};

// Tapis senza pendenza regolabile: un tratto in salita diventa un tratto più veloce in piano.
// Camminata: +0,3 km/h per ogni 1 % (max 6,5 km/h a tratti brevi, 6 km/h oltre i 3′); corsa: +0,25 km/h per 1 % (max +1,5).
const flattenTreadmillSegment = (seg) => {
  if (!seg?.incline) return seg;
  const half = (x) => Math.round(x * 2) / 2;
  const speed = seg.speed < 6.4
    ? Math.min(seg.duration > 180 ? 6 : 6.5, half(seg.speed + 0.3 * seg.incline)) // oltre 3′ la camminata resta entro 6 km/h
    : half(seg.speed + Math.min(1.5, 0.25 * seg.incline));
  const kind = speed < 6.4 ? 'Camminata svelta' : speed >= 9.5 ? 'Corsa veloce' : speed >= 8.5 ? 'Corsa' : 'Corsa leggera';
  return { ...seg, incline: 0, speed, activity: `${kind} (al posto della salita)`, adapted: true };
};
const adaptTreadmillSession = (session, hasIncline) => {
  if (hasIncline || !session?.segments?.some(s => s.incline)) return session;
  return {
    ...session,
    focus: `${session.focus || ''}${session.focus ? ' · ' : ''}senza pendenza: tratti più veloci in piano`,
    ...(session.why && /pendenza/i.test(session.why) ? { why: 'Senza pendenza lo sforzo sale con il passo: tratti più svelti in piano al posto della salita.' } : {}),
    segments: session.segments.map(flattenTreadmillSegment),
  };
};
// Sedute tapis roulant: ogni settimana può avere più sedute (A/B/C…); `session` resta come fallback
const treadmillWeekSessions = (program, week, hasIncline = true) => {
  const weekData = program?.weeks?.find(w => w.week === week);
  const sessions = weekData?.sessions?.length ? weekData.sessions : (weekData?.session ? [weekData.session] : []);
  return sessions.map(s => adaptTreadmillSession(s, hasIncline));
};
const getTreadmillSession = (program, week, idx = 0, hasIncline = true) => {
  const sessions = treadmillWeekSessions(program, week, hasIncline);
  return sessions[Math.min(idx, sessions.length - 1)] || null;
};
// Intensità di una seduta (1-5): MET medio pesato sul tempo, corretto verso il picco dei tratti di almeno 1 minuto.
// Camminata: equazione ACSM fino a 6 km/h, poi raccordo verso i valori del Compendium (7 MET a 7,2 km/h).
const TREADMILL_INTENSITY_LABELS = ['', 'Leggera', 'Moderata', 'Sostenuta', 'Impegnativa', 'Intensa'];
const treadmillSegmentMet = (seg) => {
  const speed = seg?.speed || 0;
  if (speed <= 0) return 1;
  const m = speed * (1000 / 60);
  const g = (seg.incline || 0) / 100;
  if (/Corsa/.test(seg.activity || '') || speed > 7.2) return (3.5 + 0.2 * m + 0.9 * m * g) / 3.5;
  const flat = speed <= 6 ? (3.5 + 0.1 * m) / 3.5 : 3.86 + (speed - 6) * (7.0 - 3.86) / 1.2;
  return flat + (1.8 * m * g) / 3.5;
};
const treadmillIntensity = (session) => {
  const segs = session?.segments || [];
  const total = segs.reduce((a, s) => a + s.duration, 0);
  if (!total) return null;
  const avg = segs.reduce((a, s) => a + treadmillSegmentMet(s) * s.duration, 0) / total;
  const peak = Math.max(...segs.filter(s => s.duration >= 60).map(treadmillSegmentMet), avg);
  const score = avg + 0.3 * (peak - avg);
  const level = score < 3.6 ? 1 : score < 5 ? 2 : score < 6.3 ? 3 : score < 7.4 ? 4 : 5;
  return { level, label: TREADMILL_INTENSITY_LABELS[level], score };
};
// ===== Riepilogo settimanale =====
// Due indicatori distinti (OMS 2020): minuti di cardio e giorni di forza. L'obiettivo di cardio è graduale
// (30 → 150 min): il gradino successivo a quanto fatto la settimana scorsa, così dopo una settimana storta
// l'obiettivo torna alla portata invece di restare un rimprovero.
const CARDIO_GOAL_STEPS = [30, 60, 90, 120, 150];
const STRENGTH_DAYS_GOAL = 2;
const startOfWeek = (d = new Date()) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); // lunedì
  return x;
};
const isStrengthHistory = (h) => (h.theme
  ? !['light', 'recovery'].includes(h.theme)
  : !/mobilit|sciolt|scioglimento|recupero|allungamento/i.test(h.workoutTitle || ''));
const weeklySummary = (history = [], treadmill = [], extras = [], now = new Date()) => {
  const ws = startOfWeek(now);
  const end = new Date(ws); end.setDate(end.getDate() + 7);
  const prev = new Date(ws); prev.setDate(prev.getDate() - 7);
  const within = (iso, a, b) => { const t = new Date(iso); return t >= a && t < b; };
  const cardioSeconds = (a, b) =>
    treadmill.filter(x => within(x.date, a, b)).reduce((sum, x) => sum + (x.duration || 0), 0) +
    extras.filter(x => x.countsAsActive && within(x.date, a, b)).reduce((sum, x) => sum + (x.duration || 0), 0);
  const minutes = Math.round(cardioSeconds(ws, end) / 60);
  const lastWeek = Math.round(cardioSeconds(prev, ws) / 60);
  const goal = CARDIO_GOAL_STEPS.find(step => step > lastWeek) || 150;
  const nextGoal = CARDIO_GOAL_STEPS.find(step => step > Math.max(minutes, lastWeek)) || 150;
  const dayKey = (iso) => new Date(iso).toDateString();
  const weekHistory = history.filter(h => within(h.completedAt, ws, end));
  const strengthDays = new Set(weekHistory.filter(isStrengthHistory).map(h => dayKey(h.completedAt))).size;
  const weekExtras = extras.filter(x => within(x.date, ws, end));
  const breaks = weekExtras.filter(x => x.familyId === 'pausa').length;
  const activeDays = new Set([
    ...weekHistory.map(h => dayKey(h.completedAt)),
    ...treadmill.filter(x => within(x.date, ws, end)).map(x => dayKey(x.date)),
    ...weekExtras.map(x => dayKey(x.date))
  ]).size;
  return { minutes, lastWeek, goal, nextGoal, strengthDays, breaks, activeDays };
};
const TREADMILL_MIN_SAVE_SECONDS = 30; // sotto questa soglia una sessione interrotta non viene registrata
const IntensityBars = ({ level = 0, className = '' }) => (
  <span className={`inline-flex items-end gap-[2px] ${className}`} role="img" aria-label={`Intensità ${level} su 5`}>
    {[1, 2, 3, 4, 5].map(i => (
      <span key={i} className="w-[3px] rounded-sm" style={{ height: 3 + i * 2, background: i <= level ? 'var(--primary)' : 'var(--border)' }} />
    ))}
  </span>
);
// Battito in diretta: valore e zona, oppure pulsante per collegare smart band, orologio o fascia
const HeartChip = ({ hr, profile, dark = false, onConnect, kcal = null }) => {
  if (!hr || hr.status === 'unsupported') return null;
  const base = dark ? 'bg-white/15 text-white' : 'bg-[var(--surface-hover)] text-[var(--text)] border border-[var(--border)]';
  if (hr.status === 'connected' && hr.bpm) {
    const zone = hrZone(hr.bpm, profile);
    return (
      <div className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-bold ${base}`} role="status" aria-label={`Battito ${hr.bpm}, intensità ${zone.label}`}>
        <span style={{ color: zone.color }} aria-hidden="true">♥</span>
        <span>{hr.bpm}</span>
        <span className="text-[10px] font-medium opacity-80">{zone.label}</span>
        {kcal > 0 && <span className="text-[10px] font-medium opacity-80">· {kcal} kcal</span>}
      </div>
    );
  }
  const busy = hr.status === 'connecting' || hr.status === 'reconnecting';
  const label = hr.status === 'connecting' ? 'Collegamento…' : hr.status === 'reconnecting' ? 'Ricollegamento…' : hr.status === 'connected' ? (hr.noData ? 'Nessun battito dalla band' : 'In attesa del battito…') : 'Collega battito';
  return (
    <button onClick={() => onConnect()} disabled={busy || hr.status === 'connected'} className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${base}`}>
      <span aria-hidden="true">♥</span>{label}
    </button>
  );
};

// Riga di collegamento del sensore prima di iniziare una seduta (o nelle impostazioni)
const HeartConnectRow = ({ hr, onConnect, onDisconnect, className = '' }) => {
  if (!hr || hr.status === 'unsupported') return null;
  const connected = hr.status === 'connected';
  const busy = hr.status === 'connecting' || hr.status === 'reconnecting';
  return (
    <div className={`rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 ${className}`}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium flex items-center gap-1.5">
            <span className={connected ? 'text-[var(--primary)]' : 'text-[var(--text-muted)]'} aria-hidden="true">♥</span>
            {connected ? (hr.bpm ? `${hr.bpm} bpm` : 'In attesa del battito…') : busy ? 'Collegamento in corso…' : 'Battito non collegato'}
          </p>
          <p className="text-[11px] text-[var(--text-muted)] truncate">
            {connected ? hr.deviceName : 'Smart band, orologio o fascia cardio'}
          </p>
        </div>
        {connected ? (
          <button onClick={onDisconnect} className="text-xs font-semibold text-[var(--text-secondary)] flex-shrink-0">Scollega</button>
        ) : (
          <button onClick={() => onConnect()} disabled={busy} className="bg-[var(--primary)] text-white text-[11px] font-semibold py-1.5 px-4 rounded-full flex-shrink-0 disabled:opacity-60">
            COLLEGA
          </button>
        )}
      </div>
      {hr.status === 'error' && (
        <p className="text-[11px] text-[var(--text-secondary)] leading-snug mt-2">{hr.error}</p>
      )}
      {connected && hr.noData && (
        <p className="text-[11px] text-[var(--text-secondary)] leading-snug mt-2">
          La band è collegata ma non invia il battito. Sulla band apri Impostazioni, attiva “Condividi FC” e tieni aperta quella schermata.
        </p>
      )}
      {!connected && !busy && (
        <p className="text-[11px] text-[var(--text-muted)] leading-snug mt-2">
          La band non compare nell’elenco?{' '}
          <button onClick={() => onConnect({ showAll: true })} className="font-semibold text-[var(--primary)]">Mostra tutti i dispositivi</button>
        </p>
      )}
      {hr.status === 'error' && hr.detail && (
        <p className="text-[10px] text-[var(--text-muted)] leading-snug mt-1 break-words">Dettaglio tecnico: {hr.detail}</p>
      )}
    </div>
  );
};

// Riepilogo del battito di una seduta: media, massimo, carico e tempo nelle zone
const HrSummary = ({ summary, dark = false, className = '' }) => {
  if (!summary || summary.zoneSeconds?.length !== HR_ZONES.length) return null;
  const total = summary.zoneSeconds.reduce((a, b) => a + b, 0) || 1;
  const muted = dark ? 'text-white/70' : 'text-[var(--text-muted)]';
  return (
    <div className={`${dark ? 'bg-white/10' : 'bg-[var(--surface-hover)]'} rounded-xl p-3 text-left ${className}`}>
      <p className={`text-[11px] font-semibold uppercase tracking-[0.2em] mb-2 ${muted}`}>Battito cardiaco</p>
      <div className="grid grid-cols-3 gap-2 text-center mb-3">
        <div><div className="text-lg font-bold leading-tight">{summary.avg}</div><div className={`text-[10px] ${muted}`}>bpm medi</div></div>
        <div><div className="text-lg font-bold leading-tight">{summary.max}</div><div className={`text-[10px] ${muted}`}>bpm massimi</div></div>
        <div><div className="text-lg font-bold leading-tight">{summary.load}</div><div className={`text-[10px] ${muted}`}>carico {loadLabel(summary.load)}</div></div>
      </div>
      <div className="flex h-2 rounded-full overflow-hidden mb-1.5" role="img" aria-label="Tempo nelle zone di intensità">
        {HR_ZONES.map((z, i) => summary.zoneSeconds[i] > 0 && (
          <div key={z.id} style={{ width: `${(summary.zoneSeconds[i] / total) * 100}%`, background: z.color }} />
        ))}
      </div>
      <div className={`flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] ${muted}`}>
        {HR_ZONES.map((z, i) => summary.zoneSeconds[i] >= 30 && (
          <span key={z.id}><span style={{ color: z.color }}>●</span> {z.label} {Math.round(summary.zoneSeconds[i] / 60)}′</span>
        ))}
      </div>
    </div>
  );
};
const speakTreadmillSegment = (seg) => `${seg.activity}, ${seg.speed} chilometri orari${seg.incline ? `, pendenza ${seg.incline} per cento` : ''}`;

// Difficulty scale (1-5) shared by exercises and workouts
const DIFFICULTY_LEVELS = {
  1: { label: 'Molto facile', color: '#FCD34D' },
  2: { label: 'Facile', color: '#FBBF24' },
  3: { label: 'Medio', color: '#F97316' },
  4: { label: 'Difficile', color: '#EA580C' },
  5: { label: 'Molto difficile', color: '#DC2626' },
};

// Average difficulty of a list of exercises (null if none has a value)
const getWorkoutDifficulty = (exercises) => {
  const values = (exercises || []).map(ex => ex?.difficulty).filter(Boolean);
  if (values.length === 0) return null;
  return Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10;
};

const DifficultyBadge = ({ level, showLabel = true, size = 'sm' }) => {
  if (!level) return null;
  const rounded = Math.min(5, Math.max(1, Math.round(level)));
  const info = DIFFICULTY_LEVELS[rounded];
  const dot = size === 'sm' ? 'w-1.5 h-1.5' : 'w-2 h-2';
  return (
    <span className="inline-flex items-center gap-1.5" title={`Difficoltà: ${info.label}`}>
      <span className="flex items-center gap-0.5">
        {[1, 2, 3, 4, 5].map(i => (
          <span
            key={i}
            className={`${dot} rounded-full`}
            style={{ backgroundColor: i <= rounded ? info.color : 'var(--border)' }}
          />
        ))}
      </span>
      {showLabel && (
        <span className="text-xs font-medium" style={{ color: info.color }}>
          {info.label}
        </span>
      )}
    </span>
  );
};

function AppContent() {
  // Training context
  const {
    userProfile,
    onboardingCompleted,
    profileLoading,
    updateUserProfile,
    handleResetOnboarding,
    showOnboarding,
    setShowOnboarding,
    showPreWorkout,
    setShowPreWorkout,
    showPostWorkout,
    setShowPostWorkout,
    showProfile,
    setShowProfile,
    startPreWorkoutAssessment,
    completePreWorkoutAssessment,
    skipPreWorkoutAssessment,
    startPostWorkoutFeedback,
    completePostWorkoutFeedback,
    skipPostWorkoutFeedback,
    saveCompleteSession,
    preWorkoutData,
    readinessScore,
    trainingStats,
    refreshStats,
    allProfiles,
    activeProfileId,
    handleSwitchProfile,
    handleCreateProfile,
    handleDeleteProfile
  } = useTraining();

  // State
  const [screen, setScreen] = useState('loading');
  const [day, setDay] = useState(1);
  const [exerciseIdx, setExerciseIdx] = useState(0);
  const [active, setActive] = useState(false);
  const [paused, setPaused] = useState(false);
  const [prep, setPrep] = useState(false);
  const [prepTimer, setPrepTimer] = useState(10);
  const [timer, setTimer] = useState(40);
  const [completed, setCompleted] = useState([]);
  const [workouts, setWorkouts] = useState([]);
  const [exercises, setExercises] = useState({});
  const [warmupCooldownData, setWarmupCooldownData] = useState(null);
  const [error, setError] = useState(null);
  const [dbReady, setDbReady] = useState(false);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [countdownEnabled, setCountdownEnabled] = useState(true);
  // Coach motivazionale: poche frasi nei momenti chiave (interruttore, messaggio a schermo, frase finale)
  const [coachEnabled, setCoachEnabled] = useState(true);
  // Battito cardiaco da smart band/orologio/fascia (Web Bluetooth)
  const [hr, setHr] = useState(() => heartRateMonitor.snapshot());
  const [hrRestSetting, setHrRestSetting] = useState(null);   // battito a riposo inserito dall'utente
  const [hrMaxSetting, setHrMaxSetting] = useState(null);     // battito massimo inserito dall'utente
  const [hrEnabled, setHrEnabled] = useState(false);          // sensore cardio: funzione facoltativa, spenta di default
  const hrAccRef = useRef(null);       // accumulatore della seduta in corso
  const hrProfileRef = useRef(null);
  const hrHighRef = useRef(0);         // secondi consecutivi vicino al massimo
  const hrWarnAtRef = useRef(0);
  const [coachMessage, setCoachMessage] = useState(null); // { text, id }
  const [coachEndText, setCoachEndText] = useState(null);
  const coachRef = useRef(null);
  const [musicEnabled, setMusicEnabled] = useState(true);
  const [fullWidthAnimation, setFullWidthAnimation] = useState(false);
  const [availableVoices, setAvailableVoices] = useState([]);
  const [selectedVoice, setSelectedVoice] = useState(null);
  const [musicTracks, setMusicTracks] = useState([]);
  const [favoriteMusicTracks, setFavoriteMusicTracks] = useState([]);
  const [previewingTrack, setPreviewingTrack] = useState(null);
  const [wrongImageExercises, setWrongImageExercises] = useState([]); // Debug: exercises with wrong images
  const [elapsedTime, setElapsedTime] = useState(0);

  // Selected day for viewing (separate from current progress day)
  const [selectedDay, setSelectedDay] = useState(null);

  // Phase: 'warmup' | 'workout' | 'cooldown' | 'rest'
  const [phase, setPhase] = useState('warmup');
  const [selectedWarmup, setSelectedWarmup] = useState(null);
  const [selectedCooldown, setSelectedCooldown] = useState(null);
  // Adattamento del workout in base al readiness score (null = piano standard)
  const [workoutAdjustment, setWorkoutAdjustment] = useState(null);
  // Test di fase: registrazione ripetizioni/secondi per esercizio
  const [testEntry, setTestEntry] = useState(null);        // { exercise, hasNext, nextIdx }
  const [testInput, setTestInput] = useState(10);
  const [testResults, setTestResults] = useState({});      // { exercise_id: valore } del test in corso
  const [prevTestResults, setPrevTestResults] = useState(null); // test di confronto (iniziale o fase precedente)
  const [workoutHistory, setWorkoutHistory] = useState([]);
  const [selectedHistorySession, setSelectedHistorySession] = useState(null);
  const [completedExercises, setCompletedExercises] = useState({ warmup: [], workout: [], cooldown: [] });
  const [exerciseSearchTerm, setExerciseSearchTerm] = useState('');
  const [editingExercise, setEditingExercise] = useState(null);
  const [customExercises, setCustomExercises] = useState({});
  const [restTimer, setRestTimer] = useState(30);
  const [midWorkoutRestTaken, setMidWorkoutRestTaken] = useState(false);

  // Phase system state
  const [phases, setPhases] = useState([]);           // Available phases [{number: 1, fileName: '...'}]
  const [currentPhaseNumber, setCurrentPhaseNumber] = useState(1);  // Active phase
  const [completedPhases, setCompletedPhasesState] = useState([]); // Completed phases [1, 2, ...]
  const [showPhaseModal, setShowPhaseModal] = useState(false); // Phase completion modal
  const [showPhaseSelector, setShowPhaseSelector] = useState(false); // Phase selection modal

  // Exit confirmation modal
  const [showExitConfirm, setShowExitConfirm] = useState(false);

  // Treadmill state
  const [treadmillPrograms, setTreadmillPrograms] = useState([]);
  // Sessioni extra (cardio a corpo libero, pause attive, respiro): riprodotte dal motore degli allenamenti
  const [extraFamilies, setExtraFamilies] = useState([]);
  const [extraSession, setExtraSession] = useState(null);            // sessione extra in corso (prende il posto del giorno del piano)
  const [extraCompletedSessions, setExtraCompletedSessions] = useState([]);
  const [extraNotice, setExtraNotice] = useState(null);              // esito dell'ultima sessione extra
  const [selectedTreadmillProgram, setSelectedTreadmillProgram] = useState(null);
  const [selectedTreadmillWeek, setSelectedTreadmillWeek] = useState(1);
  const [selectedTreadmillSession, setSelectedTreadmillSession] = useState(0); // indice seduta (A/B/C) nel livello
  const [showAllTreadmillSessions, setShowAllTreadmillSessions] = useState(false); // storico tapis: elenco completo
  const [showTreadmillExitConfirm, setShowTreadmillExitConfirm] = useState(false); // conferma di uscita anticipata
  const [treadmillNotice, setTreadmillNotice] = useState(null); // esito dell'ultima sessione: { kind, duration, distance }
  const treadmillStartedAtRef = useRef(null);            // inizio della sessione in corso (ISO)
  const treadmillPausedBeforeExitRef = useRef(false);    // era già in pausa quando si è aperta la conferma
  const treadmillRecoveringRef = useRef(false);          // recupero in corso (evita doppi salvataggi)
  const treadmillSelRef = useRef({});                    // programma/livello/seduta correnti, per il checkpoint
  const [treadmillIncline, setTreadmillIncline] = useState(null); // null = non ancora chiesto; true/false = il tapis ha la pendenza regolabile
  const [treadmillActive, setTreadmillActive] = useState(false);
  const [treadmillPaused, setTreadmillPaused] = useState(false);
  const [treadmillSegmentIndex, setTreadmillSegmentIndex] = useState(0);
  const [treadmillSegmentTimer, setTreadmillSegmentTimer] = useState(0);
  const [treadmillTotalElapsed, setTreadmillTotalElapsed] = useState(0);
  const [treadmillCalories, setTreadmillCalories] = useState(0);
  const [treadmillDistance, setTreadmillDistance] = useState(0); // km percorsi
  const [showTreadmillProgramSelector, setShowTreadmillProgramSelector] = useState(false);
  const [treadmillCompletedSessions, setTreadmillCompletedSessions] = useState([]);
  const [treadmillSessionToSave, setTreadmillSessionToSave] = useState(null);

  // PWA Install prompt
  const [installPrompt, setInstallPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(false);

  // Bottom navigation tab: 'home' | 'exercises' | 'settings'
  const [activeTab, setActiveTab] = useState('home');

  // Selected exercise for detail view
  const [selectedExercise, setSelectedExercise] = useState(null);

  // Wake Lock to prevent screen from turning off
  const wakeLockRef = useRef(null);
  const timelineRef = useRef(null);
  const exercisesListRef = useRef(null);
  const exercisesScrollPosition = useRef(0);

  // Refs for treadmill session data (to capture values in interval callbacks)
  const treadmillElapsedRef = useRef(0);
  const treadmillCaloriesRef = useRef(0);
  const treadmillCaloriesFloatRef = useRef(0); // float accumulator (kcal)
  const treadmillDistanceRef = useRef(0); // float accumulator (km)

  const prepStartedRef = useRef(false);
  const workoutStartedRef = useRef(false);
  const elapsedIntervalRef = useRef(null);
  const elapsedTimeRef = useRef(0);

  // Navigation history for back button support
  const navigationHistoryRef = useRef([]);

  // Navigate to a screen with history support
  const navigateTo = useCallback((newScreen, options = {}) => {
    const { replace = false, data = {} } = options;

    // Don't add to history for certain screens
    const noHistoryScreens = ['loading', 'error', 'workout', 'treadmillWorkout'];

    if (!replace && !noHistoryScreens.includes(screen) && screen !== newScreen) {
      navigationHistoryRef.current.push({ screen, data: { day, selectedDay, activeTab } });
      // Push state to browser history
      window.history.pushState({ screen: newScreen, ...data }, '', '');
    }

    setScreen(newScreen);
  }, [screen, day, selectedDay, activeTab]);

  // Handle browser back button
  useEffect(() => {
    const handlePopState = (event) => {
      // If in a workout, don't allow back navigation (show exit confirm instead)
      if (active || treadmillActive) {
        // Re-push current state to prevent exit, then ask what to do
        window.history.pushState({ screen }, '', '');
        if (treadmillActive) requestTreadmillExitRef.current?.();
        else { setPaused(true); setShowExitConfirm(true); }
        return;
      }

      // Get previous screen from our history
      if (navigationHistoryRef.current.length > 0) {
        const previous = navigationHistoryRef.current.pop();
        setScreen(previous.screen);
        if (previous.data.selectedDay !== undefined) {
          setSelectedDay(previous.data.selectedDay);
        }
        if (previous.data.activeTab) {
          setActiveTab(previous.data.activeTab);
        }
      } else {
        // No history, go to home
        if (screen !== 'home') {
          setScreen('home');
          setActiveTab('home');
          setSelectedDay(null);
        }
      }
    };

    window.addEventListener('popstate', handlePopState);

    // Push initial state
    if (screen === 'home') {
      window.history.replaceState({ screen: 'home' }, '', '');
    }

    return () => window.removeEventListener('popstate', handlePopState);
  }, [screen, active, treadmillActive]);

  // Detect available phases from public folder
  async function detectAvailablePhases(basePath) {
    const detectedPhases = [];
    let phaseNumber = 1;

    while (phaseNumber <= 10) { // Max 10 phases
      const fileName = `workouts-phase${phaseNumber}.json`;
      try {
        const response = await fetch(`${basePath}${fileName}`);
        if (response.ok) {
          // Verify it's actually valid JSON with expected structure
          const data = await response.json();
          if (data && data.days && Array.isArray(data.days)) {
            detectedPhases.push({ number: phaseNumber, fileName });
            phaseNumber++;
          } else {
            break;
          }
        } else {
          break;
        }
      } catch {
        break;
      }
    }
    return detectedPhases;
  }

  // Calculate performance status for a completed day
  // Returns: 'excellent' | 'good' | 'below' | null
  function calculateDayPerformance(day, workoutHistoryData, workoutsData) {
    // Find the session for this day
    const session = workoutHistoryData.find(s => s.day === day);
    if (!session) return null;

    // Find the planned workout
    const planned = workoutsData.find(w => w.day === day);
    if (!planned || !planned.exercises) return null;

    const exerciseDetails = session.exerciseDetails || {};
    const workoutExercises = exerciseDetails.workout || [];
    const plannedExercises = planned.exercises || [];

    if (plannedExercises.length === 0) return null;

    // Calculate comparison
    const plannedTotalTime = plannedExercises.reduce((sum, ex) => sum + (ex.duration || 0), 0);
    const actualTotalTime = workoutExercises.reduce((sum, ex) => sum + (ex.duration || 0), 0);
    const timeDifference = plannedTotalTime > 0 ? ((actualTotalTime - plannedTotalTime) / plannedTotalTime) * 100 : 0;

    // Count skipped exercises
    const skippedCount = plannedExercises.filter(
      p => !workoutExercises.find(ex => ex.name === p.name)
    ).length;
    const skippedPercent = (skippedCount / plannedExercises.length) * 100;

    // Determine performance level
    if (timeDifference >= 5 && skippedPercent < 10) {
      return 'excellent'; // Did more than planned
    } else if (timeDifference >= -10 && skippedPercent < 20) {
      return 'good'; // Normal completion
    } else {
      return 'below'; // Significantly less or many skipped
    }
  }

  // Initialize IndexedDB, load data, and setup audio
  useEffect(() => {
    async function loadData() {
      try {
        // Initialize IndexedDB
        await initDB();
        setDbReady(true);

        // Initialize Audio Manager (loads music playlist dynamically from /public/music/)
        audioManager.init(import.meta.env.BASE_URL);

        // Load music tracks list
        const tracks = audioManager.getAllMusicTracks();
        setMusicTracks(tracks);

        // Load exercises.json
        const exercisesRes = await fetch(`${import.meta.env.BASE_URL}exercises.json`);
        if (!exercisesRes.ok) throw new Error('Errore caricamento exercises.json');
        const exercisesData = await exercisesRes.json();

        // Load wrong image exercises (debug feature) - merge from JSON and database
        if (import.meta.env.DEV) {
          // Get exercises marked as wrong in the JSON file
          const jsonWrongExercises = Object.entries(exercisesData)
            .filter(([, ex]) => ex.wrongImage === true)
            .map(([key]) => key);

          // Get exercises marked as wrong in the database
          const dbWrongExercises = await getGlobalSetting('wrongImageExercises') || [];

          // Merge both lists (union)
          const mergedWrongExercises = [...new Set([...jsonWrongExercises, ...dbWrongExercises])];
          setWrongImageExercises(mergedWrongExercises);

          // Sync back to database
          if (mergedWrongExercises.length !== dbWrongExercises.length) {
            await setGlobalSetting('wrongImageExercises', mergedWrongExercises);
          }
        }

        // Load custom exercises from localStorage and merge
        const savedCustomExercises = localStorage.getItem('customExercises');
        const customExercisesData = savedCustomExercises ? JSON.parse(savedCustomExercises) : {};
        setCustomExercises(customExercisesData);

        // Merge base exercises with custom modifications
        const mergedExercises = { ...exercisesData };
        Object.keys(customExercisesData).forEach(id => {
          if (mergedExercises[id]) {
            mergedExercises[id] = { ...mergedExercises[id], ...customExercisesData[id] };
          }
        });
        setExercises(mergedExercises);

        // Detect available phases
        const availablePhases = await detectAvailablePhases(import.meta.env.BASE_URL);
        setPhases(availablePhases);

        // Load current phase from DB
        const savedPhase = await getCurrentPhase();
        setCurrentPhaseNumber(savedPhase);

        // Load completed phases
        const completedPhasesList = await getCompletedPhases();
        setCompletedPhasesState(completedPhasesList);

        // Load workouts for current phase
        const phaseFile = availablePhases.find(p => p.number === savedPhase)?.fileName || 'workouts-phase1.json';
        const workoutsRes = await fetch(`${import.meta.env.BASE_URL}${phaseFile}`);
        if (!workoutsRes.ok) throw new Error('Errore caricamento workouts');
        const workoutsData = await workoutsRes.json();

        // Load warmup_cooldown.json
        const warmupCooldownRes = await fetch(`${import.meta.env.BASE_URL}warmup_cooldown.json`);
        if (!warmupCooldownRes.ok) throw new Error('Errore caricamento warmup_cooldown.json');
        const warmupCooldownJson = await warmupCooldownRes.json();
        setWarmupCooldownData(warmupCooldownJson);

        // Load treadmill programs
        try {
          const treadmillRes = await fetch(`${import.meta.env.BASE_URL}workout_treadmill.json`);
          if (treadmillRes.ok) {
            const treadmillData = await treadmillRes.json();
            setTreadmillPrograms(treadmillData.programs || []);
          }
          // Load completed treadmill sessions
          const completedTreadmill = await getTreadmillSessions();
          setTreadmillCompletedSessions(completedTreadmill);
        } catch (e) {
          console.warn('Treadmill programs not loaded:', e);
        }

        // Sessioni extra
        try {
          const extraRes = await fetch(`${import.meta.env.BASE_URL}extra_sessions.json`);
          if (extraRes.ok) setExtraFamilies((await extraRes.json()).families || []);
          setExtraCompletedSessions(await getExtraSessions());
        } catch (e) {
          console.warn('Extra sessions not loaded:', e);
        }

        // Enrich workouts with exercise data
        const enrichedWorkouts = workoutsData.days.map(workout => ({
          ...workout,
          exercises: workout.exercises.map(ex => ({
            ...mergedExercises[ex.exercise_id],
            exercise_id: ex.exercise_id,
            duration: ex.duration
          }))
        }));

        setWorkouts(enrichedWorkouts);

        // Load progress for current phase from IndexedDB
        const completedDays = await getCompletedDaysForPhase(savedPhase);
        setCompleted(completedDays);

        const savedDay = await getCurrentDay();
        setDay(savedDay);

        // Load workout history
        const history = await getWorkoutHistory(60);
        setWorkoutHistory(history);

        setScreen('home');
      } catch (err) {
        console.error('Errore caricamento dati:', err);
        setError(err.message);
        setScreen('error');
      }
    }

    loadData();
  }, []);

  // Set the illustrated hero background (base-path aware, offline via public/)
  useEffect(() => {
    document.documentElement.style.setProperty(
      '--hero-img',
      `url(${import.meta.env.BASE_URL}assets/rise_hero.jpg)`
    );
  }, []);

  // Reload profile-specific data when active profile changes
  useEffect(() => {
    async function reloadProfileData() {
      if (!dbReady || !activeProfileId) return;

      try {
        // Reload phase data for this profile
        const savedPhase = await getCurrentPhase();
        setCurrentPhaseNumber(savedPhase);

        const completedPhasesList = await getCompletedPhases();
        setCompletedPhasesState(completedPhasesList);

        // Reload completed days for current phase
        const completedDays = await getCompletedDaysForPhase(savedPhase);
        setCompleted(completedDays);

        // Reload workout history for this profile
        const history = await getWorkoutHistory(60);
        setWorkoutHistory(history);
        setTreadmillCompletedSessions(await getTreadmillSessions());
        setExtraCompletedSessions(await getExtraSessions());

        // Reload profile-specific settings
        const savedVoiceEnabled = await getSetting('voiceEnabled');
        const savedCountdownEnabled = await getSetting('countdownEnabled');
        const savedMusicEnabled = await getSetting('musicEnabled');
        const savedFullWidthAnimation = await getSetting('fullWidthAnimation');
        const savedMusicFavorites = await getSetting('musicFavorites');
        const savedTreadmillIncline = await getSetting('treadmillIncline');
        setTreadmillIncline(typeof savedTreadmillIncline === 'boolean' ? savedTreadmillIncline : null);
        const savedCoachEnabled = await getSetting('coachEnabled');
        setCoachEnabled(savedCoachEnabled !== undefined ? savedCoachEnabled : true);
        setHrRestSetting((await getSetting('hrRest')) || null);
        setHrMaxSetting((await getSetting('hrMax')) || null);
        setHrEnabled((await getSetting('hrEnabled')) === true);

        // Apply settings (use defaults if not set)
        setVoiceEnabled(savedVoiceEnabled !== undefined ? savedVoiceEnabled : true);
        setCountdownEnabled(savedCountdownEnabled !== undefined ? savedCountdownEnabled : true);
        setMusicEnabled(savedMusicEnabled !== undefined ? savedMusicEnabled : true);
        setFullWidthAnimation(savedFullWidthAnimation !== undefined ? savedFullWidthAnimation : false);
        setFavoriteMusicTracks(savedMusicFavorites || []);

        // Apply audio settings
        audioManager.setVoiceEnabled(savedVoiceEnabled !== undefined ? savedVoiceEnabled : true);
        audioManager.setCountdownEnabled(savedCountdownEnabled !== undefined ? savedCountdownEnabled : true);
        audioManager.setMusicEnabled(savedMusicEnabled !== undefined ? savedMusicEnabled : true);
        audioManager.setMusicFavorites(savedMusicFavorites || []);

        // Reset selected day to first available
        setSelectedDay(null);
      } catch (err) {
        console.error('Error reloading profile data:', err);
      }
    }

    reloadProfileData();
  }, [activeProfileId, dbReady]);

  // PWA Install prompt handler
  useEffect(() => {
    // Check if already installed
    if (window.matchMedia('(display-mode: standalone)').matches) {
      setIsInstalled(true);
    }

    const handleBeforeInstall = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setInstallPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  // Load available voices for TTS
  useEffect(() => {
    const loadVoices = async () => {
      // Wait a bit for voices to be available
      const checkVoices = () => {
        const voices = audioManager.getAvailableVoices();
        if (voices.length > 0) {
          setAvailableVoices(voices);
          // Load saved voice preference
          if (dbReady) {
            getSetting('selectedVoice').then(savedVoice => {
              if (savedVoice) {
                audioManager.setSelectedVoice(savedVoice);
                setSelectedVoice(savedVoice);
              } else {
                setSelectedVoice(audioManager.getCurrentVoiceName());
              }
            });
          }
        }
      };

      // Check immediately
      checkVoices();

      // Also listen for voiceschanged event
      if ('speechSynthesis' in window) {
        window.speechSynthesis.addEventListener('voiceschanged', checkVoices);
        return () => {
          window.speechSynthesis.removeEventListener('voiceschanged', checkVoices);
        };
      }
    };

    loadVoices();
  }, [dbReady]);

  // Wake Lock to prevent screen from turning off during workout (daily or treadmill)
  useEffect(() => {
    const isWorkoutActive = (active && !paused) || (treadmillActive && !treadmillPaused);

    const requestWakeLock = async () => {
      if ('wakeLock' in navigator && isWorkoutActive) {
        try {
          wakeLockRef.current = await navigator.wakeLock.request('screen');
          console.log('Wake Lock attivato');
        } catch (err) {
          console.log('Wake Lock non disponibile:', err.message);
        }
      }
    };

    const releaseWakeLock = async () => {
      if (wakeLockRef.current) {
        await wakeLockRef.current.release();
        wakeLockRef.current = null;
        console.log('Wake Lock rilasciato');
      }
    };

    if (isWorkoutActive) {
      requestWakeLock();
    } else {
      releaseWakeLock();
    }

    // Re-acquire wake lock when page becomes visible again
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && isWorkoutActive) {
        requestWakeLock();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      releaseWakeLock();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [active, paused, treadmillActive, treadmillPaused]);

  // Save current day to IndexedDB
  useEffect(() => {
    if (dbReady && day > 0) {
      setCurrentDay(day);
    }
  }, [day, dbReady]);

  // Auto-scroll timeline to show the next available day
  useEffect(() => {
    if (screen === 'home' && timelineRef.current && workouts.length > 0) {
      const nextDay = completed.length > 0 ? Math.min(Math.max(...completed) + 1, 28) : 1;
      const dayElement = timelineRef.current.querySelector(`[data-day="${nextDay}"]`);
      if (dayElement) {
        // Scroll to center the current day in the viewport
        const container = timelineRef.current;
        const scrollLeft = dayElement.offsetLeft - (container.clientWidth / 2) + (dayElement.clientWidth / 2);
        container.scrollTo({ left: Math.max(0, scrollLeft), behavior: 'smooth' });
      }
    }
  }, [screen, completed, workouts.length, currentPhaseNumber]);

  // Track elapsed time during workout (only during actual exercises, not prep or rest)
  useEffect(() => {
    if (active && !paused && !prep && phase !== 'rest') {
      elapsedIntervalRef.current = setInterval(() => {
        setElapsedTime(prev => {
          const newTime = prev + 1;
          elapsedTimeRef.current = newTime;
          return newTime;
        });
      }, 1000);
    } else {
      if (elapsedIntervalRef.current) {
        clearInterval(elapsedIntervalRef.current);
      }
    }

    return () => {
      if (elapsedIntervalRef.current) {
        clearInterval(elapsedIntervalRef.current);
      }
    };
  }, [active, paused, prep, phase]);

  // Get current workout (una sessione extra in corso prende il posto del giorno del piano)
  const curr = extraSession || workouts.find(w => w.day === day);

  // Get current exercise list based on phase
  const getCurrentExercises = () => {
    if (phase === 'warmup' && selectedWarmup) {
      return selectedWarmup.exercises;
    } else if (phase === 'cooldown' && selectedCooldown) {
      return selectedCooldown.exercises;
    } else if (phase === 'workout') {
      return workoutAdjustment?.exercises || curr?.exercises || [];
    }
    return [];
  };

  const currentExercises = getCurrentExercises();
  const ex = currentExercises[exerciseIdx];
  const next = currentExercises[exerciseIdx + 1];
  const totalDuration = ex?.duration || 40;

  // Get phase label
  const getPhaseLabel = () => {
    switch (phase) {
      case 'warmup': return 'Riscaldamento';
      case 'cooldown': return 'Defaticamento';
      default: return curr?.title || 'Allenamento';
    }
  };

  // Get phase color
  const getPhaseColor = () => {
    switch (phase) {
      case 'warmup': return 'bg-warmup';
      case 'cooldown': return 'bg-cooldown';
      default: return 'bg-workout';
    }
  };

  // Get phase code (warmup/cooldown ID)
  const getPhaseCode = () => {
    switch (phase) {
      case 'warmup': return selectedWarmup?.id || '';
      case 'cooldown': return selectedCooldown?.id || '';
      default: return '';
    }
  };

  // Get prep time based on whether exercise has wrong image (7 extra seconds if wrongImage)
  const getPrepTime = (exercise) => {
    if (!exercise?.exercise_id) return 10;
    if (exercise.prep) return exercise.prep; // sessioni extra: transizioni più brevi tra un esercizio e l'altro
    const hasWrongImage = wrongImageExercises.includes(exercise.exercise_id);
    return hasWrongImage ? 17 : 10;
  };

  // Handle TTS when prep starts
  useEffect(() => {
    if (active && prep && !prepStartedRef.current && ex) {
      prepStartedRef.current = true;
      const hasWrongImage = wrongImageExercises.includes(ex.exercise_id);
      audioManager.onPreparation(ex, hasWrongImage);
    }
    if (!prep) {
      prepStartedRef.current = false;
    }
  }, [active, prep, ex, wrongImageExercises]);

  // Mostra (e, se la voce è attiva, legge) una frase del coach per il momento indicato
  const coachSay = useCallback((trigger, opts = {}) => {
    const text = coachRef.current?.say(trigger, { elapsed: elapsedTimeRef.current, ...opts });
    if (!text) return null;
    setCoachMessage({ text, id: Date.now() });
    audioManager.sayCoach(text);
    return text;
  }, []);

  // Il messaggio del coach sparisce da solo
  useEffect(() => {
    if (!coachMessage) return undefined;
    const t = setTimeout(() => setCoachMessage(null), COACH_SHOW_SECONDS * 1000);
    return () => clearTimeout(t);
  }, [coachMessage]);

  // Coach: all'inizio della preparazione di un esercizio del blocco principale
  const coachPrepRef = useRef(null);
  useEffect(() => {
    if (!active || !prep || phase !== 'workout' || !ex) return;
    const key = `${phase}-${exerciseIdx}`;
    if (coachPrepRef.current === key) return;
    coachPrepRef.current = key;
    const list = currentExercises;
    const diff = (e) => e?.difficulty ?? exercises?.[e?.exercise_id]?.difficulty ?? 0;
    const maxDiff = Math.max(0, ...list.map(diff));
    // "più difficile": il primo con difficoltà massima escludendo primo e ultimo esercizio (hanno già la loro frase)
    const hardestIdx = list.findIndex((e, i) => i > 0 && i < list.length - 1 && diff(e) === maxDiff);
    if (exerciseIdx === 0) coachSay('start');
    else if (exerciseIdx === list.length - 1 && list.length > 1) coachSay('lastExercise');
    else if (maxDiff >= 3 && exerciseIdx === hardestIdx) coachSay('hardest');
  }, [active, prep, phase, exerciseIdx, ex, currentExercises, exercises, coachSay]);

  // Speak exercise description when exercise starts (prep ends)
  const exerciseStartedRef = useRef(false);
  useEffect(() => {
    if (active && !prep && phase !== 'rest' && ex && !exerciseStartedRef.current) {
      exerciseStartedRef.current = true;
      audioManager.onExerciseStart(ex);
    }
    if (prep) {
      exerciseStartedRef.current = false;
    }
  }, [active, prep, phase, ex]);

  // Start music when workout starts
  useEffect(() => {
    if (active && !workoutStartedRef.current) {
      workoutStartedRef.current = true;
      audioManager.startWorkout();
    }
    if (!active && workoutStartedRef.current) {
      workoutStartedRef.current = false;
    }
  }, [active]);

  // Prep timer
  useEffect(() => {
    if (active && prep && !paused && prepTimer > 0) {
      const interval = setInterval(() => {
        setPrepTimer(p => {
          // Trigger "GO" at 2 seconds before end
          audioManager.onPrepTick(p);

          if (p <= 1) {
            setPrep(false);
            setTimer(currentExercises[exerciseIdx]?.duration || 40);
            return 10;
          }
          return p - 1;
        });
      }, 1000);
      return () => clearInterval(interval);
    }
  }, [active, prep, paused, prepTimer, exerciseIdx, currentExercises]);

  // Handle moving to next phase
  const moveToNextPhase = useCallback(() => {
    if (phase === 'warmup') {
      // Move to main workout
      const nextExercise = curr?.exercises?.[0];
      setPhase('workout');
      setExerciseIdx(0);
      setPrep(true);
      setPrepTimer(getPrepTime(nextExercise));
    } else if (phase === 'workout') {
      if (!selectedCooldown?.exercises?.length) {
        // Nessun defaticamento (giorni leggeri/recupero): fine allenamento
        setActive(false);
        setCoachMessage(null);
        setCoachEndText(coachRef.current?.end({ test: curr?.image === 'test' }) || null);
        audioManager.finishWorkout(elapsedTimeRef.current);
        setScreen('done');
        return;
      }
      // Move to cooldown
      const nextExercise = selectedCooldown?.exercises?.[0];
      setPhase('cooldown');
      setExerciseIdx(0);
      setPrep(true);
      setPrepTimer(getPrepTime(nextExercise));
    } else if (phase === 'cooldown') {
      // Finish workout
      setActive(false);
      setCoachMessage(null);
      setCoachEndText(coachRef.current?.end({ test: curr?.image === 'test' }) || null);
      audioManager.finishWorkout(elapsedTimeRef.current);
      setScreen('done');
    }
  }, [phase, curr, selectedCooldown, wrongImageExercises]);

  // Execution timer with beep countdown
  useEffect(() => {
    if (active && !prep && !paused && phase !== 'rest' && timer > 0) {
      const interval = setInterval(() => {
        setTimer(p => {
          // Play beep for last 4 seconds
          if (p <= 4 && p >= 1) {
            audioManager.onExerciseTick(p);
          }
          // Coach: ultimi 10 secondi di una tenuta (solo blocco principale, tenute da almeno 25 s)
          if (p === 11 && phase === 'workout' && isHoldExercise(ex) && (ex?.duration || 0) >= 25 && exerciseIdx < currentExercises.length - 2) {
            coachSay('holdLast10', { key: `hold-${exerciseIdx}` });
          }

          if (p <= 1) {
            // Track completed exercise
            const completedEx = currentExercises[exerciseIdx];
            if (completedEx) {
              setCompletedExercises(prev => ({
                ...prev,
                [phase]: [...prev[phase], { name: completedEx.name, duration: completedEx.duration }]
              }));
            }

            // Test di fase: fermati e chiedi quante ripetizioni/secondi (l'avanzamento avviene al salvataggio)
            if (phase === 'workout' && curr?.image === 'test' && completedEx) {
              setTestInput(prevTestResults?.[completedEx.exercise_id] ?? 10);
              setTestEntry({ exercise: completedEx, hasNext: exerciseIdx < currentExercises.length - 1, nextIdx: exerciseIdx + 1 });
              return 0;
            }

            const hasNext = exerciseIdx < currentExercises.length - 1;
            if (hasNext) {
              const nextIdx = exerciseIdx + 1;
              // Check if we're at the midpoint of workout phase and haven't taken rest
              const midpoint = Math.floor(currentExercises.length / 2);
              if (phase === 'workout' && nextIdx === midpoint && !midWorkoutRestTaken) {
                setMidWorkoutRestTaken(true);
                setPhase('rest');
                setRestTimer(30);
                audioManager.onRestStart();
                coachSay('halfway', { force: true });
                return currentExercises[nextIdx]?.duration || 40;
              }
              const nextExercise = currentExercises[nextIdx];
              setExerciseIdx(nextIdx);
              setPrep(true);
              setPrepTimer(getPrepTime(nextExercise));
            } else {
              // End of current phase, move to next
              moveToNextPhase();
            }
            return currentExercises[exerciseIdx + 1]?.duration || 40;
          }
          return p - 1;
        });
      }, 1000);
      return () => clearInterval(interval);
    }
  }, [active, prep, paused, timer, exerciseIdx, currentExercises, moveToNextPhase, phase, midWorkoutRestTaken, wrongImageExercises, curr, prevTestResults, ex, coachSay]);

  // Salva il valore del test e avanza all'esercizio successivo
  const submitTestEntry = () => {
    if (!testEntry) return;
    const value = Math.max(0, Math.round(Number(testInput) || 0));
    const next = { ...testResults, [testEntry.exercise.exercise_id]: value };
    setTestResults(next);
    setSetting(`phaseTest-${currentPhaseNumber}-${day}`, next).catch(() => {});
    const { hasNext, nextIdx } = testEntry;
    setTestEntry(null);
    if (hasNext) {
      const nx = currentExercises[nextIdx];
      setExerciseIdx(nextIdx);
      setPrep(true);
      setPrepTimer(getPrepTime(nx));
      setTimer(nx?.duration || 60);
    } else {
      moveToNextPhase();
    }
  };

  // Rest timer for mid-workout pause
  useEffect(() => {
    if (active && phase === 'rest' && restTimer > 0) {
      const interval = setInterval(() => {
        setRestTimer(p => {
          if (p <= 1) {
            // Rest done, continue workout
            const nextExercise = currentExercises[exerciseIdx + 1];
            setPhase('workout');
            setExerciseIdx(prev => prev + 1);
            setPrep(true);
            setPrepTimer(getPrepTime(nextExercise));
            audioManager.onResume();
            return 30;
          }
          return p - 1;
        });
      }, 1000);
      return () => clearInterval(interval);
    }
  }, [active, phase, restTimer, currentExercises, exerciseIdx, wrongImageExercises]);

  // Handle pause/resume audio
  useEffect(() => {
    if (paused) {
      audioManager.onPause();
    } else if (active) {
      audioManager.onResume();
    }
  }, [paused, active]);

  // Auto-select first treadmill program when programs are loaded
  useEffect(() => {
    if (treadmillPrograms.length > 0 && !selectedTreadmillProgram) {
      setSelectedTreadmillProgram(treadmillPrograms[0]);
    }
  }, [treadmillPrograms, selectedTreadmillProgram]);

  // Save treadmill session when completed
  useEffect(() => {
    if (treadmillSessionToSave) {
      const saveAndReload = async () => {
        await saveTreadmillSession(
          treadmillSessionToSave.programId,
          treadmillSessionToSave.programName,
          treadmillSessionToSave.week,
          treadmillSessionToSave.duration,
          treadmillSessionToSave.calories,
          treadmillSessionToSave.distance || 0,
          treadmillSessionToSave.completed !== false,
          getTreadmillSession(
            treadmillPrograms.find(p => p.id === treadmillSessionToSave.programId),
            treadmillSessionToSave.week,
            treadmillSessionToSave.sessionIndex ?? 0
          )?.name || null,
          { startedAt: treadmillSessionToSave.startedAt, hr: treadmillSessionToSave.hr || null }
        );
        const updated = await getTreadmillSessions();
        setTreadmillCompletedSessions(updated);
        setTreadmillNotice({
          kind: treadmillSessionToSave.completed !== false ? 'completed' : 'partial',
          duration: treadmillSessionToSave.duration,
          distance: treadmillSessionToSave.distance || 0,
          hr: treadmillSessionToSave.hr || null
        });
        setTreadmillSessionToSave(null);
      };
      saveAndReload();
    }
  }, [treadmillSessionToSave]);

  // ===== Tapis: uscita anticipata, checkpoint e recupero =====
  treadmillSelRef.current = {
    programId: selectedTreadmillProgram?.id,
    programName: selectedTreadmillProgram?.name,
    week: selectedTreadmillWeek,
    sessionIndex: selectedTreadmillSession
  };

  // Apre la conferma di uscita mettendo in pausa (tasto X o tasto indietro del telefono)
  const requestTreadmillExit = () => {
    if (showTreadmillExitConfirm) return;
    treadmillPausedBeforeExitRef.current = treadmillPaused;
    if (!treadmillPaused) {
      setTreadmillPaused(true);
      audioManager.onPause();
    }
    setShowTreadmillExitConfirm(true);
  };
  const requestTreadmillExitRef = useRef(null);
  requestTreadmillExitRef.current = requestTreadmillExit;

  const cancelTreadmillExit = () => {
    setShowTreadmillExitConfirm(false);
    if (!treadmillPausedBeforeExitRef.current) {
      setTreadmillPaused(false);
      audioManager.onResume();
    }
  };

  // Termina in anticipo: quello che è stato fatto resta nello storico come sessione parziale
  const endTreadmillEarly = () => {
    const elapsed = treadmillElapsedRef.current;
    if (elapsed >= TREADMILL_MIN_SAVE_SECONDS) {
      setTreadmillSessionToSave({
        ...treadmillSelRef.current,
        startedAt: treadmillStartedAtRef.current,
        hr: hrAccRef.current?.summary() || null,
        duration: elapsed,
        calories: treadmillCaloriesRef.current,
        distance: treadmillDistanceRef.current,
        completed: false
      });
    } else {
      setTreadmillNotice({ kind: 'tooShort', duration: elapsed, distance: 0 });
    }
    setShowTreadmillExitConfirm(false);
    setTreadmillActive(false);
    setTreadmillPaused(false);
    setCoachMessage(null);
    audioManager.music.stop();
    setScreen('treadmill');
  };

  // Checkpoint: durante la sessione il progresso viene scritto ogni 5 secondi (e quando l'app va in
  // background), così se l'app viene chiusa o il telefono la termina il lavoro fatto non si perde.
  const writeTreadmillCheckpoint = useCallback(() => {
    if (!treadmillStartedAtRef.current) return;
    setSetting('treadmillInProgress', {
      ...treadmillSelRef.current,
      startedAt: treadmillStartedAtRef.current,
      updatedAt: new Date().toISOString(),
      duration: treadmillElapsedRef.current,
      calories: treadmillCaloriesRef.current,
      distance: treadmillDistanceRef.current,
      hr: hrAccRef.current?.summary() || null
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!treadmillActive) return undefined;
    writeTreadmillCheckpoint();
    const interval = setInterval(writeTreadmillCheckpoint, 5000);
    const onHide = () => { if (document.visibilityState === 'hidden') writeTreadmillCheckpoint(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', writeTreadmillCheckpoint);
    return () => {
      // Fine regolare (completata o terminata dall'utente): il checkpoint non serve più
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', writeTreadmillCheckpoint);
      treadmillStartedAtRef.current = null;
      setSetting('treadmillInProgress', null).catch(() => {});
    };
  }, [treadmillActive, writeTreadmillCheckpoint]);

  // Recupero all'avvio: un checkpoint rimasto significa che l'app si è chiusa a metà sessione
  useEffect(() => {
    if (treadmillPrograms.length === 0 || treadmillStartedAtRef.current || treadmillRecoveringRef.current) return;
    treadmillRecoveringRef.current = true;
    (async () => {
      try {
        const cp = await getSetting('treadmillInProgress');
        if (!cp) return;
        await setSetting('treadmillInProgress', null);
        if (!cp.startedAt || (cp.duration || 0) < TREADMILL_MIN_SAVE_SECONDS) return;
        const existing = await getTreadmillSessions();
        if (existing.some(x => x.startedAt && x.startedAt === cp.startedAt)) return; // già registrata
        const program = treadmillPrograms.find(p => p.id === cp.programId);
        await saveTreadmillSession(
          cp.programId,
          cp.programName || program?.name,
          cp.week,
          cp.duration,
          cp.calories || 0,
          cp.distance || 0,
          false,
          getTreadmillSession(program, cp.week, cp.sessionIndex ?? 0)?.name || null,
          { startedAt: cp.startedAt, date: cp.updatedAt, recovered: true, hr: cp.hr || null }
        );
        setTreadmillCompletedSessions(await getTreadmillSessions());
        setTreadmillNotice({ kind: 'recovered', duration: cp.duration, distance: cp.distance || 0 });
      } catch (e) {
        console.error('Recupero sessione tapis non riuscito:', e);
      } finally {
        treadmillRecoveringRef.current = false;
      }
    })();
  }, [treadmillPrograms, userProfile?.id]);

  // Battito: un campione al secondo mentre una seduta è in corso (non in pausa)
  const hrSessionRunning = (active && !paused && screen === 'workout') || (treadmillActive && !treadmillPaused);
  const hrIntervalProgram = treadmillActive && selectedTreadmillProgram?.id === 'hiit_intervals';
  useEffect(() => {
    if (!hrSessionRunning || hr.status !== 'connected') return undefined;
    const interval = setInterval(() => {
      if (!heartRateMonitor.fresh()) return;
      const bpm = heartRateMonitor.bpm;
      hrAccRef.current?.add(bpm);
      // Sicurezza: battito vicino al massimo per 20 secondi di fila (non negli intervalli intensi, dove è previsto)
      hrHighRef.current = hrReserve(bpm, hrProfileRef.current) >= 0.9 ? hrHighRef.current + 1 : 0;
      if (hrHighRef.current === 20 && !hrIntervalProgram && Date.now() - hrWarnAtRef.current > 180000) {
        hrWarnAtRef.current = Date.now();
        const text = 'Battito molto alto: rallenta e riprendi fiato.';
        setCoachMessage({ text, id: Date.now() });
        audioManager.sayCoach(text);
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [hrSessionRunning, hr.status, hrIntervalProgram]);

  // Treadmill workout timer
  useEffect(() => {
    if (treadmillActive && !treadmillPaused && treadmillSegmentTimer > 0) {
      const interval = setInterval(() => {
        setTreadmillSegmentTimer(prev => {
          // Coach: metà di un tratto lungo, ultimo minuto di corsa, traguardi di corsa continua
          const coachSeg = getTreadmillSession(selectedTreadmillProgram, selectedTreadmillWeek, selectedTreadmillSession, treadmillIncline !== false)?.segments?.[treadmillSegmentIndex];
          if (coachSeg) {
            const isRun = /Corsa/.test(coachSeg.activity);
            const milestone = isRun ? runMilestone(coachSeg.duration) : null;
            const el = treadmillElapsedRef.current;
            if (prev === Math.ceil(coachSeg.duration / 2) && coachSeg.duration >= 480) {
              coachSay(isRun ? 'runMid' : 'walkMid', { elapsed: el, key: `mid-${treadmillSegmentIndex}` });
            } else if (prev === 61 && isRun && coachSeg.duration >= 180 && !milestone) {
              coachSay('runLastMinute', { elapsed: el, key: `last-${treadmillSegmentIndex}` });
            } else if (prev === 2 && milestone) {
              coachSay('milestone', { elapsed: el, force: true, key: `milestone-${milestone}`, variant: milestone });
            }
          }

          // 5-second warning before segment ends
          if (prev === 6 && voiceEnabled && 'speechSynthesis' in window) {
            const segments = getTreadmillSession(selectedTreadmillProgram, selectedTreadmillWeek, selectedTreadmillSession, treadmillIncline !== false)?.segments || [];
            if (treadmillSegmentIndex < segments.length - 1) {
              const nextSeg = segments[treadmillSegmentIndex + 1];
              speechSynthesis.speak(new SpeechSynthesisUtterance(`Preparati! Tra 5 secondi: ${nextSeg.speed} chilometri orari${nextSeg.incline ? `, pendenza ${nextSeg.incline} per cento` : ''}`));
            } else {
              speechSynthesis.speak(new SpeechSynthesisUtterance('Ultimi 5 secondi! Stai per finire'));
            }
          }

          if (prev <= 1) {
            // Move to next segment
            const segments = getTreadmillSession(selectedTreadmillProgram, selectedTreadmillWeek, selectedTreadmillSession, treadmillIncline !== false)?.segments || [];

            if (treadmillSegmentIndex < segments.length - 1) {
              const nextIndex = treadmillSegmentIndex + 1;
              setTreadmillSegmentIndex(nextIndex);
              // Announce next segment
              if (voiceEnabled && 'speechSynthesis' in window) {
                speechSynthesis.speak(new SpeechSynthesisUtterance(speakTreadmillSegment(segments[nextIndex])));
              }
              return segments[nextIndex].duration;
            } else {
              // Workout complete - save session using refs for current values
              const programToSave = selectedTreadmillProgram;
              setTreadmillSessionToSave({
                programId: programToSave?.id,
                programName: programToSave?.name,
                week: selectedTreadmillWeek,
                sessionIndex: selectedTreadmillSession,
                startedAt: treadmillStartedAtRef.current,
                hr: hrAccRef.current?.summary() || null,
                duration: treadmillElapsedRef.current + 1, // il secondo in corso è l'ultimo
                calories: treadmillCaloriesRef.current,
                distance: treadmillDistanceRef.current,
                completed: true
              });
              setTreadmillActive(false);
              audioManager.music.stop();
              setScreen('treadmill');
              return 0;
            }
          }
          return prev - 1;
        });

        // Update total elapsed and calories
        setTreadmillTotalElapsed(prev => {
          const newVal = prev + 1;
          treadmillElapsedRef.current = newVal;
          return newVal;
        });
        // Estimate calories with the ACSM metabolic equation (weight + speed + incline)
        setTreadmillCalories(() => {
          const segments = getTreadmillSession(selectedTreadmillProgram, selectedTreadmillWeek, selectedTreadmillSession, treadmillIncline !== false)?.segments || [];
          const currentSeg = segments[treadmillSegmentIndex];
          // Con il battito collegato le calorie seguono lo sforzo reale; altrimenti velocità e pendenza del piano
          const liveBpm = heartRateMonitor.fresh() ? heartRateMonitor.bpm : null;
          treadmillCaloriesFloatRef.current += liveBpm
            ? hrKcalPerSecond(liveBpm, hrProfileRef.current)
            : treadmillKcalPerSecond(currentSeg, userProfile?.weight);
          const rounded = Math.round(treadmillCaloriesFloatRef.current);
          treadmillCaloriesRef.current = rounded;
          return rounded;
        });
        // Distanza percorsa (km) = velocita(km/h) * (1s / 3600)
        setTreadmillDistance(() => {
          const segments = getTreadmillSession(selectedTreadmillProgram, selectedTreadmillWeek, selectedTreadmillSession, treadmillIncline !== false)?.segments || [];
          const speed = segments[treadmillSegmentIndex]?.speed || 0;
          treadmillDistanceRef.current += speed / 3600;
          return treadmillDistanceRef.current;
        });
      }, 1000);

      return () => clearInterval(interval);
    }
  }, [treadmillActive, treadmillPaused, treadmillSegmentTimer, treadmillSegmentIndex, selectedTreadmillProgram, selectedTreadmillWeek, selectedTreadmillSession, treadmillIncline, voiceEnabled, userProfile?.weight, coachSay]);

  // Select random warmup/cooldown based on day focus
  const selectWarmupCooldown = useCallback((dayNum, theme) => {
    if (!warmupCooldownData) return { warmup: null, cooldown: null };

    const focus = THEME_FOCUS[theme] || DAY_FOCUS_MAP[dayNum] || 'full_body';

    const availableWarmups = warmupCooldownData.warmups.filter(w => w.focus === focus);
    const availableCooldowns = warmupCooldownData.cooldowns.filter(c => c.focus === focus);

    const randomWarmup = availableWarmups[Math.floor(Math.random() * availableWarmups.length)];
    const randomCooldown = availableCooldowns[Math.floor(Math.random() * availableCooldowns.length)];

    // Enrich warmup exercises
    const enrichWarmup = randomWarmup ? {
      ...randomWarmup,
      exercises: randomWarmup.exercises.map(ex => ({
        ...exercises[ex.exercise_id],
        exercise_id: ex.exercise_id,
        duration: ex.duration
      }))
    } : null;

    // Enrich cooldown exercises
    const enrichCooldown = randomCooldown ? {
      ...randomCooldown,
      exercises: randomCooldown.exercises.map(ex => ({
        ...exercises[ex.exercise_id],
        exercise_id: ex.exercise_id,
        duration: ex.duration
      }))
    } : null;

    return { warmup: enrichWarmup, cooldown: enrichCooldown };
  }, [warmupCooldownData, exercises]);

  // Phase helper functions
  const isPhaseUnlocked = useCallback((phaseNumber) => {
    if (phaseNumber === 1) return true;
    return completedPhases.includes(phaseNumber - 1);
  }, [completedPhases]);

  const handlePhaseChange = useCallback(async (phaseNumber) => {
    // Allow viewing any phase, but workouts can only be started if phase is unlocked
    // (handled in detail screen)
    await setCurrentPhase(phaseNumber);
    setCurrentPhaseNumber(phaseNumber);

    // Reload workouts for the new phase
    const phaseFile = phases.find(p => p.number === phaseNumber)?.fileName;
    if (phaseFile) {
      try {
        const workoutsRes = await fetch(`${import.meta.env.BASE_URL}${phaseFile}`);
        const workoutsData = await workoutsRes.json();

        // Enrich workouts with exercise data
        const enrichedWorkouts = workoutsData.days.map(workout => ({
          ...workout,
          exercises: workout.exercises.map(ex => ({
            ...exercises[ex.exercise_id],
            exercise_id: ex.exercise_id,
            duration: ex.duration
          }))
        }));

        setWorkouts(enrichedWorkouts);

        // Reload progress for the new phase
        const completedDays = await getCompletedDaysForPhase(phaseNumber);
        setCompleted(completedDays);
        setSelectedDay(null);
        setDay(1);
      } catch (error) {
        console.error('Error loading phase workouts:', error);
      }
    }
  }, [phases, exercises]);

  // Mark day as completed - now triggers post-workout feedback
  const handleComplete = useCallback(async () => {
    // Sessione extra: nessun feedback, non tocca il piano dei 28 giorni
    if (extraSession) {
      await finishExtraSessionRef.current?.(true);
      return;
    }
    // If onboarding is completed, show post-workout feedback first
    if (onboardingCompleted && userProfile) {
      startPostWorkoutFeedback();
    } else {
      // Skip feedback if no profile (legacy behavior)
      await finishWorkoutAfterFeedback();
    }
  }, [onboardingCompleted, userProfile, startPostWorkoutFeedback, extraSession]);

  // Called after post-workout feedback is complete or skipped
  const finishWorkoutAfterFeedback = useCallback(async () => {
    // Save workout to history with exercise details
    const workoutTitle = curr?.title || `Giorno ${day}`;
    await addWorkoutHistory(day, elapsedTimeRef.current, workoutTitle, completedExercises, curr?.image || null, hrAccRef.current?.summary() || null);

    // Update history state
    const history = await getWorkoutHistory(60);
    setWorkoutHistory(history);

    // Save complete session to new DB if profile exists
    if (onboardingCompleted && userProfile) {
      try {
        await saveCompleteSession({
          day,
          workoutTitle,
          duration: elapsedTimeRef.current,
          exerciseDetails: completedExercises
        });
        await refreshStats();
      } catch (error) {
        console.error('Error saving session:', error);
      }
    }

    let updatedCompleted = completed;
    if (!completed.includes(day)) {
      await markDayCompleted(day, currentPhaseNumber);
      updatedCompleted = [...completed, day];
      setCompleted(updatedCompleted);
    }

    // Check if phase is completed (all 28 days)
    if (updatedCompleted.length === 28 && !completedPhases.includes(currentPhaseNumber)) {
      await markPhaseCompleted(currentPhaseNumber);
      setCompletedPhasesState([...completedPhases, currentPhaseNumber]);

      // Show modal if next phase exists
      if (phases.some(p => p.number === currentPhaseNumber + 1)) {
        setShowPhaseModal(true);
      }
    }

    setDay(Math.min(day + 1, 28));
    setScreen('home');
    setExerciseIdx(0);
    setElapsedTime(0);
    elapsedTimeRef.current = 0;
    setPhase('warmup');
    setSelectedWarmup(null);
    setSelectedCooldown(null);
    setCompletedExercises({ warmup: [], workout: [], cooldown: [] });
    setMidWorkoutRestTaken(false);
    setRestTimer(30);
  }, [day, completed, curr, completedExercises, onboardingCompleted, userProfile, saveCompleteSession, refreshStats, currentPhaseNumber, completedPhases, phases]);

  // Handle post-workout feedback completion
  const handlePostWorkoutComplete = useCallback(async (feedbackData) => {
    await completePostWorkoutFeedback(feedbackData);
    await finishWorkoutAfterFeedback();
  }, [completePostWorkoutFeedback, finishWorkoutAfterFeedback]);

  // Handle post-workout feedback skip
  const handlePostWorkoutSkip = useCallback(async () => {
    skipPostWorkoutFeedback();
    await finishWorkoutAfterFeedback();
  }, [skipPostWorkoutFeedback, finishWorkoutAfterFeedback]);

  // Toggle master audio (mutes everything)
  const toggleAudio = useCallback(() => {
    const newState = audioManager.toggle();
    setAudioEnabled(newState);
  }, []);

  // Toggle individual audio controls (with database persistence)
  const toggleVoice = useCallback(async () => {
    const newState = !voiceEnabled;
    setVoiceEnabled(newState);
    audioManager.setVoiceEnabled(newState);
    await setSetting('voiceEnabled', newState);
  }, [voiceEnabled]);

  const toggleCountdown = useCallback(async () => {
    const newState = !countdownEnabled;
    setCountdownEnabled(newState);
    audioManager.setCountdownEnabled(newState);
    await setSetting('countdownEnabled', newState);
  }, [countdownEnabled]);

  const toggleCoach = useCallback(async () => {
    const newState = !coachEnabled;
    setCoachEnabled(newState);
    await setSetting('coachEnabled', newState);
  }, [coachEnabled]);

  // ===== Battito cardiaco =====
  useEffect(() => heartRateMonitor.subscribe(setHr), []);
  const hrParams = hrProfile({
    birthDate: userProfile?.birthDate,
    weight: userProfile?.weight,
    gender: userProfile?.gender,
    height: userProfile?.height,
    experience: userProfile?.experience,
    hrRest: hrRestSetting,
    hrMax: hrMaxSetting
  });
  hrProfileRef.current = hrParams;
  const connectHeart = (opts) => heartRateMonitor.connect(opts);
  const disconnectHeart = () => heartRateMonitor.disconnect();
  // Con la funzione spenta chip e righe di collegamento non compaiono nelle schermate di allenamento
  const hrUi = hrEnabled ? hr : { status: 'unsupported' };
  const toggleHrEnabled = async () => {
    const next = !hrEnabled;
    setHrEnabled(next);
    if (!next) heartRateMonitor.disconnect();
    await setSetting('hrEnabled', next);
  };
  // da chiamare all'inizio di ogni seduta
  const resetHrSession = () => {
    hrAccRef.current = createHrAccumulator(hrProfileRef.current);
    hrHighRef.current = 0;
  };
  const saveHrSetting = (key, setter) => (raw) => {
    const n = Math.round(Number(raw));
    const value = Number.isFinite(n) && n > 0 ? n : null;
    setter(value);
    setSetting(key, value).catch(() => {});
  };

  const toggleMusic = useCallback(async () => {
    const newState = !musicEnabled;
    setMusicEnabled(newState);
    audioManager.setMusicEnabled(newState);
    await setSetting('musicEnabled', newState);
  }, [musicEnabled]);

  const toggleFullWidthAnimation = useCallback(async () => {
    const newState = !fullWidthAnimation;
    setFullWidthAnimation(newState);
    await setSetting('fullWidthAnimation', newState);
  }, [fullWidthAnimation]);

  const handleVoiceChange = useCallback(async (voiceName) => {
    audioManager.setSelectedVoice(voiceName);
    setSelectedVoice(voiceName);
    await setSetting('selectedVoice', voiceName);
  }, []);

  // Toggle music track favorite
  const toggleMusicFavorite = useCallback(async (filename) => {
    const newFavorites = favoriteMusicTracks.includes(filename)
      ? favoriteMusicTracks.filter(f => f !== filename)
      : [...favoriteMusicTracks, filename];

    setFavoriteMusicTracks(newFavorites);
    audioManager.setMusicFavorites(newFavorites);
    await setSetting('musicFavorites', newFavorites);
  }, [favoriteMusicTracks]);

  // Preview music track
  const handlePreviewTrack = useCallback((filename) => {
    if (previewingTrack === filename) {
      audioManager.stopMusicPreview();
      setPreviewingTrack(null);
    } else {
      audioManager.previewMusicTrack(filename);
      setPreviewingTrack(filename);
    }
  }, [previewingTrack]);

  // Stop preview when leaving music selection screen
  const closeMusicSelection = useCallback(() => {
    audioManager.stopMusicPreview();
    setPreviewingTrack(null);
    window.history.back();
  }, []);

  // Toggle wrong image exercise (debug feature)
  const toggleWrongImageExercise = useCallback(async (exerciseKey) => {
    const newList = wrongImageExercises.includes(exerciseKey)
      ? wrongImageExercises.filter(k => k !== exerciseKey)
      : [...wrongImageExercises, exerciseKey];

    setWrongImageExercises(newList);
    await setGlobalSetting('wrongImageExercises', newList);
  }, [wrongImageExercises]);

  // Get tip text based on exercise type - returns null if no specific tip
  const getTipText = (type) => {
    const tips = {
      plank: 'Mantieni il corpo in linea retta',
      push: 'Scendi lentamente, spingi con forza',
      squat: 'Scendi in 3 secondi, ginocchia in linea con i piedi',
      quadriceps: 'Scendi in 3 secondi, risali deciso',
      back: 'Stacca piano, tieni un secondo in alto',
      core: 'Mantieni il core contratto',
      cardio: 'Mantieni un ritmo costante',
      glutes: 'Stringi i glutei in alto',
      stretching: 'Respira profondamente',
      warmup: 'Preparati al meglio',
      cooldown: 'Rilassati e respira'
    };
    return tips[type] || null;
  };

  // Save exercise edits
  const saveExerciseEdit = (exerciseId, updatedData) => {
    const newCustomExercises = {
      ...customExercises,
      [exerciseId]: {
        ...(customExercises[exerciseId] || {}),
        ...updatedData
      }
    };
    setCustomExercises(newCustomExercises);
    localStorage.setItem('customExercises', JSON.stringify(newCustomExercises));

    // Update exercises state
    setExercises(prev => ({
      ...prev,
      [exerciseId]: {
        ...prev[exerciseId],
        ...updatedData
      }
    }));

    // Update selected exercise if it's the one being edited
    if (selectedExercise && selectedExercise.exerciseKey === exerciseId) {
      setSelectedExercise(prev => ({
        ...prev,
        ...updatedData
      }));
    }

    setEditingExercise(null);
  };

  // Export exercises to JSON
  const exportExercisesToJson = () => {
    const exportData = {};
    Object.entries(exercises).forEach(([key, ex]) => {
      exportData[key] = {
        id: ex.id,
        name: ex.name,
        description: ex.description,
        muscles: ex.muscles,
        type: ex.type,
        difficulty: ex.difficulty,
        gif: ex.gif,
        wrongImage: wrongImageExercises.includes(key)
      };
    });

    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'exercises.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Start workout handler - now triggers pre-workout assessment first
  // Minimo vitale: 1 giro dei 5 pattern, senza check-in né defaticamento (~8 min)
  const startMinimalWorkout = () => {
    setWorkoutAdjustment({
      level: 'minimal',
      label: 'Minimo vitale',
      icon: '',
      description: 'Versione ridotta: 1 giro dei 5 pattern',
      durationFactor: 1,
      exercises: (curr?.exercises || []).slice(0, 5),
      changes: []
    });
    beginWorkoutAfterAssessment(true);
  };

  const startWorkout = () => {
    setWorkoutAdjustment(null);
    // Giorni leggeri/recupero: niente check-in, si parte subito
    if (curr?.image === 'light' || curr?.image === 'recovery') {
      beginWorkoutAfterAssessment();
      return;
    }
    // If onboarding is completed and user has a profile, show pre-workout assessment
    if (onboardingCompleted && userProfile) {
      startPreWorkoutAssessment();
    } else {
      // Skip assessment if no profile (legacy behavior)
      beginWorkoutAfterAssessment();
    }
  };

  // Called after pre-workout assessment is complete or skipped
  const beginWorkoutAfterAssessment = (minimal, tone = 'normal') => {
    // Select warmup and cooldown for this day
    const theme = curr?.image;
    const lightDay = theme === 'light' || theme === 'recovery';

    // Coach: tace nei giorni leggeri/recupero; "minimo vitale" solo frase finale; energia bassa = tono morbido
    coachRef.current = createCoach({
      enabled: coachEnabled && !lightDay,
      tone: minimal === true ? 'minimal' : tone,
      name: userProfile?.name || '',
    });
    setCoachMessage(null);
    setCoachEndText(null);
    resetHrSession();
    const { warmup, cooldown } = lightDay
      ? { warmup: null, cooldown: null }
      : selectWarmupCooldown(day, theme);
    setSelectedWarmup(warmup);
    // Minimo vitale: niente defaticamento, si chiude subito dopo il giro
    setSelectedCooldown(minimal === true ? null : cooldown);

    // Test di fase: carica il test di confronto (iniziale della stessa fase, o finale della fase precedente)
    setTestResults({});
    setTestEntry(null);
    setPrevTestResults(null);
    if (theme === 'test') {
      const cmpKey = day === 5
        ? (currentPhaseNumber > 1 ? `phaseTest-${currentPhaseNumber - 1}-26` : null)
        : `phaseTest-${currentPhaseNumber}-5`;
      if (cmpKey) getSetting(cmpKey).then(v => setPrevTestResults(v || null)).catch(() => {});
    }

    // Giorni leggeri/recupero: niente riscaldamento/defaticamento, si parte dal blocco principale
    const firstExercise = lightDay ? curr?.exercises?.[0] : warmup?.exercises?.[0];

    setActive(true);
    setPhase(lightDay ? 'workout' : 'warmup');
    setPrep(true);
    setPrepTimer(getPrepTime(firstExercise));
    setExerciseIdx(0);
    setElapsedTime(0);
    elapsedTimeRef.current = 0;
    setCompletedExercises({ warmup: [], workout: [], cooldown: [] });
    setMidWorkoutRestTaken(false);
    setRestTimer(30);
    setPaused(false); // Reset pause state for new workout
    setScreen('workout');
  };

  // ===== Sessioni extra =====
  // Avvia una sessione extra: niente check-in, riscaldamento/defaticamento già inclusi nella sequenza
  const startExtraSession = (family, session) => {
    const list = (session.exercises || [])
      .filter(ex => exercises[ex.exercise_id])
      .map(ex => ({
        ...exercises[ex.exercise_id],
        exercise_id: ex.exercise_id,
        duration: ex.duration,
        ...(ex.prep ? { prep: ex.prep } : {}),
        ...(ex.label ? { name: ex.label } : {}),
        ...(ex.cue ? { description: ex.cue } : {}),
        ...(ex.prepLabel ? { prepLabel: ex.prepLabel } : {}),
        ...(ex.pace ? { pace: ex.pace } : {})
      }));
    if (list.length === 0) return;
    setExtraSession({
      isExtra: true,
      id: session.id,
      familyId: family.id,
      familyName: family.name,
      title: session.name,
      image: family.theme || 'cardio',
      met: session.met || family.met || 4,
      countsAsActive: (session.countsAsActive ?? family.countsAsActive) !== false,
      exercises: list
    });
    setWorkoutAdjustment(null);
    setSelectedWarmup(null);
    setSelectedCooldown(null);
    setTestResults({});
    setTestEntry(null);
    setPrevTestResults(null);
    setExtraNotice(null);
    resetHrSession();
    coachRef.current = createCoach({ enabled: coachEnabled && family.coach === true, tone: 'normal', name: userProfile?.name || '' });
    setCoachMessage(null);
    setCoachEndText(null);
    setActive(true);
    setPhase('workout');
    setPrep(true);
    setPrepTimer(getPrepTime(list[0]));
    setExerciseIdx(0);
    setElapsedTime(0);
    elapsedTimeRef.current = 0;
    setCompletedExercises({ warmup: [], workout: [], cooldown: [] });
    setMidWorkoutRestTaken(true); // nessuna pausa automatica a metà: i recuperi sono già nella sequenza
    setRestTimer(30);
    setPaused(false);
    setScreen('workout');
  };

  // Chiude una sessione extra (completata o interrotta) e la registra senza toccare il piano dei 28 giorni
  const finishExtraSession = async (completedAll) => {
    const session = extraSession;
    const elapsed = elapsedTimeRef.current;
    if (session && (completedAll || elapsed >= 30)) {
      const weight = userProfile?.weight > 0 ? userProfile.weight : 70;
      const hrSum = hrAccRef.current?.summary() || null;
      // con il battito collegato per gran parte della seduta le calorie vengono dal battito, altrimenti dalla tabella
      const calories = hrCovers(hrSum, elapsed) ? hrSum.kcal : Math.round((session.met * 3.5 * weight) / 200 * (elapsed / 60));
      try {
        await saveExtraSession({
          hr: hrSum,
          extraId: session.id,
          familyId: session.familyId,
          title: session.title,
          duration: elapsed,
          calories,
          countsAsActive: session.countsAsActive,
          completed: completedAll
        });
        setExtraCompletedSessions(await getExtraSessions());
        setExtraNotice({ kind: completedAll ? 'completed' : 'partial', title: session.title, duration: elapsed, hr: hrSum });
      } catch (error) {
        console.error('Errore nel salvataggio della sessione extra:', error);
      }
    } else if (session) {
      setExtraNotice({ kind: 'tooShort', title: session.title, duration: elapsed });
    }
    setActive(false);
    setPaused(false);
    setCoachMessage(null);
    setCoachEndText(null);
    setExtraSession(null);
    setScreen('extras');
    setExerciseIdx(0);
    setElapsedTime(0);
    elapsedTimeRef.current = 0;
    setPhase('warmup');
    setCompletedExercises({ warmup: [], workout: [], cooldown: [] });
    setMidWorkoutRestTaken(false);
    setRestTimer(30);
  };
  const finishExtraSessionRef = useRef(null);
  finishExtraSessionRef.current = finishExtraSession;

  // Handle pre-workout assessment completion
  const handlePreWorkoutComplete = (assessmentData) => {
    const result = completePreWorkoutAssessment(assessmentData);
    // Adapt today's workout to the readiness score using difficulty weights
    const score = assessmentData?.readinessScore ?? result?.score;
    setWorkoutAdjustment(adaptWorkoutToReadiness(curr?.exercises, exercises, score, assessmentData?.domsAreas));
    beginWorkoutAfterAssessment(false, score != null && getReadinessLevel(score) === 'low' ? 'soft' : 'normal');
  };

  // Handle pre-workout assessment skip
  const handlePreWorkoutSkip = () => {
    skipPreWorkoutAssessment();
    beginWorkoutAfterAssessment();
  };

  // Show exit confirmation during workout
  const handleExitClick = () => {
    setPaused(true);
    setShowExitConfirm(true);
  };

  // Cancel exit and resume workout
  const cancelExit = () => {
    setShowExitConfirm(false);
    setPaused(false);
  };

  // Confirm exit workout
  const confirmExit = () => {
    if (extraSession) {
      // Sessione extra interrotta: quello che è stato fatto viene registrato
      setShowExitConfirm(false);
      audioManager.exitWorkout();
      finishExtraSessionRef.current?.(false);
      return;
    }
    setShowExitConfirm(false);
    setActive(false);
    setCoachMessage(null);
    setWorkoutAdjustment(null);
    audioManager.exitWorkout();
    setScreen('detail');
    setElapsedTime(0);
    elapsedTimeRef.current = 0;
    setPhase('warmup');
    setSelectedWarmup(null);
    setSelectedCooldown(null);
    setCompletedExercises({ warmup: [], workout: [], cooldown: [] });
    setMidWorkoutRestTaken(false);
    setRestTimer(30);
  };

  // Exit workout handler (legacy, for non-workout screens)
  const exitWorkout = () => {
    setActive(false);
    audioManager.exitWorkout();
    setScreen('detail');
    setElapsedTime(0);
    elapsedTimeRef.current = 0;
    setPhase('warmup');
    setSelectedWarmup(null);
    setSelectedCooldown(null);
    setCompletedExercises({ warmup: [], workout: [], cooldown: [] });
    setMidWorkoutRestTaken(false);
    setRestTimer(30);
  };

  // Skip to next phase
  const skipToNextPhase = () => {
    moveToNextPhase();
  };

  // Skip rest pause
  const skipRest = () => {
    const nextExercise = currentExercises[exerciseIdx + 1];
    setPhase('workout');
    setExerciseIdx(prev => prev + 1);
    setPrep(true);
    setPrepTimer(getPrepTime(nextExercise));
    setRestTimer(30);
    audioManager.onResume();
  };

  // Install PWA handler
  const handleInstall = async () => {
    if (!installPrompt) return;

    installPrompt.prompt();
    const { outcome } = await installPrompt.userChoice;

    if (outcome === 'accepted') {
      setIsInstalled(true);
    }
    setInstallPrompt(null);
  };

  // Audio toggle button component
  const AudioToggle = () => (
    <button
      onClick={toggleAudio}
      className="audio-toggle"
      type="button"
      aria-label={audioEnabled ? 'Disattiva audio' : 'Attiva audio'}
    >
      {audioEnabled ? <VolumeOnIcon /> : <VolumeOffIcon />}
    </button>
  );

  // Exit Confirmation Modal component
  const ExitConfirmModal = () => (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-[var(--surface)] rounded-2xl p-6 max-w-sm w-full animate-slide-up">
        <div className="text-center mb-6">
          <div className="w-14 h-14 mx-auto mb-4 rounded-full bg-red-50 flex items-center justify-center">
            <svg className="w-7 h-7 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <h3 className="text-lg font-semibold mb-2">Vuoi uscire dall'allenamento?</h3>
          <p className="text-[var(--text-secondary)] text-sm">
            {extraSession
              ? (elapsedTime >= 30 ? 'Quello che hai fatto finora viene registrato.' : 'Meno di 30 secondi: la sessione non verrà registrata.')
              : 'I progressi di questa sessione non verranno salvati.'}
          </p>
        </div>
        <div className="flex gap-3">
          <button
            onClick={cancelExit}
            className="flex-1 btn-secondary py-3"
          >
            Continua
          </button>
          <button
            onClick={confirmExit}
            className="flex-1 bg-red-500 text-white py-3 rounded-xl font-medium hover:bg-red-600 transition-colors"
          >
            Esci
          </button>
        </div>
      </div>
    </div>
  );

  // Profile icon component
  const ProfileIcon = ({ active }) => (
    <svg width="20" height="20" viewBox="0 0 24 24" fill={active ? "currentColor" : "none"} stroke="currentColor" strokeWidth={active ? "0" : "1.5"}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
    </svg>
  );

  // Bottom Navigation component
  const BottomNav = () => (
    <div className="fixed bottom-0 left-0 right-0 bg-[var(--surface)]/95 backdrop-blur-sm border-t border-[var(--border)] px-2 py-1 z-50">
      <div className="flex items-center justify-around max-w-sm mx-auto">
        <button
          onClick={() => { setActiveTab('home'); setScreen('home'); setSelectedDay(null); }}
          className={`flex flex-col items-center py-1 px-4 transition-colors ${activeTab === 'home' ? 'text-[var(--primary)]' : 'text-[var(--text-muted)]'}`}
        >
          <HomeIcon active={activeTab === 'home'} />
          <span className="text-[10px] mt-0.5">{activeTab === 'home' ? 'Home' : ''}</span>
        </button>
        <button
          onClick={() => { setActiveTab('exercises'); navigateTo('exercises'); }}
          className={`flex flex-col items-center py-1 px-4 transition-colors ${activeTab === 'exercises' ? 'text-[var(--primary)]' : 'text-[var(--text-muted)]'}`}
        >
          <ListIcon active={activeTab === 'exercises'} />
          <span className="text-[10px] mt-0.5">{activeTab === 'exercises' ? 'Esercizi' : ''}</span>
        </button>
        <button
          onClick={() => {
            setActiveTab('settings');
            navigateTo('settings');
          }}
          className={`flex flex-col items-center py-1 px-4 transition-colors ${activeTab === 'settings' ? 'text-[var(--primary)]' : 'text-[var(--text-muted)]'}`}
        >
          <SettingsIcon active={activeTab === 'settings'} />
          <span className="text-[10px] mt-0.5">
            {activeTab === 'settings' ? 'Impostazioni' : ''}
          </span>
        </button>
      </div>
    </div>
  );

  // Onboarding Screen - Takes priority over everything
  if (showOnboarding && !profileLoading) {
    return (
      <OnboardingWizard
        onComplete={async (profileData) => {
          await updateUserProfile({ ...profileData, onboardingCompleted: true });
          setShowOnboarding(false);
        }}
      />
    );
  }

  // Pre-Workout Assessment Screen
  if (showPreWorkout) {
    return (
      <PreWorkoutAssessment
        userProfile={userProfile}
        onComplete={handlePreWorkoutComplete}
        onSkip={handlePreWorkoutSkip}
        onClose={() => setShowPreWorkout(false)}
        getAdaptationPreview={(score, domsAreas) => adaptWorkoutToReadiness(curr?.exercises, exercises, score, domsAreas)}
      />
    );
  }

  // Post-Workout Feedback Screen
  if (showPostWorkout) {
    return (
      <PostWorkoutFeedback
        userProfile={userProfile}
        preWorkoutData={preWorkoutData}
        workoutData={{
          day,
          title: curr?.title,
          duration: elapsedTimeRef.current,
          exerciseDetails: completedExercises
        }}
        onComplete={handlePostWorkoutComplete}
        onSkip={handlePostWorkoutSkip}
      />
    );
  }

  // Profile Screen
  if (showProfile) {
    return (
      <ProfileScreen
        userProfile={userProfile}
        trainingStats={trainingStats}
        allProfiles={allProfiles}
        activeProfileId={activeProfileId}
        onClose={() => {
          setShowProfile(false);
          setActiveTab('home');
        }}
        onResetOnboarding={handleResetOnboarding}
        onUpdateProfile={updateUserProfile}
        onSwitchProfile={handleSwitchProfile}
        onCreateProfile={handleCreateProfile}
        onDeleteProfile={handleDeleteProfile}
      />
    );
  }

  // Loading Screen
  if (screen === 'loading') {
    return (
      <div className="min-h-screen bg-[var(--dark-bg)] flex items-center justify-center">
        <div className="text-center text-white animate-fade-in">
          <div className="w-16 h-16 mx-auto mb-6 rounded-full bg-[var(--primary)] flex items-center justify-center">
            <FlameIcon />
          </div>
          <h1 className="text-xl font-semibold mb-2">Caricamento</h1>
          <p className="text-white/50 text-sm">Preparazione dei 28 giorni</p>
          <div className="mt-8">
            <div className="animate-spin w-8 h-8 border-2 border-white/20 border-t-white rounded-full mx-auto"></div>
          </div>
        </div>
      </div>
    );
  }

  // Error Screen
  if (screen === 'error') {
    return (
      <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center p-4">
        <div className="card p-8 max-w-md text-center animate-slide-up">
          <div className="w-14 h-14 mx-auto mb-4 rounded-full bg-red-50 flex items-center justify-center">
            <svg className="w-6 h-6 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <h1 className="text-lg font-semibold mb-2">Errore di Caricamento</h1>
          <p className="text-[var(--text-secondary)] text-sm mb-6">{error}</p>
          <button
            onClick={() => window.location.reload()}
            className="btn-primary w-full"
          >
            Riprova
          </button>
        </div>
      </div>
    );
  }

  // Home Screen
  if (screen === 'home') {
    // Calculate the next available day to train
    const nextAvailableDay = completed.length > 0 ? Math.min(Math.max(...completed) + 1, 28) : 1;
    // Use selectedDay for viewing, or default to next available day
    const viewingDay = selectedDay || nextAvailableDay;
    const displayWorkout = workouts.find(w => w.day === viewingDay);
    const progressPercent = (completed.length / 28) * 100;

    // Check if selected day can be started
    const canStartWorkout = viewingDay === 1 || completed.includes(viewingDay - 1);
    const isViewingCompleted = completed.includes(viewingDay);
    const isViewingFuture = viewingDay > nextAvailableDay;

    return (
      <div className="min-h-screen bg-[var(--bg)]">
        {/* Phase Completion Modal */}
        {showPhaseModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="bg-white rounded-2xl p-6 max-w-sm text-center animate-slide-up">
              <div className="flex justify-center mb-4 text-[var(--primary)]"><MedalIcon /></div>
              <h2 className="text-xl font-bold">Fase {currentPhaseNumber} Completata!</h2>
              <p className="text-gray-500 my-4">Hai completato tutti i 28 giorni!</p>

              {phases.some(p => p.number === currentPhaseNumber + 1) && (
                <button
                  onClick={() => {
                    handlePhaseChange(currentPhaseNumber + 1);
                    setShowPhaseModal(false);
                  }}
                  className="btn-primary w-full mb-2"
                >
                  Inizia Fase {currentPhaseNumber + 1}
                </button>
              )}
              <button
                onClick={() => setShowPhaseModal(false)}
                className="btn-secondary w-full"
              >
                Chiudi
              </button>
            </div>
          </div>
        )}

        {/* Phase Selection Modal */}
        {showPhaseSelector && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setShowPhaseSelector(false)}>
            <div className="bg-white rounded-2xl p-5 max-w-sm w-full animate-slide-up" onClick={e => e.stopPropagation()}>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-bold">Seleziona Fase</h2>
                <button
                  onClick={() => setShowPhaseSelector(false)}
                  className="w-8 h-8 rounded-full bg-[var(--surface-hover)] flex items-center justify-center"
                >
                  <CloseIcon />
                </button>
              </div>
              <div className="space-y-2">
                {phases.map((phase) => {
                  const unlocked = isPhaseUnlocked(phase.number);
                  const isCompleted = completedPhases.includes(phase.number);
                  const isCurrent = phase.number === currentPhaseNumber;

                  return (
                    <button
                      key={phase.number}
                      onClick={async () => {
                        setShowPhaseSelector(false);
                        await handlePhaseChange(phase.number);
                      }}
                      className={`w-full flex items-center justify-between p-4 rounded-xl border-2 transition-all ${
                        isCurrent
                          ? 'border-[var(--primary)] bg-[var(--primary)]/10'
                          : 'border-[var(--border)] hover:border-[var(--primary)]/50'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        {!unlocked ? (
                          <span className="w-6 h-6 rounded-full bg-[var(--surface-hover)] flex items-center justify-center text-[var(--text-muted)]"><LockIcon /></span>
                        ) : isCompleted ? (
                          <span className="w-6 h-6 rounded-full bg-[var(--success)] flex items-center justify-center text-white"><CheckIcon /></span>
                        ) : (
                          <span className="w-6 h-6 rounded-full bg-[var(--primary)] flex items-center justify-center text-white text-sm font-bold">{phase.number}</span>
                        )}
                        <div className="text-left">
                          <p className={`font-medium ${isCurrent ? 'text-[var(--primary)]' : ''}`}>Fase {phase.number}</p>
                          <p className="text-xs text-[var(--text-secondary)]">
                            {isCompleted ? 'Completata' : !unlocked ? `Completa la Fase ${phase.number - 1}` : isCurrent ? 'In corso' : 'Disponibile'}
                          </p>
                        </div>
                      </div>
                      {isCurrent && (
                        <span className="text-xs font-medium text-[var(--primary)] bg-[var(--primary)]/10 px-2 py-1 rounded-full">Attiva</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Header - illustrated banner */}
        <div className="home-banner text-white px-4 pt-5 pb-6">
          <div className="flex items-center justify-between max-w-2xl mx-auto">
            <div>
              <h1 className="text-xl font-bold tracking-tight drop-shadow-sm">Il mio Piano</h1>
              {phases.length > 1 && (
                <button
                  onClick={() => setShowPhaseSelector(true)}
                  className="flex items-center gap-1 text-xs text-white/85 font-medium mt-0.5"
                >
                  Fase {currentPhaseNumber}
                  <svg width="12" height="12" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              {installPrompt && !isInstalled && (
                <button
                  onClick={handleInstall}
                  className="flex items-center gap-2 px-3 py-2 bg-white/20 backdrop-blur-sm text-white text-sm font-medium rounded-full"
                >
                  <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                  </svg>
                  Installa
                </button>
              )}
              <button
                onClick={() => {
                  if (onboardingCompleted && userProfile) {
                    setShowProfile(true);
                  } else {
                    setShowOnboarding(true);
                  }
                }}
                className="w-9 h-9 rounded-full flex items-center justify-center overflow-hidden"
                style={{
                  background: 'linear-gradient(135deg, #F59E0B 0%, #C2410C 100%)'
                }}
              >
                <span className="text-white text-sm font-bold drop-shadow-sm">
                  {userProfile?.name?.charAt(0)?.toUpperCase() || 'G'}
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Locked Phase Banner */}
        {!isPhaseUnlocked(currentPhaseNumber) && (
          <div className="px-4 max-w-2xl mx-auto mt-3 mb-2">
            <div className="bg-amber-50 border border-amber-200 rounded-lg py-2 px-3 flex items-center gap-2">
              <span className="text-base">🔒</span>
              <p className="text-amber-700 text-xs">
                <span className="font-medium">Fase bloccata</span> · Completa la Fase {currentPhaseNumber - 1} per sbloccare
              </p>
            </div>
          </div>
        )}

        {/* Timeline */}
        <div ref={timelineRef} className="overflow-x-auto py-2 px-3 mb-3">
          <div className="flex gap-1.5 items-center max-w-2xl mx-auto pb-1">
            {workouts.map((w) => {
              const isCompleted = completed.includes(w.day);
              const isCurrent = w.day === nextAvailableDay;
              const isFuture = w.day > nextAvailableDay;
              const isSelected = w.day === viewingDay;
              const performance = isCompleted ? calculateDayPerformance(w.day, workoutHistory, workouts) : null;

              return (
                <div
                  key={w.day}
                  data-day={w.day}
                  onClick={() => setSelectedDay(w.day)}
                  className={`day-card cursor-pointer transition-all ${
                    isSelected
                      ? 'ring-2 ring-[var(--primary)] ring-offset-2 scale-110 z-10'
                      : ''
                  } ${
                    isCompleted
                      ? 'day-card-completed'
                      : isCurrent
                      ? 'day-card-current'
                      : 'day-card-future'
                  }`}
                >
                  {isFuture ? (
                    <svg width="10" height="10" fill="currentColor" viewBox="0 0 20 20" className="opacity-40">
                      <path fillRule="evenodd" d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2v2H7V7a3 3 0 016 0z" clipRule="evenodd" />
                    </svg>
                  ) : (
                    <div className="text-[8px] opacity-50 uppercase">D</div>
                  )}
                  <div className={`font-semibold ${isFuture ? 'text-xs' : isCompleted ? 'text-sm' : 'text-base'}`}>{w.day}</div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Progress Card */}
        <div className="px-4 max-w-2xl mx-auto mb-4">
          <div className="header-card">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 bg-white/15 rounded-full flex items-center justify-center">
                  <FlameIcon />
                </div>
                <div>
                  <h2 className="text-lg font-bold leading-tight">{completed.length}/28</h2>
                  <p className="text-white/70 text-xs">allenamenti completati</p>
                </div>
              </div>
            </div>
            <div className="progress-bar">
              <div
                className="progress-bar-fill"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
            {/* Serie settimanale (Rise 2.0): 3 sedute di forza a settimana, con 1 jolly */}
            {workouts.some(w => w.image === 'light') && (() => {
              // settimana corrente = quella del primo giorno non ancora completato
              let nextDay = 1;
              while (nextDay < 28 && completed.includes(nextDay)) nextDay++;
              const currentWeek = Math.floor((nextDay - 1) / 7) + 1;
              const doneIn = w => [1, 3, 5].map(o => (w - 1) * 7 + o).filter(d => completed.includes(d)).length;
              let weekStreak = 0;
              for (let w = 1; w < currentWeek; w++) weekStreak = doneIn(w) >= 2 ? weekStreak + 1 : 0;
              const doneNow = doneIn(currentWeek);
              const note = doneNow >= 3 ? ' — settimana completa!' : doneNow === 2 ? ' — ne manca 1 (hai il jolly)' : '';
              return (
                <div className="mt-3 pt-3 border-t border-white/15 flex items-center justify-between gap-2 text-xs">
                  <span className="text-white/85">Settimana {currentWeek}: <strong>{doneNow}/3</strong> sedute di forza{note}</span>
                  {weekStreak > 0 && <span className="bg-white/20 rounded-full px-2 py-0.5 flex-shrink-0">{weekStreak} sett. di fila</span>}
                </div>
              );
            })()}
          </div>
        </div>

        {/* Workout Card */}
        <div className="px-4 max-w-2xl mx-auto animate-slide-up">
          <div className={`card overflow-hidden ${canStartWorkout && !isViewingCompleted ? 'card-active' : ''}`}>
            <div
              className={`relative h-28 flex items-center justify-center ${
                isViewingCompleted ? 'hero-sunrise-done' : isViewingFuture ? 'hero-sunrise-locked' : 'hero-sunrise'
              }`}
            >
              <div className="relative z-10 flex flex-col items-center text-center">
                <span className="text-white/80 text-[11px] font-semibold uppercase tracking-[0.25em] mb-0.5">
                  {getThemeLabel(displayWorkout?.image)}
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-white text-3xl font-bold tracking-tight drop-shadow-sm">
                    Giorno {viewingDay}
                  </span>
                    {/* Debug: Complete day button (only in development) */}
                    {import.meta.env.DEV && !isViewingCompleted && (
                      <button
                        onClick={async (e) => {
                          e.stopPropagation();

                          // Generate random workout data
                          const workout = workouts.find(w => w.day === viewingDay);
                          const workoutTitle = workout?.title || `Giorno ${viewingDay}`;

                          // Random duration between 15-35 minutes (in seconds)
                          const randomDuration = Math.floor(Math.random() * (35 - 15 + 1) + 15) * 60;

                          // Generate exercise details with random variations
                          // Simulate: some exercises done more, some less, some skipped
                          const variationFactor = Math.random(); // 0-1: determines if session is easier or harder

                          const generateExerciseVariation = (ex) => {
                            const rand = Math.random();
                            // 10% chance to skip exercise
                            if (rand < 0.1) return null;
                            // Calculate duration variation (-30% to +30%)
                            const variation = (Math.random() - 0.5) * 0.6;
                            const adjustedDuration = Math.round(ex.duration * (1 + variation));
                            return { name: ex.name, duration: Math.max(10, adjustedDuration) };
                          };

                          const exerciseDetails = {
                            warmup: workout?.exercises?.slice(0, 2).map(ex => ({ name: ex.name, duration: ex.duration })) || [],
                            workout: workout?.exercises?.map(generateExerciseVariation).filter(Boolean) || [],
                            cooldown: workout?.exercises?.slice(0, 2).map(ex => ({ name: ex.name, duration: ex.duration })) || []
                          };

                          // Random pre-workout data
                          const randomPreWorkout = {
                            sleepQuality: Math.floor(Math.random() * 5) + 1, // 1-5
                            energyLevel: Math.floor(Math.random() * 5) + 1,
                            stressLevel: Math.floor(Math.random() * 5) + 1,
                            muscleSoreness: Math.floor(Math.random() * 5) + 1,
                            motivation: Math.floor(Math.random() * 5) + 1,
                            readinessScore: Math.floor(Math.random() * 40) + 50, // 50-90
                            timestamp: new Date().toISOString()
                          };

                          // Random post-workout data
                          const randomPostWorkout = {
                            rpe: Math.floor(Math.random() * 5) + 5, // 5-9 (moderate to hard)
                            completion: Math.floor(Math.random() * 30) + 70, // 70-100%
                            mood: ['great', 'good', 'okay'][Math.floor(Math.random() * 3)],
                            pain: Math.random() < 0.1, // 10% chance of pain
                            painAreas: [],
                            timestamp: new Date().toISOString()
                          };

                          // Save workout history
                          await addWorkoutHistory(viewingDay, randomDuration, workoutTitle, exerciseDetails);

                          // Update history state
                          const history = await getWorkoutHistory(60);
                          setWorkoutHistory(history);

                          // Save complete session if profile exists
                          if (onboardingCompleted && userProfile) {
                            try {
                              const sessionData = {
                                day: viewingDay,
                                workoutTitle,
                                duration: randomDuration,
                                exerciseDetails,
                                preWorkout: randomPreWorkout,
                                postWorkout: randomPostWorkout,
                                completedAt: new Date().toISOString()
                              };
                              await saveSession(sessionData);
                              await refreshStats();
                            } catch (error) {
                              console.error('Error saving debug session:', error);
                            }
                          }

                          // Mark day as completed
                          await markDayCompleted(viewingDay, currentPhaseNumber);
                          const updatedCompleted = [...completed, viewingDay];
                          setCompleted(updatedCompleted);

                          // Check if phase is completed
                          if (updatedCompleted.length === 28 && !completedPhases.includes(currentPhaseNumber)) {
                            await markPhaseCompleted(currentPhaseNumber);
                            setCompletedPhasesState([...completedPhases, currentPhaseNumber]);
                          }
                        }}
                        className="text-white text-xs font-medium bg-orange-500 hover:bg-orange-600 px-2 py-0.5 rounded-full transition-colors"
                      >
                        ✓
                      </button>
                    )}
                  </div>
                {isViewingCompleted && (
                  <span className="text-white text-xs mt-1 flex items-center gap-1 drop-shadow">
                    <CheckIcon /> Completato
                  </span>
                )}
                {isViewingFuture && (
                  <span className="text-white text-xs mt-1 flex items-center gap-1 drop-shadow">
                    <LockIcon /> Bloccato
                  </span>
                )}
              </div>
            </div>
            <div className="p-5">
              <h3 className="text-lg font-semibold mb-1">{displayWorkout?.title}</h3>
              <div className="flex items-center gap-3 mb-5 text-sm text-[var(--text-secondary)] flex-wrap">
                <span className="flex items-center gap-1">
                  <FlameIcon />
                  {displayWorkout?.calories} kcal
                </span>
                <span className="flex items-center gap-1">
                  <TimerIcon />
                  ~{(displayWorkout?.duration || 0) + (['light', 'recovery'].includes(displayWorkout?.image) ? 0 : 6)} min
                </span>
                <span>{displayWorkout?.exercises?.length} esercizi</span>
                <DifficultyBadge level={getWorkoutDifficulty(displayWorkout?.exercises)} />
              </div>
              <button
                onClick={() => {
                  setDay(viewingDay);
                  navigateTo('detail');
                }}
                className="btn-primary w-full"
              >
                {canStartWorkout && !isViewingCompleted ? "VAI ALL'ALLENAMENTO!" : "VEDI DETTAGLIO ALLENAMENTO"}
              </button>
            </div>
          </div>
        </div>

        {/* La tua settimana: cardio (obiettivo graduale) e forza, due indicatori distinti */}
        {(() => {
          const wk = weeklySummary(workoutHistory, treadmillCompletedSessions, extraCompletedSessions);
          const pct = Math.min(100, Math.round((wk.minutes / wk.goal) * 100));
          const reached = wk.minutes >= wk.goal;
          const missing = wk.goal - wk.minutes;
          const message = reached
            ? (wk.goal >= 150
              ? 'Hai raggiunto i 150 minuti indicati dall’OMS. Mantieni questo ritmo.'
              : `Obiettivo raggiunto. La prossima settimana si sale a ${wk.nextGoal} minuti.`)
            : wk.minutes === 0
              ? `Obiettivo di questa settimana: ${wk.goal} minuti di cardio, cioè ${Math.round(wk.goal / 3)} minuti in tre giorni.`
              : `Ti mancano ${missing} minuti: ${missing <= 12 ? 'una seduta di cardio e ci sei.' : 'ogni minuto conta.'}`;
          return (
            <div className="px-4 max-w-2xl mx-auto mt-6 animate-fade-in">
              <h3 className="text-xs font-medium text-[var(--text-muted)] uppercase tracking-wide mb-3">La tua settimana</h3>
              <div className="card p-4">
                <div className="flex items-baseline justify-between mb-1.5">
                  <span className="text-sm font-semibold">Cardio</span>
                  <span className="text-sm"><strong>{wk.minutes}</strong><span className="text-[var(--text-muted)]"> / {wk.goal} min</span></span>
                </div>
                <div className="h-2 rounded-full bg-[var(--surface-hover)] overflow-hidden mb-2">
                  <div className="h-full rounded-full bg-[var(--primary)] transition-all" style={{ width: `${pct}%` }} />
                </div>
                <p className="text-xs text-[var(--text-secondary)] leading-snug mb-3">{message}</p>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="bg-[var(--surface-hover)] rounded-xl py-2">
                    <div className="text-base font-bold">{wk.strengthDays}<span className="text-xs font-normal text-[var(--text-muted)]">/{STRENGTH_DAYS_GOAL}</span></div>
                    <div className="text-[10px] text-[var(--text-secondary)]">{wk.strengthDays >= STRENGTH_DAYS_GOAL ? 'forza: fatto' : 'giorni di forza'}</div>
                  </div>
                  <div className="bg-[var(--surface-hover)] rounded-xl py-2">
                    <div className="text-base font-bold">{wk.activeDays}<span className="text-xs font-normal text-[var(--text-muted)]">/7</span></div>
                    <div className="text-[10px] text-[var(--text-secondary)]">giorni attivi</div>
                  </div>
                  <div className="bg-[var(--surface-hover)] rounded-xl py-2">
                    <div className="text-base font-bold">{wk.breaks}</div>
                    <div className="text-[10px] text-[var(--text-secondary)]">pause attive</div>
                  </div>
                </div>
                <p className="text-[10px] text-[var(--text-muted)] leading-snug mt-3">
                  Contano come cardio il tapis roulant e le sessioni di cardio a corpo libero. L’obiettivo cresce per gradini fino ai 150 minuti a settimana.
                </p>
              </div>
            </div>
          );
        })()}

        {/* Sessioni extra */}
        {extraFamilies.length > 0 && (
          <div className="px-4 max-w-2xl mx-auto mt-6 animate-fade-in">
            <div className="card overflow-hidden">
              <div className="relative h-20 flex items-center justify-center hero-ochre">
                <div className="relative z-10 flex items-center gap-3">
                  <span className="w-10 h-10 rounded-full bg-white/15 flex items-center justify-center text-white">
                    <FlameIcon />
                  </span>
                  <div className="flex flex-col items-start">
                    <span className="text-white text-sm font-bold">Sessioni extra</span>
                    <span className="text-white/80 text-xs">Cardio senza attrezzi, pause attive, respiro</span>
                  </div>
                </div>
              </div>
              <div className="p-4">
                <div className="flex gap-3 mb-4 text-sm text-[var(--text-secondary)]">
                  <span className="flex items-center gap-1"><TimerIcon />3-19 min</span>
                  <span>{extraFamilies.reduce((n, fam) => n + fam.sessions.length, 0)} sessioni</span>
                  <span>quando vuoi</span>
                </div>
                <div className="flex justify-center">
                  <button
                    onClick={() => navigateTo('extras')}
                    className="bg-[var(--primary)] text-white text-[11px] font-semibold py-1.5 px-4 rounded-full"
                  >
                    VAI ALLE SESSIONI EXTRA
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Treadmill Journey Card */}
        {treadmillPrograms.length > 0 && (() => {
          // Calculate dynamic stats from programs
          const allDurations = treadmillPrograms.flatMap(p => p.weeks?.map(w => w.totalDuration) || []);
          const minDuration = allDurations.length > 0 ? Math.min(...allDurations) : 0;
          const maxDuration = allDurations.length > 0 ? Math.max(...allDurations) : 0;
          const durationText = minDuration === maxDuration ? `${minDuration} min` : `${minDuration}-${maxDuration} min`;

          return (
            <div className="px-4 max-w-2xl mx-auto mt-6 animate-fade-in">
              <div className="card overflow-hidden">
                <div className="relative h-20 flex items-center justify-center hero-dusk">
                  <div className="relative z-10 flex items-center gap-3">
                    <span className="w-10 h-10 rounded-full bg-white/15 flex items-center justify-center text-white">
                      <ActivityIcon />
                    </span>
                    <div className="flex flex-col items-start">
                      <span className="text-white text-sm font-bold">
                        Treadmill Journey
                      </span>
                      <span className="text-white/80 text-xs">
                        Allenamento sul tapis roulant
                      </span>
                    </div>
                  </div>
                </div>
                <div className="p-4">
                  <div className="flex gap-3 mb-4 text-sm text-[var(--text-secondary)]">
                    <span className="flex items-center gap-1">
                      <TimerIcon />
                      {durationText}
                    </span>
                    <span className="flex items-center gap-1">
                      <FlameIcon />
                      Cardio
                    </span>
                    <span>{treadmillPrograms.length} {treadmillPrograms.length === 1 ? 'programma' : 'programmi'}</span>
                  </div>
              <div className="flex justify-center">
                <button
                  onClick={() => navigateTo('treadmill')}
                  className="bg-[var(--primary)] text-white text-[11px] font-semibold py-1.5 px-4 rounded-full"
                >
                  VAI SUL TAPIS ROULANT!
                </button>
              </div>
            </div>
              </div>
            </div>
          );
        })()}

        {/* Bar Chart - Last 7 Days Activity */}
        {(workoutHistory.length > 0 || treadmillCompletedSessions.length > 0 || extraCompletedSessions.length > 0) && (
          <div className="px-4 max-w-2xl mx-auto mt-6 animate-fade-in">
            <h3 className="text-xs font-medium text-[var(--text-muted)] uppercase tracking-wide mb-3">
              Attività ultimi 7 giorni
            </h3>
            <div className="card p-4">
              {(() => {
                // Get last 7 days
                const days = [];
                for (let i = 6; i >= 0; i--) {
                  const date = new Date();
                  date.setDate(date.getDate() - i);
                  date.setHours(0, 0, 0, 0);
                  days.push(date);
                }

                // Map workouts and treadmill sessions to each day
                const dayData = days.map(date => {
                  const dateStr = date.toDateString();

                  // Sedute del piano in questo giorno (possono essere più di una)
                  const dailyWorkout = {
                    duration: workoutHistory
                      .filter(s => new Date(s.completedAt).toDateString() === dateStr)
                      .reduce((sum, s) => sum + (s.duration || 0), 0)
                  };

                  // Find treadmill sessions for this day
                  const treadmillSessions = treadmillCompletedSessions.filter(s => {
                    const sDate = new Date(s.date);
                    return sDate.toDateString() === dateStr;
                  });
                  const treadmillDuration = treadmillSessions.reduce((sum, s) => sum + (s.duration || 0), 0) +
                    extraCompletedSessions
                      .filter(s => new Date(s.date).toDateString() === dateStr)
                      .reduce((sum, s) => sum + (s.duration || 0), 0);

                  return {
                    date,
                    dayLabel: date.toLocaleDateString('it-IT', { weekday: 'short' }).slice(0, 2),
                    dailyDuration: dailyWorkout?.duration || 0,
                    treadmillDuration
                  };
                });

                // Calculate max for scaling
                const maxDuration = Math.max(
                  ...dayData.map(d => Math.max(d.dailyDuration, d.treadmillDuration)),
                  1
                );

                return (
                  <div className="space-y-3">
                    {/* Legend */}
                    <div className="flex items-center justify-center gap-4 text-xs">
                      <div className="flex items-center gap-1">
                        <div className="w-3 h-3 rounded bg-[var(--primary)]" />
                        <span className="text-[var(--text-secondary)]">Piano</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <div className="w-3 h-3 rounded bg-[var(--success)]" />
                        <span className="text-[var(--text-secondary)]">Cardio ed extra</span>
                      </div>
                    </div>

                    {/* Chart */}
                    <div className="flex items-end justify-between gap-1 h-28">
                      {dayData.map((day, idx) => {
                        const dailyPercent = maxDuration > 0 ? (day.dailyDuration / maxDuration) * 100 : 0;
                        const treadmillPercent = maxDuration > 0 ? (day.treadmillDuration / maxDuration) * 100 : 0;
                        const hasDailyWorkout = day.dailyDuration > 0;
                        const hasTreadmill = day.treadmillDuration > 0;

                        return (
                          <div key={idx} className="flex-1 flex flex-col items-center gap-1">
                            {/* Duration labels */}
                            <div className="text-[10px] font-medium text-[var(--text-secondary)] h-4 flex items-center">
                              {hasDailyWorkout || hasTreadmill ? (
                                <span>{Math.floor((day.dailyDuration + day.treadmillDuration) / 60)}m</span>
                              ) : (
                                <span className="text-transparent">-</span>
                              )}
                            </div>
                            {/* Bars container */}
                            <div className="w-full flex gap-0.5 justify-center" style={{ height: '70px' }}>
                              {/* Daily workout bar */}
                              <div className="flex-1 bg-[var(--surface-hover)] rounded-t relative max-w-3">
                                {hasDailyWorkout && (
                                  <div
                                    className="absolute bottom-0 w-full bg-[var(--primary)] rounded-t transition-all"
                                    style={{ height: `${Math.max(dailyPercent, 8)}%` }}
                                  />
                                )}
                              </div>
                              {/* Treadmill bar */}
                              <div className="flex-1 bg-[var(--surface-hover)] rounded-t relative max-w-3">
                                {hasTreadmill && (
                                  <div
                                    className="absolute bottom-0 w-full bg-[var(--success)] rounded-t transition-all"
                                    style={{ height: `${Math.max(treadmillPercent, 8)}%` }}
                                  />
                                )}
                              </div>
                            </div>
                            <span className="text-[10px] text-[var(--text-muted)] uppercase">{day.dayLabel}</span>
                          </div>
                        );
                      })}
                    </div>

                    {/* Summary */}
                    <div className="flex justify-between items-center pt-2 border-t border-[var(--border)] text-xs">
                      <div className="flex gap-3">
                        <span className="text-[var(--text-secondary)]">
                          <span className="text-[var(--primary)]">●</span> {dayData.filter(d => d.dailyDuration > 0).length} giorni
                        </span>
                        <span className="text-[var(--text-secondary)]">
                          <span className="text-[var(--success)]">●</span> {dayData.filter(d => d.treadmillDuration > 0).length} giorni
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        )}

        {/* Workout History Section */}
        {workoutHistory.length > 0 && (
          <div className="px-4 max-w-2xl mx-auto mt-6 animate-fade-in">
            <h3 className="text-xs font-medium text-[var(--text-muted)] uppercase tracking-wide mb-3">
              Sessioni completate
            </h3>
            <div className="card p-4">
              <div className="space-y-3">
                {workoutHistory.slice(0, 10).map((session, index) => {
                  const sessionDate = new Date(session.completedAt);
                  const formattedDate = sessionDate.toLocaleDateString('it-IT', {
                    day: 'numeric',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit'
                  });
                  const performance = calculateDayPerformance(session.day, workoutHistory, workouts);

                  return (
                    <div
                      key={session.id || index}
                      onClick={() => {
                        setSelectedHistorySession(session);
                        navigateTo('historyDetail');
                      }}
                      className="flex items-center justify-between py-2 border-b border-[var(--border)] last:border-0 cursor-pointer hover:bg-[var(--surface-hover)] rounded-lg px-2 -mx-2 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className={`w-8 h-8 flex-shrink-0 rounded-full flex items-center justify-center relative bg-[var(--primary)]/10 ${
                          performance === 'good' ? 'ring-2 ring-[var(--success)]' :
                          performance === 'below' ? 'ring-2 ring-red-400' : ''
                        }`}>
                          <span className="text-xs font-medium text-[var(--primary)]">D{session.day}</span>
                          {/* Medal only for excellent performance */}
                          {performance === 'excellent' && (
                            <span className="absolute -top-1 -right-1 text-sm">🏅</span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-medium truncate">{session.workoutTitle}</div>
                          <div className="text-xs text-[var(--text-secondary)]">{formattedDate}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <div className="flex items-center gap-1 text-sm text-[var(--text-secondary)]">
                          <TimerIcon />
                          <span>{formatTime(session.duration)}</span>
                        </div>
                        <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24" className="text-[var(--text-muted)]">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                        </svg>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        <div className="h-14"></div>
        <BottomNav />
      </div>
    );
  }

  // Exercises List Screen
  if (screen === 'exercises') {
    // Calculate how many times each exercise appears in workouts + warmups + cooldowns
    const exerciseUsageCount = {};

    // Count in main workouts
    workouts.forEach(day => {
      if (day.exercises) {
        day.exercises.forEach(ex => {
          const id = ex.exercise_id;
          exerciseUsageCount[id] = (exerciseUsageCount[id] || 0) + 1;
        });
      }
    });

    // Count in warmups
    if (warmupCooldownData?.warmups) {
      warmupCooldownData.warmups.forEach(warmup => {
        if (warmup.exercises) {
          warmup.exercises.forEach(ex => {
            const id = ex.exercise_id;
            exerciseUsageCount[id] = (exerciseUsageCount[id] || 0) + 1;
          });
        }
      });
    }

    // Count in cooldowns
    if (warmupCooldownData?.cooldowns) {
      warmupCooldownData.cooldowns.forEach(cooldown => {
        if (cooldown.exercises) {
          cooldown.exercises.forEach(ex => {
            const id = ex.exercise_id;
            exerciseUsageCount[id] = (exerciseUsageCount[id] || 0) + 1;
          });
        }
      });
    }

    const exercisesList = Object.entries(exercises).map(([key, ex]) => ({
      ...ex,
      exerciseKey: key,
      usageCount: exerciseUsageCount[key] || 0
    }));

    // Filter exercises based on search term
    const filteredExercises = exercisesList.filter(ex =>
      ex.name.toLowerCase().includes(exerciseSearchTerm.toLowerCase()) ||
      (ex.muscles && ex.muscles.toLowerCase().includes(exerciseSearchTerm.toLowerCase())) ||
      (ex.type && ex.type.toLowerCase().includes(exerciseSearchTerm.toLowerCase()))
    );

    // Restore scroll position after render (only once, then reset)
    setTimeout(() => {
      if (exercisesListRef.current && exercisesScrollPosition.current > 0) {
        exercisesListRef.current.scrollTop = exercisesScrollPosition.current;
        exercisesScrollPosition.current = 0; // Reset after restoring
      }
    }, 0);

    return (
      <div ref={exercisesListRef} className="min-h-screen bg-[var(--bg)] overflow-y-auto" style={{ height: '100vh' }}>
        {/* Header - Fixed */}
        <div className="sticky top-0 z-20 bg-[var(--surface)] border-b border-[var(--border)]">
          <div className="p-4">
            <div className="max-w-2xl mx-auto">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h1 className="text-lg font-semibold">Tutti gli Esercizi</h1>
                  <p className="text-sm text-[var(--text-secondary)]">
                    {filteredExercises.length} esercizi trovati
                    {import.meta.env.DEV && wrongImageExercises.length > 0 && (
                      <span className="text-red-500 ml-2">({wrongImageExercises.length} wrong)</span>
                    )}
                  </p>
                </div>
                <button
                  onClick={exportExercisesToJson}
                  className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-[var(--primary)] bg-[var(--primary)]/10 rounded-lg hover:bg-[var(--primary)]/20 transition-colors"
                >
                  <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                  </svg>
                  Esporta JSON
                </button>
              </div>
              {/* Search Bar */}
              <div className="relative">
                <svg
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
                  width="18"
                  height="18"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
                <input
                  type="text"
                  placeholder="Cerca esercizio..."
                  value={exerciseSearchTerm}
                  onChange={(e) => setExerciseSearchTerm(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-[var(--surface-hover)] border border-[var(--border)] rounded-xl text-sm focus:outline-none focus:border-[var(--primary)] transition-colors"
                />
                {exerciseSearchTerm && (
                  <button
                    onClick={() => setExerciseSearchTerm('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text)]"
                  >
                    <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Exercises List */}
        <div className="px-4 py-4 max-w-2xl mx-auto">
          <div className="space-y-3">
            {filteredExercises.map((exercise) => {
              const isMarkedWrong = wrongImageExercises.includes(exercise.exerciseKey);

              return (
                <div
                  key={exercise.exerciseKey}
                  className={`card p-4 animate-fade-in cursor-pointer hover:bg-[var(--surface-hover)] transition-colors relative overflow-hidden ${
                    isMarkedWrong ? 'border-red-400 bg-red-50' : ''
                  }`}
                  onClick={() => {
                    // Save scroll position before navigating
                    if (exercisesListRef.current) {
                      exercisesScrollPosition.current = exercisesListRef.current.scrollTop;
                    }
                    setSelectedExercise(exercise);
                    navigateTo('exerciseDetail');
                  }}
                >
                  {/* Wrong image ribbon */}
                  {isMarkedWrong && (
                    <div className="absolute -top-0.5 -right-5 bg-red-500 text-white text-[6px] leading-tight font-medium px-5 py-0.5 rotate-45 shadow-sm text-center">
                      wrong<br/>img
                    </div>
                  )}
                  <div className="flex gap-4 items-center">
                    {/* Debug: Wrong image checkbox */}
                    {import.meta.env.DEV && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleWrongImageExercise(exercise.exerciseKey);
                        }}
                        className={`flex-shrink-0 w-6 h-6 rounded border-2 flex items-center justify-center transition-colors ${
                          isMarkedWrong
                            ? 'bg-red-500 border-red-500 text-white'
                            : 'border-gray-300 hover:border-red-400'
                        }`}
                      >
                        {isMarkedWrong && (
                          <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" />
                          </svg>
                        )}
                      </button>
                    )}
                    <div className="flex-shrink-0 relative">
                      <div className="overflow-hidden rounded-xl">
                        <ExerciseMedia
                          src={exercise.gif}
                          alt={exercise.name}
                          className="w-20 h-20 object-cover"
                        />
                      </div>
                      {/* Exercise ID badge - bottom left */}
                      <div className="absolute bottom-1 left-1 bg-black/60 text-white text-[9px] font-medium rounded px-1.5 py-0.5">
                        {exercise.id}
                      </div>
                      {/* Usage count badge - top right */}
                      {exercise.usageCount > 0 && (
                        <div className="absolute -top-1 -right-1 bg-[var(--primary)] text-white text-[10px] font-bold rounded-full w-5 h-5 flex items-center justify-center shadow-sm border-2 border-white">
                          {exercise.usageCount}
                        </div>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <h3 className="font-semibold text-sm">{exercise.name}</h3>
                        {exercise.usageCount > 0 && (
                          <span className="text-[10px] text-[var(--text-muted)]">
                            ({exercise.usageCount}x nel piano)
                          </span>
                        )}
                      </div>
                      {exercise.muscles && (
                        <div className="mb-2">
                          <span className="chip chip-light text-xs">
                            {exercise.muscles}
                          </span>
                        </div>
                      )}
                      <DifficultyBadge level={exercise.difficulty} showLabel={true} />
                    </div>
                    <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24" className="text-[var(--text-muted)] flex-shrink-0">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="h-14"></div>
        <BottomNav />
      </div>
    );
  }

  // Exercise Detail Screen
  if (screen === 'exerciseDetail' && selectedExercise) {
    // Edit mode state - use exerciseKey for editing
    const isEditing = editingExercise === selectedExercise.exerciseKey;

    return (
      <div className="min-h-screen bg-[var(--bg)]">
        {/* Header with back button */}
        <div className="bg-[var(--surface)] border-b border-[var(--border)] p-4">
          <div className="flex items-center gap-3 max-w-2xl mx-auto">
            <button
              onClick={() => {
                setSelectedExercise(null);
                setEditingExercise(null);
                window.history.back();
              }}
              className="w-10 h-10 rounded-full bg-[var(--surface-hover)] flex items-center justify-center border border-[var(--border)]"
            >
              <BackIcon />
            </button>
            {/* Exercise ID badge */}
            <div className="w-8 h-8 rounded-full bg-[var(--primary)]/10 flex items-center justify-center flex-shrink-0">
              <span className="text-xs font-bold text-[var(--primary)]">#{selectedExercise.id}</span>
            </div>
            <h1 className="text-lg font-semibold truncate flex-1">{selectedExercise.name}</h1>
            {!isEditing && (
              <button
                onClick={() => setEditingExercise(selectedExercise.exerciseKey)}
                className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-[var(--primary)] bg-[var(--primary)]/10 rounded-lg hover:bg-[var(--primary)]/20 transition-colors"
              >
                <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
                Modifica
              </button>
            )}
          </div>
        </div>

        {/* Exercise Media - Large */}
        <div className="flex justify-center py-6 bg-[var(--surface)]">
          <div className="overflow-hidden rounded-2xl shadow-lg">
            <ExerciseMedia
              src={selectedExercise.gif}
              alt={selectedExercise.name}
              className="w-72 h-72 object-cover"
            />
          </div>
        </div>

        {/* Exercise Info */}
        <div className="px-4 max-w-2xl mx-auto py-6">
          {isEditing ? (
            // Edit Mode
            <div className="card p-5 animate-slide-up">
              <h3 className="text-sm font-semibold mb-4 text-[var(--primary)]">Modifica Esercizio</h3>

              {/* Name Input */}
              <div className="mb-4">
                <label className="text-xs font-medium text-[var(--text-muted)] uppercase tracking-wide mb-2 block">
                  Nome
                </label>
                <input
                  type="text"
                  defaultValue={selectedExercise.name}
                  id="edit-name"
                  className="w-full px-3 py-2.5 bg-[var(--surface-hover)] border border-[var(--border)] rounded-xl text-sm focus:outline-none focus:border-[var(--primary)] transition-colors"
                />
              </div>

              {/* Muscles Input */}
              <div className="mb-4">
                <label className="text-xs font-medium text-[var(--text-muted)] uppercase tracking-wide mb-2 block">
                  Muscoli coinvolti
                </label>
                <input
                  type="text"
                  defaultValue={selectedExercise.muscles}
                  id="edit-muscles"
                  placeholder="es. Petto, Tricipiti, Spalle"
                  className="w-full px-3 py-2.5 bg-[var(--surface-hover)] border border-[var(--border)] rounded-xl text-sm focus:outline-none focus:border-[var(--primary)] transition-colors"
                />
              </div>

              {/* Description Input */}
              <div className="mb-4">
                <label className="text-xs font-medium text-[var(--text-muted)] uppercase tracking-wide mb-2 block">
                  Come eseguirlo
                </label>
                <textarea
                  defaultValue={selectedExercise.description}
                  id="edit-description"
                  rows={4}
                  className="w-full px-3 py-2.5 bg-[var(--surface-hover)] border border-[var(--border)] rounded-xl text-sm focus:outline-none focus:border-[var(--primary)] transition-colors resize-none"
                />
              </div>

              {/* Difficulty Input */}
              <div className="mb-4">
                <label className="text-xs font-medium text-[var(--text-muted)] uppercase tracking-wide mb-2 block">
                  Difficoltà (1-5)
                </label>
                <select
                  defaultValue={selectedExercise.difficulty || 3}
                  id="edit-difficulty"
                  className="w-full px-3 py-2.5 bg-[var(--surface-hover)] border border-[var(--border)] rounded-xl text-sm focus:outline-none focus:border-[var(--primary)] transition-colors"
                >
                  {Object.entries(DIFFICULTY_LEVELS).map(([value, info]) => (
                    <option key={value} value={value}>
                      {value} - {info.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* GIF URL Input */}
              <div className="mb-6">
                <label className="text-xs font-medium text-[var(--text-muted)] uppercase tracking-wide mb-2 block">
                  URL Immagine/GIF
                </label>
                <input
                  type="text"
                  defaultValue={selectedExercise.gif}
                  id="edit-gif"
                  placeholder="https://..."
                  className="w-full px-3 py-2.5 bg-[var(--surface-hover)] border border-[var(--border)] rounded-xl text-sm focus:outline-none focus:border-[var(--primary)] transition-colors"
                />
              </div>

              {/* Action Buttons */}
              <div className="flex gap-3">
                <button
                  onClick={() => setEditingExercise(null)}
                  className="flex-1 py-2.5 px-4 text-sm font-medium text-[var(--text-secondary)] bg-[var(--surface-hover)] rounded-xl hover:bg-[var(--border)] transition-colors"
                >
                  Annulla
                </button>
                <button
                  onClick={() => {
                    const name = document.getElementById('edit-name').value;
                    const muscles = document.getElementById('edit-muscles').value;
                    const description = document.getElementById('edit-description').value;
                    const gif = document.getElementById('edit-gif').value;
                    const difficulty = parseInt(document.getElementById('edit-difficulty').value, 10);
                    saveExerciseEdit(selectedExercise.exerciseKey, { name, muscles, description, gif, difficulty });
                  }}
                  className="flex-1 py-2.5 px-4 text-sm font-medium text-white bg-[var(--primary)] rounded-xl hover:bg-[var(--primary-light)] transition-colors"
                >
                  Salva
                </button>
              </div>
            </div>
          ) : (
            // View Mode
            <div className="card p-5 animate-slide-up">
              {/* Name */}
              <h2 className="text-xl font-bold mb-4">{selectedExercise.name}</h2>

              {/* Muscles */}
              {selectedExercise.muscles && (
                <div className="mb-4">
                  <h3 className="text-xs font-medium text-[var(--text-muted)] uppercase tracking-wide mb-2">
                    Muscoli coinvolti
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {selectedExercise.muscles.split(', ').map((muscle, i) => (
                      <span key={i} className="chip chip-primary text-sm">
                        {muscle}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Type */}
              {selectedExercise.type && (
                <div className="mb-4">
                  <h3 className="text-xs font-medium text-[var(--text-muted)] uppercase tracking-wide mb-2">
                    Tipologia
                  </h3>
                  <span className="chip chip-light text-sm capitalize">
                    {selectedExercise.type}
                  </span>
                </div>
              )}

              {/* Difficulty */}
              {selectedExercise.difficulty && (
                <div className="mb-4">
                  <h3 className="text-xs font-medium text-[var(--text-muted)] uppercase tracking-wide mb-2">
                    Difficoltà
                  </h3>
                  <DifficultyBadge level={selectedExercise.difficulty} size="md" />
                </div>
              )}

              {/* Description */}
              <div>
                <h3 className="text-xs font-medium text-[var(--text-muted)] uppercase tracking-wide mb-2">
                  Come eseguirlo
                </h3>
                <p className="text-[var(--text-secondary)] leading-relaxed">
                  {selectedExercise.description}
                </p>
              </div>
            </div>
          )}
        </div>

        <div className="h-14"></div>
        <BottomNav />
      </div>
    );
  }

  // Music Selection Screen
  if (screen === 'musicSelection') {
    return (
      <div className="min-h-screen bg-[var(--bg)]">
        {/* Header */}
        <div className="bg-[var(--surface)] border-b border-[var(--border)] p-4">
          <div className="max-w-2xl mx-auto flex items-center gap-3">
            <button
              onClick={closeMusicSelection}
              className="p-2 -ml-2 rounded-full hover:bg-[var(--surface-hover)]"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="15 18 9 12 15 6"></polyline>
              </svg>
            </button>
            <div>
              <h1 className="text-lg font-semibold">Brani Preferiti</h1>
              <p className="text-xs text-[var(--text-secondary)]">
                {favoriteMusicTracks.length > 0
                  ? `${favoriteMusicTracks.length} selezionati`
                  : 'Tutti i brani attivi'}
              </p>
            </div>
          </div>
        </div>

        <div className="p-4 max-w-2xl mx-auto">
          <p className="text-sm text-[var(--text-secondary)] mb-4">
            Seleziona i brani che vuoi ascoltare durante l'allenamento. Se non ne selezioni nessuno, verranno riprodotti tutti.
          </p>

          <div className="space-y-2">
            {musicTracks.map((track) => {
              const isFavorite = favoriteMusicTracks.includes(track.filename);
              const isPreviewing = previewingTrack === track.filename;

              return (
                <div
                  key={track.filename}
                  className={`card p-3 flex items-center gap-3 transition-colors ${
                    isFavorite ? 'border-[var(--primary)] bg-[var(--primary)]/5' : ''
                  }`}
                >
                  {/* Play/Stop Preview Button */}
                  <button
                    onClick={() => handlePreviewTrack(track.filename)}
                    className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors ${
                      isPreviewing
                        ? 'bg-[var(--primary)] text-white'
                        : 'bg-[var(--surface-hover)]'
                    }`}
                  >
                    {isPreviewing ? (
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                        <rect x="6" y="4" width="4" height="16" rx="1" />
                        <rect x="14" y="4" width="4" height="16" rx="1" />
                      </svg>
                    ) : (
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                        <polygon points="5 3 19 12 5 21 5 3" />
                      </svg>
                    )}
                  </button>

                  {/* Track Name */}
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-sm truncate">{track.name}</div>
                  </div>

                  {/* Favorite Toggle */}
                  <button
                    onClick={() => toggleMusicFavorite(track.filename)}
                    className="p-2 rounded-full hover:bg-[var(--surface-hover)]"
                  >
                    {isFavorite ? (
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="#EAB308" stroke="#EAB308" strokeWidth="2">
                        <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                      </svg>
                    ) : (
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="2">
                        <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                      </svg>
                    )}
                  </button>
                </div>
              );
            })}
          </div>

          {favoriteMusicTracks.length > 0 && (
            <button
              onClick={async () => {
                setFavoriteMusicTracks([]);
                audioManager.setMusicFavorites([]);
                await setSetting('musicFavorites', []);
              }}
              className="w-full mt-4 py-3 text-sm text-[var(--text-secondary)] border border-[var(--border)] rounded-xl"
            >
              Rimuovi tutti i preferiti
            </button>
          )}
        </div>
      </div>
    );
  }

  // Settings Screen
  if (screen === 'settings') {
    return (
      <div className="min-h-screen bg-[var(--bg)]">
        {/* Header */}
        <div className="bg-[var(--surface)] border-b border-[var(--border)] p-4">
          <div className="max-w-2xl mx-auto">
            <h1 className="text-lg font-semibold">Impostazioni</h1>
          </div>
        </div>

        <div className="px-4 py-6 max-w-2xl mx-auto">
          {/* Profile Section */}
          <div className="card p-4 mb-4">
            <h3 className="text-xs font-medium text-[var(--text-muted)] uppercase tracking-wide mb-3">
              Profilo
            </h3>
            {onboardingCompleted && userProfile ? (
              <button
                onClick={() => setShowProfile(true)}
                className="w-full flex items-center justify-between py-3"
              >
                <div className="flex items-center gap-3">
                  <div
                    className="w-10 h-10 rounded-full flex items-center justify-center"
                    style={{ background: 'linear-gradient(135deg, #F59E0B 0%, #C2410C 100%)' }}
                  >
                    <span className="text-white font-bold drop-shadow-sm">
                      {userProfile.name?.charAt(0)?.toUpperCase()}
                    </span>
                  </div>
                  <div className="text-left">
                    <div className="font-medium">{userProfile.name}</div>
                    <div className="text-sm text-[var(--text-secondary)]">Visualizza profilo</div>
                  </div>
                </div>
                <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24" className="text-[var(--text-muted)]">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </button>
            ) : (
              <button
                onClick={() => setShowOnboarding(true)}
                className="w-full btn-primary"
              >
                Completa il profilo
              </button>
            )}
          </div>

          {/* Battito cardiaco */}
          <div className="card p-4 mb-4">
            <h3 className="text-xs font-medium text-[var(--text-muted)] uppercase tracking-wide mb-3">
              Battito cardiaco
            </h3>
            <button onClick={toggleHrEnabled} className="w-full flex items-center justify-between py-1">
              <div className="text-left">
                <div className="font-medium text-sm">Sensore cardio</div>
                <div className="text-xs text-[var(--text-secondary)]">Fascia toracica o orologio che trasmette il battito via Bluetooth</div>
              </div>
              <div className={`w-11 h-6 flex-shrink-0 ml-3 rounded-full transition-colors flex items-center ${
                hrEnabled ? 'bg-[var(--primary)]' : 'bg-[var(--border)]'
              }`}>
                <div className={`w-4 h-4 rounded-full bg-white shadow transition-transform mx-1 ${
                  hrEnabled ? 'translate-x-5' : ''
                }`} />
              </div>
            </button>
            {hrEnabled && (<div className="mt-3">
            {hr.status === 'unsupported' ? (
              <p className="text-sm text-[var(--text-secondary)] leading-snug">
                Questo browser non può collegarsi ai sensori Bluetooth. Usa Chrome su Android o su computer.
              </p>
            ) : (
              <>
                <HeartConnectRow hr={hr} onConnect={connectHeart} onDisconnect={disconnectHeart} className="mb-3" />
                <ol className="text-xs text-[var(--text-secondary)] leading-snug mb-3 list-decimal pl-4 space-y-1">
                  <li><strong>Sul sensore</strong> attiva la trasmissione del battito (sugli orologi: “Trasmetti frequenza cardiaca”; sulle band Xiaomi: “Condividi FC”). Le fasce toraciche trasmettono da sole.</li>
                  <li><strong>Qui</strong> tocca Collega e scegli il sensore dall’elenco. Se l’elenco resta vuoto, usa “Mostra tutti i dispositivi”.</li>
                  <li>Se non compare nemmeno così: Bluetooth e posizione del telefono accesi, e a Chrome il permesso “Dispositivi nelle vicinanze”.</li>
                </ol>
              </>
            )}
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-medium">Battito a riposo</span>
                <input
                  type="number" inputMode="numeric" min="35" max="110"
                  value={hrRestSetting ?? ''} placeholder={String(DEFAULT_HR_REST)}
                  onChange={(e) => saveHrSetting('hrRest', setHrRestSetting)(e.target.value)}
                  className="w-full mt-1 p-2 text-sm border border-[var(--border)] rounded-lg bg-[var(--surface)] text-[var(--text)]"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium">Battito massimo</span>
                <input
                  type="number" inputMode="numeric" min="120" max="220"
                  value={hrMaxSetting ?? ''} placeholder={String(hrParams.max)}
                  onChange={(e) => saveHrSetting('hrMax', setHrMaxSetting)(e.target.value)}
                  className="w-full mt-1 p-2 text-sm border border-[var(--border)] rounded-lg bg-[var(--surface)] text-[var(--text)]"
                />
              </label>
            </div>
            <p className="text-[11px] text-[var(--text-muted)] leading-snug mt-2">
              Il battito a riposo lo trovi in Mi Fitness o nell’app del tuo orologio. Il massimo è stimato dall’età ({hrParams.max} bpm):
              se durante uno sforzo intenso vedi valori più alti, inserisci quello. Servono a calcolare zone, calorie e carico, che restano stime.
            </p>
            <p className="text-xs font-medium mt-4 mb-1.5">Le tue zone</p>
            <div className="space-y-1">
              {hrZoneRanges(hrParams).map(z => (
                <div key={z.id} className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full" style={{ background: z.color }} />{z.label}</span>
                  <span className="text-[var(--text-secondary)]">{z.from}-{z.to} bpm</span>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-[var(--text-muted)] leading-snug mt-2">
              Brucia grassi: sforzo comodo, il corpo usa in proporzione più grassi. Aerobica: allena cuore e fiato.
              Per dimagrire contano comunque le calorie totali, non la zona.
            </p>
            </div>)}
          </div>

          {/* Audio Section */}
          <div className="card p-4 mb-4">
            <h3 className="text-xs font-medium text-[var(--text-muted)] uppercase tracking-wide mb-3">
              Audio Allenamento
            </h3>

            {/* Voice Assistant */}
            <button
              onClick={toggleVoice}
              className="w-full flex items-center justify-between py-3 border-b border-[var(--border)]"
            >
              <div className="flex items-center gap-3">
                <span className="text-xl">🗣️</span>
                <div className="text-left">
                  <div className="font-medium text-sm">Voce Assistente</div>
                  <div className="text-xs text-[var(--text-secondary)]">Annuncia esercizi e suggerimenti</div>
                </div>
              </div>
              <div className={`w-11 h-6 flex-shrink-0 ml-3 rounded-full transition-colors flex items-center ${
                voiceEnabled ? 'bg-[var(--primary)]' : 'bg-[var(--border)]'
              }`}>
                <div className={`w-4 h-4 rounded-full bg-white shadow transition-transform mx-1 ${
                  voiceEnabled ? 'translate-x-5' : ''
                }`} />
              </div>
            </button>

            {/* Voice Selection */}
            {voiceEnabled && availableVoices.length > 0 && (
              <div className="py-3 border-b border-[var(--border)]">
                <div className="flex items-center gap-3 mb-2">
                  <span className="text-xl">🎙️</span>
                  <div className="text-left">
                    <div className="font-medium text-sm">Scegli Voce</div>
                    <div className="text-xs text-[var(--text-secondary)]">Seleziona la voce preferita</div>
                  </div>
                </div>
                <select
                  value={selectedVoice || ''}
                  onChange={(e) => handleVoiceChange(e.target.value)}
                  className="w-full mt-2 p-2 text-sm border border-[var(--border)] rounded-lg bg-[var(--surface)] text-[var(--text)]"
                >
                  {availableVoices.map((voice) => (
                    <option key={voice.name} value={voice.name}>
                      {voice.name} ({voice.lang})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Countdown Sounds */}
            <button
              onClick={toggleCountdown}
              className="w-full flex items-center justify-between py-3 border-b border-[var(--border)]"
            >
              <div className="flex items-center gap-3">
                <span className="text-xl">🔔</span>
                <div className="text-left">
                  <div className="font-medium text-sm">Suoni Countdown</div>
                  <div className="text-xs text-[var(--text-secondary)]">Beep negli ultimi 3 secondi</div>
                </div>
              </div>
              <div className={`w-11 h-6 flex-shrink-0 ml-3 rounded-full transition-colors flex items-center ${
                countdownEnabled ? 'bg-[var(--primary)]' : 'bg-[var(--border)]'
              }`}>
                <div className={`w-4 h-4 rounded-full bg-white shadow transition-transform mx-1 ${
                  countdownEnabled ? 'translate-x-5' : ''
                }`} />
              </div>
            </button>

            {/* Coach motivazionale */}
            <button
              onClick={toggleCoach}
              className="w-full flex items-center justify-between py-3 border-b border-[var(--border)]"
            >
              <div className="flex items-center gap-3">
                <span className="text-xl">💬</span>
                <div className="text-left">
                  <div className="font-medium text-sm">Coach motivazionale</div>
                  <div className="text-xs text-[var(--text-secondary)]">Qualche frase nei momenti chiave, mai a raffica</div>
                </div>
              </div>
              <div className={`w-11 h-6 flex-shrink-0 ml-3 rounded-full transition-colors flex items-center ${
                coachEnabled ? 'bg-[var(--primary)]' : 'bg-[var(--border)]'
              }`}>
                <div className={`w-4 h-4 rounded-full bg-white shadow transition-transform mx-1 ${
                  coachEnabled ? 'translate-x-5' : ''
                }`} />
              </div>
            </button>

            {/* Music */}
            <button
              onClick={toggleMusic}
              className="w-full flex items-center justify-between py-3 border-b border-[var(--border)]"
            >
              <div className="flex items-center gap-3">
                <span className="text-xl">🎵</span>
                <div className="text-left">
                  <div className="font-medium text-sm">Musica di Sottofondo</div>
                  <div className="text-xs text-[var(--text-secondary)]">Musica motivazionale durante l'allenamento</div>
                </div>
              </div>
              <div className={`w-11 h-6 flex-shrink-0 ml-3 rounded-full transition-colors flex items-center ${
                musicEnabled ? 'bg-[var(--primary)]' : 'bg-[var(--border)]'
              }`}>
                <div className={`w-4 h-4 rounded-full bg-white shadow transition-transform mx-1 ${
                  musicEnabled ? 'translate-x-5' : ''
                }`} />
              </div>
            </button>

            {/* Music Selection */}
            {musicEnabled && musicTracks.length > 0 && (
              <button
                onClick={() => navigateTo('musicSelection')}
                className="w-full flex items-center justify-between py-3"
              >
                <div className="flex items-center gap-3">
                  <span className="text-xl">⭐</span>
                  <div className="text-left">
                    <div className="font-medium text-sm">Seleziona Brani Preferiti</div>
                    <div className="text-xs text-[var(--text-secondary)]">
                      {favoriteMusicTracks.length > 0
                        ? `${favoriteMusicTracks.length} brani selezionati`
                        : 'Tutti i brani in riproduzione'}
                    </div>
                  </div>
                </div>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-[var(--text-muted)]">
                  <polyline points="9 18 15 12 9 6"></polyline>
                </svg>
              </button>
            )}
          </div>

          {/* Display Settings */}
          <div className="card p-4">
            <h3 className="text-xs font-medium text-[var(--text-muted)] uppercase tracking-wide mb-3">
              Visualizzazione
            </h3>
            <button
              onClick={toggleFullWidthAnimation}
              className="w-full flex items-center justify-between py-3"
            >
              <div className="flex items-center gap-3">
                <span className="text-xl">📺</span>
                <div className="text-left">
                  <div className="font-medium text-sm">Animazione a schermo intero</div>
                  <div className="text-xs text-[var(--text-secondary)]">Espandi l'animazione fino ai bordi dello schermo</div>
                </div>
              </div>
              <div className={`w-11 h-6 flex-shrink-0 ml-3 rounded-full transition-colors flex items-center ${
                fullWidthAnimation ? 'bg-[var(--primary)]' : 'bg-[var(--border)]'
              }`}>
                <div className={`w-4 h-4 rounded-full bg-white shadow transition-transform mx-1 ${
                  fullWidthAnimation ? 'translate-x-5' : ''
                }`} />
              </div>
            </button>
          </div>

          {/* App Info */}
          <div className="card p-4">
            <h3 className="text-xs font-medium text-[var(--text-muted)] uppercase tracking-wide mb-3">
              Informazioni
            </h3>
            <div className="text-sm text-[var(--text-secondary)]">
              <p>Rise</p>
              <p>Versione {APP_VERSION}</p>
              <p className="text-xs mt-1">Build: {BUILD_DATE}</p>
            </div>
          </div>

          {/* Disclaimer */}
          <div className="card p-4 mt-4">
            <h3 className="text-xs font-medium text-[var(--text-muted)] uppercase tracking-wide mb-3">
              {DISCLAIMER_TITLE}
            </h3>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed mb-4">
              {DISCLAIMER_INTRO}
            </p>
            <div className="space-y-3">
              {DISCLAIMER_POINTS.map((point, i) => (
                <div key={i} className="border-l-2 border-[var(--primary)]/40 pl-3">
                  <p className="text-sm font-medium mb-0.5">{point.title}</p>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{point.text}</p>
                </div>
              ))}
            </div>
            {userProfile?.disclaimerAcceptedAt && (
              <p className="text-xs text-[var(--text-muted)] mt-4">
                Accettata il {new Date(userProfile.disclaimerAcceptedAt).toLocaleDateString('it-IT')}
              </p>
            )}
          </div>
        </div>

        <div className="h-14"></div>
        <BottomNav />
      </div>
    );
  }

  // Detail Screen
  if (screen === 'detail') {
    // Check if phase is unlocked
    const phaseUnlocked = isPhaseUnlocked(currentPhaseNumber);
    // Check if this day can be started (day 1 or previous day completed)
    const canStartThisDay = phaseUnlocked && (day === 1 || completed.includes(day - 1));
    const isDayCompleted = completed.includes(day);

    return (
      <div className="min-h-screen bg-[var(--bg)]">
        <div className="relative">
          <div className="absolute top-4 left-4 z-10">
            <button
              onClick={() => { setSelectedDay(null); window.history.back(); }}
              className="w-10 h-10 bg-[var(--surface)] rounded-full flex items-center justify-center border border-[var(--border)]"
            >
              <BackIcon />
            </button>
          </div>
          <div
            className={`h-48 flex items-center justify-center relative ${
              isDayCompleted ? 'hero-sunrise-done' : !phaseUnlocked || !canStartThisDay ? 'hero-sunrise-locked' : 'hero-sunrise'
            }`}
          >
            <div className="text-center relative z-10">
              <span className="text-white/80 text-xs font-semibold uppercase tracking-[0.3em] block mb-1">
                {getThemeLabel(curr?.image)}
              </span>
              <span className="text-white text-5xl font-bold tracking-tight block mb-3 drop-shadow-sm">
                Giorno {day}
              </span>
              <span className="text-white/90 text-sm font-medium bg-white/20 px-3 py-0.5 rounded-full">
                Fase {currentPhaseNumber}
              </span>
              {isDayCompleted && (
                <span className="text-white/90 text-xs mt-2 flex items-center justify-center gap-1"><CheckIcon /> Completato</span>
              )}
              {!phaseUnlocked && (
                <span className="text-white/90 text-xs mt-2 flex items-center justify-center gap-1"><LockIcon /> Fase bloccata</span>
              )}
              {phaseUnlocked && !canStartThisDay && !isDayCompleted && (
                <span className="text-white/90 text-xs mt-2 flex items-center justify-center gap-1"><LockIcon /> Completa prima il giorno {day - 1}</span>
              )}
            </div>
          </div>
        </div>

        <div className="px-4 max-w-2xl mx-auto -mt-6 relative z-10">
          <div className="card p-5 animate-slide-up">
            <h2 className="text-xl font-bold mb-2">{curr?.title}</h2>
            <div className="flex items-center gap-3 mb-5 text-sm text-[var(--text-secondary)] flex-wrap">
              <span className="flex items-center gap-1">
                <FlameIcon />
                {curr?.calories} kcal
              </span>
              <span className="flex items-center gap-1">
                <TimerIcon />
                ~{(curr?.duration || 0) + (['light', 'recovery'].includes(curr?.image) ? 0 : 6)} min
              </span>
              <DifficultyBadge level={getWorkoutDifficulty(curr?.exercises)} />
            </div>

            {/* Workout structure info */}
            <div className="bg-[var(--surface-hover)] rounded-lg p-3 mb-5 text-sm">
              {['light', 'recovery'].includes(curr?.image) ? (
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full bg-[var(--primary)]"></div>
                  <span>
                    {curr?.image === 'recovery' ? 'Allungamento profondo' : 'Mobilità leggera'} ({curr?.exercises?.length} esercizi) — senza riscaldamento né check-in
                  </span>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-3 h-3 rounded-full bg-amber-400"></div>
                    <span>Riscaldamento (~3 min)</span>
                  </div>
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-3 h-3 rounded-full bg-[var(--primary)]"></div>
                    <span>Allenamento ({curr?.exercises?.length} esercizi)</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="w-3 h-3 rounded-full bg-orange-900"></div>
                    <span>Defaticamento (~3 min)</span>
                  </div>
                </>
              )}
            </div>

            {/* Show start button only if day can be started and not completed */}
            {canStartThisDay && !isDayCompleted && (
              <>
                <HeartConnectRow hr={hrUi} onConnect={connectHeart} onDisconnect={disconnectHeart} className="mb-3" />
                <button onClick={startWorkout} className="btn-primary w-full mb-3">
                  {['light', 'recovery'].includes(curr?.image)
                    ? 'INIZIA'
                    : (onboardingCompleted && userProfile ? 'INIZIA CHECK-IN' : 'VAI ALL\'ALLENAMENTO')}
                </button>

                {['totalbody', 'upper', 'legs'].includes(curr?.image) && (
                  <button onClick={startMinimalWorkout} className="btn-secondary w-full mb-5 text-sm">
                    Poco tempo? Minimo vitale (~8 min)
                  </button>
                )}

                {['totalbody', 'upper', 'legs', 'core', 'glutes'].includes(curr?.image) && (
                  <div className="bg-[var(--surface-hover)] rounded-lg p-3 mb-5 text-sm">
                    <p className="font-medium">Come lavorare oggi</p>
                    <p className="text-[var(--text-secondary)] text-xs leading-snug mt-0.5">
                      Scendi in 2-3 secondi, risali deciso. A fine esercizio dovresti avere ancora 2-3 ripetizioni di margine:
                      se ne avresti molte di più, rallenta la discesa. È lo sforzo, non la durata, a far crescere la forza.
                    </p>
                  </div>
                )}

                {['light', 'recovery'].includes(curr?.image) && extraFamilies.some(fam => fam.id === 'cardio') && (
                  <button onClick={() => navigateTo('extras')} className="btn-secondary w-full mb-5 text-sm">
                    Hai 10 minuti in più? Aggiungi il cardio
                  </button>
                )}

                {onboardingCompleted && userProfile && !['light', 'recovery'].includes(curr?.image) && (
                  <div className="bg-[var(--primary)]/10 rounded-lg p-3 mb-5 text-sm">
                    <div className="flex items-center gap-2">
                      <span className="text-lg">📋</span>
                      <div>
                        <p className="font-medium text-[var(--primary)]">Check-in pre-allenamento</p>
                        <p className="text-[var(--text-secondary)] text-xs">Ti faremo alcune domande per personalizzare il workout</p>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}

            {/* Show repeat button if day is completed */}
            {isDayCompleted && (
              <div className="bg-amber-50 rounded-lg p-4 mb-5 text-sm">
                <div className="flex items-center gap-2 text-amber-700">
                  <CheckIcon />
                  <span className="font-medium">Hai già completato questo allenamento!</span>
                </div>
                <button
                  onClick={startWorkout}
                  className="btn-secondary w-full mt-3"
                >
                  Ripeti allenamento
                </button>
              </div>
            )}

            {/* Show locked message if phase is locked */}
            {!phaseUnlocked && (
              <div className="bg-gray-100 rounded-lg p-4 mb-5 text-sm text-center">
                <span className="text-2xl block mb-2">🔒</span>
                <p className="text-gray-600 font-medium">Fase bloccata</p>
                <p className="text-gray-500 text-xs mt-1">Completa la Fase {currentPhaseNumber - 1} per sbloccare</p>
              </div>
            )}

            {/* Show locked message if previous day not completed (but phase is unlocked) */}
            {phaseUnlocked && !canStartThisDay && !isDayCompleted && (
              <div className="bg-gray-100 rounded-lg p-4 mb-5 text-sm text-center">
                <span className="text-2xl block mb-2">🔒</span>
                <p className="text-gray-600 font-medium">Allenamento bloccato</p>
                <p className="text-gray-500 text-xs mt-1">Completa prima il giorno {day - 1} per sbloccare questo allenamento</p>
              </div>
            )}

            <h3 className="text-xs font-medium text-[var(--text-muted)] uppercase tracking-wide mb-3">
              Piano di allenamento
            </h3>
            <div className="space-y-2">
              {curr?.exercises?.map((exercise, i) => (
                <div key={i} className="exercise-card">
                  <ExerciseMedia
                    src={exercise.gif}
                    alt={exercise.name}
                    className="exercise-thumbnail"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-sm truncate">{exercise.name}</div>
                    <div className="text-xs text-[var(--text-secondary)] flex items-center gap-2">
                      <span className="flex items-center gap-1">
                        <TimerIcon />
                        {exercise.duration} sec
                      </span>
                      <DifficultyBadge level={exercise.difficulty} showLabel={false} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="h-24"></div>
      </div>
    );
  }

  // Treadmill Journey Screen
  if (screen === 'extras') {
    const doneCount = (id) => extraCompletedSessions.filter(x => x.extraId === id && x.completed !== false).length;
    const thisYear = new Date().getFullYear();
    return (
      <div className="min-h-screen bg-[var(--bg)]">
        <div className="relative">
          <div className="absolute top-4 left-4 z-10">
            <button
              onClick={() => window.history.back()}
              className="w-10 h-10 bg-[var(--surface)] rounded-full flex items-center justify-center border border-[var(--border)]"
              aria-label="Indietro"
            >
              <BackIcon />
            </button>
          </div>
          <div className="h-28 flex items-center justify-center relative hero-ochre">
            <div className="text-center relative z-10 px-14">
              <h1 className="text-white text-base font-bold">Sessioni extra</h1>
              <p className="text-white/85 text-xs mt-0.5">Da aggiungere al piano quando vuoi: non cambiano i tuoi 28 giorni</p>
            </div>
          </div>
        </div>

        <div className="px-4 max-w-2xl mx-auto mt-4">
          {extraNotice && (
            <div className="card p-3 mb-4 flex items-start gap-3 animate-slide-up" role="status">
              <div className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 ${extraNotice.kind === 'tooShort' ? 'bg-[var(--border)]' : 'bg-[var(--primary)]'}`}>
                <CheckIcon />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold">
                  {extraNotice.kind === 'completed' ? 'Sessione completata' : extraNotice.kind === 'partial' ? 'Sessione salvata' : 'Sessione non registrata'}
                </p>
                <p className="text-xs text-[var(--text-secondary)] leading-snug">
                  {extraNotice.kind === 'tooShort'
                    ? 'Meno di 30 secondi di attività.'
                    : `${extraNotice.title} · ${formatTime(extraNotice.duration || 0)}${extraNotice.kind === 'partial' ? ' (parziale): ogni minuto conta.' : ' registrati nella tua settimana.'}`}
                </p>
                <HrSummary summary={extraNotice.hr} className="mt-2" />
              </div>
              <button onClick={() => setExtraNotice(null)} aria-label="Chiudi avviso" className="w-7 h-7 flex items-center justify-center flex-shrink-0 text-[var(--text-muted)]">
                <CloseIcon />
              </button>
            </div>
          )}

          <HeartConnectRow hr={hrUi} onConnect={connectHeart} onDisconnect={disconnectHeart} className="mb-4" />

          {extraFamilies.map(family => (
            <div key={family.id} className="card p-4 mb-4">
              <h2 className="text-base font-bold">{family.name}</h2>
              <p className="text-xs text-[var(--text-secondary)] leading-snug mt-1">{family.description}</p>
              <p className="text-xs text-[var(--text-secondary)] leading-snug mt-2">
                <span className="font-semibold text-[var(--primary)]">Perché: </span>{family.why}
              </p>
              <div className="space-y-2 mt-3">
                {family.sessions.map(session => {
                  const n = doneCount(session.id);
                  return (
                    <div key={session.id} className="bg-[var(--surface-hover)] rounded-xl p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold">{session.name}</p>
                          <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                            {session.minutes} min · {session.effort}{n > 0 ? ` · fatta ${n} ${n === 1 ? 'volta' : 'volte'}` : ''}
                          </p>
                          <p className="text-xs text-[var(--text-secondary)] leading-snug mt-1">{session.focus}</p>
                        </div>
                        <button
                          onClick={() => startExtraSession(family, session)}
                          className="bg-[var(--primary)] text-white text-[11px] font-semibold py-2 px-4 rounded-full flex-shrink-0"
                          aria-label={`Inizia ${session.name}`}
                        >
                          INIZIA
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
              {family.hint && <p className="text-[11px] text-[var(--text-muted)] leading-snug mt-3">{family.hint}</p>}
            </div>
          ))}

          {extraCompletedSessions.length > 0 && (
            <div className="card p-4 mb-4">
              <div className="flex items-baseline justify-between mb-2">
                <h3 className="text-sm font-semibold">Le tue sessioni extra</h3>
                <span className="text-[11px] text-[var(--text-muted)]">dalla più recente</span>
              </div>
              <div className="divide-y divide-[var(--border)]">
                {extraCompletedSessions.slice(0, 8).map((x, i) => {
                  const d = new Date(x.date);
                  const date = d.toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short', ...(d.getFullYear() !== thisYear ? { year: 'numeric' } : {}) });
                  return (
                    <div key={x.id ?? i} className="flex items-center justify-between gap-2 py-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-medium min-w-[5.5rem] whitespace-nowrap flex-shrink-0">{date}</span>
                        <span className="text-[var(--text-secondary)] truncate">{x.title}</span>
                        {x.completed === false && (
                          <span className="text-[10px] bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded-full flex-shrink-0">parziale</span>
                        )}
                      </div>
                      <span className="text-[var(--text-secondary)] flex-shrink-0">{formatTime(x.duration || 0)}{x.hr?.avg > 0 ? ` · ♥ ${x.hr.avg}` : ''}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
        <div className="h-6"></div>
      </div>
    );
  }

  if (screen === 'treadmill') {
    // Use selected program or default to first one
    const program = selectedTreadmillProgram || treadmillPrograms[0];
    const weekData = program?.weeks?.find(w => w.week === selectedTreadmillWeek);
    const currentPhaseInfo = program?.phases?.find(p => p.weeks.includes(selectedTreadmillWeek));
    const hasIncline = treadmillIncline !== false;
    const weekSessions = treadmillWeekSessions(program, selectedTreadmillWeek, hasIncline);
    const programLocked = (prog) => Boolean(prog?.requiresIncline) && treadmillIncline === false;
    const saveTreadmillIncline = (value) => {
      setTreadmillIncline(value);
      setSetting('treadmillIncline', value).catch(() => {});
      if (value === false && program?.requiresIncline) {
        const fallback = treadmillPrograms.find(p => !p.requiresIncline);
        if (fallback) { setSelectedTreadmillProgram(fallback); setSelectedTreadmillWeek(1); setSelectedTreadmillSession(0); }
      }
    };
    const sessionIdx = Math.min(selectedTreadmillSession, Math.max(0, weekSessions.length - 1));
    const sessionData = weekSessions[sessionIdx] || null;
    const sessionSegments = sessionData?.segments || [];
    const sessionMinutes = sessionData ? (sessionData.totalDuration || Math.round(sessionSegments.reduce((a, s) => a + s.duration, 0) / 60)) : 0;
    const fmtSeg = (seg) => `${seg.speed} km/h${seg.incline ? ` · ${seg.incline}%` : ''}`;
    const sessionIntensity = treadmillIntensity(sessionData);
    // Riepilogo del livello: intervallo di durata e intensità più alta tra le sue sedute
    const levelSummary = (() => {
      if (!weekSessions.length) return null;
      const mins = weekSessions.map(s => s.totalDuration || Math.round((s.segments || []).reduce((a, x) => a + x.duration, 0) / 60));
      const lo = Math.min(...mins), hi = Math.max(...mins);
      const intensity = weekSessions.map(treadmillIntensity).filter(Boolean).sort((a, b) => b.score - a.score)[0];
      return intensity ? { minutes: lo === hi ? `${lo}` : `${lo}-${hi}`, intensity } : null;
    })();

    return (
      <div className="min-h-screen bg-[var(--bg)]">
        {/* Domanda iniziale: il tapis ha la pendenza regolabile? */}
        {treadmillIncline === null && treadmillPrograms.length > 0 && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="bg-white rounded-2xl p-5 max-w-sm w-full animate-slide-up">
              <h2 className="text-lg font-bold mb-1">Il tuo tapis roulant ha la pendenza regolabile?</h2>
              <p className="text-sm text-[var(--text-secondary)] mb-4">
                Alcuni programmi usano tratti in salita. Se il tuo tapis regola solo la velocità, li adattiamo con tratti più veloci in piano. Puoi cambiare la scelta in qualsiasi momento.
              </p>
              <div className="space-y-2">
                <button onClick={() => saveTreadmillIncline(true)} className="btn-primary w-full">SÌ, HA LA PENDENZA</button>
                <button
                  onClick={() => saveTreadmillIncline(false)}
                  className="w-full py-3 rounded-full border-2 border-[var(--border)] font-semibold text-[var(--text)]"
                >
                  NO, SOLO VELOCITÀ
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Program Selection Modal */}
        {showTreadmillProgramSelector && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setShowTreadmillProgramSelector(false)}>
            <div className="bg-white rounded-2xl p-5 max-w-sm w-full max-h-[85vh] flex flex-col animate-slide-up" onClick={e => e.stopPropagation()}>
              <div className="flex items-center justify-between mb-4 flex-shrink-0">
                <h2 className="text-lg font-bold">Seleziona Programma</h2>
                <button
                  onClick={() => setShowTreadmillProgramSelector(false)}
                  className="w-8 h-8 rounded-full bg-[var(--surface-hover)] flex items-center justify-center"
                >
                  <CloseIcon />
                </button>
              </div>
              <div className="space-y-2 overflow-y-auto overscroll-contain min-h-0 -mr-2 pr-2">
                {treadmillPrograms.map((prog) => {
                  const isCurrent = program?.id === prog.id;
                  const locked = programLocked(prog);
                  return (
                    <button
                      key={prog.id}
                      disabled={locked}
                      onClick={() => {
                        if (locked) return;
                        setSelectedTreadmillProgram(prog);
                        setSelectedTreadmillWeek(1);
                        setSelectedTreadmillSession(0);
                        setShowTreadmillProgramSelector(false);
                      }}
                      className={`w-full flex items-center justify-between p-4 rounded-xl border-2 transition-all ${
                        locked ? 'opacity-50 border-[var(--border)] cursor-not-allowed' :
                        isCurrent
                          ? 'border-[var(--primary)] bg-[var(--primary)]/10'
                          : 'border-[var(--border)] hover:border-[var(--primary)]/50'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span className="text-2xl">{prog.icon}</span>
                        <div className="text-left">
                          <p className="font-semibold">{prog.name}</p>
                          <p className="text-xs text-[var(--text-secondary)]">{prog.description}</p>
                          <p className="text-[10px] text-[var(--text-muted)] mt-1">
                            {prog.difficulty} · {prog.totalWeeks} {prog.totalWeeks === 1 ? 'livello' : 'livelli'} · consigliato {prog.weeks?.[0]?.sessionsPerWeek}x a settimana
                            {prog.prerequisite && prog.prerequisite !== 'Nessuno.' ? ` · Richiede: ${prog.prerequisite}` : ''}
                          </p>
                          {locked && (
                            <p className="text-[10px] font-semibold text-[var(--primary)] mt-1">Non disponibile: richiede la pendenza regolabile</p>
                          )}
                        </div>
                      </div>
                      {isCurrent && (
                        <div className="w-6 h-6 rounded-full bg-[var(--primary)] flex items-center justify-center">
                          <CheckIcon />
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Header */}
        <div className="relative">
          <div className="absolute top-4 left-4 z-10">
            <button
              onClick={() => window.history.back()}
              className="w-10 h-10 bg-[var(--surface)] rounded-full flex items-center justify-center border border-[var(--border)]"
            >
              <BackIcon />
            </button>
          </div>
          <div className="h-28 flex items-center justify-center relative hero-dusk">
            <div className="text-center relative z-10">
              <div className="flex items-center justify-center gap-2 mb-0.5">
                <span className="text-white"><ActivityIcon /></span>
                <h1 className="text-white text-base font-bold">
                  Treadmill Journey
                </h1>
              </div>
              {/* Program selector button */}
              {treadmillPrograms.length > 0 && (
                <button
                  onClick={() => setShowTreadmillProgramSelector(true)}
                  className="flex items-center gap-2 text-sm text-white font-medium mx-auto bg-white/25 px-4 py-1.5 rounded-full mt-1"
                >
                  {program?.icon} {program?.name}
                  <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="px-4 max-w-2xl mx-auto mt-4 relative z-10">
          {/* Esito dell'ultima sessione (completata, parziale, recuperata) */}
          {treadmillNotice && (() => {
            const t = formatTime(treadmillNotice.duration || 0);
            const km = treadmillNotice.distance > 0 ? ` · ${treadmillNotice.distance.toFixed(2)} km` : '';
            const copy = {
              completed: ['Sessione completata', `${t}${km} registrati nel tuo storico.`],
              partial: ['Sessione salvata', `Ti sei fermato a ${t}${km}: è nel tuo storico come parziale. Ogni minuto conta.`],
              recovered: ['Sessione recuperata', `L’app si era chiusa durante l’allenamento: abbiamo registrato ${t}${km}.`],
              tooShort: ['Sessione non registrata', `Meno di ${TREADMILL_MIN_SAVE_SECONDS} secondi di attività.`],
            }[treadmillNotice.kind] || ['Sessione salvata', `${t}${km}`];
            return (
              <div className="card p-3 mb-4 flex items-start gap-3 animate-slide-up" role="status">
                <div className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 ${treadmillNotice.kind === 'tooShort' ? 'bg-[var(--border)]' : 'bg-[var(--primary)]'}`}>
                  <CheckIcon />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold">{copy[0]}</p>
                  <p className="text-xs text-[var(--text-secondary)] leading-snug">{copy[1]}</p>
                  <HrSummary summary={treadmillNotice.hr} className="mt-2" />
                </div>
                <button onClick={() => setTreadmillNotice(null)} aria-label="Chiudi avviso" className="w-7 h-7 flex items-center justify-center flex-shrink-0 text-[var(--text-muted)]">
                  <CloseIcon />
                </button>
              </div>
            );
          })()}

          <HeartConnectRow hr={hrUi} onConnect={connectHeart} onDisconnect={disconnectHeart} className="mb-4" />

          {/* Week Selector Card */}
          <div className="card p-4 mb-4 animate-slide-up">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="text-base font-bold">Livello {selectedTreadmillWeek}<span className="text-xs font-normal text-[var(--text-muted)]"> di {program?.totalWeeks || 1}</span></h2>
                {levelSummary && (
                  <p className="text-[11px] text-[var(--text-secondary)] flex items-center gap-1.5 mt-0.5">
                    <span>{levelSummary.minutes} min</span>
                    <span className="text-[var(--text-muted)]">·</span>
                    <IntensityBars level={levelSummary.intensity.level} />
                    <span>{levelSummary.intensity.label}</span>
                  </p>
                )}
              </div>
              {currentPhaseInfo && (
                <span className="text-[10px] bg-[var(--primary)]/10 text-[var(--primary)] px-2 py-1 rounded-full font-medium">
                  {currentPhaseInfo.name}
                </span>
              )}
            </div>

            {/* Pillole dei livelli */}
            <div className="flex gap-1.5 overflow-x-auto pb-2 -mx-1 px-1">
              {Array.from({ length: program?.totalWeeks || 12 }, (_, i) => i + 1).map(week => (
                <button
                  key={week}
                  aria-label={`Livello ${week}`}
                  onClick={() => { setSelectedTreadmillWeek(week); setSelectedTreadmillSession(0); }}
                  className={`flex-shrink-0 w-8 h-8 rounded-full text-xs font-medium transition-all ${
                    week === selectedTreadmillWeek
                      ? 'bg-[var(--primary)] text-white'
                      : 'bg-[var(--surface-hover)] text-[var(--text-secondary)] hover:bg-[var(--primary)]/20'
                  }`}
                >
                  {week}
                </button>
              ))}
            </div>

            {currentPhaseInfo?.description && (
              <p className="text-xs text-[var(--text-secondary)] mt-1">{currentPhaseInfo.description}</p>
            )}
            {(program?.totalWeeks || 1) > 1 && (
              <p className="text-[11px] text-[var(--text-muted)] mt-1 leading-snug">
                I livelli crescono per durata e intensità: scegli quello adatto a oggi, non serve seguirli in ordine.
              </p>
            )}
            {treadmillIncline !== null && (
              <div className="flex items-center justify-between mt-2 text-[11px] text-[var(--text-muted)]">
                <span>Tapis con pendenza: <strong className="text-[var(--text-secondary)]">{treadmillIncline ? 'sì' : 'no, solo velocità'}</strong></span>
                <button onClick={() => saveTreadmillIncline(!treadmillIncline)} className="text-[var(--primary)] font-semibold">Cambia</button>
              </div>
            )}

            {/* Session Info */}
            {weekData && sessionSegments.length > 0 && (
              <div className="mt-4 pt-4 border-t border-[var(--border)]">
                <div className="flex gap-4 text-sm text-[var(--text-secondary)] mb-3">
                  <span className="flex items-center gap-1">
                    <TimerIcon />
                    {sessionMinutes} min
                  </span>
                  {sessionIntensity && (
                    <span className="flex items-center gap-1.5">
                      <FlameIcon />
                      <IntensityBars level={sessionIntensity.level} />
                      {sessionIntensity.label}
                    </span>
                  )}
                </div>

                {/* Sedute del livello (A/B/C) */}
                {weekSessions.length > 1 && (
                  <div className="flex gap-1.5 mb-3">
                    {weekSessions.map((s, i) => (
                      <button
                        key={i}
                        onClick={() => setSelectedTreadmillSession(i)}
                        className={`flex-1 min-w-0 rounded-xl px-2 py-2 text-left border transition-all ${
                          i === sessionIdx
                            ? 'border-[var(--primary)] bg-[var(--primary)]/10'
                            : 'border-[var(--border)] bg-[var(--surface-hover)]'
                        }`}
                      >
                        {(() => {
                          const [letter, ...rest] = (s.name || `Seduta ${i + 1}`).split(' · ');
                          const mins = s.totalDuration || Math.round((s.segments || []).reduce((a, x) => a + x.duration, 0) / 60);
                          const inten = treadmillIntensity(s);
                          return (
                            <>
                              <p className={`text-sm font-bold leading-none flex items-center gap-1 ${i === sessionIdx ? 'text-[var(--primary)]' : ''}`}>
                                {letter}
                                <span className="text-[10px] font-normal text-[var(--text-muted)]">{mins} min</span>
                                {inten && <IntensityBars level={inten.level} className="ml-auto" />}
                              </p>
                              <p className="text-[11px] leading-tight mt-1 text-[var(--text-secondary)]">{rest.join(' · ') || ' '}</p>
                            </>
                          );
                        })()}
                      </button>
                    ))}
                  </div>
                )}
                {sessionData?.focus && (
                  <p className={`text-sm font-medium ${sessionData.why ? 'mb-1' : 'mb-3'}`}>{sessionData.focus}</p>
                )}
                {sessionData?.why && (
                  <p className="text-xs text-[var(--text-secondary)] leading-snug mb-3">
                    <span className="font-semibold text-[var(--primary)]">Perché: </span>{sessionData.why}
                  </p>
                )}

                {/* Segments Preview */}
                <div className="space-y-2 mb-4">
                  {sessionSegments.slice(0, 5).map((seg, i) => (
                    <div key={i} className="flex items-center justify-between text-sm">
                      <span className="text-[var(--text-secondary)]">{seg.activity}</span>
                      <div className="flex items-center gap-3">
                        <span className="text-[var(--primary)] font-medium">{fmtSeg(seg)}</span>
                        <span className="text-[var(--text-muted)] text-xs">{Math.floor(seg.duration / 60)}:{(seg.duration % 60).toString().padStart(2, '0')}</span>
                      </div>
                    </div>
                  ))}
                  {sessionSegments.length > 5 && (
                    <p className="text-xs text-[var(--text-muted)] text-center">
                      +{sessionSegments.length - 5} altri segmenti
                    </p>
                  )}
                </div>

                <button
                  onClick={() => {
                    try {
                      const segments = sessionSegments;
                      if (!segments || segments.length === 0) {
                        console.error('No segments found');
                        return;
                      }
                      const programToUse = program || treadmillPrograms[0];
                      if (!programToUse) {
                        console.error('No program found');
                        return;
                      }
                      setSelectedTreadmillProgram(programToUse);
                      setSelectedTreadmillSession(sessionIdx);
                      coachRef.current = createCoach({ enabled: coachEnabled, tone: 'normal', name: userProfile?.name || '' });
                      setCoachMessage(null);
                      treadmillStartedAtRef.current = new Date().toISOString();
                      resetHrSession();
                      setTreadmillNotice(null);
                      setShowTreadmillExitConfirm(false);
                      setTreadmillSegmentIndex(0);
                      setTreadmillSegmentTimer(segments[0].duration);
                      setTreadmillTotalElapsed(0);
                      setTreadmillCalories(0);
                      setTreadmillDistance(0);
                      treadmillElapsedRef.current = 0;
                      treadmillCaloriesRef.current = 0;
                      treadmillCaloriesFloatRef.current = 0;
                      treadmillDistanceRef.current = 0;
                      setTreadmillPaused(false);
                      setTreadmillActive(true);
                      // Start music for treadmill session
                      if (audioEnabled) {
                        audioManager.startWorkout();
                      }
                      setScreen('treadmillWorkout');
                    } catch (e) {
                      console.error('Error starting treadmill session:', e);
                    }
                  }}
                  className="btn-primary w-full"
                >
                  INIZIA SESSIONE
                </button>
                {weekData.sessionsPerWeek > 0 && (
                  <p className="text-[11px] text-[var(--text-muted)] text-center mt-2">
                    Frequenza consigliata: {weekData.sessionsPerWeek} sedute a settimana
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Speed Legend */}
          {program?.speedLegend && (
            <div className="card p-4 mb-4">
              <h3 className="text-sm font-semibold mb-3">Legenda Velocità</h3>
              <div className="space-y-2">
                {program.speedLegend.map((item, i) => (
                  <div key={i} className="flex items-center justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <span className="text-[var(--text-secondary)]">{item.level}</span>
                      {item.feeling && <p className="text-[11px] text-[var(--text-muted)] leading-snug">{item.feeling}</p>}
                    </div>
                    <span className="font-medium flex-shrink-0">{item.speed} km/h</span>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-[var(--text-muted)] mt-3 leading-snug">
                Le velocità sono un punto di partenza: regolale a tuo piacere. Se riesci a parlare a frasi intere, il ritmo è quello giusto.
              </p>
            </div>
          )}

          {/* Consigli del programma */}
          {program?.tips?.length > 0 && (
            <div className="card p-4 mb-4">
              <h3 className="text-sm font-semibold mb-2">Per non mollare</h3>
              <ul className="space-y-1.5">
                {program.tips.map((tip, i) => (
                  <li key={i} className="flex gap-2 text-xs text-[var(--text-secondary)] leading-snug">
                    <span className="text-[var(--primary)] flex-shrink-0">●</span>
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Completed Sessions */}
          {(() => {
            // Filter sessions for current program
            const programSessions = treadmillCompletedSessions.filter(s => s.programId === program?.id);
            if (programSessions.length === 0) return null;

            // Elenco unico, dalla più recente alla più vecchia
            const sorted = [...programSessions].sort((a, b) => new Date(b.date) - new Date(a.date));
            const LIMIT = 8;
            const visible = showAllTreadmillSessions ? sorted : sorted.slice(0, LIMIT);
            const thisYear = new Date().getFullYear();
            const totalKm = sorted.reduce((a, s) => a + (s.distance || 0), 0);
            const totalMin = Math.round(sorted.reduce((a, s) => a + (s.duration || 0), 0) / 60);
            const fmtTotal = totalMin >= 60 ? `${Math.floor(totalMin / 60)} h ${totalMin % 60} min` : `${totalMin} min`;

            return (
              <div className="card p-4 mb-4">
                <div className="flex items-baseline justify-between mb-1">
                  <h3 className="text-sm font-semibold">Le tue sessioni</h3>
                  <span className="text-[11px] text-[var(--text-muted)]">dalla più recente</span>
                </div>
                <p className="text-xs text-[var(--text-secondary)] mb-3">
                  {sorted.length} {sorted.length === 1 ? 'sessione' : 'sessioni'} · {fmtTotal}{totalKm > 0 ? ` · ${totalKm.toFixed(1)} km` : ''}
                </p>
                <div className="divide-y divide-[var(--border)]">
                  {visible.map((s, i) => {
                    const d = new Date(s.date);
                    const date = d.toLocaleDateString('it-IT', {
                      weekday: 'short', day: 'numeric', month: 'short',
                      ...(d.getFullYear() !== thisYear ? { year: 'numeric' } : {})
                    });
                    const letter = s.sessionName ? s.sessionName.split(' · ')[0] : null;
                    return (
                      <div key={s.id ?? i} className="flex items-center justify-between gap-2 py-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[var(--text)] font-medium min-w-[5.5rem] whitespace-nowrap flex-shrink-0">{date}</span>
                          <span className="text-[10px] bg-[var(--primary)]/10 text-[var(--primary)] px-2 py-0.5 rounded-full font-medium flex-shrink-0">
                            Livello {s.week || 1}{letter ? ` · ${letter}` : ''}
                          </span>
                          {s.completed === false && (
                            <span className="text-[10px] bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded-full flex-shrink-0">parziale</span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 text-[var(--text-secondary)] flex-shrink-0">
                          <span>{formatTime(s.duration || 0)}</span>
                          {s.hr?.avg > 0 && (
                            <>
                              <span className="text-[var(--text-muted)]">·</span>
                              <span>♥ {s.hr.avg}</span>
                            </>
                          )}
                          {s.distance > 0 && (
                            <>
                              <span className="text-[var(--text-muted)]">·</span>
                              <span>{s.distance.toFixed(2)} km</span>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
                {sorted.length > LIMIT && (
                  <button
                    onClick={() => setShowAllTreadmillSessions(v => !v)}
                    className="w-full mt-2 pt-2 text-xs font-semibold text-[var(--primary)]"
                  >
                    {showAllTreadmillSessions ? 'Mostra meno' : `Mostra tutte (${sorted.length})`}
                  </button>
                )}
              </div>
            );
          })()}
        </div>

        <div className="h-6"></div>
      </div>
    );
  }

  // Treadmill Workout Screen
  if (screen === 'treadmillWorkout' && treadmillActive) {
    const program = selectedTreadmillProgram;
    const sessionData = getTreadmillSession(program, selectedTreadmillWeek, selectedTreadmillSession, treadmillIncline !== false);
    const segments = sessionData?.segments || [];
    const currentSegment = segments[treadmillSegmentIndex];

    // Calculate total duration and elapsed time per segment
    const totalDuration = segments.reduce((sum, seg) => sum + seg.duration, 0);
    const elapsedBeforeCurrent = segments.slice(0, treadmillSegmentIndex).reduce((sum, seg) => sum + seg.duration, 0);
    const elapsedInCurrent = currentSegment ? currentSegment.duration - treadmillSegmentTimer : 0;
    const totalElapsed = elapsedBeforeCurrent + elapsedInCurrent;
    const totalRemaining = totalDuration - totalElapsed;

    // Format time as MM:SS
    const formatTimeMinSec = (seconds) => {
      const mins = Math.floor(seconds / 60);
      const secs = Math.round(seconds) % 60;
      return `${mins}:${secs.toString().padStart(2, '0')}`;
    };

    // Circular gauge SVG parameters
    const gaugeSize = 220;
    const strokeWidth = 10;
    const radius = (gaugeSize - strokeWidth) / 2;
    const circumference = 2 * Math.PI * radius;
    const gapAngle = 5; // Gap between segments in degrees

    // Calculate segment arcs
    const segmentArcs = segments.map((seg, idx) => {
      const segmentPercent = (seg.duration / totalDuration) * 100;
      const segmentAngle = (segmentPercent / 100) * 360 - gapAngle;
      const startPercent = segments.slice(0, idx).reduce((sum, s) => sum + (s.duration / totalDuration) * 100, 0);
      const startAngle = (startPercent / 100) * 360 + (idx * gapAngle);

      // Determine if this segment is completed, current, or future
      let status = 'future';
      if (idx < treadmillSegmentIndex) {
        status = 'completed';
      } else if (idx === treadmillSegmentIndex) {
        status = 'current';
      }

      // For current segment, calculate partial fill
      let fillPercent = 0;
      if (status === 'completed') {
        fillPercent = 100;
      } else if (status === 'current' && currentSegment) {
        fillPercent = ((currentSegment.duration - treadmillSegmentTimer) / currentSegment.duration) * 100;
      }

      return { ...seg, idx, segmentAngle, startAngle, status, fillPercent, segmentPercent };
    });

    return (
      <div className="workout-screen bg-[var(--bg)] flex flex-col">
        {/* Conferma di uscita anticipata: il lavoro fatto viene sempre registrato */}
        {showTreadmillExitConfirm && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            <div className="bg-[var(--surface)] rounded-2xl p-6 max-w-sm w-full animate-slide-up text-center">
              <h3 className="text-lg font-semibold mb-2">Vuoi fermarti qui?</h3>
              {treadmillTotalElapsed >= TREADMILL_MIN_SAVE_SECONDS ? (
                <p className="text-[var(--text-secondary)] text-sm mb-6">
                  Hai fatto <strong className="text-[var(--text)]">{formatTime(treadmillTotalElapsed)}</strong>
                  {treadmillDistance > 0 && <> e <strong className="text-[var(--text)]">{treadmillDistance.toFixed(2)} km</strong></>}.
                  {' '}Vengono registrati nel tuo storico: ogni minuto conta.
                </p>
              ) : (
                <p className="text-[var(--text-secondary)] text-sm mb-6">
                  Meno di {TREADMILL_MIN_SAVE_SECONDS} secondi: la sessione non verrà registrata.
                </p>
              )}
              <div className="flex flex-col gap-2">
                <button onClick={cancelTreadmillExit} className="btn-primary w-full">Continua</button>
                <button onClick={endTreadmillEarly} className="btn-secondary w-full py-3">
                  {treadmillTotalElapsed >= TREADMILL_MIN_SAVE_SECONDS ? 'Termina e salva' : 'Esci'}
                </button>
              </div>
            </div>
          </div>
        )}
        {/* Top bar */}
        <div className="p-3 flex items-center justify-end flex-shrink-0">
          <div className="mr-auto"><HeartChip hr={hrUi} profile={hrParams} onConnect={connectHeart} /></div>
          <button
            onClick={requestTreadmillExit}
            aria-label="Termina sessione"
            className="w-10 h-10 rounded-full flex items-center justify-center"
          >
            <CloseIcon />
          </button>
        </div>

        {/* Calorie + Distanza */}
        <div className="flex justify-center gap-3 mb-2 flex-shrink-0">
          <div className="bg-[var(--surface-hover)] rounded-xl px-5 py-2 text-center">
            <span className="text-2xl font-bold">{treadmillCalories}</span>
            <span className="text-sm text-[var(--text-muted)] ml-1">kcal</span>
            {hr.status === 'connected' && hr.bpm && (
              <div className="text-[9px] text-[var(--text-muted)] leading-none mt-0.5">dal battito</div>
            )}
          </div>
          <div className="bg-[var(--surface-hover)] rounded-xl px-5 py-2 text-center">
            <span className="text-2xl font-bold">{treadmillDistance.toFixed(2)}</span>
            <span className="text-sm text-[var(--text-muted)] ml-1">km</span>
          </div>
        </div>

        {/* Segmented Circular Gauge */}
        <div className="flex-1 flex items-center justify-center px-3 min-h-0">
          <div className="relative" style={{ width: gaugeSize, height: gaugeSize }}>
            <svg width={gaugeSize} height={gaugeSize} className="absolute inset-0">
              {/* Render each segment */}
              {segmentArcs.map((seg, idx) => {
                const segmentCircumference = (seg.segmentAngle / 360) * circumference;
                const rotation = -90 + seg.startAngle;

                return (
                  <g key={idx}>
                    {/* Background arc for this segment */}
                    <circle
                      cx={gaugeSize / 2}
                      cy={gaugeSize / 2}
                      r={radius}
                      fill="none"
                      stroke="var(--border)"
                      strokeWidth={strokeWidth}
                      strokeDasharray={`${segmentCircumference} ${circumference}`}
                      strokeLinecap="round"
                      transform={`rotate(${rotation} ${gaugeSize / 2} ${gaugeSize / 2})`}
                      opacity={0.3}
                    />
                    {/* Filled arc for completed/current segment */}
                    {seg.fillPercent > 0 && (
                      <circle
                        cx={gaugeSize / 2}
                        cy={gaugeSize / 2}
                        r={radius}
                        fill="none"
                        stroke="var(--primary)"
                        strokeWidth={strokeWidth}
                        strokeDasharray={`${segmentCircumference * (seg.fillPercent / 100)} ${circumference}`}
                        strokeLinecap="round"
                        transform={`rotate(${rotation} ${gaugeSize / 2} ${gaugeSize / 2})`}
                        style={{ transition: 'stroke-dasharray 0.3s ease' }}
                      />
                    )}
                  </g>
                );
              })}
            </svg>

            {/* Center content */}
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <p className="text-[10px] text-[var(--text-muted)] uppercase tracking-wider mb-1">Tempo rimasto</p>
              <span className="text-4xl font-bold tracking-tight">{formatTimeMinSec(Math.max(0, totalRemaining))}</span>
              <p className="text-[10px] text-[var(--text-muted)] mt-1">{treadmillSegmentIndex + 1}/{segments.length} fasi</p>
            </div>
          </div>
        </div>

        {/* Current Phase */}
        <div className="px-3 mb-2 flex-shrink-0">
          {coachMessage && (
            <div key={coachMessage.id} className="bg-[var(--primary)]/10 text-[var(--primary)] px-4 py-2 rounded-2xl text-sm font-medium text-center mb-2 animate-slide-up">
              {coachMessage.text}
            </div>
          )}
          <p className="text-[10px] text-[var(--text-muted)] uppercase tracking-wider mb-1 font-medium text-center">Fase attuale</p>
          <div className="flex items-center gap-2">
            {/* Prev arrow */}
            <button
              onClick={() => {
                if (treadmillSegmentIndex > 0) {
                  setTreadmillSegmentIndex(treadmillSegmentIndex - 1);
                  setTreadmillSegmentTimer(segments[treadmillSegmentIndex - 1].duration);
                }
              }}
              disabled={treadmillSegmentIndex === 0}
              className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${
                treadmillSegmentIndex === 0 ? 'opacity-30' : ''
              }`}
            >
              <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
            </button>

            {/* Current segment card */}
            <div className="flex-1 bg-[var(--surface-hover)] rounded-xl p-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-medium text-sm">{currentSegment?.activity}</h3>
                  <p className="text-xl font-bold text-[var(--primary)]">
                    {currentSegment?.speed} km/h
                    {currentSegment?.incline ? <span className="text-sm font-semibold text-[var(--text-secondary)] ml-2">↗ {currentSegment.incline}%</span> : null}
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-2xl font-bold">{formatTimeMinSec(treadmillSegmentTimer)}</span>
                </div>
              </div>
            </div>

            {/* Next arrow */}
            <button
              onClick={() => {
                if (treadmillSegmentIndex < segments.length - 1) {
                  setTreadmillSegmentIndex(treadmillSegmentIndex + 1);
                  setTreadmillSegmentTimer(segments[treadmillSegmentIndex + 1].duration);
                }
              }}
              disabled={treadmillSegmentIndex >= segments.length - 1}
              className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${
                treadmillSegmentIndex >= segments.length - 1 ? 'opacity-30' : ''
              }`}
            >
              <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </div>
        </div>

        {/* Bottom controls */}
        <div className="p-3 pb-6 flex items-center justify-center gap-3 flex-shrink-0">
          {/* Music mute/unmute button */}
          <button
            onClick={() => {
              const newMusicEnabled = !musicEnabled;
              setMusicEnabled(newMusicEnabled);
              audioManager.setMusicEnabled(newMusicEnabled);
            }}
            className={`w-12 h-12 rounded-full flex items-center justify-center ${musicEnabled ? 'bg-[var(--surface-hover)]' : 'bg-[var(--surface-hover)]'}`}
          >
            {musicEnabled ? (
              <svg width="22" height="22" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072M18.364 5.636a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
              </svg>
            ) : (
              <svg width="22" height="22" fill="none" stroke="currentColor" viewBox="0 0 24 24" className="text-[var(--text-muted)]">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" />
              </svg>
            )}
          </button>

          {/* Pause/Play button */}
          <button
            onClick={() => {
              const newPaused = !treadmillPaused;
              setTreadmillPaused(newPaused);
              if (newPaused) {
                audioManager.onPause();
              } else {
                audioManager.onResume();
              }
            }}
            className="px-6 py-3 rounded-full bg-[var(--text)] text-[var(--bg)] flex items-center gap-2 font-semibold"
          >
            {treadmillPaused ? (
              <>
                <PlayIcon />
                RIPRENDI
              </>
            ) : (
              <>
                <PauseIcon />
                PAUSA
              </>
            )}
          </button>

          {/* Dev: Complete session button */}
          {import.meta.env.DEV && (
            <button
              onClick={() => {
                // Save session before completing
                setTreadmillSessionToSave({
                  programId: program?.id,
                  programName: program?.name,
                  week: selectedTreadmillWeek,
                  sessionIndex: selectedTreadmillSession,
                  startedAt: treadmillStartedAtRef.current,
                  hr: hrAccRef.current?.summary() || null,
                  duration: treadmillElapsedRef.current || treadmillTotalElapsed,
                  calories: treadmillCaloriesRef.current || treadmillCalories,
                  distance: treadmillDistanceRef.current || treadmillDistance,
                  completed: true
                });
                setTreadmillActive(false);
                audioManager.music.stop();
                setScreen('treadmill');
              }}
              className="w-12 h-12 rounded-full bg-amber-100 flex items-center justify-center"
              title="Completa sessione (dev)"
            >
              <svg width="22" height="22" fill="none" stroke="currentColor" viewBox="0 0 24 24" className="text-amber-700">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            </button>
          )}
        </div>
      </div>
    );
  }

  // Workout Screen - Preparation
  if (screen === 'workout' && prep) {
    const prepBgColor = phase === 'warmup' ? 'bg-warmup' : phase === 'cooldown' ? 'bg-cooldown' : 'bg-prep';
    const phaseCode = getPhaseCode();
    const hasWrongImage = wrongImageExercises.includes(ex?.exercise_id);

    return (
      <div className={`workout-screen ${prepBgColor} text-white flex flex-col`}>
        {showExitConfirm && <ExitConfirmModal />}
        <div className="p-3 flex items-center justify-between flex-shrink-0">
          <div className="flex flex-col">
            <div className="chip chip-dark">{getPhaseLabel()}</div>
            {import.meta.env.DEV && phaseCode && <span className="text-[10px] text-white/60 mt-1 ml-1">{phaseCode}</span>}
          </div>
          <HeartChip hr={hrUi} profile={hrParams} dark onConnect={connectHeart} kcal={hrAccRef.current ? Math.round(hrAccRef.current.kcal) : null} />
          <button
            onClick={handleExitClick}
            className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center"
          >
            <CloseIcon />
          </button>
        </div>

        <div className="flex-1 flex flex-col items-center justify-center p-3 animate-fade-in min-h-0">
          {phase === 'workout' && workoutAdjustment && (
            <div className="bg-white/15 rounded-full px-3 py-1 mb-2 text-xs flex items-center gap-1.5">
              <span>{workoutAdjustment.icon}</span>
              <span>{workoutAdjustment.level === 'minimal' ? 'Minimo vitale: 1 giro dei 5 pattern' : `Workout ${workoutAdjustment.label.toLowerCase()} in base al tuo check-in`}</span>
            </div>
          )}
          <p className="text-white/60 uppercase tracking-wider text-xs mb-1">
            {hasWrongImage ? 'Ascolta la descrizione' : (ex?.prepLabel || 'Preparati')}
          </p>
          <h2 className="text-xl font-bold text-center mb-2">{ex?.name}</h2>

          <div className={`text-5xl font-bold mb-3 ${prepTimer <= 3 ? 'text-yellow-300 animate-pulse-soft' : ''}`}>{prepTimer}</div>

          {/* Coach */}
          {coachMessage && phase === 'workout' && (
            <div key={coachMessage.id} className="bg-white/20 text-white px-4 py-2 rounded-2xl text-sm font-medium text-center mb-3 max-w-xs animate-slide-up">
              {coachMessage.text}
            </div>
          )}

          <div className="mb-3 overflow-hidden rounded-2xl flex-shrink-0">
            {hasWrongImage ? (
              <img
                src={`${import.meta.env.BASE_URL}assets/listen_placeholder.jpg`}
                alt="Ascolta la descrizione"
                className="w-52 h-52 rounded-2xl object-cover"
              />
            ) : (
              <ExerciseMedia
                src={ex?.gif}
                alt={ex?.name}
                className="w-52 h-52 rounded-2xl object-cover"
              />
            )}
          </div>

          <p className="text-white/60 text-sm mb-3">Durata: {ex?.duration}s</p>

          <button
            onClick={() => {
              setPrep(false);
              setTimer(ex?.duration || 40);
            }}
            className="btn-flat flex items-center gap-2"
          >
            <PlayIcon />
            Comincia!
          </button>
        </div>

        <AudioToggle />
      </div>
    );
  }

  // Rest Screen - Mid-workout pause
  if (screen === 'workout' && phase === 'rest') {
    return (
      <div className="workout-screen bg-white text-[var(--text)] flex flex-col">
        {showExitConfirm && <ExitConfirmModal />}
        <div className="p-3 flex items-center justify-end flex-shrink-0">
          <div className="mr-auto"><HeartChip hr={hrUi} profile={hrParams} onConnect={connectHeart} /></div>
          <button
            onClick={handleExitClick}
            className="w-10 h-10 rounded-full bg-[var(--surface-hover)] flex items-center justify-center border border-[var(--border)]"
          >
            <CloseIcon />
          </button>
        </div>

        <div className="flex-1 flex flex-col items-center justify-center p-4 animate-fade-in min-h-0">
          <p className="text-[var(--text-secondary)] uppercase tracking-wider text-xs mb-3">Riposa</p>

          <div className="timer-display text-[var(--primary)] mb-6">{restTimer}</div>

          <p className="text-[var(--text-secondary)] text-center mb-6 max-w-xs text-sm">
            {coachMessage?.text || 'Prenditi un momento per riprendere fiato prima di continuare'}
          </p>

          <div className="flex flex-col gap-3">
            <button
              onClick={() => setRestTimer(prev => prev + 30)}
              className="btn-secondary flex items-center justify-center gap-2"
            >
              <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
              </svg>
              Aggiungi 30 sec
            </button>
            <button
              onClick={skipRest}
              className="btn-primary flex items-center justify-center gap-2"
            >
              <SkipIcon />
              Salta pausa
            </button>
          </div>
        </div>

        <AudioToggle />
      </div>
    );
  }

  // Workout Screen - Execution
  if (screen === 'workout') {
    const progress = ((totalDuration - timer) / totalDuration) * 100;
    const bgColor = phase === 'warmup' ? 'bg-warmup' : phase === 'cooldown' ? 'bg-cooldown' : 'bg-workout';
    const phaseCode = getPhaseCode();

    // Calculate total workout progress
    const totalWarmupExercises = selectedWarmup?.exercises?.length || 0;
    const totalMainExercises = curr?.exercises?.length || 0;
    const totalCooldownExercises = selectedCooldown?.exercises?.length || 0;
    const totalAllExercises = totalWarmupExercises + totalMainExercises + totalCooldownExercises;

    let completedCount = 0;
    if (phase === 'warmup') {
      completedCount = exerciseIdx;
    } else if (phase === 'workout') {
      completedCount = totalWarmupExercises + exerciseIdx;
    } else if (phase === 'cooldown') {
      completedCount = totalWarmupExercises + totalMainExercises + exerciseIdx;
    }
    const overallProgress = totalAllExercises > 0 ? (completedCount / totalAllExercises) * 100 : 0;

    return (
      <div className={`workout-screen ${bgColor} text-white flex flex-col`}>
        {/* Test di fase: inserimento ripetizioni / secondi */}
        {testEntry && (() => {
          const exId = testEntry.exercise.exercise_id;
          const isHold = ['plank', 'hollow_body_hold', 'plank_side_left', 'plank_side_right'].includes(exId);
          const prev = prevTestResults?.[exId];
          return (
            <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-4">
              <div className="bg-[var(--surface)] text-[var(--text)] rounded-2xl p-5 w-full max-w-sm shadow-xl">
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--text-muted)]">Test · {testEntry.exercise.name}</p>
                <h3 className="text-lg font-bold mt-1 mb-3">{isHold ? 'Quanti secondi hai tenuto?' : 'Quante ripetizioni pulite in 60 s?'}</h3>
                {prev != null && (
                  <p className="text-sm text-[var(--text-secondary)] mb-3">Test precedente: <strong>{prev}</strong> {isHold ? 's' : 'rip.'}</p>
                )}
                <div className="flex items-center justify-center gap-4 mb-5">
                  <button onClick={() => setTestInput(v => Math.max(0, (Number(v) || 0) - 1))} className="w-12 h-12 rounded-full btn-secondary text-xl font-bold">−</button>
                  <input
                    type="number" inputMode="numeric" min="0" value={testInput}
                    onChange={e => setTestInput(e.target.value)}
                    className="w-24 text-center text-4xl font-bold bg-transparent border-b-2 border-[var(--primary)] focus:outline-none"
                  />
                  <button onClick={() => setTestInput(v => (Number(v) || 0) + 1)} className="w-12 h-12 rounded-full btn-secondary text-xl font-bold">+</button>
                </div>
                <button onClick={submitTestEntry} className="btn-primary w-full">Salva e continua</button>
              </div>
            </div>
          );
        })()}
        {showExitConfirm && <ExitConfirmModal />}
        <div className="p-3 flex items-center justify-between flex-shrink-0">
          <div className="flex flex-col">
            <div className="chip chip-dark">
              {getPhaseLabel()} {exerciseIdx + 1}/{currentExercises.length}
            </div>
            {import.meta.env.DEV && phaseCode && <span className="text-[10px] text-white/60 mt-1 ml-1">{phaseCode}</span>}
          </div>
          <HeartChip hr={hrUi} profile={hrParams} dark onConnect={connectHeart} kcal={hrAccRef.current ? Math.round(hrAccRef.current.kcal) : null} />
          <button
            onClick={handleExitClick}
            className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center"
          >
            <CloseIcon />
          </button>
        </div>

        {/* Elapsed time indicator with progress bar - full width */}
        <div className="relative w-full bg-white/10 py-2 text-sm font-medium flex items-center justify-center gap-2 overflow-hidden flex-shrink-0">
          {/* Progress bar background */}
          <div
            className="absolute left-0 top-0 bottom-0 bg-white/20 transition-all duration-300 ease-out"
            style={{ width: `${overallProgress}%` }}
          />
          <TimerIcon />
          <span className="relative z-10">{formatTime(elapsedTime)}</span>
          <span className="relative z-10 text-white/60 text-xs">({Math.round(overallProgress)}%)</span>
        </div>

        <div className="flex-1 flex flex-col justify-start items-center px-3 pb-3 min-h-0">
          {/* Exercise image - full width when setting enabled */}
          <div className={`relative mb-2 animate-fade-in flex-shrink ${fullWidthAnimation ? 'w-screen -mx-3 bg-white' : 'overflow-hidden rounded-2xl w-fit mt-3'}`}>
            <ExerciseMedia
              src={ex?.gif}
              alt={ex?.name}
              className={fullWidthAnimation ? 'w-full h-auto max-h-[35vh] object-contain' : 'max-h-[30vh] rounded-2xl object-contain'}
              style={{
                filter: paused ? 'grayscale(100%)' : 'none',
                opacity: paused ? 0.4 : 1,
                transition: 'all 0.3s ease'
              }}
            />
            {paused && (
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="bg-black/70 px-5 py-2 rounded-full text-sm font-medium">
                  IN PAUSA
                </div>
              </div>
            )}
          </div>

          {/* Ritmo del respiro: il cerchio si allarga inspirando e si stringe espirando */}
          {ex?.pace && (() => {
            const cycle = ex.pace.in + ex.pace.out;
            const inhale = (((ex.duration || 0) - timer) % cycle + cycle) % cycle < ex.pace.in;
            return (
              <div className="flex flex-col items-center mb-2" aria-live="off">
                <div className="w-24 h-24 flex items-center justify-center">
                  <div
                    className="w-24 h-24 rounded-full bg-white/25 border border-white/40"
                    style={{ transform: `scale(${inhale ? 1 : 0.55})`, transition: `transform ${inhale ? ex.pace.in : ex.pace.out}s ease-in-out` }}
                  />
                </div>
                <span className="text-sm font-semibold mt-1">{paused ? 'In pausa' : inhale ? 'Inspira' : 'Espira'}</span>
              </div>
            );
          })()}

          {/* Timer */}
          <div className={`text-4xl font-bold mb-1 ${timer <= 3 ? 'text-amber-100 animate-pulse-soft' : ''}`}>
            {timer}
          </div>

          {/* Progress bar */}
          <div className="w-full max-w-xs progress-bar mb-2 flex-shrink-0">
            <div className="progress-bar-fill" style={{ width: `${progress}%` }} />
          </div>

          {/* Coach */}
          {coachMessage && (
            <div key={coachMessage.id} className="bg-white/20 text-white px-4 py-2 rounded-2xl text-sm font-medium text-center mb-2 max-w-xs animate-slide-up">
              {coachMessage.text}
            </div>
          )}

          {/* Tip - only show if there's a specific tip */}
          {getTipText(ex?.type || phase) && (
            <div className="bg-white/15 text-white/90 px-3 py-1 rounded-full text-xs mb-1">
              {getTipText(ex?.type || phase)}
            </div>
          )}

          <h2 className="text-base font-semibold text-center mb-3">{ex?.name}</h2>

          {/* Controls - responsive size based on screen height */}
          <div className="flex gap-2 flex-shrink-0">
            <button
              onClick={() => setPaused(!paused)}
              className="workout-btn workout-btn-secondary"
            >
              {paused ? <PlayIcon /> : <PauseIcon />}
              {paused ? 'Riprendi' : 'Pausa'}
            </button>
            {import.meta.env.DEV && (
              <button
                onClick={() => {
                  const hasNext = exerciseIdx < currentExercises.length - 1;
                  if (hasNext) {
                    const nextExercise = currentExercises[exerciseIdx + 1];
                    setExerciseIdx(prev => prev + 1);
                    setPrep(true);
                    setPrepTimer(getPrepTime(nextExercise));
                  } else {
                    moveToNextPhase();
                  }
                }}
                className="workout-btn workout-btn-flat"
              >
                <SkipIcon />
                Salta
              </button>
            )}
          </div>
        </div>

        {/* Next exercise preview - anchored at bottom */}
        <div className="flex-shrink-0 px-3 pb-3">
          {next && (
            <div className="next-exercise-bar bg-white/10 w-full flex items-center">
              <ExerciseMedia
                src={next.gif}
                alt={next.name}
                className="next-thumbnail object-cover flex-shrink-0"
              />
              <div className="flex-1 min-w-0">
                <span className="next-label text-white/50">Prossimo:</span>
                <div className="next-name font-medium truncate">{next.name}</div>
              </div>
            </div>
          )}

          {/* Phase indicator */}
          {!next && phase !== 'cooldown' && (
            <div className="bg-white/10 rounded-xl p-3 w-full text-center">
              <p className="text-xs text-white/50">
                {phase === 'warmup' ? 'Dopo: Allenamento principale' : selectedCooldown?.exercises?.length ? 'Dopo: Defaticamento' : 'Ultimo esercizio: poi hai finito'}
              </p>
            </div>
          )}
        </div>

        <AudioToggle />
      </div>
    );
  }

  // Done Screen
  if (screen === 'done') {
    const doneHr = hrAccRef.current?.summary() || null;
    return (
      <div className="min-h-screen bg-success text-white flex items-center justify-center p-6">
        <div className="text-center animate-slide-up w-full max-w-sm">
          <div className="w-24 h-24 mx-auto mb-5 rounded-full bg-white/15 flex items-center justify-center">
            <MedalIcon size={56} />
          </div>
          <span className="text-xs font-semibold uppercase tracking-[0.3em] text-white/70">{extraSession ? `${extraSession.familyName} · fatto` : `Giorno ${day} completato`}</span>
          <h1 className="text-3xl font-bold tracking-tight mt-1 mb-1">Fantastico!</h1>
          <p className={`text-base text-white/80 ${coachEndText ? 'mb-3' : 'mb-8'}`}>{curr?.title}</p>
          {coachEndText && (
            <p className="text-sm text-white/90 italic mb-8 max-w-xs mx-auto">“{coachEndText}”</p>
          )}

          <div className="grid grid-cols-3 gap-3 mb-8">
            <div className="stat-card">
              <div className="text-2xl font-bold">{hrCovers(doneHr, elapsedTime) ? doneHr.kcal : extraSession ? Math.round((extraSession.met * 3.5 * (userProfile?.weight > 0 ? userProfile.weight : 70)) / 200 * (elapsedTime / 60)) : curr?.calories}</div>
              <div className="text-xs text-white/60">kcal</div>
            </div>
            <div className="stat-card">
              <div className="text-2xl font-bold">{formatTime(elapsedTime)}</div>
              <div className="text-xs text-white/60">tempo</div>
            </div>
            <div className="stat-card">
              <div className="text-2xl font-bold">{(workoutAdjustment?.exercises || curr?.exercises)?.length}</div>
              <div className="text-xs text-white/60">esercizi</div>
            </div>
          </div>

          <HrSummary summary={doneHr} dark className="mb-8" />

          {/* Test di fase: confronto con il test precedente */}
          {curr?.image === 'test' && Object.keys(testResults).length > 0 && (
            <div className="bg-white/10 rounded-xl p-4 mb-8 text-left text-sm">
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/70 mb-2">
                {prevTestResults ? (day === 5 ? 'Fase precedente → oggi' : 'Test iniziale → oggi') : 'Punto di partenza registrato'}
              </p>
              {curr.exercises.map((ex, i) => {
                const now = testResults[ex.exercise_id];
                const prev = prevTestResults?.[ex.exercise_id];
                const delta = prev != null && now != null ? now - prev : null;
                return (
                  <div key={i} className="flex items-center justify-between py-1.5 border-b border-white/10 last:border-0">
                    <span className="truncate pr-2">{ex.name}</span>
                    <span className="flex items-center gap-2 flex-shrink-0 font-semibold">
                      {prev != null && <span className="text-white/60 font-normal">{prev} →</span>}
                      <span>{now ?? '–'}</span>
                      {delta != null && <span className={`text-xs px-1.5 py-0.5 rounded-full ${delta > 0 ? 'bg-white/25' : 'bg-white/10 text-white/70'}`}>{delta > 0 ? '+' : ''}{delta}</span>}
                    </span>
                  </div>
                );
              })}
              {!prevTestResults && <p className="text-xs text-white/70 mt-2">Al prossimo test vedrai di quanto sei migliorato.</p>}
            </div>
          )}

          {readinessScore !== null && !extraSession && (
            <div className="bg-white/10 rounded-xl px-4 py-3 mb-8 flex items-center justify-center gap-2 text-sm">
              <span className="text-white/70">Readiness di oggi</span>
              <span className="font-bold">{readinessScore}/100</span>
            </div>
          )}

          <button
            onClick={handleComplete}
            className="bg-white text-[var(--success)] w-full py-4 rounded-full font-semibold shadow-lg"
          >
            {!extraSession && onboardingCompleted && userProfile ? 'Dai il tuo feedback' : 'Continua'}
          </button>
        </div>
      </div>
    );
  }

  // History Detail Screen
  if (screen === 'historyDetail' && selectedHistorySession) {
    const session = selectedHistorySession;
    const sessionDate = new Date(session.completedAt);
    const formattedDate = sessionDate.toLocaleDateString('it-IT', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });

    // Get the planned workout for comparison
    const plannedWorkout = workouts.find(w => w.day === session.day);
    const plannedExercises = plannedWorkout?.exercises || [];

    const exerciseDetails = session.exerciseDetails || { warmup: [], workout: [], cooldown: [] };
    const warmupExercises = exerciseDetails.warmup || [];
    const workoutExercises = exerciseDetails.workout || [];
    const cooldownExercises = exerciseDetails.cooldown || [];

    const totalWarmupTime = warmupExercises.reduce((sum, ex) => sum + (ex.duration || 0), 0);
    const totalWorkoutTime = workoutExercises.reduce((sum, ex) => sum + (ex.duration || 0), 0);
    const totalCooldownTime = cooldownExercises.reduce((sum, ex) => sum + (ex.duration || 0), 0);

    // Calculate comparison with planned workout
    const plannedTotalTime = plannedExercises.reduce((sum, ex) => sum + (ex.duration || 0), 0);
    const actualTotalTime = totalWorkoutTime;
    const timeDifference = actualTotalTime - plannedTotalTime;
    const percentageDifference = plannedTotalTime > 0 ? Math.round((timeDifference / plannedTotalTime) * 100) : 0;

    // Compare each exercise
    const exerciseComparison = plannedExercises.map(planned => {
      const completed = workoutExercises.find(ex => ex.name === planned.name);
      if (!completed) {
        return { ...planned, status: 'skipped', actualDuration: 0, difference: -planned.duration };
      }
      const diff = completed.duration - planned.duration;
      let status = 'same';
      if (diff > 0) status = 'more';
      else if (diff < 0) status = 'less';
      return { ...planned, status, actualDuration: completed.duration, difference: diff };
    });

    // Check for extra exercises (done but not planned)
    const extraExercises = workoutExercises.filter(
      ex => !plannedExercises.find(p => p.name === ex.name)
    );

    // Overall performance
    const skippedCount = exerciseComparison.filter(ex => ex.status === 'skipped').length;
    const moreCount = exerciseComparison.filter(ex => ex.status === 'more').length;
    const lessCount = exerciseComparison.filter(ex => ex.status === 'less').length;

    let overallStatus = 'same';
    let overallMessage = 'Allenamento completato come previsto';
    let overallColor = 'bg-[var(--primary)]';
    let overallEmoji = '✓';

    if (percentageDifference >= 10 || moreCount > lessCount + skippedCount) {
      overallStatus = 'more';
      overallMessage = `Hai fatto di più! +${Math.abs(percentageDifference)}% rispetto al piano`;
      overallColor = 'bg-[var(--success)]';
      overallEmoji = '↑';
    } else if (percentageDifference <= -10 || skippedCount > 0 || lessCount > moreCount) {
      overallStatus = 'less';
      overallMessage = `Allenamento ridotto: ${Math.abs(percentageDifference)}% in meno`;
      overallColor = 'bg-amber-500';
      overallEmoji = '↓';
    }

    // Pre/Post workout data
    const preWorkout = session.preWorkout;
    const postWorkout = session.postWorkout;

    return (
      <div className="min-h-screen bg-[var(--bg)]">
        {/* Header */}
        <div className="bg-[var(--dark-bg)] text-white p-4">
          <div className="flex items-center gap-3 max-w-2xl mx-auto">
            <button
              onClick={() => {
                setSelectedHistorySession(null);
                window.history.back();
              }}
              className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center"
            >
              <BackIcon />
            </button>
            <div>
              <h1 className="text-lg font-semibold">{session.workoutTitle}</h1>
              <p className="text-sm text-white/60">Giorno {session.day}</p>
            </div>
          </div>
        </div>

        <div className="px-4 max-w-2xl mx-auto py-6">
          {/* Performance Summary Banner */}
          {plannedWorkout && (
            <div className={`${overallColor} text-white rounded-xl p-4 mb-6`}>
              <div className="flex items-center gap-3">
                <span className="text-3xl font-bold">{overallEmoji}</span>
                <div>
                  <p className="font-semibold">{overallMessage}</p>
                  <p className="text-sm text-white/80">
                    {skippedCount > 0 && `${skippedCount} esercizi saltati · `}
                    {moreCount > 0 && `${moreCount} con più tempo · `}
                    {lessCount > 0 && `${lessCount} con meno tempo`}
                    {skippedCount === 0 && moreCount === 0 && lessCount === 0 && 'Tutti gli esercizi completati'}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Pre-workout & Post-workout Data */}
          {(preWorkout || postWorkout) && (
            <div className="card p-4 mb-6">
              <h3 className="text-xs font-medium text-[var(--text-muted)] uppercase tracking-wide mb-3">
                Dati Sessione
              </h3>
              <div className="grid grid-cols-2 gap-4">
                {preWorkout && !preWorkout.skipped && (
                  <div className="bg-[var(--surface-hover)] rounded-lg p-3">
                    <p className="text-xs text-[var(--text-secondary)] mb-1">Pre-Workout</p>
                    <div className="flex items-center gap-2">
                      <span className="text-2xl font-bold text-[var(--primary)]">{preWorkout.readinessScore || '-'}</span>
                      <span className="text-xs text-[var(--text-secondary)]">Readiness</span>
                    </div>
                  </div>
                )}
                {postWorkout && !postWorkout.skipped && (
                  <div className="bg-[var(--surface-hover)] rounded-lg p-3">
                    <p className="text-xs text-[var(--text-secondary)] mb-1">Post-Workout</p>
                    <div className="flex items-center gap-2">
                      <span className="text-2xl font-bold text-[var(--primary)]">{postWorkout.rpe || '-'}</span>
                      <span className="text-xs text-[var(--text-secondary)]">RPE</span>
                    </div>
                    {postWorkout.completion && (
                      <p className="text-xs text-[var(--text-secondary)] mt-1">
                        Completamento: {postWorkout.completion}%
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Session Info */}
          <div className="card p-4 mb-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <p className="text-sm text-[var(--text-secondary)]">{formattedDate}</p>
              </div>
              <div className="flex items-center gap-2 text-lg font-semibold">
                <TimerIcon />
                <span>{formatTime(session.duration)}</span>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="bg-amber-400/10 rounded-lg p-2">
                <div className="text-lg font-bold text-amber-500">{warmupExercises.length}</div>
                <div className="text-[10px] text-[var(--text-secondary)] truncate">Risc.</div>
              </div>
              <div className="bg-[var(--primary)]/10 rounded-lg p-2">
                <div className="text-lg font-bold text-[var(--primary)]">{workoutExercises.length}</div>
                <div className="text-[10px] text-[var(--text-secondary)] truncate">Workout</div>
              </div>
              <div className="bg-orange-900/10 rounded-lg p-2">
                <div className="text-lg font-bold text-orange-900">{cooldownExercises.length}</div>
                <div className="text-[10px] text-[var(--text-secondary)] truncate">Defat.</div>
              </div>
            </div>
          </div>

          {/* Workout Exercises with Comparison */}
          {plannedWorkout && exerciseComparison.length > 0 && (
            <div className="mb-6">
              <div className="flex items-center gap-2 mb-3">
                <div className="w-3 h-3 rounded-full bg-[var(--primary)]"></div>
                <h3 className="text-sm font-medium">Confronto Allenamento</h3>
              </div>
              <div className="card p-3 space-y-2">
                {exerciseComparison.map((ex, i) => (
                  <div key={i} className={`flex items-center justify-between py-2 px-2 rounded-lg ${
                    ex.status === 'skipped' ? 'bg-red-50' :
                    ex.status === 'more' ? 'bg-amber-50' :
                    ex.status === 'less' ? 'bg-amber-50' : ''
                  }`}>
                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      {ex.status === 'skipped' && <span className="text-red-500">✗</span>}
                      {ex.status === 'more' && <span className="text-[var(--success)]">↑</span>}
                      {ex.status === 'less' && <span className="text-amber-500">↓</span>}
                      {ex.status === 'same' && <span className="text-[var(--text-secondary)]">✓</span>}
                      <span className={`text-sm truncate ${ex.status === 'skipped' ? 'line-through text-gray-400' : ''}`}>
                        {ex.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      {ex.status === 'skipped' ? (
                        <span className="text-red-500 font-medium">Saltato</span>
                      ) : (
                        <>
                          <span className="text-[var(--text-secondary)]">{ex.duration}s</span>
                          <span className="text-[var(--text-muted)]">→</span>
                          <span className={`font-medium ${
                            ex.status === 'more' ? 'text-[var(--success)]' :
                            ex.status === 'less' ? 'text-amber-600' : 'text-[var(--text-secondary)]'
                          }`}>
                            {ex.actualDuration}s
                          </span>
                          {ex.difference !== 0 && (
                            <span className={`text-[10px] ${
                              ex.difference > 0 ? 'text-[var(--success)]' : 'text-amber-500'
                            }`}>
                              ({ex.difference > 0 ? '+' : ''}{ex.difference}s)
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                ))}
                {extraExercises.length > 0 && (
                  <>
                    <div className="border-t border-[var(--border)] my-2"></div>
                    <p className="text-xs text-[var(--success)] font-medium">Esercizi extra:</p>
                    {extraExercises.map((ex, i) => (
                      <div key={`extra-${i}`} className="flex items-center justify-between py-2 px-2 rounded-lg bg-amber-50">
                        <div className="flex items-center gap-2">
                          <span className="text-[var(--success)]">+</span>
                          <span className="text-sm">{ex.name}</span>
                        </div>
                        <span className="text-xs text-[var(--success)] font-medium">{ex.duration}s</span>
                      </div>
                    ))}
                  </>
                )}
              </div>
            </div>
          )}

          {/* Warmup Exercises (simplified) */}
          {warmupExercises.length > 0 && (
            <div className="mb-6">
              <div className="flex items-center gap-2 mb-3">
                <div className="w-3 h-3 rounded-full bg-amber-400"></div>
                <h3 className="text-sm font-medium">Riscaldamento</h3>
                <span className="text-xs text-[var(--text-secondary)]">({formatTime(totalWarmupTime)})</span>
              </div>
              <div className="card p-3 space-y-2">
                {warmupExercises.map((ex, i) => (
                  <div key={i} className="flex items-center justify-between py-1">
                    <span className="text-sm">{ex.name}</span>
                    <span className="text-xs text-[var(--text-secondary)]">{ex.duration}s</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Cooldown Exercises (simplified) */}
          {cooldownExercises.length > 0 && (
            <div className="mb-6">
              <div className="flex items-center gap-2 mb-3">
                <div className="w-3 h-3 rounded-full bg-orange-900"></div>
                <h3 className="text-sm font-medium">Defaticamento</h3>
                <span className="text-xs text-[var(--text-secondary)]">({formatTime(totalCooldownTime)})</span>
              </div>
              <div className="card p-3 space-y-2">
                {cooldownExercises.map((ex, i) => (
                  <div key={i} className="flex items-center justify-between py-1">
                    <span className="text-sm">{ex.name}</span>
                    <span className="text-xs text-[var(--text-secondary)]">{ex.duration}s</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Empty state if no exercise details */}
          {warmupExercises.length === 0 && workoutExercises.length === 0 && cooldownExercises.length === 0 && (
            <div className="card p-6 text-center">
              <p className="text-[var(--text-secondary)]">Dettagli esercizi non disponibili per questa sessione</p>
            </div>
          )}
        </div>

        <div className="h-24"></div>
      </div>
    );
  }

  return null;
}

// Main App component wrapped with TrainingProvider
function App() {
  return (
    <TrainingProvider>
      <AppContent />
    </TrainingProvider>
  );
}

export default App;
