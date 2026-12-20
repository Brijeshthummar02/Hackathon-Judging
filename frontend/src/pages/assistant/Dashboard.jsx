import { useEffect, useState, useCallback, useMemo } from 'react';
import AssistantLayout from '@/components/AssistantLayout';
import { useAuth, api } from '@/context/AuthContext';
import { toast } from 'sonner';
import { CheckCircle2, XCircle, Clock, Github } from 'lucide-react';

const ICON_BASE = 'https://cdn-icons-png.flaticon.com/128';

/* ── Inline SVG welcome illustration for assistant ── */
const AssistantIllustration = () => (
  <svg viewBox="0 0 280 200" fill="none" className="w-full max-w-[280px]">
    {/* Clipboard + checkmarks */}
    <g transform="translate(80, 15)">
      <ellipse cx="60" cy="168" rx="58" ry="8" fill="#A5CE00" opacity="0.05" />
      <rect x="20" y="25" width="80" height="130" rx="8" fill="white" stroke="#A5CE00" strokeWidth="1.5" opacity="0.4" />
      <rect x="35" y="18" width="30" height="12" rx="4" fill="#A5CE00" opacity="0.25" />
      {/* People rows */}
      {[0, 1, 2, 3].map(i => (
        <g key={i}>
          <circle cx="35" cy={52 + i * 26} r="7" fill="#10367D" opacity="0.08" />
          <circle cx="35" cy={52 + i * 26} r="5" fill="#10367D" opacity="0.06" />
          <rect x="48" y={48 + i * 26} width="38" height="4" rx="2" fill="#10367D" opacity="0.1" />
          <rect x="48" y={55 + i * 26} width="25" height="3" rx="1.5" fill="#10367D" opacity="0.07" />
          {/* Status badge */}
          <circle cx="88" cy={52 + i * 26} r="5"
            fill={i < 3 ? '#A5CE00' : '#EBEBEB'}
            opacity={i < 3 ? 0.6 : 0.4} />
          {i < 3 && (
            <path d={`M85 ${52 + i * 26} L87.5 ${54.5 + i * 26} L91 ${49 + i * 26}`}
              stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          )}
        </g>
      ))}
    </g>
    {/* Decorative dots */}
    <circle cx="55" cy="40" r="3" fill="#A5CE00" opacity="0.5" />
    <circle cx="235" cy="35" r="2.5" fill="#10367D" opacity="0.3" />
    <circle cx="215" cy="80" r="2" fill="#A5CE00" opacity="0.5" />
    <circle cx="62" cy="105" r="1.5" fill="#10367D" opacity="0.4" />
    <circle cx="248" cy="125" r="3" fill="#A5CE00" opacity="0.3" />
    <path d="M50 65 L53 60 L56 65 L53 70 Z" fill="#A5CE00" opacity="0.45" />
    <path d="M232 55 L234 51 L236 55 L234 59 Z" fill="#10367D" opacity="0.3" />
  </svg>
);

const EmptyTeams = () => (
  <div className="flex flex-col items-center justify-center py-20 px-4">
    <svg viewBox="0 0 180 180" fill="none" className="w-28 h-28 mb-5">
      <circle cx="90" cy="90" r="80" fill="#A5CE00" opacity="0.03" />
      <rect x="50" y="60" width="80" height="60" rx="8" fill="#A5CE00" opacity="0.07" />
      <circle cx="70" cy="80" r="8" fill="#10367D" opacity="0.08" />
      <rect x="82" y="76" width="36" height="4" rx="2" fill="#10367D" opacity="0.12" />
      <rect x="82" y="83" width="25" height="3" rx="1.5" fill="#10367D" opacity="0.08" />
      <rect x="82" y="97" width="30" height="4" rx="2" fill="#A5CE00" opacity="0.2" />
      <circle cx="120" cy="52" r="4" fill="#A5CE00" opacity="0.3" />
      <circle cx="45" cy="105" r="3" fill="#10367D" opacity="0.15" />
    </svg>
    <p className="text-[#6B7280] text-sm font-medium">No teams assigned yet</p>
    <p className="text-[#9CA3AF] text-xs mt-1">Contact your admin to get teams assigned</p>
  </div>
);

const getGreeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
};

export default function AssistantDashboard() {
  const [teams, setTeams] = useState([]);
  const [attendance, setAttendance] = useState({});   // { team_id: { status, updated_at } }
  const [loading, setLoading] = useState(true);
  const [marking, setMarking] = useState({});          // { team_id: true/false }
  const { user } = useAuth();

  const fetchData = useCallback(async () => {
    try {
      const [teamsRes, attRes] = await Promise.all([
        api.get('/assistant/teams'),
        api.get('/assistant/attendance'),
      ]);
      setTeams(teamsRes.data);
      // Convert attendance array to map by team_id
      const attMap = {};
      teamsRes.data.forEach(t => { attMap[t.id] = null; });
      attRes.data.forEach(a => { attMap[a.team_id] = a; });
      setAttendance(attMap);
    } catch {
      toast.error('Failed to fetch teams');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const markAttendance = useCallback(async (teamId, status) => {
    setMarking(prev => ({ ...prev, [teamId]: true }));
    try {
      const res = await api.post('/assistant/attendance', { team_id: teamId, status });
      setAttendance(prev => ({ ...prev, [teamId]: res.data }));
      toast.success(`Marked ${status} for team!`, { duration: 2000 });
    } catch {
      toast.error('Failed to mark attendance');
    } finally {
      setMarking(prev => ({ ...prev, [teamId]: false }));
    }
  }, []);

  const toggleGitHub = useCallback(async (teamId, currentValue) => {
    const newValue = !currentValue;
    setMarking(prev => ({ ...prev, [`gh_${teamId}`]: true }));
    try {
      const res = await api.patch('/assistant/attendance/github', { team_id: teamId, github_submitted: newValue });
      setAttendance(prev => ({ ...prev, [teamId]: { ...(prev[teamId] || {}), ...res.data } }));
      toast.success(newValue ? '✅ GitHub marked as Submitted!' : '↩️ GitHub marked as Pending', { duration: 2000 });
    } catch {
      toast.error('Failed to update GitHub status');
    } finally {
      setMarking(prev => ({ ...prev, [`gh_${teamId}`]: false }));
    }
  }, []);

  const presentCount = useMemo(() => Object.values(attendance).filter(a => a?.status === 'present').length, [attendance]);
  const absentCount = useMemo(() => Object.values(attendance).filter(a => a?.status === 'absent').length, [attendance]);
  const pendingCount = useMemo(() => Object.values(attendance).filter(a => a === null).length, [attendance]);
  const githubCount = useMemo(() => Object.values(attendance).filter(a => a?.github_submitted).length, [attendance]);
  const markedCount = presentCount + absentCount;
  const overallProgress = teams.length > 0 ? Math.round((markedCount / teams.length) * 100) : 0;

  return (
    <AssistantLayout>
      <div data-testid="assistant-dashboard" className="page-container overflow-x-hidden w-full max-w-full">
        
        {/* Welcome Section */}
        <div className="card-clean mb-5 sm:mb-8 relative overflow-hidden">
          <div className="absolute inset-0 dot-pattern" />
          <div className="relative flex flex-col md:flex-row items-center gap-4 sm:gap-6">
            <div className="flex-1">
              <p className="text-sm font-medium text-[#A5CE00] mb-1">{getGreeting()}</p>
              <h2 className="text-xl sm:text-2xl md:text-3xl font-bold text-[#111827] mb-2 font-heading leading-tight">
                Welcome back, <span className="text-[#10367D]">{user?.username || 'Assistant'}</span>{' '}
                <span className="inline-block align-middle text-xl sm:text-2xl">👋</span>
              </h2>
              <p className="text-[#6B7280] text-xs sm:text-sm max-w-md">
                Mark attendance for your assigned teams. Track who's present and who's absent — all changes are recorded with timestamps.
              </p>
            </div>
            <div className="hidden md:block animate-float">
              <AssistantIllustration />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-4 mb-5 sm:mb-8">
          {[
            { label: 'Assigned', value: teams.length,  icon: `${ICON_BASE}/681/681494.png`,   bg: 'bg-[#EEF2FF]' },
            { label: 'Present',  value: presentCount,  icon: `${ICON_BASE}/5610/5610944.png`, bg: 'bg-emerald-50', textColor: 'text-emerald-600' },
            { label: 'Absent',   value: absentCount,   icon: `${ICON_BASE}/9068/9068642.png`, bg: 'bg-red-50',     textColor: 'text-red-500' },
            { label: 'Pending',  value: pendingCount,  icon: `${ICON_BASE}/9187/9187604.png`, bg: 'bg-amber-50',   textColor: 'text-amber-600' },
          ].map(s => (
            <div key={s.label} className="card-clean flex flex-col items-center text-center sm:flex-row sm:text-left gap-2 sm:gap-4">
              <div className={`w-9 h-9 sm:w-11 sm:h-11 rounded-lg sm:rounded-xl ${s.bg} flex items-center justify-center flex-shrink-0`}>
                <img src={s.icon} alt="" className="w-4 h-4 sm:w-5 sm:h-5 opacity-60" />
              </div>
              <div className="min-w-0">
                <p className={`text-lg sm:text-2xl font-bold font-mono leading-none ${s.textColor || 'text-[#111827]'}`}>{s.value}</p>
                <p className="text-[8px] sm:text-[10px] text-[#9CA3AF] uppercase tracking-wider font-semibold mt-0.5">{s.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* GitHub Submissions Counter */}
        {teams.length > 0 && (
          <div className="card-clean mb-5 sm:mb-8 flex items-center gap-4 border-l-4 border-indigo-400 bg-indigo-50/40">
            <div className="w-10 h-10 rounded-xl bg-indigo-100 flex items-center justify-center flex-shrink-0">
              <Github className="w-5 h-5 text-indigo-600" strokeWidth={2} />
            </div>
            <div className="flex-1">
              <p className="text-sm font-bold text-indigo-700">GitHub Submissions</p>
              <p className="text-[11px] text-[#9CA3AF] mt-0.5">Teams that have submitted code on GitHub</p>
            </div>
            <div className="text-right">
              <p className="text-2xl font-bold font-mono text-indigo-600">{githubCount}</p>
              <p className="text-[10px] text-[#9CA3AF] uppercase tracking-wider font-semibold">of {teams.length}</p>
            </div>
          </div>
        )}

        {/* Overall Progress Bar */}
        {teams.length > 0 && (
          <div className="card-clean mb-5 sm:mb-8">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-[#4B5563]">Attendance Progress</span>
              <span className="text-xs font-mono font-bold text-[#10367D]">{overallProgress}%</span>
            </div>
            <div className="w-full h-2 bg-[#F5F6FA] rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#A5CE00] to-[#10367D] rounded-full transition-all duration-500"
                style={{ width: `${overallProgress}%` }}
              />
            </div>
            <p className="text-[10px] text-[#9CA3AF] mt-2">{markedCount} of {teams.length} teams marked</p>
          </div>
        )}

        {/* Teams Grid */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map(i => (
              <div key={i} className="card-clean animate-pulse">
                <div className="h-4 skeleton rounded w-2/3 mb-3" />
                <div className="h-3 skeleton rounded w-1/2 mb-6" />
                <div className="flex gap-2">
                  <div className="h-10 skeleton rounded-xl flex-1" />
                  <div className="h-10 skeleton rounded-xl flex-1" />
                </div>
              </div>
            ))}
          </div>
        ) : teams.length === 0 ? (
          <div className="card-clean"><EmptyTeams /></div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
            {teams.map(team => {
              const att = attendance[team.id];
              const status = att?.status || null;
              const isMarking = marking[team.id];

              const statusBorder = status === 'present'
                ? 'border-emerald-200 shadow-emerald-100'
                : status === 'absent'
                  ? 'border-red-200 shadow-red-100'
                  : '';

              return (
                <div
                  key={team.id}
                  data-testid={`team-attendance-${team.id}`}
                  className={`card-hover group relative ${statusBorder}`}
                >
                  {/* Status badge */}
                  {status && (
                    <div className="absolute top-3 right-3">
                      {status === 'present' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-semibold border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3" strokeWidth={2} />Present
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-50 text-red-600 text-[10px] font-semibold border border-red-200">
                          <XCircle className="w-3 h-3" strokeWidth={2} />Absent
                        </span>
                      )}
                    </div>
                  )}

                  {!status && (
                    <div className="absolute top-3 right-3">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-600 text-[10px] font-semibold border border-amber-200">
                        <Clock className="w-3 h-3" strokeWidth={2} />Pending
                      </span>
                    </div>
                  )}

                  {/* Team info */}
                  <div className="mb-4 pr-16">
                    <div className="flex items-center gap-2 mb-2">
                      <div className="w-8 h-8 rounded-lg bg-[#EEF2FF] flex items-center justify-center">
                        <img src={`${ICON_BASE}/681/681494.png`} alt="" className="w-4 h-4 opacity-50" />
                      </div>
                    </div>
                    <h3 className="text-base font-bold text-[#111827] mb-0.5">{team.team_name}</h3>
                    <p className="text-xs text-[#9CA3AF]">{team.project_name}</p>
                    {(team.leader_name || team.total_members > 0) && (
                      <div className="flex items-center gap-3 mt-1.5 flex-wrap">
                        {team.leader_name && (
                          <span className="text-[10px] text-[#9CA3AF]">
                            👤 <span className="text-[#6B7280] font-medium">{team.leader_name}</span>
                          </span>
                        )}
                        {team.total_members > 0 && (
                          <span className="text-[10px] text-[#9CA3AF]">
                            🧑‍🤝‍🧑 <span className="text-[#6B7280] font-medium">{team.total_members} members</span>
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Timestamp */}
                  {att && (
                    <div className="mb-3 flex items-center gap-1.5">
                      <Clock className="w-3 h-3 text-[#9CA3AF]" strokeWidth={1.5} />
                      <p className="text-[10px] text-[#9CA3AF]">
                        {new Date(att.updated_at).toLocaleString('en-IN', {
                          month: 'short', day: 'numeric',
                          hour: '2-digit', minute: '2-digit',
                        })}
                      </p>
                    </div>
                  )}

                  {/* Action Buttons */}
                  <div className="flex flex-col gap-2">
                    {/* Attendance row */}
                    <div className="flex gap-2">
                      <button
                        onClick={() => markAttendance(team.id, 'present')}
                        disabled={isMarking}
                        className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-bold transition-all duration-200 active:scale-[0.97] disabled:opacity-60 ${
                          status === 'present'
                            ? 'bg-emerald-500 text-white shadow-md shadow-emerald-200'
                            : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200'
                        }`}
                      >
                        {isMarking && status !== 'present' ? (
                          <div className="w-3 h-3 border border-emerald-600 border-t-transparent rounded-full animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={2} />
                        )}
                        Present
                      </button>
                      <button
                        onClick={() => markAttendance(team.id, 'absent')}
                        disabled={isMarking}
                        className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-bold transition-all duration-200 active:scale-[0.97] disabled:opacity-60 ${
                          status === 'absent'
                            ? 'bg-red-500 text-white shadow-md shadow-red-200'
                            : 'bg-red-50 text-red-600 hover:bg-red-100 border border-red-200'
                        }`}
                      >
                        {isMarking && status !== 'absent' ? (
                          <div className="w-3 h-3 border border-red-500 border-t-transparent rounded-full animate-spin" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5" strokeWidth={2} />
                        )}
                        Absent
                      </button>
                    </div>

                    {/* GitHub submission toggle */}
                    <button
                      onClick={() => toggleGitHub(team.id, att?.github_submitted || false)}
                      disabled={marking[`gh_${team.id}`]}
                      className={`w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-bold transition-all duration-200 active:scale-[0.97] disabled:opacity-60 ${
                        att?.github_submitted
                          ? 'bg-indigo-500 text-white shadow-md shadow-indigo-200'
                          : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200'
                      }`}
                    >
                      {marking[`gh_${team.id}`] ? (
                        <div className="w-3 h-3 border border-indigo-500 border-t-transparent rounded-full animate-spin" />
                      ) : (
                        <Github className="w-3.5 h-3.5" strokeWidth={2} />
                      )}
                      {att?.github_submitted ? 'GitHub: Submitted ✓' : 'GitHub: Not Submitted'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AssistantLayout>
  );
}
