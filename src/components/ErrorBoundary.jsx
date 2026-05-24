import { Component } from 'react'

class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null, errorInfo: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, errorInfo) {
    this.setState({ errorInfo })
    if (typeof this.props.onError === 'function') {
      this.props.onError(error, errorInfo)
    }
  }

  render() {
    if (this.state.error) {
      if (typeof this.props.fallback === 'function') {
        return this.props.fallback({
          error: this.state.error,
          errorInfo: this.state.errorInfo,
          reset: () => this.setState({ error: null, errorInfo: null }),
        })
      }

      return (
        <div className={this.props.className || 'error-boundary-fallback'}>
          <div className="error-boundary-content">
            <h3>{this.props.title || 'Something went wrong'}</h3>
            <p>{this.props.message || this.state.error.message || 'An unexpected error occurred in this area.'}</p>
            {this.props.showDetails !== false && this.state.errorInfo && (
              <details>
                <summary>Error details</summary>
                <pre>{this.state.errorInfo.componentStack}</pre>
              </details>
            )}
            <button
              type="button"
              onClick={() => this.setState({ error: null, errorInfo: null })}
            >
              Try again
            </button>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}

export default ErrorBoundary
