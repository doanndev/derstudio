import React from "react";
import { Composition, registerRoot } from "remotion";
import { Movie } from "./Composition";
import meta from "./runtime.json";
registerRoot(() => (
  <Composition
    id={meta.id}
    component={Movie}
    durationInFrames={meta.frames}
    fps={meta.fps}
    width={meta.width}
    height={meta.height}
  />
));
