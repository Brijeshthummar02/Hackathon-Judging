import { useState, memo } from 'react';
import AdminLayout from '@/components/AdminLayout';
import { api } from '@/context/AuthContext';
import { useRealtimeResults } from '@/hooks/useRealtimeResults';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { FileText, FileSpreadsheet, ChevronDown, ChevronUp, Wifi, WifiOff } from 'lucide-react';
// jsPDF removed — PDF generation is server-side via /admin/export/pdf

const ICON_BASE = 'https://cdn-icons-png.flaticon.com/128';

const EmptyResults = () => (
  <div className="flex flex-col items-center justify-center py-20 px-4">
    <svg viewBox="0 0 180 180" fill="none" className="w-32 h-32 mb-5">
      <circle cx="90" cy="90" r="80" fill="#10367D" opacity="0.03" />
      <circle cx="90" cy="90" r="50" fill="#A5CE00" opacity="0.04" />
      {/* Podium */}
      <rect x="35" y="110" width="35" height="40" rx="4" fill="#10367D" opacity="0.06" />
      <rect x="72" y="90" width="35" height="60" rx="4" fill="#10367D" opacity="0.1" />
      <rect x="109" y="120" width="35" height="30" rx="4" fill="#10367D" opacity="0.06" />
      {/* Trophy */}
      <path d="M82 75 Q90 60, 98 75" stroke="#A5CE00" strokeWidth="3" fill="none" strokeLinecap="round" />
      <rect x="86" y="75" width="8" height="10" rx="1" fill="#A5CE00" opacity="0.3" />
      <rect x="83" y="85" width="14" height="3" rx="1.5" fill="#A5CE00" opacity="0.2" />
      {/* Stars */}
      <circle cx="50" cy="70" r="3" fill="#A5CE00" opacity="0.3" />
      <circle cx="130" cy="75" r="2.5" fill="#10367D" opacity="0.2" />
      <circle cx="65" cy="50" r="2" fill="#A5CE00" opacity="0.4" />
    </svg>
    <p className="text-[#6B7280] text-sm font-medium">No results available yet</p>
    <p className="text-[#9CA3AF] text-xs mt-1">Judges need to submit their scores first</p>
  </div>
);

const MEDAL_ICONS = {
  1: `${ICON_BASE}/2583/2583344.png`,
  2: `${ICON_BASE}/2583/2583319.png`,
  3: `${ICON_BASE}/2583/2583264.png`,
};

const RankBadge = ({ rank }) => {
  if (rank >= 1 && rank <= 3) {
    return (
      <div className="w-12 h-12 flex items-center justify-center">
        <img src={MEDAL_ICONS[rank]} alt={`Rank ${rank}`} className="w-10 h-10 drop-shadow-md" />
      </div>
    );
  }
  return (
    <div className="w-11 h-11 rounded-xl bg-[#F5F6FA] flex items-center justify-center">
      <span className="text-sm font-bold text-[#9CA3AF] font-mono">#{rank}</span>
    </div>
  );
};

