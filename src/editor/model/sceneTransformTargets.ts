import type {Entity} from "../../engine/core";
import type {SceneJsonValue} from "../../engine/scene";
import {parentLookupOf, topmostKeys} from "../../engine/ui/tree/hierarchyDrop";
import type {EditorEntityDetails, EditorFieldValue} from "../editorProtocol";
import {IDENTITY_QUATERNION} from "./editorCameraMath";
import type {Quaternion, Vector3} from "./editorCameraMath";
import type {EditorWorkspace} from "./editorWorkspace";
import {numberOfWire} from "./fieldValueText";
import type {SceneGizmoHandle} from "./sceneGizmos";
import {chainLinear, chainRotation, IDENTITY_MATRIX3, UNIT_SCALE} from "./transformMath";
import type {LocalTransform, Matrix3} from "./transformMath";

export interface TransformTarget {
    readonly entity: Entity;
    readonly position: Vector3 | undefined;
    readonly positionJson: SceneJsonValue | undefined;
    readonly rotation: Quaternion;
    readonly rotationJson: SceneJsonValue;
    readonly scale: Vector3;
    readonly scaleJson: SceneJsonValue;
    readonly parentLinear: Matrix3;
    readonly parentRotation: Quaternion;
}

export const LOCAL_POSITION = "LocalPosition";
export const LOCAL_ROTATION = "LocalRotation";
export const LOCAL_SCALE = "LocalScale";
export const VEC3_KEY = "xyz";
export const QUATERNION_KEY = "xyzw";

const VECTOR3_LENGTH = 3;
const QUATERNION_LENGTH = 4;

function numbersOf(value: EditorFieldValue | undefined, length: number): number[] | undefined {
    if (!Array.isArray(value) || value.length !== length) return undefined;
    const numbers = value.map(component => numberOfWire(component as SceneJsonValue));
    return numbers.every((component): component is number => component !== undefined && Number.isFinite(component)) ? numbers : undefined;
}

function componentField(details: EditorEntityDetails, typeName: string, key: string): EditorFieldValue | undefined {
    return details.components.find(component => component.typeName === typeName)?.fields[key];
}

function vector3Of(value: EditorFieldValue | undefined): Vector3 | undefined {
    const numbers = numbersOf(value, VECTOR3_LENGTH);
    return numbers === undefined ? undefined : [numbers[0], numbers[1], numbers[2]];
}

function localTransformOf(details: EditorEntityDetails): LocalTransform {
    const rotation = numbersOf(componentField(details, LOCAL_ROTATION, QUATERNION_KEY), QUATERNION_LENGTH);
    return {
        rotation: rotation === undefined ? IDENTITY_QUATERNION : [rotation[0], rotation[1], rotation[2], rotation[3]],
        scale: vector3Of(componentField(details, LOCAL_SCALE, VEC3_KEY)) ?? UNIT_SCALE,
    };
}

async function detailsFor(workspace: EditorWorkspace, entity: Entity): Promise<EditorEntityDetails> {
    return workspace.detailsOf(entity) ?? await workspace.request({op: "getEntity", entity});
}

async function ancestorTransforms(workspace: EditorWorkspace, entity: Entity): Promise<LocalTransform[]> {
    const ancestors: LocalTransform[] = [];
    const visited = new Set<Entity>([entity]);
    for (let parent = workspace.summaryOf(entity)?.parent ?? null; parent !== null && !visited.has(parent); parent = workspace.summaryOf(parent)?.parent ?? null) {
        visited.add(parent);
        ancestors.unshift(localTransformOf(await detailsFor(workspace, parent)));
    }
    return ancestors;
}

export async function prepareTransformTargets(workspace: EditorWorkspace, handle: SceneGizmoHandle, coalesceKey: string): Promise<TransformTarget[]> {
    const entities = topmostKeys(workspace.selection, parentLookupOf(workspace.links()));
    const needsRotation = handle.kind === "ring";
    const needsScale = handle.kind === "scaleAxis" || handle.kind === "scaleCenter";
    const targets: TransformTarget[] = [];
    for (const entity of entities) {
        let details = await detailsFor(workspace, entity);
        const hasRotation = componentField(details, LOCAL_ROTATION, QUATERNION_KEY) !== undefined;
        const hasScale = componentField(details, LOCAL_SCALE, VEC3_KEY) !== undefined;
        if ((needsRotation && !hasRotation) || (needsScale && !hasScale)) {
            await workspace.addComponent([entity], needsRotation ? LOCAL_ROTATION : LOCAL_SCALE, undefined, coalesceKey);
            details = await workspace.request({op: "getEntity", entity});
        }
        const ancestors = await ancestorTransforms(workspace, entity);
        const local = localTransformOf(details);
        const position = componentField(details, LOCAL_POSITION, VEC3_KEY);
        targets.push({
            entity,
            position: vector3Of(position),
            positionJson: position as SceneJsonValue | undefined,
            rotation: local.rotation,
            rotationJson: (componentField(details, LOCAL_ROTATION, QUATERNION_KEY) ?? [...IDENTITY_QUATERNION]) as SceneJsonValue,
            scale: local.scale,
            scaleJson: (componentField(details, LOCAL_SCALE, VEC3_KEY) ?? [...UNIT_SCALE]) as SceneJsonValue,
            parentLinear: ancestors.length === 0 ? IDENTITY_MATRIX3 : chainLinear(ancestors),
            parentRotation: chainRotation(ancestors),
        });
    }
    return targets;
}
