import {FaceCulling} from "../../engine/rendering/3d/faceCulling";

export const SOFTWARE_FRONT_FACE: GPUFrontFace = "cw";

export function cullModeOf(culling: FaceCulling): GPUCullMode {
    switch (culling) {
        case FaceCulling.BackFaces:
            return "back";
        case FaceCulling.FrontFaces:
            return "front";
        case FaceCulling.None:
            return "none";
    }
}
