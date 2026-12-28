import type {CoveredScreenEdges} from "../../engine/rendering/coveredScreenEdges";
import type {CellFrame} from "./cellFrame";

export interface CellPresenterSize {
    readonly columns: number;
    readonly rows: number;
    readonly reservedRows?: number;
}

export type CellRepaint = "full" | "changes";

export interface CellPresenter {
    size(): CellPresenterSize;
    onResize(listener: () => void): () => void;
    safeArea?(): CoveredScreenEdges | undefined;
    backlogged?(): boolean;
    start(): void;
    stop(): void;
    dispose?(): void;
    present(frame: CellFrame, repaint: CellRepaint): void;
}
