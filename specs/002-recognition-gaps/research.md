# Research: Close the Recognition Gaps

**Date**: 2026-12-08 | **Plan**: [plan.md](plan.md)

Each section records a decision, why it was made, and what else was considered. Section numbers continue from the [research of 001](../001-sketch-to-mermaid/research.md) (R1 to R10). No package is added or upgraded by this feature.

**Measurements**: where a section quotes counts, they come from throwaway prototype scripts run on this branch on 2026-12-08 against the first version's code and the seeded hand-drawing simulator (`tests/support/sketch.ts`). The simulated hands used wobble of 1, 1.8 and 2.5 px, tilts of 0, 7 and -10 degrees, gaps and overshoots, and one to six strokes per outline, on shapes from 60 by 44 px to 220 by 80 px. The corpus draws with a wobble of 1 px unless a scene says otherwise. The prototypes are not part of the repository; the thresholds they suggest are starting values, tuned against the corpus during implementation like every other threshold (001 R2).

## R11. A late arrowhead amends the connection inside the conversion

**Decision**: the `convert` command gains a list of amendments. An amendment is a pair of connections with the same id: the connection as it was, and as it is after the arrowhead joined it. The conversion record gains `amendedConnectionIds`. Applying the command replaces each amended connection in place; reverting puts back the earlier value and holds the conversion's strokes, as reverting already does for created elements. A conversion may now create nothing as long as it amends something.

How an arrowhead is found: each open stroke that is not itself a line between two nodes is measured against the ends of every line, the lines of this pass and the existing connections together. The ends of an existing connection are the first and last points of its stored path, and the line's length is the length of that path. The test is the first version's test for an arrowhead drawn as its own stroke (001 R4), unchanged. A stroke goes to the end it passes nearest to; on a tie the earlier line wins, new lines before existing connections, so the result is deterministic.

The amended connection is worked out from which ends have arrowheads: the ends that had one before (the `to` end of a directed connection, both ends of a bidirectional one) and the ends that gained one. Both ends: bidirectional. Only the `to` end: directed, as it was. Only the `from` end, which can only happen to an undirected connection: directed, with `from` and `to` exchanged and the path reversed, so that `to` is at the arrowhead as the data model requires. The new strokes are appended to the connection's strokes in drawing order. The id, the label and the connection's position in the document do not change (FR-052).

**Rationale**: one pause is one conversion and one undo step (001 FR-031), and a pause may both create elements and amend a connection. Keeping the amendment inside the `convert` command gives that for free; a separate command kind would need a way to group two commands into one step. Storing both values of the connection makes revert and redo plain replacements that need no recognition (FR-054, 001 FR-032) and makes the saved history self-describing.

**Alternatives considered**: a new `amend` command (needs composite undo steps); removing the old connection and creating a new one (changes the identifier and loses the label, against FR-052 and 001 FR-022); storing only the new strokes and recomputing the direction on apply (apply and revert would depend on recognition rules, so an old file could replay differently after a rule change).

**Consequences recorded in the spec's edge cases**: an arrowhead left as ink by the first version joins its connection at the next conversion after the file is opened, because every pass considers all eligible strokes; a late second barb joins without changing the direction.

## R12. The polygon reading: hexagons accepted, other polygons refused

**Problem, measured**: the superellipse fit (001 R2) cannot tell a polygon from a round shape. The first version read 121 of 144 simulated pentagons, 107 of 108 heptagons, 252 of 252 octagons and 425 of 432 regular hexagons as circles. Flat hexagons (points to the left and right) came out as circles, diamonds or rounded rectangles in roughly equal shares. The radius of a regular octagon varies by under 4% around its mean, which is inside the 8% the fit allows for a wobbling hand.

**Decision**: every closed outline that passes the first version's checks (closed, large enough, one turn) gets a second reading besides the exponent fit, the polygon reading, in a new module `polygon.ts`:

