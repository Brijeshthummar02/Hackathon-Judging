import { useEffect, useState, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import AdminLayout from '@/components/AdminLayout';
import { api } from '@/context/AuthContext';
import { useAuth } from '@/context/AuthContext';
import { invalidateCache } from '@/hooks/useQuery';
import { useRealtimeResults } from '@/hooks/useRealtimeResults';
import { ArrowRight, CheckCircle2, Save, X, ChevronDown, Wifi, WifiOff, FileDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { toast } from 'sonner';

const ICON_BASE = 'https://cdn-icons-png.flaticon.com/128';

/* Inline SVG illustration for the welcome section */
const WelcomeIllustration = () => (
  <svg viewBox="0 0 280 200" fill="none" className="w-full max-w-[280px]">
    {/* Rocket */}
    <g transform="translate(100, 20)">
      <ellipse cx="40" cy="160" rx="50" ry="8" fill="#10367D" opacity="0.06" />
      <path d="M40 130 L40 60 Q40 20, 60 40 Q80 60, 60 90 L60 130 Z" fill="#10367D" opacity="0.1" />
      <rect x="32" y="60" width="16" height="70" rx="4" fill="#10367D" />
      <rect x="36" y="70" width="8" height="20" rx="2" fill="#A5CE00" />
      <path d="M25 130 L32 100 L32 130 Z" fill="#10367D" opacity="0.7" />
      <path d="M55 130 L48 100 L48 130 Z" fill="#10367D" opacity="0.7" />
      <circle cx="40" cy="55" r="6" fill="#A5CE00" />
      <path d="M30 135 Q40 155, 50 135" stroke="#A5CE00" strokeWidth="3" fill="none" strokeLinecap="round" />
      <circle cx="35" cy="145" r="3" fill="#A5CE00" opacity="0.4" />
      <circle cx="45" cy="150" r="2" fill="#A5CE00" opacity="0.3" />
    </g>
    {/* Stars */}
    <circle cx="50" cy="40" r="3" fill="#A5CE00" opacity="0.6" />
    <circle cx="230" cy="30" r="2.5" fill="#10367D" opacity="0.3" />
    <circle cx="200" cy="70" r="2" fill="#A5CE00" opacity="0.5" />
    <circle cx="70" cy="90" r="1.5" fill="#10367D" opacity="0.4" />
    <circle cx="250" cy="110" r="3" fill="#A5CE00" opacity="0.3" />
    {/* Sparkles */}
    <path d="M60 60 L63 55 L66 60 L63 65 Z" fill="#A5CE00" opacity="0.5" />
    <path d="M220 50 L222 46 L224 50 L222 54 Z" fill="#10367D" opacity="0.3" />
  </svg>
);

export default function AdminDashboard() {
  const { user } = useAuth();
  const [stats, setStats] = useState({ judges: 0, teams: 0, criteria: 0, totalScores: 0 });
  const [loading, setLoading] = useState(true);
  const [judges, setJudges] = useState([]);
  const [teams, setTeams] = useState([]);
  const [assignments, setAssignments] = useState({});
  const [results, setResults] = useState([]);

  // Inline assign state
  const [assigningJudge, setAssigningJudge] = useState(null);
  const [assignSelectedTeams, setAssignSelectedTeams] = useState([]);
  const [assignSaving, setAssignSaving] = useState(false);
  const [exportingAssignmentsPdf, setExportingAssignmentsPdf] = useState(false);

  const fetchAll = useCallback(async () => {
    try {
      const [judgesRes, teamsRes, criteriaRes, assignmentsRes] = await Promise.all([
        api.get('/admin/judges'),
        api.get('/admin/teams'),
        api.get('/admin/criteria'),
        api.get('/admin/assignments'),
      ]);
      setJudges(judgesRes.data);
      setTeams(teamsRes.data);
      setAssignments(assignmentsRes.data);
      setStats({
        judges: judgesRes.data.length,
        teams: teamsRes.data.length,
        criteria: criteriaRes.data.length,
        totalScores: 0,
      });
    } catch (error) {
      console.error('Failed to fetch stats:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  // Realtime results via WebSocket (replaces 10s polling)
  const { results: resultsData, loading: resultsLoading, connected: wsConnected } = useRealtimeResults({
    onUpdate: (data) => {
      setResults(data);
      let totalSubmissions = 0;
      data.forEach((r) => {
        totalSubmissions += Object.keys(r.judge_scores).length;
      });
      setStats((prev) => ({ ...prev, totalScores: totalSubmissions }));
    },
  });

  // Sync results from hook
  useEffect(() => {
    if (resultsData) {
      setResults(resultsData);
    }
  }, [resultsData]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const handleOpenAssign = (judge) => {
    setAssigningJudge(judge);
    setAssignSelectedTeams(assignments[judge.id] || []);
  };

  const handleToggleTeam = (teamId) => {
    setAssignSelectedTeams((prev) =>
      prev.includes(teamId) ? prev.filter((id) => id !== teamId) : [...prev, teamId]
    );
  };

  const handleSaveAssign = async () => {
    if (!assigningJudge) return;
    setAssignSaving(true);
    try {
      await api.post('/admin/assignments', {
        judge_id: assigningJudge.id,
        team_ids: assignSelectedTeams,
      });
      toast.success(`Assigned ${assignSelectedTeams.length} teams to ${assigningJudge.username}`);
      setAssigningJudge(null);
      invalidateCache('/admin/assignments', '/admin/results');
      fetchAll();
    } catch (error) {
      toast.error('Failed to save assignments');
    } finally {
      setAssignSaving(false);
    }
  };

  const handleExportAssignmentsPDF = async () => {
    setExportingAssignmentsPdf(true);
    try {
      const response = await api.get('/admin/assignments/pdf', { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', 'judge_team_assignments.pdf');
      document.body.appendChild(link);
      link.click();
      link.remove();
      toast.success('Assignments PDF exported successfully');
    } catch (error) {
      toast.error('Failed to export assignments PDF');
    } finally {
      setExportingAssignmentsPdf(false);
    }
  };

  const statCards = [
    { label: 'Total Judges', value: stats.judges, icon: `${ICON_BASE}/3176/3176366.png`, bgColor: 'bg-[#EEF2FF]', href: '/admin/judges' },
    { label: 'Total Teams', value: stats.teams, icon: `${ICON_BASE}/1534/1534938.png`, bgColor: 'bg-[#f0f7d4]', href: '/admin/teams' },
    { label: 'Criteria', value: stats.criteria, icon: `${ICON_BASE}/2541/2541988.png`, bgColor: 'bg-[#EEF2FF]', href: '/admin/criteria' },
    { label: 'Submissions', value: stats.totalScores, icon: `${ICON_BASE}/2583/2583344.png`, bgColor: 'bg-[#f0f7d4]', href: '/admin/results' },
  ];


  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  };

  return (
    <AdminLayout>
      <div data-testid="admin-dashboard" className="page-container">
        {/* Welcome Section */}
        <div className="card-clean mb-6 sm:mb-8 relative overflow-hidden">
          <div className="absolute inset-0 dot-pattern" />
          <div className="relative flex flex-col md:flex-row items-center gap-4 sm:gap-6">
            <div className="flex-1">
              <p className="text-sm font-medium text-[#A5CE00] mb-1">{getGreeting()}</p>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#111827] mb-2 font-heading">
                Welcome back, <span className="text-[#10367D]">{user?.username}</span> 👋
              </h2>
              <p className="text-[#6B7280] text-xs sm:text-sm max-w-md">
                Here's what's happening with your hackathon. Manage teams, judges, and track scoring progress all from one place.
              </p>
            </div>
            <div className="hidden md:block animate-float">
              <WelcomeIllustration />
            </div>
          </div>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6 sm:mb-8">
          {statCards.map((stat, index) => (
            <Link
              key={index}
              to={stat.href}
              data-testid={`stat-card-${stat.label.toLowerCase().replace(/\s+/g, '-')}`}
              className="stat-card group cursor-pointer hover:-translate-y-1"
              style={{ animationDelay: `${index * 0.05}s` }}
            >
              <div className="absolute top-0 right-0 w-12 sm:w-16 h-12 sm:h-16 bg-gradient-to-bl from-[#10367D]/[0.03] to-transparent rounded-bl-3xl" />
              <div className={`w-8 h-8 sm:w-10 sm:h-10 rounded-xl ${stat.bgColor} flex items-center justify-center mb-3 sm:mb-4`}>
                <img src={stat.icon} alt={stat.label} className="w-4 h-4 sm:w-5 sm:h-5 opacity-70" />
              </div>
              <div className="flex items-end justify-between">
                <div>
                  <p className="text-2xl sm:text-3xl font-bold text-[#111827] font-mono tracking-tight">
                    {loading ? <span className="inline-block w-8 sm:w-10 h-6 sm:h-8 skeleton rounded" /> : stat.value}
                  </p>
                  <p className="text-[9px] sm:text-[11px] text-[#9CA3AF] mt-1 uppercase tracking-wider font-semibold">
                    {stat.label}
                  </p>
                </div>
                <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#D1D5DB] group-hover:text-[#10367D] group-hover:translate-x-0.5 transition-all" />
              </div>
            </Link>
          ))}
        </div>

        {/* Judges + Assign Teams Section */}
        {judges.length > 0 && (
          <div className="card-clean mb-6 sm:mb-8 p-0 overflow-hidden">
            <div className="px-5 sm:px-7 py-5 border-b border-[#EBEBEB] bg-[#FAFBFE] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-[#111827] font-heading">Judges & Team Assignments</h3>
                <p className="text-xs text-[#9CA3AF] mt-0.5">Click "Assign" to map teams to each judge</p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  onClick={handleExportAssignmentsPDF}
                  disabled={exportingAssignmentsPdf}
                  variant="outline"
                  className="rounded-xl border-[#EBEBEB] hover:border-[#10367D]/20 hover:bg-[#EEF2FF] text-xs"
                >
                  <FileDown className="w-3.5 h-3.5 mr-1.5" strokeWidth={1.5} />
                  {exportingAssignmentsPdf ? 'Exporting...' : 'Export PDF'}
                </Button>
                <Link to="/admin/assignments" className="text-xs text-[#10367D] hover:underline font-semibold">
                  Full assignments view →
                </Link>
              </div>
            </div>
            <div className="divide-y divide-[#F5F6FA]">
              {judges.map((judge) => {
                const judgeTeamIds = assignments[judge.id] || [];
                const isAssigning = assigningJudge?.id === judge.id;
                return (
                  <div key={judge.id}>
                    <div className="px-5 sm:px-7 py-4 sm:py-5 flex items-center gap-4">
                      <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#10367D] to-[#1a4a9e] flex items-center justify-center flex-shrink-0">
                        <span className="text-sm font-bold text-white">{judge.username?.charAt(0).toUpperCase()}</span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm sm:text-base font-semibold text-[#111827] truncate">{judge.username}</p>
                        <p className="text-[11px] text-[#9CA3AF]">{judgeTeamIds.length} team{judgeTeamIds.length !== 1 ? 's' : ''} assigned</p>
                      </div>
                      {/* Assigned team pills */}
                      <div className="hidden sm:flex items-center gap-1.5 flex-wrap max-w-[300px]">
                        {judgeTeamIds.slice(0, 3).map((tid) => {
                          const t = teams.find((tm) => tm.id === tid);
                          return t ? (
                            <span key={tid} className="px-2.5 py-1 rounded-full bg-[#f0f7d4] text-[11px] font-medium text-[#4B5563] truncate max-w-[120px]">
                              {t.team_name}
                            </span>
                          ) : null;
                        })}
                        {judgeTeamIds.length > 3 && (
                          <span className="px-2 py-0.5 rounded-full bg-[#F5F6FA] text-[10px] font-medium text-[#9CA3AF]">
                            +{judgeTeamIds.length - 3}
                          </span>
                        )}
                      </div>
                      <Button
                        size="sm"
                        onClick={() => isAssigning ? setAssigningJudge(null) : handleOpenAssign(judge)}
                        className={`rounded-xl text-xs font-semibold h-9 px-4 ${isAssigning
                            ? 'bg-[#F5F6FA] text-[#6B7280] hover:bg-[#EBEBEB]'
                            : 'bg-[#10367D] hover:bg-[#0d2d6b] text-white'
                          }`}
                      >
                        {isAssigning ? <><X className="w-3 h-3 mr-1" />Close</> : 'Assign'}
                        {!isAssigning && <ChevronDown className="w-3 h-3 ml-1" />}
                      </Button>
                    </div>
                    {/* Inline team picker */}
                    {isAssigning && (
                      <div className="px-4 sm:px-6 pb-4 animate-page-in">
                        <div className="ml-0 sm:ml-12 p-3 sm:p-4 rounded-xl bg-[#FAFBFE] border border-[#EBEBEB]">
                          <div className="flex items-center justify-between mb-3">
                            <p className="text-[11px] font-semibold text-[#6B7280] uppercase tracking-wider">Select Teams</p>
                            <Button
                              size="sm"
                              onClick={handleSaveAssign}
                              disabled={assignSaving}
                              className="bg-[#A5CE00] hover:bg-[#B6E000] text-[#10367D] rounded-xl text-[11px] font-bold h-7 px-3"
                            >
                              <Save className="w-3 h-3 mr-1" strokeWidth={2} />
                              {assignSaving ? 'Saving...' : 'Save'}
                            </Button>
                          </div>
                          {teams.length === 0 ? (
                            <p className="text-xs text-[#9CA3AF]">No teams created yet.</p>
                          ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-[200px] overflow-y-auto">
                              {teams.map((team) => {
                                const isChecked = assignSelectedTeams.includes(team.id);
                                return (
                                  <div
                                    key={team.id}
                                    className={`flex items-center gap-2.5 p-2.5 rounded-lg cursor-pointer transition-all ${isChecked ? 'bg-[#f0f7d4]/60 border border-[#A5CE00]/20' : 'hover:bg-white border border-transparent'
                                      }`}
                                    onClick={() => handleToggleTeam(team.id)}
                                  >
                                    <Checkbox
                                      checked={isChecked}
                                      onCheckedChange={() => handleToggleTeam(team.id)}
                                      className="data-[state=checked]:bg-[#A5CE00] data-[state=checked]:border-[#A5CE00]"
                                    />
                                    <div className="min-w-0">
                                      <p className="text-xs font-semibold text-[#111827] truncate">{team.team_name}</p>
                                      <p className="text-[10px] text-[#9CA3AF] truncate">{team.project_name}</p>
                                    </div>
                                    {isChecked && <CheckCircle2 className="w-3.5 h-3.5 text-[#A5CE00] flex-shrink-0 ml-auto" />}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Live Scores Section */}
        <div className="card-clean p-0 overflow-hidden mb-6 sm:mb-8">
          <div className="px-4 sm:px-6 py-4 border-b border-[#EBEBEB] bg-[#FAFBFE] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className={`w-2 h-2 rounded-full ${wsConnected ? 'bg-[#A5CE00] animate-pulse-soft' : 'bg-amber-400 animate-pulse'}`} />
              <h3 className="text-sm sm:text-base font-bold text-[#111827] font-heading">Live Scores</h3>
              {wsConnected ? (
                <span className="text-[10px] text-[#A5CE00] flex items-center gap-1"><Wifi className="w-3 h-3" />realtime</span>
              ) : (
                <span className="text-[10px] text-amber-500 flex items-center gap-1"><WifiOff className="w-3 h-3" />reconnecting…</span>
              )}
            </div>
            <Link to="/admin/results" className="text-[11px] text-[#10367D] hover:underline font-semibold">
              Full results →
            </Link>
          </div>
          {resultsLoading ? (
            <div className="p-4 sm:p-6 space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="flex items-center gap-3 animate-pulse">
                  <div className="w-8 h-8 skeleton rounded-lg" />
                  <div className="flex-1"><div className="h-3 skeleton rounded w-1/3 mb-1.5" /><div className="h-2 skeleton rounded w-1/5" /></div>
                  <div className="h-4 skeleton rounded w-12" />
                </div>
              ))}
            </div>
          ) : results.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm text-[#9CA3AF]">No scores submitted yet. Judges need to start scoring.</p>
            </div>
          ) : (
            <div className="divide-y divide-[#F5F6FA]">
              {results.slice(0, 10).map((result) => (
                <div key={result.team.id} className="px-4 sm:px-6 py-3 flex items-center gap-3 hover:bg-[#FAFBFE] transition-colors">
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold font-mono flex-shrink-0 ${result.rank === 1 ? 'bg-amber-100 text-amber-700' : result.rank === 2 ? 'bg-gray-100 text-gray-600' : result.rank === 3 ? 'bg-orange-100 text-orange-700' : 'bg-[#F5F6FA] text-[#9CA3AF]'
                    }`}>
                    #{result.rank}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-[#111827] truncate">{result.team.team_name}</p>
                    <p className="text-[10px] text-[#9CA3AF] truncate">{result.team.project_name}</p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-base sm:text-lg font-bold text-[#10367D] font-mono">{result.total_score.toFixed(2)}</p>
                    <p className="text-[9px] text-[#9CA3AF]">
                      {Object.keys(result.judge_scores).length} judge{Object.keys(result.judge_scores).length !== 1 ? 's' : ''}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Quick Start Guide */}
        <div className="card-clean relative overflow-hidden">
          <div className="absolute top-0 right-0 w-24 sm:w-32 h-24 sm:h-32 bg-gradient-to-bl from-[#A5CE00]/[0.04] to-transparent rounded-bl-[3rem]" />
          <div className="mb-4 sm:mb-6">
            <h3 className="text-lg sm:text-xl font-bold text-[#111827] font-heading">Quick Start Guide</h3>
            <p className="text-xs sm:text-sm text-[#9CA3AF] mt-1">Follow these steps to set up your hackathon</p>
          </div>
          <div className="squiggle-border mb-4 sm:mb-6" />
          <div className="space-y-2 sm:space-y-3">
            {[
              { step: 1, title: 'Define Judging Criteria',    desc: 'Set the standards for evaluation.',                href: '/admin/criteria',    icon: `${ICON_BASE}/2541/2541988.png` },
              { step: 2, title: 'Import Teams via Excel',     desc: 'Upload registration Excel to auto-create teams.',  href: '/admin/attendance',  icon: `${ICON_BASE}/2910/2910791.png` },
              { step: 3, title: 'Create Judge Accounts',      desc: 'Set up credentials for each judge.',               href: '/admin/judges',      icon: `${ICON_BASE}/3176/3176366.png` },
              { step: 4, title: 'Create Assistant Accounts',  desc: 'Set up assistants for attendance tracking.',       href: '/admin/assistants',  icon: `${ICON_BASE}/4436/4436481.png` },
              { step: 5, title: 'Assign Teams to Judges',     desc: 'Map which teams each judge scores.',               href: '/admin/assignments', icon: `${ICON_BASE}/9068/9068642.png` },
              { step: 6, title: 'View Results',               desc: 'See final rankings and export reports!',           href: '/admin/results',     icon: `${ICON_BASE}/2583/2583344.png` },
            ].map((action) => (
              <Link
                key={action.step}
                to={action.href}
                className="flex items-start gap-3 sm:gap-4 p-3 sm:p-4 rounded-xl hover:bg-[#F5F6FA] transition-all duration-200 group"
              >
                <div className="flex-shrink-0 w-7 h-7 sm:w-8 sm:h-8 bg-[#10367D] text-white rounded-lg flex items-center justify-center text-xs sm:text-sm font-bold shadow-sm">
                  {action.step}
                </div>
                <div className="flex-1 min-w-0">
                  <h4 className="text-xs sm:text-sm font-semibold text-[#111827] group-hover:text-[#10367D] transition-colors">
                    {action.title}
                  </h4>
                  <p className="text-[10px] sm:text-xs text-[#9CA3AF] mt-0.5 leading-relaxed">{action.desc}</p>
                </div>
                <img src={action.icon} alt="" className="w-4 h-4 sm:w-5 sm:h-5 opacity-20 group-hover:opacity-40 transition-opacity flex-shrink-0 mt-1" />
              </Link>
            ))}
          </div>
        </div>
      </div>
    </AdminLayout>
  );
}