import {Component} from "@jsengine/engine/core";
import type {Int} from "@jsengine/engine/scene";
import {SWARM_CATEGORY} from "../componentConventions";

export class SkyPiece extends Component {
    public static readonly category = SWARM_CATEGORY;

    public layer: Int = 0;
    public tile: Int = 0;
}
