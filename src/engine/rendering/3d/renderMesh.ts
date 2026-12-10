import {Component} from "../../core";
import {Mesh} from "./mesh";
import {RenderBounds} from "../renderBounds";
import {FaceCulling} from "./faceCulling";
import {WHITE_RGB, PACKED_RGB_MASK} from "../packedRgb";


export class RenderMesh extends Component {
    static readonly requires = [RenderBounds];

    public faceCulling: FaceCulling = FaceCulling.BackFaces;
    public castsShadows = true;

    public constructor(private _mesh?: Mesh, private _color: number = WHITE_RGB) {
        super();
    }

    get mesh(): Mesh | undefined {
        return this._mesh;
    }

    set mesh(value: Mesh | undefined) {
        this._mesh = value;
    }

    get color(): number {
        return this._color;
    }

    set color(value: number) {
        this._color = value & PACKED_RGB_MASK;
    }
}
