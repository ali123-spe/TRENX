import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Compass, Search, TrendingUp, Bookmark } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { DiscoveredKeyword, KeywordAnalyticsBundle, TrendsPayload } from '../types';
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

interface SuggestionItem {
  mid: string;
  title: string;
  type: string;
}

export const ExplorePage: React.FC = () => {
  const [query, setQuery] = useState('');
  const [country, setCountry] = useState('US');
  const [cat, setCat] = useState('0');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [suggestions, setSuggestions] = useState<TrendsPayload<SuggestionItem[]> | null>(null);
  const [bundle, setBundle] = useState<KeywordAnalyticsBundle | null>(null);
  const [savedKeywords, setSavedKeywords] = useState<DiscoveredKeyword[]>([]);

  useEffect(() => {
    apiRequest<{ keywords: DiscoveredKeyword[] }>('/workspace/keywords?savedOnly=true')
      .then((res) => setSavedKeywords(res.keywords))
      .catch(() => setSavedKeywords([]));
  }, []);

  const handleExplore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const [sugRes, bundleRes] = await Promise.all([
        apiRequest<TrendsPayload<SuggestionItem[]>>(
          `/trends/suggestions?keyword=${encodeURIComponent(query.trim())}`
        ),
        apiRequest<KeywordAnalyticsBundle>('/trends/keyword-bundle', {
          method: 'POST',
          body: JSON.stringify({
            keyword: query.trim(),
            timeframe: 'today 12-m',
            geo: country,
            cat: Number(cat) || 0,
            gprop: '',
          }),
        }),
      ]);
      setSuggestions(sugRes);
      setBundle(bundleRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Explore lookup failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-white">Explore</h1>
          <p className="text-xs text-gray-400">
            Discover keyword suggestions, rising queries, related topics, and saved opportunities.
          </p>
        </div>
        <Badge variant="measured">Google Trends Discovery</Badge>
      </div>

      <Card>
        <form onSubmit={handleExplore} className="grid gap-3 sm:grid-cols-4 sm:items-end">
          <div className="sm:col-span-2">
            <Input
              label="Explore Keyword or Topic"
              placeholder="e.g. cloud security, programmatic seo"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              required
            />
          </div>
          <Select
            label="Country"
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            options={[
              { value: '', label: 'Worldwide' },
              { value: 'US', label: 'United States' },
              { value: 'GB', label: 'United Kingdom' },
              { value: 'IN', label: 'India' },
              { value: 'CA', label: 'Canada' },
              { value: 'AU', label: 'Australia' },
            ]}
          />
          <div className="flex gap-2">
            <div className="flex-1">
              <Select
                label="Category"
                value={cat}
                onChange={(e) => setCat(e.target.value)}
                options={[
                  { value: '0', label: 'All' },
                  { value: '5', label: 'Tech' },
                  { value: '12', label: 'Business' },
                  { value: '7', label: 'Finance' },
                ]}
              />
            </div>
            <Button
              type="submit"
              isLoading={loading}
              className="self-end"
              leftIcon={<Search className="h-3.5 w-3.5" />}
            >
              Explore
            </Button>
          </div>
        </form>
      </Card>

      {error && <ErrorBanner message={error} />}

      {bundle || suggestions ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Keyword Suggestions</CardTitle>
                <CardDescription>Google Trends topic autocomplete</CardDescription>
              </div>
              <Compass className="h-4 w-4 text-gray-500" />
            </CardHeader>
            {suggestions?.status === 'ok' && suggestions.data ? (
              <div className="divide-y divide-[#1F2430]">
                {suggestions.data.map((s) => (
                  <Link
                    key={s.mid || s.title}
                    to={`/trends?q=${encodeURIComponent(s.title)}&geo=${encodeURIComponent(country)}`}
                    className="flex items-center justify-between py-2 text-xs hover:text-white"
                  >
                    <span className="font-medium text-gray-200">{s.title}</span>
                    <Badge variant="default">{s.type}</Badge>
                  </Link>
                ))}
              </div>
            ) : (
              <UnavailableBanner
                reason={suggestions?.reason || 'No suggestions available.'}
                retrievedAt={suggestions?.retrieved_at}
              />
            )}
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Rising Opportunities</CardTitle>
                <CardDescription>Breakout &amp; accelerating queries</CardDescription>
              </div>
              <TrendingUp className="h-4 w-4 text-emerald-400" />
            </CardHeader>
            {bundle?.related_queries.status === 'ok' && bundle.related_queries.data?.rising.length ? (
              <div className="divide-y divide-[#1F2430]">
                {bundle.related_queries.data.rising.slice(0, 12).map((item) => (
                  <Link
                    key={item.query}
                    to={`/trends?q=${encodeURIComponent(item.query)}&geo=${encodeURIComponent(country)}`}
                    className="flex items-center justify-between py-2 text-xs hover:text-white"
                  >
                    <span className="truncate pr-2 text-gray-200">{item.query}</span>
                    <span className="font-mono text-emerald-400">{String(item.value)}</span>
                  </Link>
                ))}
              </div>
            ) : (
              <UnavailableBanner
                reason={bundle?.related_queries.reason || 'Rising queries unavailable.'}
                retrievedAt={bundle?.related_queries.retrieved_at}
              />
            )}
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Related Topics</CardTitle>
                <CardDescription>Adjacent semantic entities</CardDescription>
              </div>
              <Badge variant="measured">Topics</Badge>
            </CardHeader>
            {bundle?.related_topics.status === 'ok' && bundle.related_topics.data?.top.length ? (
              <div className="divide-y divide-[#1F2430]">
                {bundle.related_topics.data.top.slice(0, 12).map((t) => (
                  <div key={t.topic_title} className="flex items-center justify-between py-2 text-xs">
                    <span className="truncate pr-2 text-gray-200">{t.topic_title}</span>
                    <span className="text-[11px] text-gray-500">{t.topic_type}</span>
                  </div>
                ))}
              </div>
            ) : (
              <UnavailableBanner
                reason={bundle?.related_topics.reason || 'Related topics unavailable.'}
                retrievedAt={bundle?.related_topics.retrieved_at}
              />
            )}
          </Card>
        </div>
      ) : (
        <EmptyState
          icon={<Compass className="h-5 w-5" />}
          title="Explore new keyword opportunities"
          description="Enter a topic above to inspect Google Trends suggestions, rising queries, and related topics."
        />
      )}

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Saved Keywords</CardTitle>
            <CardDescription>Your bookmarked terms across workspace projects</CardDescription>
          </div>
          <Bookmark className="h-4 w-4 text-gray-500" />
        </CardHeader>
        {savedKeywords.length > 0 ? (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {savedKeywords.map((kw) => (
              <Link
                key={kw.id || kw.keyword}
                to={`/trends?q=${encodeURIComponent(kw.keyword)}`}
                className="flex items-center justify-between rounded-md border border-[#1F2430] bg-[#0B0D13] px-3 py-2 text-xs hover:border-[#2E3545]"
              >
                <span className="truncate font-medium text-gray-200">{kw.keyword}</span>
                <Badge variant="default">{kw.category}</Badge>
              </Link>
            ))}
          </div>
        ) : (
          <p className="text-xs text-gray-500">
            No saved keywords yet. Save keywords from Discover or Workspace.
          </p>
        )}
      </Card>
    </div>
  );
};
