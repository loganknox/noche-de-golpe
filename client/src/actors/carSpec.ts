// Dimensions and section curves of the four bodies. z runs from the nose (-) to the tail (+), y is height, half widths in x.
import { VEHICLES } from '../../../shared/constants.ts';
import type { VehicleType } from '../../../shared/types.ts';
import { curve } from './util.ts';

type C = readonly (readonly [number, number])[];
interface Raw {
  wheelR: number; wheelW: number; axleF: number; axleR: number; sill: number; /** depth of the rounded plan corners */ nose: number; tail: number; noseN: number; tailN: number;
  edge: C; crown: C; /** inward offset against height */ front: C; side: C; rear: C; pinch: number; flare: number; round: number;
  a0: number; a1: number; c1: number; c0: number; rail: number; roofK: number; bowF: number; bowR: number; tumble: number; arch: number;
  pillars: [number, number][]; /** side glass ends here, panels behind it */ glassTo: number; shelf: number;
  seats: [number, number, number][]; recline: number; wheel: [number, number]; rim: 'multi' | 'blade' | 'steel';
}
const SEDAN: Raw = {
  wheelR: 0.335, wheelW: 0.225, axleF: -1.42, axleR: 1.38, sill: 0.2, nose: 0.62, tail: 0.5, noseN: 2.7, tailN: 3,
  edge: [[-2.3, 0.68], [-2.12, 0.715], [-1.7, 0.785], [-1.2, 0.85], [-0.7, 0.9], [0.2, 0.93], [1.0, 0.96], [1.7, 0.985], [2.1, 0.985], [2.3, 0.965]],
  crown: [[-2.3, 0.0], [-2.1, 0.04], [-1.5, 0.075], [-0.8, 0.08], [1.4, 0.045], [2.1, 0.035], [2.3, 0.01]],
  front: [[0.2, 0.05], [0.28, 0.015], [0.4, 0], [0.5, 0.0], [0.56, 0.02], [0.68, 0.075]], side: [[0.2, 0.07], [0.3, 0.02], [0.45, 0], [0.62, 0.006], [0.72, 0.018], [0.76, 0.004], [0.86, 0.022], [0.98, 0.05]], rear: [[0.2, 0.09], [0.34, 0.012], [0.44, 0], [0.56, 0.0], [0.62, 0.035], [0.8, 0.045], [0.9, 0.035], [0.98, 0.03]],
  pinch: 0.018, flare: 0.022, round: 0.055, a0: -0.8, a1: 0.02, c1: 0.98, c0: 1.74, rail: 1.355, roofK: 0.095, bowF: 0.24, bowR: 0.16, tumble: 0.4, arch: 0.395,
  pillars: [[0.36, 0.44], [1.12, 1.17]], glassTo: 1.42, shelf: 0.03,
  seats: [[-0.38, 0.52, 0.18], [0.38, 0.52, 0.18], [-0.38, 0.54, 1.02], [0.38, 0.54, 1.02]], recline: 0.32, wheel: [0.83, -0.27], rim: 'multi',
};
const RAW: Record<VehicleType, Raw> = {
  sedan: SEDAN,
  police: {
    ...SEDAN, wheelR: 0.35, axleF: -1.48, axleR: 1.43, arch: 0.41, sill: 0.22, tail: 0.46,
    edge: [[-2.4, 0.73], [-2.2, 0.77], [-1.75, 0.83], [-1.2, 0.885], [-0.7, 0.925], [0.2, 0.95], [1.0, 0.975], [1.8, 1.0], [2.2, 1.0], [2.4, 0.98]],
    crown: [[-2.4, 0], [-2.2, 0.045], [-1.5, 0.085], [-0.8, 0.085], [1.4, 0.045], [2.2, 0.035], [2.4, 0.01]],
    a0: -0.84, a1: -0.06, c1: 1.04, c0: 1.78, rail: 1.325, roofK: 0.085, pillars: [[0.34, 0.43], [1.16, 1.21]], glassTo: 1.46, rim: 'steel',
    seats: [[-0.39, 0.5, 0.16], [0.39, 0.5, 0.16], [-0.39, 0.52, 1.02], [0.39, 0.52, 1.02]], recline: 0.36, wheel: [0.84, -0.28],
  },
  sport: {
    wheelR: 0.345, wheelW: 0.27, axleF: -1.32, axleR: 1.3, sill: 0.14, nose: 0.85, tail: 0.5, noseN: 2.35, tailN: 2.9,
    edge: [[-2.2, 0.53], [-2.0, 0.6], [-1.65, 0.725], [-1.3, 0.79], [-0.8, 0.775], [-0.2, 0.765], [0.5, 0.81], [1.15, 0.885], [1.7, 0.9], [2.05, 0.905], [2.2, 0.9]],
    crown: [[-2.2, 0], [-2.0, 0.025], [-1.4, -0.005], [-0.8, 0.05], [1.2, 0.04], [1.9, 0.02], [2.2, 0.0]],
    front: [[0.14, 0.0], [0.17, 0.0], [0.24, 0.03], [0.4, 0.025], [0.53, 0.09]], side: [[0.14, 0.05], [0.22, 0.012], [0.4, 0.03], [0.55, 0.035], [0.66, 0.0], [0.76, 0.01], [0.9, 0.05]], rear: [[0.14, 0.18], [0.3, 0.07], [0.42, 0.0], [0.55, 0.01], [0.68, 0.06], [0.84, 0.04], [0.9, 0.0]],
    pinch: 0.045, flare: 0.045, round: 0.06, a0: -0.74, a1: 0.16, c1: 0.66, c0: 1.78, rail: 1.115, roofK: 0.075, bowF: 0.3, bowR: 0.2, tumble: 0.62, arch: 0.388,
    pillars: [[0.6, 0.66]], glassTo: 1.02, shelf: 0.02,
    seats: [[-0.38, 0.315, 0.3], [0.38, 0.315, 0.3]], recline: 0.62, wheel: [0.7, -0.24], rim: 'blade',
  },
  van: {
    wheelR: 0.37, wheelW: 0.23, axleF: -1.82, axleR: 1.62, sill: 0.24, nose: 0.5, tail: 0.16, noseN: 3, tailN: 3.4,
    edge: [[-2.8, 0.9], [-2.6, 0.98], [-2.2, 1.09], [-1.7, 1.15], [-1.0, 1.17], [2.8, 1.17]],
    crown: [[-2.8, 0.0], [-2.6, 0.04], [-2.0, 0.09], [-1.6, 0.09], [2.8, 0.0]],
    front: [[0.24, 0.04], [0.34, 0], [0.56, 0], [0.62, 0.03], [0.92, 0.11]], side: [[0.24, 0.05], [0.34, 0.01], [0.5, 0], [0.78, 0.01], [0.84, 0.02], [1.0, 0.016], [1.17, 0.03]], rear: [[0.24, 0.03], [0.34, 0], [0.5, 0], [0.55, 0.03], [1.17, 0.035]],
    pinch: 0.008, flare: 0.014, round: 0.035, a0: -1.86, a1: -1.02, c1: 2.66, c0: 2.755, rail: 2.21, roofK: 0.14, bowF: 0.26, bowR: 0.02, tumble: 0.1, arch: 0.43,
    pillars: [[-0.28, -0.2]], glassTo: -0.2, shelf: 0.012,
    seats: [[-0.48, 0.86, -0.72], [0.48, 0.86, -0.72], [-0.48, 0.8, 0.4], [0.48, 0.8, 0.4]], recline: 0.14, wheel: [1.13, -0.3 - 0.82], rim: 'steel',
  },
};
export interface CarSpec extends Omit<Raw, 'edge' | 'crown' | 'front' | 'side' | 'rear'> { type: VehicleType; len: number; hw: number; hgt: number; edge: (z: number) => number; crown: (z: number) => number; front: (y: number) => number; side: (y: number) => number; rear: (y: number) => number }
const make = (type: VehicleType): CarSpec => { const r = RAW[type], v = VEHICLES[type]; return { ...r, type, len: v.len, hw: v.wid / 2, hgt: v.hgt, edge: curve(r.edge), crown: curve(r.crown), front: curve(r.front), side: curve(r.side), rear: curve(r.rear) }; };
export const SPEC: Record<VehicleType, CarSpec> = { sedan: make('sedan'), sport: make('sport'), van: make('van'), police: make('police') };
