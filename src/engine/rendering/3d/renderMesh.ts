import {Component} from "../../core";
import {Mesh} from "./mesh";
import {RenderBounds} from "../renderBounds";
import {FaceCulling} from "./faceCulling";
import {Color} from "../color";


export class RenderMesh extends Component {
    static readonly requires = [RenderBounds];

    public faceCulling: FaceCulling = FaceCulling.BackFaces;
    public castsShadows = true;

    public constructor(private _mesh?: Mesh, private _color: Color = Color.WHITE) {
        super();
    }

    get mesh(): Mesh | undefined {
        return this._mesh;
    }

    set mesh(value: Mesh | undefined) {
        this._mesh = value;
    }

    get color(): Color {
        return this._color;
    }

    set color(value: Color) {
        this._color = Color.packedRgb(value);
    }
}
