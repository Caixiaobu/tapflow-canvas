/**
 * Reference Design Knowledge Base
 *
 * Features:
 * 1. Save reference analysis as "knowledge cards" with tags and previews
 * 2. Auto-match product DNA to most relevant cards
 * 3. Compare 2-3 cards side by side
 * 4. Merge common patterns from multiple cards
 * 5. Star rating feedback loop
 * 6. Industry benchmarks per category
 */

const KB_KEY = 'tapflow-ref-kb'

// ── Core CRUD ──────────────────────────────────────────────────

export function loadKnowledgeBase() {
  try {
    const raw = localStorage.getItem(KB_KEY)
    return raw ? JSON.parse(raw) : []
  } catch { return [] }
}

export function saveKnowledgeCard({ name, analysis, referenceImages, tags }) {
  const kb = loadKnowledgeBase()
  const card = {
    id: 'ref-kb-' + Date.now(),
    name: name || '未命名参考',
    savedAt: Date.now(),
    thumbnailUrl: referenceImages?.[0]?.url || '',
    analysis: analysis || {},
    tags: tags || [],
    category: analysis?.category || inferCategory(analysis),
    useCount: 0,
    rating: 0,
  }
  kb.unshift(card)
  if (kb.length > 50) kb.length = 50
  localStorage.setItem(KB_KEY, JSON.stringify(kb))
  return card
}

export function deleteKnowledgeCard(id) {
  const kb = loadKnowledgeBase().filter(c => c.id !== id)
  localStorage.setItem(KB_KEY, JSON.stringify(kb))
}

export function updateCardRating(id, rating) {
  const kb = loadKnowledgeBase()
  const card = kb.find(c => c.id === id)
  if (card) { card.rating = rating; localStorage.setItem(KB_KEY, JSON.stringify(kb)) }
}

export function recordCardUsage(id) {
  const kb = loadKnowledgeBase()
  const card = kb.find(c => c.id === id)
  if (card) { card.useCount = (card.useCount || 0) + 1; localStorage.setItem(KB_KEY, JSON.stringify(kb)) }
}

// ── Tag generation ─────────────────────────────────────────────

export function generateTagsFromAnalysis(analysis) {
  const tags = []
  const text = [
    analysis?.overallStyle || '',
    analysis?.colorSystem || '',
    analysis?.typographyPattern || '',
    analysis?.replicationGuide || '',
  ].join(' ')

  const rules = [
    { tag: '珠宝', pattern: /珠宝|戒指|项链|手镯|耳环|首饰/i },
    { tag: '轻奢', pattern: /轻奢|高级|奢华|精致/i },
    { tag: '极简', pattern: /极简|简约|简洁|克制/i },
    { tag: '科技', pattern: /科技|数码|电子|智能/i },
    { tag: '美妆', pattern: /美妆|护肤|彩妆|化妆/i },
    { tag: '服装', pattern: /服装|服饰|穿搭|时尚/i },
    { tag: '家居', pattern: /家居|家具|装饰|生活/i },
    { tag: '深色背景', pattern: /深色|黑色|暗色|深灰/i },
    { tag: '浅色背景', pattern: /浅色|白色|明亮|清新/i },
    { tag: '暖色调', pattern: /暖色|温暖|金色|米色/i },
    { tag: '冷色调', pattern: /冷色|冷调|银白|蓝/i },
    { tag: '浪漫', pattern: /浪漫|温柔|柔和|甜美/i },
    { tag: '时尚', pattern: /时尚|潮流|前卫|街头/i },
    { tag: '商务', pattern: /商务|专业|稳重|大气/i },
    { tag: '自然', pattern: /自然|户外|清新|田园/i },
  ]

  for (const rule of rules) {
    if (rule.pattern.test(text)) tags.push(rule.tag)
  }
  return [...new Set(tags)].slice(0, 8)
}

function inferCategory(analysis) {
  const text = [
    analysis?.overallStyle || '',
    analysis?.replicationGuide || '',
  ].join(' ')
  if (/珠宝|戒指|项链|首饰/i.test(text)) return 'jewelry'
  if (/数码|电子|科技/i.test(text)) return 'electronics'
  if (/服装|穿搭|时尚/i.test(text)) return 'fashion'
  if (/美妆|护肤/i.test(text)) return 'beauty'
  if (/家居|家具/i.test(text)) return 'home'
  return 'general'
}

// ── Auto-match ─────────────────────────────────────────────────

/**
 * Score each knowledge card against product DNA and user brief.
 * Returns cards sorted by relevance (best match first).
 */
