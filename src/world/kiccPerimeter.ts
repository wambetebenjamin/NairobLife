/**
 * Where the trees around KICC stand.
 *
 * The tower, its foyer and its roof are one column (see kiccEntry.ts), and the plaza the
 * courtyard builds around it is the largest stretch of empty paving in the CBD — about four
 * mapped trees for thirty thousand square metres of it. These radii are measured off that
 * plaza: inside the courtyard's outer paving and clear of the carriageway that loops the
 * building, so a tree on either ring shades a pedestrian instead of standing in a traffic lane.
 */
import { KICC_TOWER } from './kiccEntry'

export const KICC_PERIMETER = {
  ...KICC_TOWER,
  /** The inner ring: the forecourt between the entrance portal and the fountain. */
  inner: 22,
  /** The outer ring: the plot boundary, beyond the courtyard's edge. */
  outer: 38,
} as const
