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
/** Otherwise the directions of the edges give the tilt, when they agree at least this strongly (0 to 1). */
export const TILT_MIN_EDGE_AGREEMENT = 0.5;

/** The fit is tried at the estimated tilt and at these offsets from it, in this order. */
export const TILT_OFFSETS_DEGREES: readonly number[] = [0, -1.5, 1.5, -3, 3];

// --- Outlines made of several strokes (research R3) ---

/** Two stroke ends join when they are within this many pixels ... */
export const JOIN_TOLERANCE_PX = 12;
/** ... or within this share of the longer of the two strokes, whichever is larger. */
export const JOIN_TOLERANCE_RATIO = 0.15;
/** The most strokes one outline may be made of. */
export const MAX_OUTLINE_STROKES = 8;
/** The most joins tried when looking for an outline that starts at one stroke. */
export const MAX_CHAIN_STEPS = 64;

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
