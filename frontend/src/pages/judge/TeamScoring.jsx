import { useEffect, useState, useCallback, memo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import JudgeLayout from '@/components/JudgeLayout';
import { api } from '@/context/AuthContext';
import { invalidateCache } from '@/hooks/useQuery';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { ArrowLeft, Save, CheckCircle } from 'lucide-react';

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

export default function TeamScoring() {
  const { teamId } = useParams();
  const navigate = useNavigate();
  const [team, setTeam] = useState(null);
  const [criteria, setCriteria] = useState([]);
  const [scores, setScores] = useState({});
  const [existingScores, setExistingScores] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchData();
  }, [teamId]);

  const fetchData = async () => {
    try {
      const [teamsRes, criteriaRes, scoresRes] = await Promise.all([
        api.get('/judge/teams'),
        api.get('/judge/criteria'),
        api.get('/judge/scores'),
      ]);

      const currentTeam = teamsRes.data.find((t) => t.id === teamId);
      if (!currentTeam) {
        toast.error('Team not found or not assigned to you');
        navigate('/judge');
        return;
      }

      setTeam(currentTeam);
      setCriteria(criteriaRes.data);

      const teamScores = scoresRes.data.filter((s) => s.team_id === teamId);
      const scoresMap = {};
      teamScores.forEach((score) => {
        scoresMap[score.criterion_id] = {
          score: score.score,
          remarks: score.remarks,
        };
      });
      setExistingScores(scoresMap);
      setScores(scoresMap);
    } catch (error) {
      toast.error('Failed to fetch data');
      navigate('/judge');
    } finally {
      setLoading(false);
    }
  };

  const handleScoreChange = (criterionId, value, maxPoints) => {
    // Strict enforcement: clamp score to [0, max_points]
    const clamped = Math.min(Math.max(value[0], 0), maxPoints);
    setScores((prev) => ({
      ...prev,
      [criterionId]: {
        ...prev[criterionId],
        score: clamped,
      },
    }));
  };

  const handleRemarksChange = (criterionId, remarks) => {
    setScores((prev) => ({
      ...prev,
      [criterionId]: {
        ...prev[criterionId],
        remarks,
      },
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);

    try {
      // BATCH endpoint: single API call instead of N calls per criterion
      const scoresToSubmit = criteria
        .filter((criterion) => {
          const score = scores[criterion.id];
          return score && score.score !== undefined;
        })
        .map((criterion) => ({
          team_id: teamId,
          criterion_id: criterion.id,
          score: scores[criterion.id].score,
          remarks: scores[criterion.id].remarks || '',
        }));

      await api.post('/judge/scores/batch', { scores: scoresToSubmit });
      
      // Invalidate related caches
      invalidateCache('/judge/scores', '/judge/progress', '/admin/results');
      
      toast.success('Scores saved successfully!');
      navigate('/judge');
    } catch (error) {
      toast.error('Failed to save scores');
    } finally {
      setSaving(false);
    }
  };

  const isComplete = () => {
    return criteria.every((criterion) => {
      const score = scores[criterion.id];
      return score && score.score !== undefined;
    });
  };

  const scoredCount = criteria.filter((c) => scores[c.id] && scores[c.id].score !== undefined).length;
  const progressPercent = criteria.length > 0 ? Math.round((scoredCount / criteria.length) * 100) : 0;

  if (loading) {
    return (
      <JudgeLayout>
        <div className="page-container">
          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="card-clean animate-pulse">
                <div className="h-5 skeleton rounded w-1/3 mb-3" />
                <div className="h-3 skeleton rounded w-1/5 mb-6" />
                <div className="h-2 skeleton rounded w-full mb-4" />
                <div className="h-10 skeleton rounded-xl w-full" />
              </div>
            ))}
          </div>
        </div>
      </JudgeLayout>
    );
  }

  return (
    <JudgeLayout>
      <div data-testid="team-scoring-page" className="page-container max-w-3xl mx-auto pb-8">
        {/* Back Button */}
        <Button
          data-testid="back-button"
          onClick={() => navigate('/judge')}
          variant="ghost"
          className="mb-4 sm:mb-5 text-[#6B7280] hover:text-[#111827] hover:bg-[#F5F6FA] rounded-xl text-xs touch-target"
        >
          <ArrowLeft className="w-3.5 h-3.5 mr-1.5" strokeWidth={1.5} />
          Back to Teams
        </Button>

        {/* Team Header */}
        <div className="card-clean mb-4 sm:mb-6 shadow-md shadow-[#10367D]/[0.06]">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-[#111827] mb-0.5">{team.team_name}</h2>
              <div className="space-y-1 mt-2">
                <p className="text-xs sm:text-sm text-[#6B7280]">
                  Leader: <span className="font-semibold text-[#111827]">{team.leader_name || 'NA'}</span>
                </p>
                <p className="text-xs sm:text-sm text-[#6B7280]">
                  PS No: <span className="font-semibold text-[#111827]">{team.ps_no ?? 'NA'}</span>
                </p>
                <p className="text-xs sm:text-sm text-[#6B7280]">
                  PS Domain: <span className="font-semibold text-[#111827]">{getDomainByPsNo(team.ps_no)?.label || 'NA'}</span>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#F5F6FA]">
              <span className="text-xs font-mono font-semibold text-[#10367D]">{scoredCount}/{criteria.length}</span>
              <span className="text-[10px] text-[#9CA3AF]">scored</span>
            </div>
          </div>
          {/* Progress Bar */}
          <div className="mt-4">
            <div className="w-full h-1.5 bg-[#F5F6FA] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#10367D] rounded-full transition-all duration-500"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        </div>

        {/* Scoring Form */}
        <form onSubmit={handleSubmit}>
          <div className="space-y-4">
            {criteria.map((criterion, index) => {
              const currentScore = scores[criterion.id] || { score: 0, remarks: '' };
              const scorePercent = criterion.max_points > 0 ? ((currentScore.score || 0) / criterion.max_points) * 100 : 0;

              return (
                <div
                  key={criterion.id}
                  data-testid={`criterion-${criterion.id}`}
                  className={`card-clean transition-all duration-300 ${scorePercent > 0
                      ? 'shadow-md shadow-[#10367D]/[0.05] border-[#10367D]/[0.08]'
                      : ''
                    }`}
                >
                  <div>
                    {/* Header */}
                    <div className="flex justify-between items-start mb-5">
                      <div className="flex items-start gap-3">
                        <span className="flex-shrink-0 w-7 h-7 rounded-lg bg-[#F5F6FA] flex items-center justify-center text-[10px] font-bold text-[#9CA3AF] font-mono">
                          {index + 1}
                        </span>
                        <div>
                          <h3 className="text-base font-bold text-[#111827]">{criterion.name}</h3>
                          <p className="text-[11px] text-[#9CA3AF] mt-0.5">
                            Max {criterion.max_points} points
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-2xl font-bold text-[#10367D] font-mono leading-none">
                          {currentScore.score || 0}
                        </p>
                        <p className="text-[10px] text-[#9CA3AF] mt-0.5">
                          /{criterion.max_points} max
                        </p>
                        {(currentScore.score || 0) > criterion.max_points && (
                          <p className="text-[10px] text-red-500 font-semibold mt-0.5">Exceeds limit!</p>
                        )}
                      </div>
                    </div>

                    {/* Slider */}
                    <div className="mb-5">
                      <Slider
                        data-testid={`slider-${criterion.id}`}
                        value={[currentScore.score || 0]}
                        onValueChange={(value) => handleScoreChange(criterion.id, value, criterion.max_points)}
                        max={criterion.max_points}
                        min={0}
                        step={0.5}
                        className="w-full"
                      />
                      <div className="flex justify-between text-[10px] text-[#BEBEBE] mt-1.5 font-mono">
                        <span>0</span>
                        <span>{(criterion.max_points / 2).toFixed(0)}</span>
                        <span>{criterion.max_points}</span>
                      </div>
                    </div>

                    {/* Remarks */}
                    <div className="pt-4 border-t border-[#F5F6FA]">
                      <Label
                        htmlFor={`remarks-${criterion.id}`}
                        className="text-[11px] font-semibold text-[#9CA3AF] uppercase tracking-wider"
                      >
                        Remarks (Optional)
                      </Label>
                      <Textarea
                        data-testid={`remarks-${criterion.id}`}
                        id={`remarks-${criterion.id}`}
                        value={currentScore.remarks || ''}
                        onChange={(e) => handleRemarksChange(criterion.id, e.target.value)}
                        placeholder="Add your feedback..."
                        rows={2}
                        className="mt-2 resize-none rounded-xl border-[#EBEBEB] bg-[#FAFBFE] text-sm focus:border-[#10367D]/30 focus:ring-[#10367D]/10 placeholder:text-[#BEBEBE]"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Submit Section */}
          <div className="mt-6 sm:mt-8 sticky bottom-4 safe-area-bottom">
            <div className="card-clean shadow-elevated border-[#EBEBEB]">
              <Button
                data-testid="save-scores-button"
                type="submit"
                disabled={saving || !isComplete()}
                className={`w-full h-12 rounded-xl font-semibold text-sm transition-all ${isComplete()
                    ? 'bg-[#10367D] hover:bg-[#0d2d6b] text-white shadow-md shadow-blue-900/20'
                    : 'bg-[#F5F6FA] text-[#9CA3AF] cursor-not-allowed'
                  }`}
              >
                {saving ? (
                  <div className="flex items-center gap-2">
                    <div className="animate-spin rounded-full h-4 w-4 border-2 border-white/30 border-t-white" />
                    Saving...
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    {isComplete() ? (
                      <CheckCircle className="w-4 h-4" strokeWidth={1.5} />
                    ) : (
                      <Save className="w-4 h-4" strokeWidth={1.5} />
                    )}
                    {isComplete() ? 'Submit All Scores' : `Score all criteria to submit (${scoredCount}/${criteria.length})`}
                  </div>
                )}
              </Button>
            </div>
          </div>
        </form>
      </div>
    </JudgeLayout>
  );
}