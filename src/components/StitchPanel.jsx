import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowDown, Download, Plus, Trash2, X } from 'lucide-react'

/**
 * Lossless vertical image stitching panel.
 * Composites multiple images top-to-bottom at full resolution.
 */
export default function StitchPanel({ open, onClose }) {
  const [images, setImages] = useState([])
  const [stitching, setStitching] = useState(false)
  const [resultUrl, setResultUrl] = useState(null)
  const [resultSize, setResultSize] = useState(null)
  const [dragIdx, setDragIdx] = useState(null)
  const fileInputRef = useRef(null)
  const canvasRef = useRef(null)

  // Clean up result URL on unmount
  useEffect(() => {
    return () => { if (resultUrl) URL.revokeObjectURL(resultUrl) }
  }, [resultUrl])

  const addImages = useCallback(async (files) => {
    const newImages = []
    for (const file of files) {
      if (!file.type?.startsWith('image/')) continue
      const url = URL.createObjectURL(file)
      const dims = await new Promise((resolve) => {
        const img = new Image()
        img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight })
        img.onerror = () => resolve({ width: 0, height: 0 })
        img.src = url
      })
      if (dims.width > 0) {
        newImages.push({ id: Date.now() + Math.random(), url, file, width: dims.width, height: dims.height, name: file.name })
      }
    }
    setImages((prev) => [...prev, ...newImages])
    setResultUrl(null)
  }, [])

  const removeImage = useCallback((id) => {
    setImages((prev) => prev.filter((img) => img.id !== id))
    setResultUrl(null)
  }, [])

  const moveImage = useCallback((fromIdx, toIdx) => {
    setImages((prev) => {
      const next = [...prev]
      const [moved] = next.splice(fromIdx, 1)
      next.splice(toIdx, 0, moved)
      return next
    })
    setResultUrl(null)
  }, [])

  const stitchImages = useCallback(async () => {
    if (images.length < 2) return
    setStitching(true)

    try {
      // Load all images at full resolution
      const loaded = await Promise.all(images.map((img) => {
        return new Promise((resolve) => {
          const el = new Image()
          el.onload = () => resolve({ ...img, element: el })
          el.onerror = () => resolve(null)
          el.src = img.url
        })
      }))

      const valid = loaded.filter(Boolean)
      if (valid.length < 2) return

      // Calculate total canvas dimensions — use max width, sum heights (lossless)
      const maxWidth = Math.max(...valid.map((img) => img.width))
      const totalHeight = valid.reduce((sum, img) => sum + img.height, 0)

      // Create offscreen canvas at full resolution
      const canvas = document.createElement('canvas')
      canvas.width = maxWidth
      canvas.height = totalHeight
      const ctx = canvas.getContext('2d')

      // Fill background white (for images with transparency)
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, maxWidth, totalHeight)

      // Draw each image at full resolution, centered horizontally
      let yOffset = 0
      for (const img of valid) {
        const x = Math.round((maxWidth - img.width) / 2)
        ctx.drawImage(img.element, x, yOffset, img.width, img.height)
        yOffset += img.height
      }

      // Generate download URL
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
      const url = URL.createObjectURL(blob)
      setResultUrl(url)
      setResultSize({ width: maxWidth, height: totalHeight })

      // Keep canvas ref for potential reuse
      canvasRef.current = canvas
    } catch (e) {
      console.error('Stitch failed:', e)
    } finally {
      setStitching(false)
    }
  }, [images])

  const downloadResult = useCallback(() => {
    if (!resultUrl) return
    const a = document.createElement('a')
    a.href = resultUrl
    a.download = 'stitched-' + Date.now() + '.png'
    a.click()
  }, [resultUrl])

  if (!open) return null

  return (
    <div className="modal-shade" onMouseDown={onClose}>
      <section className="settings-modal stitch-modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="settings-modal-header">
          <div>
            <span>图片拼接</span>
            <strong>无损纵向拼接 · 原分辨率合成</strong>
          </div>
          <button type="button" onClick={onClose}><X size={16} /></button>
        </div>

        <div className="stitch-body">
          {/* Upload area */}
          <div className="stitch-upload-area">
            <div
              className="stitch-drop-zone"
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                addImages(Array.from(e.dataTransfer.files))
              }}
            >
              <Plus size={22} />
              <span>拖入图片或点击上传</span>
              <small>支持 PNG / JPG / WebP · 按上传顺序从上到下拼接</small>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => {
                if (e.target.files.length) {
                  addImages(Array.from(e.target.files))
                  e.target.value = ''
                }
              }}
            />
          </div>

          {/* Image list with drag-to-reorder */}
          {images.length > 0 && (
            <div className="stitch-image-list">
              <div className="stitch-list-header">
                <span>{images.length} 张图片</span>
                <small>拖拽排序 · 从上到下拼接</small>
              </div>
              <div className="stitch-thumbs">
                {images.map((img, idx) => (
                  <div
                    key={img.id}
                    className={'stitch-thumb-item' + (dragIdx === idx ? ' dragging' : '')}
                    draggable
                    onDragStart={() => setDragIdx(idx)}
                    onDragEnd={() => setDragIdx(null)}
                    onDragOver={(e) => {
                      e.preventDefault()
                      if (dragIdx !== null && dragIdx !== idx) {
                        moveImage(dragIdx, idx)
                        setDragIdx(idx)
                      }
                    }}
                  >
                    <span className="stitch-order">{idx + 1}</span>
                    <img src={img.url} alt={img.name} />
                    <div className="stitch-thumb-info">
                      <span className="stitch-thumb-name">{img.name}</span>
                      <span className="stitch-thumb-dims">{img.width}×{img.height}</span>
                    </div>
                    <button type="button" className="stitch-remove-btn" onClick={() => removeImage(img.id)}>
                      <Trash2 size={12} />
                    </button>
                    {idx < images.length - 1 && <div className="stitch-arrow"><ArrowDown size={10} /></div>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Actions */}
          {images.length >= 2 && (
            <div className="stitch-actions">
              <button
                type="button"
                className="stitch-btn primary"
                disabled={stitching}
                onClick={stitchImages}
              >
                {stitching ? '拼接中...' : '开始拼接'}
              </button>
              <button
                type="button"
                className="stitch-btn"
                onClick={() => { setImages([]); setResultUrl(null) }}
              >
                清空列表
              </button>
            </div>
          )}

          {/* Result preview */}
          {resultUrl && resultSize && (
            <div className="stitch-result">
              <div className="stitch-result-header">
                <strong>拼接结果</strong>
                <span>{resultSize.width} × {resultSize.height} px</span>
                <button type="button" className="stitch-btn primary" onClick={downloadResult}>
                  <Download size={14} /> 下载 PNG
                </button>
              </div>
              <div className="stitch-result-preview">
                <img src={resultUrl} alt="拼接结果" />
              </div>
            </div>
          )}

          {/* Hint when too few images */}
          {images.length === 1 && (
            <p className="stitch-hint">至少需要 2 张图片才能拼接 · 继续添加图片</p>
          )}
        </div>
      </section>
    </div>
  )
}
