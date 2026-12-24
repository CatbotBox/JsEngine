import type {Material} from "../material";
import type {Mesh} from "../mesh";

const LOOK_FIELDS = ["diffuseColor", "diffuseTexture", "specularColor", "shininess", "emissiveColor", "specularTexture"] as const satisfies readonly (keyof Material)[];

export class DrawnMaterials {
    private readonly _meshes = new Set<Mesh>();
    private readonly _materials = new Set<Material>();
    private readonly _lods: (readonly Mesh[])[] = [];
    private readonly _looks: Material[typeof LOOK_FIELDS[number]][] = [];

    public forget(): void {
        this._meshes.clear();
        this._materials.clear();
        this._lods.length = this._looks.length = 0;
    }

    public rememberThoseOf(meshes: readonly (Mesh | undefined)[]): void {
        let last: Mesh | undefined;
        for (const mesh of meshes) {
            if (mesh === undefined || mesh === last) continue;
            last = mesh;
            if (this._meshes.has(mesh)) continue;
            this._meshes.add(mesh);
            this._lods.push(mesh.lods);
            for (const lod of mesh.lods) for (const material of lod.materials) this.rememberMaterial(material);
        }
    }

    public drawSame(): boolean {
        let mesh = 0, look = 0;
        for (const {lods} of this._meshes) if (lods !== this._lods[mesh++]) return false;
        for (const material of this._materials) for (const field of LOOK_FIELDS) if (material[field] !== this._looks[look++]) return false;
        return true;
    }

    private rememberMaterial(material: Material): void {
        if (this._materials.has(material)) return;
        this._materials.add(material);
        for (const field of LOOK_FIELDS) this._looks.push(material[field]);
    }
}
