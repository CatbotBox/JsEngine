import {Component} from "../core/component";
import {TileMap} from "./tileMap";

export class TileCollider extends Component {
    static override readonly requires = [TileMap];
}
