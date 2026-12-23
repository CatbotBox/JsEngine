import type {ProjectFileSystem} from "../project/projectFileSystem";

export interface ProjectFilesFollower {
    replaced(): void;

    changed(paths: readonly string[]): void;
}

const NO_SUBSCRIPTION = (): void => undefined;

export class CurrentProjectFiles {
    private bound: ProjectFileSystem | undefined;
    private unsubscribe: () => void = NO_SUBSCRIPTION;

    public constructor(private readonly filesOf: () => ProjectFileSystem, private readonly follower: ProjectFilesFollower) {
    }

    public current(): ProjectFileSystem {
        const files = this.filesOf();
        if (files === this.bound) return files;
        const replaced = this.bound !== undefined;
        this.unsubscribe();
        this.bound = files;
        this.unsubscribe = files.onChange(change => this.follower.changed(change.paths));
        if (replaced) this.follower.replaced();
        return files;
    }

    public dispose(): void {
        this.unsubscribe();
        this.unsubscribe = NO_SUBSCRIPTION;
        this.bound = undefined;
    }
}
