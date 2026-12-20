import { useEffect, useState, useMemo, useCallback } from 'react';
import AdminLayout from '@/components/AdminLayout';
import { api } from '@/context/AuthContext';
import { invalidateCache } from '@/hooks/useQuery';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { Plus, Trash2, Edit } from 'lucide-react';

const ICON_BASE = 'https://cdn-icons-png.flaticon.com/128';

const EmptyCriteria = () => (
  <div className="flex flex-col items-center justify-center py-16 px-4">
    <svg viewBox="0 0 160 160" fill="none" className="w-28 h-28 mb-5">
      <circle cx="80" cy="80" r="70" fill="#10367D" opacity="0.03" />
      <rect x="50" y="40" width="60" height="80" rx="8" fill="#10367D" opacity="0.06" />
      <rect x="60" y="55" width="30" height="3" rx="1.5" fill="#10367D" opacity="0.15" />
      <rect x="60" y="63" width="20" height="3" rx="1.5" fill="#A5CE00" opacity="0.3" />
      <rect x="60" y="75" width="30" height="3" rx="1.5" fill="#10367D" opacity="0.15" />
      <rect x="60" y="83" width="25" height="3" rx="1.5" fill="#A5CE00" opacity="0.3" />
      <rect x="60" y="95" width="30" height="3" rx="1.5" fill="#10367D" opacity="0.15" />
      <rect x="60" y="103" width="15" height="3" rx="1.5" fill="#A5CE00" opacity="0.3" />
      <circle cx="55" cy="56" r="2" fill="#A5CE00" opacity="0.4" />
      <circle cx="55" cy="76" r="2" fill="#A5CE00" opacity="0.4" />
      <circle cx="55" cy="96" r="2" fill="#A5CE00" opacity="0.4" />
    </svg>
    <p className="text-[#6B7280] text-sm font-medium">No criteria defined yet</p>
    <p className="text-[#9CA3AF] text-xs mt-1">Add evaluation criteria to start scoring</p>
  </div>
);