1. **Corners**. The outline is trimmed of any overshoot past its start, resampled to 128 points around the loop, and reduced to its corners (Ramer-Douglas-Peucker, already in `geometry`) with a tolerance of 9% of the shorter side of its box, at least 4 px. Corners closer together than 14% of the shorter side (at least 8 px) are merged, and a corner where the outline turns by less than 28 degrees is dropped. Each side is then refitted as a straight line through its own points, and the corners are moved to where neighboring lines meet.
2. **Straightness**. For each side, the offset of the outline from the chord in the middle half of the side is compared with the offset in its outer quarters. A straight side gives about zero whatever the wobble; an arc gives half its sagitta. The reading keeps the length-weighted mean of this over all sides, as a share of the outline's mean radius, and the largest single value as a share of its side's length.
3. **Residual**: the mean distance of the outline from the corner polygon, as a share of the mean radius, which is comparable with the deviation of the exponent fit.

An outline is **straight-sided** when the mean roundness is at most 0.014, no side's roundness is above 0.06 and no second side's above 0.03, the residual is at most 0.04, and its shortest side is at least 0.35 of its mean side. (The starting values were 0.02 and 0.04, with no rule for a second side; see "Values kept after tuning" below.) The verdict is then:

| Reading | Verdict |
| --- | --- |
| straight-sided, six corners, all turning the same way, each by at least 30 degrees | **hexagon** |
| straight-sided, five or more corners, the residual is under 0.75 of the exponent fit's deviation, and the smallest turn is at least 0.7 of an even share of a full turn (360 degrees divided by the number of corners) | **refused** (reason `polygon`) |
| anything else | the first version's verdict, unchanged |

No row is needed for three or four straight sides. "An outline of straight sides never becomes a circle" (FR-061) already holds for them: the exponent fit refuses a triangle, a trapezoid and a slanted parallelogram as a poor fit, and what it accepts of four straight sides is a rectangle, a rounded rectangle or a diamond. A row that refused them "where the fit says circle" was planned and then dropped, because no figure reaches it: among 20,000 seeded figures of three and four straight sides with corners at random angles and distances, the fit called none a circle. A unit test of the fit repeats that search on 600 figures.

The reading does not depend on how the outline is turned, so a hexagon is a hexagon at any angle. Nothing can be confused with it the way a square on its corner is with a diamond, so the 15 degree rule (R14) is not applied to it.

**Why the last row matters**: the fallback is what keeps the first version's results (FR-062, FR-074). A rectangle or diamond has four corners and goes to the exponent fit, which does not call it a circle. A rounded rectangle has curved corners, so it is not straight-sided. A rectangle with a spurious fifth corner is straight-sided, but the exponent fit explains it as well as the polygon does, so the 0.75 test leaves the verdict to the fit; and its fifth corner turns far less than the other four, so the even-turn test does too.

**Values kept after tuning** (task T020), where they differ from the starting values:

| Value | Start | Kept | Why |
| --- | --- | --- | --- |
| mean roundness of a straight-sided outline, at most | 0.02 | 0.014 | circles drawn by hand measure 0.017 or more, polygons mostly 0.010 or less; at 0.02, circles at 1 and 1.8 px of wobble were refused as polygons |
| roundness of any one side, at most | 0.04 | 0.06 | at 0.04 this was the first reason a real hexagon or octagon failed at 1.8 px of wobble; the arc of a rounded corner still measures more |
| roundness of the side that bows most after that one, at most | none | 0.03 | new, and needed because of the row above: read as a polygon, a rounded rectangle has eight sides of which the four corner arcs bow by 0.04 to 0.06 each, so with 0.06 allowed, clean and large rounded rectangles were refused as octagons (up to 14 of 60 without wobble). A hand lets one side of a polygon bow that much, seldom two: the second side measures under 0.03 for all drawn polygons up to 0.6 px of wobble and for 95% of them at 1 px |
| smallest turn, as a share of an even turn, for a refusal | none | 0.7 | new: a corner found by mistake on a wobbling side or on a curve turns far less than its neighbors. Drawn pentagons, heptagons and octagons have 0.61 to 0.79 at the tenth percentile; the rounded rectangles, diamonds and rectangles that the rule without it refused have 0.28 to 0.53 |

The other values stand as started. With them, on the simulated hands of the tuning harness (five box sizes, three tilts, three closing gaps, one to six strokes):

