import { Component } from 'react'

export default class ErrorBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="empty" role="alert">
        <h1>Something went wrong</h1>
        <p>Your saved data is safe. Reload to try again.</p>
        <button className="go" onClick={() => window.location.reload()}>Reload</button>
      </main>
    )
  }
}