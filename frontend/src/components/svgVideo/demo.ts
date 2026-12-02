import type { Film, Keyframe } from './SvgFilm'

const still: Keyframe[] = [[0, 0, 0, 0, 1, 1]]
const flight: Keyframe[] = [
  [0, 220, 318, 8, 0.8, 1], [0.28, 375, 245, -6, 0.95, 1],
  [0.55, 525, 196, 5, 1.05, 1], [0.78, 665, 165, -5, 1, 1], [1, 820, 100, -8, 0.84, 1]
]
export const demoFilm: Film = {
  background: '#B6DBD9',
  layers: [
    { path: 'M0 -72 A72 72 0 1 0 0 72 A72 72 0 1 0 0 -72Z', fill: '#FFE1A1',
      frames: [[0, 710, 145, 0, 1, 1], [1, 705, 122, 0, 1, 1]] },
    { path: 'M0 25 Q8 8 35 12 Q62 -18 84 6 Q104 -2 123 22Z', fill: '#E6F0DC',
      frames: [[0, 170, 95, 0, 1.3, 1], [1, 85, 95, 0, 1.3, 1]] },
    { path: 'M0 25 Q30 -14 56 8 Q83 -5 98 21Z', fill: '#EEF1D9',
      frames: [[0, 528, 163, 0, 0.9, 1], [1, 470, 163, 0, 0.9, 1]] },
    { path: 'M0 386 L123 295 195 341 322 236 485 355 606 265 743 373 875 247 960 302 V540 H0Z', fill: '#83ACA0', frames: still },
    { path: 'M0 398 Q150 300 325 389 T650 374 Q810 275 960 350 V540 H0Z', fill: '#517E71', frames: still },
    { path: 'M0 423 Q210 489 415 406 T770 436 Q868 467 960 414 V540 H0Z', fill: '#254E48', frames: still },
    { path: 'M-6 8 L-65 -17 68 -35 0 39Z', fill: '#FFFAEB', stroke: '#253E42', strokeWidth: 3, frames: flight },
    { path: 'M-6 8 L68 -35 -13 20 -1 37Z', fill: '#E89858', stroke: '#253E42', strokeWidth: 2, frames: flight }
  ]
}