| Drawn | Wobble 1 px | Wobble 1.8 px | Wobble 2.5 px |
| --- | --- | --- | --- |
| hexagon, flat (inset a quarter of the height) | 81 of 90 hexagon | 63 of 90 | 56 of 90 |
| hexagon, regular, point at the top | 87 of 90 | 73 of 90 | 57 of 90 |
| hexagon, regular, flat top | 90 of 90 | 75 of 90 | 54 of 90 |
| hexagon at any angle | 53 of 60 | 49 of 60 | 32 of 59 |
| pentagon | 60 of 60 no node | 53 of 60 | 42 of 60 |
| heptagon | 44 of 45 no node | 34 of 45 | 14 of 45 |
| octagon | 58 of 60 no node | 38 of 60 | 17 of 60 |
| circle or ellipse | 60 of 60 circle | 60 of 60 | 56 of 59 |
| rounded rectangle | 60 of 60 rounded | 55 of 60 | 48 of 60 |

The same was measured without wobble and at 0.3 and 0.6 px, and with boxes of 200 to 400 px, where rounded rectangles with corners of a third, a quarter and a sixth of the shorter side were added. Without wobble every hexagon is a hexagon and every pentagon, heptagon and octagon stays ink.

Over all families, the outlines that the first version recognized and this one does not are: none up to 0.6 px of wobble, at either size; none at 1 px; 1 at 1.8 px (a large rounded rectangle with corners of a third, read as eight straight sides); and 8 at 2.5 px (2 circles of 60 by 44 px read as seven- or eight-sided, 2 rounded rectangles, and 2 pentagons at each size that the first version left as ink and this one calls hexagons). Six outlines get a wrong shape, all at 2.5 px: a hexagon for a rounded rectangle, two stadiums, a diamond and the two pentagons. A hexagon that is missed falls back to the first version's verdict, mostly "no node". The corpus agrees: with 16 polygon sketches added, 139 of 140 match and no recorded sketch is lost.

**Measured with the prototype, before tuning** (same simulated hands; counts are of outlines):

| Drawn | Wobble 1 px | Wobble 2.5 px |
| --- | --- | --- |
| regular hexagon, flat top | 90 of 90 hexagon | 46 of 90 hexagon, 33 circle (as before) |
| pentagon | 60 of 60 refused | 39 of 60 refused, 11 circle (as before) |
| octagon | 57 of 60 refused, 3 circle | 29 of 60 refused, 31 circle (as before) |
| circle or ellipse | 59 of 60 circle, 1 refused | 52 of 60 circle, 6 refused |
| rounded rectangle | 60 of 60 rounded | 48 of 60 rounded, 4 refused, 1 hexagon |
| rectangle | 75 of 75 as the first version | 1 of 75 newly refused |
| diamond | 75 of 75 diamond | 3 of 75 newly refused, 1 hexagon |

At ordinary wobble the rule does what the spec asks. As the wobble grows, a polygon becomes indistinguishable from a wobbly circle and the result drifts back to the first version's, which is no worse than today. The cells that are regressions (a circle or rounded rectangle refused, a hexagon verdict for a rounded rectangle, a diamond or, twice, a pentagon at 2.5 px) are what the tuning task has to remove before the corpus gate will pass: FR-074 forbids losing any sketch that matches today, and the corpus includes wobbly, gapped and tilted scenes.

**Rationale**: the exponent fit stays the one rule for the four original shapes, with its proven behavior. The polygon reading answers one question the fit cannot ("are the sides straight, and how many corners are there?") and is only allowed to override the fit when it is clearly the better explanation. It is deterministic, has no trained parts, and each of its numbers can be unit-tested on exact polygons and exact circles.

