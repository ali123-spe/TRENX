import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { GitCompare, Plus, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type {
  RegionInterestPoint,
  TrendsPayload,
  TrendsSearchType,
  TrendsTimeframe,
  TrendTimePoint,
} from '../types';
import {
  Badge,
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorBanner,
  Input,
  Select,
  UnavailableBanner,
} from '../components/ui';
import { InterestOverTimeChart, RegionInterestChart } from '../components/charts/TrendsCharts';

interface CompareResponse {
  keywords: string[];
  timeframe: TrendsTimeframe;
  geo: string;
  interest_over_time: TrendsPayload<TrendTimePoint[]>;
  interest_by_region: TrendsPayload<RegionInterestPoint[]>;
}

export const ComparePage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const initialParam = searchParams.get('q');
  const initialGeo = searchParams.get('geo') ?? 'US';
  const initialList = initialParam
    ? initialParam
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 5)
    : ['', ''];

  const [keywords, setKeywords] = useState<string[]>(
    initialList.length >= 2 ? initialList : ['', '']
  );
  const [timeframe, setTimeframe] = useState<TrendsTimeframe>('today 12-m');
  const [geo, setGeo] = useState(initialGeo);
  const [gprop, setGprop] = useState<TrendsSearchType>('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<CompareResponse | null>(null);

  const runComparison = async (kwList: string[]) => {
    const seen = new Set<string>();
    const unique: string[] = [];
    for (const raw of kwList) {
      const trimmed = raw.trim();
      const key = trimmed.toLowerCase();
      if (trimmed && !seen.has(key)) {
        seen.add(key);
        unique.push(trimmed);
      }
    }
    if (unique.length < 2) {
      setError('Enter at least 2 unique keywords to compare.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<CompareResponse>('/trends/compare', {
        method: 'POST',
        body: JSON.stringify({
          keywords: unique.slice(0, 5),
          timeframe,
          geo,
          cat: 0,
          gprop,
        }),
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Comparison failed.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialList.length >= 2 && initialList.every(Boolean)) {
      runComparison(initialList);
    }
  }, []);

  const addSlot = () => {
    if (keywords.length < 5) setKeywords([...keywords, '']);
  };

  const removeSlot = (idx: number) => {
    if (keywords.length > 2) {
      setKeywords(keywords.filter((_, i) => i !== idx));
    }
  };

  const updateSlot = (idx: number, val: string) => {
    setKeywords(keywords.map((k, i) => (i === idx ? val : k)));
  };

  const handleCompare = async (e: React.FormEvent) => {
    e.preventDefault();
    await runComparison(keywords);
  };

  const iotPoints = data?.interest_over_time.data ?? [];

  const getAverage = (kw: string) => {
    if (!iotPoints.length) return null;
    const sum = iotPoints.reduce((acc, p) => acc + (p.values[kw] ?? 0), 0);
    return Math.round(sum / iotPoints.length);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-white">Compare Keywords</h1>
          <p className="text-xs text-gray-400">
            Side-by-side relative search interest comparison for up to 5 keywords.
          </p>
        </div>
        <Badge variant="measured">Max 5 Keywords</Badge>
      </div>

      <Card>
        <form onSubmit={handleCompare} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {keywords.map((kw, idx) => (
              <div key={idx} className="relative">
                <Input
                  label={`Keyword ${idx + 1}`}
                  placeholder="Enter keyword..."
                  value={kw}
                  onChange={(e) => updateSlot(idx, e.target.value)}
                />
                {keywords.length > 2 && (
                  <button
                    type="button"
                    onClick={() => removeSlot(idx)}
                    className="absolute right-2 top-0 text-gray-500 hover:text-red-400"
                    aria-label="Remove keyword"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-end justify-between gap-3 pt-1">
            <div className="flex flex-wrap gap-3">
              <Select
                label="Timeframe"
                value={timeframe}
                onChange={(e) => setTimeframe(e.target.value as TrendsTimeframe)}
                options={[
                  { value: 'now 1-d', label: 'Past 24 Hours' },
                  { value: 'now 7-d', label: 'Past 7 Days' },
                  { value: 'today 1-m', label: 'Past 30 Days' },
                  { value: 'today 3-m', label: 'Past 3 Months' },
                  { value: 'today 6-m', label: 'Past 6 Months' },
                  { value: 'today 12-m', label: 'Past 12 Months' },
                ]}
              />
              <Select
                label="Country"
                value={geo}
                onChange={(e) => setGeo(e.target.value)}
                options={[
                  { value: '', label: 'Worldwide' },
                  { value: 'US', label: 'United States' },
                  { value: 'GB', label: 'United Kingdom' },
                  { value: 'IN', label: 'India' },
                  { value: 'CA', label: 'Canada' },
                  { value: 'AU', label: 'Australia' },
                ]}
              />
              <Select
                label="Search Type"
                value={gprop}
                onChange={(e) => setGprop(e.target.value as TrendsSearchType)}
                options={[
                  { value: '', label: 'Web Search' },
                  { value: 'images', label: 'Image Search' },
                  { value: 'news', label: 'News Search' },
                  { value: 'youtube', label: 'YouTube Search' },
                  { value: 'froogle', label: 'Google Shopping' },
                ]}
              />
            </div>

            <div className="flex items-center gap-2">
              {keywords.length < 5 && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={addSlot}
                  leftIcon={<Plus className="h-3.5 w-3.5" />}
                >
                  Add Keyword
                </Button>
              )}
              <Button
                type="submit"
                isLoading={loading}
                leftIcon={<GitCompare className="h-3.5 w-3.5" />}
              >
                Compare
              </Button>
            </div>
          </div>
        </form>
      </Card>

      {error && <ErrorBanner message={error} />}

      {data ? (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {data.keywords.map((kw) => {
              const avg = getAverage(kw);
              return (
                <Card key={kw} padding="sm">
                  <p className="truncate text-xs font-medium text-gray-400">{kw}</p>
                  <p className="mt-1.5 text-xl font-semibold text-white tabular-nums">
                    {avg !== null ? `${avg} / 100` : 'Unavailable'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-gray-500">Avg. relative interest</p>
                </Card>
              );
            })}
          </div>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Combined Interest Over Time</CardTitle>
                <CardDescription>
                  Retrieved {new Date(data.interest_over_time.retrieved_at).toLocaleString()}
                </CardDescription>
              </div>
              <Badge variant="measured">0–100 Relative Scale</Badge>
            </CardHeader>
            {data.interest_over_time.status === 'ok' && iotPoints.length > 0 ? (
              <InterestOverTimeChart points={iotPoints} keywords={data.keywords} height={320} />
            ) : (
              <UnavailableBanner
                reason={data.interest_over_time.reason || 'Comparison timeline unavailable.'}
                retrievedAt={data.interest_over_time.retrieved_at}
              />
            )}
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Regional Comparison</CardTitle>
                <CardDescription>Relative interest across top geographic regions</CardDescription>
              </div>
            </CardHeader>
            {data.interest_by_region.status === 'ok' &&
            (data.interest_by_region.data?.length ?? 0) > 0 ? (
              <RegionInterestChart
                regions={data.interest_by_region.data!}
                keywords={data.keywords}
                height={320}
              />
            ) : (
              <UnavailableBanner
                reason={data.interest_by_region.reason || 'Regional comparison unavailable.'}
                retrievedAt={data.interest_by_region.retrieved_at}
              />
            )}
          </Card>
        </div>
      ) : (
        <EmptyState
          icon={<GitCompare className="h-5 w-5" />}
          title="Compare up to five keywords"
          description="Enter 2 to 5 keywords above to view combined interest-over-time lines and regional differences."
        />
      )}
    </div>
  );
};
