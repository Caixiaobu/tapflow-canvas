const rssTimeoutMs = 22000
const maxBodyBytes = 256 * 1024
const trendWindowDays = 30

const trendSignalTaxonomy = [
  {
    label: '有机流线与雕塑感轮廓',
    patterns: [/organic|fluid|sculptural|curved|biomorphic|自然|有机|流线|曲面|雕塑|仿生/i],
    designUse: '适合把硬朗结构转成更柔和的连续曲面、扭转线条或自然生长感轮廓。',
  },
  {
    label: '可叠戴/模块化/可组合结构',
    patterns: [/modular|stackable|stacking|interchangeable|customi[sz]able|模块|叠戴|组合|可拆|可替换|个性化/i],
    designUse: '适合做成可叠戴、可替换装饰件、系列化组合或多场景佩戴结构。',
  },
  {
    label: '自然材质与可持续叙事',
    patterns: [/sustainable|recycled|eco|natural material|bio|responsible|可持续|环保|再生|天然|低碳/i],
    designUse: '适合加入再生金属、天然纹理、低饱和材质和更克制的工艺语言。',
  },
  {
    label: '未来感金属/高反射精密工艺',
    patterns: [/chrome|metallic|silver|mirror|polished|futuristic|tech|金属|镜面|银色|未来|科技|精密/i],
    designUse: '适合强化金属高光、精密倒角、镜面反射和科技奢华感。',
  },
  {
    label: '彩色宝石/珐琅/半透明色彩',
    patterns: [/color gemstone|gemstone|enamel|translucent|crystal|colorful|宝石|彩色|珐琅|水晶|半透明|渐变/i],
    designUse: '适合把颜色做成小面积高记忆点，而不是大面积廉价上色。',
  },
  {
    label: '情绪化社媒视觉与微距细节',
    patterns: [/social|viral|tiktok|instagram|macro|close-up|detail|社媒|爆款|小红书|抖音|微距|细节|情绪/i],
    designUse: '适合强化一眼可读的局部细节、触感纹理、强记忆点和移动端近景构图。',
  },
  {
    label: 'AI 共创/参数化生成美学',
    patterns: [/AI|generative|parametric|algorithm|computational|人工智能|生成式|参数化|算法/i],
    designUse: '适合加入重复纹样、参数化波纹、渐变孔隙、非传统对称关系。',
  },
]

export async function handleDesignTrends(req, res) {
  try {
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'Method not allowed' })
      return
    }

    const body = await readJsonBody(req)
    const keywords = compactText(body.keywords || body.brief || '')
    const productDna = compactText(body.productDna || '')
    const direction = compactText(body.direction || '')
    if (!keywords && !productDna) {
      sendJson(res, 400, { error: 'keywords or productDna is required' })
      return
    }

    const queryCore = buildTrendQuery({ keywords, productDna, direction })
    const sources = await searchRecentTrendSources(queryCore)
    if (!sources.length) {
      sendJson(res, 502, {
        error: '近30天趋势检索未返回可用结果，请检查网络连接后重试',
        query: queryCore,
      })
      return
    }

    const signals = extractTrendSignals(sources)
    sendJson(res, 200, {
      query: queryCore,
      scannedAt: new Date().toISOString(),
      windowDays: trendWindowDays,
      sources: sources.slice(0, 12),
      signals,
    })
  } catch (error) {
    sendJson(res, 500, { error: error.message || 'Design trend search failed' })
  }
}

async function readJsonBody(req) {
  let size = 0
  const chunks = []

  for await (const chunk of req) {
    size += chunk.length
    if (size > maxBodyBytes) {
      throw new Error('Request body is too large')
    }
    chunks.push(chunk)
  }

  const raw = Buffer.concat(chunks).toString('utf8')
  return raw ? JSON.parse(raw) : {}
}

function buildTrendQuery({ keywords, productDna, direction }) {
  const seed = [keywords, direction, productDna]
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .slice(0, 260)
  const productWords = inferProductWords(seed)
  return [productWords, 'product design trend 2026 material form color consumer viral'].filter(Boolean).join(' ')
}

function inferProductWords(value) {
  const text = String(value || '')
  const matches = [
    ['jewelry ring necklace bracelet accessories', /(戒指|钻戒|对戒|项链|吊坠|耳环|手链|珠宝|首饰|jewelry|ring|necklace|bracelet|pendant)/i],
    ['beauty packaging fragrance skincare', /(香水|美妆|护肤|口红|包装|perfume|fragrance|beauty|skincare|cosmetic)/i],
    ['fashion bags shoes wearable accessories', /(包|鞋|服装|穿戴|配饰|fashion|bag|shoe|wearable|apparel)/i],
    ['consumer electronics wearable product', /(电子|耳机|手表|手机|设备|consumer electronics|watch|headphone|wearable|device)/i],
  ]
  const found = matches.find(([, pattern]) => pattern.test(text))
  if (found) return found[0]

  return text
    .split(/[\s,，。；;、]+/)
    .filter((part) => part.length >= 2)
    .slice(0, 8)
    .join(' ')
}

