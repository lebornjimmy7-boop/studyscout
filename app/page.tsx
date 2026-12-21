"use client";

import { useEffect, useMemo, useState } from "react";
import { TOOLS, type Tool } from "./lib/tools";

const SEARCH_ENDPOINT =
  "https://prestigious-bass-736.ap-southeast-2.convex.site/searchTrials";
// TrialCover's Convex deployment: reuse its real reminders:createReminder
// mutation (daily cron emails before renewal) via the public HTTP API.
const REMINDER_ENDPOINT =
  "https://prestigious-bass-736.ap-southeast-2.convex.cloud/api/mutation";

type Purpose = "learn" | "exam" | "advanced";
type SortKey = "endorsement" | "adoption" | "resource" | "scale" | "free";

const PURPOSES: { id: Purpose; label: string; hint: string }[] = [
  { id: "learn", label: "Learn something new", hint: "Build foundations, step by step" },
  { id: "exam", label: "Exam sprint", hint: "Revise fast, practise, memorise" },
  { id: "advanced", label: "Go deeper", hint: "Advanced study and self-improvement" },
];

const SORT_OPTIONS: { id: SortKey; label: string }[] = [
  { id: "endorsement", label: "Official endorsement" },
  { id: "adoption", label: "Adoption rate" },
  { id: "resource", label: "Resource depth & method" },
  { id: "scale", label: "Learner scale" },
  { id: "free", label: "Free first" },
];

const TOPICS = ["Math", "Science", "Coding", "Language", "Design", "Video", "Music", "Business"];

// Broad words get a nudge: a more specific topic finds sharper places.
const BROAD_TOPICS: Record<string, string[]> = {
  math: ["Calculus", "Algebra", "Statistics", "Geometry"],
  mathematics: ["Calculus", "Algebra", "Statistics", "Geometry"],
  science: ["Physics", "Chemistry", "Biology", "Astronomy"],
  coding: ["Python", "JavaScript", "Web development", "Data structures"],
  programming: ["Python", "JavaScript", "Web development", "Data structures"],
  language: ["English speaking", "Spanish", "Japanese", "IELTS writing"],
  design: ["UI design", "Graphic design", "Presentation design", "3D design"],
  video: ["Video editing", "Motion graphics", "YouTube filmmaking", "Animation"],
  music: ["Piano chords", "Music theory", "Guitar", "Music production"],
  business: ["Marketing", "Finance basics", "Entrepreneurship", "Excel for business"],
};

type WebPick = {
  name: string; url: string; whyEn: string; relevance: number;
  trialDays: number | null; freeTier?: boolean; priceAfter?: string;
};

type Result = {
  name: string; why: string; fits: string; url: string;
  signals: [number, number, number, number] | null;
  trialDays: number | null; freeTier: boolean; studentPlan?: string;
  relevance: number; source: "library" | "web"; kind: "course" | "tool";
};

function weightsFor(purpose: Purpose, custom: SortKey[]): Record<SortKey, number> {
  const w: Record<SortKey, number> = {
    endorsement: 35, adoption: 25, resource: 25, scale: 15, free: 0,
  };
  if (purpose === "exam") { w.resource += 15; w.adoption += 5; w.endorsement -= 10; w.scale -= 10; }
  if (purpose === "advanced") { w.endorsement += 10; w.resource += 10; w.scale -= 10; w.adoption -= 10; }
  for (const k of custom) w[k] += 30;
  const total = Object.values(w).reduce((a, b) => a + b, 0);
  for (const k of Object.keys(w) as SortKey[]) w[k] = w[k] / total;
  return w;
}

function composite(r: Result, w: Record<SortKey, number>): number {
  const freeScore = r.freeTier ? 100 : r.trialDays && r.trialDays > 0 ? 70 : 20;
  // Found-for-you picks carry no invented ratings: they rank on how
  // relevant the search judged them to this topic.
  if (!r.signals) return r.relevance * 0.82 + w.free * freeScore;
  const base =
    w.endorsement * r.signals[0] + w.adoption * r.signals[1] +
    w.resource * r.signals[2] + w.scale * r.signals[3] + w.free * freeScore;
  return base * (0.55 + 0.45 * Math.min(1, r.relevance / 60));
}

