// Flujo de enfermería y signos vitales activo para la clínica.
export const ENABLE_NURSE_RESIDENT_FLOW = true;

export const requiresNurseVitals = (specialty?: string | null): boolean => {
  const normalized = (specialty || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es').trim();
  return !/\b(psicolog\w*|nutricion\w*|nutricional\w*)\b/.test(normalized);
};

export const shouldRouteToNurse = (specialty?: string | null): boolean =>
  ENABLE_NURSE_RESIDENT_FLOW && requiresNurseVitals(specialty);

const REQUIRED_VITAL_KEYS = ['peso', 'p_a', 'fr', 'fc', 'sat', 'temp'] as const;

export const hasCompleteNurseVitals = (values?: Record<string, string> | null): boolean =>
  Boolean(values && REQUIRED_VITAL_KEYS.every(key => String(values[key] ?? '').trim().length > 0));
