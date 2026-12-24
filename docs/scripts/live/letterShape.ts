import type {ComponentCtor, Entity, World} from "@jsengine/engine/core";
import type {CellAspectRatio} from "@jsengine/backends/cells";
import type {HostedWorldViewSize} from "@jsengine/engine/hostedWorlds";
import {ScreenSize} from "@jsengine/engine/rendering";
import {writeInto} from "../look/writeInto";

export class LetterShape {
    private _type: ComponentCtor<CellAspectRatio> | undefined;
    private _written: number | undefined;

    public constructor() {
        import("@jsengine/backends/cells").then(({CellAspectRatio: type}) => void (this._type = type), () => undefined);
    }

    public match(child: World, camera: Entity, {width, height}: HostedWorldViewSize): void {
        const {entityManager} = child, {x: columns, y: rows} = entityManager.getComponent<ScreenSize>(camera, ScreenSize)!, heightPerWidth = height * columns / (rows * width);
        if (this._type === undefined || !Number.isFinite(heightPerWidth) || heightPerWidth === this._written) return;
        this._written = heightPerWidth;
        if (!entityManager.hasComponent(camera, this._type)) entityManager.addComponent(camera, new this._type());
        writeInto(child, camera, this._type, {value: heightPerWidth});
    }
}
