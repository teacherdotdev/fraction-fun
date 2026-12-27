# Comparing numbers' number line is drawn from one scene, not laid out by the page

The number line and its wholes jumped and squished between steps. The drawing was already SVG; the cause was that it was sized from whatever space the page's words and buttons left, and that the zoom, the line's ends and the fades each changed on their own timer. Now `lib/compareScene.ts` works out where everything is. Heights come only from the screen and the whole problem, with room kept for the most any step needs, so the line stays at one height throughout. Everything else that changes between steps is one scene (camera, line ends, how much of each part shows) that one clock moves. The SVG and the HTML controls over it (‹ ›, +, ×, the Name box) both draw from that scene.

We considered a canvas. It wouldn't have fixed either cause, and would have cost us tapping, keyboard use and screen reader support that SVG and HTML give for free. Fraction Playground made the same choice for its bars (its ADR 0003).

## Consequences

- Don't size or place the drawing from the height of a step's words or buttons, and don't give a part of it its own CSS or Svelte transition for coming, going or moving. Add it to the scene.
- The rows of the page round the drawing have set heights. Text that needs more lines needs more room kept for it at every step.
- The bars are a little shorter on some steps than they could be, and there's empty space over the line when nothing is being built.
- Shading and the dot aren't animated: they show the exact state at once.
