import { completeJson, llmStatus } from "./llm.js";

const BURMESE_SAMPLE = "မင်္ဂလာပါ ကလပ်အသင်း";
const UNICODE_SAMPLE = "Zoë Ångström 测试 🚀";
const SPECIAL_SAMPLE = "O'Neil <lab> & \"club\"";

const SEVERITY_RANK = { critical: 0, high: 1, medium: 2, low: 3 };

export function parseFieldsFromDescription(description) {
  const text = String(description || "");
  const fields = [];
  const lineRe =
    /(?:^|\n)\s*(?:[-*]\s*)?([A-Za-z][A-Za-z0-9 _/-]{1,40})\s*(?:\(([^)]+)\)|:\s*([^\n]+))/g;
  let match;
  while ((match = lineRe.exec(text))) {
    const label = match[1].trim();
    const meta = `${match[2] || ""} ${match[3] || ""}`.toLowerCase();
    if (/^(fields?|rules?|notes?|description)$/i.test(label)) continue;
    fields.push(inferField(label, meta));
  }

  if (fields.length === 0) {
    const lower = text.toLowerCase();
    if (/(sign[\s-]?up|register|registration|join)/.test(lower)) {
      fields.push(
        inferField("Full name", "text required"),
        inferField("Email", "email required"),
        inferField("Password", "password required min 8")
      );
    } else if (/(contact|feedback|message)/.test(lower)) {
      fields.push(
        inferField("Name", "text required"),
        inferField("Email", "email required"),
        inferField("Message", "textarea required max 500")
      );
    } else if (/(login|sign[\s-]?in)/.test(lower)) {
      fields.push(
        inferField("Email", "email required"),
        inferField("Password", "password required")
      );
    } else if (/(book|booking|appointment)/.test(lower)) {
      fields.push(
        inferField("Name", "text required"),
        inferField("Date", "date required"),
        inferField("Notes", "textarea optional")
      );
    }
  }

  return dedupeFields(fields);
}

function inferField(label, meta) {
  const name = slug(label);
  let type = "text";
  if (/\bemail\b/.test(meta) || /email/.test(name)) type = "email";
  else if (/\bpassword\b/.test(meta) || /password/.test(name)) type = "password";
  else if (/\b(tel|phone|mobile)\b/.test(meta) || /(phone|mobile|tel)/.test(name)) type = "tel";
  else if (/\b(number|age|hours|qty|quantity|gpa)\b/.test(meta) || /(age|hours|qty|gpa)/.test(name))
    type = "number";
  else if (/\bdate\b/.test(meta) || /date/.test(name)) type = "date";
  else if (/\burl\b/.test(meta) || /url|website|link/.test(name)) type = "url";
  else if (/\b(textarea|bio|message|notes|purpose|description)\b/.test(meta) || /(bio|message|notes|purpose)/.test(name))
    type = "textarea";
  else if (/\b(select|dropdown|choice)\b/.test(meta)) type = "select";
  else if (/\b(checkbox|agree|consent)\b/.test(meta) || /agree|consent/.test(name)) type = "checkbox";

  const required = !/\boptional\b/.test(meta);
  const field = { name, label: titleCase(label), type, required };

  const minLen = meta.match(/min(?:imum)?(?: length)?\s*[:=]?\s*(\d+)/);
  const maxLen = meta.match(/max(?:imum)?(?: length)?\s*[:=]?\s*(\d+)/);
  const min = meta.match(/\bmin\s*[:=]?\s*(-?\d+)/);
  const max = meta.match(/\bmax\s*[:=]?\s*(-?\d+)/);
  if (minLen) field.minLength = Number(minLen[1]);
  if (maxLen && type !== "number") field.maxLength = Number(maxLen[1]);
  if (type === "number") {
    if (min) field.min = Number(min[1]);
    if (max) field.max = Number(max[1]);
  }
  if (type === "select") {
    const opts = meta.match(/options?\s*[:=]\s*([^;]+)/);
    field.options = opts
      ? opts[1].split(/[|,]/).map((s) => s.trim()).filter(Boolean)
      : ["Option A", "Option B"];
  }
  return field;
}

