# WhatIf AI — 4-minute hackathon demo

## Prepare

Node.js 22.12+ (tested with Node 24), `npm install`, then `npm run dev`. Open http://127.0.0.1:5173. Leave API keys empty for the repeatable Demo Mode. Default seed: 314159; 200 attendees; 10 staff. Keep the browser at desktop width or use the simulation fullscreen control.

## 0:00 — Show the system

“This is an evidence-informed crisis rehearsal for event organizers. The model handles movement, queues and service. AI explains candidate decisions; it does not invent the outcome metrics.”

Point to Demo Mode, configuration, reserved emergency corridor and original human sprites. Explain that the demo clock accelerates simulated time.

## 0:30 — Start disruption

Press Play and select 4x. Rain at simulation 00:25 closes outdoor check-in. The supplier delay appears at 00:40. The preselected initial decision at 00:45 runs non-catering sessions first.

At 01:00 or later, pause. “That scheduling decision was recorded, but the check-in queue remains. Congestion is detected from engine state, so a new decision is needed.”

Click a person to inspect their actual target/route. Toggle routes. Show stationary queue poses, moving workers, rainfall and heat overlay. All figures update from agent states.

## 1:15 — Trace the recommendation

The reserve lane becomes Recommended only after the outdoor closure and resource checks. Expand risks, assumptions and evidence. Show the links to HSE and the built-in reference label.

“These pages are a curated library. This run has performed no live search. The evidence is general guidance, not a venue-specific safety validation.”

Point out that the other two options preserve different constraints: staggering affects future arrivals only; steward reassignment reduces hall coverage and does not magically increase desk throughput.

## 2:00 — Compare first

Click Compare on the second indoor lane card BEFORE applying that intervention. The Worker runs both plans from time zero with identical seed, event timestamps and prior decisions. The intervention time is shown above the results.

Read the computed metrics; do not promise fixed percentages. Queue maxima may be unchanged if the peak occurred before intervention. Peak occupancy can worsen even when waiting improves.

Press replay Play, use 4x and scrub the synchronized timeline. Each replay sample is 30 simulated seconds. The table describes completed-run metrics. Export JSON if presenting results externally.

## 3:00 — Apply a human decision

Return to Live simulation. Review & apply the lane action. Show that approval is disabled until the organizer acknowledges assumptions. Approve the simulation action, resume playback and observe a worker physically moving before desk B starts service.

Open the timeline to show decision and reassignment records. If demonstrating steward reassignment, explain the subsequent reduced-coverage rule above 50 main-hall attendees; this is a model trigger, not a safety threshold.

## 3:40 — End responsibly

Show the bilingual UI toggle and evidence library. Explain live mode: server-side OPENAI_API_KEY and/or TAVILY_API_KEY, with independent modes and honest fallbacks. No real-provider call is necessary for the demonstration.

Optionally demonstrate Report a real emergency -> Fire -> Stop ordinary simulation. Time and operational decisions stop. Reset starts a new rehearsal. The product does not claim to plan a real evacuation.

Close with the visible statement: “Results are based on simplified simulation assumptions. This is not a certified crowd-safety assessment.”

## Recovery

- Reset simulation restores the current configuration and default events; no page reload needed.
- Apply & restart scenario applies edited parameters, cancelling previous comparison results.
- For a changed seed, never compare against metrics from a different configuration.
- If providers fail, the UI remains functional and names the fallback.
- For production local demo: `npm run build`, `npm start`, open http://127.0.0.1:3001.