export default function Results() {
  // Realtime results via WebSocket (replaces 10s polling)
  const { results, loading, connected: wsConnected } = useRealtimeResults();
  const [exporting, setExporting] = useState(false);
  const [expandedRow, setExpandedRow] = useState(null);
  const [pdfType, setPdfType] = useState('rankings');

  const resultsList = results || [];

  const handleExportCSV = async () => {
    setExporting(true);
    try {
      const response = await api.get('/admin/export/csv', { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', 'hackathon_results.csv');
      document.body.appendChild(link);
      link.click();
      link.remove();
      toast.success('CSV exported successfully');
    } catch (error) {
      toast.error('Failed to export CSV');
    } finally {
      setExporting(false);
    }
  };

  const handleExportPDF = async () => {
    setExporting(true);
    try {
      const response = await api.get('/admin/export/pdf', {
        responseType: 'blob',
        params: { pdf_type: pdfType },
      });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', pdfType === 'scoring' ? 'hackathon_scoring_results.pdf' : 'hackathon_results.pdf');
      document.body.appendChild(link);
      link.click();
      link.remove();
      toast.success(pdfType === 'scoring' ? 'Scoring PDF exported successfully' : 'PDF exported successfully');
    } catch (error) {
      toast.error('Failed to export PDF');
    } finally {
      setExporting(false);
    }
  };

  return (
    <AdminLayout>
      <div data-testid="results-page" className="page-container">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <img src={`${ICON_BASE}/5987/5987898.png`} alt="" className="w-6 h-6 opacity-40" />
              <h2 className="section-title">Results</h2>
            </div>
            <p className="section-subtitle">Final rankings and score exports</p>
            <div className="flex items-center gap-2 mt-1">
              {wsConnected ? (
                <>
                  <div className="w-2 h-2 rounded-full bg-[#A5CE00] animate-pulse-soft" />
                  <span className="text-[10px] text-[#A5CE00] flex items-center gap-1"><Wifi className="w-3 h-3" />Live — realtime updates</span>
                </>
              ) : (
                <>
                  <div className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                  <span className="text-[10px] text-amber-500 flex items-center gap-1"><WifiOff className="w-3 h-3" />Reconnecting…</span>
                </>
              )}
            </div>
          </div>
          <div className="flex gap-2">
            <Button
              data-testid="export-csv-button"
              onClick={handleExportCSV}
              disabled={exporting || resultsList.length === 0}
              variant="outline"
              className="rounded-xl border-[#EBEBEB] hover:border-[#10367D]/20 hover:bg-[#EEF2FF] text-xs"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 mr-1.5" strokeWidth={1.5} />
              CSV
            </Button>
            <select
              data-testid="export-pdf-type"
              value={pdfType}
              onChange={(e) => setPdfType(e.target.value)}
              disabled={exporting || resultsList.length === 0}
              className="h-9 px-3 rounded-xl border border-[#EBEBEB] bg-white text-xs text-[#4B5563] focus:outline-none focus:border-[#10367D] focus:ring-2 focus:ring-[#10367D]/10 transition-all"
            >
              <option value="rankings">Ranking PDF</option>
              <option value="scoring">Scoring Teams PDF</option>
            </select>
            <Button
              data-testid="export-pdf-button"
              onClick={handleExportPDF}
              disabled={exporting || resultsList.length === 0}
              className="bg-[#10367D] hover:bg-[#0d2d6b] text-white rounded-xl text-xs"
            >
              <FileText className="w-3.5 h-3.5 mr-1.5" strokeWidth={1.5} />
              {pdfType === 'scoring' ? 'PDF (Scoring)' : 'PDF'}
            </Button>
          </div>
        </div>

        {loading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="card-clean animate-pulse flex items-center gap-4">
                <div className="w-10 h-10 skeleton rounded-xl" />
                <div className="flex-1">
                  <div className="h-4 skeleton rounded w-1/3 mb-2" />
                  <div className="h-3 skeleton rounded w-1/5" />
                </div>
                <div className="h-6 skeleton rounded w-16" />
              </div>
            ))}
          </div>
        ) : resultsList.length === 0 ? (
          <div className="card-clean">
            <EmptyResults />
          </div>
        ) : (
          <>
            {/* Top 3 Podium */}
            {resultsList.length >= 3 && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4 mb-6 sm:mb-8">
                {/* 2nd Place */}
                <div
                  data-testid={`podium-${resultsList[1].rank}`}
                  className="card-clean relative overflow-hidden border-gray-200 md:mt-6"
                >
                  <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-gray-300 via-gray-400 to-gray-300" />
                  <div className="flex items-center gap-3 mb-3">
                    <RankBadge rank={2} />
                    <span className="text-sm font-mono text-gray-500 font-semibold">2nd Place</span>
                  </div>
                  <h3 className="text-lg font-bold text-[#111827] mb-0.5">{resultsList[1].team.team_name}</h3>
                  <p className="text-xs text-[#6B7280] mb-3">{resultsList[1].team.project_name}</p>
                  <div className="flex items-baseline gap-1">
                    <span className="text-2xl font-bold text-[#10367D] font-mono">{resultsList[1].total_score.toFixed(2)}</span>
                    <span className="text-[10px] text-[#9CA3AF]">points</span>
                  </div>
                </div>

                {/* 1st Place */}
                <div
                  data-testid={`podium-${resultsList[0].rank}`}
                  className="card-clean relative overflow-hidden border-amber-200 shadow-medium"
                >
                  <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-300" />
                  <div className="absolute top-3 right-3">
                    <img src={`${ICON_BASE}/5987/5987898.png`} alt="" className="w-8 h-8 opacity-20 animate-float" />
                  </div>
                  <div className="flex items-center gap-3 mb-3">
                    <RankBadge rank={1} />
                    <span className="text-sm font-mono text-amber-600 font-bold">1st Place</span>
                  </div>
                  <h3 className="text-lg font-bold text-[#111827] mb-0.5">{resultsList[0].team.team_name}</h3>
                  <p className="text-xs text-[#6B7280] mb-3">{resultsList[0].team.project_name}</p>
                  <div className="flex items-baseline gap-1">
                    <span className="text-3xl font-bold text-[#10367D] font-mono">{resultsList[0].total_score.toFixed(2)}</span>
                    <span className="text-[10px] text-[#9CA3AF]">points</span>
                  </div>
                </div>

                {/* 3rd Place */}
                <div
                  data-testid={`podium-${resultsList[2].rank}`}
                  className="card-clean relative overflow-hidden border-orange-200 md:mt-10"
                >
                  <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-orange-300 via-orange-400 to-orange-300" />
                  <div className="flex items-center gap-3 mb-3">
                    <RankBadge rank={3} />
                    <span className="text-sm font-mono text-orange-500 font-semibold">3rd Place</span>
                  </div>
                  <h3 className="text-lg font-bold text-[#111827] mb-0.5">{resultsList[2].team.team_name}</h3>
                  <p className="text-xs text-[#6B7280] mb-3">{resultsList[2].team.project_name}</p>
                  <div className="flex items-baseline gap-1">
                    <span className="text-2xl font-bold text-[#10367D] font-mono">{resultsList[2].total_score.toFixed(2)}</span>
                    <span className="text-[10px] text-[#9CA3AF]">points</span>
                  </div>
                </div>
              </div>
            )}

            {/* Full Results */}
            <div className="card-clean p-0 overflow-hidden">
              <div className="px-5 py-4 border-b border-[#EBEBEB] bg-[#FAFBFE]">
                <h3 className="text-sm font-semibold text-[#111827]">Complete Rankings</h3>
              </div>
              <div className="divide-y divide-[#F5F6FA]">
                {resultsList.map((result) => (
                  <div
                    key={result.team.id}
                    data-testid={`result-row-${result.team.id}`}
                  >
                    <div
                      className="px-4 sm:px-5 py-3 sm:py-4 flex items-center gap-3 sm:gap-4 hover:bg-[#FAFBFE] transition-colors cursor-pointer"
                      onClick={() => setExpandedRow(expandedRow === result.team.id ? null : result.team.id)}
                    >
                      <RankBadge rank={result.rank} />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-[#111827]">{result.team.team_name}</p>
                        <p className="text-xs text-[#9CA3AF]">{result.team.project_name}</p>
                      </div>
                      <div className="text-right flex items-center gap-2 sm:gap-3 flex-shrink-0">
                        <span className="text-base sm:text-lg font-bold text-[#10367D] font-mono">{result.total_score.toFixed(2)}</span>
                        {expandedRow === result.team.id ? (
                          <ChevronUp className="w-4 h-4 text-[#9CA3AF]" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-[#9CA3AF]" />
                        )}
                      </div>
                    </div>

                    {/* Expanded breakdown */}
                    {expandedRow === result.team.id && (
                      <div className="px-4 sm:px-5 pb-4 animate-page-in">
                        <div className="sm:ml-14 p-3 sm:p-4 rounded-xl bg-[#FAFBFE] space-y-3">
                          <div>
                            <p className="text-[10px] font-semibold text-[#9CA3AF] uppercase tracking-wider mb-2">
                              Criteria Scores (Average)
                            </p>
                            {Object.entries(result.criterion_scores).map(([id, criterion]) => (
                              <div key={id} className="flex items-center justify-between mb-1.5">
                                <span className="text-xs text-[#4B5563]">{criterion.name}</span>
                                <div className="flex items-center gap-2">
                                  <div className="w-20 h-1 bg-[#EBEBEB] rounded-full overflow-hidden">
                                    <div
                                      className="h-full bg-[#A5CE00] rounded-full"
                                      style={{ width: `${(criterion.average / criterion.max_points) * 100}%` }}
                                    />
                                  </div>
                                  <span className="text-xs font-mono font-semibold text-[#111827] w-16 text-right">
                                    {criterion.average.toFixed(2)}/{criterion.max_points}
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                          {Object.keys(result.judge_scores).length > 0 && (
                            <div className="pt-3 border-t border-[#EBEBEB]">
                              <p className="text-[10px] font-semibold text-[#9CA3AF] uppercase tracking-wider mb-2">
                                Judge Scores
                              </p>
                              {Object.entries(result.judge_scores).map(([judge, data]) => (
                                <div key={judge} className="mb-3">
                                  <div className="flex justify-between">
                                    <span className="text-xs font-medium text-[#4B5563]">{judge}</span>
                                    <span className="text-xs font-mono font-semibold text-[#111827]">
                                      {data.total.toFixed(2)}
                                    </span>
                                  </div>
                                  {data.remarks.length > 0 && (
                                    <div className="mt-1.5 space-y-1">
                                      {data.remarks.map((r, i) => (
                                        <div key={i} className="flex gap-2 items-start">
                                          <span className="text-[10px] font-semibold text-[#10367D] bg-[#EEF2FF] px-1.5 py-0.5 rounded flex-shrink-0">{r.criterion || r}</span>
                                          <p className="text-xs text-[#6B7280] italic leading-relaxed">"{r.text || r}"</p>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </AdminLayout>
  );
}