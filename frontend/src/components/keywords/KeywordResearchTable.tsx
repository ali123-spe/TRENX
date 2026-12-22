import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Bookmark,
  Download,
  ExternalLink,
  GitCompare,
  Minus,
  Search,
  TrendingUp,
} from 'lucide-react';
import type { DiscoveredKeyword, KeywordCategory, SearchIntent } from '../../types';
import { Badge, Button, Input, Select } from '../ui';

export interface EnrichedTrendState {
  status: 'loading' | 'ok' | 'unavailable';
  latestInterest: number | null;
  direction: 'rising' | 'stable' | 'declining' | null;
  reason?: string;
}

interface KeywordResearchTableProps {
  keywords: DiscoveredKeyword[];
  country: string;
  trendsMap: Record<string, EnrichedTrendState>;
  onFetchTrend: (keyword: string) => void;
  onSaveKeyword: (kw: DiscoveredKeyword) => void;
  savingKeyword?: string | null;
}

type SortField = 'keyword' | 'category' | 'intent' | 'relevance_score' | 'trends_interest';

const CATEGORY_LABEL: Record<KeywordCategory, string> = {
  primary: 'Primary',
  secondary: 'Secondary',
  long_tail: 'Long-Tail',
  related: 'Related',
  question: 'Question',
};

