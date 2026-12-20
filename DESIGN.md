# Design direction

dayctl is a dense, keyboard-first desktop calendar. Chrome is neutral, the calendar is the brightest surface, and amber marks only selection and primary actions.

## Principles

- The sidebar is visibly separate from the workspace. Controls and panels are not boxed in cards; rows are grouped with spacing and dividers.
- Settings is a split view with one title and description per page, and destructive actions sit apart.
- Dragging looks the same everywhere: the item lifts, a placeholder marks the destination and Escape restores it.
- The system sans-serif is the default. Dates and times use tabular numerals.
- Events take their hue from the calendar color and their lightness from the color mode, so any stored color stays readable.
- Desktop controls are 28 to 32px; touch targets are 44px.
- Motion shows what changed, never delays input and can be turned off.
- Nothing is shown for a feature that does not exist.

Tokens, themes, typography, layout and component contracts are in [docs/design-system.md](docs/design-system.md).
