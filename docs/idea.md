# BreakBot — idea brief

**Hackathon:** BuildAndBreak India National Hackathon  
**Organizer:** BuildX  
**Tracks:** Agentic AI, Full-Stack Product Engineering  
**Round 1 deliverable:** structured idea PDF

## Problem

Student teams demo web apps that break on empty inputs, odd characters, unexpected numbers, or a double-clicked submit button. Most teams never write tests, so judges find the bugs first.

## Who faces it

Student developers and hackathon teams who need to test their own projects before judging. The same gap shows up in course demos and club tools.

## Proposed solution

BreakBot is an agent that takes a project description or a form specification (fields, types, rules). It understands the inputs, proposes edge cases, writes runnable tests, runs safe checks against a local app when possible, and produces a break report ranked by severity with suggested fixes.

The bundled demo is a loose Campus Club Signup form. Live checks stay on localhost. Remote URLs still get cases, a Playwright file, and a checklist.

## Core features

1. Input a project description or form specification.
2. Visible agent pipeline: understand inputs, generate edge cases, create tests, run safe checks, summarize.
3. Downloadable Playwright test file and manual checklist.
4. Break report with severity and fix suggestions.
5. History of past reports per project.
6. Optional live check of the bundled local demo app.

## Agent pipeline

1. **Understand inputs** — read structured fields or infer them from the description.
2. **Generate edge cases** — empty, whitespace, very long, Unicode and Burmese text, special characters, negative numbers, invalid email, rapid repeated submits.
3. **Create tests** — Playwright spec plus a markdown checklist.
4. **Run safe checks** — POST validation payloads to a local target only.
5. **Summarize** — rank findings and suggest fixes.

Offline, every step is rule-based. If `GROQ_API_KEY`, `GEMINI_API_KEY`, or `OPENAI_API_KEY` is set, the agent may ask the model for extra validation notes. A failed call falls back to the rules.

## Stack

- React + TypeScript frontend
- Node.js + Express backend
- SQLite (`node:sqlite`) for projects and report history
- Generated Playwright tests
- Optional LLM, with a rule-based fallback

## Why it fits BuildAndBreak

The event name is about building and then breaking. BreakBot is a defensive test tool for the team's own app. It combines an agentic workflow with a full-stack product: saved projects, downloadable tests, and a report a judge can open.

## Round 2 / Round 3 improvements we would promise

1. Selector mapping so generated Playwright tests match custom field names automatically.
2. Re-run a saved report after a fix and show which findings closed.
3. Export the break report as a one-page PDF for the demo table.

## Demo plan

1. Start the app locally.
2. Load the bundled Campus Club Signup spec.
3. Run the agent and show the live findings (empty name, bad email, negative age, over-long bio, double submit).
4. Download the Playwright file and checklist.
5. Open History to show the seeded earlier report.
