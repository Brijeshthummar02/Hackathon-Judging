import { useEffect, useState, useCallback, useMemo } from 'react';
import AdminLayout from '@/components/AdminLayout';
import { api } from '@/context/AuthContext';
import { invalidateCache } from '@/hooks/useQuery';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { Plus, Trash2, Eye, EyeOff, Pencil } from 'lucide-react';

const ICON_BASE = 'https://cdn-icons-png.flaticon.com/128';

const EmptyJudges = () => (
  <div className="flex flex-col items-center justify-center py-16 px-4">
    <svg viewBox="0 0 160 160" fill="none" className="w-28 h-28 mb-5">
      <circle cx="80" cy="80" r="70" fill="#10367D" opacity="0.03" />
      <circle cx="80" cy="60" r="22" fill="#10367D" opacity="0.06" />
      <circle cx="80" cy="60" r="14" fill="#10367D" opacity="0.08" />
      <path d="M52 110 Q80 85, 108 110" fill="#10367D" opacity="0.06" />
      <circle cx="80" cy="55" r="6" fill="#A5CE00" opacity="0.2" />
      <path d="M75 58 L80 63 L85 58" stroke="#A5CE00" strokeWidth="2" strokeLinecap="round" opacity="0.3" />
      <circle cx="50" cy="45" r="3" fill="#A5CE00" opacity="0.15" />
      <circle cx="115" cy="50" r="2" fill="#10367D" opacity="0.15" />
    </svg>
    <p className="text-[#6B7280] text-sm font-medium">No judges created yet</p>
    <p className="text-[#9CA3AF] text-xs mt-1">Create your first judge account to get started</p>
  </div>
);