function slug(label) {
  return label
    .trim()
    .replace(/[^A-Za-z0-9]+/g, " ")
    .split(" ")
    .filter(Boolean)
    .map((part, i) =>
      i === 0 ? part.toLowerCase() : part[0].toUpperCase() + part.slice(1).toLowerCase()
    )
    .join("");
}

function titleCase(label) {
  return label.replace(/\w\S*/g, (w) => w[0].toUpperCase() + w.slice(1));
}

function dedupeFields(fields) {
  const seen = new Set();
  return fields.filter((f) => {
    if (seen.has(f.name)) return false;
    seen.add(f.name);
    return true;
  });
}

export function normalizeFields(fields) {
  if (!Array.isArray(fields)) return [];
  return fields
    .filter((f) => f && (f.name || f.label))
    .map((f) => ({
      name: f.name || slug(f.label),
      label: f.label || f.name,
      type: f.type || "text",
      required: Boolean(f.required),
      minLength: f.minLength,
      maxLength: f.maxLength,
      min: f.min,
      max: f.max,
      options: f.options,
    }));
}

function casesForField(field) {
  const cases = [];
  const add = (id, title, value, intent, severity) => {
    cases.push({
      id: `${field.name}-${id}`,
      field: field.name,
      label: field.label,
      title,
      value,
      intent,
      severity,
    });
  };

  if (field.required) {
    add("empty", `${field.label}: empty value`, field.type === "checkbox" ? false : "", "Required fields should be rejected when empty.", "high");
    if (field.type !== "checkbox" && field.type !== "select" && field.type !== "number") {
      add("whitespace", `${field.label}: whitespace only`, "   ", "Whitespace-only input should not count as a filled required field.", "medium");
    }
  }

  if (["text", "textarea", "password", "email", "tel", "url"].includes(field.type)) {
    add("unicode", `${field.label}: Unicode and Burmese text`, BURMESE_SAMPLE, "Valid Unicode names and Burmese text should be accepted or rejected with a clear message, never crash.", "medium");
    add("mixed-unicode", `${field.label}: mixed scripts and emoji`, UNICODE_SAMPLE, "Mixed-script and emoji input should not crash the form or corrupt storage.", "medium");
    add("special", `${field.label}: punctuation and special characters`, SPECIAL_SAMPLE, "Apostrophes, quotes, and angle brackets should be handled safely and shown back escaped.", "medium");
    const longLen = (field.maxLength || 80) + 40;
    add("too-long", `${field.label}: longer than the allowed length`, "A".repeat(Math.min(longLen, 4000)), "Over-long input should be rejected or trimmed with a visible error.", "high");
    add("padded", `${field.label}: leading and trailing spaces`, "  Ada Lovelace  ", "Surrounding spaces should be trimmed or rejected consistently.", "low");
  }

  if (field.type === "email") {
    add("no-at", `${field.label}: missing @`, "student.university.edu", "Email fields should reject values without @.", "high");
    add("no-domain", `${field.label}: missing domain`, "student@", "Email fields should reject incomplete addresses.", "high");
    add("spaces", `${field.label}: spaces inside the address`, "stu dent@campus.edu", "Email fields should reject addresses that contain spaces.", "medium");
  }

  if (field.type === "number") {
    add("negative", `${field.label}: negative number`, "-3", "Negative values should be rejected when the field expects a positive quantity or age.", "high");
    add("zero", `${field.label}: zero`, "0", "Zero should be checked against the documented minimum.", "medium");
    add("text-in-number", `${field.label}: letters in a number field`, "twelve", "Number fields should reject non-numeric text.", "high");
    add("huge", `${field.label}: extremely large number`, "999999999", "Huge numbers should be rejected by a max rule.", "medium");
    add("decimal", `${field.label}: decimal value`, "16.5", "Decimal input should follow the field rules.", "low");
  }

  if (field.type === "tel") {
    add("letters", `${field.label}: letters in a phone field`, "call-me-now", "Phone fields should reject letter-only values.", "medium");
    add("short", `${field.label}: too short`, "123", "Phone fields should enforce a minimum length.", "medium");
  }

  if (field.type === "date") {
    add("invalid-date", `${field.label}: impossible date`, "2026-13-40", "Invalid dates should be rejected.", "high");
    add("far-past", `${field.label}: far-past date`, "1900-01-01", "Dates outside the allowed window should be rejected.", "medium");
  }

  if (field.type === "url") {
    add("no-scheme", `${field.label}: missing scheme`, "campus.example", "URL fields should reject values that are not valid URLs.", "medium");
  }

  if (field.type === "select") {
    add("invalid-option", `${field.label}: value that is not in the list`, "NotARealOption", "Select fields should reject values that are not offered options.", "high");
  }

  if (field.type === "checkbox" && field.required) {
    add("unchecked", `${field.label}: left unchecked`, false, "A required agreement checkbox must be checked before submit.", "high");
  }

  if (field.minLength) {
    add("too-short", `${field.label}: shorter than minimum length`, "A".repeat(Math.max(0, field.minLength - 1)), "Values shorter than the minimum length should be rejected.", "medium");
  }

  return cases;
}

