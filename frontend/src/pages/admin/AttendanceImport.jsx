import { useState, useRef, useCallback } from 'react';
import AdminLayout from '@/components/AdminLayout';
import { api } from '@/context/AuthContext';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import * as XLSX from 'xlsx';
import { FileDown, Github } from 'lucide-react';

const ICON_BASE = 'https://cdn-icons-png.flaticon.com/128';

/* ── Inline SVG illustration ── */
const ImportIllustration = () => (
  <svg viewBox="0 0 260 180" fill="none" className="w-full max-w-[260px]">
    <ellipse cx="130" cy="165" rx="80" ry="8" fill="#10367D" opacity="0.05" />
    {/* Table / spreadsheet */}
    <rect x="50" y="30" width="160" height="120" rx="8" fill="white" stroke="#EBEBEB" strokeWidth="2" />
    {/* Header row */}
    <rect x="50" y="30" width="160" height="24" rx="8" fill="#10367D" opacity="0.08" />
    <rect x="58" y="38" width="40" height="6" rx="3" fill="#10367D" opacity="0.3" />
    <rect x="106" y="38" width="60" height="6" rx="3" fill="#10367D" opacity="0.3" />
    {/* Data rows */}
    {[0, 1, 2, 3].map((i) => (
      <g key={i}>
        <rect x="58" y={62 + i * 20} width="35" height="5" rx="2.5" fill="#10367D" opacity="0.12" />
        <rect x="106" y={62 + i * 20} width="55" height="5" rx="2.5" fill="#A5CE00" opacity={0.15 + i * 0.05} />
        <path d={`M170 ${62 + i * 20 + 2.5} L178 ${62 + i * 20 + 2.5}`} stroke="#10367D" strokeWidth="1.5" strokeLinecap="round" opacity="0.15" />
      </g>
    ))}
    {/* Upload arrow */}
    <circle cx="195" cy="40" r="20" fill="#A5CE00" opacity="0.12" />
    <path d="M195 50 L195 32 M189 38 L195 32 L201 38" stroke="#A5CE00" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    {/* Sparkles */}
    <circle cx="45" cy="40" r="3" fill="#A5CE00" opacity="0.5" />
    <circle cx="220" cy="120" r="2.5" fill="#10367D" opacity="0.3" />
    <path d="M220 30 L222 26 L224 30 L222 34 Z" fill="#10367D" opacity="0.25" />
  </svg>
);

const StatusBadge = ({ status }) => {
  if (status === 'present') return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-semibold border border-emerald-200">
      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 flex-shrink-0" />Present
    </span>
  );
  if (status === 'absent') return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-50 text-red-600 text-[10px] font-semibold border border-red-200">
      <span className="w-1.5 h-1.5 rounded-full bg-red-500 flex-shrink-0" />Absent
    </span>
  );
  return null;
};

const GitHubBadge = ({ submitted }) => submitted ? (
  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-[10px] font-semibold border border-indigo-200">
    <Github className="w-2.5 h-2.5" strokeWidth={2} />Submitted
  </span>
) : (
  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gray-50 text-gray-500 text-[10px] font-semibold border border-gray-200">
    <Github className="w-2.5 h-2.5" strokeWidth={2} />Pending
  </span>
);

