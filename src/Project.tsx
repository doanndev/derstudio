import * as React from "react";
import * as ReactDOM from "react-dom";
import * as jsxRuntime from "react/jsx-runtime";
import * as remotion from "remotion";
import Editor from "./editor/Editor";

// Share the host's hooks and Remotion contexts with dynamically compiled projects.
Object.assign(window, {
  remotion_staticBase: location.pathname + "assets",
  __derstuRuntime: {
    react: React,
    "react-dom": ReactDOM,
    "react/jsx-runtime": jsxRuntime,
    remotion,
  },
});
const load = async () => {
  const response = await fetch("session");
  if (!response.ok) throw Error(await response.text());
  const [runtime, session] = await Promise.all([
    import(/* @vite-ignore */ location.pathname + "preview.js"),
    response.json(),
  ]);
  const { hasStyles, ...assets } = session;
  if (hasStyles) {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = location.pathname + "preview.css";
    await new Promise<void>((resolve, reject) => {
      css.onload = () => resolve();
      css.onerror = () =>
        reject(new Error("Không tải được kiểu hiển thị của cảnh."));
      document.head.appendChild(css);
    });
  }
  const initial = { ...runtime.meta, ...assets };
  document.title = initial.title + " · Derstu Studio";
  return { default: () => <Editor initial={initial} runtime={runtime} /> };
};
const LoadedProject = React.lazy(load);
export default function Project() {
  return <LoadedProject />;
}
