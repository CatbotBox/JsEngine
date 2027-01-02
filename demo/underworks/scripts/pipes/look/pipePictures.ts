import {turnedPicture} from "@jsengine/engine/particles";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import type {PipePicturesLook} from "../../../generated/resources";
import {PipePart, PipeShape} from "../pipeComponents";
import {TURNS_AROUND} from "../pipeShapes";

const FULL_TURN_RAD = 2 * Math.PI;

function uprightPicture(pictures: PipePicturesLook, part: PipePart, shape: PipeShape): SpriteImage | undefined {
    if (part === PipePart.Valve) return pictures.valve ?? undefined;
    if (part === PipePart.Inlet) return pictures.inlet ?? undefined;
    switch (shape) {
        case PipeShape.None:
        case PipeShape.End:
            return undefined;
        case PipeShape.Straight:
            return pictures.straight ?? undefined;
        case PipeShape.Bend:
            return pictures.bend ?? undefined;
        case PipeShape.Tee:
            return pictures.tee ?? undefined;
    }
}

export function pipePicture(pictures: PipePicturesLook, part: PipePart, shape: PipeShape, turns: number): SpriteImage | undefined {
    const upright = uprightPicture(pictures, part, shape);
    return upright === undefined ? undefined : turnedPicture(upright, turns / TURNS_AROUND * FULL_TURN_RAD);
}