export default function JudgeManagement() {
  const [judges, setJudges] = useState([]);
  const [teams, setTeams] = useState([]);
  const [assignments, setAssignments] = useState({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [teamsDialogOpen, setTeamsDialogOpen] = useState(false);
  const [removingTeamId, setRemovingTeamId] = useState(null);
  const [editingJudge, setEditingJudge] = useState(null);
  const [selectedJudgeForTeams, setSelectedJudgeForTeams] = useState(null);
  const [editUsername, setEditUsername] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [formData, setFormData] = useState({
    username: '',
    password: '',
  });

  useEffect(() => {
    fetchJudges();
  }, []);

  const fetchJudges = async () => {
    try {
      const [judgesRes, teamsRes, assignmentsRes] = await Promise.allSettled([
        api.get('/admin/judges'),
        api.get('/admin/teams'),
        api.get('/admin/assignments'),
      ]);

      if (judgesRes.status !== 'fulfilled') {
        throw new Error('Judges request failed');
      }

      setJudges(judgesRes.value.data);
      setTeams(teamsRes.status === 'fulfilled' ? teamsRes.value.data : []);
      setAssignments(assignmentsRes.status === 'fulfilled' ? assignmentsRes.value.data : {});
    } catch (error) {
      toast.error('Failed to fetch judges');
    } finally {
      setLoading(false);
    }
  };

  const assignedTeamsForSelectedJudge = useMemo(() => {
    if (!selectedJudgeForTeams) return [];
    const assignedIds = new Set((assignments[selectedJudgeForTeams.id] || []).map((id) => String(id)));
    return teams.filter((team) => assignedIds.has(String(team.id)));
  }, [selectedJudgeForTeams, assignments, teams]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return; // Prevent double submission
    setSubmitting(true);
    try {
      await api.post('/admin/judges', formData);
      toast.success('Judge created successfully');
      setDialogOpen(false);
      setFormData({ username: '', password: '' });
      invalidateCache('/admin/judges', '/admin/results');
      fetchJudges();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to create judge');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = useCallback(async (judgeId) => {
    if (!window.confirm('Are you sure you want to delete this judge?')) return;
    // Optimistic delete
    const prev = judges;
    setJudges((j) => j.filter((x) => x.id !== judgeId));
    try {
      await api.delete(`/admin/judges/${judgeId}`);
      toast.success('Judge deleted successfully');
      invalidateCache('/admin/judges', '/admin/results', '/admin/assignments');
    } catch (error) {
      setJudges(prev); // rollback
      toast.error('Failed to delete judge');
    }
  }, [judges]);

  const handleOpenEdit = (judge) => {
    setEditingJudge(judge);
    setEditUsername(judge.username);
    setEditDialogOpen(true);
  };

  const handleOpenAssignedTeams = (judge) => {
    setSelectedJudgeForTeams(judge);
    setTeamsDialogOpen(true);
  };

  const handleUnassignTeam = async (teamId) => {
    if (!selectedJudgeForTeams || removingTeamId) return;

    const judgeId = selectedJudgeForTeams.id;
    const previousJudgeAssignments = assignments[judgeId] || [];
    const nextJudgeAssignments = previousJudgeAssignments.filter((id) => String(id) !== String(teamId));

    setRemovingTeamId(String(teamId));
    setAssignments((prev) => ({
      ...prev,
      [judgeId]: nextJudgeAssignments,
    }));

    try {
      await api.post('/admin/assignments', {
        judge_id: judgeId,
        team_ids: nextJudgeAssignments,
      });
      invalidateCache('/admin/assignments', '/admin/results');
      toast.success('Team unassigned successfully');
    } catch (error) {
      setAssignments((prev) => ({
        ...prev,
        [judgeId]: previousJudgeAssignments,
      }));
      toast.error('Failed to unassign team');
    } finally {
      setRemovingTeamId(null);
    }
  };

  const handleRename = async (e) => {
    e.preventDefault();
    if (!editingJudge || renaming) return;
    setRenaming(true);
    try {
      await api.put(`/admin/judges/${editingJudge.id}`, { username: editUsername.trim() });
      toast.success('Judge renamed successfully');
      setEditDialogOpen(false);
      setEditingJudge(null);
      setEditUsername('');
      invalidateCache('/admin/judges', '/admin/results', '/admin/assignments');
      fetchJudges();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to rename judge');
    } finally {
      setRenaming(false);
    }
  };

  return (
    <AdminLayout>
      <div data-testid="judge-management-page" className="page-container">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <img src={`${ICON_BASE}/3637/3637624.png`} alt="" className="w-6 h-6 opacity-40" />
              <h2 className="section-title">Judges</h2>
            </div>
            <p className="section-subtitle">Create and manage judge accounts</p>
          </div>
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button
                data-testid="create-judge-button"
                className="bg-[#10367D] hover:bg-[#0d2d6b] text-white rounded-xl shadow-sm hover:shadow-md transition-all active:scale-[0.98]"
              >
                <Plus className="w-4 h-4 mr-2" strokeWidth={2} />
                Create Judge
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle className="text-xl font-bold font-heading">New Judge Account</DialogTitle>
              </DialogHeader>
              <form onSubmit={handleSubmit} className="space-y-4 mt-2">
                <div className="space-y-2">
                  <Label htmlFor="username" className="text-xs font-semibold text-[#4B5563] uppercase tracking-wider">
                    Username
                  </Label>
                  <Input
                    data-testid="judge-username-input"
                    id="username"
                    value={formData.username}
                    onChange={(e) => setFormData({ ...formData, username: e.target.value })}
                    required
                    placeholder="e.g., judge_alex"
                    className="rounded-xl border-[#EBEBEB] focus:border-[#10367D] focus:ring-[#10367D]/20"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="password" className="text-xs font-semibold text-[#4B5563] uppercase tracking-wider">
                    Password
                  </Label>
                  <div className="relative">
                    <Input
                      data-testid="judge-password-input"
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      value={formData.password}
                      onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                      required
                      placeholder="Set a secure password"
                      className="rounded-xl border-[#EBEBEB] focus:border-[#10367D] focus:ring-[#10367D]/20 pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9CA3AF] hover:text-[#4B5563] transition-colors"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <Button
                  data-testid="submit-judge-button"
                  type="submit"
                  disabled={submitting}
                  className="w-full bg-[#10367D] hover:bg-[#0d2d6b] rounded-xl h-11 disabled:opacity-50"
                >
                  {submitting ? 'Creating...' : 'Create Judge'}
                </Button>
              </form>
            </DialogContent>
          </Dialog>
        </div>

        <Dialog
          open={editDialogOpen}
          onOpenChange={(open) => {
            setEditDialogOpen(open);
            if (!open) {
              setEditingJudge(null);
              setEditUsername('');
            }
          }}
        >
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="text-xl font-bold font-heading">Edit Judge Name</DialogTitle>
            </DialogHeader>
            <form onSubmit={handleRename} className="space-y-4 mt-2">
              <div className="space-y-2">
                <Label htmlFor="edit-judge-username" className="text-xs font-semibold text-[#4B5563] uppercase tracking-wider">
                  Username
                </Label>
                <Input
                  id="edit-judge-username"
                  value={editUsername}
                  onChange={(e) => setEditUsername(e.target.value)}
                  required
                  placeholder="e.g., judge_alex"
                  className="rounded-xl border-[#EBEBEB] focus:border-[#10367D] focus:ring-[#10367D]/20"
                />
              </div>
              <Button
                type="submit"
                disabled={renaming || !editUsername.trim()}
                className="w-full bg-[#10367D] hover:bg-[#0d2d6b] rounded-xl h-11 disabled:opacity-50"
              >
                {renaming ? 'Saving...' : 'Save Changes'}
              </Button>
            </form>
          </DialogContent>
        </Dialog>

        <Dialog
          open={teamsDialogOpen}
          onOpenChange={(open) => {
            setTeamsDialogOpen(open);
            if (!open) {
              setSelectedJudgeForTeams(null);
            }
          }}
        >
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle className="text-xl font-bold font-heading">
                Assigned Teams{selectedJudgeForTeams ? ` - ${selectedJudgeForTeams.username}` : ''}
              </DialogTitle>
            </DialogHeader>
            <div className="mt-2 max-h-[380px] overflow-y-auto pr-1">
              {selectedJudgeForTeams && assignedTeamsForSelectedJudge.length > 0 ? (
                <div className="space-y-2">
                  {assignedTeamsForSelectedJudge.map((team) => (
                    <div key={team.id} className="rounded-xl border border-[#EBEBEB] bg-[#FAFBFE] p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#111827]">{team.team_name}</p>
                          <p className="text-xs text-[#6B7280] mt-0.5">{team.project_name || 'No project title'}</p>
                          <p className="text-[11px] text-[#9CA3AF] mt-1">
                            Team ID: {team.team_id || team.id}
                          </p>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={removingTeamId === String(team.id)}
                          onClick={() => handleUnassignTeam(team.id)}
                          className="text-red-500 hover:text-red-600 hover:bg-red-50 rounded-lg h-8 px-2.5"
                        >
                          {removingTeamId === String(team.id) ? 'Removing...' : 'Remove'}
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-[#6B7280]">No teams assigned to this judge yet.</p>
              )}
            </div>
          </DialogContent>
        </Dialog>

        {/* Judges List */}
        <div className="card-clean overflow-hidden p-0">
          {loading ? (
            <div className="p-6 space-y-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="flex items-center gap-4 animate-pulse">
                  <div className="w-10 h-10 skeleton rounded-full" />
                  <div className="flex-1">
                    <div className="h-4 skeleton rounded w-1/3 mb-2" />
                    <div className="h-3 skeleton rounded w-1/5" />
                  </div>
                </div>
              ))}
            </div>
          ) : judges.length === 0 ? (
            <EmptyJudges />
          ) : (
            <>
              {/* Header row - hidden on mobile */}
              <div className="hidden sm:flex px-4 sm:px-6 py-3 bg-[#FAFBFE] border-b border-[#EBEBEB] gap-4 items-center">
                <div className="w-9 flex-shrink-0" />
                <div className="flex-1 text-[10px] font-semibold text-[#9CA3AF] uppercase tracking-wider">Username</div>
                <div className="w-32 text-[10px] font-semibold text-[#9CA3AF] uppercase tracking-wider">Created</div>
                <div className="w-24 text-[10px] font-semibold text-[#9CA3AF] uppercase tracking-wider text-right">Actions</div>
              </div>
              {/* Rows */}
              <div className="divide-y divide-[#F5F6FA]">
                {judges.map((judge, index) => (
                  <div
                    key={judge.id}
                    data-testid={`judge-row-${judge.id}`}
                    className="px-4 sm:px-6 py-3 sm:py-4 flex items-center gap-3 sm:gap-4 hover:bg-[#FAFBFE] transition-colors group"
                  >
                    <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#10367D] to-[#1a4a9e] flex items-center justify-center flex-shrink-0">
                      <span className="text-xs font-bold text-white">
                        {judge.username?.charAt(0).toUpperCase()}
                      </span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <button
                        type="button"
                        onClick={() => handleOpenAssignedTeams(judge)}
                        className="text-left w-full"
                      >
                        <p className="text-sm font-semibold text-[#111827] truncate hover:text-[#10367D] transition-colors">{judge.username}</p>
                        <p className="text-[10px] font-mono text-[#9CA3AF]">{judge.id?.slice(0, 8)} • Click to view teams</p>
                      </button>
                    </div>
                    <div className="hidden sm:block w-32">
                      <p className="text-sm text-[#6B7280]">
                        {new Date(judge.created_at).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </p>
                    </div>
                    <div className="flex-shrink-0 flex items-center gap-1">
                      <Button
                        data-testid={`edit-judge-${judge.id}`}
                        onClick={() => handleOpenEdit(judge)}
                        variant="ghost"
                        size="sm"
                        className="text-[#9CA3AF] hover:text-[#10367D] hover:bg-[#EEF3FF] rounded-lg sm:opacity-0 sm:group-hover:opacity-100 transition-all touch-target"
                      >
                        <Pencil className="w-3.5 h-3.5" strokeWidth={1.5} />
                      </Button>
                      <Button
                        data-testid={`delete-judge-${judge.id}`}
                        onClick={() => handleDelete(judge.id)}
                        variant="ghost"
                        size="sm"
                        className="text-[#9CA3AF] hover:text-red-500 hover:bg-red-50 rounded-lg sm:opacity-0 sm:group-hover:opacity-100 transition-all touch-target"
                      >
                        <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {judges.length > 0 && (
          <p className="text-center text-[11px] text-[#9CA3AF] mt-4">
            {judges.length} judge{judges.length !== 1 ? 's' : ''} registered
          </p>
        )}
      </div>
    </AdminLayout>
  );
}