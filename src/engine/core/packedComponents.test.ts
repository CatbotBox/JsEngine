import {describe, expect, test} from "../testing/harness";
import {AABBCollider} from "../physics/aabbCollider";
import {CapsuleCollider} from "../physics/capsuleCollider";
import {SphereCollider} from "../physics/sphereCollider";
import {RenderBounds} from "../rendering/renderBounds";
import {InterpolatedTransform} from "../translation/interpolatedTransform";
import {LocalPosition} from "../translation/localPosition";
import {LocalRotation} from "../translation/localRotation";
import {LocalToWorld} from "../translation/localToWorld";
import {ParentTransform} from "../translation/parent";
import {UiRect} from "../ui/node/uiRect";
import type {Component} from "./component";
import type {F32Backed} from "./componentType";

type PackedComponentCtor = (new () => Component & F32Backed) & {readonly f32Width: number};

const PACKED: readonly PackedComponentCtor[] = [
    AABBCollider, CapsuleCollider, SphereCollider, RenderBounds, InterpolatedTransform, LocalPosition, LocalRotation, LocalToWorld, ParentTransform, UiRect,
];
const OFFSET = 2;
const OVERWRITTEN = -1;

function floatsOf(component: F32Backed, width: number): number[] {
    const floats = new Float32Array(OFFSET + width);
    component.writeF32(floats, OFFSET);
    return [...floats.subarray(OFFSET)];
}

describe("components kept in packed columns", () => {
    for (const ctor of PACKED) {
        test(`${ctor.name} reads and writes its row while bound, and keeps its values once detached`, () => {
            const width = ctor.f32Width, values = Array.from({length: width}, (_, i) => i + 1), row = new Float32Array(values);
            const component = new ctor();
            component.bindF32(row);
            expect(floatsOf(component, width)).toEqual(values);

            component.detachF32();
            row.fill(OVERWRITTEN);
            expect(floatsOf(component, width)).toEqual(values);
        });
    }
});
