const fs = require('node:fs')
const path = require('node:path')

const bundlePath = path.join(process.cwd(), 'dist', 'assets', 'index-DQKz5Pt5.js')
const source = fs.readFileSync(bundlePath, 'utf8')
const startNeedle = ',m=Vt({productName:e,productImageUrl:Ui.url'
const endNeedle = 'na(`商业级详情页套图生成完成`)'
const start = source.indexOf(startNeedle)
const endBase = source.indexOf(endNeedle, start)

if (start < 0 || endBase < 0) {
  throw new Error('Could not find the deterministic SVG detail-suite segment in the bundle')
}

const end = endBase + endNeedle.length
const replacement = `;na(\`正在调用 gpt-5.5 输出 10 屏商业详情页图片生成提示词...\`);
let m=await fetch(\`/api/chat/completions\`,{method:\`POST\`,headers:{"Content-Type":\`application/json\`},body:JSON.stringify({model:E,temperature:.35,max_completion_tokens:4000,response_format:{type:\`json_object\`},messages:[{role:\`system\`,content:[\`你是 gpt-5.5 商业级电商详情页提示词总监，服务对象是淘宝、天猫、抖音商城移动端商详。\`,\`你只负责输出给图片生成模型执行的最终提示词，图片模型会根据上传产品参考图生成成品详情页图片。\`,\`必须根据产品视觉 DNA、类别、卖点、目标人群和页面任务，逐屏设计真实可上架的商详长图套图。\`,\`输出必须是商业设计总监水准：真实产品摄影、严格网格、成熟留白、标题区、卖点区、细节证据、参数/服务模块完整。\`,\`禁止把结果写成 SVG、HTML、前端组件、线框图、PPT 模板、贴纸海报、儿童排版、无布局产品摄影。\`,\`轻珠宝风格只能学习年轻女性轻珠宝的礼赠情绪、柔粉奶白、微距质感和成熟转化结构；不得出现范琦/FANCI 字样、logo、商标包装或复刻具体品牌页面。\`,\`返回 JSON，禁止 markdown。JSON 字段：pages。pages 必须刚好 10 条，顺序和固定页面一致。\`,\`每条 page 字段：id, label, desc, prompt。prompt 必须是完整可执行图片生成提示词，面向 gpt-image-2，能直接生成一张 9:16 商业详情页成图。\`].join(\`\\n\`)},{role:\`user\`,content:[\`产品名/文件名：\${e||\`产品\`}\`,\`用户补充：\${t||\`无\`}\`,\`产品类别：\${_n(o)||o||a?.category||\`自动识别\`}\`,\`目标风格：\${r?.label||\`商业电商详情页\`}\\n\${r?.prompt||\`\`}\`,\`上传产品视觉 DNA：\${i||a?.productDna||\`根据参考图锁定产品轮廓、材质、颜色、比例、纹理和关键识别点。\`}\`,\`商详策略：\${f}\`,\`统一商业标准：\${p}\`,\`固定页面蓝图：\${rt.map((e,t)=>\`\${t+1}.\${e.id}-\${e.label}：\${e.desc}；平台逻辑：\${e.platformLogic}；版式：\${e.layout}；重点：\${e.focus}\`).join(\`\\n\`)}\`,\`请输出 pages 数组，严格 10 条。每条 prompt 要把这一屏的布局、镜头、信息层级、产品证据和负向约束都写清楚。\`].join(\`\\n\`)}]})}),ee=await m.json().catch(()=>({}));
if(!m.ok)throw Error(ee.error||\`gpt-5.5 商详提示词规划失败\`);
let h=String(ee.content||\`\`).trim(),g=null;
try{g=JSON.parse(h)}catch{let y=h.match(/\\\`\\\`\\\`(?:json)?\\\\s*([\\\\s\\\\S]*?)\\\`\\\`\\\`/i)?.[1];try{g=y?JSON.parse(y):null}catch{}if(!g){let y=h.indexOf(\`{\`),b=h.lastIndexOf(\`}\`);if(y>=0&&b>y)try{g=JSON.parse(h.slice(y,b+1))}catch{}}}
if(!g)throw Error(\`gpt-5.5 返回的商详提示词不是可解析 JSON\`);
let _=Array.isArray(g?.pages)?g.pages:Array.isArray(g?.detailPages)?g.detailPages:Array.isArray(g)?g:[],ve=rt.map((m,ee)=>{let h=_.find(g=>{let _=Number(g?.order??g?.index??g?.page);return g?.id===m.id||g?.slot===m.id||g?.label===m.label||_===ee+1})||{},ve=[h.prompt,h.imagePrompt,h.finalPrompt,h.positivePrompt,h.generationPrompt].filter(Boolean).join(\`\\n\`).trim(),ye=dn({page:m,index:ee,total:rt.length,basePromptCtx:p,strategy:a,pageAngle:a?.pageAngles?.[m.id]||m.focus,category:o,stylePreset:r}),be=ve.length>=160?ve:ye,xe=[\`【图片生成模型执行指令】直接生成一张完成后的 9:16 竖版商业电商详情页图片，不要输出说明文字，不要 SVG，不要 HTML，不要线框图，不要前端模板。\`,\`【参考图产品锁定】必须以上传参考图中的产品为唯一商品主体，保持产品轮廓、材质、颜色、比例、纹理、宝石/金属/包装等关键识别点；不要改款、不要变形、不要新增无关商品。产品 DNA：\${a?.productDna||i||\`锁定上传参考图中的产品特征。\`}\`,\`【当前页】第 \${ee+1}/\${rt.length} 屏，\${m.label}。\${m.desc}。\${m.focus}\`,\`【平台逻辑】\${m.platformLogic}\`,\`【固定版式】\${m.layout}\`,\`【本页产品角度】\${a?.pageAngles?.[m.id]||m.focus}\`,\`【核心卖点】\${(a?.coreSellingPoints||[]).join(\`、\`)||\`材质、结构、场景、规格、保障\`}\`,be,\`【商业成熟度硬约束】必须像淘宝/天猫/抖音商城可直接上架的详情页单屏：真实商业摄影、产品主视觉明确、严格网格、统一边距、标题区/卖点区/证据区/参数或服务区完整，信息层级清楚。\`,\`【文字与模块】只使用短中文标题、短卖点词、参数占位、CTA/保障占位；字号要像移动端商详，清晰、克制、可替换，不要长段落小字，不要乱码感。\`,\`【负向】禁止儿童排版、手账贴纸、卡通图标、糖果色、随机漂浮卡片、PPT 模板、廉价促销爆炸贴、单纯白底产品图、无布局摄影图、低清晰、产品变形、范琦/FANCI 字样或真实品牌 logo。\`].join(\`\\n\`);
return{slot:m.id,label:h.label||m.label,desc:h.desc||h.description||h.focus||m.desc,prompt:xe.length>5600?\`\${xe.slice(0,5450)}\\n【收尾硬约束】直接生成完成后的 9:16 商业详情页图片；保持参考图产品一致；成熟商详排版；不要 SVG/HTML/模板/儿童贴纸/乱码/产品变形。\`:xe}});
ea([f,\`\`,\`gpt-5.5 已输出 \${ve.length} 条可执行图片生成提示词：\`,...ve.map((e,t)=>\`\${t+1}. \${e.label}：\${e.desc}\\n\${e.prompt}\`)].join(\`\\n\\n\`));
let ye=[],be=[{imageUrl:Ui.url,name:e||\`产品参考图\`}];
for(let[e,t]of ve.entries()){na(\`gpt-5.5 提示词已就绪，正在用 gpt-image-2 生成 \${e+1}/\${ve.length}：\${t.label}...\`);try{let n=await We({prompt:t.prompt,referenceImages:be,size:\`9:16\`,quality:\`high\`,taskMode:\`commercial_poster\`,n:1},{onRetry:(n,r)=>na(\`图片模型正在重试 \${t.label}（第 \${n} 次）：\${r.message||\`上游繁忙\`}\`)}),r=Ye(n);if(!r)throw Error(\`图片模型没有返回可用图片\`);Lo({type:\`image\`,title:\`商详-\${String(e+1).padStart(2,\`0\`)}-\${t.label}\`,prompt:t.prompt,imageUrl:r,model:\`gpt-image-2\`,size:\`9:16\`,taskMode:\`commercial_poster\`}),Qi(e=>[...e,{...t,imageUrl:r}])}catch(n){ye.push(\`\${t.label}：\${n.message||\`图片生成失败\`}\`)}}
na(ye.length?\`已完成 \${ve.length-ye.length}/\${ve.length} 张，失败：\${ye.join(\`；\`)}\`:\`商业级详情页套图生成完成：gpt-5.5 提示词 + gpt-image-2 出图\`)`

const patched = `${source.slice(0, start)}${replacement}${source.slice(end)}`
fs.writeFileSync(bundlePath, patched, 'utf8')
console.log(`patched ${path.relative(process.cwd(), bundlePath)}`)
