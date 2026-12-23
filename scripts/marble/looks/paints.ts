import type {Paint} from "../paintedMesh";

const POLISHED = {gloss: 0.55, shininess: 28} as const;
const SATIN = {gloss: 0.25, shininess: 14} as const;

export const METAL = {
    steel: {color: "#b3bdc9", ...POLISHED},
    steelEdge: {color: "#dfe6ee", ...POLISHED},
    steelSide: {color: "#78838f", ...SATIN},
    dark: {color: "#39424f", ...SATIN},
    darkEdge: {color: "#566273", ...SATIN},
    well: {color: "#1b212b"},
    bolt: {color: "#e8edf2", ...POLISHED},
    brass: {color: "#e6b552", ...POLISHED},
} as const satisfies Record<string, Paint>;

export const HAZARD = {
    hazardYellow: {color: "#ffc61f", glow: 0.12, ...SATIN},
    hazardBlack: {color: "#22252c", ...SATIN},
} as const satisfies Record<string, Paint>;

export const CREAM: Paint = {color: "#fff2d2", glow: 0.32};
