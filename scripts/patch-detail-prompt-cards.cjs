const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const jsPath = path.join(root, 'dist/assets/index-DQKz5Pt5.js');
const cssPath = path.join(root, 'dist/assets/index-hQG-oIdj.css');

function fail(message) {
  console.error(message);
  process.exit(1);
}

function replaceOnce(source, from, to, label) {
  const count = source.split(from).length - 1;
  if (count !== 1) {
    fail(`${label}: expected 1 match, found ${count}`);
  }
  return source.replace(from, to);
}

if (!fs.existsSync(jsPath)) fail(`Missing bundle: ${jsPath}`);
if (!fs.existsSync(cssPath)) fail(`Missing stylesheet: ${cssPath}`);

if (!fs.existsSync(`${jsPath}.before-prompt-cards.bak`)) {
  fs.copyFileSync(jsPath, `${jsPath}.before-prompt-cards.bak`);
}
if (!fs.existsSync(`${cssPath}.before-prompt-cards.bak`)) {
  fs.copyFileSync(cssPath, `${cssPath}.before-prompt-cards.bak`);
}

let js = fs.readFileSync(jsPath, 'utf8');

if (!js.includes('detail-suite-prompt-card')) {
  js = replaceOnce(
    js,
    'ea([f,``,`gpt-5.5 已输出 ${ve.length} 条可执行图片生成提示词：`,...ve.map((e,t)=>`${t+1}. ${e.label}：${e.desc}\\n${e.prompt}`)].join(`\\n\\n`));\nlet ye=[],be=[{imageUrl:Ui.url,name:e||`产品参考图`}];',
    'ea([f,``,`gpt-5.5 已输出 ${ve.length} 条可执行图片生成提示词：`,...ve.map((e,t)=>`${t+1}. ${e.label}：${e.desc}\\n${e.prompt}`)].join(`\\n\\n`));\nQi(ve.map(e=>({...e,imageUrl:``,pending:!0})));\nna(`gpt-5.5 已把 ${ve.length} 个版位提示词写入对应详情页卡片，开始调用 gpt-image-2 逐张替换成图...`);\nlet ye=[],be=[{imageUrl:Ui.url,name:e||`产品参考图`}];',
    'insert slot prompt placeholders'
  );

  js = replaceOnce(
    js,
    'Lo({type:`image`,title:`商详-${String(e+1).padStart(2,`0`)}-${t.label}`,prompt:t.prompt,imageUrl:r,model:`gpt-image-2`,size:`9:16`,taskMode:`commercial_poster`}),Qi(e=>[...e,{...t,imageUrl:r}])',
    'Lo({type:`image`,title:`商详-${String(e+1).padStart(2,`0`)}-${t.label}`,prompt:t.prompt,imageUrl:r,model:`gpt-image-2`,size:`9:16`,taskMode:`commercial_poster`}),Qi(e=>e.map(e=>e.slot===t.slot?{...t,imageUrl:r,pending:!1}:e))',
    'replace append with slot image replacement'
  );

  js = replaceOnce(
    js,
    'catch(n){ye.push(`${t.label}：${n.message||`图片生成失败`}`)}',
    'catch(n){ye.push(`${t.label}：${n.message||`图片生成失败`}`),Qi(e=>e.map(e=>e.slot===t.slot?{...e,error:n.message||`图片生成失败`,pending:!1}:e))}',
    'keep failed prompt in its slot'
  );

  js = replaceOnce(
    js,
    '(0,S.jsxs)(`span`,{children:[Zi.length,`/`,rt.length]})',
    '(0,S.jsxs)(`span`,{children:[Zi.filter(e=>e.imageUrl).length,`/`,rt.length]})',
    'show generated image progress'
  );

  js = replaceOnce(
    js,
    't?(0,S.jsxs)(`div`,{className:`detail-suite-page-result`,children:[(0,S.jsx)(`img`,{src:t.imageUrl,alt:e.label,onDoubleClick:()=>L({url:t.imageUrl,name:e.label})}),(0,S.jsxs)(`button`,{type:`button`,className:`ecommerce-add-canvas-btn`,onClick:()=>{$(),D(n=>[...n,A(`image`,{x:Math.random()*300+100,y:Math.random()*200+100},e.label,{body:e.desc,imageUrl:t.imageUrl,controlPrompt:t.prompt})])},children:[(0,S.jsx)(Pe,{size:12}),`放入画布`]})]}):(0,S.jsx)(`div`,{className:`detail-suite-page-placeholder`,children:ra?(0,S.jsxs)(S.Fragment,{children:[(0,S.jsx)(`span`,{className:`generating-dot`}),`生成设计中...`]}):`等待生成`})',
    't?(t.imageUrl?(0,S.jsxs)(`div`,{className:`detail-suite-page-result`,children:[(0,S.jsx)(`img`,{src:t.imageUrl,alt:e.label,onDoubleClick:()=>L({url:t.imageUrl,name:e.label})}),(0,S.jsxs)(`button`,{type:`button`,className:`ecommerce-add-canvas-btn`,onClick:()=>{$(),D(n=>[...n,A(`image`,{x:Math.random()*300+100,y:Math.random()*200+100},e.label,{body:e.desc,imageUrl:t.imageUrl,controlPrompt:t.prompt})])},children:[(0,S.jsx)(Pe,{size:12}),`放入画布`]})]}):(0,S.jsxs)(`div`,{className:`detail-suite-prompt-card`,children:[(0,S.jsx)(`strong`,{children:t.error?`图片生成失败，保留本版提示词`:`gpt-5.5 已写入本版提示词，正在出图...`}),(0,S.jsx)(`pre`,{children:t.error?`${t.error}\\n\\n${t.prompt||``}`:t.prompt||`等待 gpt-5.5 写入提示词`})]})):(0,S.jsx)(`div`,{className:`detail-suite-page-placeholder`,children:ra?(0,S.jsxs)(S.Fragment,{children:[(0,S.jsx)(`span`,{className:`generating-dot`}),`生成设计中...`]}):`等待生成`})',
    'render prompt card before generated image'
  );

  fs.writeFileSync(jsPath, js, 'utf8');
} else {
  console.log('JS bundle already contains detail-suite prompt cards; skipping JS patch.');
}

let css = fs.readFileSync(cssPath, 'utf8');
if (!css.includes('.detail-suite-prompt-card')) {
  css += '.detail-suite-prompt-card{border:1px solid #78c7ff38;border-radius:var(--tf-radius-sm);background:#78c7ff0d;display:grid;gap:8px;padding:10px;min-height:140px}.detail-suite-prompt-card strong{color:var(--tf-accent-cyan);font-size:12px}.detail-suite-prompt-card pre{white-space:pre-wrap;max-height:260px;overflow:auto;margin:0;color:var(--tf-text-muted);font:inherit;font-size:11px;line-height:1.48}';
  fs.writeFileSync(cssPath, css, 'utf8');
} else {
  console.log('Stylesheet already contains detail-suite prompt card styles; skipping CSS patch.');
}

console.log('Patched detail suite: per-slot gpt-5.5 prompts render first, then gpt-image-2 replaces each slot with its generated image.');
