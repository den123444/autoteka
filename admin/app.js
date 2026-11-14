const byId=id=>document.getElementById(id);
const form=byId('save');
const slug=byId('slug');
let selected=null;
let originalHtml='';
let draftHtml='';
let importPreviewUrl='';
const visualFrame=byId('visual-frame');
const visualDialog=byId('visual-dialog');
let visualOpening=0;
const previewAssets=new Map();
async function assetFiles(){
  const allowed=/^assets\/(?:[a-z0-9_-]+\/)*[a-z0-9_.-]+\.(?:jpe?g|png|webp|gif|avif|ico|svg|css|js|woff2?)$/i;
  const entries=[];
  const seen=new Set();
  for(const file of byId('assets').files){
    const parts=file.webkitRelativePath.split('/').slice(1);
    if(!parts.length||parts.some(part=>!part||part==='.'||part==='..'))continue;
    const relative=parts.join('/');
    let path='assets/'+parts.map((part,i)=>part.replace(i===parts.length-1?/[^a-z0-9_.-]/gi:/[^a-z0-9_-]/gi,'_')).join('/');
    if(!allowed.test(path)){
      const bytes=new Uint8Array(await file.slice(0,3).arrayBuffer());
      if(bytes[0]!==255||bytes[1]!==216||bytes[2]!==255)continue;
      path+='.jpg';
    }
    if(!allowed.test(path))continue;
    if(seen.has(path))throw new Error('Совпадают имена файлов: '+path);
    seen.add(path);
    entries.push({file,path,relative});
  }
  if(byId('assets').files.length&&!entries.length)throw new Error('В выбранной папке нет поддерживаемых ресурсов отчёта.');
  return entries;
}

