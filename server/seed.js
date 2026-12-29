import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { db, dbPath, nowIso } from "./db.js";
import { runBreakBot } from "./agent.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const demoSpec = JSON.parse(fs.readFileSync(path.join(root, "data", "demo-spec.json"), "utf8"));
const seed = JSON.parse(fs.readFileSync(path.join(root, "data", "seed-history.json"), "utf8"));

export function projectCount() {
  return db.prepare("SELECT COUNT(*) AS n FROM projects").get().n;
}

export async function seedIfEmpty({ reset = false, port = 7107 } = {}) {
  if (reset) {
    db.exec("DELETE FROM reports; DELETE FROM projects;");
  }
  if (projectCount() > 0) return { seeded: false };

  const insertProject = db.prepare(
    `INSERT INTO projects (name, description, fields_json, target_url, created_at)
     VALUES (?, ?, ?, ?, ?)`
  );
  const insertReport = db.prepare(
    `INSERT INTO reports (project_id, mode, summary, trace_json, cases_json, findings_json, playwright, checklist, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  for (const item of seed.projects) {
    const fields = item.useDemoSpec ? demoSpec.fields : item.fields || [];
    const targetUrl = item.targetPath ? `http://127.0.0.1:${port}${item.targetPath}` : null;
    const created = nowIso();
    const result = insertProject.run(
      item.name,
      item.description,
      JSON.stringify(fields),
      targetUrl,
      created
    );
    const projectId = Number(result.lastInsertRowid);
    const project = { id: projectId, name: item.name, description: item.description };
    let live = Boolean(targetUrl);
    if (live) {
      try {
        const health = await fetch(`http://127.0.0.1:${port}/api/health`);
        live = health.ok;
      } catch {
        live = false;
      }
    }
    const analysis = await runBreakBot({
      project,
      fields,
      description: item.description,
      targetUrl,
      live,
    });
    insertReport.run(
      projectId,
      analysis.mode,
      JSON.stringify(analysis.summary),
      JSON.stringify(analysis.trace),
      JSON.stringify(analysis.cases),
      JSON.stringify(analysis.findings),
      analysis.playwright,
      analysis.checklist,
      nowIso()
    );
  }

  return { seeded: true };
}

const isDirect = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirect) {
  const reset = process.argv.includes("--reset");
  if (reset && fs.existsSync(dbPath)) {
    db.exec("DELETE FROM reports; DELETE FROM projects;");
  }
  const port = Number(process.env.PORT || 7107);
  const result = await seedIfEmpty({ reset, port });
  console.log(result.seeded ? "Seeded BreakBot demo projects and reports." : "Database already has projects.");
}