**Alternatives considered**: counting corners alone (a circle reduced to its corners has six to nine of them; the prototype's first version refused 66 of 180 circles); comparing residuals alone (a nine-cornered polygon fits a circle to within 2%, so it "wins" against the fit); curvature from turning angles between neighboring points (too sensitive to point spacing and wobble); adding a superellipse-like closed form for hexagons (none exists that separates a hexagon from a rounded rectangle); refusing every polygon and adding no hexagon (the owner chose to add the hexagon).

**Limits, recorded as assumptions**: a very wobbly pentagon or octagon can still become a circle; a hexagon whose flat side is much shorter than its slanted sides (a flat hexagon squeezed into a tall box) reads as a diamond, which it nearly is; four-sided outlines that are neither rectangle nor diamond are treated as in the first version, which never makes a circle of them.

## R13. Chains are kept only when they are shapes; retraced strokes are absorbed

**Problem**: the chain search (001 R3) marks the strokes of every closed chain as used, whether or not the chain turns out to be a shape. Two strokes drawn over each other close on each other, fail the fit, and are then unavailable to the chain that would have used one of them. Because every pass repeats this, the shape never converts.

**Decision**:

- **Search**: `chainOutlines` takes the test for "is a shape" as a parameter. A closed chain that fails it is not kept, and the search goes on to the next candidate join, within the existing limits (8 strokes per outline, 64 joins tried per starting stroke). Only the strokes of an accepted chain are marked used. The order of search is unchanged, so every outline the first version finds is still found first.
- **Memory**: the joined points of a chain are remembered against the point arrays of its strokes and their directions, so the same chain gives the same array in a later pass and the fit's own memory (001 R8) applies. Without this, a pair of overlapping strokes that is never completed would be fitted again on every pass.
- **Absorbing**: after shapes and connections are settled for the pass, each open stroke that is still unused and lies within 12 px of the joined outline of an accepted shape along its whole length is added to that shape's strokes. The stroke is tested at places 4 px apart along its path, not only at the points it was recorded with, so that a straight line of two points across the inside of a shape is not taken for one that follows the outline. 12 px is the fixed part of the tolerance for joining stroke ends. A stroke that is part of an outline that was found but not accepted (a frame around other shapes) keeps that part and is not absorbed. When a stroke runs along two accepted outlines, the one it lies closer to on average takes it. The node's shape and box come from the chain alone, so absorbing cannot change them (FR-066).

Either of two overlapping strokes may end up as the one in the chain (the search begins with the stroke drawn first); the other is absorbed. The node is linked to both in drawing order, so its shape and its strokes do not depend on which was which. Its box is that of the chain, so it can differ with the drawing order by as much as the two strokes differ, which is under the 12 px tolerance.

**Rationale**: the fix is at the cause (a refused chain must not consume strokes) and keeps the search's order and limits. Absorbing is done last and only for strokes with no other role, so a line between two nodes stays a connection and an arrowhead stays an arrowhead (FR-065, and the edge case about a retraced stroke that fits a connection).

**Alternatives considered**: merging overlapping strokes before chaining (needs a definition of "the same line" that also survives two legitimately parallel lines); trying every subset of strokes (exponential); leaving the retraced stroke as ink (rejected by the owner: there is no eraser, so it could never be removed from on top of the node).

**Not changed**: two complete outlines over each other, and one stroke that goes around twice, are refused as before (each is around the other; the winding test). A stroke along a node converted in an earlier pass is not absorbed (spec, edge cases).

## R14. Long shapes at any angle

**Decision**: the tilt estimate keeps its two sources (001 R2): the long axis for a long shape, the directions of the edges for a compact one. What changes is the limit. When the outline's variance along its long axis is at least 1.8 times the variance across it (a rectangle about 1.5 times as long as wide), the tilt from the long axis is used whatever its size. Below that ratio the first version's rule applies unchanged: a tilt of more than 15 degrees is not corrected, so a square on its corner is still a diamond. The long-axis angle is taken from the nearer of the two axes, so it lies between -45 and 45 degrees, and straightening by it leaves the shape lying along whichever of horizontal and vertical was nearer (FR-069); 45 degrees either way straightens to horizontal. Because the long axis of an outline drawn at 45 degrees exactly is measured a few hundredths of a degree off, an axis within 0.1 degrees of 45 counts as at 45.

The fit reports the tilt it used: for the four shapes of the first version the tilt at which the outline read straightest (the estimate, or up to 3 degrees to either side of it, 001 R2), and for a hexagon the estimate itself, because the exponent fit says nothing about a hexagon. When the estimate is more than 15 degrees, which only the long axis of a long shape can give, the node's box is the bounding box of the straightened outline (the shape's own length and width, about the center of the drawing) and not the bounding box of the strokes, which for a slanted bar is a large and mostly empty square. For a tilt of 15 degrees or less the box is the bounding box of the strokes, exactly as in the first version, so no existing node changes.

Within the pass that recognizes it, a tilted shape is known to connection recognition by its straightened box together with its turn, and a line end is tested against that box after being turned the same way. A line drawn to the slanted outline therefore attaches (FR-070), and a line end in an empty corner of the slanted shape's bounding box does not. Whether a shape is drawn around another (001 FR-015) is still judged by the bounding box of the strokes as drawn. Once converted, the node is its upright box, which is what the user sees and draws to from then on. The turn is not stored.

