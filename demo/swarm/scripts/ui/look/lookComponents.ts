import {Component} from "@jsengine/engine/core";
import {SWARM_CATEGORY} from "../../componentConventions";

const UNSCALED = 1;
const NO_GAP_ROWS = 0;
const CONTENT_WIDTH = 0;

export class SwarmUiFit extends Component {
    public static readonly category = SWARM_CATEGORY;

    public columns = UNSCALED;
    public rows = UNSCALED;
    public minScale = UNSCALED;
    public maxScale = UNSCALED;
    public fixedColumns = CONTENT_WIDTH;
}

export class SwarmLooseGap extends Component {
    public static readonly category = SWARM_CATEGORY;

    public rows = NO_GAP_ROWS;
}
