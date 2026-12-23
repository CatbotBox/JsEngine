import {Random} from "@jsengine/engine/math";

const LATTICE = 64;
const LATTICE_MASK = LATTICE - 1;
const SECOND_OCTAVE_SCALE = 2.17;
const THIRD_OCTAVE_SCALE = 4.71;
const FIRST_SHARE = 0.55;
const SECOND_SHARE = 0.3;
const THIRD_SHARE = 0.15;

function eased(fraction: number): number {
    return fraction * fraction * (3 - fraction - fraction);
}

export class ArtNoise {
    private readonly _values = new Float32Array(LATTICE * LATTICE);

    public constructor(seed: number) {
        const random = new Random(seed);
        for (let index = 0; index < this._values.length; index++) this._values[index] = random.next();
    }

    public cell(x: number, y: number): number {
        return this._values[(Math.floor(y) & LATTICE_MASK) * LATTICE + (Math.floor(x) & LATTICE_MASK)];
    }

    public smooth(x: number, y: number): number {
        const left = Math.floor(x), top = Math.floor(y), alongX = eased(x - left), alongY = eased(y - top), values = this._values;
        const column = left & LATTICE_MASK, nextColumn = (left + 1) & LATTICE_MASK, row = (top & LATTICE_MASK) * LATTICE, nextRow = ((top + 1) & LATTICE_MASK) * LATTICE;
        const upper = values[row + column] + (values[row + nextColumn] - values[row + column]) * alongX;
        const lower = values[nextRow + column] + (values[nextRow + nextColumn] - values[nextRow + column]) * alongX;
        return upper + (lower - upper) * alongY;
    }

    public cloudy(x: number, y: number): number {
        return this.smooth(x, y) * FIRST_SHARE
            + this.smooth(x * SECOND_OCTAVE_SCALE, y * SECOND_OCTAVE_SCALE) * SECOND_SHARE
            + this.smooth(x * THIRD_OCTAVE_SCALE, y * THIRD_OCTAVE_SCALE) * THIRD_SHARE;
    }
}
