import * as React from 'react';
import { useMemo } from 'react';
import { Pill, CheckCircle, AlertTriangle, XCircle, PackageX } from 'lucide-react';
import { PrescriptionItem, PrescriptionGroup, Medicine } from '../../types.ts';
import { buildAmiguisMedicationRecords } from '../../utils/amiguisSession';

interface PrescriptionStockCardProps {
  prescription: PrescriptionItem[];
  prescriptionGroups?: PrescriptionGroup[];
  inventory: Medicine[];
  loading: boolean;
  decisions?: Record<string, { taken: boolean | null; notTakenReason?: string }>;
  onDecision?: (key: string, taken: boolean, reason?: string) => void;
  readOnly?: boolean;
}

const formatMoney = (value: number | null) => value === null ? '—' : `Q${value.toFixed(2)}`;

export const PrescriptionStockCard: React.FC<PrescriptionStockCardProps> = ({
  prescription,
  prescriptionGroups,
  inventory,
  loading,
  decisions,
  onDecision,
  readOnly = false,
}) => {
  const records = useMemo(() => buildAmiguisMedicationRecords({
    prescription,
    prescriptionGroups,
    inventory,
    decisions,
  }), [prescription, prescriptionGroups, inventory, decisions]);

  const groupedRows = useMemo(() => {
    if (!prescriptionGroups || prescriptionGroups.length === 0) return [];
    let index = 0;
    return prescriptionGroups.map(group => ({
      group,
      rows: (group.items || []).map(item => {
        const record = records[index];
        index += 1;
        return { item, record };
      }),
    }));
  }, [prescriptionGroups, records]);

  const totalCost = records.reduce((sum, record) => sum + (record.totalPrice || 0), 0);
  const hasMissingPrices = records.some(record => record.totalPrice === null);
  const allInStock = records.length > 0 && records.every(record => record.availability === 'available');

  const renderAvailability = (record: (typeof records)[number]) => {
    if (loading) return <span className="text-slate-400">—</span>;
    switch (record.availability) {
      case 'external':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
            Externo
          </span>
        );
      case 'not_found':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700">
            <PackageX className="w-3 h-3" /> Sin stock
          </span>
        );
      case 'out_of_stock':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700">
            <XCircle className="w-3 h-3" /> Sin stock
          </span>
        );
      case 'low_stock':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
            <AlertTriangle className="w-3 h-3" /> Stock insuficiente ({record.currentStock})
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
            <CheckCircle className="w-3 h-3" /> {record.currentStock}
          </span>
        );
    }
  };

  const renderDecision = (record: (typeof records)[number]) => {
    if (!record.requiresDecision) {
      return <span className="text-[10px] text-slate-400">No aplica</span>;
    }

    if (readOnly || !onDecision) {
      if (record.taken === true) {
        return <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">Se lo llevó</span>;
      }
      if (record.taken === false) {
        return <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700">No se lo llevó</span>;
      }
      return <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500">Sin marcar</span>;
    }

    return (
      <div className="flex flex-col items-center gap-1">
        <div className="flex flex-wrap justify-center gap-1">
          <button
            type="button"
            onClick={() => onDecision(record.key, true)}
            className={`rounded-lg px-2 py-1 text-[10px] font-bold transition-colors ${
              record.taken === true
                ? 'bg-emerald-600 text-white'
                : 'border border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50'
            }`}
          >
            Se lo llevó
          </button>
          <button
            type="button"
            onClick={() => onDecision(record.key, false)}
            className={`rounded-lg px-2 py-1 text-[10px] font-bold transition-colors ${
              record.taken === false
                ? 'bg-red-600 text-white'
                : 'border border-red-200 bg-white text-red-700 hover:bg-red-50'
            }`}
          >
            No se lo llevó
          </button>
        </div>
        {record.taken === false && (
          <input
            defaultValue={record.notTakenReason || ''}
            onChange={event => onDecision(record.key, false, event.target.value)}
            placeholder="Motivo (opcional)"
            className="w-36 rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] text-slate-700 outline-none focus:ring-2 focus:ring-red-200"
          />
        )}
        {record.taken === null && (
          <span className="text-[9px] font-bold text-amber-700">Pendiente</span>
        )}
      </div>
    );
  };

  const renderTable = (rows: Array<{ item: PrescriptionItem; record: (typeof records)[number] }>) => (
    <div className="border border-slate-200 rounded-xl overflow-x-auto">
      <table className="w-full min-w-[820px] text-xs">
        <thead className="bg-slate-50 text-slate-500 font-bold">
          <tr>
            <th className="px-3 py-2 text-left">Medicamento</th>
            <th className="px-3 py-2 text-center">Cant</th>
            <th className="px-3 py-2 text-left">Indicaciones</th>
            <th className="px-3 py-2 text-center">Disponibilidad</th>
            <th className="px-3 py-2 text-right">P. Unit.</th>
            <th className="px-3 py-2 text-right">Total</th>
            <th className="px-3 py-2 text-center">¿Se lo llevó?</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map(({ item, record }, idx) => (
            <tr key={`${item.name}-${idx}`}>
              <td className="px-3 py-2 font-medium text-slate-800">{item.name}</td>
              <td className="px-3 py-2 text-center text-slate-600">{item.quantity}</td>
              <td className="px-3 py-2 text-slate-500 italic">{item.dosage}</td>
              <td className="px-3 py-2 text-center">{renderAvailability(record)}</td>
              <td className="px-3 py-2 text-right font-semibold text-slate-700">
                {loading ? '—' : formatMoney(record.price)}
              </td>
              <td className="px-3 py-2 text-right font-semibold text-slate-700">
                {loading ? '—' : formatMoney(record.totalPrice)}
              </td>
              <td className="px-3 py-2 text-center">{renderDecision(record)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  if (prescription.length === 0 && (!prescriptionGroups || prescriptionGroups.length === 0)) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
        <div className="flex items-center gap-2 mb-3">
          <Pill className="w-4 h-4 text-emerald-600" />
          <h3 className="text-sm font-bold text-slate-800">Receta Médica</h3>
        </div>
        <p className="text-xs text-slate-500 italic">No se prescribieron medicamentos.</p>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="bg-emerald-50 px-5 py-3 border-b border-emerald-100 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Pill className="w-4 h-4 text-emerald-600" />
          <h3 className="text-sm font-bold text-emerald-800">Receta Médica</h3>
        </div>
        <div className="flex items-center gap-2">
          {loading ? (
            <span className="text-[10px] text-slate-400 animate-pulse">Verificando stock...</span>
          ) : (
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${allInStock ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
              {allInStock ? 'Todo disponible' : 'Parcialmente disponible'}
            </span>
          )}
        </div>
      </div>
      <div className="p-5">
        {groupedRows.length > 0 ? (
          <div className="space-y-4">
            {groupedRows.map(({ group, rows }) => (
              <div key={group.id}>
                {group.title && (
                  <p className="text-xs font-bold text-slate-500 uppercase mb-2">{group.title}</p>
                )}
                {renderTable(rows)}
                {group.notes && (
                  <p className="text-[11px] text-slate-500 italic mt-1">{group.notes}</p>
                )}
              </div>
            ))}
          </div>
        ) : (
          renderTable(records.map(record => ({
            item: {
              medId: record.medId || '',
              name: record.name,
              quantity: record.quantity,
              dosage: record.dosage || '',
              duration_days: '',
              isExternal: record.isExternal,
            },
            record,
          })))
        )}

        {!loading && (
          <div className="mt-3 flex flex-col items-end gap-1">
            {totalCost > 0 ? (
              <div className="bg-slate-50 rounded-xl px-4 py-2 border border-slate-200 text-right">
                <span className="text-xs font-bold text-slate-500">
                  {hasMissingPrices ? 'Total parcial: ' : 'Total estimado: '}
                </span>
                <span className="text-sm font-bold text-slate-800">Q{totalCost.toFixed(2)}</span>
                {hasMissingPrices && (
                  <p className="text-[10px] font-semibold text-amber-700">
                    Faltan precios por registrar.
                  </p>
                )}
              </div>
            ) : (
              <p className="text-xs font-semibold text-slate-500">No hay precios registrados para estos medicamentos.</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
