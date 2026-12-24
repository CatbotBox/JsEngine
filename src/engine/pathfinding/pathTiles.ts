import {Component} from "../core/component";
import {PathGrid} from "./pathGrid";

export class PathTiles extends Component {
    static override readonly requires = [PathGrid];
}
