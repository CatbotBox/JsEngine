export type InspectorSubject = "entity" | "system" | "blueprint";

export interface InspectableSubjects {
    readonly systemSelected: boolean;
    readonly blueprintShown: boolean;
}

export class InspectedSubject {
    private graphFollowed = false;

    public get followsGraph(): boolean {
        return this.graphFollowed;
    }

    public followGraph(): void {
        this.graphFollowed = true;
    }

    public followScene(): void {
        this.graphFollowed = false;
    }

    public shownWith(subjects: InspectableSubjects): InspectorSubject {
        if (this.graphFollowed && subjects.blueprintShown) return "blueprint";
        return subjects.systemSelected ? "system" : "entity";
    }
}
