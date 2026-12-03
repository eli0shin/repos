import {
  isInsideHorde,
  openWithHorde,
  planHordeClosure,
} from './horde-adapter.ts';

export type ManagedWorkspaceTarget = {
  repoName: string;
  branch: string;
  worktreePath: string;
};

export type ClosureFocusIntent =
  | { kind: 'preserve'; destination: { path: string } }
  | {
      kind: 'destination';
      target: ManagedWorkspaceTarget;
      // Move to the destination only when the current workspace is among
      // those closing; otherwise focus stays where it is.
      onlyWhenLeaving?: boolean;
    }
  | { kind: 'automatic'; candidates: ManagedWorkspaceTarget[] };

export type ClosurePlanOptions = {
  mode?: 'execute' | 'preview';
};

export type ManagedWorkspaceClosurePlan = {
  preview(): Promise<void>;
  execute(completedTargets?: ManagedWorkspaceTarget[]): Promise<void>;
};

let insideManagedEnvironment: boolean | undefined;

// Asked once per command definition, so herdr-core is asked once.
export function isInsideManagedEnvironment(): boolean {
  insideManagedEnvironment ??= isInsideHorde(process.env);
  return insideManagedEnvironment;
}

export async function openManagedWorkspace(
  target: ManagedWorkspaceTarget,
  options: { focus: boolean }
): Promise<void> {
  await openWithHorde(target, options.focus);
}

export async function planManagedWorkspaceClosure(
  targets: ManagedWorkspaceTarget[],
  focus: ClosureFocusIntent,
  options: ClosurePlanOptions = {}
): Promise<ManagedWorkspaceClosurePlan> {
  return planHordeClosure(targets, focus, options);
}