**Measured with the prototype**, tilts of 20 to 160 degrees, 96 outlines per cell:

| Drawn (length by width) | First version | With this rule |
| --- | --- | --- |
| 140 by 70 rectangle, rounded rectangle, diamond, ellipse | 4, 8, 6, 9 | 94, 96, 95, 96 |
| 200 by 70, the same four | 2, 8, 9, 8 | 94, 96, 96, 96 |
| 105 by 70, the same four | 7, 7, 6, 39 | 68, 46, 95, 84 |
| 100 by 100 (near-square) | unchanged | unchanged |

At 1.5 to 1 the long axis is sometimes not marked enough to pass the 1.8 threshold; those outlines are refused, not misread. Across the twelve long cells, 6 of 1,152 outlines got the wrong one of rectangle and rounded rectangle, the same confusion the first version shows for upright shapes at high wobble.

**Rationale**: the long axis of a long shape is a fact about the drawing, not a guess, and it is already computed. Removing the limit only where that axis is well defined adds no ambiguity. The node needs no new field: Mermaid cannot express rotation, so the upright box is the whole truth about the node.

**Alternatives considered**: widening the limit to 30 degrees for every shape (a square at 30 degrees is 15 degrees from a diamond; rejected by the owner); finding the best rotation by search (slower, and for near-square shapes it converts squares into diamonds and back); storing the angle on the node and drawing the tidy node rotated (the canvas would then disagree with the Mermaid preview).

