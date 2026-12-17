/**
 * Código de colores por especialidad.
 *
 * Reglas:
 * - Cada especialidad del catálogo usa una FAMILIA de color distinta (sin repetir).
 * - Variantes como adultos/pediátrica reciben familias separadas para no confundirse.
 * - Acentos sólidos (-600) para puntos y barras; fondos -50 para no fatigar la vista.
 * - La coincidencia usa primero el nombre más específico (evita que "NeuroPsicología"
 *   caiga en el color de "Psicología").
 * - Clases Tailwind 100% estáticas (escritas completas) para que el compilador las incluya.
 */

export interface SpecialtyColorTokens {
  bg: string;
  border: string;
  accent: string;
  chipBg: string;
  chipText: string;
  chipBorder: string;
}

const SPECIALTY_COLOR_MAP: Record<string, SpecialtyColorTokens> = {
  // CATÁLOGO PRINCIPAL
  nutricion: {
    bg: 'bg-green-50',
    border: 'border-green-300',
    accent: 'bg-green-600',
    chipBg: 'bg-green-100',
    chipText: 'text-green-800',
    chipBorder: 'border-green-300',
  },
  psiquiatria: {
    bg: 'bg-fuchsia-50',
    border: 'border-fuchsia-300',
    accent: 'bg-fuchsia-600',
    chipBg: 'bg-fuchsia-100',
    chipText: 'text-fuchsia-800',
    chipBorder: 'border-fuchsia-300',
  },
  dolor: {
    bg: 'bg-amber-50',
    border: 'border-amber-300',
    accent: 'bg-amber-500',
    chipBg: 'bg-amber-100',
    chipText: 'text-amber-800',
    chipBorder: 'border-amber-300',
  },
  parkinson: {
    bg: 'bg-blue-50',
    border: 'border-blue-300',
    accent: 'bg-blue-700',
    chipBg: 'bg-blue-100',
    chipText: 'text-blue-800',
    chipBorder: 'border-blue-300',
  },
  tumor: {
    bg: 'bg-red-50',
    border: 'border-red-300',
    accent: 'bg-red-600',
    chipBg: 'bg-red-100',
    chipText: 'text-red-800',
    chipBorder: 'border-red-300',
  },
  'epilepsia pediatrica': {
    bg: 'bg-violet-50',
    border: 'border-violet-300',
    accent: 'bg-violet-600',
    chipBg: 'bg-violet-100',
    chipText: 'text-violet-800',
    chipBorder: 'border-violet-300',
  },
  'neurologia de adultos': {
    bg: 'bg-sky-50',
    border: 'border-sky-300',
    accent: 'bg-sky-600',
    chipBg: 'bg-sky-100',
    chipText: 'text-sky-800',
    chipBorder: 'border-sky-300',
  },
  fisioterapia: {
    bg: 'bg-lime-50',
    border: 'border-lime-300',
    accent: 'bg-lime-600',
    chipBg: 'bg-lime-100',
    chipText: 'text-lime-800',
    chipBorder: 'border-lime-300',
  },
  neurocirugia: {
    bg: 'bg-slate-50',
    border: 'border-slate-300',
    accent: 'bg-slate-600',
    chipBg: 'bg-slate-100',
    chipText: 'text-slate-800',
    chipBorder: 'border-slate-300',
  },
  'medicina interna': {
    bg: 'bg-orange-50',
    border: 'border-orange-300',
    accent: 'bg-orange-600',
    chipBg: 'bg-orange-100',
    chipText: 'text-orange-800',
    chipBorder: 'border-orange-300',
  },
  neuropsicologia: {
    bg: 'bg-cyan-50',
    border: 'border-cyan-300',
    accent: 'bg-cyan-600',
    chipBg: 'bg-cyan-100',
    chipText: 'text-cyan-800',
    chipBorder: 'border-cyan-300',
  },
  'neurologia pediatrica': {
    bg: 'bg-indigo-50',
    border: 'border-indigo-300',
    accent: 'bg-indigo-500',
    chipBg: 'bg-indigo-100',
    chipText: 'text-indigo-800',
    chipBorder: 'border-indigo-300',
  },
  psicologia: {
    bg: 'bg-pink-50',
    border: 'border-pink-300',
    accent: 'bg-pink-600',
    chipBg: 'bg-pink-100',
    chipText: 'text-pink-800',
    chipBorder: 'border-pink-300',
  },
  'epilepsia de adultos': {
    bg: 'bg-teal-50',
    border: 'border-teal-300',
    accent: 'bg-teal-700',
    chipBg: 'bg-teal-100',
    chipText: 'text-teal-800',
    chipBorder: 'border-teal-300',
  },

  // NOMBRES GENÉRICOS (coincidencias por contenido)
  epilepsia: {
    bg: 'bg-violet-50',
    border: 'border-violet-300',
    accent: 'bg-violet-600',
    chipBg: 'bg-violet-100',
    chipText: 'text-violet-800',
    chipBorder: 'border-violet-300',
  },
  neurologia: {
    bg: 'bg-sky-50',
    border: 'border-sky-300',
    accent: 'bg-sky-600',
    chipBg: 'bg-sky-100',
    chipText: 'text-sky-800',
    chipBorder: 'border-sky-300',
  },

  // OTRAS ESPECIALIDADES DEL CATÁLOGO
  cardiologia: {
    bg: 'bg-rose-50',
    border: 'border-rose-300',
    accent: 'bg-rose-600',
    chipBg: 'bg-rose-100',
    chipText: 'text-rose-800',
    chipBorder: 'border-rose-300',
  },
  pediatria: {
    bg: 'bg-yellow-50',
    border: 'border-yellow-300',
    accent: 'bg-yellow-500',
    chipBg: 'bg-yellow-100',
    chipText: 'text-yellow-900',
    chipBorder: 'border-yellow-300',
  },
  ginecologia: {
    bg: 'bg-purple-50',
    border: 'border-purple-300',
    accent: 'bg-purple-600',
    chipBg: 'bg-purple-100',
    chipText: 'text-purple-800',
    chipBorder: 'border-purple-300',
  },
  traumatologia: {
    bg: 'bg-stone-50',
    border: 'border-stone-300',
    accent: 'bg-stone-500',
    chipBg: 'bg-stone-100',
    chipText: 'text-stone-800',
    chipBorder: 'border-stone-300',
  },
  oftalmologia: {
    bg: 'bg-emerald-50',
    border: 'border-emerald-300',
    accent: 'bg-emerald-600',
    chipBg: 'bg-emerald-100',
    chipText: 'text-emerald-800',
    chipBorder: 'border-emerald-300',
  },
  dermatologia: {
    bg: 'bg-neutral-50',
    border: 'border-neutral-300',
    accent: 'bg-neutral-500',
    chipBg: 'bg-neutral-100',
    chipText: 'text-neutral-800',
    chipBorder: 'border-neutral-300',
  },
  urologia: {
    bg: 'bg-zinc-50',
    border: 'border-zinc-300',
    accent: 'bg-zinc-600',
    chipBg: 'bg-zinc-100',
    chipText: 'text-zinc-800',
    chipBorder: 'border-zinc-300',
  },
};

