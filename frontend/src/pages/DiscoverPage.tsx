import React, { useEffect, useMemo, useState } from 'react';
import { Sparkles, Globe, FileText, Hash, Tag, TrendingUp, Factory } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useProject } from '../contexts/ProjectContext';
import type { DiscoveredKeyword, KeywordAnalyticsBundle } from '../types';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorBanner,
  Input,
  Select,
  Textarea,
} from '../components/ui';
import {
  KeywordResearchTable,
  type EnrichedTrendState,
} from '../components/keywords/KeywordResearchTable';

type InputMode = 'article' | 'topic' | 'seed_keyword' | 'url';

interface IndustryProfile {
  id: string;
  name: string;
  description: string;
  focusAreas: string[];
  prioritizeB2BIntent: boolean;
}

const FALLBACK_PROFILES: IndustryProfile[] = [
  {
    id: 'ingsol-industrial',
    name: 'INGSOL — Industrial & Manufacturing',
    description:
      'B2B industrial technology, factory automation, packaging, energy, and smart manufacturing.',
    focusAreas: [
      'Industrial Automation',
      'Flexible Packaging Manufacturing',
      'SCADA and MES',
      'Industrial IoT',
      'Digital Transformation',
      'Industrial AI',
      'Predictive Maintenance',
      'Industrial Solar',
    ],
    prioritizeB2BIntent: true,
  },
  {
    id: 'custom',
    name: 'Custom Industry',
    description: 'Specify a custom industry or vertical manually.',
    focusAreas: [],
    prioritizeB2BIntent: false,
  },
];

interface DiscoverResponse {
  source_origin: 'ai_generated';
  provider: string;
  model: string;
  generated_at: string;
  extracted_title: string | null;
  main_topic?: string;
  missing_opportunities?: string[];
  content_gaps?: string[];
  industry_profile?: {
    id: string;
    name: string;
    focusAreas: string[];
  };
  keywords: DiscoveredKeyword[];
}

function computeDirection(values: number[]): 'rising' | 'stable' | 'declining' | null {
  if (values.length < 4) return null;
  const mid = Math.floor(values.length / 2);
  const firstAvg = values.slice(0, mid).reduce((a, b) => a + b, 0) / mid;
  const secondAvg = values.slice(mid).reduce((a, b) => a + b, 0) / (values.length - mid);
  if (secondAvg - firstAvg >= 5) return 'rising';
  if (firstAvg - secondAvg >= 5) return 'declining';
  return 'stable';
}

