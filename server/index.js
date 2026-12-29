import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { db, nowIso, parseJson } from "./db.js";
import { llmStatus } from "./llm.js";
import { runBreakBot, parseFieldsFromDescription, normalizeFields } from "./agent.js";
import { demoGet, demoPost } from "./demo-app.js";
import { seedIfEmpty } from "./seed.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.PORT || 7107);
const demoSpec = JSON.parse(fs.readFileSync(path.join(root, "data", "demo-spec.json"), "utf8"));

const app = express();
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));

function rowProject(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    fields: parseJson(row.fields_json, []),
    targetUrl: row.target_url,
    createdAt: row.created_at,
  };
}

function rowReport(row, { includeFiles = false } = {}) {
  if (!row) return null;
  const report = {
    id: row.id,
    projectId: row.project_id,
    mode: row.mode,
    summary: parseJson(row.summary, {}),
    trace: parseJson(row.trace_json, []),
    cases: parseJson(row.cases_json, []),
    findings: parseJson(row.findings_json, []),
    createdAt: row.created_at,
  };
  if (includeFiles) {
    report.playwright = row.playwright;
    report.checklist = row.checklist;
  }
  return report;
}

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    app: "BreakBot",
    llm: llmStatus(),
    demoUrl: `http://127.0.0.1:${PORT}/demo`,
  });
});

app.get("/api/demo-spec", (_req, res) => {
  res.json({
    ...demoSpec,
    targetUrl: `http://127.0.0.1:${PORT}/demo`,
  });
});

app.get("/api/projects", (_req, res) => {
  const rows = db.prepare("SELECT * FROM projects ORDER BY id DESC").all();
  res.json(rows.map(rowProject));
});

app.post("/api/projects", (req, res) => {
  const name = String(req.body?.name || "").trim();
  if (!name) return res.status(400).json({ error: "Project name is required." });
  const description = String(req.body?.description || "");
  let fields = normalizeFields(req.body?.fields);
  if (fields.length === 0 && description) fields = parseFieldsFromDescription(description);
  const targetUrl = req.body?.targetUrl ? String(req.body.targetUrl).trim() : null;
  const result = db
    .prepare(
      `INSERT INTO projects (name, description, fields_json, target_url, created_at)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(name, description, JSON.stringify(fields), targetUrl, nowIso());
  const project = rowProject(
    db.prepare("SELECT * FROM projects WHERE id = ?").get(Number(result.lastInsertRowid))
  );
  res.status(201).json(project);
});

app.get("/api/projects/:id", (req, res) => {
  const project = rowProject(db.prepare("SELECT * FROM projects WHERE id = ?").get(Number(req.params.id)));
  if (!project) return res.status(404).json({ error: "Project not found." });
  const reports = db
    .prepare("SELECT * FROM reports WHERE project_id = ? ORDER BY id DESC")
    .all(project.id)
    .map((row) => rowReport(row));
  res.json({ ...project, reports });
});

app.post("/api/projects/:id/analyze", async (req, res) => {
  const project = rowProject(db.prepare("SELECT * FROM projects WHERE id = ?").get(Number(req.params.id)));
  if (!project) return res.status(404).json({ error: "Project not found." });

  const fields = normalizeFields(req.body?.fields?.length ? req.body.fields : project.fields);
  const targetUrl = req.body?.targetUrl ?? project.targetUrl;
  const live = req.body?.live !== false && Boolean(targetUrl);

  try {
    const analysis = await runBreakBot({
      project,
      fields,
      description: project.description,
      targetUrl,
      live,
    });
    db.prepare("UPDATE projects SET fields_json = ?, target_url = ? WHERE id = ?").run(
      JSON.stringify(analysis.fields),
      targetUrl,
      project.id
    );
    const inserted = db
      .prepare(
        `INSERT INTO reports (project_id, mode, summary, trace_json, cases_json, findings_json, playwright, checklist, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        project.id,
        analysis.mode,
        JSON.stringify(analysis.summary),
        JSON.stringify(analysis.trace),
        JSON.stringify(analysis.cases),
        JSON.stringify(analysis.findings),
        analysis.playwright,
        analysis.checklist,
        nowIso()
      );
    const report = rowReport(
      db.prepare("SELECT * FROM reports WHERE id = ?").get(Number(inserted.lastInsertRowid)),
      { includeFiles: true }
    );
    res.json({ ...report, fields: analysis.fields, llm: analysis.llm });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message || "Analysis failed." });
  }
});

app.get("/api/reports", (_req, res) => {
  const rows = db
    .prepare(
      `SELECT reports.*, projects.name AS project_name
       FROM reports JOIN projects ON projects.id = reports.project_id
       ORDER BY reports.id DESC`
    )
    .all();
  res.json(
    rows.map((row) => ({
      ...rowReport(row),
      projectName: row.project_name,
    }))
  );
});

app.get("/api/reports/:id", (req, res) => {
  const row = db.prepare("SELECT * FROM reports WHERE id = ?").get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: "Report not found." });
  const project = rowProject(db.prepare("SELECT * FROM projects WHERE id = ?").get(row.project_id));
  res.json({ ...rowReport(row, { includeFiles: true }), project });
});

app.get("/api/reports/:id/playwright", (req, res) => {
  const row = db.prepare("SELECT * FROM reports WHERE id = ?").get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: "Report not found." });
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="breakbot-report-${row.id}.spec.ts"`);
  res.send(row.playwright);
});

app.get("/api/reports/:id/checklist", (req, res) => {
  const row = db.prepare("SELECT * FROM reports WHERE id = ?").get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: "Report not found." });
  res.setHeader("Content-Type", "text/markdown; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="breakbot-report-${row.id}-checklist.md"`);
  res.send(row.checklist);
});

app.get("/demo", demoGet);
app.post("/demo", demoPost);

const dist = path.join(root, "client", "dist");
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api") || req.path.startsWith("/demo")) return next();
    res.sendFile(path.join(dist, "index.html"));
  });
}

app.listen(PORT, "127.0.0.1", async () => {
  console.log(`BreakBot running at http://127.0.0.1:${PORT}`);
  console.log(`Bundled demo form: http://127.0.0.1:${PORT}/demo`);
  console.log(`Agent mode: ${llmStatus().provider}`);
  try {
    const seeded = await seedIfEmpty({ port: PORT });
    if (seeded.seeded) console.log("Seeded demo projects and break reports.");
  } catch (err) {
    console.error("Seed failed:", err);
  }
});
