import { useEffect, useState, useMemo } from 'react';
import AdminLayout from '@/components/AdminLayout';
import { api } from '@/context/AuthContext';
import { invalidateCache } from '@/hooks/useQuery';
import { useDebounce } from '@/hooks/useDebounce';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { Plus, Trash2, Edit, Search, Download } from 'lucide-react';

const ICON_BASE = 'https://cdn-icons-png.flaticon.com/128';
const EMPTY_FORM = {
  team_name: '',
  project_name: '',
  leader_name: '',
  total_members: 0,
  ps_no: '',
};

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

const EmptyTeams = () => (
  <div className="flex flex-col items-center justify-center py-16 px-4">
    <svg viewBox="0 0 160 160" fill="none" className="w-28 h-28 mb-5">
      <circle cx="80" cy="80" r="70" fill="#10367D" opacity="0.03" />
      <circle cx="80" cy="80" r="45" fill="#A5CE00" opacity="0.06" />
      <rect x="55" y="50" width="50" height="60" rx="6" fill="#10367D" opacity="0.08" />
      <rect x="62" y="58" width="36" height="4" rx="2" fill="#10367D" opacity="0.15" />
      <rect x="62" y="66" width="24" height="4" rx="2" fill="#A5CE00" opacity="0.2" />
      <rect x="62" y="74" width="30" height="4" rx="2" fill="#10367D" opacity="0.1" />
      <circle cx="110" cy="45" r="18" fill="#A5CE00" opacity="0.1" />
      <path d="M104 45 L110 51 L118 41" stroke="#A5CE00" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" opacity="0.4" />
    </svg>
    <p className="text-[#6B7280] text-sm font-medium">No teams registered yet</p>
    <p className="text-[#9CA3AF] text-xs mt-1">Add your first team to get started</p>
  </div>
);

