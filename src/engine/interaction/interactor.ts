import {Component} from "../core/component";
import {NULL_ENTITY} from "../core/entity";
import type {Entity} from "../core/entity";
import {NO_TOOL} from "./interactionSpot";

export const DEFAULT_INTERACTION_ACTION = "use";

const NOT_HELD = false;
const NOT_PRESSED = false;
const FLAT = false;

export class Interactor extends Component {
    public inputAction = DEFAULT_INTERACTION_ACTION;
    public wasHeld = NOT_HELD;
    public countsDepth = FLAT;
    public tool = NO_TOOL;
    public spot: Entity = NULL_ENTITY;
    public spotForOtherTool: Entity = NULL_ENTITY;
    public isPressed = NOT_PRESSED;
}
