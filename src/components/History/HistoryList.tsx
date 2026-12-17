
import * as React from 'react';
import { useState, useEffect, useRef } from 'react';
import { ClipboardList, Search, FileCheck, Clock, Eye, ShieldAlert, Calendar, X } from 'lucide-react';
import { collection, query, where, orderBy, limit, getDocs } from 'firebase/firestore';
import { db } from '../../firebase/config.ts';
import { Consultation, UserProfile } from '../../types.ts';
import { toast } from 'sonner';
import { motion } from 'framer-motion';

const normalizeSearch = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

interface HistoryListProps {
    user: UserProfile;
    onSelectConsultation: (consultation: Consultation) => void;
}

export const HistoryList: React.FC<HistoryListProps> = ({ user, onSelectConsultation }) => {
    const [consultations, setConsultations] = useState<Consultation[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [searchResults, setSearchResults] = useState<Consultation[] | null>(null);
    const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    
    // Filtros de fecha
    const [fromDate, setFromDate] = useState('');
    const [toDate, setToDate] = useState('');
    const [specificDate, setSpecificDate] = useState('');

    const isDoctor = user.role === 'doctor' || user.role === 'licenciado';
    const isAdmin = user.role === 'admin';
    const isNurse = user.role === 'nurse';
    const isReceptionist = user.role === 'receptionist';
    const isCashier = user.role === 'cashier';
    const hasAccess = isAdmin || isNurse || isDoctor || isReceptionist || isCashier;

    useEffect(() => {

        
        const fetchHistory = async () => {
            if (!hasAccess) {
                setLoading(false);
                return;
            }

            setLoading(true);
            try {
                let q;
                // LOGIC CORRECTION: 
                // Admin OR Nurse -> See ALL finished consultations.
                // Doctor -> See ONLY their own finished consultations.
                // Evitamos el 'in' de status en la query para no requerir índices compuestos complejos, filtramos en memoria
                if (isAdmin || isNurse || isReceptionist || isCashier) {
                    q = query(
                        collection(db, 'consultations'), 
                        orderBy('date', 'desc'), 
                        limit(200)
                    );
                } else if (isDoctor) {
                    q = query(
                        collection(db, 'consultations'), 
                        where('doctorId', '==', user.uid),
                        orderBy('date', 'desc'), 
                        limit(100)
                    );
                }
                
                if (q) {
                    const snap = await getDocs(q);
                    let data = snap.docs.map(d => ({ id: d.id, ...(d.data() as object) } as Consultation));
                    // Filtrar en memoria para asegurar que solo vemos finished o delivered
                    data = data.filter(c => c.status === 'finished' || c.status === 'delivered');
                    setConsultations(data);
                }
            } catch (e) {
                console.error("Error fetching history:", e);
                toast.error("Error al cargar historial.");
            } finally {
                setLoading(false);
            }
        };

        fetchHistory();
    }, [user.uid, isDoctor, isAdmin, isNurse, isReceptionist, isCashier, hasAccess]);

    // Debounced Firestore search by patientName when user types
    useEffect(() => {
        if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
        const trimmed = searchTerm.trim();
        if (!trimmed || trimmed.length < 2) {
            setSearchResults(null);
            return;
        }
        searchTimeoutRef.current = setTimeout(async () => {
            try {
                const term = trimmed;
                // Range query: patientName >= term && patientName < term + high surrogate
                const q = query(
                    collection(db, 'consultations'),
                    where('patientName', '>=', term),
                    where('patientName', '<', term + '\uf8ff'),
                    orderBy('patientName', 'asc'),
                    orderBy('date', 'desc'),
                    limit(100)
                );
                const snap = await getDocs(q);
                const results = snap.docs
                    .map(d => ({ id: d.id, ...(d.data() as object) } as Consultation))
                    .filter(c => c.status === 'finished' || c.status === 'delivered');
                setSearchResults(results);
            } catch (e) {
                // If compound index missing, fallback to simple name query
                try {
                    const q2 = query(
                        collection(db, 'consultations'),
                        where('patientName', '>=', trimmed),
                        where('patientName', '<', trimmed + '\uf8ff'),
                        limit(100)
                    );
                    const snap2 = await getDocs(q2);
                    const results2 = snap2.docs
                        .map(d => ({ id: d.id, ...(d.data() as object) } as Consultation))
                        .filter(c => c.status === 'finished' || c.status === 'delivered')
                        .sort((a, b) => b.date - a.date);
                    setSearchResults(results2);
                } catch (e2) {
                    console.error('Search by patientName failed:', e2);
                    setSearchResults([]);
                }
            }
        }, 400);
        return () => { if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current); };
    }, [searchTerm]);

    // Helper para fecha GT
    const formatDateGT = (ts: number) => {
        return new Date(ts).toLocaleDateString('es-GT', {
            timeZone: 'America/Guatemala',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric'
        });
    };

    // Helper para comparar fechas (YYYY-MM-DD)
    const getYMDFromTimestamp = (ts: number) => {
        // Crear fecha ajustada a zona horaria GT para comparación correcta
        // Usamos Intl para obtener partes y reconstruir YYYY-MM-DD
        const d = new Date(ts);
        const parts = new Intl.DateTimeFormat('es-GT', {
            timeZone: 'America/Guatemala',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        }).formatToParts(d);
        
        const year = parts.find(p => p.type === 'year')?.value;
        const month = parts.find(p => p.type === 'month')?.value;
        const day = parts.find(p => p.type === 'day')?.value;
        
        return `${year}-${month}-${day}`;
    };

    // Client-side filtering for search and dates
    const normalizedSearch = normalizeSearch(searchTerm);
    // Merge base consultations with Firestore search results when searching
    const baseConsultations = searchResults !== null
        ? [...consultations, ...searchResults.filter(r => !consultations.some(c => c.id === r.id))]
        : consultations;
    const filteredConsultations = baseConsultations.filter(c => {
        // 1. Text Search (Patient or Doctor)
        const matchesText = normalizedSearch === '' 
            || normalizeSearch(c.patientName || '').includes(normalizedSearch)
            || normalizeSearch(c.doctorName || '').includes(normalizedSearch);

        if (!matchesText) return false;

        // 2. Date Filtering
        const dateStr = getYMDFromTimestamp(c.date);

        if (specificDate) {
            return dateStr === specificDate;
        }

        if (fromDate) {
            if (dateStr < fromDate) return false;
        }

        if (toDate) {
            if (dateStr > toDate) return false;
        }

        return true;
    });

    const handleSpecificDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setSpecificDate(e.target.value);
        if (e.target.value) {
            setFromDate('');
            setToDate('');
        }
    };

    const handleRangeChange = (type: 'from' | 'to', value: string) => {
        if (type === 'from') setFromDate(value);
        else setToDate(value);
        
        if (value) {
            setSpecificDate('');
        }
    };

    const clearFilters = () => {
        setSearchTerm('');
        setFromDate('');
        setToDate('');
        setSpecificDate('');
    };

    if (!hasAccess) {
        return (
            <motion.div initial={{opacity:0}} animate={{opacity:1}} className="flex flex-col items-center justify-center p-20 text-slate-400 bg-white rounded-3xl border border-slate-200 shadow-sm min-h-[400px]">
                <ShieldAlert className="w-12 h-12 mb-4 text-slate-300" />
                <h3 className="text-lg font-bold">Acceso Restringido</h3>
                <p className="text-sm">Su perfil no tiene permisos para ver el historial clínico.</p>
            </motion.div>
        );
    }

    return (
        <motion.div initial={{opacity:0, y: 10}} animate={{opacity:1, y: 0}} className="max-w-6xl mx-auto space-y-6">
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden flex flex-col min-h-[500px]">
                {/* Header */}
                <div className="p-6 border-b bg-slate-50/30 space-y-4">
                    <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                        <div className="flex items-center gap-3">
                            <div className="p-3 bg-white border border-slate-200 rounded-xl shadow-sm text-brand-600">
                                <ClipboardList className="w-6 h-6" />
                            </div>
                            <div>
                                <h3 className="font-bold text-slate-800 text-lg">Historial de Consultas</h3>
                                <p className="text-xs text-slate-500">Pacientes atendidos y finalizados</p>
                            </div>
                        </div>
                        <div className="relative w-full md:max-w-xs">
                            <Search className="absolute left-3 top-2.5 text-slate-400 w-4 h-4" />
                            <input 
                                type="text" 
                                placeholder="Buscar por paciente..." 
                                className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-xs outline-none focus:ring-2 focus:ring-brand-200 transition-all shadow-sm" 
                                value={searchTerm} 
                                onChange={e => setSearchTerm(e.target.value)} 
                            />
                        </div>
                    </div>

                    {/* Date Filters */}
                    <div className="flex flex-col md:flex-row items-center gap-4 pt-2 border-t border-slate-200">
                        <div className="flex items-center gap-2">
                            <Calendar className="w-4 h-4 text-slate-400" />
                            <span className="text-xs font-bold text-slate-500 uppercase tracking-wide">Filtros de Fecha:</span>
                        </div>
                        
                        <div className="flex flex-wrap items-center gap-3 flex-1">
                            {/* Fecha Específica */}
                            <div className="flex items-center gap-2 bg-white p-1.5 rounded-lg border border-slate-200">
                                <span className="text-[10px] text-slate-400 font-semibold px-1">Día:</span>
                                <input 
                                    type="date" 
                                    className={`text-xs border-none p-0 focus:ring-0 text-slate-600 ${fromDate || toDate ? 'opacity-50 cursor-not-allowed' : ''}`}
                                    value={specificDate}
                                    disabled={!!fromDate || !!toDate}
                                    onChange={handleSpecificDateChange}
                                />
                            </div>

                            <span className="text-xs text-slate-300 font-bold">O</span>

                            {/* Rango */}
                            <div className="flex items-center gap-2 bg-white p-1.5 rounded-lg border border-slate-200">
                                <span className="text-[10px] text-slate-400 font-semibold px-1">Desde:</span>
                                <input 
                                    type="date" 
                                    className={`text-xs border-none p-0 focus:ring-0 text-slate-600 ${!!specificDate ? 'opacity-50 cursor-not-allowed' : ''}`}
                                    value={fromDate}
                                    disabled={!!specificDate}
                                    onChange={(e) => handleRangeChange('from', e.target.value)}
                                />
                                <div className="w-px h-4 bg-slate-200 mx-1"></div>
                                <span className="text-[10px] text-slate-400 font-semibold px-1">Hasta:</span>
                                <input 
                                    type="date" 
                                    className={`text-xs border-none p-0 focus:ring-0 text-slate-600 ${!!specificDate ? 'opacity-50 cursor-not-allowed' : ''}`}
                                    value={toDate}
                                    disabled={!!specificDate}
                                    onChange={(e) => handleRangeChange('to', e.target.value)}
                                />
                            </div>

                            {(fromDate || toDate || specificDate || searchTerm) && (
                                <button 
                                    onClick={clearFilters}
                                    className="ml-auto text-xs text-red-500 hover:text-red-700 font-bold flex items-center gap-1 bg-red-50 px-3 py-1.5 rounded-lg border border-red-100 transition-colors"
                                >
                                    <X className="w-3 h-3" /> Limpiar
                                </button>
                            )}
                        </div>
                    </div>
                </div>

                {/* Table */}
                <div className="flex-1 overflow-x-auto">
                    <table className="w-full text-left">
                        <thead className="bg-slate-200 text-[10px] text-slate-600 uppercase font-bold tracking-widest border-b border-slate-300">
                            <tr>
                                <th className="p-4">Fecha</th>
                                <th className="p-4">Paciente</th>
                                <th className="p-4">Médico</th>
                                <th className="p-4">Estado</th>
                                <th className="p-4 text-right">Acción</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 bg-white">
                            {loading ? (
                                <tr><td colSpan={5} className="p-24 text-center animate-pulse text-slate-300 font-bold uppercase text-xs tracking-widest">Cargando Historial...</td></tr>
                            ) : filteredConsultations.length > 0 ? (
                                filteredConsultations.map(c => (
                                    <tr key={c.id} className="hover:bg-slate-50/80 transition-colors text-sm group">
                                        <td className="p-4 font-mono font-bold text-slate-500 text-xs">{formatDateGT(c.date)}</td>
                                        <td className="p-4 font-bold text-slate-800">{c.patientName}</td>
                                        <td className="p-4 text-slate-600 text-xs">Dr. {c.doctorName}</td>
                                        <td className="p-4">
                                            {c.status === 'delivered' ? (
                                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-[10px] font-bold uppercase border border-emerald-100">
                                                    <FileCheck className="w-3 h-3" /> Entregado
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-500 text-[10px] font-bold uppercase border border-slate-200">
                                                    <Clock className="w-3 h-3" /> Pendiente Entrega
                                                </span>
                                            )}
                                        </td>
                                        <td className="p-4 text-right">
                                            <button 
                                                onClick={() => onSelectConsultation(c)}
                                                className="px-4 py-2 bg-white border border-slate-200 text-slate-600 rounded-xl text-xs font-bold hover:bg-brand-50 hover:text-brand-600 hover:border-brand-200 transition-all shadow-sm flex items-center justify-end gap-2 ml-auto"
                                            >
                                                <Eye className="w-3 h-3" /> Ver Detalle
                                            </button>
                                        </td>
                                    </tr>
                                ))
                            ) : (
                                <tr><td colSpan={5} className="p-24 text-center text-slate-400 italic">No se encontraron registros.</td></tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </motion.div>
    );
};
