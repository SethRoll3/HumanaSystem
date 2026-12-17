import * as React from 'react';
import { useMemo } from 'react';
import { Stethoscope, Calendar, FlaskConical, DollarSign, Loader2 } from 'lucide-react';
import { LaboratoryItem, ReferralGroup, SpecialtyReferral } from '../../types.ts';
import { buildLabPriceIndex, formatQuetzales, getLaboratoryPrice } from '../../utils/labPricing.ts';

interface ReferralsCardProps {
  referralGroups?: ReferralGroup[];
  specialtyReferrals?: SpecialtyReferral[];
  laboratories?: LaboratoryItem[];
  loadingLaboratories?: boolean;
  onScheduleReferral: (specialty: string) => void;
}

export const ReferralsCard: React.FC<ReferralsCardProps> = ({
  referralGroups,
  specialtyReferrals,
  laboratories = [],
  loadingLaboratories = false,
  onScheduleReferral,
}) => {
  const hasReferralGroups = referralGroups && referralGroups.length > 0;
  const hasSpecialtyReferrals = specialtyReferrals && specialtyReferrals.length > 0;
  const priceIndex = useMemo(() => buildLabPriceIndex(laboratories), [laboratories]);

  const pricedGroups = useMemo(() => (referralGroups || []).map(group => {
    const rows = (group.exams || []).map(exam => ({
      exam,
      price: getLaboratoryPrice(exam, priceIndex),
    }));
    const subtotal = rows.reduce((sum, row) => sum + (row.price ?? 0), 0);
    return { group, rows, subtotal, missing: rows.some(row => row.price === null) };
  }), [referralGroups, priceIndex]);

  const total = pricedGroups.reduce((sum, group) => sum + group.subtotal, 0);
  const hasMissingPrices = pricedGroups.some(group => group.missing);

  if (!hasReferralGroups && !hasSpecialtyReferrals) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
        <div className="flex items-center gap-2 mb-3">
          <Stethoscope className="w-4 h-4 text-pink-600" />
          <h3 className="text-sm font-bold text-slate-800">Referencias y Laboratorios</h3>
        </div>
        <p className="text-xs text-slate-500 italic">No se generaron referencias ni exámenes de laboratorio.</p>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="bg-pink-50 px-5 py-3 border-b border-pink-100 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Stethoscope className="w-4 h-4 text-pink-600" />
          <h3 className="text-sm font-bold text-pink-800">Referencias y Laboratorios</h3>
        </div>
        {loadingLaboratories && (
          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-500">
            <Loader2 className="w-3 h-3 animate-spin" /> Cargando precios
          </span>
        )}
      </div>
      <div className="p-5 space-y-4">
        {pricedGroups.map(({ group, rows, subtotal, missing }) => (
          <div key={group.id} className="border border-slate-200 rounded-xl p-4">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <FlaskConical className="w-4 h-4 text-blue-500" />
                <span className="text-sm font-bold text-slate-800">{group.pathology}</span>
              </div>
            </div>
            {group.note && (
              <p className="text-xs text-slate-500 italic mb-2">{group.note}</p>
            )}
            <div className="divide-y divide-slate-100">
              {rows.map((row, idx) => (
                <div key={`${row.exam}-${idx}`} className="flex items-center justify-between gap-3 py-1.5">
                  <span className="text-xs font-semibold text-slate-700">{row.exam}</span>
                  <span className={`shrink-0 text-xs font-bold ${row.price === null ? 'text-slate-400' : 'text-slate-700'}`}>
                    {loadingLaboratories ? '—' : row.price === null ? 'Precio no registrado' : formatQuetzales(row.price)}
                  </span>
                </div>
              ))}
            </div>
            {subtotal > 0 && (
              <div className="mt-2 flex justify-end border-t border-slate-100 pt-2">
                <span className="text-xs font-bold text-slate-600">Subtotal: {formatQuetzales(subtotal)}</span>
              </div>
            )}
            {missing && !loadingLaboratories && (
              <p className="mt-1 text-right text-[10px] font-semibold text-amber-700">
                El subtotal no incluye exámenes sin precio registrado.
              </p>
            )}
          </div>
        ))}

        {hasSpecialtyReferrals && specialtyReferrals!.map((ref) => (
          <div key={ref.id} className="border border-pink-200 rounded-xl p-4 bg-pink-50/30">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Stethoscope className="w-4 h-4 text-pink-600" />
                <span className="text-sm font-bold text-pink-800">{ref.specialty}</span>
              </div>
              <button
                onClick={() => onScheduleReferral(ref.specialty)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-green-600 text-white rounded-xl text-xs font-bold hover:bg-green-700 transition shadow-sm"
              >
                <Calendar className="w-3 h-3" /> Agendar Cita
              </button>
            </div>
            {ref.note && (
              <p className="text-xs text-pink-700 italic mt-1">{ref.note}</p>
            )}
          </div>
        ))}

        {!loadingLaboratories && total > 0 && (
          <div className="flex justify-end border-t border-slate-200 pt-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-right">
              <span className="text-xs font-bold text-slate-500">Total estimado de laboratorios: </span>
              <span className="text-sm font-bold text-slate-800">{formatQuetzales(total)}</span>
              {hasMissingPrices && (
                <p className="text-[10px] font-semibold text-amber-700">Total parcial: faltan precios por registrar.</p>
              )}
            </div>
          </div>
        )}

        {!loadingLaboratories && total === 0 && pricedGroups.length > 0 && (
          <div className="flex items-center justify-end gap-1.5 text-xs font-semibold text-slate-500">
            <DollarSign className="h-3.5 w-3.5" />
            No hay precios de laboratorio registrados para estos exámenes.
          </div>
        )}
      </div>
    </div>
  );
};
