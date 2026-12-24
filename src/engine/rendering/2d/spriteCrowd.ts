import {Resource} from "../../core/resource";
import type {WorldViewRect} from "../screenUnits";
import type {Sprite} from "./sprite";

export interface CrowdSprite extends Sprite {
    readonly scale?: number;
    readonly widthPx?: number;
    readonly heightPx?: number;
}

export interface CrowdPainter {
    readonly unitPx?: number;

    drawObject(sprite: CrowdSprite, xFromViewLeft: number, yFromViewTop: number, depth: number): void;
}

export interface CrowdSource {
    paintInto(painter: CrowdPainter, view: WorldViewRect): void;
}

export class SpriteCrowd extends Resource {
    declare public paintInto: CrowdSource["paintInto"];
}
