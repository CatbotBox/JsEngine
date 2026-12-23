import {Component} from "@jsengine/engine/core";
import {NO_WORLD} from "../flow/inlineText";

export enum WorldAction {
    Reset = "reset",
    ShowDrawing = "showDrawing",
    Hold = "hold",
    Pause = "pause",
    Fold = "fold",
}

export class WorldSurface extends Component {
    public world = NO_WORLD;

    public static of(world: number): WorldSurface {
        return Object.assign(new WorldSurface(), {world});
    }
}

export class WorldButton extends Component {
    public world = NO_WORLD;
    public action: WorldAction = WorldAction.Reset;
    public subject = "";

    public static of(world: number, action: WorldAction, subject = ""): WorldButton {
        return Object.assign(new WorldButton(), {world, action, subject});
    }
}

export class WorldDivider extends Component {
    public world = NO_WORLD;
    public index = 0;

    public static of(world: number, index: number): WorldDivider {
        return Object.assign(new WorldDivider(), {world, index});
    }
}
