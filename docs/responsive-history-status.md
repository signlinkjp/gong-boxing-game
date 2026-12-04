# Responsive layout / round history

Base: 7ce25157e5602471312dcda1624dc2d023e94744

- Document scrolling on all screens; iOS WebView scrolling enabled. Game min-height rather than fixed height/overflow lock; safe-area bottom and responsive arena.
- Last completed attack + expandable round-by-round attack/defense sequences, per-punch hit marks, result history; 12 languages. Current choices never copied into history. Clear handbar at handoff.
- Camera backs up for narrow aspect. Score and match rules unchanged.
- Static patch guards passed; generated HTML updated with same template edits and exact scene replacement. Browser/iPhone, TestFlight, online regression not yet run. Do not merge before verification.

Follow-up: preserve horizontal swipe for tournament/log; visible punch-order legend; player numbers. Regression coverage added for round history, handoff privacy, and multiple viewport sizes. Tests added but not executed in the connected environment.
