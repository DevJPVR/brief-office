# Building look and overview

**Why:** the shared building looked like a warm retro office. Its people want their own brand, a more technological place, and one picture of every floor at once.

## Design

- **Overview** (`apps/building/components/Tower.tsx`), the first thing shown after signing in: the building at night, cut open from the front. Atrium at the bottom, one floor per person, free floors up to seven, a terrace on top. Lit edges and lights mean that person is connected. Each agent sits at a desk and moves when working; the back wall shows the real name, status and agents. Clicking a floor flies into it.
- **Floor:** the existing 3D office with a dark theme and the brand on the wall. "Ver o prédio" goes back.
- **Pages:** same colours in the side list, sign-in and history.

## Decisions

- The office takes a theme (`src/features/retro-office/core/theme.ts`). The default is the previous look, so the main app does not change.
- The brand comes from build variables, so no organization is named in the repository. Without them the building is called "Prédio".
- Labels in the drawing are for the pointer only. The side list has the same floors as real buttons for keyboards and screen readers.
- Buildings above 12 floors scroll with the wheel instead of shrinking.
- Movement stops for people who ask their system for reduced motion.
- No new furniture models and no invented data on the screens.
