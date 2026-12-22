import {Component, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {TANKS_CATEGORY} from "../../components";

export class TanksPauseMenu extends Component {
    public static readonly category = TANKS_CATEGORY;

    public quitGame: Entity = NULL_ENTITY;
}
