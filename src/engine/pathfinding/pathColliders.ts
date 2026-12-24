import {Component} from "../core/component";
import {LocalToWorld} from "../translation/localToWorld";
import {PathGrid} from "./pathGrid";

const NO_SIZE = 0;

export class PathColliders extends Component {
    static override readonly requires = [PathGrid, LocalToWorld];

    public widthUnits = NO_SIZE;
    public heightUnits = NO_SIZE;
}
