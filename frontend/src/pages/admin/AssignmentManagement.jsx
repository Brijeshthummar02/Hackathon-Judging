import { useEffect, useMemo, useState } from 'react';
import AdminLayout from '@/components/AdminLayout';
import { api } from '@/context/AuthContext';
import { invalidateCache } from '@/hooks/useQuery';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { toast } from 'sonner';
import { Save, CheckCircle2 } from 'lucide-react';

const ICON_BASE = 'https://cdn-icons-png.flaticon.com/128';

const DOMAIN_SEQUENCE = [
  { key: 'healthtech', label: 'HealthTech', minPs: 1, maxPs: 2 },
  { key: 'edtech', label: 'EdTech', minPs: 3, maxPs: 4 },
  { key: 'greentech', label: 'GreenTech', minPs: 5, maxPs: 6 },
  { key: 'safetytech', label: 'SafetyTech', minPs: 7, maxPs: 8 },
  { key: 'defencetech', label: 'DefenceTech', minPs: 9, maxPs: 10 },
  { key: 'cybertech', label: 'CyberTech', minPs: 11, maxPs: 12 },
  { key: 'aitech', label: 'AITech', minPs: 13, maxPs: 14 },
  { key: 'fintech', label: 'FinTech', minPs: 15, maxPs: 16 },
];

const getDomainByPsNo = (psNo) => {
  if (psNo === null || psNo === undefined) return null;
  const parsed = Number(psNo);
  if (!Number.isFinite(parsed)) return null;
  return DOMAIN_SEQUENCE.find((domain) => parsed >= domain.minPs && parsed <= domain.maxPs) || null;
};

const EmptyState = ({ icon, title, subtitle }) => (
  <div className="flex flex-col items-center justify-center py-12 px-4">
    <svg viewBox="0 0 120 120" fill="none" className="w-20 h-20 mb-4">
      <circle cx="60" cy="60" r="50" fill="#10367D" opacity="0.03" />
      <circle cx="60" cy="60" r="30" fill="#A5CE00" opacity="0.06" />
      <path d="M45 60 L55 70 L75 50" stroke="#A5CE00" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" opacity="0.3" />
    </svg>
    <p className="text-[#6B7280] text-sm font-medium text-center">{title}</p>
    {subtitle && <p className="text-[#9CA3AF] text-xs mt-1 text-center">{subtitle}</p>}
  </div>
);

