/**
 * @fileoverview User-friendly error message mappings.
 *
 * Translates upstream API errors, network issues, and common failure
 * patterns into actionable Chinese messages the user can understand.
 *
 * @module errorMessages
 */

const imageErrorMap = [
  {
    pattern: /503|502|504|bad gateway|service unavailable/i,
    message: 'AI 服务暂时繁忙，已自动加入重试队列',
    detail: '上游服务暂时过载，我们的系统会持续重试直到成功。',
  },
  {
    pattern: /429|rate limit|too many requests|请求数量过多|限流/i,
    message: '请求频率过高，正在排队等待',
    detail: 'AI 服务对请求数量有限制，请稍等片刻，重试会自动进行。',
  },
  {
    pattern: /401|403|unauthorized|invalid.*key|api key|认证失败|鉴权/i,
    message: 'API 密钥无效或已过期',
    detail: '请前往 设置 → 图片模型 更新您的 API Key。',
  },
  {
    pattern: /timeout|超时|timed out|abort/i,
    message: '生成超时，正在自动重试',
    detail: '可能是图片尺寸过大或当前排队较多，建议尝试较小的尺寸。',
  },
  {
    pattern: /no image.*returned|没有返回可用图片|没有图片输出/i,
    message: 'AI 未返回可用图片，已自动切换生成策略重试',
    detail: '我们的多通道引擎会自动尝试不同的生成路径。',
  },
  {
    pattern: /network|fetch failed|econnrefused|enotfound|dns|网络|连接失败/i,
    message: '网络连接失败',
    detail: '请检查网络连接后重试。如果问题持续，可能是代理服务未启动。',
  },
  {
    pattern: /body.*large|payload.*large|request.*large|文件.*大|图片.*大/i,
    message: '上传图片过大',
    detail: '请压缩图片后再试，建议单张不超过 10MB。',
  },
  {
    pattern: /out of memory|内存|allocation/i,
    message: '服务器内存不足',
    detail: '当前请求需要的资源超出了可用限制，请尝试更小的尺寸或减少并发数。',
  },
  {
    pattern: /model.*not found|模型.*不存在|invalid.*model/i,
    message: '所选模型暂时不可用',
    detail: '该模型可能已下线或更名，请尝试切换到其他模型。',
  },
  {
    pattern: /安全|content.*filter|policy|违规|flagged/i,
    message: '提示词包含受限内容',
    detail: '请修改提示词，避免使用可能触发内容审核的词汇。',
  },
]

const chatErrorMap = [
  {
    pattern: /503|502|504|bad gateway/i,
    message: '文本 AI 服务暂时繁忙，请稍后重试',
  },
  {
    pattern: /401|403|unauthorized|invalid.*key/i,
    message: 'Chat API 密钥无效，请前往设置更新',
  },
  {
    pattern: /timeout|超时|timed out/i,
    message: '文本生成超时，请尝试缩短提示词',
  },
  {
    pattern: /network|fetch failed|econnrefused/i,
    message: '网络连接失败，请检查网络后重试',
  },
  {
    pattern: /context.*length|token.*exceed|too long|过长/i,
    message: '提示词过长，请精简后重试（建议不超过 4000 字）',
  },
]

const generalErrorMap = [
  {
    pattern: /network|fetch failed|econnrefused|enotfound|dns/i,
    message: '网络连接异常，请检查网络后重试',
  },
  {
    pattern: /disk|quota|storage|空间|存储/i,
    message: '本地存储空间不足，请清理不必要的文件',
  },
  {
    pattern: /permission|denied|权限|拒绝/i,
    message: '权限不足，请检查文件或目录权限',
  },
]

/**
 * Translate a technical error into a user-friendly message.
 *
 * @param {Error|string} error - The raw error
 * @param {'image' | 'chat' | 'general'} [category='general'] - Error category
 * @returns {{ message: string, detail?: string } | null}
 */
export function translateError(error, category = 'general') {
  const text = String(error?.message || error || '')

  const maps = {
    image: imageErrorMap,
    chat: chatErrorMap,
    general: generalErrorMap,
  }

  const map = maps[category] || generalErrorMap

  for (const entry of map) {
    if (entry.pattern.test(text)) {
      return { message: entry.message, detail: entry.detail || '' }
    }
  }

  return null
}

/**
 * Get a user-friendly error message, falling back to a cleaned version of the raw error.
 *
 * @param {Error|string} error
 * @param {'image' | 'chat' | 'general'} [category]
 * @param {string} [fallback='操作失败']
 * @returns {string}
 */
export function friendlyError(error, category = 'general', fallback = '操作失败') {
  const translated = translateError(error, category)
  if (translated) return translated.message

  const raw = String(error?.message || error || '').trim()
  if (!raw) return fallback

  // Strip technical prefixes that confuse users
  const cleaned = raw
    .replace(/^Error:\s*/i, '')
    .replace(/^\[.*?\]\s*/, '')
    .replace(/\(status:?\s*\d+\)/gi, '')

  return cleaned.length > 100 ? `${cleaned.slice(0, 100)}...` : cleaned
}

/**
 * Get the detail/hint for a translated error, or empty string.
 *
 * @param {Error|string} error
 * @param {'image' | 'chat' | 'general'} [category]
 * @returns {string}
 */
export function errorHint(error, category = 'general') {
  const translated = translateError(error, category)
  return translated?.detail || ''
}
