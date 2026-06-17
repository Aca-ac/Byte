import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * App-level error boundary. Without it, a single render throw (e.g. an
 * unexpected asset shape) white-screens the entire workspace. Here we keep the
 * shell usable and offer an honest recovery path instead of a blank page.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Surface in the console for debugging; never silently swallow.
    console.error("Workspace render error:", error, info.componentStack);
  }

  private handleReset = (): void => {
    this.setState({ error: null });
  };

  render(): ReactNode {
    if (this.state.error) {
      return (
        <div className="error-boundary" role="alert">
          <div className="error-boundary-card">
            <h2>这个页面暂时出了点问题</h2>
            <p>我们已经记录了异常。你可以重试当前页面，或返回项目中心继续创作。</p>
            <div className="error-boundary-actions">
              <button
                type="button"
                className="btn-primary"
                onClick={this.handleReset}
              >
                重试
              </button>
              <a className="btn-secondary" href="/projects">
                返回项目中心
              </a>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
