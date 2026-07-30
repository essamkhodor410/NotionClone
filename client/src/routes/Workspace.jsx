import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { getSocket } from '../lib/socket.js';
import { useAuth } from '../store/AuthContext.jsx';
import { useToast } from '../store/ToastContext.jsx';
import { Sidebar } from '../components/Sidebar.jsx';
import { Editor } from '../components/Editor.jsx';
import { ShareDialog } from '../components/ShareDialog.jsx';
import { Avatar, EmptyState, EditorSkeleton } from '../components/Primitives.jsx';
import { Menu, Book, UserPlus, Plus } from '../components/Icons.jsx';

export default function Workspace() {
  const { user, signOut } = useAuth();
  const toast = useToast();
  const socket = getSocket();

  const [projects, setProjects] = useState([]);
  const [loadingProjects, setLoadingProjects] = useState(true);

  const [activeProject, setActiveProject] = useState(null);
  const [pages, setPages] = useState([]);
  const [members, setMembers] = useState([]);
  const [activePageId, setActivePageId] = useState(null);

  const [peers, setPeers] = useState([]);
  const [connection, setConnection] = useState('connecting');
  const [sharing, setSharing] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  const activeProjectId = activeProject?.id ?? null;
  // Kept in a ref so socket handlers registered once can still read the
  // current selection without re-subscribing on every change.
  const activeRef = useRef({ projectId: null, pageId: null });
  activeRef.current = { projectId: activeProjectId, pageId: activePageId };

  // ── Connection status ───────────────────────────────────────────
  useEffect(() => {
    const onConnect = () => setConnection('live');
    const onDisconnect = () => setConnection('offline');
    const onError = () => setConnection('offline');

    if (socket.connected) setConnection('live');
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onError);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onError);
    };
  }, [socket]);

  // ── Load projects ───────────────────────────────────────────────
  const loadProjects = useCallback(async (selectId) => {
    try {
      const { projects } = await api.listProjects();
      setProjects(projects);

      const target = selectId
        ? projects.find((p) => p.id === selectId)
        : projects[0];
      if (target) openProject(target.id);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setLoadingProjects(false);
    }
    // openProject is stable enough for this one-shot loader.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toast]);

  useEffect(() => { loadProjects(); }, [loadProjects]);

  const openProject = useCallback(async (projectId) => {
    try {
      const { project, pages, members } = await api.getProject(projectId);
      setActiveProject(project);
      setPages(pages);
      setMembers(members);
      setActivePageId((current) =>
        pages.some((p) => p.id === current) ? current : pages[0]?.id ?? null
      );
    } catch (err) {
      toast(err.message, 'error');
    }
  }, [toast]);

  // ── Project-level realtime ──────────────────────────────────────
  // These arrive on the project room, so a page created by someone else
  // shows up in the sidebar even while you're reading a different page.
  useEffect(() => {
    function onPageCreated({ page }) {
      if (page.project_id !== activeRef.current.projectId) return;
      setPages((list) =>
        list.some((p) => p.id === page.id) ? list : [...list, page]
      );
    }

    function onPageRenamed({ pageId, title }) {
      setPages((list) => list.map((p) => (p.id === pageId ? { ...p, title } : p)));
    }

    function onPageDeleted({ pageId }) {
      setPages((list) => {
        const next = list.filter((p) => p.id !== pageId);
        if (activeRef.current.pageId === pageId) {
          setActivePageId(next[0]?.id ?? null);
        }
        return next;
      });
    }

    function onMemberJoined({ projectId, member }) {
      setProjects((list) =>
        list.map((p) =>
          p.id === projectId ? { ...p, member_count: Number(p.member_count) + 1 } : p
        )
      );
      if (projectId === activeRef.current.projectId) {
        setMembers((list) =>
          list.some((m) => m.id === member.id) ? list : [...list, member]
        );
      }
    }

    function onMemberLeft({ projectId, userId }) {
      setProjects((list) =>
        list.map((p) =>
          p.id === projectId
            ? { ...p, member_count: Math.max(1, Number(p.member_count) - 1) }
            : p
        )
      );
      if (projectId === activeRef.current.projectId) {
        setMembers((list) => list.filter((m) => m.id !== userId));
      }
    }

    // Someone invited you while you were sitting here.
    function onGranted() {
      loadProjects(activeRef.current.projectId);
      toast('You were added to a project', 'success');
    }

    function onRevoked({ projectId }) {
      setProjects((list) => list.filter((p) => p.id !== projectId));
      if (activeRef.current.projectId === projectId) {
        setActiveProject(null);
        setPages([]);
        setActivePageId(null);
        toast('Your access to that project was removed');
      }
    }

    function onProjectDeleted({ projectId }) {
      setProjects((list) => list.filter((p) => p.id !== projectId));
      if (activeRef.current.projectId === projectId) {
        setActiveProject(null);
        setPages([]);
        setActivePageId(null);
      }
    }

    function onProjectUpdated({ id, name }) {
      setProjects((list) => list.map((p) => (p.id === id ? { ...p, name } : p)));
      setActiveProject((p) => (p && p.id === id ? { ...p, name } : p));
    }

    socket.on('page:created', onPageCreated);
    socket.on('page:renamed', onPageRenamed);
    socket.on('page:deleted', onPageDeleted);
    socket.on('member:joined', onMemberJoined);
    socket.on('member:left', onMemberLeft);
    socket.on('project:granted', onGranted);
    socket.on('project:revoked', onRevoked);
    socket.on('project:deleted', onProjectDeleted);
    socket.on('project:updated', onProjectUpdated);

    return () => {
      socket.off('page:created', onPageCreated);
      socket.off('page:renamed', onPageRenamed);
      socket.off('page:deleted', onPageDeleted);
      socket.off('member:joined', onMemberJoined);
      socket.off('member:left', onMemberLeft);
      socket.off('project:granted', onGranted);
      socket.off('project:revoked', onRevoked);
      socket.off('project:deleted', onProjectDeleted);
      socket.off('project:updated', onProjectUpdated);
    };
  }, [socket, loadProjects, toast]);

  // ── Actions ─────────────────────────────────────────────────────
  async function createProject() {
    try {
      const { project } = await api.createProject('Untitled project');
      setProjects((list) => [...list, project]);
      await openProject(project.id);
      toast('Project created', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function createPage() {
    if (!activeProjectId) return;
    try {
      const { page } = await api.createPage(activeProjectId, 'Untitled');
      setPages((list) => [...list, page]);
      setActivePageId(page.id);
      setNavOpen(false);
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function deletePage(page) {
    try {
      await api.deletePage(page.id);
      setPages((list) => {
        const next = list.filter((p) => p.id !== page.id);
        if (activePageId === page.id) setActivePageId(next[0]?.id ?? null);
        return next;
      });
      toast('Page deleted');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function deleteProject(project) {
    if (!window.confirm(`Delete “${project.name}” and all of its pages? This can't be undone.`)) {
      return;
    }
    try {
      await api.deleteProject(project.id);
      const remaining = projects.filter((p) => p.id !== project.id);
      setProjects(remaining);
      if (activeProjectId === project.id) {
        if (remaining[0]) await openProject(remaining[0].id);
        else { setActiveProject(null); setPages([]); setActivePageId(null); }
      }
      toast('Project deleted');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  const handleTitleChange = useCallback((title) => {
    setPages((list) =>
      list.map((p) => (p.id === activeRef.current.pageId ? { ...p, title } : p))
    );
  }, []);

  const activePage = pages.find((p) => p.id === activePageId);

  return (
    <div className="app">
      {navOpen && <div className="sidebar-scrim" onClick={() => setNavOpen(false)} />}

      <Sidebar
        user={user}
        projects={projects}
        activeProjectId={activeProjectId}
        activePageId={activePageId}
        pages={pages}
        loadingProjects={loadingProjects}
        open={navOpen}
        onSelectProject={openProject}
        onSelectPage={setActivePageId}
        onCreateProject={createProject}
        onCreatePage={createPage}
        onDeletePage={deletePage}
        onDeleteProject={deleteProject}
        onSignOut={signOut}
        onClose={() => setNavOpen(false)}
      />

      <main className="main">
        <header className="topbar" data-scrolled={scrolled}>
          <button
            className="icon-btn menu-toggle"
            onClick={() => setNavOpen((v) => !v)}
            aria-label="Toggle sidebar"
          >
            <Menu size={17} />
          </button>

          <div className="breadcrumb">
            {activeProject && (
              <>
                <span>{activeProject.name}</span>
                <span className="breadcrumb-sep">/</span>
                <span className="breadcrumb-current">
                  {activePage?.title || 'Untitled'}
                </span>
              </>
            )}
          </div>

          <div className="topbar-right">
            {peers.length > 0 && (
              <div className="presence">
                {peers.slice(0, 4).map((p) => (
                  <Avatar
                    key={p.id}
                    name={p.displayName}
                    color={p.avatarColor}
                    title={`${p.displayName} (@${p.username})`}
                  />
                ))}
                {peers.length > 4 && (
                  <span className="avatar" style={{ background: 'var(--text-faint)' }}>
                    +{peers.length - 4}
                  </span>
                )}
              </div>
            )}

            <span
              className="live-dot"
              data-state={connection}
              title={
                connection === 'live'
                  ? 'Connected. Changes sync as you type.'
                  : connection === 'offline'
                    ? 'Disconnected. Reconnecting...'
                    : 'Connecting...'
              }
            >
              <i />
              {connection === 'live' ? 'Live' : connection === 'offline' ? 'Offline' : '...'}
            </span>

            {activeProject && (
              <button className="btn btn-secondary btn-sm" onClick={() => setSharing(true)}>
                <UserPlus size={14} />
                Share
              </button>
            )}
          </div>
        </header>

        <div
          className="editor-scroll"
          onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 4)}
        >
          {loadingProjects ? (
            <EditorSkeleton />
          ) : !activeProject ? (
            <EmptyState
              icon={<Book size={20} />}
              title="No project open"
              description="Create a project to start writing, or wait for a teammate to invite you to theirs."
              action={
                <button className="btn btn-primary" onClick={createProject}>
                  <Plus size={15} />
                  New project
                </button>
              }
            />
          ) : !activePageId ? (
            <EmptyState
              icon={<Plus size={20} />}
              title="This project has no pages"
              description="Add your first page to get started."
              action={
                <button className="btn btn-primary" onClick={createPage}>
                  <Plus size={15} />
                  New page
                </button>
              }
            />
          ) : (
            <Editor
              key={activePageId}
              pageId={activePageId}
              currentUser={user}
              onTitleChange={handleTitleChange}
              onPeersChange={setPeers}
            />
          )}
        </div>
      </main>

      {sharing && activeProject && (
        <ShareDialog
          project={activeProject}
          members={members}
          currentUser={user}
          onClose={() => setSharing(false)}
          onMembersChange={setMembers}
        />
      )}
    </div>
  );
}
