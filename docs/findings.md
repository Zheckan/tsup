# Findings

This document records what agents and humans learn while working in this
repository: concise, verified, project-wide surprises, recurring sources of
confusion, and non-obvious constraints.

## How to record

- Verify before recording: run the command or read the file that proves it.
- Record outcomes and durable facts, not the steps taken to discover them.
  This document is not a work log.
- Never record secrets or credentials.
- Correct or remove a finding as soon as it stops being true. A stale finding
  is worse than a missing one.
- Keep each finding short enough that the next reader can act on it without
  asking how.

## FINDINGS

- X/Twitter overrides photo right-clicks in two places: a React `contextmenu`
  listener that opens its custom "Copy photo link" / "Post photo" menu, and
  React Native Web's `.css-9pa8cd` image style (`z-index: -1`), which lets
  sibling layers intercept pointer hit-testing and strip Chrome's native image
  actions ("Copy image", "Save image as..."). Both the capture-phase
  `contextmenu` listener at `document_start` and the hit-test CSS in
  `extension/content.css` are needed.
