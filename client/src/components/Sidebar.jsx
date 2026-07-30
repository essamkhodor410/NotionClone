import { useEffect, useRef, useState } from 'react';
import { Avatar, Skeleton } from './Primitives.jsx';
import {
  Plus, Book, FileText, ChevronDown, Trash,
  LogOut, Sparkle, Users, Dots,
} from './Icons.jsx';

function Popover({ anchor, onClose, children }) {
  const ref = useRef(null);

  useEffect(() => {
    function onDown(e) {
      if (!ref.current?.contains(e.target)) onClose();
    }
    function onKey(e) { if (e.key === 'Escape') onClose(); }

    // Deferred so the click that opened this doesn't immediately close it.
    const id = setTimeout(() => document.addEventListener('mousedown', onDown));
    document.addEventListener('keydown', onKey);

    return () => {
      clearTimeout(id);
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  return (
    <div ref={ref} className="popover" style={{ top: anchor.y, left: anchor.x }} role="menu">
      {children}
    </div>
  );
}

export function Sidebar({
  user,
  projects,
  activeProjectId,
  activePageId,
  pages,
  loadingProjects,
  open,
  onSelectProject,
  onSelectPage,
  onCreateProject,
  onCreatePage,
  onDeletePage,
  onDeleteProject,
  onSignOut,
  onClose,
}) {
  const [userMenu, setUserMenu] = useState(null);
  const [pageMenu, setPageMenu] = useState(null);

  return (
    <aside className="sidebar" data-open={open}>
      <div className="sidebar-head">
        <button
          className="user-chip"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setUserMenu({ x: r.left, y: r.bottom + 4 });
          }}
        >
          <Avatar name={user.displayName} color={user.avatarColor} />
          <span style={{ minWidth: 0, flex: 1 }}>
            <span className="user-chip-name" style={{ display: 'block' }}>
              {user.displayName}
            </span>
            <span className="user-chip-handle">@{user.username}</span>
          </span>
          <ChevronDown size={14} />
        </button>
      </div>

      <div className="sidebar-scroll">
        <div className="sidebar-section">
          <div className="sidebar-label">
            Projects
            <button
              className="icon-btn"
              style={{ width: 20, height: 20 }}
              onClick={onCreateProject}
              aria-label="New project"
              title="New project"
            >
              <Plus size={14} />
            </button>
          </div>

          {loadingProjects ? (
            <div style={{ padding: '6px 6px', display: 'grid', gap: 10 }}>
              <Skeleton height={14} width="72%" />
              <Skeleton height={14} width="54%" />
              <Skeleton height={14} width="64%" />
            </div>
          ) : projects.length === 0 ? (
            <p style={{ padding: '8px 6px', margin: 0, fontSize: 13,
                        color: 'var(--text-faint)', lineHeight: 1.5 }}>
              No projects yet. Create one to start writing.
            </p>
          ) : (
            projects.map((project) => {
              const isActive = project.id === activeProjectId;
              return (
                <div key={project.id} className="nav-stagger">
                  <div className="nav-item" aria-current={isActive}>
                    <button
                      onClick={() => onSelectProject(project.id)}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 7, flex: 1,
                        minWidth: 0, border: 'none', background: 'transparent',
                        padding: 0, cursor: 'pointer', color: 'inherit',
                        font: 'inherit', textAlign: 'left',
                      }}
                    >
                      {project.icon === 'sparkle' ? <Sparkle size={15} /> : <Book size={15} />}
                      <span className="nav-item-text">{project.name}</span>
                    </button>

                    {project.member_count > 1 && (
                      <span
                        title={`${project.member_count} members`}
                        style={{ display: 'flex', color: 'var(--text-faint)' }}
                      >
                        <Users size={13} />
                      </span>
                    )}

                    {project.role === 'owner' && (
                      <button
                        className="icon-btn"
                        onClick={() => onDeleteProject(project)}
                        aria-label={`Delete ${project.name}`}
                        title="Delete project"
                      >
                        <Trash size={13} />
                      </button>
                    )}
                  </div>

                  {isActive && (
                    <>
                      {pages.map((page) => (
                        <div
                          key={page.id}
                          className="nav-item nav-page"
                          aria-current={page.id === activePageId}
                        >
                          <button
                            onClick={() => { onSelectPage(page.id); onClose?.(); }}
                            style={{
                              display: 'flex', alignItems: 'center', gap: 7, flex: 1,
                              minWidth: 0, border: 'none', background: 'transparent',
                              padding: 0, cursor: 'pointer', color: 'inherit',
                              font: 'inherit', textAlign: 'left',
                            }}
                          >
                            <FileText size={14} />
                            <span className="nav-item-text">{page.title || 'Untitled'}</span>
                          </button>

                          <button
                            className="icon-btn"
                            onClick={(e) => {
                              const r = e.currentTarget.getBoundingClientRect();
                              setPageMenu({ page, x: r.left - 150, y: r.bottom + 4 });
                            }}
                            aria-label={`Options for ${page.title}`}
                          >
                            <Dots size={13} />
                          </button>
                        </div>
                      ))}

                      <button className="nav-item nav-page" onClick={onCreatePage}>
                        <Plus size={14} />
                        <span className="nav-item-text">New page</span>
                      </button>
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {userMenu && (
        <Popover anchor={userMenu} onClose={() => setUserMenu(null)}>
          <div style={{ padding: '6px 8px 8px' }}>
            <div style={{ fontSize: 13, fontWeight: 600 }}>{user.displayName}</div>
            <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>{user.email}</div>
          </div>
          <div className="popover-sep" />
          <button
            className="popover-item"
            data-danger="true"
            onClick={() => { setUserMenu(null); onSignOut(); }}
          >
            <LogOut size={15} />
            Sign out
          </button>
        </Popover>
      )}

      {pageMenu && (
        <Popover anchor={pageMenu} onClose={() => setPageMenu(null)}>
          <button
            className="popover-item"
            data-danger="true"
            onClick={() => { onDeletePage(pageMenu.page); setPageMenu(null); }}
          >
            <Trash size={15} />
            Delete page
          </button>
        </Popover>
      )}
    </aside>
  );
}
