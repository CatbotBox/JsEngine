import {Component} from "@jsengine/engine/core";
import type {Int} from "@jsengine/engine/scene";
import {SWARM_CATEGORY} from "../../componentConventions";

export class SwarmTitleLogo extends Component {
    public static readonly category = SWARM_CATEGORY;
}

export class SwarmAttract extends Component {
    public static readonly category = SWARM_CATEGORY;
}

export class SwarmAttractShip extends Component {
    public static readonly category = SWARM_CATEGORY;

    public slot: Int = 0;
}
