import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, Check, Download, FolderPlus, Pencil, Plus, Trash2, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useProject } from '../contexts/ProjectContext';
import type { ActivityLog, ContentSource, DiscoveredKeyword, SavedCollection } from '../types';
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
  Skeleton,
} from '../components/ui';

export const WorkspacePage: React.FC = () => {
  const { projects, activeProjectId, setActiveProjectId, refreshProjects } = useProject();

  const [newProjectName, setNewProjectName] = useState('');
  const [newCollectionName, setNewCollectionName] = useState('');
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [editingProjectName, setEditingProjectName] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [keywords, setKeywords] = useState<DiscoveredKeyword[]>([]);
  const [collections, setCollections] = useState<SavedCollection[]>([]);
  const [contentSources, setContentSources] = useState<ContentSource[]>([]);
  const [activity, setActivity] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const loadWorkspace = async () => {
    setLoading(true);
    const qs = activeProjectId ? `?projectId=${encodeURIComponent(activeProjectId)}` : '';
    try {
      const [kwRes, colRes, contentRes, actRes] = await Promise.all([
        apiRequest<{ keywords: DiscoveredKeyword[] }>(`/workspace/keywords${qs}`),
        apiRequest<{ collections: SavedCollection[] }>('/workspace/collections'),
        apiRequest<{ content: ContentSource[] }>(`/workspace/content${qs}`),
        apiRequest<{ activity: ActivityLog[] }>('/workspace/activity'),
      ]);
      setKeywords(kwRes.keywords);
      setCollections(colRes.collections);
      setContentSources(contentRes.content);
      setActivity(actRes.activity);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load workspace data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWorkspace();
  }, [activeProjectId]);

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjectName.trim()) return;
    setCreating(true);
    setError(null);
    try {
      await apiRequest('/projects', {
        method: 'POST',
        body: JSON.stringify({ name: newProjectName.trim() }),
      });
      setNewProjectName('');
      await refreshProjects();
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create project.');
    } finally {
      setCreating(false);
    }
  };

  const handleRenameProject = async (id: string) => {
    if (!editingProjectName.trim()) return;
    setError(null);
    try {
      await apiRequest(`/projects/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: editingProjectName.trim() }),
      });
      setEditingProjectId(null);
      setEditingProjectName('');
      await refreshProjects();
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rename project.');
    }
  };

  const handleDeleteProject = async (id: string) => {
    setError(null);
    try {
      await apiRequest(`/projects/${id}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      if (activeProjectId === id) {
        setActiveProjectId(null);
      }
      await refreshProjects();
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete project.');
    }
  };

  const handleToggleSaveKeyword = async (kw: DiscoveredKeyword) => {
    if (!kw.id) return;
    setError(null);
    try {
      await apiRequest('/workspace/keywords/save', {
        method: 'POST',
        body: JSON.stringify({
          keywordId: kw.id,
          is_saved: !kw.is_saved,
        }),
      });
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update saved keyword.');
    }
  };

  const handleCreateCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCollectionName.trim()) return;
    setError(null);
    try {
      await apiRequest('/workspace/collections', {
        method: 'POST',
        body: JSON.stringify({
          name: newCollectionName.trim(),
          projectId: activeProjectId,
        }),
      });
      setNewCollectionName('');
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create collection.');
    }
  };

  const handleExportCsv = async () => {
    setError(null);
    try {
      const qs = activeProjectId ? `?projectId=${encodeURIComponent(activeProjectId)}` : '';
      const csvText = await apiRequest<string>(`/workspace/export/csv${qs}`);
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'trenx-keywords-report.csv';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'CSV export requires authentication.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-white">Workspace</h1>
          <p className="text-xs text-gray-400">
            Manage research projects, keyword collections, analysed articles, and CSV exports.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={handleExportCsv}
          leftIcon={<Download className="h-3.5 w-3.5" />}
        >
          Export CSV Report
        </Button>
      </div>

      {error && <ErrorBanner message={error} />}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Research Projects</CardTitle>
              <CardDescription>Organize campaigns by client, product, or region</CardDescription>
            </div>
          </CardHeader>
          <form onSubmit={handleCreateProject} className="mb-4 flex gap-2">
            <div className="flex-1">
              <Input
                placeholder="New project name..."
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value)}
              />
            </div>
            <Button
              type="submit"
              isLoading={creating}
              leftIcon={<FolderPlus className="h-3.5 w-3.5" />}
            >
              Create
            </Button>
          </form>
          {loading ? (
            <div className="space-y-2">
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
            </div>
          ) : projects.length > 0 ? (
            <div className="divide-y divide-[#1F2430]">
              {projects.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                  {editingProjectId === p.id ? (
                    <div className="flex flex-1 items-center gap-2">
                      <Input
                        value={editingProjectName}
                        onChange={(e) => setEditingProjectName(e.target.value)}
                        className="h-7 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => handleRenameProject(p.id)}
                        className="rounded p-1 text-emerald-400 hover:bg-emerald-500/10"
                        aria-label="Confirm rename"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingProjectId(null)}
                        className="rounded p-1 text-gray-400 hover:bg-[#161922]"
                        aria-label="Cancel rename"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <div>
                        <p className="font-medium text-gray-200">{p.name}</p>
                        <p className="text-[11px] text-gray-500">
                          {p.target_country} • {p.language}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingProjectId(p.id);
                            setEditingProjectName(p.name);
                          }}
                          className="rounded p-1 text-gray-500 hover:bg-[#161922] hover:text-gray-200"
                          aria-label="Rename project"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        {confirmDeleteId === p.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteProject(p.id)}
                              className="rounded bg-red-500/20 px-2 py-0.5 text-[11px] text-red-300 hover:bg-red-500/30"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded px-1.5 py-0.5 text-[11px] text-gray-400 hover:bg-[#161922]"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(p.id)}
                            className="rounded p-1 text-gray-500 hover:bg-red-500/10 hover:text-red-400"
                            aria-label="Delete project"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              title="No projects yet"
              description="Sign in and create your first research project above."
            />
          )}
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Keyword Collections</CardTitle>
              <CardDescription>Group saved keywords into targeted clusters</CardDescription>
            </div>
          </CardHeader>
          <form onSubmit={handleCreateCollection} className="mb-4 flex gap-2">
            <div className="flex-1">
              <Input
                placeholder="New collection name..."
                value={newCollectionName}
                onChange={(e) => setNewCollectionName(e.target.value)}
              />
            </div>
            <Button type="submit" variant="secondary" leftIcon={<Plus className="h-3.5 w-3.5" />}>
              Add
            </Button>
          </form>
          {collections.length > 0 ? (
            <div className="divide-y divide-[#1F2430]">
              {collections.map((c) => (
                <div key={c.id} className="flex items-center justify-between py-2.5 text-xs">
                  <span className="font-medium text-gray-200">{c.name}</span>
                  <span className="font-mono text-[11px] text-gray-500">
                    {new Date(c.created_at).toLocaleDateString()}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-gray-500">No collections created yet.</p>
          )}
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Project Keywords</CardTitle>
            <CardDescription>{keywords.length} keywords stored</CardDescription>
          </div>
        </CardHeader>
        {keywords.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#1F2430] text-gray-400">
                  <th className="py-2 pr-4 font-medium">Keyword</th>
                  <th className="py-2 pr-4 font-medium">Category</th>
                  <th className="py-2 pr-4 font-medium">Intent</th>
                  <th className="py-2 pr-4 font-medium">Relevance</th>
                  <th className="py-2 font-medium">Saved</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F2430]">
                {keywords.map((kw) => (
                  <tr key={kw.id || kw.keyword}>
                    <td className="py-2 pr-4 font-medium text-gray-200">
                      <Link
                        to={`/trends?q=${encodeURIComponent(kw.keyword)}`}
                        className="hover:text-indigo-300"
                      >
                        {kw.keyword}
                      </Link>
                    </td>
                    <td className="py-2 pr-4">
                      <Badge>{kw.category}</Badge>
                    </td>
                    <td className="py-2 pr-4 text-gray-400">{kw.intent}</td>
                    <td className="py-2 pr-4 font-mono text-indigo-300 tabular-nums">
                      {Math.round(kw.relevance_score)}%
                    </td>
                    <td className="py-2 text-gray-400">
                      <button
                        type="button"
                        onClick={() => handleToggleSaveKeyword(kw)}
                        className="inline-flex items-center gap-1 rounded border border-[#252B3B] bg-[#0B0D13] px-2 py-0.5 text-[11px] text-gray-300 hover:border-indigo-500/50 hover:text-white"
                      >
                        <Bookmark className="h-3 w-3" />
                        {kw.is_saved ? 'Saved (Remove)' : 'Save'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-xs text-gray-500">No keywords recorded for this workspace yet.</p>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Analysed Content Sources</CardTitle>
          </CardHeader>
          {contentSources.length > 0 ? (
            <div className="divide-y divide-[#1F2430]">
              {contentSources.map((src) => (
                <div key={src.id} className="py-2.5 text-xs">
                  <p className="font-medium text-gray-200">{src.title || 'Untitled content'}</p>
                  <p className="text-[11px] text-gray-500">
                    {src.source_type} • {new Date(src.created_at).toLocaleString()}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-gray-500">No analysed articles saved yet.</p>
          )}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Research History</CardTitle>
          </CardHeader>
          {activity.length > 0 ? (
            <div className="divide-y divide-[#1F2430]">
              {activity.map((log) => (
                <div key={log.id} className="flex justify-between py-2 text-xs">
                  <span className="text-gray-300">{log.action.replace(/_/g, ' ')}</span>
                  <span className="font-mono text-[11px] text-gray-500">
                    {new Date(log.created_at).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-gray-500">No research activity logged yet.</p>
          )}
        </Card>
      </div>
    </div>
  );
};
