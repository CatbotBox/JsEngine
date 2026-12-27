import {CHANNEL_MASK, CHANNEL_MAX, Color, GREEN_SHIFT, RED_SHIFT} from "../../src/engine/rendering";
import type {HexColorText} from "../../src/engine/rendering";
import type {Point3} from "./meshWriter";
import {dot, normalOf, unit} from "./vectors";

export interface Paint {
    readonly color: HexColorText;
    readonly glow?: number;
    readonly gloss?: number;
    readonly shininess?: number;
}

export interface PaintedCorner {
    readonly point: Point3;
    readonly normal: Point3;
}

const DECIMALS = 3;
const COLOR_DECIMALS = 3;
const CHANNEL_SHIFTS = [RED_SHIFT, GREEN_SHIFT, 0] as const;
const NO_GLOW = 0;
const NO_GLOSS = 0;
const DEFAULT_SHININESS = 24;
const X = 0;
const Y = 1;
const Z = 2;
const WORLD_SCALE: Point3 = [1, 1, 1];

function scaledRgb(color: HexColorText, share: number): string {
    const rgb = Color.hex(color);
    return CHANNEL_SHIFTS.map(shift => Number(((rgb >> shift & CHANNEL_MASK) / CHANNEL_MAX * share).toFixed(COLOR_DECIMALS))).join(" ");
}

function indexIn(lines: Map<string, number>, line: string): number {
    const known = lines.get(line) ?? lines.size + 1;
    lines.set(line, known);
    return known;
}

function lineOf(keyword: string, values: Point3): string {
    return `${keyword} ${values.map(value => Number(value.toFixed(DECIMALS)) + 0).join(" ")}`;
}

export class PaintedMesh {
    private readonly vertices = new Map<string, number>();
    private readonly normals = new Map<string, number>();
    private readonly faces = new Map<string, string[]>();
    private readonly paints = new Map<string, Paint>();

    public constructor(public readonly name: string, paints: Readonly<Record<string, Paint>>, private readonly hostScale: Point3 = WORLD_SCALE) {
        for (const [paintName, paint] of Object.entries(paints)) this.paints.set(paintName, paint);
    }

    public face(paint: string, corners: readonly PaintedCorner[]): void {
        if (!this.paints.has(paint)) throw new Error(`${this.name} has no paint named ${paint}`);
        const facesOut = dot(normalOf(corners[0].point, corners[1].point, corners[2].point), corners[0].normal) >= 0;
        const scale = this.hostScale, tokens = (facesOut ? corners : [...corners].reverse()).map(({point, normal}) => {
            const vertex = indexIn(this.vertices, lineOf("v", [point[X] / scale[X], point[Y] / scale[Y], point[Z] / scale[Z]]));
            return `${vertex}//${indexIn(this.normals, lineOf("vn", unit([normal[X] * scale[X], normal[Y] * scale[Y], normal[Z] * scale[Z]])))}`;
        });
        this.faces.set(paint, [...this.faces.get(paint) ?? [], `f ${tokens.join(" ")}`]);
    }

    public flat(paint: string, outward: Point3, points: readonly Point3[]): void {
        const normal = normalOf(points[0], points[1], points[2]), facing: Point3 = dot(normal, outward) >= 0 ? normal : [-normal[X], -normal[Y], -normal[Z]];
        this.face(paint, points.map(point => ({point, normal: facing})));
    }

    public objText(materialLibrary: string): string {
        const faces = [...this.faces].flatMap(([paint, lines]) => [`usemtl ${paint}`, ...lines]);
        return [`mtllib ${materialLibrary}`, `o ${this.name}`, ...this.vertices.keys(), ...this.normals.keys(), ...faces].join("\n") + "\n";
    }

    public get usedPaints(): readonly (readonly [name: string, paint: Paint])[] {
        return [...this.faces.keys()].map(name => [name, this.paints.get(name)!] as const);
    }
}

function materialText(name: string, {color, glow = NO_GLOW, gloss = NO_GLOSS, shininess = DEFAULT_SHININESS}: Paint): string {
    const lines = [`newmtl ${name}`, `Kd ${scaledRgb(color, 1)}`];
    if (glow > NO_GLOW) lines.push(`Ke ${scaledRgb(color, glow)}`);
    if (gloss > NO_GLOSS) lines.push(`Ks ${gloss} ${gloss} ${gloss}`, `Ns ${shininess}`);
    return `${lines.join("\n")}\n`;
}

export function materialLibraryText(meshes: readonly PaintedMesh[]): string {
    const texts = new Map<string, string>();
    for (const [name, paint] of meshes.flatMap(mesh => mesh.usedPaints)) {
        const text = materialText(name, paint);
        if ((texts.get(name) ?? text) !== text) throw new Error(`Two piece models paint "${name}" differently: give one of the paints another name`);
        texts.set(name, text);
    }
    return [...texts.values()].join("");
}
