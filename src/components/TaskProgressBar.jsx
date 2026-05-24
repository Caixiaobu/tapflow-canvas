import { X } from 'lucide-react'

export default function TaskProgressBar({ progress, onDismiss }) {
  if (!progress) return null

  const percent = progress.total > 0
    ? Math.min(100, Math.round((progress.current / progress.total) * 100))
    : 0

  return (
    <div className="task-progress-bar">
      <div className="task-progress-inner">
        <div className="task-progress-head">
          <span className="task-progress-label">{progress.label}</span>
          <span className="task-progress-status">{progress.status}</span>
          {onDismiss && (
            <button type="button" className="task-progress-dismiss" onClick={onDismiss}>
              <X size={14} />
            </button>
          )}
        </div>
        <div className="task-progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={percent}>
          <span className="task-progress-fill" style={{ width: `${percent}%` }} />
        </div>
        <div className="task-progress-foot">
          <span>{progress.current} / {progress.total} 已完成</span>
          <span className="task-progress-pct">{percent}%</span>
        </div>
      </div>
    </div>
  )
}
