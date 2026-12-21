import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import { AlertTriangle } from 'lucide-react'

interface ErrorBoundaryProps {
  children: ReactNode
}

interface ErrorBoundaryState {
  error: Error | null
}

/**
 * Catches render errors so one broken page cannot blank the whole app.
 * The fallback offers a reload instead of showing a stack trace.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unhandled UI error', error, info.componentStack)
  }

  render() {
    if (!this.state.error) {
      return this.props.children
    }
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
        <section role="alert" className="card w-full max-w-lg p-6 sm:p-8">
          <span className="flex h-11 w-11 items-center justify-center border border-foreground/50 bg-secondary text-foreground">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </span>
          <h1 className="mt-4 text-lg font-semibold text-foreground">Something went wrong</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
            This page hit an unexpected error. Reload to continue. No stored data was changed by
            this error.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="btn btn-primary btn-sm mt-5"
          >
            Reload the app
          </button>
        </section>
      </div>
    )
  }
}
