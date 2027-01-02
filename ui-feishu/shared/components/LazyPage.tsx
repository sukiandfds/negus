import { Component, Suspense, type ReactNode } from 'react';

type Props = { name: string; onBack: () => void; children: ReactNode };

class LoadBoundary extends Component<Props> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed
      ? <div className="ui-plugin ui-state" role="alert"><button type="button" onClick={this.props.onBack}>{this.props.name}加载失败，返回消息</button></div>
      : this.props.children;
  }
}

// For a page whose code is fetched only when it is opened.
export const LazyPage = (props: Props) => <LoadBoundary {...props}>
  <Suspense fallback={<span className="ui-plugin ui-state" role="status" aria-busy="true">正在加载{props.name}…</span>}>{props.children}</Suspense>
</LoadBoundary>;
