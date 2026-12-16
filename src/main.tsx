import { createRoot } from "react-dom/client";
import { lazy, Suspense, Component, type ReactNode } from "react";
import { OpenProject } from "./OpenProject";
import "./style.css";

const Editor = lazy(() => import("./Project"));
class Boundary extends Component<{ children: ReactNode }> {
  state = { error: "" };
  static getDerivedStateFromError(error: Error) {
    return { error: error.message || "Lỗi khi nạp cảnh." };
  }
  render() {
    if (this.state.error)
      return (
        <main className="home">
          <div className="max-w-xl px-6 text-center">
            <h1>Không mở được bản dựng</h1>
            <p role="alert" className="my-5 break-words">
              {this.state.error}
            </p>
            <a className="text-lime underline" href="/">
              Mở lại tệp .derstu
            </a>
          </div>
        </main>
      );
    return this.props.children;
  }
}
const session = /^\/[a-f0-9-]{36}\/$/.test(location.pathname);
createRoot(document.getElementById("app")!).render(
  <Boundary>
    {session ? (
      <Suspense
        fallback={
          <main className="home">
            <p role="status">
              <span className="spinner" /> Đang chuẩn bị bàn dựng…
            </p>
          </main>
        }
      >
        <Editor />
      </Suspense>
    ) : (
      <OpenProject />
    )}
  </Boundary>,
);
