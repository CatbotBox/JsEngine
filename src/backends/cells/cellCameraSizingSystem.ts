import type {System, SystemCtor} from "../../engine/core/system";
import {CameraSizingSystem, UNSCALED} from "../../engine/rendering/cameraSizingSystem";
import {UiLayoutSystem} from "../../engine/ui/node/uiLayoutSystem";
import type {CellPresenter, CellPresenterSize} from "./cellPresenter";
import {CellPresenterResource, CellRenderTargets} from "./cellPresenterResource";
import type {CellRenderTarget} from "./cellPresenterResource";

const NO_RESERVED_ROWS = 0;
const RETRIES_EMPTY_SIZES = true;

export interface CellFrameSize {
    readonly x: number;
    readonly y: number;
}

export class CellCameraSizingSystem extends CameraSizingSystem<CellPresenter> {
    public constructor() {
        super(CellRenderTargets, !RETRIES_EMPTY_SIZES);
    }

    public static frameSizeFor({columns, rows, reservedRows = NO_RESERVED_ROWS}: CellPresenterSize): CellFrameSize {
        return {x: columns, y: rows - reservedRows};
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiLayoutSystem];
    }

    protected override hostPresenter(): CellPresenter {
        return CellPresenterResource.presenterOf(this.world);
    }

    protected override renderTargets(): readonly CellRenderTarget[] {
        return CellRenderTargets.targetsOf(this.world);
    }

    protected override scaleOf(): number {
        return UNSCALED;
    }

    protected override sizeOf(presenter: CellPresenter): CellFrameSize {
        return CellCameraSizingSystem.frameSizeFor(presenter.size());
    }
}
