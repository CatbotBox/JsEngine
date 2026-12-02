import {AABBComponent} from "./aabbComponent";
import {WorldSpaceRenderBounds} from "./worldSpaceRenderBounds";

export class RenderBounds extends AABBComponent {
    static readonly requires = [WorldSpaceRenderBounds];
}
