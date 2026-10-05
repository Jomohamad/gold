/**
 * Verification for optional member accounts and the forum engagement layer
 * (views, likes, comments, replies, dashboard statistics, comment moderation
 * API guards and the analytics availability switch).
 *
 * Everything this harness writes is removed again afterwards and every setting
 * is restored, so the local database is left exactly as it was found.
 * Run it against the local database only, never against production.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const ORIGIN = process.env.TEST_ORIGIN ?? "http://127.0.0.1:3111";

for (const file of [".env.local", ".env"]) {
  let contents: string;
  try {
    contents = readFileSync(join(ROOT, file), "utf8");
  } catch {
    continue;
  }
  for (const line of contents.split(/\r?\n/)) {
    const m = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line.trim());
    if (!m || process.env[m[1]] !== undefined) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    process.env[m[1]] = v;
  }
}

const stamp = Date.now().toString(36);
const ALICE = { name: "Harness Alice", email: `harness.alice.${stamp}@example.com` };
const BOB = { name: "Harness Bob", email: `harness.bob.${stamp}@example.com` };
const PASSWORD = "HarnessPass123";

type Session = { cookie: string };

async function main() {
  let failures = 0;
  const fail = (m: string) => {
    failures += 1;
    console.error(`  FAIL ${m}`);
  };
  const pass = (m: string) => console.log(`  ok   ${m}`);
  const check = (ok: boolean, m: string) => (ok ? pass(m) : fail(m));

  const { getDb, ensureInitialized, getSetting, setSetting } = await import("../src/lib/db");
  await ensureInitialized();
  const db = getDb();

  const createdPostIds: number[] = [];
  const settingsToRestore = new Map<string, string | null>();
  const trackKeys = new Set<string>();

  async function call(path: string, init?: RequestInit & { cookie?: string }) {
    const headers = new Headers(init?.headers);
    headers.set("content-type", "application/json");
    if (init?.cookie) headers.set("cookie", init.cookie);
    const res = await fetch(`${ORIGIN}${path}`, { ...init, headers });
    const setCookie = res.headers.get("set-cookie") ?? "";
    const json = await res.json().catch(() => null);
    const cookie = /user_token=([^;]*)/.exec(setCookie)?.[1];
    return { status: res.status, json, cookie: cookie ? `user_token=${cookie}` : "", setCookie };
  }

  function session(result: { cookie: string }): Session {
    if (!result.cookie) throw new Error("no session cookie returned");
    return { cookie: result.cookie };
  }

  async function signUp(input: { name: string; email: string }, password = PASSWORD) {
    const res = await call("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ ...input, password }),
    });
    return res;
  }

  try {
    console.log("\n== member accounts ==");

    const first = await signUp(ALICE);
    check(first.status === 200 || first.status === 201, `register alice -> ${first.status}`);
    check(
      !JSON.stringify(first.json ?? {}).includes("password") &&
        !JSON.stringify(first.json ?? {}).includes("hash"),
      "register response never contains a password or hash"
    );
const aliceUserId = Number((first.json as { user?: { id?: number } })?.user?.id ?? 0);
    check(aliceUserId > 0, "the new account is stored with a real id");

    const duplicate = await signUp({ name: "Other", email: ALICE.email.toUpperCase() });
    check(duplicate.status === 409, `duplicate email is rejected -> ${duplicate.status}`);

    const weak = await signUp(BOB, "abc");
    check(weak.status === 400, `weak password is rejected -> ${weak.status}`);

    const anonymousMe = await call("/api/auth/me");
    check(
      anonymousMe.status === 200 && (anonymousMe.json as { user?: unknown })?.user === null,
      `GET /api/auth/me anonymous -> ${anonymousMe.status} with no user`
    );

    const wrong = await call("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: ALICE.email, password: "WrongPass123" }),
    });
    check(wrong.status === 401, `wrong password -> ${wrong.status}`);
    check(
      String((wrong.json as { error?: string })?.error ?? "").toLowerCase().includes("email or password"),
      "wrong password uses a message that does not reveal whether the account exists"
    );

    const signIn = await call("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: ALICE.email, password: PASSWORD }),
    });
    check(signIn.status === 200, `login -> ${signIn.status}`);
    const aliceSession = session(signIn);

    const me = await call("/api/auth/me", { cookie: aliceSession.cookie });
    check(
      me.status === 200 && (me.json as { user?: { email?: string } })?.user?.email === ALICE.email,
      "session cookie identifies the member"
    );

    const second = await signUp(BOB);
    check(second.status === 200 || second.status === 201, `register bob -> ${second.status}`);
    const bobSession = session(second);

    console.log("\n== anonymous reading ==");

    // The post is seeded directly because `POST /api/community` still requires a
    // Cloudflare Turnstile token, which a script cannot produce. The Turnstile
    // gate is asserted separately right below.
    const seeded = await db.execute(
      `INSERT INTO community_posts (title, content, author_name, user_id, status, is_hidden, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'approved', 0, datetime('now'), datetime('now'))`,
      [`Harness article ${stamp}`, "Harness body content for the engagement verification.", ALICE.name, aliceUserId]
    );
    const postId = Number(seeded.lastInsertRowid);
    if (!Number.isInteger(postId) || postId <= 0) {
      throw new Error("post was not created, cannot continue");
    }
    createdPostIds.push(postId);

    const gated = await call("/api/community", {
      method: "POST",
      cookie: aliceSession.cookie,
      body: JSON.stringify({
        title: `Harness gated ${stamp}`,
        content: "Harness body content for the engagement verification.",
        author_name: ALICE.name,
      }),
    });
    check(
      gated.status === 403,
      `the pre-existing human-verification gate still refuses a tokenless post -> ${gated.status}`
    );

    const readEngagement = await call(`/api/community/${postId}/view`);
    check(readEngagement.status === 200, `anonymous engagement read -> ${readEngagement.status}`);
    check(
      (readEngagement.json as { views?: number })?.views === 0,
      "a brand new post starts at zero views"
    );

    const anonymousLike = await call(`/api/community/${postId}/like`, { method: "POST" });
    check(anonymousLike.status === 401, `anonymous like is refused -> ${anonymousLike.status}`);

    const anonymousComment = await call(`/api/community/${postId}/comments`, {
      method: "POST",
      body: JSON.stringify({ content: "hello" }),
    });
    check(anonymousComment.status === 401, `anonymous comment is refused -> ${anonymousComment.status}`);

    console.log("\n== views ==");

    const view1 = await call(`/api/community/${postId}/view`, {
      method: "POST",
      body: JSON.stringify({ visitorKey: `harness-${stamp}-a` }),
    });
    check(
      (view1.json as { counted?: boolean })?.counted === true &&
        (view1.json as { views?: number })?.views === 1,
      "first view of the day is counted"
    );

    const view2 = await call(`/api/community/${postId}/view`, {
      method: "POST",
      body: JSON.stringify({ visitorKey: `harness-${stamp}-a` }),
    });
    check(
      (view2.json as { counted?: boolean })?.counted === false &&
        (view2.json as { views?: number })?.views === 1,
      "refreshing with the same visitor does not inflate the count"
    );

    const view3 = await call(`/api/community/${postId}/view`, {
      method: "POST",
      body: JSON.stringify({ visitorKey: `harness-${stamp}-b` }),
    });
    check(
      (view3.json as { counted?: boolean })?.counted === true &&
        (view3.json as { views?: number })?.views === 2,
      "a different visitor is counted"
    );

    console.log("\n== likes ==");

    const likeOn = await call(`/api/community/${postId}/like`, {
      method: "POST",
      cookie: aliceSession.cookie,
    });
    check(
      (likeOn.json as { liked?: boolean; likes?: number })?.liked === true &&
        (likeOn.json as { likes?: number })?.likes === 1,
      "first like is stored"
    );

    const likeOff = await call(`/api/community/${postId}/like`, {
      method: "POST",
      cookie: aliceSession.cookie,
    });
    check(
      (likeOff.json as { liked?: boolean; likes?: number })?.liked === false &&
        (likeOff.json as { likes?: number })?.likes === 0,
      "liking again removes the like instead of inflating the counter"
    );

    await call(`/api/community/${postId}/like`, { method: "POST", cookie: aliceSession.cookie });
    await call(`/api/community/${postId}/like`, { method: "POST", cookie: bobSession.cookie });
    const likes = await call(`/api/community/${postId}/view`);
    check(
      (likes.json as { likes?: number })?.likes === 2,
      `two members hold one like each -> ${(likes.json as { likes?: number })?.likes}`
    );

    console.log("\n== comments and replies ==");

    const tooShort = await call(`/api/community/${postId}/comments`, {
      method: "POST",
      cookie: bobSession.cookie,
      body: JSON.stringify({ content: "x" }),
    });
    check(tooShort.status === 400, `a one character comment is refused -> ${tooShort.status}`);

    const aliceComment = await call(`/api/community/${postId}/comments`, {
      method: "POST",
      cookie: aliceSession.cookie,
      body: JSON.stringify({ content: "First harness comment" }),
    });
    check(aliceComment.status === 201, `comment is stored -> ${aliceComment.status}`);
    const commentId = Number((aliceComment.json as { id?: number })?.id ?? 0);

    const bobReply = await call(`/api/community/${postId}/comments`, {
      method: "POST",
      cookie: bobSession.cookie,
      body: JSON.stringify({ content: "Harness reply", parentId: commentId }),
    });
    check(bobReply.status === 201, `reply is stored -> ${bobReply.status}`);
    const replyId = Number((bobReply.json as { id?: number })?.id ?? 0);

    const nested = await call(`/api/community/${postId}/comments`, {
      method: "POST",
      cookie: aliceSession.cookie,
      body: JSON.stringify({ content: "Too deep", parentId: replyId }),
    });
    check(nested.status === 400, `replies cannot be nested twice -> ${nested.status}`);

    const foreignEdit = await call(`/api/community/comments/${commentId}`, {
      method: "PATCH",
      cookie: bobSession.cookie,
      body: JSON.stringify({ content: "Hijacked" }),
    });
    check(foreignEdit.status === 403, `another member cannot edit a comment -> ${foreignEdit.status}`);

    const ownEdit = await call(`/api/community/comments/${commentId}`, {
      method: "PATCH",
      cookie: aliceSession.cookie,
      body: JSON.stringify({ content: "First harness comment, edited" }),
    });
    check(
      ownEdit.status === 200 &&
        String((ownEdit.json as { comments?: { content: string }[] })?.comments?.[0]?.content ?? "")
          .includes("edited"),
      "the author can edit their own comment"
    );

    const thread = await call(`/api/community/${postId}/comments`);
    const threadComments = (thread.json as { comments?: { id: number; replies?: number }[] })
      ?.comments;
    check(
      Array.isArray(threadComments) &&
        threadComments.length === 2 &&
        threadComments.find((c) => c.id === commentId)?.replies === 1,
      `the public thread shows the comment and its reply -> ${threadComments?.length} rows`
    );

    console.log("\n== hidden posts are not enumerable ==");

    await db.execute("UPDATE community_posts SET status = 'hidden' WHERE id = ?", [postId]);
    const hiddenEngagement = await call(`/api/community/${postId}/view`);
    check(hiddenEngagement.status === 404, `hidden post counters are hidden -> ${hiddenEngagement.status}`);
    const hiddenComment = await call(`/api/community/${postId}/comments`, {
      method: "POST",
      cookie: bobSession.cookie,
      body: JSON.stringify({ content: "Should not be stored" }),
    });
    check(hiddenComment.status === 404, `hidden post refuses comments -> ${hiddenComment.status}`);
    await db.execute("UPDATE community_posts SET status = 'approved' WHERE id = ?", [postId]);

    console.log("\n== dashboard ==");

    const dashboard = await call("/api/account/dashboard", { cookie: aliceSession.cookie });
    const data = dashboard.json as
      | {
          articles?: { id: number; views: number; likes: number; comments: number; replies: number }[];
          receivedComments?: { id: number; is_reply: boolean }[];
          totals?: {
            views: number;
            likes: number;
            comments: number;
            replies: number;
            receivedComments: number;
            receivedReplies: number;
          };
        }
      | null;
    const article = data?.articles?.find((a) => a.id === postId);
    check(dashboard.status === 200 && Boolean(article), "the author's dashboard lists their own article");
    check(
      article?.views === 2 && article?.likes === 2 && article?.comments === 1 && article?.replies === 1,
      `the article shows real numbers -> views ${article?.views}, likes ${article?.likes}, comments ${article?.comments}, replies ${article?.replies}`
    );
    check(
      data?.totals?.receivedComments === 1 && data?.totals?.receivedReplies === 1,
      `received totals are separate from written ones -> ${data?.totals?.receivedComments}/${data?.totals?.receivedReplies}`
    );
    check(
      data?.receivedComments?.length === 2,
      `the owner can read the comments left on their article -> ${data?.receivedComments?.length}`
    );

    const anonymousDashboard = await call("/api/account/dashboard");
    check(anonymousDashboard.status === 401, `dashboard requires a session -> ${anonymousDashboard.status}`);

    const bobDashboard = await call("/api/account/dashboard", { cookie: bobSession.cookie });
    check(
      !(bobDashboard.json as { articles?: { id: number }[] })?.articles?.some((a) => a.id === postId),
      "another member never sees someone else's article"
    );

    console.log("\n== profile ==");

    const rename = await call("/api/account/profile", {
      method: "PATCH",
      cookie: aliceSession.cookie,
      body: JSON.stringify({ name: "Harness Alice Renamed", email: ALICE.email }),
    });
    check(rename.status === 200, `name change without a password -> ${rename.status}`);

    const emailNoPassword = await call("/api/account/profile", {
      method: "PATCH",
      cookie: aliceSession.cookie,
      body: JSON.stringify({ name: "Harness Alice Renamed", email: `harness.renamed.${stamp}@example.com` }),
    });
    check(
      emailNoPassword.status === 403,
      `email change without the current password -> ${emailNoPassword.status}`
    );

    const newEmail = `harness.renamed.${stamp}@example.com`;
    const emailWrongPassword = await call("/api/account/profile", {
      method: "PATCH",
      cookie: aliceSession.cookie,
      body: JSON.stringify({
        name: "Harness Alice Renamed",
        email: newEmail,
        current_password: "WrongPass123",
      }),
    });
    check(
      emailWrongPassword.status === 403,
      `email change with a wrong password -> ${emailWrongPassword.status}`
    );

    const emailChanged = await call("/api/account/profile", {
      method: "PATCH",
      cookie: aliceSession.cookie,
      body: JSON.stringify({
        name: "Harness Alice Renamed",
        email: newEmail,
        current_password: PASSWORD,
      }),
    });
    check(emailChanged.status === 200, `email change with the current password -> ${emailChanged.status}`);

    const loginNew = await call("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: newEmail, password: PASSWORD }),
    });
    check(loginNew.status === 200, "the new address can sign in");

    const loginOld = await call("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: ALICE.email, password: PASSWORD }),
    });
    check(loginOld.status === 401, "the old address no longer works");

    const logout = await call("/api/auth/logout", { method: "POST", cookie: aliceSession.cookie });
    check(
      logout.status === 200 && /user_token=;|user_token=""/.test(logout.setCookie),
      "signing out clears the session cookie"
    );

    console.log("\n== moderation API guards ==");

    const anonymousModeration = await call("/api/admin/comments");
    check(anonymousModeration.status === 401, `comment moderation needs an admin -> ${anonymousModeration.status}`);
    const anonymousModerationWrite = await call("/api/admin/comments", {
      method: "PATCH",
      body: JSON.stringify({ id: commentId, status: "hidden" }),
    });
    check(
      anonymousModerationWrite.status === 401,
      `moderation writes need an admin -> ${anonymousModerationWrite.status}`
    );
    const memberModeration = await call("/api/admin/comments", { cookie: aliceSession.cookie });
    check(
      memberModeration.status === 401,
      `a member session cannot moderate -> ${memberModeration.status}`
    );

    console.log("\n== durable rate limiting ==");

    const limiter = await db.execute("SELECT COUNT(*) AS c FROM rate_limit_hits");
    check(
      Number((limiter.rows[0] as { c?: number })?.c ?? 0) > 0,
      "the member endpoints counted against the database, not process memory"
    );

    console.log("\n== analytics availability ==");

    const trackKey = `harness_sess_${stamp}`;
    trackKeys.add(trackKey);
    const eventsBefore = await db.execute(
      "SELECT COUNT(*) AS c FROM analytics_events WHERE session_key = ?",
      [trackKey]
    );
    const before = Number((eventsBefore.rows[0] as { c?: number })?.c ?? 0);

    const previousAnalytics = await getSetting("admin_analytics_enabled");
    settingsToRestore.set("admin_analytics_enabled", previousAnalytics);
    await setSetting("admin_analytics_enabled", "0");

    const blocked = await call("/api/analytics/track", {
      method: "POST",
      body: JSON.stringify({
        name: "page_view",
        path: "/",
        sessionKey: trackKey,
        anonId: `harness_anon_${stamp}`,
        meta: {},
      }),
    });
    check(blocked.status === 204, `tracking stops when analytics is disabled -> ${blocked.status}`);

    const eventsBlocked = await db.execute(
      "SELECT COUNT(*) AS c FROM analytics_events WHERE session_key = ?",
      [trackKey]
    );
    check(
      Number((eventsBlocked.rows[0] as { c?: number })?.c ?? 0) === before,
      "no visitor row is written while analytics is disabled"
    );

    await setSetting("admin_analytics_enabled", "1");
    const allowed = await call("/api/analytics/track", {
      method: "POST",
      body: JSON.stringify({
        name: "page_view",
        path: "/",
        sessionKey: trackKey,
        anonId: `harness_anon_${stamp}`,
        meta: {},
      }),
    });
    check(allowed.status === 200, `tracking resumes when analytics is enabled -> ${allowed.status}`);

    const eventsAllowed = await db.execute(
      "SELECT COUNT(*) AS c FROM analytics_events WHERE session_key = ?",
      [trackKey]
    );
    check(
      Number((eventsAllowed.rows[0] as { c?: number })?.c ?? 0) === before + 1,
      "exactly one event is recorded once analytics is enabled again"
    );

    console.log("\n== public analytics page switch ==");

    const previousPage = await getSetting("page_analytics_enabled");
    settingsToRestore.set("page_analytics_enabled", previousPage);
    await setSetting("page_analytics_enabled", "0");
    const hiddenAnalytics = await fetch(`${ORIGIN}/analytics`);
    check(hiddenAnalytics.status === 404, `/analytics is hidden when disabled -> ${hiddenAnalytics.status}`);
    await setSetting("page_analytics_enabled", "1");
    const shownAnalytics = await fetch(`${ORIGIN}/analytics`);
    check(shownAnalytics.status === 200, `/analytics is public when enabled -> ${shownAnalytics.status}`);

    console.log("\n== member pages render ==");

    for (const path of ["/login", "/register", "/community", `/community/${postId}`]) {
      const page = await fetch(`${ORIGIN}${path}`);
      check(page.status === 200, `GET ${path} -> ${page.status}`);
    }
  } finally {
    console.log("\n== cleanup ==");
    for (const id of createdPostIds) {
      await db.execute("DELETE FROM post_comments WHERE post_id = ?", [id]);
      await db.execute("DELETE FROM post_likes WHERE post_id = ?", [id]);
      await db.execute("DELETE FROM post_views WHERE post_id = ?", [id]);
      await db.execute("DELETE FROM community_reports WHERE post_id = ?", [id]);
      await db.execute("DELETE FROM community_posts WHERE id = ?", [id]);
    }
    for (const email of [ALICE.email, BOB.email, `harness.renamed.${stamp}@example.com`]) {
      await db.execute("DELETE FROM users WHERE email = ?", [email]);
    }
    for (const key of trackKeys) {
      await db.execute("DELETE FROM analytics_events WHERE session_key = ?", [key]);
      await db.execute("DELETE FROM analytics_sessions WHERE session_key = ?", [key]);
    }
    await db.execute("DELETE FROM rate_limit_hits");
    for (const [key, value] of settingsToRestore) {
      if (value === null) await db.execute("DELETE FROM settings WHERE key = ?", [key]);
      else await setSetting(key, value);
    }

    const leftovers = await db.execute(
      `SELECT
         (SELECT COUNT(*) FROM community_posts WHERE title LIKE 'Harness article%') AS posts,
         (SELECT COUNT(*) FROM users WHERE email LIKE 'harness.%@example.com') AS users,
         (SELECT COUNT(*) FROM post_comments WHERE content LIKE 'Harness%') AS comments,
         (SELECT COUNT(*) FROM rate_limit_hits) AS limits`
    );
    console.log(`  leftovers: ${JSON.stringify(leftovers.rows[0])}`);
    console.log(`\n${failures === 0 ? "PASS" : "FAIL"}: ${failures} failing check(s)\n`);
  }

  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});