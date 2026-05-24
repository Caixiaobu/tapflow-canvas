import { useState } from 'react'
import {
  Copy,
  FileUp,
  Image,
  LayoutGrid,
  ShoppingBag,
  Sparkles,
  Type,
  X,
} from 'lucide-react'

const QUICK_TEMPLATES = [
  {
    id: 'ecommerce-main',
    icon: ShoppingBag,
    label: '电商主图',
    desc: '上传产品图，自动生成白底主图和场景图',
    keywords: '生成电商主图，包括白底图、场景展示图',
  },
  {
    id: 'brand-poster',
    icon: Sparkles,
    label: '品牌海报',
    desc: '创建品牌视觉海报，突出产品卖点',
    keywords: '生成品牌海报，展示产品核心卖点和品牌质感',
  },
  {
    id: 'social-content',
    icon: Image,
    label: '社交内容',
    desc: '小红书 / 抖音风格的种草内容',
    keywords: '生成社交媒体内容，包括种草图文、使用场景',
  },
  {
    id: 'detail-suite',
    icon: LayoutGrid,
    label: '详情页套图',
    desc: '商品详情页多图套件：首屏、卖点、细节、包装',
    keywords: '生成商品详情页套图，包括首屏主视觉、卖点场景图、材质细节特写、规格参数图、模特上身图、场景氛围图、包装开箱图、保障和行动号召',
  },
  {
    id: 'product-design',
    icon: Copy,
    label: '产品设计',
    desc: '上传参考样品，AI 学习 DNA 生成新品概念',
    keywords: '学习参考产品的设计DNA，生成全新产品设计方案',
  },
]

export default function EmptyGuide({ addNodeFromEmptyGuide, addStarterTemplate }) {
  const [templateOpen, setTemplateOpen] = useState(false)

  if (templateOpen) {
    return (
      <div className="empty-canvas-guide template-picker">
        <div className="template-picker-head">
          <strong>选择模板开始</strong>
          <button
            type="button"
            className="template-picker-close"
            onClick={() => setTemplateOpen(false)}
          >
            <X size={16} />
          </button>
        </div>
        <div className="template-grid">
          {QUICK_TEMPLATES.map((template) => {
            const Icon = template.icon
            return (
              <button
                key={template.id}
                type="button"
                className="template-card"
                onClick={() => {
                  addStarterTemplate(template.keywords)
                  setTemplateOpen(false)
                }}
              >
                <span className="template-card-icon">
                  <Icon size={22} />
                </span>
                <div className="template-card-text">
                  <strong>{template.label}</strong>
                  <span>{template.desc}</span>
                </div>
              </button>
            )
          })}
        </div>
        <button
          type="button"
          className="template-back-link"
          onClick={() => setTemplateOpen(false)}
        >
          返回自由创建
        </button>
      </div>
    )
  }

  return (
    <div className="empty-canvas-guide">
      <div className="empty-guide-title">
        <strong>双击</strong>
        <span>画布自由生成</span>
        <span className="empty-guide-divider">·</span>
        <span>拖入图片开始创作</span>
      </div>
      <div className="empty-guide-actions">
        <button type="button" onClick={() => addNodeFromEmptyGuide('text', { x: -170, y: 40 })}>
          <Type size={15} />
          文本节点
        </button>
        <button type="button" onClick={() => addNodeFromEmptyGuide('image', { x: 0, y: 40 })}>
          <Image size={15} />
          图片生成
        </button>
        <button type="button" onClick={() => addNodeFromEmptyGuide('upload', { x: 170, y: 40 })}>
          <FileUp size={15} />
          上传图片
        </button>
        <button type="button" className="btn-template" onClick={() => setTemplateOpen(true)}>
          <LayoutGrid size={15} />
          从模板开始
        </button>
      </div>
      <div className="empty-guide-kb">
        <kbd>Ctrl+Z</kbd> 撤销
        <kbd>Ctrl+Shift+Z</kbd> 重做
        <kbd>Delete</kbd> 删除节点
        <kbd>Ctrl+D</kbd> 复制
        <kbd>Space</kbd> 拖动画布
        <kbd>Ctrl+Enter</kbd> 运行
        <kbd>T/I/U</kbd> 添加节点
      </div>
    </div>
  )
}