**Known limit**: a connection drawn in the same pass as a tilted shape keeps the path that was drawn, which ends at the slanted outline, while the tidy node is upright. The connection and the Mermaid text are right; what can look off is the tidy line on the canvas. Seen in the built app with a 200 by 80 rectangle at 40 degrees: a line drawn to the end of the bar that is nearer to the other node stops short of the upright node (by up to about half the bar's length for a line drawn to a corner), and a line drawn to the far end runs under the upright node and comes out about 50 px beyond it. `tidyPath` cuts off only what lies inside the node at the end of the line, so it handles neither of these fully. Carrying the end of the path to the edge of the upright node is left as a follow-up; it changes what `Connection.path` means (the line as drawn), which late arrowheads also rely on (R11).

## R15. Saved-result format version 2

**Decision**: the format version becomes 2. Version 2 differs from version 1 in three places: `hexagon` is a node shape; a conversion has `amendedConnectionIds`; a `convert` command has `amendments`. The app writes version 2 only. It reads version 1 with the version 1 schema, kept as it is, and upgrades the result in memory by adding the two new fields as empty lists; it reads version 2 with the version 2 schema. Anything newer is refused as today. Details are in [contracts/saved-result-format.md](contracts/saved-result-format.md).

**Rationale**: a version 1 app that met a hexagon or an amendment without a version change would report the file as damaged. With the version raised it reports "made by a newer version", which is true and tells the user what to do (constitution, Product Constraints; FR-072). Keeping the strict version 1 schema for version 1 files means a file that claims version 1 but carries version 2 content is still refused, so nothing is guessed. The new fields are required in version 2, in line with the format's rule that every described field is required.

**Proof of compatibility** (SC-013): before any persistence code changes, a script run against the first version's code writes fixtures into `tests/fixtures/v1/`: the complete example from `docs/file-format.md` and results built from at least 20 corpus sketches chosen to cover every shape, every connection direction, multi-pass drawings, labels, held strokes, and non-empty undo and redo stacks. Each fixture is stored with the document and history the first version held in memory. The test opens every fixture with the new code and requires the same document and history, apart from the two added empty lists.

**Alternatives considered**: staying at version 1 and making the new fields optional (a version 1 app would call new files damaged); writing version 1 when a drawing uses nothing new (two output formats to test, for a population of exactly one older app version); migrating by rewriting version 1 text (the in-memory upgrade is two defaulted fields; a text migration is more code for the same result).

## R16. Corpus, tests and performance cases for this feature

**Decision**:

- **Simulator** (`tests/support/sketch.ts`): `sketchPolygon` for any list of corners, `sketchHexagon` (flat, with the inset as an option, and regular), and an option to draw one side of a multi-stroke outline twice. Tilts beyond 15 degrees need nothing new.
- **Scenes** (`tests/support/scene.ts`): the node shape `hexagon` with its bracket pair, and a new item for an arrowhead drawn in a later pass at a named end of an earlier link, which changes that link's expected direction but not its place in the expected text.
- **New scenes**, two seeded variants each as today, so at least 30 new sketches (SC-010) with at least three scenes per behavior:
  - late arrowhead: at the far end; at the near end; on a directed link's other end; both ends in one pause; late second barb; late head together with a new node; a short stroke near a link end that is too far to be a head (must stay ink);
  - polygons: flat hexagon; regular hexagon with points up; hexagon in three strokes; hexagon with an arrow to another node; pentagon, heptagon and octagon (each must stay ink); a six-cornered L shape (must stay ink);
  - overdrawn: rectangle with one side twice; the two overlapping strokes first; the overlap before a pause and the rest after; diamond with a side twice; a shape with a line crossing its inside (the line must stay ink);
  - rotation: long rectangle at 30, 45 and 60 degrees; long ellipse, rounded rectangle, diamond and hexagon at an angle; a square on its corner (must be a diamond); a slanted long rectangle with a line to another node.
- **Re-labelled scene**: `late-arrowhead` now expects a directed link. Its two sketch files keep their strokes and change only `expected` and the description.
- **No lost sketch** (FR-074): `baseline.json` also records the names of the sketches that match. The accuracy gate fails if a name recorded there no longer matches, and `npm run accuracy:baseline` refuses to record a baseline that drops a name, unless that name is on an explicit list in the script of sketches whose expected diagram was changed on purpose (for this feature: the two `late-arrowhead` sketches, which did match their old expectation and must match the new one).
- **Refused polygons** (SC-011): a gate test that no sketch whose name starts with `triangle`, `star`, `pentagon`, `heptagon` or `octagon` produces a node. The scenes for these outlines are named accordingly and hold nothing but the outline.
- **Groups** (SC-010): each new scene names its behavior (`late-arrowhead`, `polygon`, `overdrawn`, `rotation`), the generator writes it into the sketch file, and the gate counts sketches and matches per group. Existing scenes have no group, so their files do not change.
- **Performance** (PB-2): `tests/support/large-drawing.ts` and the gate gain three cases at the usual scale: 40 late arrowheads drawn on existing connections; 20 pairs of overlapping strokes that are never completed, among the eligible strokes; hexagons and tilted long shapes among the shapes to convert.
- **Property tests**: `tests/support/arbitraries.ts` generates sessions whose conversions can include hexagon nodes and amendments, so the existing laws (redo after undo, full revert reaches empty, no stroke lost, save then load is equal, generated text is valid Mermaid) cover them (SC-012).
- **End to end**: one Playwright spec draws a line, waits, draws the arrowhead, waits, and checks the text, then undoes and checks the text and the ink; and draws a hexagon and checks the text and the preview.

**Rationale**: the same instruments as the first feature (001 R9), extended only where a new behavior needs a new way to draw or to state an expectation. Recording matched names turns FR-074 from a reviewer's job into a gate, as the constitution asks.

**Caveat carried over**: a synthetic corpus measures the rules against the simulator's idea of a hand (001 R9). Hexagons and retraced sides drawn by real hands should be added as they are collected.

## R17. Interface: the tidy hexagon and the status message

**Decision**: the tidy hexagon fills the node's box with points at the middle of the left and right sides; the slanted sides take a quarter of the box's height at each end, and never more than a quarter of its width. The same outline is used for the inside test in `tidy.ts` (hit testing and trimming a connection's line at the node's edge) and for the room the label may use. The status message of a conversion names amended connections: "Converted 1 shape and updated 1 connection." or "Updated 1 connection." No command, shortcut, setting or region is added. Details are in [contracts/ui-contract.md](contracts/ui-contract.md).

**Rationale**: Mermaid draws its hexagon with points left and right and an inset of a quarter of the height, so the canvas and the preview agree. The message keeps the promise that every conversion says what it did (001 ui-contract, Conversion feedback).

**Alternatives considered**: drawing the tidy hexagon in the orientation it was sketched (the canvas would then show a hexagon Mermaid cannot draw).
