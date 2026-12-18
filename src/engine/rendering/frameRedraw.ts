import {Resource} from "../core/resource";
import type {System} from "../core/system";

export interface RedrawAwarePass {
    drawsSameAsLastFrame(): boolean;
}

function isRedrawAware(system: System): system is System & RedrawAwarePass {
    return typeof (system as Partial<RedrawAwarePass>).drawsSameAsLastFrame === "function";
}

export class DrawnPasses {
    private readonly _passes: System[] = [];

    public remember(passes: readonly System[]): void {
        this._passes.length = 0;
        this._passes.push(...passes);
    }

    public drawSameAsLastFrame(passes: readonly System[]): boolean {
        const drawn = this._passes;
        if (passes.length !== drawn.length) return false;
        for (let index = 0; index < passes.length; index++) {
            const pass = passes[index];
            if (pass !== drawn[index] || !isRedrawAware(pass) || !pass.drawsSameAsLastFrame()) return false;
        }
        return true;
    }
}

export class FrameRedraw extends Resource {
    public redrawsEveryFrame = false;
    private _requested = false;

    public request(): void {
        this._requested = true;
    }

    public takeRequest(): boolean {
        const requested = this._requested || this.redrawsEveryFrame;
        this._requested = false;
        return requested;
    }
}
