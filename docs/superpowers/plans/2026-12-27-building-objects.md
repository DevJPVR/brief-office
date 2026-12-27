# Interactive building objects: plan

**Spec:** `docs/superpowers/specs/2026-12-27-building-objects-design.md`

- [x] `src/features/retro-office/core/visits.ts`: who is called, where they stand, desk places. No drawing, no text in any language. Tests in `tests/unit/officeVisits.test.ts`.
- [x] `apps/building/lib/objects.ts`: one entry per object type (name, hint, action, bubbles). Tests in `tests/unit/buildingObjects.test.ts`, including that no type is missing.
- [x] Object models report clicks and hover outside edit mode, only when given a click handler.
- [x] `RetroOffice3D`: `visitor` prop. Agents walk, act and leave; label, lamps, doors. Without the prop nothing changes.
- [x] `OfficeScene`: agent card and messages.
- [x] Check in the browser, then types, lint and all tests.

**Must hold:** working agents are never moved; an agent that starts working drops the visit; dragging the camera is not a click; two agents never share a place; the 10 s refresh does not cancel a visit.
