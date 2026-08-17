import { describe, it, expect } from 'vitest';
import { ALL_PROFILES, findProfileByName, suggestProfileForPathology, PATHOLOGY_TO_PROFILE, LAB_SUBCATEGORIES, DiagnosticProfile } from '../data/diagnosticProfiles.ts';

/**
 * Tests para verificar que la asignación de labs/exámenes funciona
 * con el flujo basado en perfiles diagnósticos (4G + 12 PDF + Labs).
 */

interface ReferralGroup {
  id: string;
  pathology: string;
  exams: string[];
  note: string;
  profileId?: string;
}

// ----- Funciones puras extraídas de StepExams -----

function selectProfile(
  profile: DiagnosticProfile,
  currentGroups: ReferralGroup[],
  appointmentType?: 'Nueva' | 'Reconsulta'
): ReferralGroup[] {
  const groupId = `prof-${profile.id}`;
  const existingGroupIndex = currentGroups.findIndex(g => g.id === groupId);
  if (existingGroupIndex !== -1) return currentGroups;
  const isReconsulta = appointmentType === 'Reconsulta';
  const newGroup: ReferralGroup = {
    id: groupId, pathology: profile.name,
    exams: isReconsulta ? [] : [...profile.exams],
    note: '', profileId: profile.id,
  };
  return [...currentGroups, newGroup];
}

function toggleExamInProfile(profileId: string, examName: string, currentGroups: ReferralGroup[], profileName: string): ReferralGroup[] {
  const groupId = `prof-${profileId}`;
  const groups = [...currentGroups];
  const groupIndex = groups.findIndex(g => g.id === groupId);
  if (groupIndex === -1) {
    return [...groups, { id: groupId, pathology: profileName, exams: [examName], note: '', profileId }];
  }
  const group = groups[groupIndex];
  if (group.exams.includes(examName)) {
    group.exams = group.exams.filter(e => e !== examName);
    if (group.exams.length === 0 && !group.note) groups.splice(groupIndex, 1);
  } else {
    group.exams.push(examName);
  }
  return groups;
}

function updateGroupNote(groupId: string, note: string, currentGroups: ReferralGroup[]): ReferralGroup[] {
  return currentGroups.map(g => g.id === groupId ? { ...g, note } : g);
}

function removeGroup(groupId: string, currentGroups: ReferralGroup[]): ReferralGroup[] {
  return currentGroups.filter(g => g.id !== groupId);
}

function removeExamFromGroup(groupId: string, examName: string, currentGroups: ReferralGroup[]): ReferralGroup[] {
  const groups = [...currentGroups];
  const group = groups.find(g => g.id === groupId);
  if (!group) return groups;
  group.exams = group.exams.filter(e => e !== examName);
  if (group.exams.length === 0 && !group.note) return groups.filter(g => g.id !== groupId);
  return groups;
}

function addResonanceOrder(currentOrders: any[] | undefined, newOrder: any): any[] {
  return [...(currentOrders || []), newOrder];
}

function isExamCheckedInGroup(profileId: string, examName: string, currentGroups: ReferralGroup[]): boolean {
  const groupId = `prof-${profileId}`;
  const group = currentGroups.find(g => g.id === groupId);
  return group ? group.exams.includes(examName) : false;
}

function selectAllInProfile(profile: DiagnosticProfile, currentGroups: ReferralGroup[]): ReferralGroup[] {
  const groupId = `prof-${profile.id}`;
  const groupIndex = currentGroups.findIndex(g => g.id === groupId);
  if (groupIndex === -1) {
    return [...currentGroups, { id: groupId, pathology: profile.name, exams: [...profile.exams], note: '', profileId: profile.id }];
  }
  const next = [...currentGroups];
  next[groupIndex] = { ...next[groupIndex], exams: [...profile.exams] };
  return next;
}

function deselectAllInProfile(profile: DiagnosticProfile, currentGroups: ReferralGroup[]): ReferralGroup[] {
  const groupId = `prof-${profile.id}`;
  const group = currentGroups.find(g => g.id === groupId);
  if (!group) return currentGroups;
  if (group.note) return currentGroups.map(g => g.id === groupId ? { ...g, exams: [] } : g);
  return currentGroups.filter(g => g.id !== groupId);
}

