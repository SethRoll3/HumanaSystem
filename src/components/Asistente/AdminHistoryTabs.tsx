import * as React from 'react';
import { useState } from 'react';
import { ClipboardList, Users } from 'lucide-react';
import { Consultation, UserProfile } from '../../types';
import { HistoryList } from '../History/HistoryList';
import { AmiguisHistoryList } from './AmiguisHistoryList';

interface AdminHistoryTabsProps {
  user: UserProfile;
  onSelectConsultation: (consultation: Consultation) => void;
}

type HistoryTab = 'consultations' | 'amiguis';

export const AdminHistoryTabs: React.FC<AdminHistoryTabsProps> = ({ user, onSelectConsultation }) => {
  const [activeTab, setActiveTab] = useState<HistoryTab>('consultations');

  return (
    <div className="max-w-6xl mx-auto space-y-4">
      <div className="flex bg-white p-2 rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
        <div className="flex gap-2 min-w-max">
          <button
            type="button"
            onClick={() => setActiveTab('consultations')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition-all ${
              activeTab === 'consultations'
                ? 'bg-slate-900 text-white shadow-lg'
                : 'text-slate-500 hover:bg-slate-50'
            }`}
          >
            <ClipboardList className="w-4 h-4" /> Consultas
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('amiguis')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition-all ${
              activeTab === 'amiguis'
                ? 'bg-indigo-600 text-white shadow-lg'
                : 'text-slate-500 hover:bg-slate-50'
            }`}
          >
            <Users className="w-4 h-4" /> Sesiones Amiguis
          </button>
        </div>
      </div>

      {activeTab === 'consultations' ? (
        <HistoryList user={user} onSelectConsultation={onSelectConsultation} />
      ) : (
        <AmiguisHistoryList currentUser={user} title="Historial de Sesiones Amiguis" />
      )}
    </div>
  );
};
