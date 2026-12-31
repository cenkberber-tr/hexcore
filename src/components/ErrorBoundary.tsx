import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { t } from "@/i18n";
import { logError } from "@/lib/log";
import { useErrorReport } from "@/stores/errorReport";
import { EmptyState } from "./ui";

/** Isolates a module crash so the rest of the app keeps working. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Module crashed", error, info.componentStack);
    logError(`page crashed: ${error.message}${(info.componentStack ?? "").split("\n").slice(0, 8).join("\n")}`);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="lol-panel py-10">
        <EmptyState
          icon={<AlertTriangle size={28} />}
          title={t("This module stopped working")}
          detail={this.state.error.message}
          action={
            <div className="flex justify-center gap-3">
              <button className="lol-btn" onClick={() => this.setState({ error: null })}>
                {t("Reload module")}
              </button>
              <button className="lol-btn-ghost" onClick={() => useErrorReport.getState().show(this.state.error?.message)}>
                {t("Report a problem")}
              </button>
            </div>
          }
        />
      </div>
    );
  }
}
