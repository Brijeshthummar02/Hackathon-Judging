import { useEffect, useState, useCallback } from 'react';
import AdminLayout from '@/components/AdminLayout';
import { api } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { toast } from 'sonner';
import { Plus, Trash2, Eye, EyeOff, Save, CheckCircle2, X, ChevronDown } from 'lucide-react';

const ICON_BASE = 'https://cdn-icons-png.flaticon.com/128';

const EmptyAssistants = () => (
  <div className="flex flex-col items-center justify-center py-16 px-4">
    <svg viewBox="0 0 160 160" fill="none" className="w-28 h-28 mb-5">
      <circle cx="80" cy="80" r="70" fill="#10367D" opacity="0.03" />
      <circle cx="80" cy="58" r="20" fill="#10367D" opacity="0.07" />
      <path d="M50 112 Q80 88, 110 112" fill="#10367D" opacity="0.06" />
      {/* Clipboard icon hint */}
      <rect x="60" y="90" width="40" height="28" rx="4" fill="#A5CE00" opacity="0.12" />
      <rect x="66" y="97" width="28" height="3" rx="1.5" fill="#10367D" opacity="0.2" />
      <rect x="66" y="104" width="20" height="3" rx="1.5" fill="#10367D" opacity="0.15" />
      <circle cx="90" cy="42" r="4" fill="#A5CE00" opacity="0.3" />
      <circle cx="50" cy="55" r="2.5" fill="#A5CE00" opacity="0.15" />
    </svg>
    <p className="text-[#6B7280] text-sm font-medium">No assistants created yet</p>
    <p className="text-[#9CA3AF] text-xs mt-1">Create assistant accounts to manage attendance</p>
  </div>
);

