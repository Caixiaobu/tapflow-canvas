import { FileUp, Image, Mic2, Scissors, Type, Video } from 'lucide-react'

const minCanvasZoom = 0.12
const maxCanvasZoom = 1.8
const imageGenerationProgressFloor = 4
const imageGenerationProgressCeiling = 96
const imageBranchRetryMaxAttempts = 36

const typeConfig = {
  text: {
    label: '文本节点',
    icon: Type,
    tone: '#74d6ff',
    preview: '分镜脚本 / 提示词 / 旁白文案',
    modelGroup: 'textModels',
  },
  image: {
    label: '图片节点',
    icon: Image,
    tone: '#7af0b7',
    preview: 'AI 生成图像与视觉素材',
    modelGroup: 'imageModels',
  },
  video: {
    label: '视频节点',
    icon: Video,
    tone: '#ffb86b',
    preview: '镜头封面 / 视频生成结果',
    modelGroup: 'videoModels',
  },
  audio: {
    label: '音频节点',
    icon: Mic2,
    tone: '#d49cff',
    preview: '配音 / 配乐 / 音频波形',
    modelGroup: 'audioModels',
  },
  editor: {
    label: '图片编辑器',
    icon: Scissors,
    tone: '#ff7aa8',
    preview: '裁剪 / 抠图 / 调色 / 尺寸调整',
    modelGroup: 'imageModels',
  },
  upload: {
    label: '上传节点',
    icon: FileUp,
    tone: '#ffe16b',
    preview: '本地图片、视频、音频素材',
    modelGroup: 'assetModels',
  },
}

const creatableNodeTypes = ['text', 'image', 'editor', 'upload']
const textGenerationModel = 'gpt-5.5'
const defaultAppSettings = {
  image: {
    apiUrl: 'https://dm-fox.rjj.cc/codex/v1/images/generations',
    editApiUrl: 'https://dm-fox.rjj.cc/codex/v1/images/edits',
    model: 'gpt-image-2',
    apiKey: '',
    apiKeyPreview: '',
    hasApiKey: false,
  },
  chat: {
    baseUrl: 'https://code.newcli.com/codex/v1',
    model: textGenerationModel,
    apiKey: '',
    apiKeyPreview: '',
    hasApiKey: false,
  },
  managed: true,
  managedLoaded: false,
}

const modelOptions = {
  textModels: [textGenerationModel, 'GPT Creative', 'Claude Storyboard'],
  imageModels: ['Midjourney', 'Flux Pro', 'Stable Image', 'TapNow Vision'],
  videoModels: ['Veo', 'Kling', 'Hailuo', 'Runway'],
  audioModels: ['ElevenLabs', 'Suno', 'Tap Voice', 'Studio Ambience'],
  assetModels: ['Original Asset', 'Smart Enhance', 'Auto Tag'],
}

const imageSizeOptions = [
  { value: 'auto', label: '自适应', platform: '' },
  { value: '1536x1536', label: '1:1（方形）', platform: 'Instagram / 商品主图' },
  { value: '1536x864', label: '16:9（横版）', platform: 'YouTube 封面 / 横版海报' },
  { value: '864x1536', label: '9:16（竖版）', platform: '小红书 / 抖音 / 快手 / 视频号' },
  { value: '1536x1152', label: '4:3', platform: '淘宝主图 / 通用' },
  { value: '1152x1536', label: '3:4', platform: '天猫详情页 / 竖版海报' },
  { value: '1536x1024', label: '3:2', platform: 'Facebook 广告 / 横幅' },
  { value: '1024x1536', label: '2:3', platform: 'Pinterest / 竖版广告' },
]

const imageQualityOptions = [
  { value: 'high', label: '高质量' },
  { value: 'medium', label: '中等' },
  { value: 'low', label: '低质量' },
]

const imageTaskModeOptions = [
  { value: 'auto', label: '智能判断', hint: '自动判断文生图、参考生图或编辑任务' },
  { value: 'text_to_image', label: '文生图', hint: '无参考图时从文字直接生成新画面' },
  { value: 'commercial_poster', label: '商业海报', hint: '以产品为主体生成商业级场景海报' },
  { value: 'product_concept', label: '新品设计', hint: '学习参考产品 DNA 后生成全新产品概念' },
  { value: 'product_replace', label: '产品替换', hint: '把产品参考放入目标画面并尽量保留目标图' },
  { value: 'image_edit', label: '局部编辑', hint: '只修改目标图指定区域' },
  { value: 'style_transfer', label: '风格迁移', hint: '保持主体内容，迁移参考图风格和氛围' },
  { value: 'background_replace', label: '换背景', hint: '保留主体，替换或重建背景场景' },
]

