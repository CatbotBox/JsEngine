import {createSystems, World} from "../../../engine/core";
import type {Entity, EntityManager, System, SystemCtor} from "../../../engine/core";
import {Camera} from "../../../engine/rendering/camera";
import type {RenderPassCtor} from "../../../engine/rendering/renderPasses";
import {MemoryPlatform} from "../../../engine/testing/memoryPlatform";
import {LocalPosition, LocalToWorld} from "../../../engine/translation";
import {CellKind} from "../cellFrame";
import type {CellFrame} from "../cellFrame";
import {installCellsBackend} from "../cellsBackend";
import {CELLS_UI_PASSES} from "../uiCellPassSystem";
import {FrameKeeper} from "./frameKeeper";

const SETTLE_STEPS = 3;

export interface DrawnCell {
    readonly glyph: string;
    readonly foreground: number;
    readonly background: number;
    readonly kind: number;
}

export class CellScene {
    public readonly world = new World({platform: new MemoryPlatform()});
    public readonly entityManager: EntityManager = this.world.entityManager;
    public readonly camera: Entity;
    private readonly _presenter: FrameKeeper;

    public constructor(columns: number, rows: number, systems: readonly SystemCtor<System>[] = [], passes: readonly RenderPassCtor[] = CELLS_UI_PASSES) {
        this._presenter = new FrameKeeper(columns, rows);
        installCellsBackend(this.world, this._presenter, passes);
        createSystems(this.world, systems);
        this.camera = this.entityManager.createEntity("camera", [new Camera(), new LocalPosition(), new LocalToWorld()]);
    }

    public frame(): CellFrame {
        return this._presenter.lastFrame!;
    }

    public settle(stepMs?: number): CellFrame {
        for (let step = 0; step < SETTLE_STEPS; step++) this.world.step(stepMs);
        return this.frame();
    }
}

export function cellAt(frame: CellFrame, x: number, y: number): DrawnCell {
    const index = y * frame.width + x;
    return {glyph: String.fromCodePoint(frame.glyph[index]), foreground: frame.foreground[index], background: frame.background[index], kind: frame.kind[index]};
}

export function screenRows(frame: CellFrame): string[] {
    return Array.from({length: frame.height}, (_, y) => Array.from({length: frame.width}, (_, x) => {
        const cell = cellAt(frame, x, y);
        return cell.kind === CellKind.Background ? String.fromCodePoint(frame.backgroundStyle.glyph) : cell.glyph;
    }).join(""));
}

export function screenArea(frame: CellFrame, left: number, top: number, width: number, height: number): string[] {
    return screenRows(frame).slice(top, top + height).map(row => row.slice(left, left + width));
}
