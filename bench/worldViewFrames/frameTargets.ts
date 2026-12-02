import {CellFrameTarget} from "./cellFrames";
import {GpuFrameTarget} from "./gpuFrameTarget";
import type {GpuDrawTiming} from "./gpuFrameTarget";
import {cellGridOf} from "./phases";
import type {Phase} from "./phases";
import {PixelFrameTarget} from "./pixelFrames";
import type {SentFrame} from "./protocol";

export interface FrameTarget {
    drawReturningGpuTiming(sent: SentFrame): Promise<GpuDrawTiming> | undefined;
    dispose(): void;
}

function mismatch(phase: Phase, sent: SentFrame): Error {
    return new Error(`a ${sent.backend} frame reached the ${phase.backend} target`);
}

export async function createFrameTarget(phase: Phase, canvas: OffscreenCanvas): Promise<FrameTarget> {
    switch (phase.backend) {
        case "pixels": {
            const target = new PixelFrameTarget(phase.size, phase.draw);
            return {
                drawReturningGpuTiming: sent => {
                    if (sent.backend !== "pixels") throw mismatch(phase, sent);
                    target.draw(sent.frame);
                    return undefined;
                },
                dispose: () => {},
            };
        }
        case "cells": {
            const target = new CellFrameTarget(cellGridOf(phase.size));
            return {
                drawReturningGpuTiming: sent => {
                    if (sent.backend !== "cells") throw mismatch(phase, sent);
                    target.draw(sent.frame);
                    return undefined;
                },
                dispose: () => {},
            };
        }
        case "gpu": {
            const target = await GpuFrameTarget.create(canvas, phase.size);
            return {
                drawReturningGpuTiming: sent => {
                    if (sent.backend !== "gpu") throw mismatch(phase, sent);
                    return target.draw(sent.bitmap);
                },
                dispose: () => target.dispose(),
            };
        }
    }
}

export function releaseSentFrame(sent: SentFrame, phase: Phase): ArrayBuffer | undefined {
    if (sent.backend === "gpu") {
        sent.bitmap.close();
        return undefined;
    }
    if (sent.backend === "pixels" && phase.delivery === "transfer") return sent.frame.rgba.buffer as ArrayBuffer;
    return undefined;
}