const detailSuitePageBlueprint = [
  {
    id: 'hero',
    label: '品牌首屏',
    desc: '品牌主视觉·产品英雄位·信任感建立',
    platformLogic: '移动端第一屏必须在 0.5 秒内建立品牌认知和产品锚点',
    layout: '9:16 竖版，产品居中偏上占画面 55-65%，底部品牌色条 + 产品名区，顶部留暗角聚焦',
    focus: '产品整体正面/45° 最佳角度、品牌质感、情绪光、成熟商业摄影',
  },
  {
    id: 'selling-01',
    label: '核心卖点①',
    desc: '第一个核心卖点·功能差异化·用户利益',
    platformLogic: '为什么用户不能错过这个产品 — 用大图+短标题说服',
    layout: '9:16 竖版，左/右分区：产品使用场景占 60%，另一侧 40% 为纯色或渐变底 + 1 条粗体标题 + 1 行说明',
    focus: '产品在真实使用场景中的状态、功能可见、对比感',
  },
  {
    id: 'selling-02',
    label: '核心卖点②',
    desc: '第二个核心卖点·技术/材质/设计差异',
    platformLogic: '加深信任 — 用证据证明产品不是泛泛之辈',
    layout: '9:16 竖版，上下分区：上部产品特写占 55%，下部深色底 + 技术图标式卖点列表 + 简短说明',
    focus: '材质、结构、技术、认证、参数可视化',
  },
  {
    id: 'detail-macro',
    label: '品质特写',
    desc: '微距细节·材质质感·工艺证据',
    platformLogic: '用户开始仔细审视 — 放大到毛孔级细节证明品质',
    layout: '9:16 竖版，全幅微距摄影为主，画面右/下叠加半透明深色渐变条 + 细节标注文字（短词）',
    focus: '材质纹理、缝线/镶嵌/抛光度、表面处理、微距景深',
  },
  {
    id: 'material-evidence',
    label: '材质证据',
    desc: '原材料/成分可视化·安全证书·检测报告',
    platformLogic: '消除材质顾虑 — 安全、天然、认证',
    layout: '9:16 竖版，中央产品+原料组合静物摄影，底部卡片式认证/证书信息条',
    focus: '原料、成分、检测证书、安全标准、对比实验',
  },
  {
    id: 'spec-dimensions',
    label: '规格参数',
    desc: '尺寸/规格/颜色选项·信息图表化',
    platformLogic: '用户需要确认是否适合自己 — 尺寸对比和颜色选项一目了然',
    layout: '9:16 竖版，产品多角度 + 尺寸对比图（标注 cm/inch）+ 色板，信息图表风格',
    focus: '尺寸对比参照物、颜色选项阵列、重量/容量标注',
  },
  {
    id: 'model-wearing',
    label: '模特上身',
    desc: '真人佩戴/使用效果·穿搭参考·生活场景',
    platformLogic: '让用户想象自己拥有产品 — 真实模特、真实场景',
    layout: '9:16 竖版，模特全身/半身使用产品 + 自然生活场景，左/右下角标注模特信息（身高/尺码）',
    focus: '模特佩戴产品的真实比例、穿搭/使用方式、场景氛围',
  },
  {
    id: 'scene-lifestyle',
    label: '场景氛围',
    desc: '生活方式场景·使用情境·情感共鸣',
    platformLogic: '激发向往感 — 产品在理想生活中的位置',
    layout: '9:16 竖版，高品质生活场景全幅，产品自然融入画面，低饱和度高级色调',
    focus: '生活美学、场景叙事、情感联想、高级氛围',
  },
  {
    id: 'packaging-unbox',
    label: '包装开箱',
    desc: '包装展示·开箱体验·赠品/配件全家福',
    platformLogic: '强化获得感 — 精美的包装让用户觉得物超所值',
    layout: '9:16 竖版，包装平铺/开箱过程 2-3 步序列或主包装+配件阵列，高级静物摄影',
    focus: '包装质感、开箱仪式感、配件/赠品展示、品牌物料',
  },
  {
    id: 'guarantee-cta',
    label: '保障&行动',
    desc: '售后保障·退换政策·行动号召',
    platformLogic: '消除最后顾虑 — 信任徽章 + 明确 CTA 促成下单',
    layout: '9:16 竖版，中央产品回顾 + 底部深色区四项保障图标（正品/包邮/7天无理由/客服）+ CTA 按钮位',
    focus: '保障图标阵列、售后承诺、品牌信任状、购买按钮引导',
  },
]

