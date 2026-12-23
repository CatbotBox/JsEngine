import {lerpPackedRgb} from "@jsengine/engine/animation";
import {Material, Mesh} from "@jsengine/engine/rendering/3d";

const GLOW_FRACTION = 0.75;

export function brightened(mesh: Mesh, glowFraction: number = GLOW_FRACTION): Mesh {
    const materials = mesh.materials.map(source => {
        const material = new Material(`${source.name}Bright`, source.diffuseColor);
        material.specularColor = source.specularColor;
        material.shininess = source.shininess;
        material.emissiveColor = lerpPackedRgb(source.emissiveColor, source.diffuseColor, glowFraction);
        return material;
    });
    return new Mesh({data: mesh.data.raw, vertCount: mesh.vertCount, triangleCount: mesh.triangleCount, materials, vertexMaterial: mesh.vertexMaterial});
}

export class BrightMeshes {
    private readonly brightOf = new Map<Mesh, Mesh>();
    private readonly plainOf = new Map<Mesh, Mesh>();

    public of(mesh: Mesh): Mesh {
        if (this.plainOf.has(mesh)) return mesh;
        const known = this.brightOf.get(mesh);
        if (known !== undefined) return known;
        const bright = brightened(mesh);
        this.brightOf.set(mesh, bright);
        this.plainOf.set(bright, mesh);
        return bright;
    }

    public plain(mesh: Mesh): Mesh {
        return this.plainOf.get(mesh) ?? mesh;
    }
}
