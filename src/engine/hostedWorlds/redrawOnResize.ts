import type {World} from "../core/world";
import {FrameRedraw} from "../rendering/frameRedraw";
import type {HostedWorldFrames} from "./hostedWorldFrames";

export function redrawOnResize(child: World, frames: HostedWorldFrames): void {
    frames.onResize(() => child.resources.getOrCreate(FrameRedraw).request());
}
