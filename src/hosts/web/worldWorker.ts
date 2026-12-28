import {GpuUnavailableError} from "./gpuUnavailableError";
import {pageSiteOf} from "./pageSite";
import {PageConnection} from "./worldWorkerPlatform";
import {PreloadedFileSource} from "./preloadedFileSource";
import type {WorldWorkerScope} from "./worldWorkerPlatform";

export function runWorldWorker(start: (page: PageConnection, files: PreloadedFileSource) => void | Promise<void>): void {
    const files = new PreloadedFileSource();
    void PageConnection.open(globalThis as unknown as WorldWorkerScope, files, pageSiteOf(globalThis)).then(async page => {
        try {
            await start(page, files);
        } catch (error) {
            if (!(error instanceof GpuUnavailableError)) console.error(error);
            page.fail(error);
        }
    });
}
