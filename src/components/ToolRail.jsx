import { Focus, Maximize2, Redo2, Undo2, ZoomIn, ZoomOut } from 'lucide-react'

function ToolButton({ label, icon: Icon, onClick, disabled }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} title={label} aria-label={label}>
      <Icon size={17} />
    </button>
  )
}

export default function ToolRail({ zoomIn, zoomOut, fitView, setViewport, undo, redo, history, future }) {
  return (
    <>
      <ToolButton label="放大" onClick={() => zoomIn({ duration: 200 })} icon={ZoomIn} />
      <ToolButton label="缩小" onClick={() => zoomOut({ duration: 200 })} icon={ZoomOut} />
      <ToolButton label="居中" onClick={() => fitView({ padding: 0.2, duration: 500 })} icon={Focus} />
      <ToolButton label="重置" onClick={() => setViewport({ x: 360, y: 160, zoom: 0.92 }, { duration: 400 })} icon={Maximize2} />
      <ToolButton label="撤销" onClick={undo} icon={Undo2} disabled={!history.length} />
      <ToolButton label="重做" onClick={redo} icon={Redo2} disabled={!future.length} />
    </>
  )
}
