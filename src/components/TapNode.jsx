import { useEffect, useState } from 'react'
import { Handle, Position } from '@xyflow/react'
import { Clapperboard, FileUp } from 'lucide-react'
import { imageGenerationProgressCeiling, imageGenerationProgressFloor, typeConfig } from '../constants'
import { clampProgress, getEstimatedImageProgress } from '../utils'

function getImagePreviewStyle(width, height) {
  const naturalWidth = Number(width)
  const naturalHeight = Number(height)
  if (!naturalWidth || !naturalHeight) return undefined

  const maxSide = 360
  const scale = Math.min(maxSide / naturalWidth, maxSide / naturalHeight, 1)
  return {
    '--image-preview-width': `${Math.round(naturalWidth * scale)}px`,
    '--image-preview-ratio': `${naturalWidth} / ${naturalHeight}`,
  }
}

function GenerationProgress({ progress, status, startedAt }) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 850)
    return () => window.clearInterval(timer)
  }, [])

  const estimatedProgress = getEstimatedImageProgress(startedAt, now)
  const percent = clampProgress(
    Math.max(Number(progress) || 0, estimatedProgress),
    imageGenerationProgressFloor,
    imageGenerationProgressCeiling,
  )
  const label = status || '生成中'
  const isWaitingForUpstream = percent >= 90

  return (
    <div className="generating-placeholder" aria-label={`${label} ${percent}%`}>
      <div className="node-progress-content">
        <div className="node-progress-head">
          <strong>{percent}%</strong>
          <span>{label}</span>
        </div>
        <div className="node-progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={percent}>
          <span style={{ width: `${percent}%` }} />
        </div>
        <div className="node-progress-foot">
          <span>{isWaitingForUpstream ? '等待上游返回' : '正在生成图像'}</span>
          <span>{isWaitingForUpstream ? '请求仍在执行' : '完成后自动替换'}</span>
        </div>
      </div>
    </div>
  )
}

function NodePreview({
  type,
  body,
  imageUrl,
  imageWidth,
  imageHeight,
  loading,
  generationProgress,
  generationStatus,
  generationStartedAt,
  error,
  isTextEditing,
  textEditValue,
  onTextEditChange,
  onTextEditSave,
  onTextEditCancel,
}) {
  if (loading) {
    if (type === 'image' || type === 'editor') {
      return (
        <GenerationProgress
          progress={generationProgress}
          status={generationStatus}
          startedAt={generationStartedAt}
        />
      )
    }

    return <div className="generating-placeholder">生成中...</div>
  }

  if (error) {
    return <div className="generation-error">{error}</div>
  }

  if (type === 'image' || type === 'editor') {
    if (imageUrl) {
      return (
        <div className="generated-image-frame" style={getImagePreviewStyle(imageWidth, imageHeight)}>
          <img
            className="generated-image"
            src={imageUrl}
            alt={body || 'AI generated image'}
          />
        </div>
      )
    }

    return (
      <div className="image-preview">
        <div className="preview-sun" />
        <div className="preview-grid" />
        <span>{body}</span>
      </div>
    )
  }

  if (type === 'video') {
    return (
      <div className="video-preview">
        <Clapperboard size={18} />
        <span>{body}</span>
        <div className="play-dot" />
      </div>
    )
  }

  if (type === 'audio') {
    return (
      <div className="audio-preview" aria-label={body}>
        {Array.from({ length: 22 }, (_, index) => (
          <i key={index} style={{ height: `${22 + ((index * 17) % 38)}%` }} />
        ))}
      </div>
    )
  }

  if (type === 'upload') {
    return (
      <div className="upload-preview">
        <FileUp size={20} />
        <span>{body}</span>
      </div>
    )
  }

  if (isTextEditing) {
    return (
      <textarea
        className="text-node-editor nodrag nowheel"
        value={textEditValue}
        autoFocus
        onChange={(event) => onTextEditChange?.(event.target.value)}
        onBlur={() => onTextEditSave?.()}
        onDoubleClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          event.stopPropagation()
          if (event.key === 'Escape') {
            event.preventDefault()
            onTextEditCancel?.()
          }
          if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
            event.preventDefault()
            onTextEditSave?.()
          }
        }}
      />
    )
  }

  return <p className="text-preview">{body}</p>
}

export default function TapNode({ id: nodeId, data, selected }) {
  const config = typeConfig[data.nodeType]
  const Icon = config.icon
  const canUpload = ['image', 'editor', 'upload'].includes(data.nodeType)
  const hasGeneratedImage = canUpload && Boolean(data.imageUrl) && !data.loading && !data.error
  const className = [
    'tap-node',
    selected ? 'selected' : '',
    hasGeneratedImage ? 'has-image' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={className} style={{ '--node-tone': config.tone }}>
      {selected && canUpload && (
        <button
          type="button"
          className="node-upload-button nodrag nowheel"
          onClick={(event) => {
            event.stopPropagation()
            window.dispatchEvent(new CustomEvent('tapflow-upload-image', { detail: { nodeId } }))
          }}
        >
          <FileUp size={14} />
          上传
        </button>
      )}
      <Handle type="target" position={Position.Left} className="tap-handle input" />
      <div className="node-head">
        <span className="node-icon">
          <Icon size={17} />
        </span>
        <div>
          <strong>{data.name}</strong>
          <span>{config.label}</span>
        </div>
      </div>
      <NodePreview
        type={data.nodeType}
        body={data.body}
        imageUrl={data.imageUrl}
        imageWidth={data.imageWidth}
        imageHeight={data.imageHeight}
        loading={data.loading}
        generationProgress={data.generationProgress}
        generationStatus={data.generationStatus}
        generationStartedAt={data.generationStartedAt}
        error={data.error}
        isTextEditing={data.isTextEditing}
        textEditValue={data.textEditValue}
        onTextEditChange={data.onTextEditChange}
        onTextEditSave={data.onTextEditSave}
        onTextEditCancel={data.onTextEditCancel}
      />
      <div className="node-meta">
        <span>{data.model}</span>
        <span>{data.size}</span>
      </div>
      <Handle type="source" position={Position.Right} className="tap-handle output" />
    </div>
  )
}