function sanitizeCsvCell(val: unknown): string {
  const raw = val === null || val === undefined ? '' : String(val);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export const KeywordResearchTable: React.FC<KeywordResearchTableProps> = ({
  keywords,
  country,
  trendsMap,
  onFetchTrend,
  onSaveKeyword,
  savingKeyword,
}) => {
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useState('');
  const [intentFilter, setIntentFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [sortField, setSortField] = useState<SortField>('relevance_score');
  const [sortAsc, setSortAsc] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(field === 'keyword');
    }
  };

  const toggleSelect = (kw: string) => {
    setSelected((prev) => {
      if (prev.includes(kw)) return prev.filter((item) => item !== kw);
      if (prev.length >= 5) return prev;
      return [...prev, kw];
    });
  };

  const filteredAndSorted = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = keywords.filter((item) => {
      if (intentFilter !== 'all' && item.intent !== (intentFilter as SearchIntent)) return false;
      if (categoryFilter !== 'all' && item.category !== (categoryFilter as KeywordCategory)) {
        return false;
      }
      if (q && !item.keyword.toLowerCase().includes(q)) return false;
      return true;
    });

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortField === 'keyword') cmp = a.keyword.localeCompare(b.keyword);
      else if (sortField === 'category') cmp = a.category.localeCompare(b.category);
      else if (sortField === 'intent') cmp = a.intent.localeCompare(b.intent);
      else if (sortField === 'relevance_score') cmp = a.relevance_score - b.relevance_score;
      else if (sortField === 'trends_interest') {
        const aVal = trendsMap[a.keyword]?.latestInterest ?? -1;
        const bVal = trendsMap[b.keyword]?.latestInterest ?? -1;
        cmp = aVal - bVal;
      }
      return sortAsc ? cmp : -cmp;
    });
  }, [keywords, searchTerm, intentFilter, categoryFilter, sortField, sortAsc, trendsMap]);

  const handleExportCsv = () => {
    const headers = [
      'Keyword',
      'Keyword Type',
      'Search Intent',
      'AI Relevance (%)',
      'Trends Relative Interest (0-100)',
      'Trend Direction',
      'Source',
    ];
    const rows = filteredAndSorted.map((kw) => {
      const tr = trendsMap[kw.keyword];
      const hasTrends = tr?.status === 'ok';
      return [
        kw.keyword,
        CATEGORY_LABEL[kw.category],
        kw.intent,
        Math.round(kw.relevance_score),
        hasTrends && tr.latestInterest !== null ? tr.latestInterest : 'Unavailable',
        hasTrends && tr.direction ? tr.direction : 'Unavailable',
        hasTrends ? 'AI + Google Trends' : 'AI-Generated',
      ];
    });

    const csv = [
      headers.map(sanitizeCsvCell).join(','),
      ...rows.map((r) => r.map(sanitizeCsvCell).join(',')),
    ].join('\r\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'trenx-discovered-keywords.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCompareSelected = () => {
    if (selected.length < 2) return;
    const params = new URLSearchParams({
      q: selected.join(','),
      geo: country,
    });
    navigate(`/compare?${params.toString()}`);
  };

  const renderDirection = (dir: EnrichedTrendState['direction']) => {
    if (dir === 'rising') {
      return (
        <span className="inline-flex items-center gap-1 text-emerald-400">
          <ArrowUp className="h-3 w-3" /> Rising
        </span>
      );
    }
    if (dir === 'declining') {
      return (
        <span className="inline-flex items-center gap-1 text-rose-400">
          <ArrowDown className="h-3 w-3" /> Declining
        </span>
      );
    }
    if (dir === 'stable') {
      return (
        <span className="inline-flex items-center gap-1 text-gray-300">
          <Minus className="h-3 w-3" /> Stable
        </span>
      );
    }
    return <span className="text-gray-500">—</span>;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-lg border border-[#1F2430] bg-[#101218] p-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="grid flex-1 gap-3 sm:grid-cols-3">
          <div className="relative">
            <Input
              label="Search Results"
              placeholder="Filter keywords..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
            <Search className="pointer-events-none absolute right-3 top-8 h-3.5 w-3.5 text-gray-500" />
          </div>
          <Select
            label="Search Intent"
            value={intentFilter}
            onChange={(e) => setIntentFilter(e.target.value)}
            options={[
              { value: 'all', label: 'All Intents' },
              { value: 'informational', label: 'Informational' },
              { value: 'commercial', label: 'Commercial' },
              { value: 'transactional', label: 'Transactional' },
              { value: 'navigational', label: 'Navigational' },
            ]}
          />
          <Select
            label="Keyword Type"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            options={[
              { value: 'all', label: 'All Types' },
              { value: 'primary', label: 'Primary' },
              { value: 'secondary', label: 'Secondary' },
              { value: 'long_tail', label: 'Long-Tail' },
              { value: 'related', label: 'Related' },
              { value: 'question', label: 'Question' },
            ]}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={selected.length < 2}
            onClick={handleCompareSelected}
            leftIcon={<GitCompare className="h-3.5 w-3.5" />}
          >
            Compare ({selected.length}/5)
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleExportCsv}
            leftIcon={<Download className="h-3.5 w-3.5" />}
          >
            Export CSV
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border border-[#1F2430] bg-[#101218]">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#1F2430] bg-[#0B0D13] text-gray-400">
              <th className="w-9 px-3 py-3">
                <span className="sr-only">Select</span>
              </th>
              <th className="px-3 py-3 font-medium">
                <button
                  type="button"
                  onClick={() => toggleSort('keyword')}
                  className="inline-flex items-center gap-1 hover:text-white"
                >
                  Keyword <ArrowUpDown className="h-3 w-3" />
                </button>
              </th>
              <th className="px-3 py-3 font-medium">
                <button
                  type="button"
                  onClick={() => toggleSort('category')}
                  className="inline-flex items-center gap-1 hover:text-white"
                >
                  Keyword Type <ArrowUpDown className="h-3 w-3" />
                </button>
              </th>
              <th className="px-3 py-3 font-medium">
                <button
                  type="button"
                  onClick={() => toggleSort('intent')}
                  className="inline-flex items-center gap-1 hover:text-white"
                >
                  Search Intent <ArrowUpDown className="h-3 w-3" />
                </button>
              </th>
              <th className="px-3 py-3 font-medium">
                <button
                  type="button"
                  onClick={() => toggleSort('relevance_score')}
                  className="inline-flex items-center gap-1 hover:text-white"
                >
                  Relevance <ArrowUpDown className="h-3 w-3" />
                </button>
              </th>
              <th className="px-3 py-3 font-medium">
                <button
                  type="button"
                  onClick={() => toggleSort('trends_interest')}
                  className="inline-flex items-center gap-1 hover:text-white"
                >
                  Trends Interest <ArrowUpDown className="h-3 w-3" />
                </button>
              </th>
              <th className="px-3 py-3 font-medium">Trend Direction</th>
              <th className="px-3 py-3 font-medium">Source</th>
              <th className="px-3 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1F2430]">
            {filteredAndSorted.map((kw) => {
              const trend = trendsMap[kw.keyword];
              const isSelected = selected.includes(kw.keyword);
              return (
                <tr key={kw.keyword} className="hover:bg-[#141821] transition-colors">
                  <td className="px-3 py-3">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      disabled={!isSelected && selected.length >= 5}
                      onChange={() => toggleSelect(kw.keyword)}
                      aria-label={`Select ${kw.keyword} for comparison`}
                      className="h-3.5 w-3.5 rounded border-[#2A303E] bg-[#090A0F] accent-indigo-500"
                    />
                  </td>
                  <td className="px-3 py-3">
                    <Link
                      to={`/trends?q=${encodeURIComponent(kw.keyword)}&geo=${encodeURIComponent(country)}&intent=${encodeURIComponent(kw.intent)}`}
                      className="font-medium text-gray-100 hover:text-indigo-300"
                    >
                      {kw.keyword}
                    </Link>
                    <p className="mt-0.5 max-w-xs truncate text-[11px] text-gray-500">
                      {kw.rationale}
                    </p>
                  </td>
                  <td className="px-3 py-3">
                    <Badge variant="default">{CATEGORY_LABEL[kw.category]}</Badge>
                  </td>
                  <td className="px-3 py-3">
                    <Badge variant="accent">{kw.intent}</Badge>
                  </td>
                  <td className="px-3 py-3 font-mono text-indigo-300 tabular-nums">
                    {Math.round(kw.relevance_score)}%
                  </td>
                  <td className="px-3 py-3 font-mono tabular-nums">
                    {trend?.status === 'loading' ? (
                      <span className="text-gray-400">Loading...</span>
                    ) : trend?.status === 'ok' && trend.latestInterest !== null ? (
                      <span className="text-cyan-300">{trend.latestInterest}/100</span>
                    ) : trend?.status === 'unavailable' ? (
                      <span className="text-amber-400" title={trend.reason}>
                        Unavailable
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onFetchTrend(kw.keyword)}
                        className="inline-flex items-center gap-1 rounded border border-[#252B3B] bg-[#0B0D13] px-2 py-0.5 text-[11px] text-gray-300 hover:border-cyan-500/40 hover:text-white"
                      >
                        <TrendingUp className="h-3 w-3 text-cyan-400" />
                        Check
                      </button>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    {trend?.status === 'ok' ? renderDirection(trend.direction) : <span className="text-gray-500">—</span>}
                  </td>
                  <td className="px-3 py-3">
                    {trend?.status === 'ok' ? (
                      <Badge variant="measured">AI + Trends</Badge>
                    ) : (
                      <Badge variant="ai">AI-Generated</Badge>
                    )}
                  </td>
                  <td className="px-3 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={kw.is_saved || savingKeyword === kw.keyword}
                        onClick={() => onSaveKeyword(kw)}
                        className="inline-flex items-center gap-1 rounded border border-[#252B3B] bg-[#0B0D13] px-2 py-1 text-[11px] text-gray-300 hover:border-indigo-500/50 hover:text-white disabled:opacity-50"
                        title="Save keyword"
                      >
                        <Bookmark className="h-3 w-3" />
                        {kw.is_saved ? 'Saved' : 'Save'}
                      </button>
                      <Link
                        to={`/trends?q=${encodeURIComponent(kw.keyword)}&geo=${encodeURIComponent(country)}&intent=${encodeURIComponent(kw.intent)}`}
                        className="inline-flex items-center gap-1 rounded border border-[#252B3B] bg-[#0B0D13] px-2 py-1 text-[11px] text-gray-300 hover:border-indigo-500/50 hover:text-white"
                        title="Open Keyword Dashboard"
                      >
                        <ExternalLink className="h-3 w-3" />
                        Dashboard
                      </Link>
                    </div>
                  </td>
                </tr>
              );
            })}
            {filteredAndSorted.length === 0 && (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-xs text-gray-500">
                  No keywords match the current search or filter criteria.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