function localRelevance(tool: Tool, query: string): number {
  const q = query.toLowerCase();
  const words = q.split(/[^a-z0-9]+/).filter((x) => x.length > 2);
  let score = 0;
  const hay = `${tool.name} ${tool.categories.join(" ")} ${tool.tags.join(" ")} ${tool.useCaseEn}`.toLowerCase();
  for (const word of words) if (hay.includes(word)) score += 18;
  if (q === "science" && ["Khan Academy", "Brilliant", "Coursera"].includes(tool.name)) score += 55;
  if (q === "language" && ["Duolingo", "DeepL Write", "LanguageTool"].includes(tool.name)) score += 55;
  if (q === "music" && tool.categories.includes("video-editing")) score += 0;
  if (q === "business" && ["Coursera", "LinkedIn Learning"].includes(tool.name)) score += 55;
  if (q.includes("calculus") || q.includes("math")) {
    if (["Khan Academy", "Brilliant", "Coursera"].includes(tool.name)) score += 55;
  }
  if (q.includes("exam") || q.includes("revision") || q.includes("flashcard")) {
    if (["Quizlet", "Anki", "Khan Academy", "Brilliant"].includes(tool.name)) score += 55;
  }
  if (q.includes("video")) {
    if (tool.categories[0] === "video-editing") score += 35;
    else if (tool.categories.includes("video-editing")) score += 5;
    if (tool.name === "Wondershare Filmora") score += 25;
  }
  if (q.includes("writ") || q.includes("essay") || q.includes("english")) {
    if (tool.categories.includes("writing")) score += 35;
  }
  if (q.includes("cod") || q.includes("program")) {
    if (tool.categories.includes("development")) score += 35;
  }
  if (q.includes("slide") || q.includes("design") || q.includes("poster")) {
    if (tool.categories.includes("design")) score += 35;
  }
  return score;
}

function inferPurpose(query: string): Purpose {
  const q = query.toLowerCase();
  if (/(exam|revision|revise|test|quiz|flashcard|memor|final|sprint|deadline)/.test(q)) return "exam";
  if (/(advanced|deep|research|master|phd|professional|expert)/.test(q)) return "advanced";
  return "learn";
}

function signalLabel(v: number): string {
  return v >= 88 ? "Very strong" : v >= 75 ? "Strong" : v >= 60 ? "Solid" : "Emerging";
}

function fitsForTool(tool: Tool): string {
  const c = tool.categories[0];
  if (c === "video-editing") return "Students editing course videos, vlogs or presentations";
  if (c === "writing") return "Students drafting essays, reports and applications";
  if (c === "design") return "Students making slides, posters and visuals";
  if (c === "development") return "Students learning to code and ship projects";
  if (tool.name === "Quizlet" || tool.name === "Anki") return "Students memorising for exams with flashcards";
  if (tool.name === "Duolingo") return "Students building a daily language habit";
  if (tool.name === "Brilliant") return "Students who learn maths and science by doing";
  if (tool.name === "LinkedIn Learning") return "Students adding job-ready skills alongside their degree";
  return "Students building foundations or revising a subject";
}

function fitsForWeb(query: string): string {
  const q = query.toLowerCase();
  if (/(exam|revision|revise|test|quiz|flashcard|memor)/.test(q)) return "Students revising this topic under time pressure";
  if (/(video|film|edit)/.test(q)) return "Students learning to make and edit video";
  if (/(cod|program|python|javascript)/.test(q)) return "Students learning to code this, hands-on";
  if (/(writ|essay|english)/.test(q)) return "Students writing about this topic";
  if (/(design|slide|poster)/.test(q)) return "Students designing visuals for this";
  return `Students who want a focused way into ${query}`;
}