export function generateEdgeCases(fields) {
  const cases = fields.flatMap(casesForField);
  cases.push({
    id: "form-double-submit",
    field: "*",
    label: "Whole form",
    title: "Rapid repeated submits",
    value: "double-click submit",
    intent: "Submitting twice quickly should not create duplicate records.",
    severity: "medium",
  });
  cases.push({
    id: "form-all-empty",
    field: "*",
    label: "Whole form",
    title: "Submit with every field empty",
    value: "",
    intent: "An empty form should show validation errors and should not create a record.",
    severity: "high",
  });
  return cases;
}

export function buildPlaywright(project, fields, cases, targetUrl) {
  const url = targetUrl || "http://127.0.0.1:7107/demo";
  const lines = [
    `import { test, expect } from "@playwright/test";`,
    ``,
    `// Generated by BreakBot for: ${project.name}`,
    `// Run against your own local app:`,
    `//   npx playwright test breakbot-${slug(project.name) || "project"}.spec.ts`,
    `// These tests check validation and stability. They are not attack scripts.`,
    ``,
    `const TARGET = process.env.BREAKBOT_TARGET || ${JSON.stringify(url)};`,
    ``,
    `async function openForm(page) {`,
    `  await page.goto(TARGET);`,
    `}`,
    ``,
    `async function fillField(page, name, value) {`,
    `  const locator = page.locator(\`[name="\${name}"], #\${name}\`).first();`,
    `  const tag = await locator.evaluate((el) => el.tagName.toLowerCase()).catch(() => "");`,
    `  const type = await locator.getAttribute("type").catch(() => "");`,
    `  if (type === "checkbox") {`,
    `    if (value) await locator.check();`,
    `    else await locator.uncheck();`,
    `    return;`,
    `  }`,
    `  if (tag === "select") {`,
    `    await locator.selectOption(String(value)).catch(async () => {`,
    `      await locator.selectOption({ label: String(value) }).catch(() => {});`,
    `    });`,
    `    return;`,
    `  }`,
    `  await locator.fill(String(value ?? ""));`,
    `}`,
    ``,
  ];

  const happy = {};
  for (const field of fields) {
    happy[field.name] = sampleValid(field);
  }

  lines.push(`test("happy path: a valid submission is accepted", async ({ page }) => {`);
  lines.push(`  await openForm(page);`);
  for (const field of fields) {
    lines.push(`  await fillField(page, ${JSON.stringify(field.name)}, ${JSON.stringify(happy[field.name])});`);
  }
  lines.push(`  await page.locator('button[type="submit"], input[type="submit"]').first().click();`);
  lines.push(`  await expect(page.locator("body")).not.toContainText(/internal server error|cannot read/i);`);
  lines.push(`});`);
  lines.push(``);

  for (const c of cases.slice(0, 24)) {
    lines.push(`test(${JSON.stringify(c.title)}, async ({ page }) => {`);
    lines.push(`  await openForm(page);`);
    for (const field of fields) {
      const value = c.field === field.name ? c.value : c.field === "*" && c.id === "form-all-empty" ? (field.type === "checkbox" ? false : "") : happy[field.name];
      lines.push(`  await fillField(page, ${JSON.stringify(field.name)}, ${JSON.stringify(value)});`);
    }
    if (c.id === "form-double-submit") {
      lines.push(`  const submit = page.locator('button[type="submit"], input[type="submit"]').first();`);
      lines.push(`  await Promise.all([submit.click(), submit.click()]);`);
    } else {
      lines.push(`  await page.locator('button[type="submit"], input[type="submit"]').first().click();`);
    }
    lines.push(`  await expect(page.locator("body")).not.toContainText(/internal server error|stack trace|cannot read/i);`);
    lines.push(`  // Intent: ${c.intent}`);
    lines.push(`});`);
    lines.push(``);
  }

  return lines.join("\n");
}

