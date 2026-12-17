const fs = require('fs');
const filePath = 'C:\\Users\\Boteo\\Documents\\HumanaSystem\\HumanaSystem\\src\\components\\Admin\\ReportsDashboard.tsx';
let content = fs.readFileSync(filePath, 'utf8');

const oldSection = `            {doctorStats.checkedInCount === 0 && (
              <div className="mt-3 bg-blue-50 border border-blue-200 rounded-xl p-3">
                <p className="text-xs text-blue-700">
                  <strong>Sin datos de tiempo.</strong> El tiempo se registra cuando recepción marca "Paciente Ingresó" y "Paciente Salió" en la agenda.
                </p>
              </div>
            )}
          </div>`;

const newSection = `            {doctorStats.checkedInCount === 0 && (
              <div className="mt-3 bg-blue-50 border border-blue-200 rounded-xl p-3">
                <p className="text-xs text-blue-700">
                  <strong>Sin datos de tiempo.</strong> El tiempo se registra cuando recepción marca "Paciente Ingresó" y "Paciente Salió" en la agenda.
                </p>
              </div>
            )}
          </div>

          {/* Detalles de tiempo por consulta */}
          {doctorStats.timeControlDetails.length > 0 && (
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-4 border-b bg-slate-50">
                <h4 className="text-sm font-bold text-slate-700 uppercase tracking-widest">Detalles de Tiempo por Consulta</h4>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50">
                    <tr className="text-left text-slate-500 text-xs uppercase tracking-widest">
                      <th className="p-3 font-bold">Paciente</th>
                      <th className="p-3 font-bold text-center">Ingresó</th>
                      <th className="p-3 font-bold text-center">Salió</th>
                      <th className="p-3 font-bold text-center">Tiempo</th>
                      <th className="p-3 font-bold text-center">Contabilizar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {doctorStats.timeControlDetails.map((detail, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="p-3 font-semibold text-slate-800">{detail.patientName}</td>
                        <td className="p-3 text-center text-xs">
                          {detail.checkedInAt ? (
                            <div>
                              <div>{new Date(detail.checkedInAt).toLocaleTimeString('es-GT', { timeZone: 'America/Guatemala', hour: '2-digit', minute: '2-digit' })}</div>
                              <div className="text-slate-400">por: {detail.checkedInBy || 'N/A'}</div>
                            </div>
                          ) : <span className="text-slate-400">-</span>}
                        </td>
                        <td className="p-3 text-center text-xs">
                          {detail.checkedOutAt ? (
                            <div>
                              <div>{new Date(detail.checkedOutAt).toLocaleTimeString('es-GT', { timeZone: 'America/Guatemala', hour: '2-digit', minute: '2-digit' })}</div>
                              <div className={detail.autoCheckedOut ? 'text-amber-600 font-bold' : 'text-slate-400'}>
                                {detail.autoCheckedOut ? 'Auto-cerrado' : 'por: ' + (detail.checkedOutBy || 'N/A')}
                              </div>
                            </div>
                          ) : <span className="text-slate-400">-</span>}
                        </td>
                        <td className="p-3 text-center font-bold text-slate-700">
                          {detail.elapsed !== null ? Math.floor(detail.elapsed / 60) + 'h ' + Math.round(detail.elapsed % 60) + 'min' : '-'}
                        </td>
                        <td className="p-3 text-center">
                          {detail.autoCheckedOut ? (
                            <span className={detail.timeCounted ? 'px-3 py-1 bg-emerald-100 text-emerald-700 rounded-lg text-xs font-bold' : 'px-3 py-1 bg-slate-100 text-slate-500 rounded-lg text-xs font-bold'}>
                              {detail.timeCounted ? 'Contabilizar' : 'No contabilizar'}
                            </span>
                          ) : (
                            <span className="text-xs text-emerald-600 font-bold">Manual</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Consultas sin registro de ingreso */}
          {doctorStats.noCheckInList.length > 0 && (
            <div className="bg-white rounded-3xl border border-amber-200 shadow-sm overflow-hidden">
              <div className="p-4 border-b bg-amber-50">
                <h4 className="text-sm font-bold text-amber-800 uppercase tracking-widest flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4" /> Consultas sin registro de ingreso ({doctorStats.noCheckInList.length})
                </h4>
                <p className="text-xs text-amber-700 mt-1">Citas donde recepción no marco "Paciente Ingreso". No tienen tiempo registrado.</p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-amber-50">
                    <tr className="text-left text-amber-800 text-xs uppercase tracking-widest">
                      <th className="p-3 font-bold">Paciente</th>
                      <th className="p-3 font-bold text-center">Fecha</th>
                      <th className="p-3 font-bold text-center">Estado</th>
                      <th className="p-3 font-bold text-center">Doctor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-amber-100">
                    {doctorStats.noCheckInList.map((item, idx) => (
                      <tr key={idx} className="hover:bg-amber-50/50">
                        <td className="p-3 font-semibold text-slate-800">{item.patientName}</td>
                        <td className="p-3 text-center text-slate-600">{item.date}</td>
                        <td className="p-3 text-center">
                          <span className="px-2 py-1 bg-slate-100 text-slate-600 rounded-full text-xs font-bold">{item.status}</span>
                        </td>
                        <td className="p-3 text-center text-slate-600">{item.doctorName}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}`;

if (content.includes(oldSection)) {
  content = content.replace(oldSection, newSection);
  fs.writeFileSync(filePath, content, 'utf8');
  console.log('Done! Replaced time control section.');
} else {
  console.log('ERROR: Could not find old section to replace.');
}