export default function CriteriaManagement() {
  const [criteria, setCriteria] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [selectedCriterion, setSelectedCriterion] = useState(null);
  const [formData, setFormData] = useState({
    name: '',
    max_points: '',
  });

  useEffect(() => {
    fetchCriteria();
  }, []);

  const fetchCriteria = async () => {
    try {
      const response = await api.get('/admin/criteria');
      setCriteria(response.data);
    } catch (error) {
      toast.error('Failed to fetch criteria');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return; // Prevent double submission
    setSubmitting(true);
    try {
      const data = {
        name: formData.name,
        max_points: parseInt(formData.max_points),
      };
      if (editMode) {
        await api.put(`/admin/criteria/${selectedCriterion.id}`, data);
        toast.success('Criterion updated successfully');
      } else {
        await api.post('/admin/criteria', data);
        toast.success('Criterion created successfully');
      }
      setDialogOpen(false);
      setEditMode(false);
      setSelectedCriterion(null);
      setFormData({ name: '', max_points: '' });
      invalidateCache('/admin/criteria', '/admin/results');
      fetchCriteria();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to save criterion');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEdit = (criterion) => {
    setSelectedCriterion(criterion);
    setFormData({ name: criterion.name, max_points: criterion.max_points.toString() });
    setEditMode(true);
    setDialogOpen(true);
  };

  const handleDelete = useCallback(async (criterionId) => {
    if (!window.confirm('Are you sure you want to delete this criterion? This will also delete all associated scores.')) return;
    // Optimistic delete
    const prev = criteria;
    setCriteria((c) => c.filter((x) => x.id !== criterionId));
    try {
      await api.delete(`/admin/criteria/${criterionId}`);
      toast.success('Criterion deleted successfully');
      invalidateCache('/admin/criteria', '/admin/results');
    } catch (error) {
      setCriteria(prev); // rollback
      toast.error('Failed to delete criterion');
    }
  }, [criteria]);

  const handleDialogClose = (open) => {
    setDialogOpen(open);
    if (!open) {
      setEditMode(false);
      setSelectedCriterion(null);
      setFormData({ name: '', max_points: '' });
    }
  };

  const totalMaxPoints = useMemo(() => criteria.reduce((sum, c) => sum + c.max_points, 0), [criteria]);

  return (
    <AdminLayout>
      <div data-testid="criteria-management-page" className="page-container">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <img src={`${ICON_BASE}/1950/1950715.png`} alt="" className="w-6 h-6 opacity-40" />
              <h2 className="section-title">Criteria</h2>
            </div>
            <p className="section-subtitle">Define evaluation standards for judging</p>
          </div>
          <Dialog open={dialogOpen} onOpenChange={handleDialogClose}>
            <DialogTrigger asChild>
              <Button
                data-testid="create-criterion-button"
                className="bg-[#10367D] hover:bg-[#0d2d6b] text-white rounded-xl shadow-sm hover:shadow-md transition-all active:scale-[0.98]"
              >
                <Plus className="w-4 h-4 mr-2" strokeWidth={2} />
                Add Criterion
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle className="text-xl font-bold font-heading">
                  {editMode ? 'Edit Criterion' : 'New Criterion'}
                </DialogTitle>
              </DialogHeader>
              <form onSubmit={handleSubmit} className="space-y-4 mt-2">
                <div className="space-y-2">
                  <Label htmlFor="name" className="text-xs font-semibold text-[#4B5563] uppercase tracking-wider">
                    Criterion Name
                  </Label>
                  <Input
                    data-testid="criterion-name-input"
                    id="name"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    required
                    placeholder="e.g., Innovation, Technical Depth"
                    className="rounded-xl border-[#EBEBEB] focus:border-[#10367D] focus:ring-[#10367D]/20"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="max_points" className="text-xs font-semibold text-[#4B5563] uppercase tracking-wider">
                    Maximum Points
                  </Label>
                  <Input
                    data-testid="criterion-points-input"
                    id="max_points"
                    type="number"
                    min="1"
                    value={formData.max_points}
                    onChange={(e) => setFormData({ ...formData, max_points: e.target.value })}
                    required
                    placeholder="e.g., 10"
                    className="rounded-xl border-[#EBEBEB] focus:border-[#10367D] focus:ring-[#10367D]/20"
                  />
                </div>
                <Button
                  data-testid="submit-criterion-button"
                  type="submit"
                  disabled={submitting}
                  className="w-full bg-[#10367D] hover:bg-[#0d2d6b] rounded-xl h-11 disabled:opacity-50"
                >
                  {submitting ? (editMode ? 'Saving...' : 'Adding...') : (editMode ? 'Save Changes' : 'Add Criterion')}
                </Button>
              </form>
            </DialogContent>
          </Dialog>
        </div>

        {/* Summary bar */}
        {criteria.length > 0 && (
          <div className="flex items-center gap-4 mb-6 p-4 rounded-2xl bg-white border border-[#EBEBEB]">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-[#A5CE00]" />
              <span className="text-xs text-[#6B7280]">
                <span className="font-semibold text-[#111827]">{criteria.length}</span> criteria
              </span>
            </div>
            <div className="w-px h-4 bg-[#EBEBEB]" />
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-[#10367D]" />
              <span className="text-xs text-[#6B7280]">
                <span className="font-semibold text-[#111827]">{totalMaxPoints}</span> total max points
              </span>
            </div>
          </div>
        )}

        {/* Criteria Grid */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="card-clean animate-pulse">
                <div className="h-4 skeleton rounded w-16 mb-3" />
                <div className="h-5 skeleton rounded w-3/4 mb-4" />
                <div className="h-8 skeleton rounded w-1/3" />
              </div>
            ))}
          </div>
        ) : criteria.length === 0 ? (
          <div className="card-clean">
            <EmptyCriteria />
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {criteria.map((criterion, index) => (
              <div
                key={criterion.id}
                data-testid={`criterion-card-${criterion.id}`}
                className="card-hover group relative"
              >
                {/* Points badge */}
                <div className="absolute top-5 right-5">
                  <div className="flex items-baseline gap-1 px-3 py-1.5 rounded-xl bg-[#EEF2FF]">
                    <span className="text-xl font-bold text-[#10367D] font-mono">{criterion.max_points}</span>
                    <span className="text-[10px] text-[#6B7280] font-medium">pts</span>
                  </div>
                </div>

                <div className="mb-4 pr-20">
                  <div className="flex items-center gap-2 mb-3">
                    <div className="w-8 h-8 rounded-lg bg-[#f0f7d4] flex items-center justify-center">
                      <img src={`${ICON_BASE}/1950/1950715.png`} alt="" className="w-4 h-4 opacity-50" />
                    </div>
                    <span className="text-[10px] font-mono text-[#9CA3AF]">{criterion.id?.slice(0, 8)}</span>
                  </div>
                  <h3 className="text-base font-bold text-[#111827] group-hover:text-[#10367D] transition-colors">
                    {criterion.name}
                  </h3>
                </div>

                {/* Visual bar representing max points */}
                <div className="mb-4">
                  <div className="w-full h-1.5 bg-[#F5F6FA] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-[#A5CE00] to-[#B6E000] rounded-full transition-all"
                      style={{ width: `${Math.min((criterion.max_points / 20) * 100, 100)}%` }}
                    />
                  </div>
                </div>

                <div className="flex gap-2 pt-4 border-t border-[#EBEBEB]">
                  <Button
                    data-testid={`edit-criterion-${criterion.id}`}
                    onClick={() => handleEdit(criterion)}
                    variant="outline"
                    size="sm"
                    className="flex-1 rounded-lg border-[#EBEBEB] hover:border-[#10367D]/20 hover:bg-[#EEF2FF] text-[#4B5563] text-xs"
                  >
                    <Edit className="w-3.5 h-3.5 mr-1.5" strokeWidth={1.5} />
                    Edit
                  </Button>
                  <Button
                    data-testid={`delete-criterion-${criterion.id}`}
                    onClick={() => handleDelete(criterion.id)}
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
      </div>
    </AdminLayout>
  );
}