async function searchRecentTrendSources(query) {
  const encoded = encodeURIComponent(query)
  const rssUrls = [
    `https://news.google.com/rss/search?q=${encodeURIComponent(`${query} when:${trendWindowDays}d`)}&hl=zh-CN&gl=CN&ceid=CN:zh-Hans`,
    `https://news.google.com/rss/search?q=${encodeURIComponent(`${query} design trend`)}&hl=en-US&gl=US&ceid=US:en`,
  ]
  const htmlUrls = [
    `https://www.bing.com/search?q=${encoded}%20past%2030%20days&filters=ex1%3a%22ez3%22&setlang=en-US`,
    `https://www.bing.com/search?q=${encodeURIComponent(`${query} latest product design trend`)}&filters=ex1%3a%22ez3%22&setlang=en-US`,
  ]

  const settled = await Promise.allSettled([
    ...rssUrls.map((url) => fetchRssItems(url)),
    ...htmlUrls.map((url) => fetchBingSearchItems(url)),
  ])
  const cutoff = Date.now() - trendWindowDays * 24 * 60 * 60 * 1000
  const seen = new Set()
  return settled
    .flatMap((item) => (item.status === 'fulfilled' ? item.value : []))
    .filter((item) => {
      if (!item.title) return false
      const key = `${item.title}|${item.link}`.toLowerCase()
      if (seen.has(key)) return false
      seen.add(key)
      if (!item.publishedAt) return true
      return new Date(item.publishedAt).getTime() >= cutoff
    })
    .slice(0, 18)
}

async function fetchRssItems(url) {
  const text = await fetchText(url)
  return parseRssItems(text)
}

async function fetchBingSearchItems(url) {
  const html = await fetchText(url)
  return parseBingSearchItems(html)
}

async function fetchText(url) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), rssTimeoutMs)
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) TapFlowCanvas/1.0',
        Accept: 'application/rss+xml, application/xml, text/xml, text/html;q=0.8',
      },
    })
    if (!response.ok) throw new Error(`Trend source returned ${response.status}`)
    return response.text()
  } finally {
    clearTimeout(timer)
  }
}

function parseRssItems(xml) {
  return Array.from(String(xml || '').matchAll(/<item\b[\s\S]*?<\/item>/gi)).map((match) => {
    const item = match[0]
    const title = cleanXmlText(readXmlTag(item, 'title'))
    const link = cleanXmlText(readXmlTag(item, 'link'))
    const description = cleanXmlText(readXmlTag(item, 'description'))
    const pubDate = cleanXmlText(readXmlTag(item, 'pubDate'))
    return {
      title,
      link,
      snippet: description.slice(0, 260),
      publishedAt: pubDate ? new Date(pubDate).toISOString() : '',
      source: sourceFromLink(link),
    }
  })
}

function parseBingSearchItems(html) {
  return Array.from(String(html || '').matchAll(/<li class="b_algo"[\s\S]*?<\/li>/gi))
    .map((match) => {
      const block = match[0]
      const linkMatch = block.match(/<h2[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i)
      const snippetMatch = block.match(/<p[^>]*>([\s\S]*?)<\/p>/i)
      const dateMatch = block.match(/(?:\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b\.?\s+\d{1,2},\s+20\d{2})/i)
      const title = cleanXmlText(linkMatch?.[2] || '')
      const link = cleanXmlText(linkMatch?.[1] || '')
      return {
        title,
        link,
        snippet: cleanXmlText(snippetMatch?.[1] || '').slice(0, 260),
        publishedAt: dateMatch?.[0] ? new Date(dateMatch[0]).toISOString() : '',
        source: sourceFromLink(link),
      }
    })
    .filter((item) => item.title && item.link)
}

function readXmlTag(text, tag) {
  const match = String(text || '').match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'))
  return match ? match[1] : ''
}

function cleanXmlText(value) {
  return decodeXmlEntities(stripHtml(String(value || '').replace(/<!\[CDATA\[|\]\]>/g, ''))).replace(/\s+/g, ' ').trim()
}

function stripHtml(value) {
  return value.replace(/<[^>]+>/g, ' ')
}

function decodeXmlEntities(value) {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
}

function sourceFromLink(link) {
  try {
    return new URL(link).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

function extractTrendSignals(sources) {
  const corpus = sources.map((item) => `${item.title} ${item.snippet}`).join('\n')
  const matched = trendSignalTaxonomy
    .map((signal) => ({
      ...signal,
      score: signal.patterns.reduce((total, pattern) => total + (pattern.test(corpus) ? 1 : 0), 0),
      evidence: sources
        .filter((source) => signal.patterns.some((pattern) => pattern.test(`${source.title} ${source.snippet}`)))
        .slice(0, 3)
        .map((source) => source.title),
    }))
    .filter((signal) => signal.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)

  if (matched.length) {
    return matched.map(({ label, designUse, evidence }) => ({ label, designUse, evidence }))
  }

  return sources.slice(0, 5).map((source, index) => ({
    label: `趋势信号 ${index + 1}`,
    designUse: `围绕“${source.title}”提炼造型、材质、色彩或使用场景机会。`,
    evidence: [source.title],
  }))
}

function compactText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, 1200)
}

function sendJson(res, status, payload) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(payload))
}
