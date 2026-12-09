// Every number that recognition depends on, in one place (research R2 to R4). They are tuned
// against the accuracy corpus; change one here and `npm run accuracy` says what it did.

// --- Closed outlines (research R2) ---

/** An outline is closed when the gap between its ends is at most this share of its diagonal. */
export const CLOSURE_GAP_RATIO = 0.2;

/** Both sides of a shape's bounding box must be at least this long, in pixels. */
export const MIN_SHAPE_SIDE = 24;

/** How many evenly spaced points of an outline the fit looks at. */
export const FIT_SAMPLES = 64;

/**
 * The superellipse exponents tried by the fit, in order. `Infinity` is an exact rectangle.
 * The list is fixed so that the fit is deterministic and easy to reason about.
 */
export const EXPONENT_CANDIDATES: readonly number[] = [
  1,
  1.15,
  1.3,
  1.45,
  1.6,
  1.8,
  2,
  2.3,
  2.6,
  2.8,
  3,
  3.5,
  4,
  5,
  6,
  7.5,
  9,
  10.5,
  12,
  16,
  24,
  Infinity,
];

/** The largest mean deviation from the fitted curve that still counts as that shape. */
export const MAX_FIT_DEVIATION = 0.08;

/** A first fit worse than this is not worth trying at other tilts. */
export const HOPELESS_FIT_DEVIATION = 0.2;

/** At or below this exponent the outline is a diamond. */
export const DIAMOND_MAX_EXPONENT = 1.3;
/** From this exponent ... */
export const CIRCLE_MIN_EXPONENT = 1.6;
/** ... to this one the outline is a circle (ellipses included). */
export const CIRCLE_MAX_EXPONENT = 2.6;
/** From this exponent ... */
export const ROUNDED_MIN_EXPONENT = 3;
/** ... to this one the outline is a rounded rectangle. */
export const ROUNDED_MAX_EXPONENT = 9;
/** At or above this exponent the outline is a rectangle. */
export const RECTANGLE_MIN_EXPONENT = 12;

/** An outline must go around its middle at least this many times ... */
export const MIN_WINDING_TURNS = 0.85;
/** ... and at most this many. A scribble or a double loop does neither. */
export const MAX_WINDING_TURNS = 1.25;

/** A shape tilted by more than this many degrees is not straightened before fitting. */
export const MAX_TILT_DEGREES = 15;
/** The long axis is trusted to give the tilt when its variance is this many times the short one's. */
export const TILT_MIN_VARIANCE_RATIO = 1.2;
/**
 * A shape is long when the variance along its long axis is at least this many times the short
 * one's: a rectangle about one and a half times as long as wide. A long shape shows which way
 * it is turned, so its tilt is used whatever its size (002 research R14).
 */
export const LONG_SHAPE_MIN_VARIANCE_RATIO = 1.8;
/**
 * A long axis within this many degrees of 45 counts as equally near to horizontal and
 * vertical, and the shape is then laid horizontally (002 FR-069). The long axis of an outline
 * drawn at 45 degrees exactly is measured a few hundredths of a degree off.
 */
export const EVEN_SLANT_TOLERANCE_DEGREES = 0.1;
/** Otherwise the directions of the edges give the tilt, when they agree at least this strongly (0 to 1). */
export const TILT_MIN_EDGE_AGREEMENT = 0.5;

/** The fit is tried at the estimated tilt and at these offsets from it, in this order. */
export const TILT_OFFSETS_DEGREES: readonly number[] = [0, -1.5, 1.5, -3, 3];

// --- Polygons: hexagons accepted, other polygons refused (002 research R12) ---

/** How many evenly spaced points around an outline the polygon reading looks at. */
export const POLYGON_SAMPLES = 128;
/** An overshoot past the start of an outline is looked for in this last share of its points. */
export const POLYGON_OVERSHOOT_TAIL = 0.2;
/** Corners are found by simplifying the outline with this share of its box's shorter side as tolerance ... */
export const POLYGON_CORNER_TOLERANCE_RATIO = 0.09;
/** ... and never less than this many pixels. */
export const POLYGON_CORNER_TOLERANCE_PX = 4;
/** Corners nearer to each other than this share of the box's shorter side are one corner ... */
export const POLYGON_MERGE_RATIO = 0.14;
/** ... and so are corners nearer than this many pixels. */
export const POLYGON_MERGE_PX = 8;
/** A corner at which the outline turns by less than this many degrees is no corner. */
export const POLYGON_MIN_CORNER_TURN_DEGREES = 28;
/** A side is refitted through its points that are further than this share of it from both corners. */
export const POLYGON_REFIT_MARGIN = 0.12;
/** Two refitted sides give a corner where they cross when the sine of the angle between them is at least this. */
export const POLYGON_MIN_SIDE_CROSSING = 0.2;
/** The middle of a side, for telling a bow from a wobble, runs from this share of it ... */
export const ROUNDNESS_MIDDLE_FROM = 0.25;
/** ... to this share. */
export const ROUNDNESS_MIDDLE_TO = 0.75;
/** A side says nothing about bowing with fewer points than this in its middle or outside it. */
export const ROUNDNESS_MIN_POINTS = 2;

