import './loadingState.css'
export function LoadingState({
  label,
  detail,
  compact = false,
  fullscreen = false,
}: {
  label: string
  detail?: string
  compact?: boolean
  fullscreen?: boolean
}) {
  return (
    <div
      className={`loading-state${compact ? ' compact' : ''}${fullscreen ? ' fullscreen' : ''}`}
      role="status"
      aria-live="polite"
    >
      <div className="loading-mark" aria-hidden="true">
        <img src="/favicon.svg" alt="" />
        <span />
      </div>
      <div>
        <strong>{label}</strong>
        {detail && <p>{detail}</p>}
      </div>
    </div>
  )
}