/** Paleta de respaldo (familias no usadas en el catálogo principal). */
const FALLBACK_TOKENS: SpecialtyColorTokens[] = [
  {
    bg: 'bg-gray-50',
    border: 'border-gray-300',
    accent: 'bg-gray-500',
    chipBg: 'bg-gray-100',
    chipText: 'text-gray-800',
    chipBorder: 'border-gray-300',
  },
  {
    bg: 'bg-neutral-50',
    border: 'border-neutral-300',
    accent: 'bg-neutral-500',
    chipBg: 'bg-neutral-100',
    chipText: 'text-neutral-800',
    chipBorder: 'border-neutral-300',
  },
  {
    bg: 'bg-stone-50',
    border: 'border-stone-300',
    accent: 'bg-stone-500',
    chipBg: 'bg-stone-100',
    chipText: 'text-stone-800',
    chipBorder: 'border-stone-300',
  },
  {
    bg: 'bg-zinc-50',
    border: 'border-zinc-300',
    accent: 'bg-zinc-600',
    chipBg: 'bg-zinc-100',
    chipText: 'text-zinc-800',
    chipBorder: 'border-zinc-300',
  },
];

/** Normaliza texto: minúsculas y sin acentos. */
export const normalizeSpecialtyName = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

/** Hash simple y estable para asignar color de respaldo. */
const hashCode = (value: string): number => {
  let hash = 0;
  for (let i = 0; i < value.length; i++) {
    hash = (hash << 5) - hash + value.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
};

/** Claves ordenadas de más específica a más general. */
const SPECIALTY_KEYS_BY_LENGTH = Object.keys(SPECIALTY_COLOR_MAP).sort(
  (a, b) => b.length - a.length
);

/**
 * Devuelve los tokens de color para una especialidad / motivo de consulta.
 * Coincide por nombre exacto o por contenido (ej. "Epilepsia de difícil control").
 */
export function getSpecialtyColor(name?: string | null): SpecialtyColorTokens {
  const normalized = normalizeSpecialtyName(name || '');
  if (!normalized) return FALLBACK_TOKENS[0];

  if (SPECIALTY_COLOR_MAP[normalized]) return SPECIALTY_COLOR_MAP[normalized];

  for (const key of SPECIALTY_KEYS_BY_LENGTH) {
    if (normalized.includes(key)) return SPECIALTY_COLOR_MAP[key];
  }

  return FALLBACK_TOKENS[hashCode(normalized) % FALLBACK_TOKENS.length];
}

/** Especialidades base para la leyenda (sin duplicados). */
export const SPECIALTY_LEGEND_BASE: string[] = [
  'Epilepsia',
  'Parkinson',
  'Dolor',
  'Tumor',
  'Neurología',
  'Fisioterapia',
  'Nutrición',
  'Psiquiatría',
  'Psicología',
  'Neuropsicología',
  'Medicina Interna',
  'Cardiología',
  'Pediatría',
  'Ginecología',
  'Traumatología',
];
