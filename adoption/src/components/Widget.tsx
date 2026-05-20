import { useState, type ReactNode } from "react";

interface WidgetProps {
  title: string;
  description?: string;
  query: string;
  isLoading?: boolean;
  error?: Error | null;
  children: ReactNode;
}

export function Widget({
  title,
  description,
  query,
  isLoading,
  error,
  children,
}: WidgetProps) {
  const [showQuery, setShowQuery] = useState(false);
  const [copied, setCopied] = useState(false);

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(query);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore clipboard failures
    }
  };

  return (
    <section className="widget">
      <header className="widget-head">
        <div>
          <div className="widget-title">{title}</div>
          {description && <div className="widget-desc">{description}</div>}
        </div>
        <button
          type="button"
          className="query-toggle"
          onClick={() => setShowQuery((s) => !s)}
          aria-expanded={showQuery}
        >
          {showQuery ? "Hide query" : "Show query"}
        </button>
      </header>

      {showQuery && (
        <pre className="query-block">
          <div className="meta">
            <span>gcQL · live</span>
            <button type="button" className="copy-btn" onClick={onCopy}>
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          {query}
        </pre>
      )}

      <div className="widget-body">
        {error ? (
          <div className="error">{error.message}</div>
        ) : isLoading ? (
          <div className="skeleton" style={{ height: 64 }} />
        ) : (
          children
        )}
      </div>
    </section>
  );
}