export default function AssistantManagement() {
  const [assistants, setAssistants] = useState([]);
  const [teams, setTeams] = useState([]);
  const [assignments, setAssignments] = useState({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [formData, setFormData] = useState({ username: '', password: '' });

  // Inline assign state
  const [assigningAssistant, setAssigningAssistant] = useState(null);
  const [assignSelectedTeams, setAssignSelectedTeams] = useState([]);
  const [assignSaving, setAssignSaving] = useState(false);

  const fetchAll = useCallback(async () => {
    try {
      const [assistRes, teamsRes, assignRes] = await Promise.all([
        api.get('/admin/assistants'),
        api.get('/admin/teams'),
        api.get('/admin/assistant-assignments'),
      ]);
      setAssistants(assistRes.data);
      setTeams(teamsRes.data);
      setAssignments(assignRes.data);
    } catch {
      toast.error('Failed to fetch data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      await api.post('/admin/assistants', { ...formData, role: 'assistant' });
      toast.success('Assistant created successfully');
      setDialogOpen(false);
      setFormData({ username: '', password: '' });
      fetchAll();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to create assistant');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = useCallback(async (id) => {
    if (!window.confirm('Delete this assistant? Their attendance records will also be removed.')) return;
    const prev = assistants;
    setAssistants(a => a.filter(x => x.id !== id));
    try {
      await api.delete(`/admin/assistants/${id}`);
      toast.success('Assistant deleted');
    } catch {
      setAssistants(prev);
      toast.error('Failed to delete assistant');
    }
  }, [assistants]);

  const handleOpenAssign = (assistant) => {
    setAssigningAssistant(assistant);
    setAssignSelectedTeams(assignments[assistant.id] || []);
  };

  const handleToggleTeam = (teamId) => {
    setAssignSelectedTeams(prev =>
      prev.includes(teamId) ? prev.filter(id => id !== teamId) : [...prev, teamId]
    );
  };

  const handleSaveAssign = async () => {
    if (!assigningAssistant) return;
    setAssignSaving(true);
    try {
      await api.post('/admin/assistant-assignments', {
        assistant_id: assigningAssistant.id,
        team_ids: assignSelectedTeams,
      });
      toast.success(`Assigned ${assignSelectedTeams.length} teams to ${assigningAssistant.username}`);
      setAssigningAssistant(null);
      fetchAll();
    } catch {
      toast.error('Failed to save assignments');
    } finally {
      setAssignSaving(false);
    }
  };

  return (
    <AdminLayout>
      <div data-testid="assistant-management-page" className="page-container">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <img src={`${ICON_BASE}/8197/8197555.png`} alt="" className="w-6 h-6 opacity-40" />
              <h2 className="section-title">Assistants</h2>
            </div>
            <p className="section-subtitle">Create assistant accounts and assign teams for attendance marking</p>
          </div>
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button className="bg-[#10367D] hover:bg-[#0d2d6b] text-white rounded-xl shadow-sm hover:shadow-md transition-all active:scale-[0.98]">
                <Plus className="w-4 h-4 mr-2" strokeWidth={2} />
                Create Assistant
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle className="text-xl font-bold font-heading">New Assistant Account</DialogTitle>
              </DialogHeader>
              <form onSubmit={handleSubmit} className="space-y-4 mt-2">
                <div className="space-y-2">
                  <Label className="text-xs font-semibold text-[#4B5563] uppercase tracking-wider">Username</Label>
                  <Input
                    value={formData.username}
                    onChange={e => setFormData({ ...formData, username: e.target.value })}
                    required
                    placeholder="e.g., assistant_priya"
                    className="rounded-xl border-[#EBEBEB] focus:border-[#10367D]"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs font-semibold text-[#4B5563] uppercase tracking-wider">Password</Label>
                  <div className="relative">
                    <Input
                      type={showPassword ? 'text' : 'password'}
                      value={formData.password}
                      onChange={e => setFormData({ ...formData, password: e.target.value })}
                      required
                      placeholder="Set a secure password"
                      className="rounded-xl border-[#EBEBEB] focus:border-[#10367D] pr-10"
                    />
                    <button type="button" onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9CA3AF] hover:text-[#4B5563]">
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <Button type="submit" disabled={submitting}
                  className="w-full bg-[#10367D] hover:bg-[#0d2d6b] rounded-xl h-11 disabled:opacity-50">
                  {submitting ? 'Creating...' : 'Create Assistant'}
                </Button>
              </form>
            </DialogContent>
          </Dialog>
        </div>

        {/* Assistants List */}
        <div className="card-clean overflow-hidden p-0">
          {loading ? (
            <div className="p-6 space-y-4">
              {[1, 2, 3].map(i => (
                <div key={i} className="flex items-center gap-4 animate-pulse">
                  <div className="w-10 h-10 skeleton rounded-full" />
                  <div className="flex-1"><div className="h-4 skeleton rounded w-1/3 mb-2" /><div className="h-3 skeleton rounded w-1/5" /></div>
                </div>
              ))}
            </div>
          ) : assistants.length === 0 ? (
            <EmptyAssistants />
          ) : (
            <>
              <div className="hidden sm:flex px-6 py-3 bg-[#FAFBFE] border-b border-[#EBEBEB] gap-4 items-center">
                <div className="w-9 flex-shrink-0" />
                <div className="flex-1 text-[10px] font-semibold text-[#9CA3AF] uppercase tracking-wider">Username</div>
                <div className="w-36 text-[10px] font-semibold text-[#9CA3AF] uppercase tracking-wider">Teams Assigned</div>
                <div className="w-28 text-[10px] font-semibold text-[#9CA3AF] uppercase tracking-wider">Created</div>
                <div className="w-24 text-[10px] font-semibold text-[#9CA3AF] uppercase tracking-wider text-right">Actions</div>
              </div>
              <div className="divide-y divide-[#F5F6FA]">
                {assistants.map(assistant => {
                  const assignedTeamIds = assignments[assistant.id] || [];
                  const isAssigning = assigningAssistant?.id === assistant.id;
                  return (
                    <div key={assistant.id}>
                      <div className="px-4 sm:px-6 py-3 sm:py-4 flex items-center gap-3 sm:gap-4 hover:bg-[#FAFBFE] transition-colors group">
                        {/* Avatar */}
                        <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#A5CE00] to-[#8ab800] flex items-center justify-center flex-shrink-0">
                          <span className="text-xs font-bold text-white">{assistant.username?.charAt(0).toUpperCase()}</span>
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold text-[#111827] truncate">{assistant.username}</p>
                          <p className="text-[10px] font-mono text-[#9CA3AF]">{assistant.id?.slice(0, 14)}</p>
                        </div>
                        {/* Assigned pill count */}
                        <div className="hidden sm:flex w-36 items-center gap-1.5 flex-wrap">
                          {assignedTeamIds.slice(0, 2).map(tid => {
                            const t = teams.find(tm => tm.id === tid);
                            return t ? (
                              <span key={tid} className="px-2 py-0.5 rounded-full bg-[#f0f7d4] text-[10px] font-medium text-[#4B5563] truncate max-w-[100px]">{t.team_name}</span>
                            ) : null;
                          })}
                          {assignedTeamIds.length > 2 && (
                            <span className="px-1.5 py-0.5 rounded-full bg-[#F5F6FA] text-[10px] text-[#9CA3AF]">+{assignedTeamIds.length - 2}</span>
                          )}
                          {assignedTeamIds.length === 0 && (
                            <span className="text-[10px] text-[#9CA3AF]">None assigned</span>
                          )}
                        </div>
                        <div className="hidden sm:block w-28">
                          <p className="text-xs text-[#6B7280]">
                            {new Date(assistant.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 flex-shrink-0">
                          <Button
                            size="sm"
                            onClick={() => isAssigning ? setAssigningAssistant(null) : handleOpenAssign(assistant)}
                            className={`rounded-xl text-xs font-semibold h-8 px-3 ${isAssigning
                              ? 'bg-[#F5F6FA] text-[#6B7280] hover:bg-[#EBEBEB]'
                              : 'bg-[#A5CE00] hover:bg-[#B6E000] text-[#10367D]'
                            }`}
                          >
                            {isAssigning ? <><X className="w-3 h-3 mr-1" />Close</> : <>Assign<ChevronDown className="w-3 h-3 ml-1" /></>}
                          </Button>
                          <Button
                            onClick={() => handleDelete(assistant.id)}
                            variant="ghost" size="sm"
                            className="text-[#9CA3AF] hover:text-red-500 hover:bg-red-50 rounded-lg sm:opacity-0 sm:group-hover:opacity-100 transition-all"
                          >
                            <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                          </Button>
                        </div>
                      </div>

                      {/* Inline team picker */}
                      {isAssigning && (
                        <div className="px-4 sm:px-6 pb-4 animate-page-in">
                          <div className="ml-0 sm:ml-12 p-3 sm:p-4 rounded-xl bg-[#FAFBFE] border border-[#EBEBEB]">
                            <div className="flex items-center justify-between mb-3">
                              <p className="text-[11px] font-semibold text-[#6B7280] uppercase tracking-wider">Select Teams for {assistant.username}</p>
                              <Button size="sm" onClick={handleSaveAssign} disabled={assignSaving}
                                className="bg-[#10367D] hover:bg-[#0d2d6b] text-white rounded-xl text-[11px] font-bold h-7 px-3">
                                <Save className="w-3 h-3 mr-1" strokeWidth={2} />
                                {assignSaving ? 'Saving...' : 'Save'}
                              </Button>
                            </div>
                            {teams.length === 0 ? (
                              <p className="text-xs text-[#9CA3AF]">No teams created yet.</p>
                            ) : (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-[200px] overflow-y-auto">
                                {teams.map(team => {
                                  const isChecked = assignSelectedTeams.includes(team.id);
                                  return (
                                    <div
                                      key={team.id}
                                      className={`flex items-center gap-2.5 p-2.5 rounded-lg cursor-pointer transition-all ${isChecked ? 'bg-[#f0f7d4]/60 border border-[#A5CE00]/20' : 'hover:bg-white border border-transparent'}`}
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
            </>
          )}
        </div>

        {assistants.length > 0 && (
          <p className="text-center text-[11px] text-[#9CA3AF] mt-4">
            {assistants.length} assistant{assistants.length !== 1 ? 's' : ''} registered
          </p>
        )}
      </div>
    </AdminLayout>
  );
}
