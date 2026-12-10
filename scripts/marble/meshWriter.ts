import type * as FileSystem from "fs";

export type Point3 = readonly [x: number, y: number, z: number];

const DECIMALS = 6;
const NO_GLOW = 0;
const OBJ_FIRST_INDEX = 1;
const NOT_FOUND = -1;
const X = 0;
const Y = 1;
const Z = 2;

interface Face {
    readonly material: string;
    readonly corners: readonly string[];
}

function format(value: number): string {
    return value.toFixed(DECIMALS);
}

function minus(a: Point3, b: Point3): Point3 {
    return [a[X] - b[X], a[Y] - b[Y], a[Z] - b[Z]];
}

function unitCross(a: Point3, b: Point3): Point3 {
    const x = a[Y] * b[Z] - a[Z] * b[Y], y = a[Z] * b[X] - a[X] * b[Z], z = a[X] * b[Y] - a[Y] * b[X];
    const length = Math.hypot(x, y, z);
    return [x / length, y / length, z / length];
}

export class MeshWriter {
    private readonly vertices: string[] = [];
    private readonly normals: string[] = [];
    private readonly faces: Face[] = [];
    private readonly materials: string[] = [];

    public constructor(private readonly objectName: string) {}

    public material(name: string, shade: number, glow: number = NO_GLOW): void {
        const lines = [`newmtl ${name}`, `Kd ${shade} ${shade} ${shade}`];
        if (glow > NO_GLOW) lines.push(`Ke ${glow} ${glow} ${glow}`);
        this.materials.push(lines.join("\n") + "\n");
    }

    public facedTriangle(material: string, normal: Point3, a: Point3, b: Point3, c: Point3): void {
        const normalIndex = this.addNormal(normal);
        this.faces.push({material, corners: [a, b, c].map(point => `${this.addVertex(point)}//${normalIndex}`)});
    }

    public facedQuad(material: string, normal: Point3, a: Point3, b: Point3, c: Point3, d: Point3): void {
        this.facedTriangle(material, normal, a, b, c);
        this.facedTriangle(material, normal, a, c, d);
    }

    public flatTriangle(material: string, a: Point3, b: Point3, c: Point3): void {
        this.facedTriangle(material, unitCross(minus(b, a), minus(c, a)), a, b, c);
    }

    public flatQuad(material: string, a: Point3, b: Point3, c: Point3, d: Point3): void {
        this.facedQuad(material, unitCross(minus(b, a), minus(c, a)), a, b, c, d);
    }

    public write(fs: typeof FileSystem, directory: string, baseName: string): string {
        const objFile = `${directory}/${baseName}.obj`, mtlName = `${baseName}.mtl`;
        const lines = [`mtllib ${mtlName}`, `o ${this.objectName}`, ...this.vertices, ...this.normals, "s off"];
        let currentMaterial = "";
        for (const face of this.faces) {
            if (face.material !== currentMaterial) lines.push(`usemtl ${face.material}`);
            currentMaterial = face.material;
            lines.push(`f ${face.corners.join(" ")}`);
        }
        fs.mkdirSync(directory, {recursive: true});
        fs.writeFileSync(objFile, lines.join("\n") + "\n");
        fs.writeFileSync(`${directory}/${mtlName}`, this.materials.join(""));
        return objFile;
    }

    private addVertex(point: Point3): number {
        this.vertices.push(`v ${format(point[X])} ${format(point[Y])} ${format(point[Z])}`);
        return this.vertices.length;
    }

    private addNormal(normal: Point3): number {
        const line = `vn ${format(normal[X])} ${format(normal[Y])} ${format(normal[Z])}`, existing = this.normals.indexOf(line);
        if (existing !== NOT_FOUND) return existing + OBJ_FIRST_INDEX;
        this.normals.push(line);
        return this.normals.length;
    }
}
