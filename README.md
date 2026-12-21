# StudyScout

A learning-tool discovery layer for students. Tell it what you want to learn;
it discovers and filters suitable study tools, ranks them by composite ranking
(endorsement, adoption rate, resource depth & method, learner scale), explains
how each helps you learn, and adds a small trial-expiry tip at the end.

Built by Jimmy Li for ForgeHacks December 2026 (AI + Education). The search
underlying layer reuses the author's own earlier TrialCover library and live
discovery endpoint; the learning layer — topic-first entry, goal tuning,
composite ranking, custom weights — is new.

## Run
npm install && npm run dev
