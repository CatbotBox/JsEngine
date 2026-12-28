import {Component} from "@jsengine/engine/core";
import type {Int} from "@jsengine/engine/scene";
import {SWARM_CATEGORY} from "../../componentConventions";

const UNSCALED = 1;
const CONTENT_WIDTH = 0;
const OPAQUE = 1;

export class SwarmUiFit extends Component {
    public static readonly category = SWARM_CATEGORY;

    public columns = UNSCALED;
    public rows = UNSCALED;
    public minScale = UNSCALED;
    public maxScale = UNSCALED;
    public fixedColumns = CONTENT_WIDTH;
}

export class SwarmOfferedFit extends Component {
    public static readonly category = SWARM_CATEGORY;

    public rows = UNSCALED;
    public minScale = UNSCALED;
}

export class SwarmUprightFit extends Component {
    public static readonly category = SWARM_CATEGORY;

    public columns = UNSCALED;
    public rows = UNSCALED;
}

export class SwarmGlass extends Component {
    public static readonly category = SWARM_CATEGORY;

    public fillOpacity = OPAQUE;
    public edgePx: Int = 1;
}
