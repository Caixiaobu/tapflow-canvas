import { BaseEdge, getBezierPath } from '@xyflow/react'

export default function TapEdge(props) {
  const [edgePath] = getBezierPath(props)
  const className = [
    'tap-edge',
    props.data?.active ? 'active' : '',
    props.selected ? 'selected' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <>
      <defs>
        <linearGradient id="flow-line" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#80e7ff" />
          <stop offset="55%" stopColor="#b9a2ff" />
          <stop offset="100%" stopColor="#ffcc70" />
        </linearGradient>
      </defs>
      <BaseEdge
        path={edgePath}
        markerEnd={props.markerEnd}
        className={className}
      />
    </>
  )
}