export default function AssignmentManagement() {
  const [judges, setJudges] = useState([]);
  const [teams, setTeams] = useState([]);
  const [assignments, setAssignments] = useState({});
  const [selectedJudge, setSelectedJudge] = useState(null);
  const [selectedTeams, setSelectedTeams] = useState([]);
  const [selectedDomain, setSelectedDomain] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      const [judgesRes, teamsRes, assignmentsRes] = await Promise.all([
        api.get('/admin/judges'),
        api.get('/admin/teams'),
        api.get('/admin/assignments'),
      ]);
      setJudges(judgesRes.data);
      setTeams(teamsRes.data);
      setAssignments(assignmentsRes.data);
    } catch (error) {
      toast.error('Failed to fetch data');
    } finally {
      setLoading(false);
    }
  };

  const handleJudgeSelect = (judge) => {
    setSelectedJudge(judge);
    setSelectedTeams(assignments[judge.id] || []);
    setSelectedDomain('all');
    setSearchQuery('');
  };

  const filteredTeams = useMemo(() => {
    const normalizedSearch = searchQuery.trim().toLowerCase();

    return teams.filter((team) => {
      const domain = getDomainByPsNo(team.ps_no);
      const domainMatches = selectedDomain === 'all' ? true : domain?.key === selectedDomain;
      if (!domainMatches) return false;

      if (!normalizedSearch) return true;

      const teamName = String(team.team_name || '').toLowerCase();
      const teamIdCandidates = [team.id, team.team_id, team.team_no]
        .filter((value) => value !== undefined && value !== null)
        .map((value) => String(value).toLowerCase());

      return teamName.includes(normalizedSearch) || teamIdCandidates.some((value) => value.includes(normalizedSearch));
    });
  }, [teams, selectedDomain, searchQuery]);

  const teamToJudgeMap = Object.entries(assignments).reduce((acc, [judgeId, teamIds]) => {
    teamIds.forEach((teamId) => {
      acc[teamId] = judgeId;
    });
    return acc;
  }, {});

  const judgeNameById = judges.reduce((acc, judge) => {
    acc[judge.id] = judge.username;
    return acc;
  }, {});

  const handleTeamToggle = (teamId) => {
    const ownerJudgeId = teamToJudgeMap[teamId];
    const isLocked = ownerJudgeId && ownerJudgeId !== selectedJudge?.id;
    if (isLocked) {
      return;
    }
    setSelectedTeams((prev) =>
      prev.includes(teamId) ? prev.filter((id) => id !== teamId) : [...prev, teamId]
    );
  };

  const handleSelectAll = () => {
    const selectableTeamIds = filteredTeams
      .filter((team) => {
        const ownerJudgeId = teamToJudgeMap[team.id];
        return !ownerJudgeId || ownerJudgeId === selectedJudge?.id;
      })
      .map((team) => team.id);

    const selectedInFiltered = selectedTeams.filter((teamId) => selectableTeamIds.includes(teamId));

    if (selectedInFiltered.length === selectableTeamIds.length) {
      setSelectedTeams((prev) => prev.filter((teamId) => !selectableTeamIds.includes(teamId)));
    } else {
      setSelectedTeams((prev) => {
        const merged = new Set(prev);
        selectableTeamIds.forEach((teamId) => merged.add(teamId));
        return Array.from(merged);
      });
    }
  };

  const handleSave = async () => {
    if (!selectedJudge) {
      toast.error('Please select a judge');
      return;
    }
    setSaving(true);
    try {
      await api.post('/admin/assignments', {
        judge_id: selectedJudge.id,
        team_ids: selectedTeams,
      });
      toast.success(`Assigned ${selectedTeams.length} teams to ${selectedJudge.username}`);
      invalidateCache('/admin/assignments', '/admin/results');
      await fetchData();
    } catch (error) {
      const lockedTeams = error?.response?.data?.detail?.locked_teams;
      if (Array.isArray(lockedTeams) && lockedTeams.length > 0) {
        const lockedByNames = [...new Set(lockedTeams.map((entry) => entry.judge_name))];
        toast.error(`Some teams are already assigned to ${lockedByNames.join(', ')}`);
      } else {
        toast.error('Failed to save assignments');
      }
      await fetchData();
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <AdminLayout>
        <div className="flex justify-center items-center py-20">
          <div className="flex flex-col items-center gap-3">
            <div className="w-8 h-8 border-2 border-[#10367D] border-t-transparent rounded-full animate-spin" />
            <p className="text-sm text-[#9CA3AF]">Loading assignments...</p>
          </div>
        </div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout>
      <div data-testid="assignment-management-page" className="page-container">
        {/* Page Header */}
        <div className="mb-6">
          <div className="flex items-center gap-3 mb-1">
            <img src={`${ICON_BASE}/9068/9068642.png`} alt="" className="w-6 h-6 opacity-40" />
            <h2 className="section-title">Assignments</h2>
          </div>
          <p className="section-subtitle">Map teams to judges for evaluation</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Judges Panel */}
          <div className="card-clean p-0 overflow-hidden">
            <div className="px-5 py-4 border-b border-[#EBEBEB] bg-[#FAFBFE]">
              <h3 className="text-sm font-semibold text-[#111827]">Select Judge</h3>
              <p className="text-[11px] text-[#9CA3AF] mt-0.5">{judges.length} available</p>
            </div>
            {judges.length === 0 ? (
              <EmptyState title="No judges available" subtitle="Create judges first" />
            ) : (
              <div className="p-3 space-y-1.5 max-h-[500px] overflow-y-auto">
                {judges.map((judge) => {
                  const isSelected = selectedJudge?.id === judge.id;
                  const assignedCount = assignments[judge.id]?.length || 0;
                  return (
                    <button
                      key={judge.id}
                      data-testid={`select-judge-${judge.id}`}
                      onClick={() => handleJudgeSelect(judge)}
                      className={`w-full text-left px-4 py-3 rounded-xl transition-all duration-200 flex items-center gap-3 ${
                        isSelected
                          ? 'bg-[#10367D] text-white shadow-md shadow-[#10367D]/20'
                          : 'hover:bg-[#F5F6FA] text-[#374151]'
                      }`}
                    >
                      <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${
                        isSelected
                          ? 'bg-white/20'
                          : 'bg-gradient-to-br from-[#10367D] to-[#1a4a9e]'
                      }`}>
                        <span className={`text-xs font-bold ${isSelected ? 'text-white' : 'text-white'}`}>
                          {judge.username?.charAt(0).toUpperCase()}
                        </span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{judge.username}</p>
                        <p className={`text-[11px] ${isSelected ? 'text-white/70' : 'text-[#9CA3AF]'}`}>
                          {assignedCount} team{assignedCount !== 1 ? 's' : ''} assigned
                        </p>
                      </div>
                      {isSelected && (
                        <div className="w-1.5 h-1.5 rounded-full bg-[#A5CE00] flex-shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Teams Selection Panel */}
          <div className="lg:col-span-2 card-clean p-0 overflow-hidden">
            {selectedJudge ? (
              <>
                <div className="px-5 py-4 border-b border-[#EBEBEB] bg-[#FAFBFE] flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-[#111827]">
                      Teams for <span className="text-[#10367D]">{selectedJudge.username}</span>
                    </h3>
                    <p className="text-[11px] text-[#9CA3AF] mt-0.5">
                      {selectedTeams.length} selected • Teams assigned to other judges are locked
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      data-testid="assignment-team-search"
                      type="search"
                      placeholder="Search by team name or ID"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="h-9 w-full sm:w-56 border-[#EBEBEB] text-xs"
                    />
                    <select
                      data-testid="assignment-domain-filter"
                      value={selectedDomain}
                      onChange={(e) => setSelectedDomain(e.target.value)}
                      className="h-9 px-3 rounded-xl border border-[#EBEBEB] bg-white text-xs text-[#4B5563] focus:outline-none focus:border-[#10367D] focus:ring-2 focus:ring-[#10367D]/10 transition-all"
                    >
                      <option value="all">All Domains</option>
                      {DOMAIN_SEQUENCE.map((domain) => (
                        <option key={domain.key} value={domain.key}>
                          {domain.label} (PS {domain.minPs}-{domain.maxPs})
                        </option>
                      ))}
                    </select>
                    <button
                      onClick={handleSelectAll}
                      className="text-[11px] text-[#10367D] hover:text-[#0d2d6b] font-medium transition-colors px-2 py-1 rounded-lg hover:bg-[#EEF2FF]"
                    >
                      {selectedTeams.filter((teamId) => filteredTeams.some((team) => team.id === teamId)).length === filteredTeams.filter((team) => {
                        const ownerJudgeId = teamToJudgeMap[team.id];
                        return !ownerJudgeId || ownerJudgeId === selectedJudge?.id;
                      }).length ? 'Deselect all' : 'Select all available'}
                    </button>
                    <Button
                      data-testid="save-assignments-button"
                      onClick={handleSave}
                      disabled={saving}
                      className="bg-[#A5CE00] hover:bg-[#B6E000] text-[#10367D] rounded-xl text-xs font-bold shadow-sm h-9 px-4"
                    >
                      <Save className="w-3.5 h-3.5 mr-1.5" strokeWidth={2} />
                      {saving ? 'Saving...' : 'Save'}
                    </Button>
                  </div>
                </div>

                {/* Progress bar */}
                <div className="px-5 py-2 border-b border-[#F5F6FA]">
                  <div className="w-full h-1 bg-[#F5F6FA] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#A5CE00] rounded-full transition-all duration-300"
                      style={{ width: filteredTeams.length > 0 ? `${(selectedTeams.filter((teamId) => filteredTeams.some((team) => team.id === teamId)).length / filteredTeams.length) * 100}%` : '0%' }}
                    />
                  </div>
                </div>

                {teams.length === 0 ? (
                  <EmptyState title="No teams available" subtitle="Create teams first" />
                ) : filteredTeams.length === 0 ? (
                  <EmptyState
                    title={searchQuery.trim() ? 'No teams match your search' : 'No teams in this domain'}
                    subtitle={searchQuery.trim() ? 'Try a different team name or ID' : 'Try another domain filter'}
                  />
                ) : (
                  <div className="p-3 space-y-1 max-h-[450px] overflow-y-auto">
                    {filteredTeams.map((team) => {
                      const isChecked = selectedTeams.includes(team.id);
                      const ownerJudgeId = teamToJudgeMap[team.id];
                      const isLocked = ownerJudgeId && ownerJudgeId !== selectedJudge?.id;
                      const ownerJudgeName = judgeNameById[ownerJudgeId] || 'another judge';
                      const domain = getDomainByPsNo(team.ps_no);
                      return (
                        <div
                          key={team.id}
                          data-testid={`team-checkbox-${team.id}`}
                          className={`flex items-center gap-3 p-3.5 rounded-xl transition-all duration-200 cursor-pointer ${
                            isLocked
                              ? 'bg-[#F9FAFB] border border-[#E5E7EB] opacity-70 cursor-not-allowed'
                              : isChecked
                                ? 'bg-[#f0f7d4]/50 border border-[#A5CE00]/20'
                                : 'hover:bg-[#F5F6FA] border border-transparent'
                          }`}
                          onClick={() => handleTeamToggle(team.id)}
                        >
                          <Checkbox
                            id={team.id}
                            checked={isChecked}
                            onCheckedChange={() => handleTeamToggle(team.id)}
                            disabled={isLocked}
                            className="data-[state=checked]:bg-[#A5CE00] data-[state=checked]:border-[#A5CE00]"
                          />
                          <Label htmlFor={team.id} className="flex-1 cursor-pointer">
                            <p className="text-sm font-semibold text-[#111827]">{team.team_name}</p>
                            <p className="text-xs text-[#9CA3AF]">{team.project_name}</p>
                            <p className="text-[11px] text-[#6B7280] mt-0.5">
                              {domain ? `${domain.label} • PS ${domain.minPs}-${domain.maxPs}` : (team.ps_no ? `PS ${team.ps_no}` : 'No PS assigned')}
                            </p>
                            {isLocked && (
                              <p className="text-[11px] text-[#B45309] mt-1">Locked by {ownerJudgeName}</p>
                            )}
                          </Label>
                          {isChecked && (
                            <CheckCircle2 className="w-4 h-4 text-[#A5CE00] flex-shrink-0" strokeWidth={2} />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            ) : (
              <div className="flex flex-col items-center justify-center py-20 px-4">
                <svg viewBox="0 0 140 140" fill="none" className="w-24 h-24 mb-4">
                  <circle cx="70" cy="70" r="60" fill="#10367D" opacity="0.03" />
                  <path d="M50 70 L65 70 M75 70 L90 70" stroke="#10367D" strokeWidth="2" strokeLinecap="round" opacity="0.15" />
                  <circle cx="70" cy="70" r="8" fill="#A5CE00" opacity="0.15" />
                  <circle cx="40" cy="50" r="12" fill="#10367D" opacity="0.06" />
                  <circle cx="100" cy="50" r="12" fill="#10367D" opacity="0.06" />
                  <circle cx="40" cy="90" r="12" fill="#10367D" opacity="0.06" />
                  <circle cx="100" cy="90" r="12" fill="#10367D" opacity="0.06" />
                </svg>
                <p className="text-[#6B7280] text-sm font-medium">Select a judge to assign teams</p>
                <p className="text-[#9CA3AF] text-xs mt-1">Pick a judge from the panel on the left</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </AdminLayout>
  );
}