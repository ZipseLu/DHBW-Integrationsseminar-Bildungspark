/** Niveaustufen T/A/F/B der binnendifferenzierten Lehrplaene (Bezeichnungen: LEVEL_STYLES in data/constants.ts) */
export type Level = 'T' | 'A' | 'F' | 'B'

/** Barrierefreiheits-Formate eines Arbeitsblatts */
export type Format = 'text' | 'piktogramm' | 'mathefrei' | 'piktogramm-mathefrei'

export type Sprache = 'Leichte Sprache' | 'Standardsprache'

export type NavItem =
  | 'dashboard'
  | 'lehrplaene'
  | 'arbeitsblaetter'
  | 'ki-erstellung'
  | 'teilnehmer'
  | 'benutzerverwaltung'
  | 'einstellungen'

export type StaffRole = 'admin' | 'dozent' | 'assistent'

export type StaffUser = {
  id: string
  name: string
  initials: string
  role: StaffRole
  email: string
  /** Anlagedatum YYYY-MM-DD (nur Anzeige in der Benutzerverwaltung) */
  createdAt?: string
}

export type NiveauRow = { kompetenz: string; beispiel: string }

export type Abschnitt = { titel: string; niveaus: Record<Level, NiveauRow> }

export type Worksheet = {
  id: number
  title: string
  berufsbild: string
  baustein: number
  ausbildungsbaustein: string
  abschnitt: Abschnitt
  createdBy: string
  date: string
  aiGenerated: boolean
  participants: number
  format: Format
  sprache: Sprache
  /** Niveaustufen, für die dieses Arbeitsblatt hinterlegt ist */
  niveaus: Level[]
  /**
   * Nur bei Blättern aus dem Backend (GET /api/arbeitsblaetter). `id` ist dann
   * eine laufende Nummer für die Anzeige, die echte Kennung steht in `backend.id`.
   */
  backend?: GespeichertInfo
}

/** Verwaltungsdaten eines gespeicherten Arbeitsblatts */
export type GespeichertInfo = {
  id: string
  status: 'entwurf' | 'freigegeben' | 'archiviert'
  version: number
  favorit: boolean
  /** ISO timestamp of the last change (shown in the detail panel) */
  geaendertAm?: string
  /** Name of the person who made the last change (BE-05); null for older sheets (FE-38) */
  geaendertVon?: string | null
}

export type HistoryAction = 'erstellt' | 'bearbeitet' | 'KI-angepasst' | 'freigegeben' | 'archiviert'

export type HistoryEntry = {
  version: number
  date: string
  author: string
  action: HistoryAction
  note: string
  /** Time of day "HH:MM" – only known for entries from the backend */
  time?: string
}

export type WebResult = {
  title: string
  url: string
  snippet: string
  source: string
  fileType?: string
  mocked?: boolean
}

/** Status eines Berufsfelds im Lernweg einer/eines Teilnehmenden */
export type StationStatus = 'abgeschlossen' | 'aktiv' | 'ausstehend'

/** Ein Berufsfeld im Lernweg – Reihenfolge der Liste = Reihenfolge des Lernwegs */
export type BerufStation = {
  berufsbild: string
  level: Level
  format: Format
  /** Fortschritt in Prozent */
  progress: number
  status: StationStatus
  startDate: string
  endDate?: string
  worksheetsDone: number
}

/**
 * Anonymisiertes Teilnehmerprofil (§ 60 SGB IX): nur eine pseudonyme Kennung,
 * keine Namen und keine Diagnosen.
 */
export type Participant = {
  id: string
  level: Level
  progress: number
  lastActive: string
  berufsbilder: BerufStation[]
}

/**
 * Settings per account (FE-20). A new field must also be added to
 * apps/backend/src/einstellungen/schema.js – the backend rejects unknown fields and
 * the setting would then only be stored on this device (FE-39 shows a warning).
 */
export type AppSettings = {
  darkMode: boolean
  accentColor: string
  primaryColor: string
  sidebarCompact: boolean
  defaultBerufsbild: string
  aiAutoExpand: boolean
  showPersonaBadges: boolean
  language: 'de' | 'en'
  dateFormat: 'DD.MM.YYYY' | 'YYYY-MM-DD'
  exportFormat: 'docx' | 'pdf'
  emailNotifications: boolean
  worksheetReminders: boolean
  autoSave: boolean
  /** FE-42: preselection of the KI-Erstellung */
  kiStufen: Level[]
  kiFormate: Format[]
  kiSprache: Sprache
  /** FE-42: text size of the whole interface */
  schriftgroesse: Schriftgroesse
}

export type Schriftgroesse = 'normal' | 'gross' | 'sehr-gross'

