import {Component} from "../../core";
import {RenderBounds} from "../renderBounds";
import {SpriteImage} from "./spriteImage";
import {Color} from "../color";


export class Sprite extends Component {
    static readonly requires = [RenderBounds];

    public opacity: number = 1;

    public constructor(private _image?: SpriteImage, private _tint: Color = Color.WHITE) {
        super();
    }

    get image(): SpriteImage | undefined {
        return this._image;
    }

    set image(value: SpriteImage | undefined) {
        this._image = value;
    }

    get tint(): Color {
        return this._tint;
    }

    set tint(value: Color) {
        this._tint = Color.packedRgb(value);
    }
}
