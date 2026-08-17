import * as React from 'react';
import { useState, useEffect } from 'react';
import { FlaskConical, Plus, Trash2, CheckCircle2, X, Loader2, Sparkles, Save } from 'lucide-react';
import { getDiagnosticProfiles, updateDiagnosticProfile, createDiagnosticProfile, deleteDiagnosticProfile, seedDiagnosticProfiles, DiagnosticProfileDoc } from '../../services/diagnosticProfileService';
import { toast } from 'sonner';

export const DiagnosticProfilesAdmin: React.FC = () => {
  const [profiles, setProfiles] = useState<DiagnosticProfileDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [newExamText, setNewExamText] = useState<Record<string, string>>({});
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createIsCore, setCreateIsCore] = useState(false);

  const loadProfiles = async () => {
    setLoading(true);
    let data = await getDiagnosticProfiles();
    // Auto-seed if empty
    if (data.length === 0) {
      const seeded = await seedDiagnosticProfiles();
      if (seeded > 0) {
        data = await getDiagnosticProfiles();
        toast.success(`${seeded} perfiles insertados automáticamente`);
      }
    }
    setProfiles(data);
    setLoading(false);
  };

  useEffect(() => { loadProfiles(); }, []);

  const handleAddExam = async (profileId: string) => {
    const text = newExamText[profileId]?.trim();
    if (!text) return;
    const profile = profiles.find(p => p.id === profileId);
    if (!profile) return;
    if (profile.exams.includes(text)) { toast.error('Ese examen ya existe en este perfil'); return; }
    setSaving(true);
    const updatedExams = [...profile.exams, text];
    await updateDiagnosticProfile(profileId, updatedExams);
    setProfiles(prev => prev.map(p => p.id === profileId ? { ...p, exams: updatedExams } : p));
    setNewExamText(prev => ({ ...prev, [profileId]: '' }));
    setSaving(false);
    toast.success('Examen agregado');
  };

  const handleRemoveExam = async (profileId: string, exam: string) => {
    const profile = profiles.find(p => p.id === profileId);
    if (!profile) return;
    setSaving(true);
    const updatedExams = profile.exams.filter(e => e !== exam);
    await updateDiagnosticProfile(profileId, updatedExams);
    setProfiles(prev => prev.map(p => p.id === profileId ? { ...p, exams: updatedExams } : p));
    setSaving(false);
    toast.success('Examen eliminado');
  };

  const handleCreateProfile = async () => {
    if (!createName.trim()) { toast.error('Nombre requerido'); return; }
    setSaving(true);
    try {
      const maxOrder = profiles.reduce((max, p) => Math.max(max, p.order), 0);
      const id = await createDiagnosticProfile(createName.trim(), createIsCore, maxOrder + 1);
      setProfiles(prev => [...prev, { id, name: createName.trim(), isCore: createIsCore, exams: [], order: maxOrder + 1 }]);
      setCreateName('');
      setCreateIsCore(false);
      setShowCreateForm(false);
      toast.success('Perfil creado');
    } catch (e: any) {
      toast.error(e.message || 'Error al crear perfil');
    }
    setSaving(false);
  };

  const handleDeleteProfile = async (profileId: string, profileName: string) => {
    if (!confirm(`¿Eliminar el perfil "${profileName}"? Esta acción no se puede deshacer.`)) return;
    setSaving(true);
    try {
      await deleteDiagnosticProfile(profileId);
      setProfiles(prev => prev.filter(p => p.id !== profileId));
      toast.success('Perfil eliminado');
    } catch (e: any) {
      toast.error(e.message || 'Error al eliminar');
    }
    setSaving(false);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-6 h-6 animate-spin text-brand-500" />
        <span className="ml-2 text-sm text-slate-500">Cargando perfiles...</span>
      </div>
    );
  }

  const coreProfiles = profiles.filter(p => p.isCore).sort((a, b) => a.order - b.order);
  const pdfProfiles = profiles.filter(p => !p.isCore).sort((a, b) => a.order - b.order);

  return (
    <div className="p-6 space-y-8">
      {/* HEADER */}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <FlaskConical className="w-6 h-6 text-brand-600" />
            Perfiles
          </h2>
          <p className="text-sm text-slate-500 mt-1">Administra los exámenes de cada perfil. Los cambios se guardan en Firestore.</p>
        </div>
        <div className="flex items-center gap-2">
          {saving && <Loader2 className="w-5 h-5 animate-spin text-brand-500" />}
          <button onClick={() => setShowCreateForm(!showCreateForm)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-brand-600 text-white text-sm font-bold rounded-xl hover:bg-brand-700 transition shadow-sm">
            <Plus className="w-4 h-4" /> Crear Perfil Nuevo
          </button>
        </div>
      </div>

      {/* CREATE FORM */}
      {showCreateForm && (
        <div className="bg-brand-50 border-2 border-brand-200 rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-bold text-brand-800">Nuevo Perfil Diagnóstico</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-1">
              <label className="block text-xs font-bold text-slate-600 mb-1">Nombre del perfil</label>
              <input type="text" value={createName} onChange={e => setCreateName(e.target.value)}
                placeholder="Ej: Perfil Tiroideo Completo"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 outline-none" />
            </div>
            <div className="flex items-end gap-3">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={createIsCore} onChange={e => setCreateIsCore(e.target.checked)} className="w-4 h-4 rounded" />
                <span className="text-sm font-medium text-slate-700">Es Perfil</span>
              </label>
            </div>
            <div className="flex items-end gap-2">
              <button onClick={handleCreateProfile} disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 text-white text-sm font-bold rounded-lg hover:bg-emerald-700 transition disabled:opacity-50">
                <Save className="w-4 h-4" /> Crear
              </button>
              <button onClick={() => setShowCreateForm(false)}
                className="px-4 py-2 bg-slate-200 text-slate-600 text-sm font-bold rounded-lg hover:bg-slate-300 transition">
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CORE PROFILES */}
      <div>
        <div className="flex items-center gap-2 mb-3">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-red-500 to-orange-500 flex items-center justify-center">
            <Sparkles className="w-3.5 h-3.5 text-white" />
          </div>
          <h3 className="text-base font-bold text-slate-700">Perfiles</h3>
          <span className="text-xs text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full">{coreProfiles.length} perfiles</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {coreProfiles.map(profile => (
            <ProfileCard key={profile.id} profile={profile} expandedId={expandedId} setExpandedId={setExpandedId}
              newExamText={newExamText} setNewExamText={setNewExamText} onAddExam={handleAddExam}
              onRemoveExam={handleRemoveExam} onDeleteProfile={handleDeleteProfile} />
          ))}
        </div>
      </div>

      {/* PDF PROFILES */}
      <div>
        <div className="flex items-center gap-2 mb-3">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-brand-500 to-violet-500 flex items-center justify-center">
            <FlaskConical className="w-3.5 h-3.5 text-white" />
          </div>
          <h3 className="text-base font-bold text-slate-700">Subperfiles</h3>
          <span className="text-xs text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full">{pdfProfiles.length} perfiles</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {pdfProfiles.map(profile => (
            <ProfileCard key={profile.id} profile={profile} expandedId={expandedId} setExpandedId={setExpandedId}
              newExamText={newExamText} setNewExamText={setNewExamText} onAddExam={handleAddExam}
              onRemoveExam={handleRemoveExam} onDeleteProfile={handleDeleteProfile} />
          ))}
        </div>
      </div>

      {profiles.length === 0 && (
        <div className="text-center py-12 text-slate-400">
          <FlaskConical className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p className="font-medium">No hay perfiles creados</p>
          <p className="text-xs mt-1">Haz clic en "Crear Perfil Nuevo" o espera a que el seed automático se ejecute</p>
        </div>
      )}
    </div>
  );
};

// --- Profile Card Subcomponent ---
const ProfileCard: React.FC<{
  profile: DiagnosticProfileDoc;
  expandedId: string | null;
  setExpandedId: (id: string | null) => void;
  newExamText: Record<string, string>;
  setNewExamText: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  onAddExam: (profileId: string) => void;
  onRemoveExam: (profileId: string, exam: string) => void;
  onDeleteProfile: (profileId: string, profileName: string) => void;
}> = ({ profile, expandedId, setExpandedId, newExamText, setNewExamText, onAddExam, onRemoveExam, onDeleteProfile }) => {
  const isExpanded = expandedId === profile.id;
  return (
    <div className={`border-2 rounded-xl overflow-hidden transition-all ${profile.isCore ? 'border-red-200 bg-red-50/30' : 'border-slate-200 bg-white'}`}>
      <div className="flex items-center">
        <button type="button" onClick={() => setExpandedId(isExpanded ? null : profile.id)}
          className="flex-1 flex items-center justify-between px-4 py-3 hover:bg-white/50 transition-colors">
          <div className="flex items-center gap-3">
            <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold ${profile.isCore ? 'bg-red-500 text-white' : 'bg-brand-500 text-white'}`}>
              {profile.isCore ? 'P' : profile.order}
            </div>
            <div className="text-left">
              <p className="text-sm font-bold text-slate-800">{profile.name}</p>
              <p className="text-[11px] text-slate-400">{profile.exams.length} exámenes</p>
            </div>
          </div>
          <CheckCircle2 className={`w-4 h-4 ${isExpanded ? 'text-brand-500' : 'text-slate-300'}`} />
        </button>
        <button type="button" onClick={() => onDeleteProfile(profile.id, profile.name)}
          className="p-2 mr-2 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition" title="Eliminar perfil">
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      {isExpanded && (
        <div className="px-4 pb-4 border-t border-slate-100">
          <div className="mt-3 space-y-1.5">
            {profile.exams.map((exam, idx) => (
              <div key={idx} className="flex items-center justify-between gap-2 px-3 py-2 bg-white rounded-lg border border-slate-100 group">
                <span className="text-xs font-medium text-slate-700">{exam}</span>
                <button type="button" onClick={() => onRemoveExam(profile.id, exam)}
                  className="p-1 rounded text-slate-300 hover:text-red-500 hover:bg-red-50 opacity-0 group-hover:opacity-100 transition-all">
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
            {profile.exams.length === 0 && (
              <p className="text-xs text-slate-400 italic py-2">Sin exámenes. Agregue uno abajo.</p>
            )}
          </div>
          <div className="mt-3 flex items-center gap-2">
            <input type="text" value={newExamText[profile.id] || ''} placeholder="Nuevo examen..."
              onChange={e => setNewExamText(prev => ({ ...prev, [profile.id]: e.target.value }))}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); onAddExam(profile.id); } }}
              className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 outline-none" />
            <button type="button" onClick={() => onAddExam(profile.id)}
              className="px-3 py-2 bg-brand-600 text-white text-xs font-bold rounded-lg hover:bg-brand-700 transition flex items-center gap-1">
              <Plus className="w-3 h-3" /> Agregar
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
