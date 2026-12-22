import React, { useState } from 'react';
import { Lightbulb, Sparkles } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useProject } from '../contexts/ProjectContext';
import type { SeoInsightsResult } from '../types';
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
  Textarea,
} from '../components/ui';

export const InsightsPage: React.FC = () => {
  const { activeProjectId } = useProject();
  const [content, setContent] = useState('');
  const [targetKeyword, setTargetKeyword] = useState('');
  const [country, setCountry] = useState('US');
  const [language, setLanguage] = useState('en');
  const [industry, setIndustry] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [insights, setInsights] = useState<SeoInsightsResult | null>(null);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<SeoInsightsResult>('/insights', {
        method: 'POST',
        body: JSON.stringify({
          content,
          targetKeyword: targetKeyword.trim() || undefined,
          country,
          language,
          industry: industry.trim() || undefined,
          projectId: activeProjectId,
        }),
      });
      setInsights(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate SEO insights.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-white">SEO Insights</h1>
          <p className="text-xs text-gray-400">
            AI-generated on-page SEO recommendations, content gaps, headings, and FAQs.
          </p>
        </div>
        <Badge variant="ai">AI-Generated Recommendations</Badge>
      </div>

      <Card>
        <form onSubmit={handleGenerate} className="space-y-4">
          <Textarea
            label="Content or Topic Brief"
            rows={6}
            placeholder="Paste your article draft or topic brief to generate structured SEO recommendations..."
            value={content}
            onChange={(e) => setContent(e.target.value)}
            required
          />
          <div className="grid gap-4 sm:grid-cols-4">
            <Input
              label="Target Focus Keyword (Optional)"
              placeholder="e.g. enterprise seo"
              value={targetKeyword}
              onChange={(e) => setTargetKeyword(e.target.value)}
            />
            <Select
              label="Target Country"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              options={[
                { value: 'US', label: 'United States' },
                { value: 'GB', label: 'United Kingdom' },
                { value: 'IN', label: 'India' },
                { value: 'CA', label: 'Canada' },
              ]}
            />
            <Select
              label="Language"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              options={[
                { value: 'en', label: 'English' },
                { value: 'es', label: 'Spanish' },
                { value: 'fr', label: 'French' },
              ]}
            />
            <Input
              label="Industry (Optional)"
              placeholder="e.g. B2B SaaS"
              value={industry}
              onChange={(e) => setIndustry(e.target.value)}
            />
          </div>
          <div className="flex justify-end">
            <Button type="submit" isLoading={loading} leftIcon={<Sparkles className="h-3.5 w-3.5" />}>
              Generate SEO Insights
            </Button>
          </div>
        </form>
      </Card>

      {error && <ErrorBanner message={error} />}

      {insights ? (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <Badge variant="ai">
              AI-Generated ({insights.provider} / {insights.model}) — Not Measured Search Volume
            </Badge>
            <span className="font-mono text-[11px] text-gray-500">
              {new Date(insights.generated_at).toLocaleString()}
            </span>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <Card>
              <span className="text-xs text-gray-400">Primary Focus Keyword</span>
              <p className="mt-1.5 text-base font-semibold text-white">
                {insights.primary_focus_keyword}
              </p>
            </Card>
            <Card>
              <span className="text-xs text-gray-400">Search Intent</span>
              <div className="mt-2">
                <Badge variant="accent">{insights.search_intent}</Badge>
              </div>
            </Card>
            <Card>
              <span className="text-xs text-gray-400">Secondary Keywords</span>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {insights.secondary_keywords.map((kw) => (
                  <Badge key={kw}>{kw}</Badge>
                ))}
              </div>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Keyword Relevance &amp; Content Gaps</CardTitle>
                <CardDescription>{insights.keyword_relevance_summary}</CardDescription>
              </div>
              <Badge variant="ai">AI Analysis</Badge>
            </CardHeader>
            <ul className="list-disc space-y-1.5 pl-5 text-xs text-gray-300">
              {insights.content_gaps.map((gap, i) => (
                <li key={i}>{gap}</li>
              ))}
            </ul>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>SEO Title Suggestions</CardTitle>
              </CardHeader>
              <ul className="space-y-2 text-xs text-gray-200">
                {insights.seo_title_suggestions.map((t, i) => (
                  <li key={i} className="rounded border border-[#1F2430] bg-[#0B0D13] px-3 py-2">
                    {t}
                  </li>
                ))}
              </ul>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Meta Description Suggestions</CardTitle>
              </CardHeader>
              <ul className="space-y-2 text-xs text-gray-200">
                {insights.meta_description_suggestions.map((m, i) => (
                  <li key={i} className="rounded border border-[#1F2430] bg-[#0B0D13] px-3 py-2">
                    {m}
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Heading Structure Recommendations</CardTitle>
              </CardHeader>
              <div className="space-y-2">
                {insights.heading_recommendations.map((h, i) => (
                  <div
                    key={i}
                    className="flex items-center gap-2.5 rounded border border-[#1F2430] bg-[#0B0D13] px-3 py-2 text-xs"
                  >
                    <Badge variant="accent">{h.level}</Badge>
                    <span className="text-gray-200">{h.text}</span>
                  </div>
                ))}
              </div>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>FAQ Suggestions</CardTitle>
              </CardHeader>
              <div className="space-y-3">
                {insights.faq_suggestions.map((faq, i) => (
                  <div key={i} className="rounded border border-[#1F2430] bg-[#0B0D13] p-3">
                    <p className="text-xs font-medium text-gray-100">{faq.question}</p>
                    <p className="mt-1 text-[11px] text-gray-400">{faq.answer_outline}</p>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      ) : (
        <EmptyState
          icon={<Lightbulb className="h-5 w-5" />}
          title="Generate actionable SEO insights"
          description="Submit your article or brief above to receive title, meta, heading, content gap, and FAQ recommendations."
        />
      )}
    </div>
  );
};
