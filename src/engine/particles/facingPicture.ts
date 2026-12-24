import {HALF} from "../math/units";
import {Vec} from "../math/types/vec";
import type {SpriteImage} from "../rendering/2d/spriteImage";
import {Material} from "../rendering/3d/material";
import {Mesh} from "../rendering/3d/mesh";
import {MeshBuilder} from "../rendering/3d/meshBuilder";
import {Texture} from "../rendering/3d/texture";

const ONLY_MATERIAL = 0;

const facingPictures = new WeakMap<SpriteImage, Mesh>();

function pictureMesh(image: SpriteImage): Mesh {
    const builder = new MeshBuilder(), material = new Material(), right = image.widthUnits * HALF, top = image.heightUnits * HALF;
    material.diffuseTexture = Texture.fromRgba(image.sizeX, image.sizeY, image.rgba);
    builder.vertices.push(Vec.alloc3(-right, -top), Vec.alloc3(right, -top), Vec.alloc3(right, top), Vec.alloc3(-right, top));
    builder.uvs.push(Vec.alloc2(0, 0), Vec.alloc2(1, 0), Vec.alloc2(1, 1), Vec.alloc2(0, 1));
    builder.triangles.push(Vec.alloc3(0, 2, 1), Vec.alloc3(0, 3, 2));
    builder.materials.push(material);
    builder.vertexMaterial.push(ONLY_MATERIAL, ONLY_MATERIAL, ONLY_MATERIAL, ONLY_MATERIAL);
    builder.generateNormals();
    return new Mesh(builder);
}

export function facingPicture(image: SpriteImage): Mesh {
    let mesh = facingPictures.get(image);
    if (mesh === undefined) facingPictures.set(image, mesh = pictureMesh(image));
    return mesh;
}
