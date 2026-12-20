import { useEffect, useState, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import JudgeLayout from '@/components/JudgeLayout';
import { useAuth, api } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { CheckCircle2, ArrowRight } from 'lucide-react';

const ICON_BASE = 'https://cdn-icons-png.flaticon.com/128';

const DOMAIN_SEQUENCE = [
  { label: 'HealthTech', minPs: 1, maxPs: 2 },
  { label: 'EdTech', minPs: 3, maxPs: 4 },
  { label: 'GreenTech', minPs: 5, maxPs: 6 },
  { label: 'SafetyTech', minPs: 7, maxPs: 8 },
  { label: 'DefenceTech', minPs: 9, maxPs: 10 },
  { label: 'CyberTech', minPs: 11, maxPs: 12 },
  { label: 'AITech', minPs: 13, maxPs: 14 },
  { label: 'FinTech', minPs: 15, maxPs: 16 },
];

const getDomainByPsNo = (psNo) => {
  if (psNo === null || psNo === undefined) return null;
  const parsed = Number(psNo);
  if (!Number.isFinite(parsed)) return null;
  return DOMAIN_SEQUENCE.find((domain) => parsed >= domain.minPs && parsed <= domain.maxPs) || null;
};

/* Inline SVG illustration for the judge welcome section */
const JudgeWelcomeIllustration = () => (
  <svg viewBox="0 0 280 200" fill="none" className="w-full max-w-[280px]">
    {/* Clipboard */}
    <g transform="translate(90, 15)">
      <ellipse cx="50" cy="170" rx="55" ry="8" fill="#10367D" opacity="0.06" />
      <rect x="20" y="30" width="60" height="130" rx="6" fill="#10367D" opacity="0.08" />
      <rect x="20" y="30" width="60" height="130" rx="6" stroke="#10367D" strokeWidth="2" opacity="0.15" fill="none" />
      <rect x="35" y="22" width="30" height="12" rx="4" fill="#10367D" opacity="0.2" />
      <rect x="30" y="55" width="40" height="3" rx="1.5" fill="#10367D" opacity="0.12" />
      <rect x="30" y="65" width="35" height="3" rx="1.5" fill="#10367D" opacity="0.08" />
      <rect x="30" y="80" width="40" height="3" rx="1.5" fill="#10367D" opacity="0.12" />
      <rect x="30" y="90" width="25" height="3" rx="1.5" fill="#10367D" opacity="0.08" />
      <rect x="30" y="105" width="40" height="3" rx="1.5" fill="#10367D" opacity="0.12" />
      <rect x="30" y="115" width="30" height="3" rx="1.5" fill="#10367D" opacity="0.08" />
      {/* Checkmarks */}
      <path d="M32 55 L36 59 L44 51" stroke="#A5CE00" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" opacity="0.7" />
      <path d="M32 80 L36 84 L44 76" stroke="#A5CE00" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" opacity="0.7" />
      <path d="M32 105 L36 109 L44 101" stroke="#A5CE00" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" opacity="0.5" />
      {/* Pen */}
      <g transform="translate(58, 40) rotate(20)">
        <rect x="0" y="0" width="6" height="50" rx="2" fill="#10367D" />
        <rect x="1" y="5" width="4" height="12" rx="1" fill="#A5CE00" opacity="0.8" />
        <path d="M0 50 L3 58 L6 50 Z" fill="#10367D" opacity="0.8" />
      </g>
    </g>
    {/* Stars */}
    <circle cx="50" cy="40" r="3" fill="#A5CE00" opacity="0.6" />
    <circle cx="240" cy="35" r="2.5" fill="#10367D" opacity="0.3" />
    <circle cx="210" cy="80" r="2" fill="#A5CE00" opacity="0.5" />
    <circle cx="60" cy="100" r="1.5" fill="#10367D" opacity="0.4" />
    <circle cx="250" cy="120" r="3" fill="#A5CE00" opacity="0.3" />
    {/* Sparkles */}
    <path d="M55 65 L58 60 L61 65 L58 70 Z" fill="#A5CE00" opacity="0.5" />
    <path d="M230 55 L232 51 L234 55 L232 59 Z" fill="#10367D" opacity="0.3" />
  </svg>
);

const getGreeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
};

