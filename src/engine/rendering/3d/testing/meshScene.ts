import type {Component, ComponentCtor, Entity, World} from "../../../core";
import {EntityQuery} from "../../../core";
import {asFloat32Array} from "../../../math/types/vec";
import {MAT4_TRANSLATION_X} from "../../../math/mat4Layout";
import {LocalPosition, LocalToWorld} from "../../../translation";
import {RenderCameraOverride} from "../../renderCameraOverride";
import {WorldSpaceRenderBounds} from "../../worldSpaceRenderBounds";
import {FaceCulling} from "../faceCulling";
import {FieldOfView} from "../fieldOfView";
import {AmbientLight} from "../lighting/ambientLight";
import {PointLight} from "../lighting/pointLight";
import type {Material} from "../material";
import type {Mesh} from "../mesh";
import {createUnitCubeMesh} from "../meshAssetType";
import {MeshRenderSettings} from "../meshRenderSettings";
import {RenderMesh} from "../renderMesh";
import {Color} from "../../color";
import {Texture} from "../texture";

const CUBE_RGB = Color.hex("#996633"), OTHER_RGB = Color.hex("#3366cc");
const DISABLED = false, ENABLED = true;
const DIM = 0.4;
const NARROWER_RADIANS = 0.7;
const TEXTURE_SIDE = 2;
const TEXELS = Uint8Array.from([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 0, 255]);
const SHININESS = 8;

export interface MeshSceneChange {
    readonly name: string;
    readonly apply: (scene: MeshScene) => void;
}

function twoToneTexture(): Texture {
    return Texture.fromRgba(TEXTURE_SIDE, TEXTURE_SIDE, TEXELS);
}

export class MeshScene {
    public readonly mesh: Mesh = createUnitCubeMesh();
    public readonly cube: Entity;
    public readonly unbounded: Entity;
    public readonly hidden: Entity;
    public readonly lamp: Entity;

    public constructor(public readonly world: World, public readonly camera: Entity, public readonly passSettings: object) {
        world.entityManager.addComponent(camera, new FieldOfView());
        this.cube = this.spawn("cube", 0, this.mesh);
        this.unbounded = this.spawn("unbounded", -1.5, createUnitCubeMesh());
        world.entityManager.removeComponent(this.unbounded, WorldSpaceRenderBounds);
        this.hidden = this.spawn("hidden", 1.5, createUnitCubeMesh());
        world.entityManager.setEnabledState(this.hidden, DISABLED);
        this.lamp = world.entityManager.createEntity("lamp", [new PointLight(), new LocalPosition(0, 1, 0), new LocalToWorld()]);
        world.entityManager.createEntity("ambient", [Object.assign(new AmbientLight(), {intensity: DIM})]);
    }

    public get material(): Material {
        return this.mesh.materials[0];
    }

    public spawn(name: string, x: number, mesh: Mesh): Entity {
        return this.world.entityManager.createEntity(name, [new RenderMesh(mesh, CUBE_RGB), new LocalPosition(x, 0, 4), new LocalToWorld()]);
    }

    public of<T extends Component>(entity: Entity, type: ComponentCtor<T>): T {
        return this.world.entityManager.getComponent<T>(entity, type)!;
    }
}

export const MESH_SCENE_CHANGES: readonly MeshSceneChange[] = [
    {name: "a mesh moves", apply: scene => scene.of(scene.cube, LocalPosition).x = 0.5},
    {name: "a mesh without bounds moves", apply: scene => scene.of(scene.unbounded, LocalPosition).y = 0.5},
    {name: "a mesh's matrix is written in place", apply: scene => {
        scene.world.entityManager.removeComponent(scene.cube, LocalPosition);
        scene.world.step();
        asFloat32Array(scene.of(scene.cube, LocalToWorld).matrix)[MAT4_TRANSLATION_X] = 0.5;
    }},
    {name: "a mesh appears", apply: scene => scene.spawn("new", 1, scene.mesh)},
    {name: "a mesh is destroyed", apply: scene => scene.world.entityManager.destroyEntity(scene.cube)},
    {name: "a mesh is disabled", apply: scene => scene.world.entityManager.setEnabledState(scene.cube, DISABLED)},
    {name: "a mesh is enabled", apply: scene => scene.world.entityManager.setEnabledState(scene.hidden, ENABLED)},
    {name: "a mesh gets another colour", apply: scene => scene.of(scene.cube, RenderMesh).color = OTHER_RGB},
    {name: "a mesh is culled the other way", apply: scene => scene.of(scene.cube, RenderMesh).faceCulling = FaceCulling.FrontFaces},
    {name: "an entity gets another mesh", apply: scene => scene.of(scene.cube, RenderMesh).mesh = createUnitCubeMesh()},
    {name: "an entity loses its mesh", apply: scene => scene.of(scene.cube, RenderMesh).mesh = undefined},
    {name: "a mesh gets coarser levels", apply: scene => scene.mesh.attachLods([createUnitCubeMesh()])},
    {name: "a mesh's bounds change", apply: scene => scene.of(scene.cube, WorldSpaceRenderBounds).xMax = 9},
    {name: "a material changes its colour", apply: scene => scene.material.diffuseColor = OTHER_RGB},
    {name: "a material starts to glow", apply: scene => scene.material.emissiveColor = OTHER_RGB},
    {name: "a material starts to shine", apply: scene => Object.assign(scene.material, {specularColor: OTHER_RGB, shininess: SHININESS})},
    {name: "a texture has loaded", apply: scene => scene.material.diffuseTexture = twoToneTexture()},
    {name: "a gloss texture has loaded", apply: scene => scene.material.specularTexture = twoToneTexture()},
    {name: "the camera moves", apply: scene => scene.of(scene.camera, LocalPosition).z = -1},
    {name: "the camera sees less", apply: scene => scene.of(scene.camera, FieldOfView).radians = NARROWER_RADIANS},
    {name: "a light moves", apply: scene => scene.of(scene.lamp, LocalPosition).x = 2},
    {name: "a light dims", apply: scene => scene.of(scene.lamp, PointLight).intensity = DIM},
    {name: "a light goes out", apply: scene => scene.world.entityManager.destroyEntity(scene.lamp)},
    {name: "a light is lit", apply: scene => scene.world.entityManager.createEntity("second", [new AmbientLight()])},
    {name: "the mesh settings are inserted", apply: scene => scene.world.resources.insert(Object.assign(new MeshRenderSettings(), {textures: false}))},
    {name: "the pass settings change", apply: scene => Object.assign(scene.passSettings, {supersampleX: 1})},
    {name: "the depth fade changes", apply: scene => Object.assign(scene.passSettings, {maxDepthFade: 6})},
    {name: "the world is left out", apply: scene => scene.world.resources.insert(Object.assign(new RenderCameraOverride(scene.camera), {worldEnabled: false}))},
];

export const MESH_SCENE_REPEATS: readonly MeshSceneChange[] = [
    {name: "a system writes the position it had", apply: ({world}) => new EntityQuery(world, [LocalPosition]).stream({write: {position: LocalPosition}}).consume(({position}) => {
        position.x += 0;
    })},
    {name: "an override names the camera that draws", apply: scene => scene.world.resources.insert(new RenderCameraOverride(scene.camera))},
    {name: "an empty entity appears", apply: scene => scene.world.entityManager.createEntity("empty", [new LocalPosition()])},
];