export default function TeamManagement() {
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [selectedTeam, setSelectedTeam] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPs, setSelectedPs] = useState('all');
  const [selectedDomain, setSelectedDomain] = useState('all');
  const [formData, setFormData] = useState(EMPTY_FORM);

  useEffect(() => {
    fetchTeams();
  }, []);

  const fetchTeams = async () => {
    try {
      const response = await api.get('/admin/teams');
      setTeams(response.data);
    } catch (error) {
      toast.error('Failed to fetch teams');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return; // Prevent double submission
    setSubmitting(true);
    const payload = {
      ...formData,
      total_members: Number(formData.total_members) || 0,
      ps_no: formData.ps_no === '' ? null : Number(formData.ps_no),
    };
    try {
      if (editMode) {
        await api.put(`/admin/teams/${selectedTeam.id}`, payload);
        toast.success('Team updated successfully');
      } else {
        await api.post('/admin/teams', payload);
        toast.success('Team created successfully');
      }
      setDialogOpen(false);
      setEditMode(false);
      setSelectedTeam(null);
      setFormData(EMPTY_FORM);
      invalidateCache('/admin/teams', '/admin/results');
      fetchTeams();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to save team');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEdit = (team) => {
    setSelectedTeam(team);
    setFormData({
      team_name: team.team_name,
      project_name: team.project_name,
      leader_name: team.leader_name || '',
      total_members: team.total_members || 0,
      ps_no: team.ps_no ?? '',
    });
    setEditMode(true);
    setDialogOpen(true);
  };

  const handleDelete = async (teamId) => {
    if (!window.confirm('Are you sure you want to delete this team? This will also delete all associated scores.')) return;
    // Optimistic delete: remove from UI immediately
    const previousTeams = teams;
    setTeams((prev) => prev.filter((t) => t.id !== teamId));
    try {
      await api.delete(`/admin/teams/${teamId}`);
      toast.success('Team deleted successfully');
      invalidateCache('/admin/teams', '/admin/results');
    } catch (error) {
      // Rollback on failure
      setTeams(previousTeams);
      toast.error('Failed to delete team');
    }
  };

  const handleDialogClose = (open) => {
    setDialogOpen(open);
    if (!open) {
      setEditMode(false);
      setSelectedTeam(null);
      setFormData(EMPTY_FORM);
    }
  };

  const handleExportTeamsPdf = async () => {
    if (teams.length === 0 || exportingPdf) return;

    setExportingPdf(true);
    try {
      // Refresh from API so the export always uses the latest team data.
      const latestTeamsResponse = await api.get('/admin/teams');
      const latestTeams = Array.isArray(latestTeamsResponse.data) ? latestTeamsResponse.data : [];

      const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
        import('jspdf'),
        import('jspdf-autotable'),
      ]);

      const doc = new jsPDF({
        orientation: 'landscape',
        unit: 'pt',
        format: 'a4',
      });

      const sortedTeams = [...latestTeams].sort((a, b) =>
        (a.team_name || '').localeCompare(b.team_name || '', undefined, { sensitivity: 'base' })
      );
      const generatedAt = new Date().toLocaleString();

      const unassignedDomainKey = '__unassigned__';
      const domainOrder = [...DOMAIN_SEQUENCE.map((domain) => domain.key), unassignedDomainKey];
      const domainLabelMap = {
        ...Object.fromEntries(DOMAIN_SEQUENCE.map((domain) => [domain.key, domain.label])),
        [unassignedDomainKey]: 'Unassigned / No Domain',
      };

      const groupedTeams = sortedTeams.reduce((acc, team) => {
        const domain = getDomainByPsNo(team.ps_no);
        const key = domain?.key || unassignedDomainKey;
        if (!acc[key]) acc[key] = [];
        acc[key].push(team);
        return acc;
      }, {});

      const domainsWithTeams = domainOrder.filter((domainKey) => groupedTeams[domainKey]?.length > 0);

      domainsWithTeams.forEach((domainKey, domainIndex) => {
        if (domainIndex > 0) {
          doc.addPage();
        }

        const domainTeams = groupedTeams[domainKey];
        const domainLabel = domainLabelMap[domainKey];

        autoTable(doc, {
          startY: 90,
          head: [[
            'No.',
            'Team ID',
            'Team Name',
            'Leader',
            'Members',
            'PS',
            'Domain',
          ]],
          body: domainTeams.map((team, index) => {
            const teamDomain = getDomainByPsNo(team.ps_no);
            return [
              index + 1,
              team.id || '-',
              team.team_name || '-',
              team.leader_name || '-',
              team.total_members > 0 ? String(team.total_members) : '-',
              team.ps_no ?? '-',
              teamDomain?.label || 'Unassigned / No Domain',
            ];
          }),
          theme: 'grid',
          styles: {
            font: 'helvetica',
            fontSize: 9,
            cellPadding: 6,
            valign: 'middle',
          },
          headStyles: {
            fillColor: [16, 54, 125],
            textColor: [255, 255, 255],
            fontStyle: 'bold',
          },
          alternateRowStyles: {
            fillColor: [248, 250, 252],
          },
          columnStyles: {
            0: { cellWidth: 36, halign: 'center' },
            1: { cellWidth: 100 },
            2: { cellWidth: 180 },
            3: { cellWidth: 160 },
            4: { cellWidth: 64, halign: 'center' },
            5: { cellWidth: 44, halign: 'center' },
            6: { cellWidth: 120 },
          },
          margin: { top: 90, right: 28, bottom: 28, left: 28 },
          didDrawPage: () => {
            const pageWidth = doc.internal.pageSize.getWidth();
            const pageHeight = doc.internal.pageSize.getHeight();

            doc.setFont('helvetica', 'bold');
            doc.setFontSize(16);
            doc.text('HackJudge Team Directory', 40, 38);
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(10);
            doc.setTextColor(90, 100, 116);
            doc.text(`Domain: ${domainLabel}`, 40, 56);
            doc.text(`Domain Teams: ${domainTeams.length} | Total Teams: ${sortedTeams.length} | Generated: ${generatedAt}`, 40, 72);

            doc.setFontSize(8);
            doc.text(
              `HackJudge Admin Team Export | Page ${doc.internal.getCurrentPageInfo().pageNumber}`,
              pageWidth / 2,
              pageHeight - 12,
              { align: 'center' }
            );
            doc.setTextColor(0, 0, 0);
          },
        });
      });

      const stamp = new Date().toISOString().slice(0, 10);
      doc.save(`hackjudge-teams-${stamp}.pdf`);
      toast.success('Teams PDF exported successfully');
    } catch (error) {
      toast.error('Failed to export teams PDF');
    } finally {
      setExportingPdf(false);
    }
  };

  // Debounce search query (300ms) to avoid filtering on every keystroke
  const debouncedSearch = useDebounce(searchQuery, 300);

  const availablePsOptions = useMemo(() => {
    const psSet = new Set(
      teams
        .filter((team) => {
          if (selectedDomain === 'all') return true;
          const domain = getDomainByPsNo(team.ps_no);
          return domain?.key === selectedDomain;
        })
        .map((t) => t.ps_no)
        .filter((ps) => ps !== null && ps !== undefined)
    );
    return Array.from(psSet).sort((a, b) => a - b);
  }, [teams, selectedDomain]);

  // Memoize filtered teams to prevent recalculation on unrelated re-renders
  const filteredTeams = useMemo(
    () =>
      teams.filter(
        (t) => {
          const matchesSearch =
            t.team_name.toLowerCase().includes(debouncedSearch.toLowerCase()) ||
            t.project_name.toLowerCase().includes(debouncedSearch.toLowerCase());

          const matchesPs =
            selectedPs === 'all'
              ? true
              : selectedPs === 'none'
                ? (t.ps_no === null || t.ps_no === undefined)
                : Number(t.ps_no) === Number(selectedPs);

          const teamDomain = getDomainByPsNo(t.ps_no);
          const matchesDomain =
            selectedDomain === 'all'
              ? true
              : teamDomain?.key === selectedDomain;

          return matchesSearch && matchesPs && matchesDomain;
        }
      ),
    [teams, debouncedSearch, selectedPs, selectedDomain]
  );

  return (
    <AdminLayout>
      <div data-testid="team-management-page" className="page-container">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <img src={`${ICON_BASE}/681/681494.png`} alt="" className="w-6 h-6 opacity-40" />
              <h2 className="section-title">Teams</h2>
            </div>
            <p className="section-subtitle">Manage participating teams and their projects</p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              data-testid="export-teams-pdf-button"
              onClick={handleExportTeamsPdf}
              disabled={teams.length === 0 || exportingPdf}
              variant="outline"
              className="rounded-xl border-[#D8DEE8] text-[#10367D] hover:bg-[#EEF2FF] hover:border-[#10367D]/30"
            >
              <Download className="w-4 h-4 mr-2" strokeWidth={2} />
              {exportingPdf ? 'Exporting PDF...' : 'Export Teams PDF'}
            </Button>

            <Dialog open={dialogOpen} onOpenChange={handleDialogClose}>
              <DialogTrigger asChild>
                <Button
                  data-testid="create-team-button"
                  className="bg-[#10367D] hover:bg-[#0d2d6b] text-white rounded-xl shadow-sm hover:shadow-md transition-all active:scale-[0.98]"
                >
                  <Plus className="w-4 h-4 mr-2" strokeWidth={2} />
                  Add Team
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle className="text-xl font-bold font-heading">
                  {editMode ? 'Edit Team' : 'New Team'}
                </DialogTitle>
              </DialogHeader>
              <form onSubmit={handleSubmit} className="space-y-4 mt-2">
                <div className="space-y-2">
                  <Label htmlFor="team_name" className="text-xs font-semibold text-[#4B5563] uppercase tracking-wider">
                    Team Name
                  </Label>
                  <Input
                    data-testid="team-name-input"
                    id="team_name"
                    value={formData.team_name}
                    onChange={(e) => setFormData({ ...formData, team_name: e.target.value })}
                    required
                    placeholder="e.g., Code Crusaders"
                    className="rounded-xl border-[#EBEBEB] focus:border-[#10367D] focus:ring-[#10367D]/20"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="project_name" className="text-xs font-semibold text-[#4B5563] uppercase tracking-wider">
                    Project Name
                  </Label>
                  <Input
                    data-testid="project-name-input"
                    id="project_name"
                    value={formData.project_name}
                    onChange={(e) => setFormData({ ...formData, project_name: e.target.value })}
                    required
                    placeholder="e.g., Smart Campus App"
                    className="rounded-xl border-[#EBEBEB] focus:border-[#10367D] focus:ring-[#10367D]/20"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="leader_name" className="text-xs font-semibold text-[#4B5563] uppercase tracking-wider">
                    Leader Name <span className="normal-case text-[#C4C4C4] font-normal">(optional)</span>
                  </Label>
                  <Input
                    id="leader_name"
                    value={formData.leader_name}
                    onChange={(e) => setFormData({ ...formData, leader_name: e.target.value })}
                    placeholder="e.g., Sahil Hode"
                    className="rounded-xl border-[#EBEBEB] focus:border-[#10367D] focus:ring-[#10367D]/20"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="total_members" className="text-xs font-semibold text-[#4B5563] uppercase tracking-wider">
                    Total Members <span className="normal-case text-[#C4C4C4] font-normal">(optional)</span>
                  </Label>
                  <Input
                    id="total_members"
                    type="number"
                    min={0}
                    value={formData.total_members}
                    onChange={(e) => setFormData({ ...formData, total_members: parseInt(e.target.value) || 0 })}
                    placeholder="e.g., 4"
                    className="rounded-xl border-[#EBEBEB] focus:border-[#10367D] focus:ring-[#10367D]/20"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="ps_no" className="text-xs font-semibold text-[#4B5563] uppercase tracking-wider">
                    PS No. <span className="normal-case text-[#C4C4C4] font-normal">(optional, 1-16)</span>
                  </Label>
                  <Input
                    id="ps_no"
                    type="number"
                    min={1}
                    max={16}
                    value={formData.ps_no}
                    onChange={(e) => {
                      const value = e.target.value;
                      if (value === '') {
                        setFormData({ ...formData, ps_no: '' });
                        return;
                      }
                      const parsed = Number(value);
                      if (Number.isNaN(parsed)) return;
                      setFormData({ ...formData, ps_no: Math.min(16, Math.max(1, parsed)) });
                    }}
                    placeholder="e.g., 7"
                    className="rounded-xl border-[#EBEBEB] focus:border-[#10367D] focus:ring-[#10367D]/20"
                  />
                </div>
                <Button
                  data-testid="submit-team-button"
                  type="submit"
                  disabled={submitting}
                  className="w-full bg-[#10367D] hover:bg-[#0d2d6b] rounded-xl h-11 disabled:opacity-50"
                >
                  {submitting ? (editMode ? 'Saving...' : 'Adding...') : (editMode ? 'Save Changes' : 'Add Team')}
                </Button>
              </form>
              </DialogContent>
            </Dialog>
          </div>
        </div>

        {/* Search + Filters */}
        {teams.length > 0 && (
          <div className="mb-6 grid grid-cols-1 md:grid-cols-[1fr_220px_240px] gap-3">
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#9CA3AF]" />
              <input
                type="text"
                placeholder="Search teams or projects..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#EBEBEB] bg-white text-sm
                  focus:outline-none focus:border-[#10367D] focus:ring-2 focus:ring-[#10367D]/10 transition-all placeholder:text-[#C4C4C4]"
              />
            </div>
            <div>
              <select
                data-testid="domain-filter"
                value={selectedDomain}
                onChange={(e) => {
                  setSelectedDomain(e.target.value);
                  setSelectedPs('all');
                }}
                className="w-full h-full min-h-[42px] px-3 py-2.5 rounded-xl border border-[#EBEBEB] bg-white text-sm text-[#4B5563]
                  focus:outline-none focus:border-[#10367D] focus:ring-2 focus:ring-[#10367D]/10 transition-all"
              >
                <option value="all">All Domains</option>
                {DOMAIN_SEQUENCE.map((domain) => (
                  <option key={domain.key} value={domain.key}>
                    {domain.label} (PS {domain.minPs}-{domain.maxPs})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <select
                data-testid="ps-filter"
                value={selectedPs}
                onChange={(e) => setSelectedPs(e.target.value)}
                className="w-full h-full min-h-[42px] px-3 py-2.5 rounded-xl border border-[#EBEBEB] bg-white text-sm text-[#4B5563]
                  focus:outline-none focus:border-[#10367D] focus:ring-2 focus:ring-[#10367D]/10 transition-all"
              >
                <option value="all">All Problem Statements</option>
                <option value="none">No Problem Statement</option>
                {availablePsOptions.map((ps) => (
                  <option key={ps} value={ps}>
                    PS {ps}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* Teams Grid */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="card-clean animate-pulse">
                <div className="h-4 skeleton rounded w-16 mb-3" />
                <div className="h-5 skeleton rounded w-3/4 mb-2" />
                <div className="h-4 skeleton rounded w-1/2" />
              </div>
            ))}
          </div>
        ) : teams.length === 0 ? (
          <div className="card-clean">
            <EmptyTeams />
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredTeams.map((team, index) => (
              <div
                key={team.id}
                data-testid={`team-card-${team.id}`}
                className="card-hover group relative"
                style={{ animationDelay: `${index * 0.03}s` }}
              >
                {/* Decorative top accent */}
                <div className="absolute top-0 left-6 right-6 h-[2px] bg-gradient-to-r from-transparent via-[#A5CE00]/30 to-transparent" />

                <div className="mb-4">
                  <div className="flex items-center gap-2 mb-3">
                    <div className="w-8 h-8 rounded-lg bg-[#EEF2FF] flex items-center justify-center">
                      <img src={`${ICON_BASE}/681/681494.png`} alt="" className="w-4 h-4 opacity-50" />
                    </div>
                    <span className="text-[10px] font-mono text-[#9CA3AF] uppercase tracking-wider">
                      {team.id?.slice(0, 8)}
                    </span>
                    {team.ps_no && getDomainByPsNo(team.ps_no) && (
                      <span className="text-[10px] font-semibold text-[#6B7280] bg-[#F5F6FA] px-2 py-0.5 rounded-full">
                        {getDomainByPsNo(team.ps_no).label}
                      </span>
                    )}
                    {team.ps_no && (
                      <span className="text-[10px] font-semibold text-[#10367D] bg-[#EEF2FF] px-2 py-0.5 rounded-full">
                        PS {team.ps_no}
                      </span>
                    )}
                  </div>
                  <h3 className="text-base font-bold text-[#111827] mb-0.5 group-hover:text-[#10367D] transition-colors">
                    {team.team_name}
                  </h3>
                  <p className="text-sm text-[#6B7280]">{team.project_name}</p>
                  {(team.leader_name || team.total_members > 0) && (
                    <div className="flex items-center gap-3 mt-2">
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

                <div className="flex gap-2 pt-4 border-t border-[#EBEBEB]">
                  <Button
                    data-testid={`edit-team-${team.id}`}
                    onClick={() => handleEdit(team)}
                    variant="outline"
                    size="sm"
                    className="flex-1 rounded-lg border-[#EBEBEB] hover:border-[#10367D]/20 hover:bg-[#EEF2FF] text-[#4B5563] text-xs"
                  >
                    <Edit className="w-3.5 h-3.5 mr-1.5" strokeWidth={1.5} />
                    Edit
                  </Button>
                  <Button
                    data-testid={`delete-team-${team.id}`}
                    onClick={() => handleDelete(team.id)}
                    variant="ghost"
                    size="sm"
                    className="text-[#9CA3AF] hover:text-red-500 hover:bg-red-50 rounded-lg"
                  >
                    <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Result count */}
        {teams.length > 0 && (
          <p className="text-center text-[11px] text-[#9CA3AF] mt-6">
            Showing {filteredTeams.length} of {teams.length} teams
          </p>
        )}
      </div>
    </AdminLayout>
  );
}