const normalizeText = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

interface ExamCategory { label: string; exams: string[]; }
function groupExamsByCategory(exams: string[]): ExamCategory[] {
  const laboratorios: string[] = []; const imagenes: string[] = []; const neurofisiologia: string[] = []; const procedimientos: string[] = [];
  exams.forEach(exam => {
    const norm = normalizeText(exam).replace(/[^a-z0-9]/g, '');
    if (normalizeText(exam).includes('laboratorio')) laboratorios.push(exam);
    else if (norm.includes('resonancia') || norm.includes('tomografia') || norm.includes('ecografia') || norm.includes('radiografia') || norm.includes('imagen')) imagenes.push(exam);
    else if (norm.includes('eeg') || norm.includes('electroencefalograma') || norm.includes('videoencefalograma') || norm.includes('videoeeg')) neurofisiologia.push(exam);
    else procedimientos.push(exam);
  });
  const result: ExamCategory[] = [];
  if (laboratorios.length > 0) result.push({ label: 'Laboratorios', exams: laboratorios });
  if (imagenes.length > 0) result.push({ label: 'Imágenes', exams: imagenes });
  if (neurofisiologia.length > 0) result.push({ label: 'Neurofisiología', exams: neurofisiologia });
  if (procedimientos.length > 0) result.push({ label: 'Procedimientos', exams: procedimientos });
  return result;
}

// ----- Tests -----