function importedGallery() {
  const data = JSON.parse(document.getElementById('offline-report-data').textContent);
  const colors = {ok:'#00a85a', warning:'#f79900', serious:'#ff4053', unknown:'#858585'};
  const cardTitle = document.querySelector('[data-marker="recommendation-card(title)"]');
  const recommendation = data.recommendation;
  if (cardTitle && recommendation) {
    const description = document.querySelector('[data-marker="recommendation-card(description)"] p');
    const reasons = [...document.querySelectorAll('[data-marker="recommendation-card(card-conclusion-reason-text-marker)"]')];
    const badge = cardTitle.nextElementSibling;
    if (data.editorSections?.recommendation) {
      cardTitle.textContent = recommendation.title;
      if (description) description.textContent = recommendation.description;
      if (badge) {
        badge.textContent = recommendation.conclusion.text;
        badge.style.backgroundColor = colors[recommendation.conclusion.status];
      }
      reasons.forEach((node, index) => {
        const item = recommendation.conclusionReasons[index];
        const row = node.closest('li') || node;
        if (!item) row.hidden = true;
        else {
          node.textContent = item.text;
          row.style.setProperty('--import-reason-color', colors[item.status] || '#858585');
          row.dataset.importRecommendationReason = '';
        }
      });
    }
    const trigger = document.querySelector('[data-marker="recommendation-card(details-popup-open-btn-marker)"]');
    trigger?.addEventListener('click', () => {
      const dialog = document.createElement('dialog');
      dialog.dataset.offlineUi = '';
      dialog.className = 'import-recommendation';
      const title = document.createElement('h2');
      title.textContent = recommendation.title;
      const close = document.createElement('button');
      close.textContent = 'Закрыть';
      close.onclick = () => dialog.close();
      const status = document.createElement('strong');
      status.textContent = recommendation.conclusion.text;
      status.style.color = colors[recommendation.conclusion.status];
      const body = document.createElement('p');
      body.textContent = recommendation.description;
      const list = document.createElement('ul');
      for (const reason of recommendation.conclusionReasons) {
        const item = document.createElement('li');
        item.textContent = reason.text;
        list.append(item);
      }
      dialog.append(close, title, status, body, list);
      document.body.append(dialog);
      dialog.addEventListener('close', () => dialog.remove(), {once:true});
      dialog.showModal();
    });
  }
  const search = document.querySelector('[data-marker="search-form"]');
  if (search) {
    search.addEventListener('submit', event => {
      event.preventDefault();
      const identifier = new FormData(search).get('identifier')?.trim();
      if (!identifier) return;
      const target = new URL('../', location.href === 'about:srcdoc' ? document.baseURI : location.href);
      target.searchParams.set('q', identifier);
      location.assign(target);
    });
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.textContent = 'Поиск';
    toggle.className = 'import-search-toggle';
    toggle.setAttribute('aria-expanded', 'false');
    toggle.dataset.offlineUi = '';
    const header = search.closest('header') || search.parentElement;
    header.prepend(toggle);
    toggle.onclick = () => {
      const open = header.toggleAttribute('data-import-search-open');
      toggle.setAttribute('aria-expanded', String(open));
      if (open) search.querySelector('input')?.focus();
    };
  }
  const chart = document.querySelector('[data-marker="report/block-mileageChart"] svg.recharts-surface');
  if (chart) {
    const dots = [...chart.querySelectorAll('.recharts-line-dots > [tabindex]')];
    const ownerCards = [...document.querySelectorAll('#ownersHistory [data-marker="report/ownersHistory-card"]')];
    for (const dot of dots) {
      const showPoint = () => {
        if (document.body.dataset.editorMode === 'edit') return;
        const label = dot.matches('g') ? dot.querySelector('text')?.textContent.trim() : '';
        const card = ownerCards[Number(label) - 1];
        const dialog = document.createElement('dialog');
        dialog.className = 'import-recommendation import-point';
        dialog.dataset.offlineUi = '';
        const close = document.createElement('button');
        close.textContent = 'Закрыть';
        close.onclick = () => dialog.close();
        const title = document.createElement('h2');
        title.textContent = label === 'Нет' ? 'Нет данных о владельце' : label ? label + '-й владелец' : 'Запись пробега';
        dialog.append(close, title);
        if (card) {
          const details = document.createElement('p');
          details.textContent = card.innerText;
          dialog.append(details);
        }
        document.body.append(dialog);
        dialog.addEventListener('close', () => dialog.remove(), {once:true});
        dialog.showModal();
      };
      dot.addEventListener('click', showPoint);
      dot.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          showPoint();
        }
      });
    }
  }
  const host = document.querySelector('[class*="desktop-gallery-previews-container"]');
  if (!host) return;
  const photos = data.photoPaths;
  const create = (tag, text, parent) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    parent.append(node);
    return node;
  };
  const image = (index, parent) => {
    const node = create('img', '', parent);
    node.src = photos[index].src;
    node.alt = photos[index].description || 'Фото ' + (index + 1);
    return node;
  };
  const button = (text, parent, action) => {
    const node = create('button', text, parent);
    node.type = 'button';
    node.onclick = action;
    return node;
  };
  const gallery = create('dialog', '', document.body);
  gallery.dataset.offlineUi = '';
  gallery.className = 'import-gallery';
  let active = 0;
  let touchStart;
  function show(index) {
    active = (index + photos.length) % photos.length;
    gallery.classList.add('import-photo');
    gallery.replaceChildren();
    const bar = create('header', '', gallery);
    button('Все фото', bar, showGrid);
    create('span', (active + 1) + '/' + photos.length, bar);
    button('Закрыть', bar, () => gallery.close());
    const stage = create('section', '', gallery);
    stage.className = 'import-stage';
    button('‹', stage, () => show(active - 1)).ariaLabel = 'Предыдущее фото';
    image(active, stage);
    button('›', stage, () => show(active + 1)).ariaLabel = 'Следующее фото';
    if (!gallery.open) gallery.showModal();
  }
  function showGrid() {
    gallery.classList.remove('import-photo');
    gallery.replaceChildren();
    const bar = create('header', '', gallery);
    create('span', 'Все фото', bar);
    button('Закрыть', bar, () => gallery.close());
    const grid = create('section', '', gallery);
    grid.className = 'import-grid';
    photos.forEach((_, index) => {
      const tile = button('', grid, () => show(index));
      image(index, tile).loading = 'lazy';
    });
    if (!gallery.open) gallery.showModal();
  }
  gallery.addEventListener('keydown', event => {
    if (!gallery.classList.contains('import-photo')) return;
    if (event.key === 'ArrowLeft') show(active - 1);
    if (event.key === 'ArrowRight') show(active + 1);
  });
  gallery.addEventListener('touchstart', event => {
    const touch = event.touches[0];
    touchStart = event.target.closest('.import-stage') && event.touches.length === 1 ? touch : null;
  }, {passive:true});
  gallery.addEventListener('touchend', event => {
    if (!touchStart) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - touchStart.clientX;
    const dy = touch.clientY - touchStart.clientY;
    touchStart = null;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.4) show(active + (dx < 0 ? 1 : -1));
  }, {passive:true});
  gallery.addEventListener('touchcancel', () => { touchStart = null; });
  const generated = create('div', '', host);
  generated.className = 'import-gallery-cover';
  generated.dataset.offlineUi = '';
  if (!photos.length) {
    create('p', 'Фотографий нет', generated);
    return;
  }
  const cover = button('', generated, () => show(0));
  image(0, cover);
  const strip = create('div', '', generated);
  photos.slice(1, 6).forEach((_, index) => image(index + 1, button('', strip, () => show(index + 1))));
  button('Все фото (' + photos.length + ')', generated, showGrid);
}
async function convertImportedReport(doc) {
  const host = doc.querySelector('[class*="desktop-gallery-previews-container"]');
  const candidates = host ? [...host.querySelectorAll('img[src]')] : [];
  candidates.sort((a,b)=>Number(b.className.includes('main-image'))-Number(a.className.includes('main-image')));
  const photoPaths = [...new Set(candidates.map(node=>node.getAttribute('src')).filter(Boolean))]
    .map(src=>({src,description:''}));
  doc.documentElement.dataset.importedReport = '';
  const json = doc.createElement('script');
  json.id = 'offline-report-data';
  json.type = 'application/json';
  const title = doc.querySelector('[data-marker="recommendation-card(title)"]');
  const readStatus = node => {
    const sample = [node, ...node?.querySelectorAll('[class*="status-"],[style*="background"]') || []]
      .map(item => (item?.className || '') + ' ' + (item?.getAttribute('style') || '')).join(' ');
    if (/serious|255,\s*(?:63|64)/i.test(sample)) return 'serious';
    if (/warning|247,\s*153|255,\s*(?:153|160)/i.test(sample)) return 'warning';
    if (/status-ok|0,\s*(?:168|192|204|205)/i.test(sample)) return 'ok';
    return 'unknown';
  };
  const badge = title?.nextElementSibling;
  const recommendation = title ? {
    title:title.textContent.trim(),
    description:doc.querySelector('[data-marker="recommendation-card(description)"]')?.textContent.trim() || '',
    conclusion:{text:badge?.textContent.trim() || '',status:readStatus(badge)},
    conclusionReasons:[...doc.querySelectorAll('[data-marker="recommendation-card(card-conclusion-reason-text-marker)"]')].map(node=>({
      text:node.textContent.trim(),status:readStatus(node.closest('li') || node)
    }))
  } : null;
  json.textContent = JSON.stringify({photoPaths,photoDates:[],recommendation}).replace(/</g,'\u003c');
  doc.body.append(json);
  const runtime = doc.createElement('script');
  runtime.dataset.editorRuntimeVersion = '1';
  runtime.textContent = '(' + importedGallery.toString() + ')();';
  doc.body.append(runtime);
  const hash = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(runtime.textContent));
  const style = doc.createElement('style');
  style.textContent = `
    .import-search-toggle{display:none}
    .import-recommendation{border:0;border-radius:20px;padding:24px;max-width:min(740px,calc(100% - 24px));box-sizing:border-box}
    .import-recommendation::backdrop{background:#0006}
    .import-recommendation>button{float:right}
    [data-import-recommendation-reason] [class*="status-"]{background:var(--import-reason-color)}
    [data-imported-report] svg.recharts-surface{max-width:100%;height:auto!important}
    .import-point p{white-space:pre-line}
    @media(max-width:767px){
      .import-point{inset:auto 0 0;margin:0;width:100%;max-width:none;border-radius:20px 20px 0 0}
      .import-search-toggle{display:block;margin:8px 12px 8px auto;border:0;background:#eee;border-radius:8px;padding:8px 12px}
      [data-marker="search-form"]{display:none!important}
      [data-import-search-open] [data-marker="search-form"]{display:flex!important;max-width:100%}
      [data-import-search-open] :has(> [data-marker="search-form"]){display:block!important;max-width:100%}
      [data-import-search-open] [data-marker="search-form"] input{min-width:0;width:100%}
    }
    @media(min-width:768px){
      .import-gallery-cover{grid-template-columns:minmax(70px,16%) minmax(0,1fr);position:relative}
      .import-gallery-cover>button:first-child{grid-column:2;grid-row:1}
      .import-gallery-cover>div{grid-column:1;grid-row:1;flex-direction:column}
      .import-gallery-cover>div img{height:88px}
      .import-gallery-cover>button:last-child{position:absolute;right:12px;bottom:12px}
      .import-gallery-cover>button:first-child img{height:480px}
    }
    .import-gallery-cover{display:grid!important;gap:8px;min-width:0;width:100%;max-width:100%}
    [data-imported-report] [class*="desktop-gallery-previews-container"]{display:block!important}
    [data-imported-report] [class*="desktop-gallery-previews-container"]>[class*="desktop-gallery-previews-"]{display:none!important}
    .import-gallery-cover button,.import-grid button,.import-stage button{cursor:pointer;border:0;padding:0;background:transparent}
    .import-gallery-cover img{display:block;width:100%;max-height:480px;object-fit:cover;border-radius:12px}
    .import-gallery-cover>div{display:flex;gap:8px;overflow:auto}
    .import-gallery-cover>div button{flex:0 0 78px}
    .import-gallery-cover>div img{height:60px}
    .import-gallery-cover>button:last-child,.import-gallery header button{padding:9px 12px;border:0;border-radius:12px;background:#eee;color:#111;cursor:pointer}
    .import-gallery[open]{position:fixed;inset:0;margin:0;border:0;padding:0;width:100%;height:100%;height:100dvh;max-width:none;max-height:none;box-sizing:border-box}
    .import-gallery header{display:flex;align-items:center;justify-content:space-between;padding:8px 12px;min-height:36px;position:sticky;top:0;background:inherit;z-index:1}
    .import-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;padding:8px;max-width:1280px;margin:auto}
    .import-grid button:nth-child(6n+1),.import-grid button:nth-child(6n){grid-column:span 2}
    .import-grid img{display:block;width:100%;height:100%;aspect-ratio:1;object-fit:cover}
    .import-grid button:nth-child(6n+1) img,.import-grid button:nth-child(6n) img{aspect-ratio:2}
    .import-photo{background:black;color:white}
    .import-stage{display:grid;grid-template-columns:40px minmax(0,1fr) 40px;align-items:center;height:calc(100% - 54px);touch-action:pan-y}
    .import-stage img{display:block;width:100%;height:100%;min-height:0;object-fit:contain}
    .import-stage button{color:white;font-size:30px}
    @media(max-width:767px){
      .import-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
      .import-grid button:nth-child(n){grid-column:auto}
      .import-grid button:nth-child(3n+1){grid-column:span 2}
      .import-grid button:nth-child(n) img{aspect-ratio:1}
      .import-grid button:nth-child(3n+1) img{aspect-ratio:1.63}
      .import-stage{grid-template-columns:minmax(0,1fr)}
      .import-stage button{display:none}
    }
  `;
  doc.head.append(style);
  return btoa(String.fromCharCode(...new Uint8Array(hash)));
}

