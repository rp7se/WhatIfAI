# Architecture

WhatIf AI is a local-first rehearsal product, implemented with React 19, TypeScript, Vite, Phaser 3, Recharts, Express 5 and Zod 4.

## Boundaries

- `src/simulation/engine/SimulationEngine.ts`: fixed one-second steps; agent states, service queues, event dependencies and metric calculation. No Phaser, React, network, system clock or LLM dependencies.
- `src/game/maps/venue.ts`: shared collision grid and zone classification. One cell represents one model metre; this is an illustrative layout, not a surveyed venue.
- `src/game/pathfinding/astar.ts`: deterministic four-neighbour A* with a binary heap, fixed tie ordering, optional occupied-cell constraints, and an emergency corridor excluded from ordinary routing.
- `src/game/sprites/SpriteAdapter.ts`: original fallback sprite sheets and optional imported assets, with four-direction animation mappings.
- `src/game/scenes/VenueScene.ts`: presentation only. Reads snapshots, interpolates visuals and changes animations; never calculates crowd metrics.
- `src/hooks/useSimulation.ts`: playback and deterministic rewind by replaying recorded events and decisions.
- `src/simulation/engine/comparison.worker.ts`: runs two independent engine instances in a browser Worker. Does not block React during comparison.
- `src/components/`: scenario configuration, metrics, timelines, evidence, approval checkpoint and synchronized comparison replay.
- `src/services/decision/`: shared deterministic local explanation and snapshot-to-analysis context.
- `server/providers/`: Tavily retrieval and OpenAI Responses integration. Secrets are read only in the server process.
- `server/app.ts`: validated HTTP boundary, API errors and production static hosting. `server/index.ts` starts the loopback server.

## Data flow

Configuration -> seeded agents -> engine events and decisions -> snapshots -> Phaser and charts.

Engine context -> POST /api/analyze -> curated/live evidence -> deterministic feasible actions -> optional OpenAI narrative -> Zod and citation validation -> human review -> apply action to engine.

The model cannot return simulation metric fields. It can explain only the three executable intervention types. Numeric outcome phrases are also screened; this is an additional guard, not a proof that natural-language output is correct. Human review remains required.

## API

- `GET /api/health`: boolean provider availability only; never returns keys.
- `POST /api/analyze`: Zod-validated scenario, current queue and zone occupancy, staff coordinates, applied decisions and emergency state. Invalid input: 400; emergency stop: 409; unavailable analysis: 503 with local browser fallback.

OpenAI and Tavily requests have timeouts. Individual search failures are isolated with Promise.allSettled. Search evidence is cached for 90 seconds, including its original retrieval timestamp. Backend responses distinguish built-in, live and failed-search fallback.

## Deployment and limitations

The supplied deployment is local, single-user and bound to 127.0.0.1. `npm start` serves both the built frontend and API. A publicly hosted deployment needs authentication, rate limiting, provider spend controls, HTTPS, observability and venue-specific validation. These are outside this local hackathon MVP.

No participant personal information is collected. State lives in memory; reload starts a new run. Export comparison JSON to retain metrics and events. No remote deployment or external account was created.
