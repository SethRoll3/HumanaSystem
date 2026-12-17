import { describe, expect, it } from 'vitest';
import { getSpecialtyColor } from '../utils/specialtyColors';

const CATALOGO = [
  'Nutrición',
  'Psiquiatría',
  'Dolor',
  'Parkinson',
  'Tumor',
  'Epilepsia Pediátrica',
  'Neurología de Adultos',
  'Fisioterapia',
  'NeuroCirugía',
  'Medicina Interna',
  'NeuroPsicología',
  'Neurología Pediátrica',
  'Psicología',
  'Epilepsia de Adultos',
];

describe('colores por especialidad', () => {
  it('asigna un color distinto a cada especialidad del catálogo', () => {
    const acentos = CATALOGO.map(nombre => getSpecialtyColor(nombre).accent);
    expect(new Set(acentos).size).toBe(CATALOGO.length);
  });

  it('separa las variantes de adultos y pediátricas', () => {
    expect(getSpecialtyColor('Epilepsia de Adultos').accent).not.toBe(
      getSpecialtyColor('Epilepsia Pediátrica').accent
    );
    expect(getSpecialtyColor('Neurología de Adultos').accent).not.toBe(
      getSpecialtyColor('Neurología Pediátrica').accent
    );
  });

  it('prioriza el nombre más específico sobre las coincidencias parciales', () => {
    expect(getSpecialtyColor('NeuroPsicología').accent).not.toBe(
      getSpecialtyColor('Psicología').accent
    );
    expect(getSpecialtyColor('Neuropsicología clínica').accent).toBe(
      getSpecialtyColor('NeuroPsicología').accent
    );
  });
});