export const DiscoverPage: React.FC = () => {
  const { activeProjectId } = useProject();
  const [mode, setMode] = useState<InputMode>('article');
  const [content, setContent] = useState('');
  const [country, setCountry] = useState('IN');
  const [language, setLanguage] = useState('en');
  const [profiles, setProfiles] = useState<IndustryProfile[]>(FALLBACK_PROFILES);
  const [profileId, setProfileId] = useState('ingsol-industrial');
  const [selectedFocusAreas, setSelectedFocusAreas] = useState<string[]>(
    FALLBACK_PROFILES[0].focusAreas
  );
  const [customIndustry, setCustomIndustry] = useState('');

  useEffect(() => {
    apiRequest<{ profiles: IndustryProfile[] }>('/discover/profiles')
      .then((res) => {
        if (res.profiles?.length) {
          setProfiles(res.profiles);
          const def = res.profiles.find((p) => p.id === 'ingsol-industrial') ?? res.profiles[0];
          setProfileId(def.id);
          setSelectedFocusAreas(def.focusAreas);
        }
      })
      .catch(() => null);
  }, []);

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === profileId) ?? profiles[0],
    [profiles, profileId]
  );

  const toggleFocusArea = (area: string) => {
    setSelectedFocusAreas((prev) =>
      prev.includes(area) ? prev.filter((a) => a !== area) : [...prev, area]
    );
  };

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DiscoverResponse | null>(null);
  const [savingKw, setSavingKw] = useState<string | null>(null);
  const [trendsMap, setTrendsMap] = useState<Record<string, EnrichedTrendState>>({});

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) return;
    setLoading(true);
    setError(null);
    setTrendsMap({});
    try {
      const res = await apiRequest<DiscoverResponse>('/discover', {
        method: 'POST',
        body: JSON.stringify({
          sourceType: mode,
          content,
          country,
          language,
          industryProfileId: profileId,
          industryFocusAreas: selectedFocusAreas,
          industry: profileId === 'custom' ? customIndustry : activeProfile.name,
          projectId: activeProjectId,
        }),
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Keyword discovery failed.');
    } finally {
      setLoading(false);
    }
  };

  const fetchTrendForKeyword = async (kw: string) => {
    setTrendsMap((prev) => ({
      ...prev,
      [kw]: { status: 'loading', latestInterest: null, direction: null },
    }));
    try {
      const bundle = await apiRequest<KeywordAnalyticsBundle>('/trends/keyword-bundle', {
        method: 'POST',
        body: JSON.stringify({
          keyword: kw,
          timeframe: 'today 12-m',
          geo: country,
          cat: 0,
          gprop: '',
        }),
      });
      if (bundle.interest_over_time.status === 'ok' && bundle.interest_over_time.data?.length) {
        const series = bundle.interest_over_time.data.map((p) => p.values[kw] ?? 0);
        setTrendsMap((prev) => ({
          ...prev,
          [kw]: {
            status: 'ok',
            latestInterest: series[series.length - 1],
            direction: computeDirection(series),
          },
        }));
      } else {
        setTrendsMap((prev) => ({
          ...prev,
          [kw]: {
            status: 'unavailable',
            latestInterest: null,
            direction: null,
            reason: bundle.interest_over_time.reason || 'Unavailable',
          },
        }));
      }
    } catch {
      setTrendsMap((prev) => ({
        ...prev,
        [kw]: {
          status: 'unavailable',
          latestInterest: null,
          direction: null,
          reason: 'Trends service unreachable',
        },
      }));
    }
  };

  const handleEnrichTopTrends = async () => {
    if (!result) return;
    const top5 = result.keywords.slice(0, 5);
    for (const item of top5) {
      if (!trendsMap[item.keyword]) {
        await fetchTrendForKeyword(item.keyword);
      }
    }
  };

  const handleSaveKeyword = async (kw: DiscoveredKeyword) => {
    if (!kw.id && !activeProjectId) {
      setError('Select a research project in the top bar (and sign in) to save keywords.');
      return;
    }
    setSavingKw(kw.keyword);
    try {
      await apiRequest('/workspace/keywords/save', {
        method: 'POST',
        body: JSON.stringify({
          keywordId: kw.id,
          projectId: activeProjectId,
          keyword: kw.keyword,
          category: kw.category,
          intent: kw.intent,
          relevance_score: kw.relevance_score,
          is_saved: true,
        }),
      });
      setResult((prev) =>
        prev
          ? {
              ...prev,
              keywords: prev.keywords.map((item) =>
                item.keyword === kw.keyword ? { ...item, is_saved: true } : item
              ),
            }
          : null
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save keyword.');
    } finally {
      setSavingKw(null);
    }
  };

  const modeTabs: Array<{ id: InputMode; label: string; icon: React.ReactNode }> = [
    { id: 'article', label: 'Paste Content', icon: <FileText className="h-3.5 w-3.5" /> },
    { id: 'url', label: 'Website URL', icon: <Globe className="h-3.5 w-3.5" /> },
    { id: 'seed_keyword', label: 'Seed Keyword', icon: <Hash className="h-3.5 w-3.5" /> },
    { id: 'topic', label: 'Topic', icon: <Tag className="h-3.5 w-3.5" /> },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-white">Discover</h1>
          <p className="text-xs text-gray-400">
            Extract AI-classified SEO keywords, content gaps, and measured Google Trends interest.
          </p>
        </div>
        <Badge variant="ai">AI-Powered Discovery</Badge>
      </div>

      <Card>
        <form onSubmit={handleAnalyze} className="space-y-5">
          <div className="flex flex-wrap gap-2 border-b border-[#1F2430] pb-4">
            {modeTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setMode(tab.id);
                  setContent('');
                }}
                className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                  mode === tab.id
                    ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-200'
                    : 'border-[#252B3B] bg-[#0B0D13] text-gray-400 hover:text-gray-200'
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </div>

          {mode === 'article' ? (
            <Textarea
              label="Paste Complete Article Content"
              rows={7}
              placeholder="Paste your article draft, blog post, or landing page copy..."
              value={content}
              onChange={(e) => setContent(e.target.value)}
              required
            />
          ) : (
            <Input
              label={
                mode === 'url'
                  ? 'Website URL (Public HTTP / HTTPS)'
                  : mode === 'topic'
                  ? 'Topic'
                  : 'Seed Keyword'
              }
              type={mode === 'url' ? 'url' : 'text'}
              placeholder={
                mode === 'url'
                  ? 'https://example.com/blog/ai-seo-strategy'
                  : mode === 'topic'
                  ? 'e.g. Enterprise B2B Cloud Security'
                  : 'e.g. predictive seo analytics'
              }
              value={content}
              onChange={(e) => setContent(e.target.value)}
              required
            />
          )}

          <div className="grid gap-4 sm:grid-cols-3">
            <Select
              label="Target Country"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              options={[
                { value: 'IN', label: 'India (IN)' },
                { value: 'US', label: 'United States (US)' },
                { value: 'GB', label: 'United Kingdom (GB)' },
                { value: 'CA', label: 'Canada (CA)' },
                { value: 'AU', label: 'Australia (AU)' },
                { value: 'DE', label: 'Germany (DE)' },
                { value: 'AE', label: 'United Arab Emirates (AE)' },
              ]}
            />
            <Select
              label="Language"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              options={[
                { value: 'en', label: 'English (en)' },
                { value: 'es', label: 'Spanish (es)' },
                { value: 'fr', label: 'French (fr)' },
                { value: 'de', label: 'German (de)' },
                { value: 'ar', label: 'Arabic (ar)' },
              ]}
            />
            <Select
              label="Industry Intelligence Profile"
              value={profileId}
              onChange={(e) => {
                const nextId = e.target.value;
                setProfileId(nextId);
                const found = profiles.find((p) => p.id === nextId);
                setSelectedFocusAreas(found?.focusAreas ?? []);
              }}
              options={profiles.map((p) => ({ value: p.id, label: p.name }))}
            />
          </div>

          {profileId === 'custom' ? (
            <Input
              label="Custom Industry / Vertical"
              value={customIndustry}
              onChange={(e) => setCustomIndustry(e.target.value)}
              placeholder="e.g. FinTech, Healthcare, Logistics"
            />
          ) : (
            <div className="rounded-md border border-[#1F2430] bg-[#0B0D13] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-200">
                  <Factory className="h-3.5 w-3.5 text-indigo-400" />
                  Active Focus Areas ({selectedFocusAreas.length}/{activeProfile.focusAreas.length})
                </span>
                {activeProfile.prioritizeB2BIntent && (
                  <Badge variant="accent">B2B Industrial Intent Priority</Badge>
                )}
              </div>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {activeProfile.focusAreas.map((area) => {
                  const active = selectedFocusAreas.includes(area);
                  return (
                    <button
                      key={area}
                      type="button"
                      onClick={() => toggleFocusArea(area)}
                      className={`rounded border px-2 py-1 text-[11px] font-medium transition-colors ${
                        active
                          ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-200'
                          : 'border-[#252B3B] bg-[#101218] text-gray-500 hover:text-gray-300'
                      }`}
                    >
                      {area}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between pt-1">
            <p className="text-[11px] text-gray-500">
              {activeProjectId
                ? 'Results will be saved to the active project.'
                : 'Tip: Select a project in the top bar to auto-save discovered keywords.'}
            </p>
            <Button
              type="submit"
              isLoading={loading}
              leftIcon={<Sparkles className="h-3.5 w-3.5" />}
            >
              Analyze &amp; Discover
            </Button>
          </div>
        </form>
      </Card>

      {error && <ErrorBanner message={error} />}

      {result ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="ai">
                AI-Generated ({result.provider} / {result.model})
              </Badge>
              {result.main_topic && (
                <span className="text-xs text-gray-300">
                  Topic: <strong className="text-white">{result.main_topic}</strong>
                </span>
              )}
              {result.extracted_title && (
                <span className="text-xs text-gray-400">• Page: {result.extracted_title}</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleEnrichTopTrends}
                leftIcon={<TrendingUp className="h-3.5 w-3.5 text-cyan-400" />}
              >
                Check Trends (Top 5)
              </Button>
            </div>
          </div>

          {((result.missing_opportunities && result.missing_opportunities.length > 0) ||
            (result.content_gaps && result.content_gaps.length > 0)) && (
            <div className="grid gap-4 lg:grid-cols-2">
              {result.missing_opportunities && result.missing_opportunities.length > 0 && (
                <Card padding="sm">
                  <CardHeader className="pb-2">
                    <CardTitle>Missing Keyword Opportunities</CardTitle>
                    <Badge variant="ai">AI-Generated</Badge>
                  </CardHeader>
                  <ul className="list-disc space-y-1 pl-5 text-xs text-gray-300">
                    {result.missing_opportunities.map((opp, idx) => (
                      <li key={idx}>{opp}</li>
                    ))}
                  </ul>
                </Card>
              )}
              {result.content_gaps && result.content_gaps.length > 0 && (
                <Card padding="sm">
                  <CardHeader className="pb-2">
                    <CardTitle>Identified Content Gaps</CardTitle>
                    <Badge variant="ai">AI-Generated</Badge>
                  </CardHeader>
                  <ul className="list-disc space-y-1 pl-5 text-xs text-gray-300">
                    {result.content_gaps.map((gap, idx) => (
                      <li key={idx}>{gap}</li>
                    ))}
                  </ul>
                </Card>
              )}
            </div>
          )}

          <KeywordResearchTable
            keywords={result.keywords}
            country={country}
            trendsMap={trendsMap}
            onFetchTrend={fetchTrendForKeyword}
            onSaveKeyword={handleSaveKeyword}
            savingKeyword={savingKw}
          />
        </div>
      ) : (
        <EmptyState
          icon={<Sparkles className="h-5 w-5" />}
          title="Ready to analyze content"
          description="Submit pasted content, a public website URL, or a seed keyword above to populate the keyword research table."
        />
      )}
    </div>
  );
};
