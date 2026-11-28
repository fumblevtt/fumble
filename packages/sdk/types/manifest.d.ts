export type ModuleManifest = {
    id: string;
    title: string;
    version: string;
    description?: string;
    authors?: string[];
    esmodule: string;
    styles?: string[];
    languages?: {
        lang: string;
        name?: string;
        path: string;
    }[];
};
