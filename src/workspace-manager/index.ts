import type { WorkspaceManagerProvider } from '../types.ts';
import {
  isHerdrAppTerminal,
  openWithHerdrApp,
  planHerdrAppClosure,
} from './herdr-app-adapter.ts';
import { openWithHerdr, planHerdrClosure } from './herdr-adapter.ts';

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

export type WorkspaceManagerOptions = {
  provider?: WorkspaceManagerProvider;
};

export type ClosurePlanOptions = WorkspaceManagerOptions & {
  mode?: 'execute' | 'preview';
};

export type ManagedWorkspaceClosurePlan = {
  preview(): Promise<void>;
  execute(completedTargets?: ManagedWorkspaceTarget[]): Promise<void>;
};

export function isInsideHerdr(): boolean {
  return process.env.HERDR_ENV === '1';
}

let insideManagedEnvironment: boolean | undefined;

// Asked once per command definition, so the Herdr app window is asked once.
export function isInsideManagedEnvironment(): boolean {
  insideManagedEnvironment ??=
    isInsideHerdr() || isHerdrAppTerminal(process.env);
  return insideManagedEnvironment;
}

export function resolveWorkspaceManagerProvider(
  configured?: WorkspaceManagerProvider,
  environment: NodeJS.ProcessEnv = process.env
): WorkspaceManagerProvider {
  // A Herdr app terminal wins over HERDR_ENV: when Herdr launched herdr-core,
  // the app's terminals inherit Herdr's markers.
  if (isHerdrAppTerminal(environment)) return 'herdr-app';
  // Legacy Herdr only inside one of its panes or when the config names it.
  // It is never a fallback: reaching it from elsewhere would start a hidden
  // server that restores old sessions with this shell's environment.
  if (environment.HERDR_ENV === '1') return 'herdr';
  return configured ?? 'herdr-app';
}

export async function openManagedWorkspace(
  target: ManagedWorkspaceTarget,
  options: { focus: boolean } & WorkspaceManagerOptions
): Promise<void> {
  if (resolveWorkspaceManagerProvider(options.provider) === 'herdr-app') {
    await openWithHerdrApp(target, options.focus);
    return;
  }
  await openWithHerdr(target, options.focus);
}

export async function planManagedWorkspaceClosure(
  targets: ManagedWorkspaceTarget[],
  focus: ClosureFocusIntent,
  options: ClosurePlanOptions = {}
): Promise<ManagedWorkspaceClosurePlan> {
  if (resolveWorkspaceManagerProvider(options.provider) === 'herdr-app') {
    return planHerdrAppClosure(targets, focus, options);
  }
  return planHerdrClosure(targets, focus, options);
}
