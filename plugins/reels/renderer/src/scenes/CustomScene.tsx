import React from 'react';
import { getCustomComponent } from '../custom-registry.ts';
import type { SceneProps } from './shared.tsx';

export const CustomScene: React.FC<SceneProps<{ component: string; props: Record<string, unknown> }>> = ({ id, props, durationInFrames }) => {
  const Component = getCustomComponent(props.component);
  if (!Component) {
    // Validation reports this before rendering; fail loudly instead of rendering an empty scene.
    throw new Error(`Custom component "${props.component}" is not exported from compositions/index.tsx`);
  }
  // A registry lookup (module-level components), not a component created during render.
  return React.createElement(Component, { sceneId: id, durationInFrames, props: props.props });
};
