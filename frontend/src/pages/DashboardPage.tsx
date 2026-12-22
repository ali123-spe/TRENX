import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FolderKanban,
  Hash,
  TrendingUp,
  FileText,
  Activity,
  Bookmark,
  ArrowRight,
  Sparkles,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useProject } from '../contexts/ProjectContext';
import type { DashboardSummary } from '../types';
import {
  Badge,
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorBanner,
  Skeleton,
} from '../components/ui';

export const DashboardPage: React.FC = () => {
  const { activeProjectId } = useProject();
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = activeProjectId ? `?projectId=${encodeURIComponent(activeProjectId)}` : '';
      const res = await apiRequest<DashboardSummary>(`/projects/dashboard${qs}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard summary.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, [activeProjectId]);

  const metrics = [
    {
      label: 'Research Projects',
      value: data?.total_projects ?? 0,
      icon: FolderKanban,
      hint: 'Active INGSOL workspaces',
    },
    {
      label: 'Discovered Keywords',
      value: data?.total_keywords ?? 0,
      icon: Hash,
      hint: 'AI-classified keywords',
    },
    {
      label: 'Tracked Trends',
      value: data?.trending_keywords.length ?? 0,
      icon: TrendingUp,
      hint: 'Measured Google Trends',
    },
    {
      label: 'Saved Collections',
      value: data?.saved_collections.length ?? 0,
      icon: Bookmark,
      hint: 'Organized keyword groups',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-white">Overview</h1>
          <p className="text-xs text-gray-400">
            TRENX SEO Intelligence &amp; Trends Command Center — Product by INGSOL
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/discover">
            <Button size="sm" leftIcon={<Sparkles className="h-3.5 w-3.5" />}>
              Discover Keywords
            </Button>
          </Link>
          <Link to="/trends">
            <Button variant="secondary" size="sm" leftIcon={<TrendingUp className="h-3.5 w-3.5" />}>
              Explore Trends
            </Button>
          </Link>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadDashboard} />}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {metrics.map((m) => {
          const Icon = m.icon;
          return (
            <Card key={m.label}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-gray-400">{m.label}</span>
                <Icon className="h-4 w-4 text-gray-500" />
              </div>
              {loading ? (
                <Skeleton className="mt-3 h-7 w-16" />
              ) : (
                <div className="mt-2 text-2xl font-semibold tracking-tight text-white tabular-nums">
                  {m.value}
                </div>
              )}
              <p className="mt-1 text-[11px] text-gray-500">{m.hint}</p>
            </Card>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Trending Keywords</CardTitle>
              <CardDescription>Latest measured relative search interest (0–100)</CardDescription>
            </div>
            <Badge variant="measured">Measured</Badge>
          </CardHeader>
          {loading ? (
            <div className="space-y-2.5">
              <Skeleton className="h-9" />
              <Skeleton className="h-9" />
              <Skeleton className="h-9" />
            </div>
          ) : data && data.trending_keywords.length > 0 ? (
            <div className="divide-y divide-[#1F2430]">
              {data.trending_keywords.map((item) => (
                <Link
                  key={item.keyword}
                  to={`/trends?q=${encodeURIComponent(item.keyword)}`}
                  className="flex items-center justify-between py-2.5 text-xs hover:bg-[#161922] px-2 -mx-2 rounded transition-colors"
                >
                  <span className="font-medium text-gray-200">{item.keyword}</span>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-gray-400 tabular-nums">
                      {item.latest_interest !== null ? `${item.latest_interest}/100` : 'Unavailable'}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-gray-500" />
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState
              title="No tracked trends yet"
              description="Analyze any keyword in the Trends module to record measured Google Trends snapshots."
            />
          )}
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Recently Analysed Content</CardTitle>
              <CardDescription>Articles, URLs, and seed topics processed via Discover</CardDescription>
            </div>
            <FileText className="h-4 w-4 text-gray-500" />
          </CardHeader>
          {loading ? (
            <div className="space-y-2.5">
              <Skeleton className="h-9" />
              <Skeleton className="h-9" />
            </div>
          ) : data && data.recent_content.length > 0 ? (
            <div className="divide-y divide-[#1F2430]">
              {data.recent_content.map((src) => (
                <div key={src.id} className="flex items-center justify-between py-2.5 text-xs">
                  <div className="min-w-0 pr-3">
                    <p className="truncate font-medium text-gray-200">
                      {src.title || src.raw_content.slice(0, 60)}
                    </p>
                    <p className="text-[11px] text-gray-500">
                      {src.source_type} • {src.target_country} • {src.language}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] text-gray-500">
                    {new Date(src.created_at).toLocaleDateString()}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              title="No analysed content yet"
              description="Paste an article or submit a URL in Discover to extract and classify keywords."
            />
          )}
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Recent Research Activity</CardTitle>
              <CardDescription>Audit log of keyword discoveries, reports, and projects</CardDescription>
            </div>
            <Activity className="h-4 w-4 text-gray-500" />
          </CardHeader>
          {loading ? (
            <Skeleton className="h-24" />
          ) : data && data.recent_activity.length > 0 ? (
            <div className="divide-y divide-[#1F2430]">
              {data.recent_activity.map((log) => (
                <div key={log.id} className="flex items-center justify-between py-2 text-xs">
                  <span className="text-gray-300">{log.action.replace(/_/g, ' ')}</span>
                  <span className="font-mono text-[11px] text-gray-500">
                    {new Date(log.created_at).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              title="No recent activity"
              description="Activity logs appear here as your team creates projects and runs analyses."
            />
          )}
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Saved Keyword Collections</CardTitle>
              <CardDescription>Curated keyword lists in your workspace</CardDescription>
            </div>
            <Bookmark className="h-4 w-4 text-gray-500" />
          </CardHeader>
          {loading ? (
            <Skeleton className="h-24" />
          ) : data && data.saved_collections.length > 0 ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {data.saved_collections.map((col) => (
                <Link
                  key={col.id}
                  to="/workspace"
                  className="rounded-md border border-[#1F2430] bg-[#0B0D13] p-3 hover:border-[#2E3545]"
                >
                  <p className="text-xs font-medium text-gray-200">{col.name}</p>
                  <p className="mt-0.5 truncate text-[11px] text-gray-500">
                    {col.description || 'Keyword collection'}
                  </p>
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState
              title="No saved collections"
              description="Create keyword collections in Workspace to group target terms by campaign."
            />
          )}
        </Card>
      </div>
    </div>
  );
};
