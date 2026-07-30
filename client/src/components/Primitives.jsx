/** Initials from a display name: "Sarah Kim" -> "SK", "sarah" -> "SA". */
function initials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '??';
  if (parts.length === 1) return parts[0].slice(0, 2);
  return parts[0][0] + parts[1][0];
}

export function Avatar({ name, color = '#6b7280', size = 'sm', title }) {
  return (
    <span
      className={size === 'lg' ? 'avatar avatar-lg' : 'avatar'}
      style={{ background: color }}
      title={title}
      aria-hidden={!title}
    >
      {initials(name)}
    </span>
  );
}

export function Skeleton({ width = '100%', height = 12, style }) {
  return <div className="skeleton" style={{ width, height, ...style }} />;
}

/** Editor-shaped placeholder, so nothing jumps when content arrives. */
export function EditorSkeleton() {
  return (
    <div className="editor" aria-hidden="true">
      <Skeleton width="55%" height={38} style={{ marginBottom: 26 }} />
      <Skeleton width="92%" style={{ marginBottom: 14 }} />
      <Skeleton width="78%" style={{ marginBottom: 14 }} />
      <Skeleton width="86%" style={{ marginBottom: 28 }} />
      <Skeleton width="40%" height={22} style={{ marginBottom: 18 }} />
      <Skeleton width="70%" style={{ marginBottom: 14 }} />
      <Skeleton width="60%" />
    </div>
  );
}

export function EmptyState({ icon, title, description, action }) {
  return (
    <div className="empty">
      {icon && <div className="empty-glyph">{icon}</div>}
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {action}
    </div>
  );
}