const EmptyTeams = () => (
  <div className="flex flex-col items-center justify-center py-20 px-4">
    <svg viewBox="0 0 180 180" fill="none" className="w-28 h-28 mb-5">
      <circle cx="90" cy="90" r="80" fill="#10367D" opacity="0.03" />
      <rect x="50" y="65" width="80" height="55" rx="8" fill="#10367D" opacity="0.06" />
      <rect x="60" y="78" width="30" height="3" rx="1.5" fill="#10367D" opacity="0.12" />
      <rect x="60" y="86" width="50" height="3" rx="1.5" fill="#10367D" opacity="0.08" />
      <rect x="60" y="94" width="20" height="3" rx="1.5" fill="#A5CE00" opacity="0.2" />
      <circle cx="120" cy="55" r="4" fill="#A5CE00" opacity="0.3" />
      <circle cx="45" cy="100" r="3" fill="#10367D" opacity="0.15" />
    </svg>
    <p className="text-[#6B7280] text-sm font-medium">No teams assigned yet</p>
    <p className="text-[#9CA3AF] text-xs mt-1">Contact your admin to get started</p>
  </div>
);

export default function JudgeDashboard() {
  const [teams, setTeams] = useState([]);
  const [progress, setProgress] = useState({});
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const { user } = useAuth();

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = useCallback(async () => {
    try {
      const [teamsRes, progressRes] = await Promise.all([
        api.get('/judge/teams'),
        api.get('/judge/progress'),
      ]);
      setTeams(teamsRes.data);
      setProgress(progressRes.data);
    } catch (error) {
      toast.error('Failed to fetch teams');
    } finally {
      setLoading(false);
    }
  }, []);

  const handleScoreTeam = (teamId) => {
    navigate(`/judge/team/${teamId}`);
  };

  const completedCount = useMemo(() => Object.values(progress).filter((p) => p.completed).length, [progress]);
  const pendingCount = useMemo(() => teams.length - completedCount, [teams.length, completedCount]);
  const overallProgress = useMemo(() => teams.length > 0 ? Math.round((completedCount / teams.length) * 100) : 0, [teams.length, completedCount]);

  return (
    <JudgeLayout>
      <div data-testid="judge-dashboard" className="page-container overflow-x-hidden w-full max-w-full">
        {/* Welcome Section */}
        <div className="card-clean mb-5 sm:mb-8 relative overflow-hidden">
          <div className="absolute inset-0 dot-pattern" />
          <div className="relative flex flex-col md:flex-row items-center gap-4 sm:gap-6">
            <div className="flex-1">
              <p className="text-sm font-medium text-[#A5CE00] mb-1">{getGreeting()}</p>
              <h2 className="text-xl sm:text-2xl md:text-3xl font-bold text-[#111827] mb-2 font-heading leading-tight">
                Welcome back, <span className="text-[#10367D]">{user?.username || 'Judge'}</span>{' '}
                <span className="inline-block align-middle text-xl sm:text-2xl">👋</span>
              </h2>
              <p className="text-[#6B7280] text-xs sm:text-sm max-w-md">
                Score teams based on the defined criteria. Review your assigned teams and track your scoring progress below.
              </p>
            </div>
            <div className="hidden md:block animate-float">
              <JudgeWelcomeIllustration />
            </div>
          </div>
        </div>

        {/* Progress Stats */}
        <div className="grid grid-cols-3 gap-1.5 sm:gap-4 mb-5 sm:mb-8">
          <div className="card-clean flex flex-col items-center text-center sm:flex-row sm:text-left gap-1.5 sm:gap-4">
            <div className="w-8 h-8 sm:w-11 sm:h-11 rounded-lg sm:rounded-xl bg-[#EEF2FF] flex items-center justify-center flex-shrink-0">
              <img src={`${ICON_BASE}/681/681494.png`} alt="" className="w-3.5 h-3.5 sm:w-5 sm:h-5 opacity-60" />
            </div>
            <div className="min-w-0">
              <p className="text-lg sm:text-2xl font-bold text-[#111827] font-mono leading-none">{teams.length}</p>
              <p className="text-[8px] sm:text-[10px] text-[#9CA3AF] uppercase tracking-wider font-semibold mt-0.5">Assigned</p>
            </div>
          </div>

          <div className="card-clean flex flex-col items-center text-center sm:flex-row sm:text-left gap-1.5 sm:gap-4">
            <div className="w-8 h-8 sm:w-11 sm:h-11 rounded-lg sm:rounded-xl bg-[#F0FDF4] flex items-center justify-center flex-shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5 sm:w-5 sm:h-5 text-[#A5CE00]" strokeWidth={1.5} />
            </div>
            <div className="min-w-0">
              <p className="text-lg sm:text-2xl font-bold text-[#111827] font-mono leading-none">{completedCount}</p>
              <p className="text-[8px] sm:text-[10px] text-[#9CA3AF] uppercase tracking-wider font-semibold mt-0.5">Complete</p>
            </div>
          </div>

          <div className="card-clean flex flex-col items-center text-center sm:flex-row sm:text-left gap-1.5 sm:gap-4">
            <div className="w-8 h-8 sm:w-11 sm:h-11 rounded-lg sm:rounded-xl bg-[#FFF7ED] flex items-center justify-center flex-shrink-0">
              <img src={`${ICON_BASE}/9187/9187604.png`} alt="" className="w-3.5 h-3.5 sm:w-5 sm:h-5 opacity-60" />
            </div>
            <div className="min-w-0">
              <p className="text-lg sm:text-2xl font-bold text-[#111827] font-mono leading-none">{pendingCount}</p>
              <p className="text-[8px] sm:text-[10px] text-[#9CA3AF] uppercase tracking-wider font-semibold mt-0.5">Pending</p>
            </div>
          </div>
        </div>

        {/* Overall Progress Bar */}
        {teams.length > 0 && (
          <div className="card-clean mb-5 sm:mb-8">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-[#4B5563]">Overall Progress</span>
              <span className="text-xs font-mono font-bold text-[#10367D]">{overallProgress}%</span>
            </div>
            <div className="w-full max-w-full h-2 bg-[#F5F6FA] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#10367D] rounded-full transition-all duration-500"
                style={{ width: `${overallProgress}%` }}
              />
            </div>
          </div>
        )}

        {/* Teams Grid */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="card-clean animate-pulse">
                <div className="h-4 skeleton rounded w-2/3 mb-3" />
                <div className="h-3 skeleton rounded w-1/2 mb-6" />
                <div className="h-2 skeleton rounded w-full mb-4" />
                <div className="h-9 skeleton rounded-xl w-full" />
              </div>
            ))}
          </div>
        ) : teams.length === 0 ? (
          <div className="card-clean">
            <EmptyTeams />
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
            {teams.map((team) => {
              const teamProgress = progress[team.id] || { scored: 0, total: 0, completed: false };

              return (
                <div
                  key={team.id}
                  data-testid={`team-card-${team.id}`}
                  className={`card-hover group relative ${
                    teamProgress.completed
                      ? 'shadow-md shadow-[#A5CE00]/[0.08] border-[#A5CE00]/20'
                      : ''
                  }`}
                >

                  {/* Status Badge */}
                  {teamProgress.completed && (
                    <div className="absolute top-3 right-3">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#A5CE00]/10 text-[#6B8A00] text-[10px] font-semibold">
                        <CheckCircle2 className="w-3 h-3" strokeWidth={2} />
                        Done
                      </span>
                    </div>
                  )}

                  <div className="mb-4">
                    <h3 className="text-base font-bold text-[#111827] mb-0.5 pr-16">{team.team_name}</h3>
                    <div className="mt-2 space-y-1.5">
                      <p className="text-xs text-[#6B7280]">
                        Leader: <span className="font-semibold text-[#111827]">{team.leader_name || 'NA'}</span>
                      </p>
                      <p className="text-xs text-[#6B7280]">
                        PS No: <span className="font-semibold text-[#111827]">{team.ps_no ?? 'NA'}</span>
                      </p>
                      <p className="text-xs text-[#6B7280]">
                        PS Domain: <span className="font-semibold text-[#111827]">{getDomainByPsNo(team.ps_no)?.label || 'NA'}</span>
                      </p>
                    </div>
                  </div>

                  <Button
                    data-testid={`score-team-${team.id}`}
                    onClick={() => handleScoreTeam(team.id)}
                    className={`w-full rounded-xl text-xs font-semibold py-3 ${
                      teamProgress.completed
                        ? 'bg-white border border-[#EBEBEB] text-[#4B5563] hover:bg-[#F5F6FA] hover:border-[#10367D]/20'
                        : 'bg-[#10367D] hover:bg-[#0d2d6b] text-white'
                    }`}
                  >
                    {teamProgress.completed ? 'Review Scores' : 'Start Scoring'}
                    <ArrowRight className="w-3.5 h-3.5 ml-1.5 group-hover:translate-x-0.5 transition-transform" strokeWidth={1.5} />
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </JudgeLayout>
  );
}