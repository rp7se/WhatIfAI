import { createContext } from "react";
import type { Workspace } from "./WorkspaceProvider";
// A stable module keeps consumers attached during development hot reloads.
export const Context = createContext<Workspace | null>(null);
