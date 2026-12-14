// Live task state: the list of tasks and their logs, kept in step with the Rust side through its
// events. Output can arrive fast, so updates are applied once per animation frame.
import { useEffect, useSyncExternalStore } from "react";
import { api, onTaskOutput, onTaskUpdate, type OutputLine, type TaskInfo } from "./ipc.ts";
import { lastOutLine, pushLine } from "./progress.ts";

type Listener = () => void;

class TaskStore {
  private byId = new Map<number, TaskInfo>();
  private list: TaskInfo[] = [];
  private logs = new Map<number, OutputLine[]>();
  /** Logs fetched from the Rust side; others only collect lines that arrive while the app runs. */
  private loaded = new Set<number>();
  private pendingLines: OutputLine[] = [];
  private pendingTasks: TaskInfo[] = [];
  private frame: number | null = null;
  private listeners = new Set<Listener>();
  /** Goes up whenever a task finishes: the engine's files may have changed. */
  private filesVersion = 0;
  private started = false;

  start(): void {
    if (this.started) return;
    this.started = true;
    void onTaskUpdate((task) => this.queue(() => this.pendingTasks.push(task)));
    void onTaskOutput((line) => this.queue(() => this.pendingLines.push(line)));
    void api.listTasks().then((tasks) => {
      for (const task of tasks) if (!this.byId.has(task.id)) this.byId.set(task.id, task);
      this.rebuild();
      this.notify();
    });
  }

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getTasks = (): TaskInfo[] => this.list;
  getFilesVersion = (): number => this.filesVersion;
  getLog = (id: number): OutputLine[] | undefined => this.logs.get(id);

  /**
   * Every line of a task started in this window streams in from its first line. The Rust side's
   * copy is fetched only for a task this window has no lines for (after a reload).
   */
  async loadLog(id: number): Promise<void> {
    if (this.loaded.has(id) || this.logs.has(id)) return;
    this.loaded.add(id);
    const lines = await api.taskLog(id);
    if (!this.logs.has(id)) {
      this.logs.set(id, lines);
      this.notify();
    }
  }

  private queue(add: () => void): void {
    add();
    this.frame ??= requestAnimationFrame(() => this.flush());
  }

  private flush(): void {
    this.frame = null;
    for (const task of this.pendingTasks) {
      const before = this.byId.get(task.id);
      this.byId.set(task.id, task);
      const finished = task.status !== "queued" && task.status !== "running";
      const wasFinished = before && before.status !== "queued" && before.status !== "running";
      if (finished && !wasFinished) this.filesVersion++;
    }
    this.pendingTasks = [];
    const touched = new Set<number>();
    for (const line of this.pendingLines) {
      const log = touched.has(line.id) ? this.logs.get(line.id) : [...(this.logs.get(line.id) ?? [])];
      if (!log) continue;
      pushLine(log, line);
      this.logs.set(line.id, log);
      touched.add(line.id);
    }
    this.pendingLines = [];
    this.rebuild();
    this.notify();
  }

  private rebuild(): void {
    this.list = [...this.byId.values()].sort((a, b) => b.id - a.id);
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }

  /** The newest stdout line of a task: its log when loaded, else the line the Rust side tracks. */
  lastLine(task: TaskInfo): string | null {
    const log = this.logs.get(task.id);
    return log ? lastOutLine(log) : task.lastLine;
  }
}

export const taskStore = new TaskStore();

export function useTasks(): TaskInfo[] {
  return useSyncExternalStore(taskStore.subscribe, taskStore.getTasks);
}

export function useFilesVersion(): number {
  return useSyncExternalStore(taskStore.subscribe, taskStore.getFilesVersion);
}

export function useTaskLog(id: number | null): OutputLine[] | undefined {
  useEffect(() => {
    if (id !== null) void taskStore.loadLog(id);
  }, [id]);
  return useSyncExternalStore(taskStore.subscribe, () => (id === null ? undefined : taskStore.getLog(id)));
}

/** Unfinished tasks, oldest first: the running one, then the queue. */
export function activeTasks(tasks: readonly TaskInfo[]): TaskInfo[] {
  return tasks.filter((t) => t.status === "queued" || t.status === "running").sort((a, b) => a.id - b.id);
}