async function connectAssets(html,files,preview=false){
  const doc=new DOMParser().parseFromString(html,'text/html');
  const sources=new Map();
  for(const item of files){
    const relative=item.relative;
    sources.set(item.path,item);
    sources.set(item.file.webkitRelativePath,item);
    sources.set(relative,item);
  }
  function find(value){
    try{return sources.get(decodeURIComponent(value.trim().split(/[?#]/)[0]).replace(/^\.\//,''));}
    catch{return undefined;}
  }
  function rewrite(value){
    const item=find(value);
    if(!item)return value;
    if(!preview||!/\.(?:jpe?g|png|webp|gif|avif|ico|woff2?)$/i.test(item.path))return item.path;
    if(!previewAssets.has(item.path))previewAssets.set(item.path,URL.createObjectURL(item.file));
    return previewAssets.get(item.path);
  }
  const importedData=doc.documentElement.hasAttribute('data-imported-report') && doc.getElementById('offline-report-data');
  if(importedData){
    const data=JSON.parse(importedData.textContent);
    for(const photo of data.photoPaths)photo.src=rewrite(photo.src);
    importedData.textContent=JSON.stringify(data).replace(/</g,'\\u003c');
  }
  const css=text=>text.replace(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi,(_,quote,url)=>'url("'+rewrite(url).replaceAll('"','%22')+'")');
  for(const node of doc.querySelectorAll('[src],[poster],[srcset],[style]')){
    for(const attr of ['src','poster']){
      if(node.hasAttribute(attr))node.setAttribute(attr,rewrite(node.getAttribute(attr)));
    }
    const srcset=node.getAttribute('srcset');
    if(srcset&&!srcset.includes('data:'))node.setAttribute('srcset',srcset.split(',').map(entry=>entry.trim().replace(/^\S+/,rewrite)).join(', '));
    if(node.hasAttribute('style'))node.setAttribute('style',css(node.getAttribute('style')));
  }
  for(const style of doc.querySelectorAll('style'))style.textContent=css(style.textContent);
  for(const link of doc.querySelectorAll('link[rel~="stylesheet"]')){
    const item=find(link.getAttribute('href')||'');
    if(!item?.path.endsWith('.css'))continue;
    if(preview){
      const style=doc.createElement('style');
      style.dataset.importStylesheet=item.path;
      const content=await item.file.text();
      style.textContent=css(content.replace(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi,(all,q,url)=>{
        if(/^(?:[a-z][a-z0-9+.-]*:|\/|#)/i.test(url))return all;
        const path=new URL(url,'https://assets.invalid/'+item.path).pathname.slice(1);
        return 'url("'+path+'")';
      }));
      link.replaceWith(style);
    }else link.setAttribute('href',item.path);
  }
  return '<!DOCTYPE html>\n'+doc.documentElement.outerHTML;
}
function restoreAssets(html){
  const doc=new DOMParser().parseFromString(html,'text/html');
  for(const style of doc.querySelectorAll('[data-import-stylesheet]')){
    const link=doc.createElement('link');
    link.rel='stylesheet';link.href=style.dataset.importStylesheet;
    link.setAttribute('href',style.dataset.importStylesheet);
    style.replaceWith(link);
  }
  let output='<!DOCTYPE html>\n'+doc.documentElement.outerHTML;
  for(const [path,url] of previewAssets)output=output.replaceAll(url,path);
  return output;
}
async function openVisual(){
  const current=selected;
  if(!draftHtml)return;
  const preview=await connectAssets(draftHtml,await assetFiles(),true);
  const opening=++visualOpening;
  visualDialog.showModal();
  const apply=byId('visual-apply');
  apply.disabled=true;
  visualFrame.onload=()=>{
    if(opening!==visualOpening||!visualDialog.open||selected!==current)return;
    try{
      visualFrame.contentWindow.reportEditor.open(preview,current?.url||importPreviewUrl);
      apply.disabled=false;
    }catch(error){
      visualDialog.close();
      message('Не удалось открыть редактор: '+error.message,true);
    }
  };
  visualFrame.src='visual-editor.html?v=import4';
}
byId('visual-open').onclick=()=>run(openVisual);
byId('import-report').onclick=()=>byId('html').click();
byId('html').onchange=()=>run(async()=>{
  const picker=byId('html');
  const file=picker.files[0];
  if(!file)return;
  picker.value='';
  if(file.size>20_000_000)throw new Error('HTML превышает 20 МБ.');
  const source=await file.text();
  if(!/<(?:!doctype\s+html|html)(?:\s|>)/i.test(source)){
    throw new Error('Выберите веб-страницу отчёта, сохранённую как HTML.');
  }
  const parsed=new DOMParser().parseFromString(source,'text/html');
  // Imported HTML is a document, not trusted application code.
  for(const node of parsed.querySelectorAll('script,iframe,object,embed,base,meta[http-equiv],svg foreignObject,svg animate,svg animateMotion,svg animateTransform,svg set')){
    if(node.matches('meta[http-equiv="Content-Type" i]'))continue;
    node.remove();
  }
  for(const node of parsed.querySelectorAll('*')){
    for(const {name,value} of [...node.attributes]){
      if(/^on/i.test(name)||/^(?:srcdoc|ping)$/i.test(name)||
        (/^(?:href|src|action|formaction|xlink:href)$/i.test(name)&&
          !/^(?:https?:|data:image\/(?:jpeg|png|gif|webp|avif);base64,|[^:\s]*(?:$|[/?#]))/i.test(value.trim()))){
        node.removeAttribute(name);
      }
    }
  }
  // A policy in the imported document also applies after export.
  const policy=parsed.createElement('meta');
  policy.httpEquiv='Content-Security-Policy';
  policy.content="default-src 'none'; img-src https: http: data: blob:; style-src 'unsafe-inline' 'self'; font-src 'self' https: data: blob:; form-action 'none'; base-uri 'self';";
  const runtimeHash=await convertImportedReport(parsed);
  policy.content += "script-src 'sha256-"+runtimeHash+"';";
  parsed.head.prepend(policy);
  if(!selected&&!slug.value){
    const vin=parsed.body.textContent.match(/\b[A-HJ-NPR-Z0-9]{17}\b/i)?.[0];
    const id=(vin||file.name.replace(/\.html?$/i,'')).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
    slug.value=id ? 'report-'+id.slice(0,90) : '';
  }
  importPreviewUrl=new URL('../'+(slug.value||'report')+'/',location.href).href;
  draftHtml='<!DOCTYPE html>\n'+parsed.documentElement.outerHTML;
  byId('source-field').hidden=false;
  byId('source-field').style.display='grid';
  await openVisual();
});
byId('visual-close').onclick=()=>visualDialog.close();
visualDialog.addEventListener('close',()=>{
  visualOpening++;
  visualFrame.onload=null;
  visualFrame.src='about:blank';
  for(const url of previewAssets.values())URL.revokeObjectURL(url);
  previewAssets.clear();
});
byId('visual-apply').onclick=()=>{
  try{
    draftHtml=restoreAssets(visualFrame.contentWindow.reportEditor.exportHtml());
    visualDialog.close();
    message('Правки применены. Нажмите «Сохранить в GitHub».');
    byId('editor').scrollIntoView({block:'start'});
  }catch(error){message(error.message,true);}
};
let busy=false;
let authorization='';
function apiUrl(suffix) {
  const url=new URL(window.ADMIN_API_URL);
  if(url.protocol!=='https:'||url.hostname==='your-service.up.railway.app') {
    throw new Error('Укажите HTTPS-адрес Railway в admin/config.js.');
  }
  return new URL('/admin/api/reports'+suffix,url);
}
function request(suffix,method='GET',payload) {
  const headers={Authorization:authorization};
  if(payload)Object.assign(headers,{'Content-Type':'application/json','X-Admin-Request':'1'});
  return fetch(apiUrl(suffix),{method,headers,credentials:'omit',redirect:'error',
    body:payload?JSON.stringify(payload):undefined});
}

async function api(suffix='',method='GET',payload) {
  const response=await request(suffix,method,payload);
  if(response.status===401)throw new Error('Неверный пароль.');
  const result=await response.json();
  if(!response.ok) throw new Error(result.error||'Ошибка запроса.');
  return result;
}

const publicationKey='autoteka-admin-publications';
const publications=new Map();
let publicationTimer;
let publicationSession=0;
try {
  for(const item of JSON.parse(localStorage.getItem(publicationKey)||'[]')){
    if(/^[a-f0-9]{40}$/.test(item.sha))publications.set(item.sha,item);
  }
} catch { /* Storage may be unavailable. */ }
function savePublications(){
  try {localStorage.setItem(publicationKey,JSON.stringify([...publications.values()]));} catch {}
}
function publicationStatus(item){
    let status='Ждём запуска GitHub Pages';
    if(item.status==='queued'||item.status==='requested'||item.status==='pending'||item.status==='waiting_for_approval')status='В очереди';
    if(item.status==='in_progress')status='GitHub Pages публикует обновление';
    if(item.status==='completed'){
      const labels={success:'Опубликовано',failure:'Сборка завершилась ошибкой',cancelled:'Публикация отменена',skipped:'Публикация пропущена'};
      status=labels[item.conclusion]||'Публикация не подтверждена ('+(item.conclusion||'без результата')+')';
      if(item.updatedAt)status+=' · '+new Date(item.updatedAt).toLocaleString('ru-RU');
    }
    if(item.error)status='Статус недоступен: '+item.error;
    if(!item.error&&item.status!=='completed'&&Date.now()-item.started>20*60_000)status+=' · проверьте Actions';
    return status;
}
function renderPublications(){
  for(const badge of document.querySelectorAll('[data-publication-sha]')){
    const item=publications.get(badge.dataset.publicationSha);
    badge.replaceChildren();
    if(!item)continue;
    badge.textContent=' · '+publicationStatus(item);
    if(item.url){
      const link=element('a',' · GitHub Actions',badge);
      link.href=item.url;
      link.target='_blank';
      link.rel='noopener noreferrer';
    }
  }
  const linked=new Set([...document.querySelectorAll('[data-publication-sha]')].map(node=>node.dataset.publicationSha));
  const pending=[...publications.values()].filter(item=>item.status!=='completed'&&!linked.has(item.sha)&&!hiddenHistory.has(item.sha));
  byId('publications').hidden=!pending.length;
  const list=byId('publication-list');
  list.replaceChildren();
  for(const item of pending.reverse()){
    const row=element('article','',list);
    const details=element('div','',row);
    element('strong',item.slug+' · '+item.sha.slice(0,8),details);
    const status=publicationStatus(item);
    element('div',status,details);
    if(item.url){
      const link=element('a','Открыть GitHub Actions',row);
      link.href=item.url;
      link.target='_blank';
      link.rel='noopener noreferrer';
    }
  }
}
async function checkPublications(){
  clearTimeout(publicationTimer);
  if(!authorization)return;
  const session=++publicationSession;
  const pending=[...publications.values()].filter(item=>item.status!=='completed');
  await Promise.all(pending.map(async item=>{
    try {
      const result=await api('/publication?sha='+item.sha);
      if(session===publicationSession)Object.assign(item,result,{error:''});
    }catch(error){
      if(session===publicationSession)item.error=error.message;
    }
  }));
  if(session!==publicationSession||!authorization)return;
  savePublications();
  renderPublications();
  if(pending.some(item=>item.status!=='completed'&&Date.now()-item.started<20*60_000)){
    publicationTimer=setTimeout(checkPublications,15000);
  }
}
function trackPublication(result,name){
  publications.set(result.commit,{sha:result.commit,slug:name,started:Date.now()});
  while(publications.size>8)publications.delete(publications.keys().next().value);
  savePublications();
  renderPublications();
  void checkPublications();
}
function message(text,error=false) {
  byId('status').textContent=text;
  byId('status').classList.toggle('error',error);
}
async function run(action) {
  if(busy)return;
  busy=true;
  document.querySelectorAll('button').forEach(button=>button.disabled=true);
  message('Выполняется…');
  try { await action(); } catch(error) { message(error.message,true); }
  finally {
    busy=false;
    document.querySelectorAll('button:not(#visual-apply)').forEach(button=>button.disabled=false);
  }
}
function element(tag,text,parent) {
  const node=document.createElement(tag);
  node.textContent=text;
  parent.append(node);
  return node;
}
const sessionStorageKey='autoteka-admin-session';
function storeSession(value){
  try{
    if(value)localStorage.setItem(sessionStorageKey,JSON.stringify(value));
    else localStorage.removeItem(sessionStorageKey);
  }catch{}
}
function readSession(){
  try{
    const session=JSON.parse(localStorage.getItem(sessionStorageKey)||'null');
    if(session && session.expires>Date.now() && typeof session.token==='string')return session;
  }catch{}
  return null;
}
function reportValues(html){
  const inert=document.createElement('template');
  inert.innerHTML=html;
  const values=[];
  const tree=inert.content;
  for(const meta of tree.querySelectorAll('meta[property^="og:"]')){
    values.push(meta.getAttribute('property')+': '+meta.content);
  }
  const walker=document.createTreeWalker(tree,NodeFilter.SHOW_TEXT);
  while(walker.nextNode()){
    const node=walker.currentNode;
    if(node.parentElement?.closest('script,style,template,svg,noscript'))continue;
    const text=node.textContent.replace(/\s+/g,' ').trim();
    if(text)values.push(text);
  }
  return {values,images:[...tree.querySelectorAll('img[src]')].map(img=>img.getAttribute('src')).filter(src=>src&&!src.startsWith('data:'))};
}
function difference(source,target){
  const counts=new Map();
  for(const text of target)counts.set(text,(counts.get(text)||0)+1);
  return source.filter(text=>{
    const count=counts.get(text)||0;
    if(!count)return true;
    counts.set(text,count-1);
    return false;
  });
}
async function compareReport(sha,parent){
  const status=element('p','Сравниваем версии отчёта…',parent);
  try{
    const [before,after]=await Promise.all(['before','after'].map(async side=>{
      const response=await request('/history/html?sha='+sha+'&side='+side);
      if(!response.ok)throw new Error('GitHub не отдал версию HTML.');
      return reportValues(await response.text());
    }));
    const oldText=difference(before.values,after.values);
    const newText=difference(after.values,before.values);
    const oldImages=difference(before.images,after.images);
    const newImages=difference(after.images,before.images);
    if(!oldText.length&&!newText.length&&!oldImages.length&&!newImages.length){
      status.textContent='Изменения видимого текста и ссылок на фото не обнаружены. Правки могли затронуть разметку, стили или данные внутри отчёта.';
      return;
    }
    status.textContent='Было → стало';
    for(const [label,text,images] of [['Было',oldText,oldImages],['Стало',newText,newImages]]){
      element('strong',label,parent);
      const preview=element('pre',[...text,...images.map(src=>'Фото: '+src)].slice(0,100).join('\n')||'—',parent);
      preview.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;max-height:250px;overflow:auto';
    }
  }catch(error){status.textContent='Сравнение недоступно: '+error.message;}
}
const hiddenHistoryKey='autoteka-admin-hidden-history';
const hiddenHistory=new Set();
try{
  for(const sha of JSON.parse(localStorage.getItem(hiddenHistoryKey)||'[]')){
    if(/^[a-f0-9]{40}$/.test(sha))hiddenHistory.add(sha);
  }
}catch{}
function saveHiddenHistory(){
  try{localStorage.setItem(hiddenHistoryKey,JSON.stringify([...hiddenHistory]));}catch{}
}

const historyCutoffKey='autoteka-admin-history-cutoff';
let historyCutoff=0;
try { historyCutoff=Number(localStorage.getItem(historyCutoffKey))||0; } catch {}
let latestHistory=[];
function historyHidden(item){
  return hiddenHistory.has(item.sha) || (Date.parse(item.date)||0)<=historyCutoff;
}
byId('history-clear').onclick=()=>{
  if(!latestHistory.some(item=>!historyHidden(item)))return;
  if(!window.confirm('Очистить историю в этом браузере? Отчёты и коммиты останутся в GitHub.'))return;
  historyCutoff=Math.max(historyCutoff,...latestHistory.map(item=>Date.parse(item.date)||0));
  for(const item of latestHistory)hiddenHistory.add(item.sha);
  try { localStorage.setItem(historyCutoffKey,String(historyCutoff)); } catch {}
  saveHiddenHistory();
  byId('history-list').replaceChildren();
  byId('history-clear').disabled=true;
  byId('history-status').textContent='История очищена.';
  renderPublications();
};
async function showHistory(){
  const container=byId('history-list');
  const status=byId('history-status');
  const auth=authorization;
  status.textContent='Загрузка истории…';
  try{
    const history=await api('/history');
    if(!authorization||authorization!==auth)return;
    container.replaceChildren();
    latestHistory=history;
    const visible=history.filter(item=>!historyHidden(item));
    byId('history-clear').disabled=!visible.length;
    status.textContent=visible.length?'':history.length?'Все текущие записи скрыты.':'Изменений пока нет.';
    for(const item of visible){
      const entry=element('details','',container);
      const title=item.message.replace(/^Add report:/,'Добавлен:').replace(/^Update report:/,'Изменён:').replace(/^Remove report:/,'Удалён:');
      entry.style.cssText='background:white;border:1px solid #dbe3ee;border-radius:12px;padding:12px;margin:8px 0';
      const summary=element('summary',title+' · '+new Date(item.date).toLocaleString('ru-RU'),entry);
      summary.style.cursor='pointer';
      element('span','',summary).dataset.publicationSha=item.sha;
      const remove=element('button','Убрать из истории',entry);
      remove.type='button';
      remove.className='remove';
      remove.onclick=()=>{
        if(!window.confirm('Убрать эту запись из истории? '+title))return;
        hiddenHistory.add(item.sha);
        saveHiddenHistory();
        entry.remove();
        renderPublications();
        if(!container.children.length)status.textContent='Все текущие записи скрыты.';
      };
      const content=element('div','',entry);
      entry.ontoggle=async()=>{
        if(!entry.open||entry.dataset.loaded)return;
        entry.dataset.loaded='true';
        content.textContent='Загрузка изменений…';
        try{
          const detail=await api('/history/detail?sha='+item.sha);
          content.replaceChildren();
          for(const file of detail.files){
            const card=element('article','',content);
            const column=element('div','',card);
            element('strong',file.path,column);
            element('p',({added:'Добавлен',removed:'Удалён',modified:'Изменён',renamed:'Переименован'})[file.status]||file.status,column);
            if(file.before||file.after){
              const images=element('div','',column);
              images.className='actions';
              for(const [label,url] of [['Было',file.before],['Стало',file.after]]){
                const figure=element('figure','',images);
                element('figcaption',label,figure);
                if(!url){element('span','—',figure);continue;}
                const img=element('img','',figure);
                img.alt=label;
                img.loading='lazy';
                img.width=160;
                img.src=url;
              }
            }
            if(file.path.endsWith('/index.html')){
              await compareReport(item.sha,column);
            }else if(file.patch){
              const lines=file.patch.split('\n');
              const comparison=element('details','',column);
              element('summary','Было → стало',comparison);
              for(const [label,prefix] of [['Было','-'],['Стало','+']]){
                element('strong',label,comparison);
                const preview=element('pre',lines.filter(line=>line.startsWith(prefix)).map(line=>line.slice(1)).join('\n')||'—',comparison);
                preview.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;max-height:230px;overflow:auto';
              }
            }
          }
          if(detail.more)element('p','Показаны первые 100 файлов.',content);
        }catch(error){content.textContent=error.message;delete entry.dataset.loaded;}
      };
    }
    renderPublications();
  }catch(error){if(authorization===auth)status.textContent='История недоступна: '+error.message;}
}
byId('history-refresh').onclick=showHistory;
function select(report) {
  HTMLFormElement.prototype.reset.call(form);
  selected=report;
  originalHtml='';
  draftHtml='';
  byId('source-field').hidden=true;
  byId('source-field').style.display='none';
  slug.value=report?.slug||'';
  slug.readOnly=Boolean(report);
  byId('form-title').textContent=report?'Редактировать '+report.slug:'Добавить автомобиль';
}
async function list() {
  const reports=await api();
  const container=byId('reports');
  container.replaceChildren();
  if(!reports.length) element('p','Отчётов пока нет.',container);
  for(const report of reports) {
    const row=element('article','',container);
    element('strong',report.slug,row);
    const actions=element('div','',row);
    actions.className='actions';
    const page=element('a','Открыть',actions);
    page.href=report.url;
    page.target='_blank';
    page.rel='noopener noreferrer';
    const download=element('button','Скачать HTML',actions);
    download.onclick=()=>run(async()=>{
      const response=await request('/'+report.slug);
      if(!response.ok)throw new Error('Не удалось скачать отчёт.');
      const url=URL.createObjectURL(await response.blob());
      const anchor=document.createElement('a');
      anchor.href=url;
      anchor.download=report.slug+'.html';
      anchor.click();
      setTimeout(()=>URL.revokeObjectURL(url),2000);
      message('HTML скачан.');
    });
    const edit=element('button','Редактировать',actions);
    edit.setAttribute('aria-controls','editor');
    edit.onclick=()=>run(async()=>{
      if(selected && draftHtml!==originalHtml &&
        !window.confirm('Открыть другой отчёт и сбросить несохранённые правки?')) {
        message('Правки остались в форме.');
        return;
      }
      const response=await request('/'+report.slug);
      if(!response.ok)throw new Error('Не удалось загрузить HTML отчёта.');
      const html=await response.text();
      select(report);
      draftHtml=html;
      originalHtml=html;
      byId('source-field').hidden=false;
      byId('source-field').style.display='grid';
      message('Открыт отчёт '+report.slug+'.');
      byId('editor').scrollIntoView({block:'start'});
      openVisual();
    });
    const remove=element('button','Убрать',actions);
    remove.className='remove';
    remove.onclick=()=>{
      const confirm=prompt('Чтобы убрать отчёт, введите название папки: '+report.slug);
      if(confirm!==report.slug)return;
      run(async()=>{
        const result=await api('/'+report.slug,'DELETE',{confirm,revision:report.revision});
        trackPublication(result,report.slug);
        void showHistory();
        if(selected?.slug===report.slug)select(null);
        await list();
        message('Отчёт убран. Коммит '+result.commit.slice(0,8)+'.');
      });
    };
  }
}
function encode(file) {
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result.split(',')[1]);
    reader.onerror=()=>reject(new Error('Не удалось прочитать '+file.name));
    reader.readAsDataURL(file);
  });
}
form.onsubmit=event=>{
  event.preventDefault();
  run(async()=>{
    if(draftHtml&&byId('assets').files.length)draftHtml=await connectAssets(draftHtml,await assetFiles());
    const edited=Boolean(draftHtml) && draftHtml!==originalHtml;
    const html=byId('html').files[0] || (edited
      ? new File([draftHtml],'index.html',{type:'text/html;charset=utf-8'})
      : null);
    const files=await assetFiles();
    if(!selected&&!html)throw new Error('Выберите HTML нового отчёта.');
    if(html)files.unshift({file:html,path:'index.html'});
    if(!files.length)throw new Error('Выберите файлы для сохранения.');
    if(files.length>120||files.reduce((sum,{file})=>sum+file.size,0)>20_000_000) {
      throw new Error('Лимит — 120 файлов и 20 МБ.');
    }
    const payload=[];
    for(const {file,path} of files)payload.push({path,data:await encode(file)});
    const result=await api('/'+slug.value,'PUT',{revision:selected?.revision??null,files:payload});
    trackPublication(result,slug.value);
    void showHistory();
    select(null);
    await list();
    message('Сохранено в GitHub. Коммит '+result.commit.slice(0,8)+'. GitHub Pages обновит страницу после сборки.');
  });
};
byId('new-report').onclick=()=>select(null);
byId('refresh').onclick=()=>run(async()=>{await list();void checkPublications();message('Список обновлён.');});
byId('login').onsubmit=event=>{
  event.preventDefault();
  run(async()=>{
    const password=byId('password');
    const bytes=new TextEncoder().encode('admin:'+password.value);
    authorization='Basic '+btoa(String.fromCharCode(...bytes));
    password.value='';
    try {
      if(byId('remember').checked){
        const session=await api('/session','POST',{});
        storeSession(session);
        authorization='Bearer '+session.token;
      }
      await enterWorkspace();
    } catch(error){authorization='';storeSession(null);throw error;}
  });
};
async function enterWorkspace(){
    await list();
    byId('login').hidden=true;
    byId('workspace').hidden=false;
    byId('refresh').hidden=false;
    message('Вход выполнен.');
    renderPublications();
    void checkPublications();
    void showHistory();
}
byId('logout').onclick=()=>{
  authorization='';
  storeSession(null);
  byId('history-list').replaceChildren();
  publicationSession++;
  clearTimeout(publicationTimer);
  select(null);
  byId('reports').replaceChildren();
  byId('workspace').hidden=true;
  byId('refresh').hidden=true;
  byId('login').hidden=false;
  message('Вы вышли.');
};

const savedSession=readSession();
if(savedSession){
  authorization='Bearer '+savedSession.token;
  void run(async()=>{
    try{await enterWorkspace();}
    catch(error){authorization='';storeSession(null);throw error;}
  });
}