function sampleValid(field) {
  if (field.type === "email") return "ada@campus.edu";
  if (field.type === "number") return String(field.min ?? 18);
  if (field.type === "tel") return "9876543210";
  if (field.type === "date") return "2026-12-15";
  if (field.type === "url") return "https://campus.example/club";
  if (field.type === "select") return (field.options && field.options[0]) || "Option A";
  if (field.type === "checkbox") return true;
  if (field.type === "password") return "CampusClub1";
  if (field.type === "textarea") return "I want to join the weekend build sessions.";
  return "Ada Lovelace";
}

export function buildChecklist(project, fields, cases) {
  const lines = [
    `# BreakBot checklist — ${project.name}`,
    ``,
    `Use this list to test your own project before a demo or judging round.`,
    ``,
    `## Fields under test`,
    ...fields.map(
      (f) =>
        `- ${f.label} (\`${f.name}\`, ${f.type}${f.required ? ", required" : ", optional"})`
    ),
    ``,
    `## Edge cases`,
  ];
  for (const c of cases) {
    lines.push(`- [ ] **${c.severity.toUpperCase()}** ${c.title}`);
    lines.push(`  - Intent: ${c.intent}`);
    lines.push(`  - Try: \`${formatValue(c.value)}\``);
  }
  lines.push(``);
  lines.push(`## After each case`);
  lines.push(`- [ ] The page does not crash or show a stack trace.`);
  lines.push(`- [ ] Invalid input is rejected with a readable message.`);
  lines.push(`- [ ] Valid Unicode and Burmese text is handled cleanly.`);
  lines.push(`- [ ] A second rapid submit does not create a duplicate.`);
  return lines.join("\n");
}

function formatValue(value) {
  if (typeof value === "boolean") return value ? "checked" : "unchecked";
  const text = String(value);
  return text.length > 60 ? `${text.slice(0, 57)}...` : text;
}

export function isLocalTarget(urlString) {
  try {
    const url = new URL(urlString);
    return ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  } catch {
    return false;
  }
}

async function fetchWithTimeout(url, options = {}, ms = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...options, signal: controller.signal, redirect: "manual" });
  } finally {
    clearTimeout(timer);
  }
}

function happyPayload(fields) {
  const body = {};
  for (const field of fields) {
    body[field.name] = sampleValid(field);
  }
  return body;
}

function looksLikeCrash(status, text) {
  if (status >= 500) return true;
  return /internal server error|stack trace|cannot read|undefined is not/i.test(text);
}

function looksAccepted(status, text) {
  if (status >= 300 && status < 400) return true;
  if (status >= 200 && status < 300) {
    if (/error|invalid|required|must be|please/i.test(text) && !/success|welcome|registered|saved|thanks/i.test(text)) {
      return false;
    }
    return true;
  }
  return false;
}

