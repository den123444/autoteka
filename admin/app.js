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
        const label = badge.querySelector('span') || badge;
        label.textContent = recommendation.conclusion.text;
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
      dialog.className = 'import-recommendation-drawer';
      dialog.setAttribute('aria-label', 'Рекомендации Автотеки');
      const add = (parent, tag, text) => {
        const node = document.createElement(tag);
        if (text) node.textContent = text;
        parent.append(node);
        return node;
      };
      const header = add(dialog, 'header');
      add(header, 'h2', 'Рекомендации Автотеки');
      const close = add(header, 'button', '×');
      close.type = 'button';
      close.setAttribute('aria-label', 'Закрыть');
      close.onclick = () => dialog.close();
      const content = add(dialog, 'section');
      const scale = add(content, 'div');
      scale.className = 'import-rating';
      const labels = ['Не стоит рисковать','Нужен взгляд эксперта','Можно осмотреть','Выезжайте на осмотр','Срочно на осмотр'];
      const known = labels.findIndex(label => label.toLowerCase() === recommendation.conclusion.text.trim().toLowerCase());
      const statusIndex = {serious:0,warning:1,unknown:2,ok:4}[recommendation.conclusion.status] ?? 2;
      const active = known >= 0 && [0,1,2,4,4][known] === statusIndex ? known : statusIndex;
      labels[active] = recommendation.conclusion.text || labels[active];
      labels.forEach((label,index) => {
        const segment = add(scale, 'div');
        add(segment, 'span', label);
        segment.setAttribute('aria-label', label);
        if (index === active) {
          segment.setAttribute('aria-current', 'true');
          add(segment, 'i').setAttribute('aria-hidden', 'true');
        }
      });
      const note = add(content, 'div');
      note.className = 'import-recommendation-note';
      note.dataset.status = recommendation.conclusion.status;
      add(note, 'h3', recommendation.title);
      add(note, 'p', recommendation.detailText || recommendation.description);
      if (recommendation.conclusionReasons.length) {
        add(content, 'h3', 'Что повлияло на рекомендацию');
        for (const reason of recommendation.conclusionReasons) {
          const row = add(content, 'div');
          row.className = 'import-recommendation-reason';
          row.style.setProperty('--reason-color',colors[reason.status] || colors.unknown);
          add(row, 'strong', reason.text);
          if (reason.description) add(row, 'p', reason.description);
        }
      }
      let touchStart;
      header.addEventListener('touchstart', event => {
        touchStart = event.touches.length === 1 ? event.touches[0].clientY : undefined;
      }, {passive:true});
      header.addEventListener('touchend', event => {
        if (touchStart !== undefined && event.changedTouches[0].clientY - touchStart > 55) dialog.close();
        touchStart = undefined;
      }, {passive:true});
      dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
      dialog.addEventListener('close', () => dialog.remove(), {once:true});
      document.body.append(dialog);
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
  function showSavedDetails(title, source, notice='') {
    const dialog = document.createElement('dialog');
    dialog.className = 'import-recommendation-drawer';
    dialog.dataset.offlineUi = '';
    dialog.setAttribute('aria-label',title);
    const header = document.createElement('header');
    const heading = document.createElement('h2');
    heading.textContent = title;
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = '×';
    close.setAttribute('aria-label','Закрыть');
    close.onclick = () => dialog.close();
    header.append(heading,close);
    const content = document.createElement('section');
    if (source) {
      const copy = source.cloneNode(true);
      for (const node of copy.querySelectorAll('button,[data-editor-section],[id]')) {
        if (node.matches('button,[data-editor-section]')) node.remove();
        else node.removeAttribute('id');
      }
      copy.removeAttribute('id');
      content.append(copy);
    }
    if (notice) {
      const text = document.createElement('p');
      text.textContent = notice;
      content.append(text);
    }
    dialog.append(header,content);
    document.body.append(dialog);
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    dialog.showModal();
  }
  const sections = [
    ['legalPurity','Юридические риски'],
    ['commercialUse','Коммерческое использование'],
    ['placementHistory','История продаж'],
    ['exploitationHistory','История эксплуатации'],
    ['incidentEventsGroups','Повреждения автомобиля']
  ];
  for (const [id,title] of sections) {
    const section = document.querySelector('[data-name="'+id+'"]');
    if (!section) continue;
    for (const button of section.querySelectorAll('button')) {
      const text = button.textContent.trim();
      if (!/подробнее|посмотреть все события|расчёт стоимости ремонта/i.test(text)) continue;
      button.addEventListener('click', () => {
        const card = button.closest('[class*="placement-item"],[class*="desktop-card"]');
        const source = card?.querySelector('h3,h4,h5') ? card : section;
        showSavedDetails(title,source,'Показаны сведения, сохранённые в исходном HTML.');
      });
    }
  }
  const incident = document.querySelector('[data-name="incidentEventsGroups"]');
  for(const point of incident?.querySelectorAll('[class*="damage-point-root"]') || []){
    const open = () => {
      const detail = incident.querySelector('[class*="desktop-damages-events"]');
      if (detail) showSavedDetails('Повреждения автомобиля',detail);
    };
    point.addEventListener('click',open);
    point.addEventListener('keydown',event=>{if(event.key==='Enter')open();});
  }
  const numberButton = [...document.querySelectorAll('button')].find(button=>button.textContent.includes('Сверить номера'));
  numberButton?.addEventListener('click',()=>{
    const pts = [...document.querySelectorAll('h2,h3,h4')].find(node=>node.textContent.trim()==='Данные ПТС');
    showSavedDetails('Сверить номера',pts?.parentElement || null);
  });
  for (const asset of document.images) {
    asset.addEventListener('error',()=>asset.classList.add('import-image-missing'),{once:true});
    if (asset.complete && !asset.naturalWidth) asset.classList.add('import-image-missing');
  }
  const chart = document.querySelector('[data-marker="report/block-mileageChart"] svg.recharts-surface');
  if (chart) {
    const dots = [...chart.querySelectorAll('.recharts-line-dots > [tabindex]')];
    const ownerCards = [...document.querySelectorAll('#ownersHistory [data-marker="report/ownersHistory-card"]')];
    let hover;
    function clearHover() { hover?.remove(); hover = undefined; }
    for (const dot of dots) {
      dot.addEventListener('pointerenter',event=>{
        if (event.pointerType !== 'mouse' || document.body.dataset.editorMode === 'edit') return;
        clearHover();
        const label = dot.querySelector('text')?.textContent.trim();
        const card = ownerCards[Number(label)-1];
        hover = document.createElement('div');
        hover.className = 'import-chart-hover';
        hover.dataset.offlineUi = '';
        hover.textContent = card?.innerText || (label === 'Нет' ? 'Нет данных о владельце' : label ? label+'-й владелец' : 'Запись пробега');
        document.body.append(hover);
        const anchor = dot.getBoundingClientRect();
        hover.style.left = Math.max(8,Math.min(anchor.left,innerWidth-hover.offsetWidth-8))+'px';
        hover.style.top = Math.max(8,anchor.top-hover.offsetHeight-8)+'px';
      });
      dot.addEventListener('pointerleave',clearHover);
      dot.addEventListener('blur',clearHover);
      const showPoint = () => {
        if (document.body.dataset.editorMode === 'edit') return;
        clearHover();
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
  const candidates = host ? [...host.querySelectorAll('img[src],img[data-src]')] : [];
  candidates.sort((a,b)=>Number(b.className.includes('main-image'))-Number(a.className.includes('main-image')));
  const photoPaths = [...new Set(candidates.map(node=>node.getAttribute('data-src') || node.getAttribute('src')).filter(Boolean))]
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
    detailText:'',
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
    [data-imported-report] .vehicle-damages-car-TGQl7{background-image:url(data:image/png;base64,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)!important;background-size:contain!important;background-repeat:no-repeat!important;background-position:center!important}
    .import-recommendation-drawer[open]{position:fixed;inset:0 0 0 auto;margin:0;border:0;padding:0;background:#fff;color:#111;width:min(920px,100%);max-width:none;height:100dvh;max-height:none;display:flex;flex-direction:column;box-sizing:border-box}
    .import-recommendation-drawer::backdrop{background:#0006}
    .import-recommendation-drawer header{position:relative;padding:32px 56px 16px 40px}
    .import-recommendation-drawer h2{margin:0;font-size:32px;line-height:1.2}
    .import-recommendation-drawer header button{position:absolute;right:14px;top:20px;background:none;border:0;font:30px/1 Arial;width:40px;height:40px;cursor:pointer}
    .import-recommendation-drawer section{overflow:auto;overscroll-behavior:contain;padding:0 40px 40px;font-size:15px;line-height:22px}
    .import-recommendation-drawer h3{font-size:24px;line-height:1.25;margin:0 0 12px}
    .import-rating{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:2px;margin:0 0 20px;min-height:60px}
    .import-rating>div{position:relative;text-align:center;padding:24px 2px 0;font-size:11px;line-height:15px;align-self:start}
    .import-rating>div::before{content:'';position:absolute;inset:0 0 auto;height:16px;background:var(--segment)}
    .import-rating>div:nth-child(1){--segment:#ff405b}
    .import-rating>div:nth-child(2){--segment:#f99000}
    .import-rating>div:nth-child(3){--segment:#ffad20}
    .import-rating>div:nth-child(4){--segment:#00cc5c}
    .import-rating>div:nth-child(5){--segment:#00bd54}
    .import-rating>div:first-child::before{border-radius:8px 0 0 8px}
    .import-rating>div:last-child::before{border-radius:0 8px 8px 0}
    .import-rating>div[aria-current]{background:var(--segment);color:#fff;border-radius:0 0 12px 12px;min-height:60px;padding:35px 2px 4px;box-sizing:border-box;font-weight:700}
    .import-rating>div[aria-current]::before{display:none}
    .import-rating i{position:absolute;inset:8px 0 auto;margin:auto;width:24px;height:24px;background:url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSJ3aGl0ZSIgc3Ryb2tlLXdpZHRoPSIyIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiPjxwYXRoIGQ9Ik0zIDExbDIuNi02aDEyLjhsMi42IDZNMyAxMWgxOHY4SDN6bTAgOHYybTE4LTJ2Mk02IDE1aDJtOCAwaDIiLz48L3N2Zz4=") center/contain no-repeat}
    .import-recommendation-note{background:#f2f2f2;border-radius:20px;padding:20px 24px 28px;margin-bottom:38px}
    .import-recommendation-note[data-status=warning]{background:#ffedce}
    .import-recommendation-note[data-status=ok]{background:#e1f7e9}
    .import-recommendation-note[data-status=serious]{background:#ffe6eb}
    .import-recommendation-note p,.import-recommendation-reason p{margin:0}
    .import-recommendation-reason{position:relative;padding-left:18px;margin:0 0 10px}
    .import-recommendation-reason::before{content:'';position:absolute;left:0;top:7px;width:8px;height:8px;border-radius:50%;background:var(--reason-color)}
    @media(max-width:767px){
      .import-recommendation-drawer[open]{inset:auto 0 0;height:calc(100dvh - 4px);border-radius:22px 22px 0 0}
      .import-recommendation-drawer header{padding:32px 48px 16px;text-align:center;touch-action:none}
      .import-recommendation-drawer header::before{content:'';position:absolute;top:10px;left:calc(50% - 20px);width:40px;height:4px;border-radius:4px;background:#e6e6e6}
      .import-recommendation-drawer header h2{font-size:18px}
      .import-recommendation-drawer section{padding:0 16px calc(24px + env(safe-area-inset-bottom))}
      .import-rating span{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
      .import-rating i{top:18px}
    }
    .import-image-missing{visibility:hidden}
    .import-chart-hover{position:fixed;z-index:2147483647;pointer-events:none;white-space:pre-line;max-width:min(300px,90vw);background:#fff;color:#111;padding:14px;border-radius:14px;box-shadow:0 6px 28px #0003}
    [data-imported-report] .recharts-line-dots>[tabindex],[data-imported-report] [class*="damage-point-root"]{cursor:pointer}
    @media(prefers-reduced-motion:no-preference){
      .import-recommendation-drawer[open]{animation:import-drawer-in .25s ease-out}
      .import-chart-hover{animation:import-fade-in .14s ease-out}
      .import-photo .import-stage img{animation:import-fade-in .2s ease-out}
      @media(max-width:767px){.import-recommendation-drawer[open]{animation:import-sheet-in .25s ease-out}}
    }
    @keyframes import-drawer-in{from{transform:translateX(100%)}}
    @keyframes import-sheet-in{from{transform:translateY(100%)}}
    @keyframes import-fade-in{from{opacity:0}}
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
    if(!preview||!/\.(?:jpe?g|png|webp|gif|avif|ico|svg|woff2?)$/i.test(item.path))return item.path;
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
  visualFrame.src='visual-editor.html?v=import6';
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
