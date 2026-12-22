import React, { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Search, TrendingUp, Clock, Globe, Sparkles, Lightbulb } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type {
  KeywordAnalyticsBundle,
  SeoInsightsResult,
  TrendsSearchType,
  TrendsTimeframe,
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
  Skeleton,
  UnavailableBanner,
} from '../components/ui';
import { InterestOverTimeChart, RegionInterestChart } from '../components/charts/TrendsCharts';

interface Capabilities {
  provider: string;
  timeframes: Array<{ value: string; label: string; supported: boolean }>;
  search_types: Array<{ value: string; label: string; supported: boolean }>;
  notes: string;
}

export const TrendsPage: React.FC = () => {
  const { keyword: routeKeyword } = useParams<{ keyword?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQuery = routeKeyword ? decodeURIComponent(routeKeyword) : searchParams.get('q') || '';
  const initialGeo = searchParams.get('geo') ?? 'US';
  const initialIntent = searchParams.get('intent') || '';

  const [keyword, setKeyword] = useState(initialQuery);
  const [timeframe, setTimeframe] = useState<TrendsTimeframe>('today 12-m');
  const [geo, setGeo] = useState(initialGeo);
  const [cat, setCat] = useState('0');
  const [gprop, setGprop] = useState<TrendsSearchType>('');

  const [capabilities, setCapabilities] = useState<Capabilities | null>(null);
  const [bundle, setBundle] = useState<KeywordAnalyticsBundle | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [aiInsights, setAiInsights] = useState<SeoInsightsResult | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<Capabilities>('/trends/capabilities')
      .then(setCapabilities)
      .catch(() => null);
  }, []);

  const fetchAiRecommendations = async (kw: string, targetCountry: string) => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await apiRequest<SeoInsightsResult>('/insights', {
        method: 'POST',
        body: JSON.stringify({
          content: `Target SEO keyword: "${kw}". Generate search intent classification, SEO content recommendations, title/meta suggestions, headings, content opportunities, and FAQs for this keyword.`,
          targetKeyword: kw,
          country: targetCountry || 'US',
          language: 'en',
        }),
      });
      setAiInsights(res);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI recommendations unavailable.');
    } finally {
      setAiLoading(false);
    }
  };

  const fetchTrends = async (kw: string) => {
    if (!kw.trim()) return;
    setLoading(true);
    setError(null);
    setAiInsights(null);
    setSearchParams({
      q: kw.trim(),
      geo,
      ...(initialIntent ? { intent: initialIntent } : {}),
    });
    try {
      const res = await apiRequest<KeywordAnalyticsBundle>('/trends/keyword-bundle', {
        method: 'POST',
        body: JSON.stringify({
          keyword: kw.trim(),
          timeframe,
          geo,
          cat: Number(cat) || 0,
          gprop,
        }),
      });
      setBundle(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load keyword trends.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialQuery) {
      fetchTrends(initialQuery);
    }
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchTrends(keyword);
  };

  const iotPoints = bundle?.interest_over_time.data ?? [];
  const latestInterest =
    iotPoints.length > 0 ? iotPoints[iotPoints.length - 1].values[bundle!.keyword] ?? 0 : null;
  const peakInterest =
    iotPoints.length > 0
      ? Math.max(...iotPoints.map((p) => p.values[bundle!.keyword] ?? 0))
      : null;
  const avgInterest =
    iotPoints.length > 0
      ? Math.round(
          iotPoints.reduce((sum, p) => sum + (p.values[bundle!.keyword] ?? 0), 0) / iotPoints.length
        )
      : null;

  const timeframeOptions = capabilities?.timeframes.map((t) => ({
    value: t.value,
    label: t.label,
    disabled: !t.supported,
  })) ?? [
    { value: 'now 1-d', label: 'Past 24 Hours' },
    { value: 'now 7-d', label: 'Past 7 Days' },
    { value: 'today 1-m', label: 'Past 30 Days' },
    { value: 'today 3-m', label: 'Past 3 Months' },
    { value: 'today 6-m', label: 'Past 6 Months' },
    { value: 'today 12-m', label: 'Past 12 Months' },
  ];

  const searchTypeOptions = capabilities?.search_types.map((s) => ({
    value: s.value,
    label: s.label,
    disabled: !s.supported,
  })) ?? [
    { value: '', label: 'Web Search' },
    { value: 'images', label: 'Image Search' },
    { value: 'news', label: 'News Search' },
    { value: 'youtube', label: 'YouTube Search' },
    { value: 'froogle', label: 'Google Shopping' },
  ];

  const displayedIntent = aiInsights?.search_intent || initialIntent;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-white">
            {bundle ? `Keyword Dashboard: ${bundle.keyword}` : 'Keyword Trends'}
          </h1>
          <p className="text-xs text-gray-400">
            Measured Google Trends relative interest (0–100 scale, not monthly search volume).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="measured">Measured Trends Data</Badge>
          {displayedIntent && <Badge variant="accent">Intent: {displayedIntent}</Badge>}
        </div>
      </div>

      <Card>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <Input
                label="Keyword"
                placeholder="Enter a keyword (e.g. ai seo tools)"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                required
              />
            </div>
            <Button type="submit" isLoading={loading} leftIcon={<Search className="h-3.5 w-3.5" />}>
              Analyze Keyword
            </Button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Select
              label="Timeframe"
              value={timeframe}
              onChange={(e) => setTimeframe(e.target.value as TrendsTimeframe)}
              options={timeframeOptions}
            />
            <Select
              label="Country / Region"
              value={geo}
              onChange={(e) => setGeo(e.target.value)}
              options={[
                { value: '', label: 'Worldwide' },
                { value: 'US', label: 'United States (US)' },
                { value: 'GB', label: 'United Kingdom (GB)' },
                { value: 'IN', label: 'India (IN)' },
                { value: 'CA', label: 'Canada (CA)' },
                { value: 'AU', label: 'Australia (AU)' },
                { value: 'DE', label: 'Germany (DE)' },
              ]}
            />
            <Select
              label="Search Category"
              value={cat}
              onChange={(e) => setCat(e.target.value)}
              options={[
                { value: '0', label: 'All Categories' },
                { value: '5', label: 'Computers & Electronics' },
                { value: '12', label: 'Business & Industrial' },
                { value: '18', label: 'Shopping' },
                { value: '7', label: 'Finance' },
                { value: '45', label: 'Health' },
              ]}
            />
            <Select
              label="Search Type"
              value={gprop}
              onChange={(e) => setGprop(e.target.value as TrendsSearchType)}
              options={searchTypeOptions}
            />
          </div>
        </form>
      </Card>

      {error && <ErrorBanner message={error} />}

      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-24" />
          <Skeleton className="h-72" />
        </div>
      ) : bundle ? (
        <div className="space-y-6">
          {/* 1. Keyword Overview */}
          <div className="grid gap-4 sm:grid-cols-4">
            <Card>
              <span className="text-xs text-gray-400">Latest Search Interest</span>
              <div className="mt-2 text-2xl font-semibold text-white tabular-nums">
                {latestInterest !== null ? `${latestInterest} / 100` : 'Unavailable'}
              </div>
              <p className="mt-1 text-[11px] text-gray-500">Relative Google Trends index</p>
            </Card>
            <Card>
              <span className="text-xs text-gray-400">Period Average</span>
              <div className="mt-2 text-2xl font-semibold text-white tabular-nums">
                {avgInterest !== null ? `${avgInterest} / 100` : 'Unavailable'}
              </div>
              <p className="mt-1 text-[11px] text-gray-500">Mean across selected window</p>
            </Card>
            <Card>
              <span className="text-xs text-gray-400">Peak Interest</span>
              <div className="mt-2 text-2xl font-semibold text-white tabular-nums">
                {peakInterest !== null ? `${peakInterest} / 100` : 'Unavailable'}
              </div>
              <p className="mt-1 flex items-center gap-1 text-[11px] text-gray-500">
                <Clock className="h-3 w-3" />
                {new Date(bundle.interest_over_time.retrieved_at).toLocaleString()}
              </p>
            </Card>
            <Card>
              <span className="text-xs text-gray-400">Search Intent</span>
              <div className="mt-2">
                {displayedIntent ? (
                  <Badge variant="accent" className="text-xs">
                    {displayedIntent}
                  </Badge>
                ) : (
                  <span className="text-sm text-gray-400">Run AI Insights below</span>
                )}
              </div>
              <p className="mt-2 text-[11px] text-gray-500">AI-classified user intent</p>
            </Card>
          </div>

          {/* 2. Interest-over-time chart */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Interest Over Time — &ldquo;{bundle.keyword}&rdquo;</CardTitle>
                <CardDescription>
                  Provider: {bundle.interest_over_time.provider}
                  {bundle.interest_over_time.stale
                    ? ` • Cached/Stale (retrieved ${new Date(bundle.interest_over_time.retrieved_at).toLocaleString()})`
                    : bundle.interest_over_time.cached
                    ? ' (cached)'
                    : ''}
                </CardDescription>
              </div>
              <div className="flex items-center gap-1.5">
                {bundle.interest_over_time.status !== 'ok' ? (
                  <Badge variant="danger">UNAVAILABLE</Badge>
                ) : bundle.interest_over_time.stale || bundle.interest_over_time.cached ? (
                  <Badge variant="warning">CACHED</Badge>
                ) : (
                  <Badge variant="success">LIVE</Badge>
                )}
                <Badge variant="measured">0–100 Relative Scale</Badge>
              </div>
            </CardHeader>
            {bundle.interest_over_time.status === 'ok' && iotPoints.length > 0 ? (
              <InterestOverTimeChart points={iotPoints} keywords={[bundle.keyword]} />
            ) : (
              <UnavailableBanner
                reason={bundle.interest_over_time.reason || 'No timeline data available.'}
                retrievedAt={bundle.interest_over_time.retrieved_at}
              />
            )}
          </Card>

          {/* 3. Regional interest chart */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Interest by Region</CardTitle>
                <CardDescription>Top geographic sub-regions by relative interest</CardDescription>
              </div>
              <Globe className="h-4 w-4 text-gray-500" />
            </CardHeader>
            {bundle.interest_by_region.status === 'ok' &&
            (bundle.interest_by_region.data?.length ?? 0) > 0 ? (
              <RegionInterestChart
                regions={bundle.interest_by_region.data!}
                keywords={[bundle.keyword]}
              />
            ) : (
              <UnavailableBanner
                reason={bundle.interest_by_region.reason || 'No regional data available.'}
                retrievedAt={bundle.interest_by_region.retrieved_at}
              />
            )}
          </Card>

          {/* 4, 5, 6. Top related queries, Rising queries, Related topics */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Top &amp; Rising Related Queries</CardTitle>
                  <CardDescription>Searches users also performed</CardDescription>
                </div>
                <Badge variant="measured">Queries</Badge>
              </CardHeader>
              {bundle.related_queries.status === 'ok' && bundle.related_queries.data ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-400">
                      Top Queries
                    </h4>
                    <div className="divide-y divide-[#1F2430]">
                      {bundle.related_queries.data.top.slice(0, 10).map((q) => (
                        <div key={q.query} className="flex justify-between py-1.5 text-xs">
                          <span className="truncate pr-2 text-gray-200">{q.query}</span>
                          <span className="font-mono text-gray-400">{String(q.value)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div>
                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-emerald-400">
                      Rising Queries
                    </h4>
                    <div className="divide-y divide-[#1F2430]">
                      {bundle.related_queries.data.rising.slice(0, 10).map((q) => (
                        <div key={q.query} className="flex justify-between py-1.5 text-xs">
                          <span className="truncate pr-2 text-gray-200">{q.query}</span>
                          <span className="font-mono text-emerald-400">{String(q.value)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <UnavailableBanner
                  reason={bundle.related_queries.reason || 'Related queries unavailable.'}
                  retrievedAt={bundle.related_queries.retrieved_at}
                />
              )}
            </Card>

            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Related Topics</CardTitle>
                  <CardDescription>Associated entities &amp; breakout topics</CardDescription>
                </div>
                <Badge variant="measured">Topics</Badge>
              </CardHeader>
              {bundle.related_topics.status === 'ok' && bundle.related_topics.data ? (
                <div className="space-y-3">
                  <div>
                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-400">
                      Top Topics
                    </h4>
                    <div className="divide-y divide-[#1F2430]">
                      {bundle.related_topics.data.top.slice(0, 8).map((t) => (
                        <div key={t.topic_title} className="flex justify-between py-1.5 text-xs">
                          <span className="truncate pr-2 text-gray-200">
                            {t.topic_title}{' '}
                            <span className="text-gray-500">({t.topic_type})</span>
                          </span>
                          <span className="font-mono text-gray-400">{String(t.value)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <UnavailableBanner
                  reason={bundle.related_topics.reason || 'Related topics unavailable.'}
                  retrievedAt={bundle.related_topics.retrieved_at}
                />
              )}
            </Card>
          </div>

          {/* 7, 8, 9. AI Recommendations & Content Opportunities */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>AI Recommendations &amp; Content Opportunities</CardTitle>
                <CardDescription>
                  AI-generated SEO strategy, title ideas, headings, and content opportunities for &ldquo;{bundle.keyword}&rdquo;
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant="ai">AI-Generated Recommendation</Badge>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  isLoading={aiLoading}
                  onClick={() => fetchAiRecommendations(bundle.keyword, geo)}
                  leftIcon={<Sparkles className="h-3.5 w-3.5" />}
                >
                  {aiInsights ? 'Regenerate' : 'Generate AI Insights'}
                </Button>
              </div>
            </CardHeader>

            {aiError && <ErrorBanner message={aiError} />}

            {aiInsights ? (
              <div className="grid gap-6 lg:grid-cols-2">
                <div className="space-y-4">
                  <div>
                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-400">
                      Content Opportunities &amp; Gaps
                    </h4>
                    <ul className="list-disc space-y-1.5 pl-5 text-xs text-gray-300">
                      {aiInsights.content_gaps.map((gap, i) => (
                        <li key={i}>{gap}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-400">
                      Recommended Headings
                    </h4>
                    <div className="space-y-1.5">
                      {aiInsights.heading_recommendations.map((h, i) => (
                        <div key={i} className="flex items-center gap-2 text-xs text-gray-200">
                          <Badge variant="accent">{h.level}</Badge>
                          <span>{h.text}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="space-y-4">
                  <div>
                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-400">
                      SEO Title Suggestions
                    </h4>
                    <ul className="space-y-1.5 text-xs text-gray-200">
                      {aiInsights.seo_title_suggestions.map((title, i) => (
                        <li key={i} className="rounded border border-[#1F2430] bg-[#0B0D13] px-3 py-2">
                          {title}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-400">
                      FAQ Opportunities
                    </h4>
                    <ul className="space-y-1.5 text-xs text-gray-300">
                      {aiInsights.faq_suggestions.map((faq, i) => (
                        <li key={i} className="rounded border border-[#1F2430] bg-[#0B0D13] px-3 py-2">
                          <span className="font-medium text-gray-100">{faq.question}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-xs text-gray-400">
                <Lightbulb className="h-4 w-4 text-violet-400" />
                <span>
                  Click &ldquo;Generate AI Insights&rdquo; to load AI-powered content opportunities,
                  title suggestions, and heading structures for this keyword.
                </span>
              </div>
            )}
          </Card>
        </div>
      ) : (
        <EmptyState
          icon={<TrendingUp className="h-5 w-5" />}
          title="Select a keyword to inspect trends"
          description="Enter any keyword above or click 'Dashboard' from Discover to load Interest Over Time, Regions, Related Queries, and AI Opportunities."
        />
      )}
    </div>
  );
};
