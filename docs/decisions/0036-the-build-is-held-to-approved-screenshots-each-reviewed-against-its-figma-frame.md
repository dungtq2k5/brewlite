# 0036 — The build is held to approved screenshots, each reviewed against its Figma frame

**Status:** Accepted · **Date:** 2026-11-27 · **Supersedes:** — · **Superseded by:** —

## Context

The web app was built from Figma frames (D01–D07), and a screen matched its frame because someone looked once. Nothing noticed when a later change moved it: a shared component restyled, a theme variable changed, a layout shifted. The e2e suite checks behaviour by role and accessible name, so it passes on a screen that looks wrong. When the screens were finally compared with their frames, many had drifted.

The obvious automatic check, a pixel diff of the browser against a Figma export, is too noisy to gate on: font rendering, anti-aliasing, real data that wraps differently, and states a frame cannot draw (a live clock, a cart of a given age). A pixel diff of the browser against **itself** is stable, but only if every screenshot comes from the same browser build and fonts. And a screenshot is only worth holding if someone has decided it is right.

## Decision

- **Every designed state is drawn and compared with a committed screenshot.** The Playwright **`screens`** project drives the app into each state of `e2e/screens/states.ts` (a state map with the Figma node per width), checks it with axe (any serious or critical violation fails) and for sideways scroll, and compares it with its baseline per width. A unit test keeps the state map and the specs in step.
- **One pinned browser draws every baseline:** the `mcr.microsoft.com/playwright` image at the lockfile's Playwright version, locally and in CI, so a baseline never depends on the machine that drew it. The compare allows a colour `threshold` of 0.05 per pixel, enough for run-to-run anti-aliasing and small enough to catch a colour change.
- **A person approves each new or changed baseline against its frame.** `screens:review` puts each one beside its Figma frame (fetched through the Figma API with the reviewer's own token). The PR template's *Matches its Figma frame* box records it. No pixel diff against Figma gates anything.
- **Figma is the base.** Where the build and its frame differ, the code changes to match the frame, unless the build is more reasonable: a feature added after the frame, real data, or an accessibility, security or platform reason. The user decides each such exception, and then the frame changes. A frame a state needs but nobody drew is requested from the Designer.

## Consequences

- A screen can no longer change without a baseline changing, and a baseline cannot change without someone comparing it with its design.
- **Cost:**
  - about 185 baselines to keep. Every visual change re-draws some, and a shared component re-draws many.
  - A full screens run takes minutes and a Docker image.
  - The review needs a Figma token on the reviewer's machine.
- **The threshold is a trade:** 0.05 can still miss a very small colour shift. Pass 5's audit found 49 stale baselines that the default 0.2 had hidden.
- **The check is only as good as the review:** a ticked box on an unreviewed baseline holds a mistake in place. The state map's skipped states (a gateway outage, Stripe's own pages) are held by nothing visual.

## See also

- [Architecture §8](../architecture-and-tech-stack.md) — the *Screens* tier.
- [Conventions §16.6](../development-conventions.md) — `look()`, masks, the review rule.
