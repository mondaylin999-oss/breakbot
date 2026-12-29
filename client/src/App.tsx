import { FormEvent, useEffect, useMemo, useState } from "react";

type Field = {
  name: string;
  label: string;
  type: string;
  required: boolean;
  minLength?: number;
  maxLength?: number;
  min?: number;
  max?: number;
  options?: string[];
};

type TraceStep = { step: number; title: string; detail: string; status: string };
type EdgeCase = {
  id: string;
  field: string;
  label: string;
  title: string;
  value: string | boolean;
  intent: string;
  severity: string;
};
type Finding = {
  id: string;
  severity: string;
  title: string;
  detail: string;
  fix: string;
};
type Summary = {
  headline: string;
  counts: Record<string, number>;
  caseCount: number;
  mode: string;
  advice: string;
};
type Report = {
  id: number;
  projectId: number;
  projectName?: string;
  mode: string;
  summary: Summary;
  trace: TraceStep[];
  cases: EdgeCase[];
  findings: Finding[];
  playwright?: string;
  checklist?: string;
  createdAt: string;
  project?: { name: string };
};
type Project = {
  id: number;
  name: string;
  description: string;
  fields: Field[];
  targetUrl: string | null;
};

const emptyField = (): Field => ({
  name: "",
  label: "",
  type: "text",
  required: true,
});

const PIPELINE = [
  "Understand inputs",
  "Generate edge cases",
  "Create tests",
  "Run safe checks",
  "Summarize",
];

function truncate(value: string, max = 72) {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data as T;
}

function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 48 48" aria-hidden="true">
      <rect x="3" y="3" width="42" height="42" rx="14" fill="currentColor" opacity="0.14" />
      <path
        d="M16 14h11.2c4.4 0 7.3 2.5 7.3 6.2 0 2.4-1.3 4.3-3.4 5.3 2.7.9 4.4 3.1 4.4 6 0 4.2-3.3 6.9-8.1 6.9H16V14zm6.1 9.4h4.4c1.8 0 2.9-1 2.9-2.5s-1.1-2.4-2.9-2.4h-4.4v4.9zm0 10.3h5.1c2 0 3.2-1.1 3.2-2.7s-1.2-2.7-3.2-2.7h-5.1v5.4z"
        fill="currentColor"
      />
      <path d="M33.5 12.5 38 17l-4.5 4.5" fill="none" stroke="#fb7185" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

