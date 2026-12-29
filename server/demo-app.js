const submissions = [];

function page(body) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Campus Club Signup — BreakBot demo</title>
  <style>
    body { font-family: Georgia, serif; background: #f6f1e7; color: #1d1a16; margin: 0; }
    main { max-width: 640px; margin: 32px auto; background: white; padding: 28px; border-radius: 16px; box-shadow: 0 10px 30px rgba(0,0,0,.08); }
    h1 { margin-top: 0; }
    label { display: block; margin: 12px 0 4px; font-weight: 700; }
    input, select, textarea { width: 100%; padding: 8px; font: inherit; box-sizing: border-box; }
    input[type="checkbox"] { width: auto; margin-right: 8px; }
    button { margin-top: 16px; padding: 10px 16px; font: inherit; background: #9a3412; color: white; border: 0; border-radius: 8px; }
    .note { background: #fff7ed; padding: 10px 12px; border-radius: 8px; }
    .ok { background: #ecfdf5; padding: 12px; border-radius: 8px; }
    .bio { overflow-wrap: anywhere; }
    a { color: #9a3412; }
    label.agree { display: flex; align-items: center; font-weight: 700; }
  </style>
</head>
<body>
  <main>${body}</main>
</body>
</html>`;
}

export function demoGet(_req, res) {
  res.type("html").send(
    page(`
      <p class="note">This bundled demo is intentionally loose so BreakBot can find gaps. It is only for local testing.</p>
      <h1>Campus Club Signup</h1>
      <form method="post" action="/demo">
        <label for="fullName">Full name</label>
        <input id="fullName" name="fullName" />
        <label for="email">University email</label>
        <input id="email" name="email" />
        <label for="age">Age</label>
        <input id="age" name="age" />
        <label for="phone">Phone</label>
        <input id="phone" name="phone" />
        <label for="track">Club track</label>
        <select id="track" name="track">
          <option value="">Choose a track</option>
          <option>Robotics</option>
          <option>Web</option>
          <option>Design</option>
          <option>Outreach</option>
        </select>
        <label for="bio">Short bio</label>
        <textarea id="bio" name="bio" rows="4"></textarea>
        <label class="agree"><input id="agree" name="agree" type="checkbox" /> I agree to the club rules</label>
        <button type="submit">Join the club</button>
      </form>
      <p><a href="/">Back to BreakBot</a></p>
    `)
  );
}

export function demoPost(req, res) {
  const data = req.body || {};
  // Intentionally weak validation: empty names, bad emails, negative ages,
  // over-long bios, and duplicate submits are accepted.
  const record = {
    fullName: data.fullName || "",
    email: data.email || "",
    age: data.age || "",
    phone: data.phone || "",
    track: data.track || "",
    bio: data.bio || "",
    agree: Boolean(data.agree),
    at: new Date().toISOString(),
  };
  submissions.push(record);
  res.type("html").send(
    page(`
      <div class="ok">
        <h1>Success — you are on the list</h1>
        <p>Thanks, ${escapeHtml(record.fullName) || "(no name)"}.</p>
        <p>Email: ${escapeHtml(record.email) || "(none)"} · Age: ${escapeHtml(String(record.age))}</p>
        <p class="bio">Bio: ${escapeHtml(record.bio)}</p>
        <p>Total signups stored in this demo process: ${submissions.length}</p>
      </div>
      <p><a href="/demo">Submit another</a> · <a href="/">Back to BreakBot</a></p>
    `)
  );
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
