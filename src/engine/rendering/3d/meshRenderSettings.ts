import {Resource} from "../../core";

export class MeshRenderSettings extends Resource {
    public textures: boolean = true;
    public lod: boolean = true;
    public lodBias: number = 0;
}