describe('DiagnosticProfiles - Data integrity', () => {
  it('has 17 total profiles (4 core + 13 PDF)', () => {
    expect(ALL_PROFILES.length).toBe(17);
  });

  it('has exactly 4 perfiles', () => {
    expect(ALL_PROFILES.filter(p => p.isCore).length).toBe(4);
  });

  it('has exactly 13 subperfiles', () => {
    expect(ALL_PROFILES.filter(p => !p.isCore).length).toBe(13);
  });

  it('every profile has a unique id', () => {
    const ids = ALL_PROFILES.map(p => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('every profile has at least one exam', () => {
    ALL_PROFILES.forEach(p => { expect(p.exams.length).toBeGreaterThan(0); });
  });

  it('findProfileByName finds exact match', () => {
    const result = findProfileByName('Epilepsia');
    expect(result).toBeDefined();
    expect(result!.id).toBe('epilepsia');
  });

  it('findProfileByName returns undefined for unknown', () => {
    expect(findProfileByName('XYZABC123')).toBeUndefined();
  });
});

describe('DiagnosticProfiles - suggestProfileForPathology', () => {
  it('maps Epilepsia to epilepsia profile', () => {
    expect(suggestProfileForPathology('Epilepsia')).toBe('epilepsia');
  });

  it('maps Parkinson to parkinson profile', () => {
    expect(suggestProfileForPathology('Parkinson')).toBe('parkinson');
  });

  it('maps Diabetes Mellitus Tipo 2 to diabetes-2', () => {
    expect(suggestProfileForPathology('Diabetes Mellitus Tipo 2')).toBe('diabetes-2');
  });

  it('returns null for unknown pathology', () => {
    expect(suggestProfileForPathology('Enfermedad Desconocida XYZ')).toBeNull();
  });

  it('returns null for empty string', () => {
    expect(suggestProfileForPathology('')).toBeNull();
  });
});

describe('LAB_SUBCATEGORIES - Data integrity', () => {
  it('has subcategories', () => {
    expect(LAB_SUBCATEGORIES.length).toBeGreaterThan(0);
  });

  it('every subcategory has a title and items', () => {
    LAB_SUBCATEGORIES.forEach(cat => {
      expect(cat.title).toBeTruthy();
      expect(cat.items.length).toBeGreaterThan(0);
    });
  });

  it('Función Hepática has expected items', () => {
    const cat = LAB_SUBCATEGORIES.find(c => c.title === 'Función Hepática');
    expect(cat).toBeDefined();
    expect(cat!.items).toContain('TGO/ASAT');
    expect(cat!.items).toContain('TGP/ALAT');
  });
});

describe('StepExams - Profile selection', () => {
  const epilepsia = ALL_PROFILES.find(p => p.id === 'epilepsia')!;

  it('selects a profile and creates group with its default exams', () => {
    const result = selectProfile(epilepsia, []);
    expect(result.length).toBe(1);
    expect(result[0].pathology).toBe('Epilepsia');
    expect(result[0].profileId).toBe('epilepsia');
    expect(result[0].id).toBe('prof-epilepsia');
  });

  it('does not create duplicate group when re-selecting same profile', () => {
    const initial = selectProfile(epilepsia, []);
    const result = selectProfile(epilepsia, initial);
    expect(result.length).toBe(1);
  });

  it('does not auto-select exams for Reconsulta appointment type', () => {
    const result = selectProfile(epilepsia, [], 'Reconsulta');
    expect(result.length).toBe(1);
    expect(result[0].exams).toEqual([]);
  });
});

describe('StepExams - Exam toggle in profile', () => {
  it('adds an exam when toggled on', () => {
    const initial = selectProfile(ALL_PROFILES[0], []);
    const result = toggleExamInProfile(ALL_PROFILES[0].id, 'TSH', initial, ALL_PROFILES[0].name);
    expect(result[0].exams).toContain('TSH');
  });

  it('removes an exam when toggled off', () => {
    const initial = selectProfile(ALL_PROFILES[0], []);
    const withTSH = toggleExamInProfile(ALL_PROFILES[0].id, 'TSH', initial, ALL_PROFILES[0].name);
    const withoutTSH = toggleExamInProfile(ALL_PROFILES[0].id, 'TSH', withTSH, ALL_PROFILES[0].name);
    expect(withoutTSH[0].exams).not.toContain('TSH');
  });

  it('keeps the group if it has a note even when last exam is removed', () => {
    let groups = selectProfile(ALL_PROFILES[0], []);
    groups = updateGroupNote(`prof-${ALL_PROFILES[0].id}`, 'Control trimestral', groups);
    groups = toggleExamInProfile(ALL_PROFILES[0].id, ALL_PROFILES[0].exams[0], groups, ALL_PROFILES[0].name);
    expect(groups.length).toBe(1);
    expect(groups[0].note).toBe('Control trimestral');
  });
});

describe('StepExams - Group note management', () => {
  it('updates the note of an existing group', () => {
    const initial = selectProfile(ALL_PROFILES[0], []);
    const updated = updateGroupNote(`prof-${ALL_PROFILES[0].id}`, 'Paciente nuevo', initial);
    expect(updated[0].note).toBe('Paciente nuevo');
  });
});

describe('StepExams - Remove group', () => {
  it('removes a group by id', () => {
    const initial = selectProfile(ALL_PROFILES[0], []);
    const result = removeGroup(`prof-${ALL_PROFILES[0].id}`, initial);
    expect(result.length).toBe(0);
  });

  it('keeps other groups when removing one', () => {
    let initial = selectProfile(ALL_PROFILES[0], []);
    initial = selectProfile(ALL_PROFILES[1], initial);
    const after = removeGroup(`prof-${ALL_PROFILES[0].id}`, initial);
    expect(after.length).toBe(1);
    expect(after[0].pathology).toBe(ALL_PROFILES[1].name);
  });
});

describe('StepExams - Remove exam from group', () => {
  it('removes a specific exam from a group', () => {
    const profileWithMultipleExams = ALL_PROFILES.find(p => p.exams.length >= 2)!;
    const initial = selectProfile(profileWithMultipleExams, []);
    const examToRemove = profileWithMultipleExams.exams[0];
    const result = removeExamFromGroup(`prof-${profileWithMultipleExams.id}`, examToRemove, initial);
    expect(result.length).toBe(1);
    expect(result[0].exams).not.toContain(examToRemove);
  });

  it('removes the group when last exam is removed and no note', () => {
    const group: ReferralGroup = { id: 'g1', pathology: 'X', exams: ['a'], note: '' };
    const result = removeExamFromGroup('g1', 'a', [group]);
    expect(result.length).toBe(0);
  });

  it('keeps the group with note even when last exam is removed', () => {
    const group: ReferralGroup = { id: 'g1', pathology: 'X', exams: ['a'], note: 'importante' };
    const result = removeExamFromGroup('g1', 'a', [group]);
    expect(result.length).toBe(1);
    expect(result[0].exams).toEqual([]);
    expect(result[0].note).toBe('importante');
  });
});

describe('StepExams - Resonance orders', () => {
  it('adds a resonance order to empty list', () => {
    const order = { id: 'r1', type: 'Resonancia' };
    const result = addResonanceOrder(undefined, order);
    expect(result.length).toBe(1);
  });

  it('appends a resonance order to existing list', () => {
    const existing = [{ id: 'r0', type: 'Resonancia' }];
    const order = { id: 'r1', type: 'Resonancia' };
    const result = addResonanceOrder(existing, order);
    expect(result.length).toBe(2);
  });
});

describe('StepExams - Select all in profile', () => {
  it('creates a new group with all exams when none exists', () => {
    const result = selectAllInProfile(ALL_PROFILES[0], []);
    expect(result.length).toBe(1);
    expect(result[0].exams).toEqual(ALL_PROFILES[0].exams);
    expect(result[0].note).toBe('');
  });

  it('preserves the note when re-selecting all', () => {
    let groups = selectProfile(ALL_PROFILES[0], []);
    groups = updateGroupNote(`prof-${ALL_PROFILES[0].id}`, 'Control trimestral', groups);
    const result = selectAllInProfile(ALL_PROFILES[0], groups);
    expect(result[0].exams).toEqual(ALL_PROFILES[0].exams);
    expect(result[0].note).toBe('Control trimestral');
  });
});

describe('StepExams - Deselect all in profile', () => {
  it('removes the group entirely when no note', () => {
    const initial = selectProfile(ALL_PROFILES[0], []);
    const result = deselectAllInProfile(ALL_PROFILES[0], initial);
    expect(result.length).toBe(0);
  });

  it('keeps the group with empty exams when it has a note', () => {
    let groups = selectProfile(ALL_PROFILES[0], []);
    groups = updateGroupNote(`prof-${ALL_PROFILES[0].id}`, 'Nota importante', groups);
    const result = deselectAllInProfile(ALL_PROFILES[0], groups);
    expect(result.length).toBe(1);
    expect(result[0].exams).toEqual([]);
    expect(result[0].note).toBe('Nota importante');
  });

  it('does not affect other groups', () => {
    let groups = selectProfile(ALL_PROFILES[0], []);
    groups = selectProfile(ALL_PROFILES[1], groups);
    const result = deselectAllInProfile(ALL_PROFILES[0], groups);
    expect(result.length).toBe(1);
    expect(result[0].id).toBe(`prof-${ALL_PROFILES[1].id}`);
  });
});

describe('StepExams - Group exams by category', () => {
  it('groups resonance/tomography into Imágenes', () => {
    const result = groupExamsByCategory(['Resonancia Magnética', 'Tomografía Axial', 'Ecografía Abdominal']);
    const imagenes = result.find(c => c.label === 'Imágenes');
    expect(imagenes).toBeDefined();
    expect(imagenes?.exams.length).toBe(3);
  });

  it('groups EEG into Neurofisiología', () => {
    const result = groupExamsByCategory(['EEG', 'Video-EEG', 'Electroencefalograma']);
    const neuro = result.find(c => c.label === 'Neurofisiología');
    expect(neuro).toBeDefined();
    expect(neuro?.exams.length).toBe(3);
  });

  it('groups other exams into Procedimientos', () => {
    const result = groupExamsByCategory(['Evaluación clínica', 'Consulta especializada']);
    const proc = result.find(c => c.label === 'Procedimientos');
    expect(proc).toBeDefined();
    expect(proc?.exams.length).toBe(2);
  });

  it('returns empty array when no exams', () => {
    expect(groupExamsByCategory([])).toEqual([]);
  });
});
