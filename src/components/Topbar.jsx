import {
  Copy,
  Download,
  Ellipsis,
  FileUp,
  History,
  Plus,
  RefreshCw,
  Save,
  Settings,
  Share2,
  ShoppingBag,
  Sparkles,
  Trash2,
  WandSparkles,
} from 'lucide-react'

export default function Topbar({
  projects,
  activeProjectId,
  onProjectChange,
  activeCanvasTasks,
  isWorkflowRunning,
  onRunWorkflow,
  onDesignLabOpen,
  onEcommerceOpen,
  onHistoryOpen,
  settingsManagedLoaded,
  onSettingsOpen,
  onLoadSettings,
  moreMenuOpen,
  onToggleMoreMenu,
  onCloseMoreMenu,
  onNewProject,
  onDuplicateProject,
  onSave,
  onBackupsOpen,
  onImportClick,
  onExport,
  onDiagnostic,
  onDeleteProject,
  collabStatus,
}) {
  return (
    <header className="topbar">
      <div className="topbar-left">
        <span className="brand-mark">TF</span>
        <h1>TapFlow Canvas</h1>
        {collabStatus && (
          <span className={`save-status ${collabStatus.includes('已保存') || collabStatus.includes('已恢复') || collabStatus.includes('手动保存') ? 'saved' : ''}`}>
            <span className="save-dot" />
            {collabStatus}
          </span>
        )}
      </div>
      <div className="topbar-center">
        <select
          className="project-switcher"
          value={activeProjectId}
          onChange={(event) => onProjectChange(event.target.value)}
          title="切换项目"
        >
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </select>
        {activeCanvasTasks > 0 && (
          <span className="task-badge">{activeCanvasTasks} 任务运行中</span>
        )}
      </div>
      <div className="topbar-right">
        <button
          type="button"
          className="btn-primary"
          onClick={onRunWorkflow}
          disabled={isWorkflowRunning || activeCanvasTasks > 0}
        >
          <WandSparkles size={15} />
          {isWorkflowRunning ? '执行中' : '一键执行'}
        </button>
        <button type="button" onClick={onDesignLabOpen}>
          <Sparkles size={15} />
          设计
        </button>
        <button type="button" onClick={onEcommerceOpen}>
          <ShoppingBag size={15} />
          电商
        </button>
        <button type="button" onClick={onHistoryOpen}>
          <History size={15} />
        </button>
        {settingsManagedLoaded && (
          <button type="button" onClick={() => { onSettingsOpen(); onLoadSettings() }}>
            <Settings size={15} />
          </button>
        )}
        <div className="more-menu-wrap">
          <button
            type="button"
            className={moreMenuOpen ? 'active' : ''}
            onClick={onToggleMoreMenu}
          >
            <Ellipsis size={17} />
          </button>
          {moreMenuOpen && (
            <div className="more-menu-dropdown" onMouseLeave={onCloseMoreMenu}>
              <button type="button" onClick={() => { onNewProject(); onCloseMoreMenu() }}>
                <Plus size={14} /> 新建项目
              </button>
              <button type="button" onClick={() => { onDuplicateProject(); onCloseMoreMenu() }}>
                <Copy size={14} /> 复制项目
              </button>
              <button type="button" onClick={() => { onSave(); onCloseMoreMenu() }}>
                <Save size={14} /> 保存
              </button>
              <button type="button" onClick={() => { onBackupsOpen(); onCloseMoreMenu() }}>
                <RefreshCw size={14} /> 备份
              </button>
              <button type="button" onClick={() => { onImportClick(); onCloseMoreMenu() }}>
                <FileUp size={14} /> 导入
              </button>
              <button type="button" onClick={() => { onExport(); onCloseMoreMenu() }}>
                <Download size={14} /> 导出
              </button>
              <button type="button" onClick={() => { onDiagnostic(); onCloseMoreMenu() }}>
                <Share2 size={14} /> 诊断
              </button>
              <hr />
              <button type="button" className="danger" onClick={() => { onDeleteProject(); onCloseMoreMenu() }}>
                <Trash2 size={14} /> 删除项目
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
