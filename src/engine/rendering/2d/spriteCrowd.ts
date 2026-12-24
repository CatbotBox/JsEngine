import {Resource} from "../../core/resource";
import type {WorldViewRect} from "../screenUnits";
import type {Sprite} from "./sprite";

export interface CrowdSprite extends Sprite {
    readonly scale?: number;
}

export interface CrowdPainter {
    drawObject(sprite: CrowdSprite, xFromViewLeft: number, yFromViewTop: number, depth: number): void;
}

export class SpriteCrowd extends Resource {
    declare public paintInto: (painter: CrowdPainter, view: WorldViewRect) => void;
}
