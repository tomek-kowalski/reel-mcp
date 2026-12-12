import type React from 'react';

/** Props every custom composition receives. */
export interface CustomSceneProps {
  sceneId: string;
  durationInFrames: number;
  props: Record<string, unknown>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyComponent = React.ComponentType<any>;

const registry: Record<string, AnyComponent> = {};

/** Called by the generated bundle entry with the project's compositions/index.tsx exports. */
export function registerCustomComponents(components: Record<string, AnyComponent>): void {
  Object.assign(registry, components);
}

export function getCustomComponent(name: string): AnyComponent | null {
  return registry[name] ?? null;
}

export function customComponentNames(): string[] {
  return Object.keys(registry);
}
