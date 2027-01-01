import {resolve} from "path";
import {projectSourcesBefore, writeGeneratedFiles} from "./generatedFiles";
import type {GeneratedFiles, SourcesInspection} from "./generatedFiles";
import type {ProjectGenerator} from "./generatedHeader";
import {DISK_FILE_SYSTEM} from "../files/diskFileSystem";
import type {ToolchainFileSystem} from "../files/toolchainFileSystem";
import {FileSystemProbes, IncrementalProjectProgram, SourceFileCache} from "./incrementalProgram";
import type {ProjectProgramHost, ProjectSources} from "./projectSources";

export interface GenerationRound {
    readonly parsedFiles: number;
    readonly reusedPrograms: number;
    readonly extractedFiles: readonly string[];
}

type ProjectGeneration = (projectFolder: string, programHost: ProjectProgramHost) => GeneratedFiles;

const NO_ROUND: GenerationRound = {parsedFiles: 0, reusedPrograms: 0, extractedFiles: []};

export class IncrementalGenerator {
    private readonly sourceFiles = new SourceFileCache();
    private readonly probes: FileSystemProbes;
    private readonly projects = new Map<string, IncrementalProjectProgram>();
    private readonly partialProjects = new Map<string, IncrementalProjectProgram>();
    private round = NO_ROUND;

    public constructor(fileSystem: ToolchainFileSystem = DISK_FILE_SYSTEM) {
        this.probes = new FileSystemProbes(fileSystem);
    }

    public get lastRound(): GenerationRound {
        return this.round;
    }

    public writeGeneratedFiles(projectFolders: readonly string[], inspectTypes?: SourcesInspection): GeneratedFiles[] {
        return this.generateRound(projectFolders, (folder, programHost) => writeGeneratedFiles(folder, programHost, inspectTypes));
    }

    public sourcesBefore(generator: ProjectGenerator, projectFolder: string): ProjectSources {
        this.sourceFiles.beginRound();
        this.probes.revalidate();
        return projectSourcesBefore(generator, projectFolder, this.programOf(projectFolder, this.partialProjects));
    }

    private generateRound(projectFolders: readonly string[], generate: ProjectGeneration): GeneratedFiles[] {
        this.sourceFiles.beginRound();
        this.probes.revalidate();
        const programs = projectFolders.map(folder => this.programOf(folder, this.projects));
        const generated = projectFolders.map((folder, index) => generate(folder, programs[index]));
        this.round = {
            parsedFiles: this.sourceFiles.parsedFiles,
            reusedPrograms: programs.filter(program => program.reusedPreviousProgram).length,
            extractedFiles: programs.flatMap(program => program.extractedFiles),
        };
        return generated;
    }

    private programOf(projectFolder: string, programs: Map<string, IncrementalProjectProgram>): IncrementalProjectProgram {
        const folder = resolve(projectFolder);
        const known = programs.get(folder);
        if (known !== undefined) return known;
        const program = new IncrementalProjectProgram(this.sourceFiles, this.probes);
        programs.set(folder, program);
        return program;
    }
}