const AttendanceRow = ({ record }) => (
  <div className="px-4 sm:px-6 py-3 flex items-center gap-3 hover:bg-[#FAFBFE] transition-colors border-b border-[#F5F6FA] last:border-0">
    <div className="flex-1 min-w-0">
      <p className="text-sm font-semibold text-[#111827] truncate">{record.team_name}</p>
      <div className="flex items-center gap-3 mt-0.5">
        <p className="text-[10px] text-[#9CA3AF]">
          Leader: <span className="text-[#6B7280] font-medium">{record.leader_name || '—'}</span>
        </p>
        <span className="text-[9px] text-[#C4C4C4]">·</span>
        <p className="text-[10px] text-[#9CA3AF]">
          Members: <span className="text-[#6B7280] font-medium">{record.total_members || 0}</span>
        </p>
        <span className="text-[9px] text-[#C4C4C4]">·</span>
        <p className="text-[10px] text-[#9CA3AF]">by {record.assistant_name}</p>
      </div>
    </div>
    <div className="flex items-center gap-2 flex-shrink-0">
      <StatusBadge status={record.status} />
      <GitHubBadge submitted={record.github_submitted} />
    </div>
    <span className="text-[10px] text-[#9CA3AF] hidden md:block flex-shrink-0">
      {new Date(record.updated_at).toLocaleString('en-IN', {
        month: 'short', day: 'numeric',
        hour: '2-digit', minute: '2-digit',
      })}
    </span>
  </div>
);