function hasStudentPlan(plan?: string): boolean {
  return !!plan && /^(yes|partial)\b/i.test(plan.trim());
}

function addDaysISO(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function ReminderForm({ result }: { result: Result }) {
  const today = new Date().toISOString().slice(0, 10);
  const [email, setEmail] = useState("");
  const [startDate, setStartDate] = useState(today);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const trialDays = result.trialDays ?? 0;
  const renewalDate = startDate ? addDaysISO(startDate, trialDays) : "";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState("saving");
    try {
      const res = await fetch(REMINDER_ENDPOINT, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          path: "reminders:createReminder", format: "json",
          args: {
            email: email.trim().toLowerCase(), toolName: result.name,
            trialStartDate: startDate, renewalDate, signupUrl: result.url,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok || data?.status !== "success") throw new Error("save failed");
      setState("saved");
    } catch {
      setState("error");
    }
  }

  if (state === "saved") {
    return <p role="status" className="mt-3 font-medium text-pine">
      Reminder saved — we will email you before {result.name} renews on {renewalDate}.
    </p>;
  }
  return (
    <form onSubmit={submit} className="mt-3 flex flex-wrap items-end gap-3">
      <label className="block text-sm">
        Reminder email
        <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required
          placeholder="you@example.com"
          className="mt-1 block w-64 max-w-full rounded-full border border-line bg-white px-5 py-2.5 outline-none focus:border-pine" />
      </label>
      <label className="block text-sm">
        Trial start date
        <input value={startDate} onChange={(e) => setStartDate(e.target.value)} type="date" required min={today}
          className="mt-1 block rounded-full border border-line bg-white px-5 py-2.5 outline-none focus:border-pine" />
      </label>
      <button type="submit" disabled={state === "saving"}
        className="rounded-full bg-pine px-6 py-2.5 font-medium text-white hover:bg-moss disabled:opacity-50">
        {state === "saving" ? "Saving..." : "Email me before it renews"}
      </button>
      <p className="w-full text-xs text-ink/50">
        {trialDays}-day trial from {startDate} renews on {renewalDate}. Email used only for this reminder.
      </p>
      {state === "error" && (
        <p role="alert" className="w-full text-sm font-medium text-red-700">
          Could not save the reminder. Check the email and try again.
        </p>
      )}
    </form>
  );
}


function ResultCard({ r, top, rank }: { r: Result; top: boolean; rank: number }) {
  return (
<article key={r.name} className={top ? "rounded-[2rem] border border-line border-l-8 border-l-pine bg-[#fffdf8] p-8 shadow-lg sm:p-10" : "rounded-3xl border border-line bg-white/70 p-6"}>
  <div className="flex items-start justify-between gap-4">
    <div>
      <div className={top ? "text-sm font-semibold uppercase tracking-[0.18em] text-pine" : "text-xs text-ink/40"}>{top ? "Top pick" : `#${rank}`}</div>
      <h3 className={top ? "mt-2 font-serif text-5xl font-semibold" : "mt-1 font-serif text-2xl font-semibold"}>{r.name}</h3>
      <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-moss">{r.kind === "course" ? "Course / learning place" : "Tool to practise with"}{r.source === "web" && <span className="ml-2 rounded-full bg-cream px-2 py-0.5 text-pine">Found for you</span>}</p>
    </div>
    <a href={r.url} target="_blank" rel="noreferrer"
      className={top ? "shrink-0 rounded-full bg-pine px-7 py-3 font-semibold text-white hover:bg-moss" : "shrink-0 rounded-full border border-line px-5 py-2 text-sm font-medium text-ink/70 hover:border-pine hover:text-pine"}>
      Visit
    </a>
  </div>
  <p className={top ? "mt-5 max-w-xl text-lg leading-relaxed text-ink/75" : "mt-2 text-ink/70"}>{r.why}</p>
  <p className="mt-3 text-sm text-ink/55">Fits: {r.fits}</p>
  {top && r.signals && (<div className="mt-7 flex flex-wrap gap-x-6 gap-y-2 text-sm">
    {["Endorsement", "Adoption rate", "Resources & method", "Learner scale"].map((label, j) => (
      <div key={label}>
        <span className="text-ink/50">{label} </span>
        <span className="font-semibold text-pine">{signalLabel(r.signals![j])}</span>
      </div>
    ))}
  </div>)}
  {(r.trialDays ?? 0) > 0 && (
    <details className="mt-6 rounded-2xl border border-orange-300 bg-orange-100 px-5 py-4 text-orange-950 shadow-sm">
      <summary className="flex cursor-pointer flex-wrap items-center gap-3">
        <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-orange-600 font-bold text-white">!</span>
        <span className="font-semibold">Bonus: email reminder before trial ends — tap to set your email reminder</span>
        {hasStudentPlan(r.studentPlan) && (
          <span className="rounded-full bg-white/80 px-3 py-1 text-xs font-semibold text-pine">Student plan available</span>
        )}
      </summary>
      <ReminderForm result={r} />
    </details>
  )}
  {(r.trialDays ?? 0) <= 0 && hasStudentPlan(r.studentPlan) && (
    <p className="mt-5"><span className="rounded-full border border-pine/30 bg-cream px-3 py-1 text-xs font-semibold text-pine">Student plan available</span></p>
  )}
  {hasStudentPlan(r.studentPlan) && (
    <p className="mt-2 text-sm text-ink/65">Student plan: {r.studentPlan}</p>
  )}
</article>
  );
}

export default function Home() {
  const [step, setStep] = useState<1 | 3>(1);
  const [purpose, setPurpose] = useState<Purpose | null>(null);
  const [gearOpen, setGearOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [custom, setCustom] = useState<SortKey[]>([]);
  const [results, setResults] = useState<Result[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState("");
  const [loadingStage, setLoadingStage] = useState(0);
  const [visible, setVisible] = useState(5);
  const [moreClicks, setMoreClicks] = useState(0);
  const [showAdjustHint, setShowAdjustHint] = useState(false);
  const [goalHintDismissed, setGoalHintDismissed] = useState(false);
  const [pendingBroad, setPendingBroad] = useState<string | null>(null);

  // No goal chosen yet: public composite ranking (default weights).
  const effectivePurpose = purpose ?? "learn";
  const inferredPurpose = inferPurpose(searched || query);
  const weights = useMemo(() => weightsFor(effectivePurpose, custom), [effectivePurpose, custom]);
  useEffect(() => {
    if (!loading) { setLoadingStage(0); return; }
    const id = setInterval(() => setLoadingStage((v) => Math.min(v + 1, 2)), 3500);
    return () => clearInterval(id);
  }, [loading]);

  const ranked = useMemo(
    () => [...results].sort((a, b) => composite(b, weights) - composite(a, weights)),
    [results, weights],
  );
  const toolFirst = /(edit|tool|app|software|editor)/i.test(searched);
  const groups = (toolFirst
    ? [{ kind: "tool" as const, title: "Tools to practise with" }, { kind: "course" as const, title: "Courses & learning places" }]
    : [{ kind: "course" as const, title: "Courses & learning places" }, { kind: "tool" as const, title: "Tools to practise with" }]
  ).map((g) => ({ ...g, items: ranked.filter((r) => r.kind === g.kind) })).filter((g) => g.items.length > 0);
  const remaining = groups.reduce((n, g) => n + Math.max(0, g.items.length - visible), 0);

  async function search(q: string) {
    const text = q.trim();
    if (!text) return;
    // Broad word: choose a branch first, then show results.
    if (BROAD_TOPICS[text.toLowerCase()]) {
      setPendingBroad(text);
      setSearched(text);
      setResults([]);
      setLoading(false);
      setStep(3);
      return;
    }
    setPendingBroad(null);
    setLoading(true);
    setVisible(5);
    setMoreClicks(0);
    setShowAdjustHint(false);
    setGoalHintDismissed(false);
    setSearched(text);
    setStep(3);
    const local: Result[] = TOOLS.map((t) => ({
      name: t.name, why: t.useCaseEn, fits: fitsForTool(t), url: t.signupUrl,
      signals: t.signals, trialDays: t.trialDays > 0 ? t.trialDays : null,
      freeTier: t.trialDays === 0, studentPlan: t.studentPlanEn,
      relevance: localRelevance(t, text), source: "library" as const,
      kind: t.categories.includes("learning") ? "course" as const : "tool" as const,
    })).filter((r) => r.relevance >= 30);
    setResults(local);
    try {
      const res = await fetch(SEARCH_ENDPOINT, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: `learn ${text}`, neededDays: 14 }),
      });
      const data = await res.json();
      if (data?.ok) {
        const libScores = new Map<string, number>(
          (data.libraryScores ?? []).map((e: { name: string; score: number }) => [e.name, e.score]),
        );
        const merged = local.map((r) => ({
          ...r, relevance: Math.max(r.relevance, libScores.get(r.name) ?? 0),
        }));
        const names = new Set(merged.map((r) => r.name.toLowerCase()));
        for (const p of (data.webPicks ?? []) as WebPick[]) {
          if (names.has(p.name.toLowerCase()) || p.relevance < 70) continue;
          merged.push({
            name: p.name, why: p.whyEn, fits: fitsForWeb(text),
            url: p.url, signals: null, trialDays: p.trialDays,
            freeTier: !!p.freeTier, relevance: p.relevance, source: "web",
            kind: /(course|class|lesson|tutorial|learn|academy|school|training)/i.test(`${p.name} ${p.whyEn}`) ? "course" as const : "tool" as const,
          });
        }
        setResults(merged);
      }
    } catch {
      // Library results already shown; found-for-you results are a bonus layer.
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto max-w-3xl px-5 pb-24">
      <header className="flex items-center justify-between py-6">
        <div className="font-serif text-2xl font-semibold text-pine">StudyScout</div>
        <a href="#privacy" className="text-sm text-ink/40 hover:text-pine">Privacy</a>
      </header>

      {step === 1 && (
        <section className="pt-28 pb-20 text-center">
          <h1 className="mx-auto max-w-2xl font-serif text-6xl sm:text-7xl leading-[1.05] tracking-tight font-semibold">
            What do you want to learn?
          </h1>
          <p className="mx-auto mt-6 max-w-xl text-xl text-ink/60">
            A discovery layer that finds the best places to learn anything.
          </p>
          <form
            className="mx-auto mt-14 flex max-w-2xl gap-3"
            onSubmit={(e) => { e.preventDefault(); search(query); }}
          >
            <input
              value={query} onChange={(e) => setQuery(e.target.value)}
              placeholder="Type what you want to learn..."
              className="flex-1 rounded-full border border-line bg-white px-7 py-5 text-xl shadow-sm outline-none focus:border-pine"
            />
            <button className="rounded-full bg-pine px-9 text-lg font-medium text-white hover:bg-moss">Scout</button>
          </form>
          <div className="mt-8 flex flex-wrap justify-center gap-x-5 gap-y-2">
            {TOPICS.map((t) => (
              <button key={t} onClick={() => { setQuery(t); search(t); }}
                className="text-sm text-ink/45 underline-offset-4 hover:text-pine hover:underline">
                {t}
              </button>
            ))}
          </div>
        </section>
      )}

      {step === 3 && (
        <section className="pt-14 pb-10">
          <button onClick={() => setStep(1)} className="text-sm text-moss">← New search</button>
          <h2 className="mt-4 font-serif text-5xl leading-tight font-semibold">
            {pendingBroad
              ? `What kind of ${searched.toLowerCase()}?`
              : toolFirst
                ? `Places and tools for ${searched.toLowerCase()}`
                : `Places to learn ${searched.toLowerCase()}`}
          </h2>
          {pendingBroad && (
            <div className="mt-5 rounded-2xl border border-sun bg-cream p-6">
              <p className="font-medium">“{pendingBroad}” is a broad topic — pick a branch first, and we will find sharper places for it.</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {BROAD_TOPICS[pendingBroad.trim().toLowerCase()].map((b) => (
                  <button key={b} onClick={() => { setQuery(b); search(b); }}
                    className="rounded-2xl border border-pine bg-white px-5 py-4 text-left font-serif text-xl font-semibold text-pine hover:bg-pine hover:text-white">
                    {b}
                  </button>
                ))}
              </div>
              <p className="mt-4 text-sm text-ink/65">Or go back and type a more specific topic of your own.</p>
            </div>
          )}
          {!pendingBroad && (<>
          <div className="mt-4 flex items-center justify-between">
            <span className="font-serif text-lg font-semibold text-pine">Composite ranking</span>
            <button aria-label="Adjust ranking weights" title="Adjust ranking weights"
              onClick={() => setGearOpen((v) => !v)}
              className="flex items-center gap-2 rounded-full border border-line bg-white px-4 py-2 text-sm font-medium hover:border-pine">
              <span aria-hidden="true">⚙</span> Customise
            </button>
          </div>
          {loading && (
            <div className="mt-4" role="status" aria-live="polite">
              <p className="text-ink/70">
                {["Checking the curated library...", "Scouting sources for you...", "Ranking what we found for you..."][loadingStage]}
              </p>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-line">
                <div className="h-full rounded-full bg-pine transition-all duration-1000" style={{ width: `${35 + loadingStage * 30}%` }} />
              </div>
              <div className="mt-6 grid gap-4" aria-hidden="true">
                {[0, 1].map((n) => (
                  <div key={n} className="animate-pulse rounded-3xl border border-line bg-white/70 p-6">
                    <div className="h-7 w-48 rounded bg-line" />
                    <div className="mt-4 h-4 w-3/4 rounded bg-line" />
                    <div className="mt-2 h-4 w-1/2 rounded bg-line" />
                  </div>
                ))}
              </div>
            </div>
          )}

          {!goalHintDismissed && (
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border border-sun bg-cream p-4">
              <p className="text-sm font-medium">
                {purpose
                  ? <>Ranking adjusted for your goal: <span className="text-pine">{PURPOSES.find((x) => x.id === purpose)?.label}</span>. You can switch any time.</>
                  : "Tell us your goal so ranking fits you:"}
              </p>
              <div className="flex flex-wrap gap-2">
                {([
                  { id: "learn", label: "Learn" },
                  { id: "exam", label: "Exam sprint" },
                  { id: "advanced", label: "Go deeper" },
                ] as { id: Purpose; label: string }[]).map((p) => (
                  <button key={p.id} onClick={() => setPurpose(p.id)} aria-pressed={purpose === p.id}
                    className={purpose === p.id
                      ? "rounded-full bg-pine px-4 py-1.5 text-sm font-medium text-white"
                      : "rounded-full border border-line bg-white px-4 py-1.5 text-sm hover:border-pine"}>
                    {p.label}
                  </button>
                ))}
              </div>
              {!purpose && (
                <span className="text-xs text-ink/60">
                  Not chosen yet — showing the public composite ranking.
                </span>
              )}
              <button aria-label="Dismiss goal reminder" title="Dismiss"
                onClick={() => setGoalHintDismissed(true)}
                className="ml-auto flex h-8 w-8 items-center justify-center rounded-full text-ink/60 hover:bg-white hover:text-ink">
                ✕
              </button>
            </div>
          )}

          {gearOpen && (<div className="mt-4 rounded-2xl border border-line bg-white/60 p-5">
            <div className="font-serif text-lg font-semibold">Customise your ranking</div>
            <p className="mt-1 text-sm text-ink/70">
              The public ranking is the default. Pick what matters to you and the weights adjust.
              {custom.length > 0 && <span className="font-medium text-pine"> You adjusted the weights.</span>}
            </p>
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
              {SORT_OPTIONS.map((o) => (
                <label key={o.id} className="flex cursor-pointer items-center gap-2 text-sm">
                  <input type="checkbox" checked={custom.includes(o.id)}
                    onChange={() => setCustom((c) => c.includes(o.id) ? c.filter((x) => x !== o.id) : [...c, o.id])}
                    className="h-4 w-4 accent-pine" />
                  {o.label}
                </label>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
              <span className="text-ink/60">Goal{purpose ? ` (yours: ${PURPOSES.find((x) => x.id === purpose)?.label})` : ` (not chosen — public ranking; suggested: ${PURPOSES.find((x) => x.id === inferredPurpose)?.label})`}:</span>
              {PURPOSES.map((p) => (
                <label key={p.id} className="flex cursor-pointer items-center gap-1.5">
                  <input type="radio" name="purpose" checked={purpose === p.id}
                    onChange={() => setPurpose(p.id)} className="accent-pine" />
                  {p.label}
                </label>
              ))}
            </div>
          </div>)}

          {showAdjustHint && (
            <div className="mt-4 rounded-2xl border border-sun bg-cream p-4 text-sm">
              Still not seeing the right fit? Try adjusting your ranking or goal in the settings above — tell StudyScout what matters to you and the order will change.
            </div>
          )}

          <div className="mt-12 grid gap-4">
            {groups.map((g, gi) => (
              <section key={g.kind} className="grid gap-4">
                <h3 className="mt-4 font-serif text-2xl font-semibold text-pine">{g.title}</h3>
                {g.items.slice(0, visible).map((r, i) => (
                  <ResultCard key={r.name} r={r} top={gi === 0 && i === 0} rank={i + 1} />
                ))}
              </section>
            ))}
            {remaining > 0 && (
              <button
                onClick={() => {
                  const clicks = moreClicks + 1;
                  setMoreClicks(clicks);
                  setVisible((v) => v + 5);
                  if (clicks >= 2) { setShowAdjustHint(true); setGearOpen(true); }
                }}
                className="mx-auto rounded-full border border-pine bg-white px-8 py-3 font-medium text-pine hover:bg-cream">
                More ({remaining} more)
              </button>
            )}
            {!loading && ranked.length > 0 && remaining === 0 && (
              <p role="status" className="mx-auto rounded-full border border-line bg-cream px-5 py-2 text-center text-sm font-medium text-pine">
                {moreClicks > 0
                  ? `That is all of them — showing all ${ranked.length} places and tools we found.`
                  : `That is all ${ranked.length} places and tools we found.`}
              </p>
            )}
            {!loading && ranked.length === 0 && (
              <p className="rounded-2xl border border-line bg-white/60 p-6">
                Nothing matched yet. Try a more specific topic.
              </p>
            )}
          </div>
          </>)}
        </section>
      )}

      <details id="privacy" className="mt-24 text-sm text-ink/50">
        <summary className="cursor-pointer">Privacy & safety</summary>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-ink/80">
          <li>StudyScout is not a crawler that copies websites. It discovers and filters public study tools and links you to their official pages.</li>
          <li>We never ask for your account passwords for other services.</li>
          <li>Your search topic is sent to our search and AI providers (the TrialCover discovery endpoint and ASI:One) to find and rank results for you. Do not type passwords or private details into the search box.</li>
          <li>If you leave an email for a reminder, it is stored in our reminder backend and used only to email you before that trial renews.</li>
          <li>Trial terms can change. Always confirm on the official page before paying.</li>
        </ul>
      </details>

      <footer className="mt-12 text-center text-sm text-ink/50">
        StudyScout — discover and filter the right place to learn.
      </footer>
    </main>
  );
}
