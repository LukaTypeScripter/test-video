// App-wide context: where the creator is, the engine's status, notices, and the engine's data.
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, errorText, type EngineStatus, type TaskInfo, type TaskSpec } from "./ipc.ts";
import { type ShortView, toView } from "./shorts.ts";
import { useFilesVersion } from "./store.ts";

export type ShortTab = "review" | "qa" | "renders" | "publish" | "details";

export type Route =
  | { name: "library" }
  | { name: "short"; folder: string; tab: ShortTab }
  | { name: "new" }
  | { name: "tasks"; taskId: number | null }
  | { name: "system" };

export interface Notice {
  id: number;
  tone: "error" | "info";
  text: string;
}

export interface AppContextValue {
  route: Route;
  navigate: (route: Route) => void;
  engine: EngineStatus | null;
  notify: (tone: Notice["tone"], text: string) => void;
}

export const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const value = useContext(AppContext);
  if (!value) throw new Error("useApp outside the app");
  return value;
}

/** Submits work to the engine; a refusal (a check that failed) becomes a notice. */
export function useSubmit(): (spec: TaskSpec) => Promise<TaskInfo | null> {
  const { notify } = useApp();
  return useCallback(
    async (spec: TaskSpec) => {
      try {
        return await api.submitTask(spec);
      } catch (error) {
        notify("error", errorText(error));
        return null;
      }
    },
    [notify],
  );
}

/** Bumps when the window regains focus: files may have changed outside the app (the CLI, Claude). */
function useFocusVersion(): number {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    window.addEventListener("focus", bump);
    return () => window.removeEventListener("focus", bump);
  }, []);
  return version;
}

export interface Loaded<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  reload: () => void;
}

function useLoaded<T>(load: () => Promise<T>, key: string): Loaded<T> {
  const files = useFilesVersion();
  const focus = useFocusVersion();
  const [manual, setManual] = useState(0);
  const [state, setState] = useState<{ data: T | null; error: string | null; loading: boolean; key: string }>({
    data: null,
    error: null,
    loading: true,
    key,
  });

  useEffect(() => {
    let live = true;
    setState((s) => (s.key === key ? { ...s, loading: true } : { data: null, error: null, loading: true, key }));
    load().then(
      (data) => live && setState({ data, error: null, loading: false, key }),
      (error: unknown) => live && setState((s) => ({ ...s, error: errorText(error), loading: false })),
    );
    return () => {
      live = false;
    };
    // `load` is identified by `key`; the versions decide when to read the files again.
  }, [key, files, focus, manual]);

  const reload = useCallback(() => setManual((m) => m + 1), []);
  return { data: state.key === key ? state.data : null, error: state.error, loading: state.loading, reload };
}

export function useShorts(): Loaded<ShortView[]> {
  return useLoaded(async () => (await api.listShorts()).map(toView), "all");
}

export function useShort(folder: string): Loaded<ShortView> {
  return useLoaded(async () => toView(await api.getShort(folder)), folder);
}
