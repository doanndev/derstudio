import React from "react";
import type { SceneProps } from "./shared/types";
export default function Composition({
  Scene,
  ...props
}: SceneProps & { Scene: React.ComponentType<SceneProps> }) {
  return <Scene {...props} />;
}