const commercialStructureOptions = [
  {
    value: 'ecommerce_main',
    label: '电商主图',
    description: '干净背景、产品卖点突出，适合搜索列表和详情首图。',
  },
  {
    value: 'brand_poster',
    label: '品牌海报',
    description: '强视觉记忆点、广告构图、适合品牌主视觉。',
  },
  {
    value: 'social_ad',
    label: '社媒广告',
    description: '高点击率构图，适合小红书、抖音、信息流投放。',
  },
  {
    value: 'detail_scene',
    label: '详情页场景',
    description: '突出使用场景和材质细节，适合商品详情页。',
  },
  {
    value: 'product_mood',
    label: '产品氛围图',
    description: '强调情绪、光影、质感，适合高级展示图。',
  },
  {
    value: 'campaign_keyvisual',
    label: 'Campaign 主视觉',
    description: '完整活动视觉，适合系列广告和落地页头图。',
  },
]

const productDesignLabDirectionOptions = [
  {
    value: 'symbolic_couple_pair',
    label: '情侣寓意对戒',
    description: '生成一对有共同寓意、男女差异和可讲述关系结构的戒指。',
  },
  {
    value: 'emotional_gift_piece',
    label: '情绪价值礼赠',
    description: '强化仪式感、祝福感、纪念点和送礼场景，让产品自带故事。',
  },
  {
    value: 'signature_design_language',
    label: '品牌识别系列',
    description: '沉淀可持续扩展的标志性轮廓、纹理、符号和系列语言。',
  },
  {
    value: 'material_craft_innovation',
    label: '材质工艺创新',
    description: '围绕戒臂结构、材质拼接、镶嵌工艺和触感细节做高级迭代。',
  },
]

const designLabBriefChips = [
  {
    label: '情侣',
    text: '情侣对戒，两枚戒指要有同源不同形的关系结构，靠近时形成完整寓意，分开佩戴也各自成立。',
  },
  {
    label: '情绪价值',
    text: '需要有明确情绪价值和设计寓意，让用户一眼能理解它代表陪伴、承诺、纪念或祝福。',
  },
  {
    label: '礼赠',
    text: '适合作为纪念日、告白、订婚前礼赠或长期陪伴信物，产品要有仪式感和可讲述卖点。',
  },
  {
    label: '自然母题',
    text: '把自然元素转译成结构语言，不要贴图式装饰；需要形成戒臂曲线、宝石点位、纹理和轮廓上的设计系统。',
  },
  {
    label: '轻奢日常',
    text: '适合年轻人日常佩戴，轻奢但不浮夸，材质高级、比例舒适、细节耐看。',
  },
  {
    label: '系列化',
    text: '设计成可延展系列，主款、女戒、男戒和衍生款共享统一 DNA，同时有差异化卖点。',
  },
]

const productDesignBenchmarkCases = [
  {
    value: 'meaning_blueprint',
    label: '寓意蓝图',
    source: 'Design Language Engine',
    description: '先定义寓意、关系结构和符号母题，再生成可执行新品方案。',
  },
  {
    value: 'firefly_boards',
    label: '灵感板转译',
    source: 'Firefly Boards',
    description: '先提取样品设计元素，再转译成新品概念。',
  },
  {
    value: 'milanote_moodboard',
    label: 'Moodboard DNA',
    source: 'Milanote',
    description: '归纳产品造型、材质、配色、工艺和品牌气质，建立设计 DNA。',
  },
  {
    value: 'runway_reference',
    label: '参考学习法',
    source: 'Runway References',
    description: '把产品图作为学习样本，而不是简单复制原产品。',
  },
  {
    value: 'canva_magic',
    label: '商业落地法',
    source: 'Canva Magic Studio',
    description: '把设计方案整理成可生成、可展示、可继续迭代的商业资产。',
  },
]

const chatModelOptions = [textGenerationModel]

const legacyStorageKey = 'tapflow-workflow-classic'
const legacyGenerationHistoryKey = 'tapflow-generation-history'
const workspaceIndexKey = 'tapflow-workspace-projects'
const workspaceActiveKey = 'tapflow-workspace-active-project'
const workspaceProjectPrefix = 'tapflow-project:'
const workspaceHistoryPrefix = 'tapflow-project-history:'
const productKnowledgeKey = 'tapflow-product-knowledge-base'

const initialNodes = []
const initialEdges = []

export {
  chatModelOptions,
  commercialStructureOptions,
  creatableNodeTypes,
  defaultAppSettings,
  designLabBriefChips,
  detailSuitePageBlueprint,
  imageBranchRetryMaxAttempts,
  imageGenerationProgressCeiling,
  imageGenerationProgressFloor,
  imageQualityOptions,
  imageSizeOptions,
  imageTaskModeOptions,
  initialEdges,
  initialNodes,
  legacyGenerationHistoryKey,
  legacyStorageKey,
  maxCanvasZoom,
  minCanvasZoom,
  modelOptions,
  productDesignBenchmarkCases,
  productDesignLabDirectionOptions,
  productKnowledgeKey,
  textGenerationModel,
  typeConfig,
  workspaceActiveKey,
  workspaceHistoryPrefix,
  workspaceIndexKey,
  workspaceProjectPrefix,
}