export default function App() {
  const [view, setView] = useState<"home" | "history" | "report">("home");
  const [health, setHealth] = useState<{ llm: { provider: string }; demoUrl: string } | null>(null);
  const [name, setName] = useState("Campus Club Signup");
  const [description, setDescription] = useState("");
  const [targetUrl, setTargetUrl] = useState("");
  const [fields, setFields] = useState<Field[]>([]);
  const [live, setLive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [history, setHistory] = useState<Report[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);

  useEffect(() => {
    api<{ llm: { provider: string }; demoUrl: string }>("/api/health")
      .then(setHealth)
      .catch((err) => setError(err.message));
    refreshLists();
  }, []);

  async function refreshLists() {
    const [reps, projs] = await Promise.all([
      api<Report[]>("/api/reports"),
      api<Project[]>("/api/projects"),
    ]);
    setHistory(reps);
    setProjects(projs);
  }

  async function loadDemo() {
    const spec = await api<{
      name: string;
      description: string;
      fields: Field[];
      targetUrl: string;
    }>("/api/demo-spec");
    setName(spec.name);
    setDescription(spec.description);
    setFields(spec.fields);
    setTargetUrl(spec.targetUrl);
    setLive(true);
    setView("home");
  }

  function updateField(index: number, patch: Partial<Field>) {
    setFields((prev) => prev.map((f, i) => (i === index ? { ...f, ...patch } : f)));
  }

  async function onAnalyze(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const project = await api<Project>("/api/projects", {
        method: "POST",
        body: JSON.stringify({
          name,
          description,
          fields: fields.filter((f) => f.name || f.label),
          targetUrl: targetUrl || null,
        }),
      });
      const result = await api<Report>(`/api/projects/${project.id}/analyze`, {
        method: "POST",
        body: JSON.stringify({ fields, targetUrl: targetUrl || null, live }),
      });
      setReport(result);
      setView("report");
      await refreshLists();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Analysis failed");
    } finally {
      setBusy(false);
    }
  }

  async function openReport(id: number) {
    setBusy(true);
    setError("");
    try {
      const result = await api<Report>(`/api/reports/${id}`);
      setReport(result);
      setView("report");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open report");
    } finally {
      setBusy(false);
    }
  }

  const counts = report?.summary?.counts;

  const severityOrder = useMemo(() => ["critical", "high", "medium", "low"], []);

  return (
    <div className="shell">
      <header className="top">
        <div className="brand">
          <BrandMark />
          <div>
            <p className="eyebrow">BuildAndBreak India · Agentic AI</p>
            <h1>BreakBot</h1>
            <p className="lede">
              An agent that reads your form, invents edge cases, writes tests, and ranks what breaks.
            </p>
          </div>
        </div>
        <div className="top-meta">
          <span className="pill">{health?.llm.provider === "rule-based" ? "Offline rule-based agent" : `LLM: ${health?.llm.provider}`}</span>
          <nav>
            <button className={view === "home" ? "active" : ""} onClick={() => setView("home")}>Analyze</button>
            <button className={view === "history" ? "active" : ""} onClick={() => { setView("history"); refreshLists(); }}>History</button>
            <a href="/demo" target="_blank" rel="noreferrer">Open demo form</a>
          </nav>
        </div>
      </header>

      {view === "home" && (
        <ol className="pipeline" aria-label="Agent pipeline">
          {PIPELINE.map((step, index) => (
            <li key={step}>
              <span>{index + 1}</span>
              {step}
            </li>
          ))}
        </ol>
      )}

      {error && <div className="banner error">{error}</div>}

      {view === "home" && (
        <form className="grid" onSubmit={onAnalyze}>
          <section className="card">
            <div className="card-head">
              <div>
                <p className="step-kicker">Step 1</p>
                <h2>Describe the project</h2>
              </div>
              <button type="button" className="ghost" onClick={loadDemo}>Load bundled demo</button>
            </div>
            <label>
              Project name
              <input value={name} onChange={(e) => setName(e.target.value)} required />
            </label>
            <label>
              Description or field list
              <textarea
                rows={6}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={"Signup form for a campus club.\nFull name (text, required)\nEmail (email, required)\nAge (number, required, min 16)"}
              />
            </label>
            <label>
              Local URL to live-check (optional)
              <input
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                placeholder={health?.demoUrl || "http://127.0.0.1:7107/demo"}
              />
            </label>
            <label className="check">
              <input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} />
              Run safe live checks when the URL is localhost
            </label>
            <p className="hint">
              Live checks only run against localhost or the bundled demo. Remote URLs still get cases, Playwright tests, and a checklist.
            </p>
          </section>

          <section className="card">
            <div className="card-head">
              <div>
                <p className="step-kicker">Step 2</p>
                <h2>Form fields</h2>
              </div>
              <button type="button" className="ghost" onClick={() => setFields((prev) => [...prev, emptyField()])}>
                Add field
              </button>
            </div>
            {fields.length === 0 && (
              <p className="empty-state">Leave this empty to let the agent infer fields from the description, or load the demo spec.</p>
            )}
            <div className="fields">
              {fields.map((field, index) => (
                <div className="field-row" key={index}>
                  <label className="compact">
                    Name
                    <input
                      placeholder="name"
                      value={field.name}
                      onChange={(e) => updateField(index, { name: e.target.value })}
                    />
                  </label>
                  <label className="compact">
                    Label
                    <input
                      placeholder="Label"
                      value={field.label}
                      onChange={(e) => updateField(index, { label: e.target.value })}
                    />
                  </label>
                  <label className="compact">
                    Type
                    <select value={field.type} onChange={(e) => updateField(index, { type: e.target.value })}>
                      {["text", "email", "password", "number", "tel", "date", "url", "textarea", "select", "checkbox"].map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </label>
                  <label className="check tight">
                    <input
                      type="checkbox"
                      checked={field.required}
                      onChange={(e) => updateField(index, { required: e.target.checked })}
                    />
                    Required
                  </label>
                  <button type="button" className="ghost danger" onClick={() => setFields((prev) => prev.filter((_, i) => i !== index))}>
                    Remove
                  </button>
                </div>
              ))}
            </div>
            <button className="primary" disabled={busy} type="submit">
              {busy ? "Agent running…" : "Run BreakBot"}
            </button>
          </section>
        </form>
      )}

      {view === "history" && (
        <section className="card history-card">
          <div className="card-head">
            <div>
              <p className="step-kicker">Saved work</p>
              <h2>Past reports</h2>
            </div>
          </div>
          <p className="hint">{projects.length} seeded or saved projects. Open a report to download tests again.</p>
          {history.length === 0 && <p className="empty-state">No reports yet. Run BreakBot to create the first one.</p>}
          <div className="history">
            {history.map((item) => (
              <button key={item.id} className="history-item" onClick={() => openReport(item.id)}>
                <div className="history-top">
                  <strong>{item.projectName}</strong>
                  <span className="mode-pill">{item.mode}</span>
                </div>
                <span>{item.summary?.headline}</span>
                <em>{new Date(item.createdAt).toLocaleString()}</em>
              </button>
            ))}
          </div>
        </section>
      )}

      {view === "report" && report && (
        <div className="report">
          <section className="card report-hero">
            <div className="card-head">
              <div>
                <p className="step-kicker">Results</p>
                <h2>Break report</h2>
              </div>
              <div className="actions">
                <a className="ghost" href={`/api/reports/${report.id}/playwright`}>Download Playwright</a>
                <a className="ghost" href={`/api/reports/${report.id}/checklist`}>Download checklist</a>
              </div>
            </div>
            <p className="headline">{report.summary.headline}</p>
            <p className="hint">{report.summary.advice}</p>
            <div className="counts">
              {severityOrder.map((key) => (
                <div key={key} className={`count ${key}`}>
                  <b>{counts?.[key] ?? 0}</b>
                  <span>{key}</span>
                </div>
              ))}
              <div className="count">
                <b>{report.summary.caseCount}</b>
                <span>cases</span>
              </div>
            </div>
          </section>

          <section className="card">
            <h2>Agent trace</h2>
            <ol className="trace">
              {report.trace.map((step, i) => (
                <li key={i} className={step.status}>
                  <b>Step {step.step}: {step.title}</b>
                  <span>{step.detail}</span>
                </li>
              ))}
            </ol>
          </section>

          <section className="card">
            <h2>Findings, ranked</h2>
            {report.findings.length === 0 && <p>No issues recorded.</p>}
            <div className="findings">
              {report.findings.map((finding) => (
                <article key={finding.id} className={`finding ${finding.severity}`}>
                  <header>
                    <span className={`sev ${finding.severity}`}>{finding.severity}</span>
                    <h3>{finding.title}</h3>
                  </header>
                  <p>{finding.detail}</p>
                  <p className="fix"><b>Fix:</b> {finding.fix}</p>
                </article>
              ))}
            </div>
          </section>

          <section className="card">
            <h2>Edge cases</h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Severity</th>
                    <th>Case</th>
                    <th>Try</th>
                    <th>Intent</th>
                  </tr>
                </thead>
                <tbody>
                  {report.cases.map((c) => (
                    <tr key={c.id}>
                      <td><span className={`sev ${c.severity}`}>{c.severity}</span></td>
                      <td>{c.title}</td>
                      <td><code title={String(c.value)}>{truncate(String(c.value))}</code></td>
                      <td>{c.intent}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
