import {Component} from "../../core/component";
import {LocalToWorld} from "../../translation/localToWorld";

const AT_MIDDLE = 0;
const VIEWS_ABOVE = 0.5;
const VIEWS_ACROSS = 2;
const BEHIND_ALL = 0;
const BEFORE_ALL = 1;
const WIDTH_PER_HEIGHT_WEIGHT = 1 / 4096;

export const FOOT_DEPTH_SPAN = 1 / 16;

export class SpriteFoot extends Component {
    static override readonly requires = [LocalToWorld];

    public belowUnits = AT_MIDDLE;
}

function shareOfView(fromEdge: number, viewUnits: number): number {
    const share = (fromEdge / viewUnits + VIEWS_ABOVE) / VIEWS_ACROSS;
    return share < BEHIND_ALL ? BEHIND_ALL : share > BEFORE_ALL ? BEFORE_ALL : share;
}

export function depthWithFoot(depth: number, footFromViewLeft: number, footFromViewTop: number, viewWidthUnits: number, viewHeightUnits: number): number {
    return depth - FOOT_DEPTH_SPAN * (shareOfView(footFromViewTop, viewHeightUnits) + shareOfView(footFromViewLeft, viewWidthUnits) * WIDTH_PER_HEIGHT_WEIGHT);
}