export async function runLiveChecks(targetUrl, fields, cases) {
  const findings = [];
  const page = await fetchWithTimeout(targetUrl);
  const html = await page.text();
  if (!page.ok && page.status !== 304) {
    findings.push({
      id: "target-unreachable",
      severity: "critical",
      title: "Local target did not load",
      detail: `GET ${targetUrl} returned HTTP ${page.status}.`,
      fix: "Start the app under test and confirm the URL opens in a browser.",
      caseId: null,
    });
    return findings;
  }

  for (const field of fields) {
    const nameHit =
      html.includes(`name="${field.name}"`) ||
      html.includes(`name='${field.name}'`) ||
      html.includes(`id="${field.name}"`);
    if (!nameHit) {
      findings.push({
        id: `missing-field-${field.name}`,
        severity: "medium",
        title: `Could not find field ${field.label} on the page`,
        detail: `The live page HTML does not mention name or id "${field.name}". The generated tests may need selector edits.`,
        fix: `Give the ${field.label} control a stable name="${field.name}" attribute.`,
        caseId: null,
      });
    }
  }

  const actionMatch = html.match(/<form[^>]*action=["']([^"']*)["']/i);
  const methodMatch = html.match(/<form[^>]*method=["']([^"']*)["']/i);
  const action = actionMatch ? new URL(actionMatch[1] || targetUrl, targetUrl).toString() : targetUrl;
  const method = (methodMatch?.[1] || "POST").toUpperCase();

  if (!isLocalTarget(action)) {
    findings.push({
      id: "non-local-action",
      severity: "high",
      title: "Form action is not a local URL",
      detail: `BreakBot only live-checks localhost targets. Form action resolved to ${action}.`,
      fix: "Point the form at a local route while you test.",
      caseId: null,
    });
    return findings;
  }

  const submit = async (payload) => {
    const body = new URLSearchParams();
    for (const [key, value] of Object.entries(payload)) {
      if (typeof value === "boolean") {
        if (value) body.set(key, "on");
      } else {
        body.set(key, String(value ?? ""));
      }
    }
    const res = await fetchWithTimeout(action, {
      method,
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    const text = await res.text();
    return { status: res.status, text };
  };

  const happy = happyPayload(fields);
  const happyRes = await submit(happy);
  if (looksLikeCrash(happyRes.status, happyRes.text)) {
    findings.push({
      id: "happy-crash",
      severity: "critical",
      title: "Valid submission crashed the app",
      detail: `A complete valid payload returned HTTP ${happyRes.status}.`,
      fix: "Fix the submit handler so a valid form saves cleanly and returns a success page.",
      caseId: "happy-path",
    });
  }

  for (const c of cases) {
    if (c.field === "*" && c.id === "form-double-submit") {
      const first = await submit(happy);
      const second = await submit(happy);
      if (looksAccepted(first.status, first.text) && looksAccepted(second.status, second.text)) {
        findings.push({
          id: c.id,
          severity: "medium",
          title: c.title,
          detail: "Two identical valid submits were both accepted. The demo may create duplicate records.",
          fix: "Disable the submit button after the first click and ignore duplicate requests on the server.",
          caseId: c.id,
        });
      }
      continue;
    }

    const payload = { ...happy };
    if (c.field === "*") {
      for (const field of fields) {
        payload[field.name] = field.type === "checkbox" ? false : "";
      }
    } else {
      payload[c.field] = c.value;
    }

    let result;
    try {
      result = await submit(payload);
    } catch (err) {
      findings.push({
        id: c.id,
        severity: "critical",
        title: `${c.title} caused a network or server failure`,
        detail: err.message,
        fix: "Catch invalid input in the submit handler and return a validation error instead of throwing.",
        caseId: c.id,
      });
      continue;
    }

    if (looksLikeCrash(result.status, result.text)) {
      findings.push({
        id: c.id,
        severity: "critical",
        title: `${c.title} crashed the app`,
        detail: `HTTP ${result.status}. ${c.intent}`,
        fix: "Validate this input on the server and return a 400-style error page, never an unhandled exception.",
        caseId: c.id,
      });
      continue;
    }

    const shouldReject =
      c.severity === "high" ||
      c.id.endsWith("-empty") ||
      c.id.endsWith("-no-at") ||
      c.id.endsWith("-negative") ||
      c.id === "form-all-empty" ||
      c.id.endsWith("-invalid-option") ||
      c.id.endsWith("-unchecked") ||
      c.id.endsWith("-too-long") ||
      c.id.endsWith("-text-in-number");

    if (shouldReject && looksAccepted(result.status, result.text)) {
      findings.push({
        id: c.id,
        severity: c.severity === "low" ? "medium" : c.severity,
        title: `${c.title} was accepted`,
        detail: `${c.intent} The live check submitted \`${formatValue(c.value)}\` and the app treated it as success.`,
        fix: fixForCase(c),
        caseId: c.id,
      });
    }
  }

  return findings;
}

function fixForCase(c) {
  if (c.id.endsWith("-empty") || c.id === "form-all-empty") {
    return "Reject empty required fields on both the client and the server, and show the missing field names.";
  }
  if (c.id.endsWith("-too-long")) {
    return "Enforce maxLength in the input and again on the server before saving.";
  }
  if (c.id.endsWith("-negative") || c.id.endsWith("-text-in-number")) {
    return "Parse numbers strictly and reject values outside the allowed min/max range.";
  }
  if (c.id.endsWith("-no-at") || c.id.endsWith("-no-domain")) {
    return "Validate email format on the server, not only with the browser's type=email hint.";
  }
  if (c.id.endsWith("-unicode") || c.id.endsWith("-special")) {
    return "Accept valid names, store them as UTF-8, and escape output when rendering.";
  }
  return "Add a server-side rule for this case and return a clear validation message.";
}

function staticFindings(fields, cases) {
  const findings = [];
  for (const field of fields) {
    if (field.required && field.maxLength == null && ["text", "textarea", "email"].includes(field.type)) {
      findings.push({
        id: `spec-max-${field.name}`,
        severity: "medium",
        title: `${field.label} has no documented maximum length`,
        detail: "Without a max length, very long input can break layout or storage.",
        fix: `Document and enforce a maxLength for ${field.label}.`,
        caseId: `${field.name}-too-long`,
      });
    }
    if (field.type === "number" && field.min == null) {
      findings.push({
        id: `spec-min-${field.name}`,
        severity: "medium",
        title: `${field.label} has no documented minimum`,
        detail: "Number fields without a minimum often accept negative values.",
        fix: `Set a minimum for ${field.label} and reject anything smaller.`,
        caseId: `${field.name}-negative`,
      });
    }
  }
  if (cases.length === 0) {
    findings.push({
      id: "no-cases",
      severity: "high",
      title: "No fields were understood",
      detail: "BreakBot could not find form fields in the description.",
      fix: "Paste a field list such as: Email (email, required) or load the demo spec.",
      caseId: null,
    });
  }
  return findings;
}

function rankFindings(findings) {
  return [...findings].sort(
    (a, b) => (SEVERITY_RANK[a.severity] ?? 9) - (SEVERITY_RANK[b.severity] ?? 9)
  );
}

function summarize(project, findings, mode, caseCount) {
  const counts = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const f of findings) counts[f.severity] = (counts[f.severity] || 0) + 1;
  const top = findings[0];
  return {
    headline: top
      ? `${findings.length} issues found on ${project.name}. Highest: ${top.severity} — ${top.title}`
      : `No blocking issues found on ${project.name}.`,
    counts,
    caseCount,
    mode,
    advice: top
      ? "Fix critical and high items before the demo, then re-run BreakBot."
      : "Keep the generated Playwright file in the repo and re-run it after each change.",
  };
}

export async function runBreakBot({ project, fields, description, targetUrl, live }) {
  const trace = [];
  const push = (step, title, detail, status = "done") => {
    trace.push({ step, title, detail, status, at: new Date().toISOString() });
  };

  const llm = llmStatus();
  push(
    1,
    "Understand inputs",
    fields.length
      ? `Loaded ${fields.length} structured fields for ${project.name}.`
      : `No structured fields yet. Reading the project description.`
  );

  let resolved = normalizeFields(fields);
  if (resolved.length === 0) {
    resolved = parseFieldsFromDescription(description || project.description);
    trace[trace.length - 1].detail = resolved.length
      ? `Inferred ${resolved.length} fields from the description: ${resolved.map((f) => f.label).join(", ")}.`
      : "Could not infer fields from the description.";
  }

  if (llm.enabled) {
    const extra = await completeJson(
      "You help student teams test their own web forms. Return JSON only: {\"notes\": string, \"extraCases\": [{\"field\": string, \"title\": string, \"value\": string, \"intent\": string, \"severity\": \"low\"|\"medium\"|\"high\"}]}. Do not include exploit payloads, injection strings, or attack instructions. Focus on validation, empty input, length, Unicode, and usability.",
      JSON.stringify({ project: project.name, description, fields: resolved })
    );
    if (extra?.notes) {
      trace[0].detail += ` LLM notes (${llm.provider}): ${extra.notes}`;
    }
  } else {
    trace[0].detail += " No LLM key set. Using the offline rule-based reader.";
  }

  const cases = generateEdgeCases(resolved);
  push(2, "Generate edge cases", `Proposed ${cases.length} cases covering empty, long, Unicode, Burmese, special characters, negatives, and repeated submits.`);

  if (llm.enabled) {
    const extra = await completeJson(
      "Return JSON {\"extraCases\": [{\"field\": string, \"title\": string, \"value\": string, \"intent\": string, \"severity\": \"low\"|\"medium\"|\"high\"}]}. Only validation and robustness cases for the student's own form. No exploits.",
      JSON.stringify({ fields: resolved })
    );
    if (Array.isArray(extra?.extraCases)) {
      for (const [i, c] of extra.extraCases.slice(0, 6).entries()) {
        cases.push({
          id: `llm-${i}`,
          field: c.field || "*",
          label: c.field || "Whole form",
          title: c.title || "LLM suggested case",
          value: c.value ?? "",
          intent: c.intent || "Additional robustness check.",
          severity: ["low", "medium", "high"].includes(c.severity) ? c.severity : "medium",
        });
      }
      push(2, "Generate edge cases", `LLM added ${Math.min(extra.extraCases.length, 6)} extra validation cases.`);
    }
  }

  const playwright = buildPlaywright(project, resolved, cases, targetUrl);
  const checklist = buildChecklist(project, resolved, cases);
  push(3, "Create tests", "Wrote a Playwright spec and a manual checklist from the edge-case list.");

  let findings = staticFindings(resolved, cases);
  let mode = "spec-only";

  if (live && targetUrl) {
    if (!isLocalTarget(targetUrl)) {
      push(
        4,
        "Run safe checks",
        `Skipped live checks because ${targetUrl} is not localhost. BreakBot only probes a local app you are running.`,
        "skipped"
      );
      findings.push({
        id: "live-skipped-remote",
        severity: "low",
        title: "Live check skipped for a non-local URL",
        detail: "Download the Playwright file and run it yourself against your own app.",
        fix: "Use http://127.0.0.1 or the bundled /demo app for live checks.",
        caseId: null,
      });
    } else {
      try {
        const liveFindings = await runLiveChecks(targetUrl, resolved, cases);
        findings = findings.concat(liveFindings);
        mode = "live-local";
        push(4, "Run safe checks", `Probed ${targetUrl} with ${cases.length} safe validation payloads. ${liveFindings.length} live findings.`);
      } catch (err) {
        push(4, "Run safe checks", `Live check failed: ${err.message}`, "error");
        findings.push({
          id: "live-error",
          severity: "high",
          title: "Live check could not finish",
          detail: err.message,
          fix: "Confirm the local app is running, then re-run the analysis.",
          caseId: null,
        });
      }
    }
  } else {
    push(4, "Run safe checks", "No local target URL. Spec review, Playwright file, and checklist only.", "skipped");
  }

  findings = rankFindings(findings);
  const summary = summarize(project, findings, mode, cases.length);
  push(5, "Summarize", summary.headline);

  return {
    fields: resolved,
    cases,
    findings,
    trace,
    playwright,
    checklist,
    summary,
    mode,
    llm,
  };
}
