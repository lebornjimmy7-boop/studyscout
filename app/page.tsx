"use client";

import { useMemo, useState } from "react";
import { TOOLS, type Tool } from "./lib/tools";

const SEARCH_ENDPOINT =
  "https://prestigious-bass-736.ap-southeast-2.convex.site/searchTrials";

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

const TOPICS = ["Calculus", "Exam revision", "Video editing", "Coding", "Writing", "Design"];

type WebPick = {
  name: string; url: string; whyEn: string; relevance: number;
  trialDays: number | null; freeTier?: boolean; priceAfter?: string;
};

type Result = {
  name: string; why: string; fits: string; url: string;
  signals: [number, number, number, number];
  trialDays: number | null; freeTier: boolean; studentPlan?: string;
  relevance: number; source: "library" | "web";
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

export default function Home() {
  const [step, setStep] = useState<1 | 3>(1);
  const [purpose, setPurpose] = useState<Purpose | null>(null);
  const [gearOpen, setGearOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [custom, setCustom] = useState<SortKey[]>([]);
  const [results, setResults] = useState<Result[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState("");
  const [email, setEmail] = useState("");
  const [visible, setVisible] = useState(5);
  const [moreClicks, setMoreClicks] = useState(0);
  const [showAdjustHint, setShowAdjustHint] = useState(false);
  const [goalHintDismissed, setGoalHintDismissed] = useState(false);

  // No goal chosen yet: public composite ranking (default weights).
  const effectivePurpose = purpose ?? "learn";
  const inferredPurpose = inferPurpose(searched || query);
  const weights = useMemo(() => weightsFor(effectivePurpose, custom), [effectivePurpose, custom]);
  const ranked = useMemo(
    () => [...results].sort((a, b) => composite(b, weights) - composite(a, weights)),
    [results, weights],
  );

  async function search(q: string) {
    const text = q.trim();
    if (!text) return;
    setLoading(true);
    setVisible(5);
    setMoreClicks(0);
    setShowAdjustHint(false);
    setGoalHintDismissed(false);
    setSearched(text);
    setStep(3);
    const local: Result[] = TOOLS.map((t) => ({
      name: t.name, why: t.useCaseEn, fits: t.fits, url: t.signupUrl,
      signals: t.signals, trialDays: t.trialDays > 0 ? t.trialDays : null,
      freeTier: t.trialDays === 0, studentPlan: t.studentPlanEn,
      relevance: localRelevance(t, text), source: "library" as const,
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
            name: p.name, why: p.whyEn, fits: "Learners exploring this topic",
            url: p.url, signals: [65, 65, 75, 65], trialDays: p.trialDays,
            freeTier: !!p.freeTier, relevance: p.relevance, source: "web",
          });
        }
        setResults(merged);
      }
    } catch {
      // Library results already shown; live discovery is a bonus layer.
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto max-w-5xl px-5 pb-20">
      <header className="flex items-center justify-between py-6">
        <div className="font-serif text-2xl font-semibold text-pine">StudyScout</div>
        <nav className="flex gap-5 text-sm text-ink/70">
          <a href="#how" className="hover:text-pine">How it works</a>
          <a href="#privacy" className="hover:text-pine">Privacy</a>
        </nav>
      </header>

      {step === 1 && (
        <section className="py-14 text-center">
          <h1 className="mx-auto max-w-2xl font-serif text-5xl leading-tight font-semibold">
            What do you want to learn?
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-lg text-ink/70">
            A discovery layer that finds the best places to learn anything.
          </p>
          <form
            className="mx-auto mt-10 flex max-w-2xl gap-2"
            onSubmit={(e) => { e.preventDefault(); search(query); }}
          >
            <input
              value={query} onChange={(e) => setQuery(e.target.value)}
              placeholder="calculus, video editing, exam revision..."
              className="flex-1 rounded-full border border-line bg-white px-6 py-4 text-lg outline-none focus:border-pine"
            />
            <button className="rounded-full bg-pine px-7 text-white hover:bg-moss">Scout</button>
          </form>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {TOPICS.map((t) => (
              <button key={t} onClick={() => { setQuery(t); search(t); }}
                className="rounded-full border border-line bg-white/70 px-4 py-1.5 text-sm hover:border-pine">
                {t}
              </button>
            ))}
          </div>
          <p className="mt-6 text-sm text-ink/50">Just search first — then tell us your goal and the ranking will fit you.</p>
        </section>
      )}

      {step === 3 && (
        <section className="py-10">
          <button onClick={() => setStep(1)} className="text-sm text-moss">← New search</button>
          <h2 className="mt-3 font-serif text-4xl font-semibold">
            Places to learn {searched.toLowerCase()}
          </h2>
          <div className="mt-4 flex items-center justify-between">
            <span className="font-serif text-lg font-semibold text-pine">Composite ranking</span>
            <button aria-label="Adjust ranking weights" title="Adjust ranking weights"
              onClick={() => setGearOpen((v) => !v)}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-line bg-white text-xl hover:border-pine">
              ⚙
            </button>
          </div>
          {loading && <p className="mt-2 text-ink/70">Scouting live sources...</p>}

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

          <div className="mt-8 grid gap-5">
            {ranked.slice(0, visible).map((r, i) => (
              <article key={r.name} className="rounded-3xl border border-line bg-white/80 p-6 shadow-sm">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="text-sm text-moss">#{i + 1} · {r.source === "web" ? "Live discovery" : "StudyScout library"}</div>
                    <h3 className="font-serif text-3xl font-semibold">{r.name}</h3>
                  </div>
                  <a href={r.url} target="_blank" rel="noreferrer"
                    className="shrink-0 rounded-full bg-sun px-5 py-2.5 font-medium text-ink hover:brightness-105">
                    Visit
                  </a>
                </div>
                <p className="mt-3 text-ink/80"><span className="font-medium">How it helps you learn:</span> {r.why}</p>
                <p className="mt-1 text-sm text-ink/60">Fits: {r.fits}</p>
                <div className="mt-4 grid gap-2 text-sm sm:grid-cols-4">
                  {["Endorsement", "Adoption rate", "Resources & method", "Learner scale"].map((label, j) => (
                    <div key={label} className="rounded-xl bg-cream px-3 py-2">
                      <div className="text-ink/60">{label}</div>
                      <div className="font-medium text-pine">{signalLabel(r.signals[j])}</div>
                    </div>
                  ))}
                </div>
                <details className="mt-4 border-t border-dashed border-line pt-3 text-sm text-ink/70">
                  <summary className="cursor-pointer font-medium text-pine">View details</summary>
                  <p className="mt-2">Bonus: if it has a free trial, we can email you a reminder before it ends.</p>
                  <label className="mt-2 block">
                    Reminder email
                    <input value={email} onChange={(e) => setEmail(e.target.value)} type="email"
                      placeholder="you@example.com"
                      className="mt-1 block w-full max-w-sm rounded-full border border-line bg-white px-5 py-2.5 outline-none focus:border-pine" />
                  </label>
                  <p className="mt-1 text-xs text-ink/50">Used only for this reminder.</p>
                </details>
              </article>
            ))}
            {visible < ranked.length && (
              <button
                onClick={() => {
                  const clicks = moreClicks + 1;
                  setMoreClicks(clicks);
                  setVisible((v) => v + 5);
                  if (clicks >= 2) { setShowAdjustHint(true); setGearOpen(true); }
                }}
                className="mx-auto rounded-full border border-pine bg-white px-8 py-3 font-medium text-pine hover:bg-cream">
                More
              </button>
            )}
            {!loading && ranked.length === 0 && (
              <p className="rounded-2xl border border-line bg-white/60 p-6">
                Nothing matched yet. Try a broader topic, like “calculus” or “video editing”.
              </p>
            )}
          </div>
        </section>
      )}

      <section id="privacy" className="mt-20 rounded-3xl border border-line bg-cream/70 p-7">
        <h2 className="font-serif text-2xl font-semibold">Privacy & safety</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-ink/80">
          <li>StudyScout is not a crawler that copies websites. It discovers and filters public study tools and links you to their official pages.</li>
          <li>We never ask for your account passwords for other services.</li>
          <li>Your search topic is used to rank results. If you leave an email for a reminder, it is used only for that reminder.</li>
          <li>Trial terms can change. Always confirm on the official page before paying.</li>
        </ul>
      </section>

      <footer className="mt-12 text-center text-sm text-ink/50">
        StudyScout — discover and filter the right place to learn.
      </footer>
    </main>
  );
}