export default function AttendanceImport() {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [importResult, setImportResult] = useState(null);
  const [attendance, setAttendance] = useState([]);
  const [attendanceLoading, setAttendanceLoading] = useState(false);
  const [attendanceFetched, setAttendanceFetched] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [activeTab, setActiveTab] = useState('import');
  const [exportingPdf, setExportingPdf] = useState(false);
  const fileInputRef = useRef();

  const fetchAttendance = useCallback(async () => {
    setAttendanceLoading(true);
    try {
      const res = await api.get('/admin/attendance');
      setAttendance(res.data);
      setAttendanceFetched(true);
    } catch {
      toast.error('Failed to load attendance records');
    } finally {
      setAttendanceLoading(false);
    }
  }, []);

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    if (tab === 'attendance' && !attendanceFetched) fetchAttendance();
  };

  /* ── Local preview using xlsx ── */
  const parseFileLocally = (f) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const data = new Uint8Array(e.target.result);
      const wb = XLSX.read(data, { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(ws, { defval: '' });
      setPreview(rows.slice(0, 8));
    };
    reader.readAsArrayBuffer(f);
  };

  const handleFileSelect = (f) => {
    if (!f) return;
    if (!f.name.match(/\.(xlsx|xls)$/i)) {
      toast.error('Please upload a valid .xlsx or .xls file');
      return;
    }
    setFile(f);
    setImportResult(null);
    parseFileLocally(f);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    handleFileSelect(e.dataTransfer.files[0]);
  };

  const handleUpload = async () => {
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await api.post('/admin/import/excel', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setImportResult(res.data);
      toast.success(res.data.message);
      setFile(null);
      setPreview([]);
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Import failed. Please check your file format.');
    } finally {
      setUploading(false);
    }
  };

  /* ── PDF Export ── */
  const handleExportPdf = async () => {
    setExportingPdf(true);
    try {
      const res = await api.get('/admin/attendance/pdf', { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `attendance_${new Date().toISOString().slice(0, 10)}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      toast.success('Attendance PDF downloaded!');
    } catch {
      toast.error('Failed to export PDF');
    } finally {
      setExportingPdf(false);
    }
  };

  const presentCount = attendance.filter(a => a.status === 'present').length;
  const absentCount = attendance.filter(a => a.status === 'absent').length;
  const githubCount = attendance.filter(a => a.github_submitted).length;

  return (
    <AdminLayout>
      <div className="page-container">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <img src={`${ICON_BASE}/6612/6612108.png`} alt="" className="w-6 h-6 opacity-50" />
              <h2 className="section-title">Attendance & Import</h2>
            </div>
            <p className="section-subtitle">Import teams from Excel and track attendance records</p>
          </div>
        </div>

        {/* ── Tabs + Export Row ── */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-6">
          {/* Tab switcher */}
          <div className="flex gap-1 bg-[#F5F6FA] p-1 rounded-xl w-fit">
            {[
              { id: 'import',     label: 'Excel Import',       icon: `${ICON_BASE}/5968/5968853.png` },
              { id: 'attendance', label: 'Attendance Records',  icon: `${ICON_BASE}/2666/2666469.png` },
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => handleTabChange(tab.id)}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                  activeTab === tab.id
                    ? 'bg-white text-[#10367D] shadow-sm'
                    : 'text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                <img src={tab.icon} alt="" className="w-4 h-4 opacity-50" />
                {tab.label}
              </button>
            ))}
          </div>

          {/* Export PDF button — always visible */}
          <Button
            onClick={handleExportPdf}
            disabled={exportingPdf}
            className="flex items-center gap-2 bg-[#10367D] hover:bg-[#0d2d6b] text-white rounded-xl h-10 px-4 text-sm font-semibold shadow-sm disabled:opacity-60 sm:ml-auto"
          >
            {exportingPdf ? (
              <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />Exporting...</>
            ) : (
              <><FileDown className="w-4 h-4" strokeWidth={2} />Export Attendance PDF</>
            )}
          </Button>
        </div>

        {/* ══ IMPORT TAB ══ */}
        {activeTab === 'import' && (
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
            {/* Upload Panel */}
            <div className="lg:col-span-3 space-y-5">
              {/* Drop Zone */}
              <div
                className={`card-clean relative overflow-hidden cursor-pointer border-2 border-dashed transition-all duration-300 ${
                  dragOver
                    ? 'border-[#A5CE00] bg-[#f0f7d4]/30'
                    : 'border-[#EBEBEB] hover:border-[#10367D]/30 hover:bg-[#FAFBFE]'
                }`}
                onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls"
                  className="hidden"
                  onChange={(e) => handleFileSelect(e.target.files[0])}
                />
                <div className="flex flex-col items-center py-10 px-6 text-center">
                  <div className="w-16 h-16 rounded-2xl bg-[#EEF2FF] flex items-center justify-center mb-4">
                    <img src={`${ICON_BASE}/5968/5968853.png`} alt="" className="w-8 h-8 opacity-60" />
                  </div>
                  {file ? (
                    <>
                      <p className="text-base font-bold text-[#10367D] mb-1">📄 {file.name}</p>
                      <p className="text-xs text-[#9CA3AF]">{(file.size / 1024).toFixed(1)} KB · Click to change</p>
                    </>
                  ) : (
                    <>
                      <p className="text-base font-semibold text-[#111827] mb-1">Drop your Excel file here</p>
                      <p className="text-xs text-[#9CA3AF] mb-4">Supports .xlsx and .xls formats</p>
                      <span className="text-xs text-[#10367D] font-semibold border border-[#10367D]/20 px-3 py-1.5 rounded-lg bg-[#EEF2FF]">
                        Browse File
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Column Requirements */}
              <div className="card-clean bg-[#FAFBFE] py-4">
                <p className="text-xs font-semibold text-[#6B7280] uppercase tracking-wider mb-3">Expected Excel Columns (auto-detected)</p>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { col: 'Team Name',         req: true,  hint: 'e.g., "FusionNova"' },
                    { col: 'Candidate Role',    req: true,  hint: '"Team Leader" / "Team Member"' },
                    { col: "Candidate's Name",  req: true,  hint: 'Used for leader detection' },
                    { col: 'Organisation',      req: false, hint: 'Used as Project Name fallback' },
                  ].map(c => (
                    <div key={c.col} className="flex items-start gap-2.5 p-3 rounded-xl bg-white border border-[#EBEBEB]">
                      <div className={`w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 ${c.req ? 'bg-[#10367D]' : 'bg-[#A5CE00]/20'}`}>
                        <span className={`text-[9px] font-bold ${c.req ? 'text-white' : 'text-[#10367D]'}`}>{c.req ? 'R' : 'O'}</span>
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-[#111827]">{c.col}</p>
                        <p className="text-[10px] text-[#9CA3AF]">{c.hint}</p>
                      </div>
                    </div>
                  ))}
                </div>
                <p className="text-[10px] text-[#9CA3AF] mt-3 leading-relaxed">
                  R = Required · O = Optional · Leader name &amp; total member count are auto-extracted from the multi-row format.
                </p>
              </div>

              {/* Upload button */}
              {file && (
                <Button
                  onClick={handleUpload}
                  disabled={uploading}
                  className="w-full bg-[#10367D] hover:bg-[#0d2d6b] text-white rounded-xl h-12 text-sm font-semibold shadow-md shadow-[#10367D]/20 disabled:opacity-50"
                >
                  {uploading ? (
                    <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin mr-2" />Importing...</>
                  ) : (
                    <><img src={`${ICON_BASE}/5968/5968853.png`} alt="" className="w-4 h-4 brightness-0 invert mr-2" />Import Teams from Excel</>
                  )}
                </Button>
              )}

              {/* Import Result */}
              {importResult && (
                <div className="card-clean border-[#A5CE00]/30 bg-[#f0f7d4]/20 animate-page-in">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#A5CE00]/15 flex items-center justify-center flex-shrink-0">
                      <img src={`${ICON_BASE}/5610/5610944.png`} alt="" className="w-5 h-5 opacity-70" />
                    </div>
                    <div className="flex-1">
                      <p className="text-sm font-bold text-[#111827] mb-3">Import Complete!</p>
                      <div className="grid grid-cols-3 gap-2">
                        {[
                          { label: 'In File',  value: importResult.total_in_file, color: 'text-[#10367D]' },
                          { label: 'Created',  value: importResult.created,        color: 'text-emerald-600' },
                          { label: 'Skipped',  value: importResult.skipped,        color: 'text-amber-600' },
                        ].map(s => (
                          <div key={s.label} className="text-center p-2 rounded-lg bg-white border border-[#EBEBEB]">
                            <p className={`text-xl font-bold font-mono ${s.color}`}>{s.value}</p>
                            <p className="text-[9px] text-[#9CA3AF] uppercase tracking-wider">{s.label}</p>
                          </div>
                        ))}
                      </div>
                      <p className="text-[10px] text-[#6B7280] mt-3">
                        Team Name, Leader Name and Total Members were extracted from the multi-row format.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Right Panel: Preview + Illustration */}
            <div className="lg:col-span-2 space-y-5">
              <div className="card-clean flex items-center justify-center py-8">
                <ImportIllustration />
              </div>

              {preview.length > 0 && (
                <div className="card-clean p-0 overflow-hidden">
                  <div className="px-4 py-3 border-b border-[#EBEBEB] bg-[#FAFBFE]">
                    <p className="text-xs font-semibold text-[#111827]">
                      File Preview <span className="text-[#9CA3AF] font-normal">(first {preview.length} rows)</span>
                    </p>
                  </div>
                  <div className="overflow-x-auto max-h-[260px] overflow-y-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-[#FAFBFE] sticky top-0">
                        <tr>
                          {Object.keys(preview[0]).slice(0, 4).map(k => (
                            <th key={k} className="px-3 py-2 text-left font-semibold text-[#9CA3AF] uppercase tracking-wider text-[10px]">{k}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F5F6FA]">
                        {preview.map((row, i) => (
                          <tr key={i} className="hover:bg-[#FAFBFE]">
                            {Object.values(row).slice(0, 4).map((val, j) => (
                              <td key={j} className="px-3 py-2 text-[#374151] truncate max-w-[140px]">{String(val)}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ══ ATTENDANCE TAB ══ */}
        {activeTab === 'attendance' && (
          <div className="space-y-5">
            {/* Stats row */}
            {!attendanceLoading && attendance.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {[
                  { label: 'Total Records', value: attendance.length, icon: `${ICON_BASE}/2666/2666469.png`, bg: 'bg-[#EEF2FF]' },
                  { label: 'Present',       value: presentCount,       icon: `${ICON_BASE}/5610/5610944.png`, bg: 'bg-emerald-50',  text: 'text-emerald-600' },
                  { label: 'Absent',        value: absentCount,        icon: `${ICON_BASE}/9068/9068642.png`, bg: 'bg-red-50',      text: 'text-red-500' },
                  { label: 'GitHub Done',   value: githubCount,        icon: null,                            bg: 'bg-indigo-50',   text: 'text-indigo-600', isGithub: true },
                ].map(s => (
                  <div key={s.label} className="card-clean flex items-center gap-3">
                    <div className={`w-10 h-10 rounded-xl ${s.bg} flex items-center justify-center flex-shrink-0`}>
                      {s.isGithub
                        ? <Github className="w-5 h-5 text-indigo-500" strokeWidth={2} />
                        : <img src={s.icon} alt="" className="w-5 h-5 opacity-60" />
                      }
                    </div>
                    <div>
                      <p className={`text-2xl font-bold font-mono ${s.text || 'text-[#111827]'}`}>{s.value}</p>
                      <p className="text-[10px] text-[#9CA3AF] uppercase tracking-wider">{s.label}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Records table */}
            <div className="card-clean p-0 overflow-hidden">
              {/* Table header */}
              <div className="px-5 py-4 border-b border-[#EBEBEB] bg-[#FAFBFE] flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-[#111827]">All Attendance Records</h3>
                  <p className="text-[11px] text-[#9CA3AF] mt-0.5">
                    Team name · Leader · Members · Marked by assistant with timestamp
                  </p>
                </div>
                <button
                  onClick={fetchAttendance}
                  className="text-[11px] text-[#10367D] hover:underline font-semibold"
                >
                  Refresh ↻
                </button>
              </div>

              {/* Column labels (md+) */}
              {attendance.length > 0 && (
                <div className="hidden md:grid grid-cols-[1fr_110px_80px] px-6 py-2 bg-[#FAFBFE] border-b border-[#F0F1F5]">
                  <span className="text-[10px] font-semibold text-[#9CA3AF] uppercase tracking-wider">Team / Leader / Members</span>
                  <span className="text-[10px] font-semibold text-[#9CA3AF] uppercase tracking-wider">Status</span>
                  <span className="text-[10px] font-semibold text-[#9CA3AF] uppercase tracking-wider">Marked At</span>
                </div>
              )}

              {attendanceLoading ? (
                <div className="p-6 space-y-3">
                  {[1, 2, 3, 4].map(i => (
                    <div key={i} className="flex items-center gap-3 animate-pulse">
                      <div className="flex-1 space-y-1.5">
                        <div className="h-3 skeleton rounded w-1/3" />
                        <div className="h-2 skeleton rounded w-1/4" />
                      </div>
                      <div className="h-5 skeleton rounded-full w-16" />
                    </div>
                  ))}
                </div>
              ) : attendance.length === 0 ? (
                <div className="flex flex-col items-center py-16 px-4">
                  <svg viewBox="0 0 160 140" fill="none" className="w-24 h-24 mb-4">
                    <circle cx="80" cy="70" r="60" fill="#10367D" opacity="0.03" />
                    <rect x="45" y="40" width="70" height="60" rx="8" fill="#10367D" opacity="0.06" />
                    <circle cx="80" cy="55" r="8" fill="#A5CE00" opacity="0.2" />
                    <rect x="55" y="75" width="50" height="5" rx="2.5" fill="#10367D" opacity="0.1" />
                    <rect x="60" y="85" width="40" height="5" rx="2.5" fill="#10367D" opacity="0.07" />
                  </svg>
                  <p className="text-[#6B7280] text-sm font-medium">No attendance records yet</p>
                  <p className="text-[#9CA3AF] text-xs mt-1">Assistants need to mark attendance on their dashboard</p>
                </div>
              ) : (
                attendance.map(record => <AttendanceRow key={record.id} record={record} />)
              )}
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
