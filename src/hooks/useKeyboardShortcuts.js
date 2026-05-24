import { useEffect } from 'react'

/**
 * @fileoverview Keyboard shortcuts for TapFlow Canvas.
 *
 * Registers a single global keydown listener that dispatches to
 * the appropriate handler based on modifier keys and active state.
 *
 * Shortcuts are intentionally skipped when the user is typing in
 * an input, textarea, or contenteditable element.
 */

const NO_SHORTCUT_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT'])

function isEditingText() {
  const el = document.activeElement
  if (!el) return false
  if (NO_SHORTCUT_TAGS.has(el.tagName)) return true
  if (el.isContentEditable) return true
  return false
}

/**
 * @param {Object} handlers
 * @param {() => void} [handlers.deleteSelected]
 * @param {() => void} [handlers.deleteSelectedEdge]
 * @param {() => void} [handlers.undo]
 * @param {() => void} [handlers.redo]
 * @param {() => void} [handlers.duplicateSelected]
 * @param {() => void} [handlers.selectAll]
 * @param {() => void} [handlers.saveNow]
 * @param {() => void} [handlers.zoomToFit]
 * @param {() => void} [handlers.zoomToSelected]
 * @param {() => void} [handlers.runSelectedNode]
 * @param {() => void} [handlers.runWorkflow]
 * @param {(type: string) => void} [handlers.addNode]
 * @param {() => void} [handlers.openAgent]
 * @param {() => void} [handlers.escape]
 */
export default function useKeyboardShortcuts(handlers = {}) {
  useEffect(() => {
    function handleKeyDown(event) {
      // Skip shortcuts when user is typing in a text field
      if (isEditingText()) return

      const ctrl = event.ctrlKey || event.metaKey
      const shift = event.shiftKey

      // ── Delete ─────────────────────────────────────────
      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (handlers.deleteSelectedEdge && !shift) {
          handlers.deleteSelectedEdge()
          return
        }
        handlers.deleteSelected?.()
        return
      }

      // ── Undo / Redo ─────────────────────────────────────
      if (ctrl && event.key === 'z' && !shift) {
        event.preventDefault()
        handlers.undo?.()
        return
      }
      if (ctrl && (event.key === 'Z' || (event.key === 'z' && shift))) {
        event.preventDefault()
        handlers.redo?.()
        return
      }

      // ── Select All ─────────────────────────────────────
      if (ctrl && event.key === 'a') {
        event.preventDefault()
        handlers.selectAll?.()
        return
      }

      // ── Duplicate ──────────────────────────────────────
      if (ctrl && event.key === 'd') {
        event.preventDefault()
        handlers.duplicateSelected?.()
        return
      }

      // ── Save ───────────────────────────────────────────
      if (ctrl && event.key === 's') {
        event.preventDefault()
        handlers.saveNow?.()
        return
      }

      // ── Zoom ───────────────────────────────────────────
      if (ctrl && event.key === '0') {
        event.preventDefault()
        handlers.zoomToFit?.()
        return
      }
      if (ctrl && event.key === '1') {
        event.preventDefault()
        handlers.zoomToSelected?.()
        return
      }

      // ── Run ────────────────────────────────────────────
      if (ctrl && event.key === 'Enter') {
        event.preventDefault()
        if (shift) {
          handlers.runWorkflow?.()
        } else {
          handlers.runSelectedNode?.()
        }
        return
      }

      // ── Add nodes ──────────────────────────────────────
      if (!ctrl && !shift) {
        const keyMap = {
          t: 'text',
          i: 'image',
          e: 'editor',
          u: 'upload',
        }
        const nodeType = keyMap[event.key.toLowerCase()]
        if (nodeType && handlers.addNode) {
          event.preventDefault()
          handlers.addNode(nodeType)
          return
        }
      }

      // ── Agent ──────────────────────────────────────────
      if (ctrl && event.key === 'k') {
        event.preventDefault()
        handlers.openAgent?.()
        return
      }

      // ── Escape ─────────────────────────────────────────
      if (event.key === 'Escape') {
        handlers.escape?.()
        return
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [handlers])
}