/**
 * An outline is straight-sided when its sides bow by at most this share of its mean radius on
 * average. A circle drawn by hand measures 0.017 or more, a polygon mostly 0.01 or less ...
 */
export const STRAIGHT_MAX_ROUNDNESS = 0.014;
/** ... no side bows by more than this share of its own length ... */
export const STRAIGHT_MAX_SIDE_ROUNDNESS = 0.06;
/**
 * ... and no other side by more than this share. One side may bow under a hand; the arcs of
 * a rounded rectangle's corners are four sides that bow by 0.04 to 0.06 each ...
 */
export const STRAIGHT_MAX_NEXT_SIDE_ROUNDNESS = 0.03;
/** ... the outline is on average within this share of its mean radius from the corner polygon ... */
export const STRAIGHT_MAX_RESIDUAL = 0.04;
/** ... and its shortest side is at least this share of its mean side. */
export const STRAIGHT_MIN_SIDE_RATIO = 0.35;

/** A hexagon has six corners, at each of which the outline turns by at least this many degrees. */
export const HEXAGON_CORNERS = 6;
export const HEXAGON_MIN_TURN_DEGREES = 30;
/** A polygon is refused as "no known shape" from this many corners on ... */
export const REFUSED_POLYGON_MIN_CORNERS = 5;
/**
 * ... when its smallest turn is at least this share of the turn its corners would have if they
 * all turned alike (a full turn divided among them), which a corner found by mistake on a
 * wobbling side or on a curve is not ...
 */
export const REFUSED_POLYGON_MIN_TURN_SHARE = 0.7;
/** ... and when its corner polygon misses the outline by less than this share of what the exponent fit misses it by. */
export const POLYGON_WINS_RATIO = 0.75;

// --- Outlines made of several strokes (research R3) ---

/** Two stroke ends join when they are within this many pixels ... */
export const JOIN_TOLERANCE_PX = 12;
/** ... or within this share of the longer of the two strokes, whichever is larger. */
export const JOIN_TOLERANCE_RATIO = 0.15;
/** The most strokes one outline may be made of. */
export const MAX_OUTLINE_STROKES = 8;
/** The most joins tried when looking for an outline that starts at one stroke. */
export const MAX_CHAIN_STEPS = 64;

// Strokes drawn over an outline again (002 research R13).

/**
 * A stroke runs along an outline when no place on it is further from the outline than this
 * many pixels: the fixed part of the tolerance for joining stroke ends.
 */
export const RETRACE_TOLERANCE_PX = JOIN_TOLERANCE_PX;
/** The stroke is tested at places no further apart than this many pixels along it. */
export const RETRACE_STEP_PX = 4;

// --- Connections and arrowheads (research R4) ---

/** A line end attaches to a node when it is within this many pixels of the node's box ... */
export const ATTACH_MARGIN_PX = 12;
/** ... or within this share of the box's smaller side, whichever is larger. */
export const ATTACH_MARGIN_RATIO = 0.15;

/** A stroke is reduced to its corners with this tolerance, in pixels, before it is analysed. */
export const SIMPLIFY_TOLERANCE_PX = 4;

/** A turn sharper than this many degrees can be where a line ends and its arrowhead begins. */
export const HEAD_TURN_DEGREES = 100;
/** An arrowhead drawn in the same stroke stays within this many pixels of the tip ... */
export const HEAD_RADIUS_PX = 40;
/** ... and within this share of the line's length. */
export const HEAD_RADIUS_RATIO = 0.5;

/** An arrowhead drawn as its own stroke is at most this long, in pixels ... */
export const SEPARATE_HEAD_MAX_LENGTH_PX = 60;
/** ... and at most this share of the line's length. */
export const SEPARATE_HEAD_MAX_LENGTH_RATIO = 0.5;
/** Its middle lies within this many pixels of the line's end ... */
export const SEPARATE_HEAD_CENTER_PX = 30;
/** ... and it passes within this many pixels of that end. */
export const SEPARATE_HEAD_TOUCH_PX = 12;