export function matchKnowledgeCards({ productDNA, userBrief, limit = 3 }) {
  const kb = loadKnowledgeBase()
  if (!kb.length) return []

  const query = [
    productDNA?.material || '',
    productDNA?.color || '',
    productDNA?.style || '',
    productDNA?.shape || '',
    productDNA?.keyFeatures || '',
    productDNA?.category || '',
    userBrief || '',
  ].join(' ').toLowerCase()

  const scored = kb.map(card => {
    let score = (card.rating || 0) * 3 + (card.useCount || 0) * 2
    const cardText = [
      card.analysis?.overallStyle || '',
      card.analysis?.colorSystem || '',
      card.analysis?.replicationGuide || '',
      card.tags?.join(' ') || '',
      card.category || '',
      card.name || '',
    ].join(' ').toLowerCase()

    // Tag overlap scoring
    const queryWords = new Set(query.split(/\s+/).filter(w => w.length > 1))
    const cardWords = cardText.split(/\s+/)
    let overlap = 0
    for (const w of cardWords) {
      if (queryWords.has(w)) overlap++
    }
    score += overlap * 4

    // Category bonus
    if (card.category && productDNA?.category === card.category) score += 10

    // Rating boost
    if (card.rating >= 4) score *= 1.2

    return { card, score }
  })

  return scored.sort((a, b) => b.score - a.score).slice(0, limit).map(s => s.card)
}

// ── Comparison ─────────────────────────────────────────────────

export function compareCards(cards) {
  if (cards.length < 2) return null

  const dims = ['overallStyle', 'colorSystem', 'spacingSystem', 'typographyPattern', 'decorationPattern', 'replicationGuide']
  const comparison = {}

  for (const dim of dims) {
    comparison[dim] = cards.map(c => ({
      name: c.name,
      value: c.analysis?.[dim] || '',
    }))
  }

  return comparison
}

// ── Merge ──────────────────────────────────────────────────────

/**
 * Extract common patterns from multiple highly-rated cards.
 */
export function mergeKnowledgeCards(cards) {
  if (cards.length < 2) return null

  const takeawayAll = cards.flatMap(c => c.analysis?.keyTakeaways || [])
  const freq = {}
  for (const t of takeawayAll) {
    const key = t.slice(0, 40)
    freq[key] = (freq[key] || 0) + 1
  }

  // Patterns that appear in 50%+ of cards are "verified"
  const threshold = Math.ceil(cards.length * 0.5)
  const verifiedPatterns = Object.entries(freq)
    .filter(([, count]) => count >= threshold)
    .map(([key]) => key)

  return {
    verifiedPatterns,
    cardCount: cards.length,
    avgRating: Math.round(cards.reduce((s, c) => s + (c.rating || 0), 0) / cards.length),
    commonTags: [...new Set(cards.flatMap(c => c.tags || []))],
    mergedStyle: cards.map(c => c.analysis?.overallStyle).filter(Boolean).join(' | '),
    mergedColor: cards.map(c => c.analysis?.colorSystem).filter(Boolean).join(' | '),
  }
}

// ── Benchmarks ─────────────────────────────────────────────────

export function getIndustryBenchmarks(category) {
  const kb = loadKnowledgeBase().filter(c => c.rating >= 3)
  if (!kb.length) return null

  const relevant = category ? kb.filter(c => c.category === category) : kb
  const pool = relevant.length >= 2 ? relevant : kb

  const extractTheme = (field) => {
    const values = pool.map(c => c.analysis?.[field]).filter(Boolean)
    if (!values.length) return '暂无数据'
    // Find most common phrase
    const phrases = values.flatMap(v => v.split(/[，,、；;。.\s]+/).filter(p => p.length > 2))
    const freq = {}
    for (const p of phrases) { freq[p] = (freq[p] || 0) + 1 }
    return Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 3).map(e => e[0]).join('、')
  }

  return {
    poolSize: pool.length,
    avgRating: Math.round(pool.reduce((s, c) => s + (c.rating || 0), 0) / pool.length),
    commonStyle: extractTheme('overallStyle'),
    commonColor: extractTheme('colorSystem'),
    commonSpacing: extractTheme('spacingSystem'),
    commonTakeaways: pool.flatMap(c => c.analysis?.keyTakeaways || []).slice(0, 5),
    topTags: Object.entries(
      pool.flatMap(c => c.tags || []).reduce((acc, t) => { acc[t] = (acc[t] || 0) + 1; return acc }, {})
    ).sort((a, b) => b[1] - a[1]).slice(0, 6).map(e => e[0]),
  }
}
