export type SceneProps = {
  frame: number;
  duration: number;
  quality: number;
  scale: number;
  properties: Record<string, number | string | boolean>;
  scene: { id: string; name: string; start: number; duration: number };
};
