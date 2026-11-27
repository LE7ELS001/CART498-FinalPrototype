import {areas,performanceLocations,shows,categories,filterLabels,defaultFilters,crowdLabel,filterSections,distanceSteps,timeSteps,performerIconPath,distance,clock,day} from './data.js';
import {mountMap, centerMarker, resetMap} from './map.js';
import {createPreviewPlayer} from './preview.js';
import {enableDragScroll} from './drag-scroll.js';

const screen = document.querySelector('#screen');
const nav = document.querySelector('#navigation');
const dialog = document.querySelector('#dialog');
const modalOverlay = document.querySelector('#modal-overlay');
// Keep filter sheets flush with the existing navigation, including safe-area changes.
const navigationSizeObserver=new ResizeObserver(()=>{
  const height=nav.getBoundingClientRect().height;
  if(height) modalOverlay.style.setProperty('--navigation-height',height+'px');
});
navigationSizeObserver.observe(nav);
const {navigation} = window.CornerSet;
const titleRole = {audience:'Audience',performer:'Performer'};
const currency = new Intl.NumberFormat('en-CA',{style:'currency',currency:'CAD'});
const money = cents => currency.format(cents/100);
const read = (key,fallback) => {
  try { return JSON.parse(localStorage.getItem('corner-set-refined-v1-'+key)) ?? fallback; }
  catch { return fallback; }
};
const save = (key,value) => {
  try { localStorage.setItem('corner-set-refined-v1-'+key,JSON.stringify(value)); } catch {}
};

let role = read('role','audience');
let night = read('night',false);
let page = role === 'audience' ? 'discover' : 'home';
let history = [];
let view = 'map';
let search = '';
let selected;
let show = shows[0];
let area = areas[0];
let category;
let selectedInstrument;
let instrumentFilters = defaultFilters();
const instrumentContext = () => page==='instrument' || page==='filters' && history.at(-1)?.page==='instrument';
const currentFilters = () => instrumentContext() ? instrumentFilters : appliedFilters[role];
const currentFilterSections = () => instrumentContext() ? ['Time Left','Distance','Crowd Size'] : filterSections[role];
let scheduled = read('scheduled',[]);
let appliedFilters = {audience:defaultFilters(),performer:defaultFilters()};
let filterDraft;
let filterScope;
const demoDate = new Date();
demoDate.setDate(demoDate.getDate()-1);
demoDate.setHours(14,0,0,0);
let receipts = read('receipts',[{id:'past-victoria',area:'victoria',starts:+demoDate,ends:+demoDate+65*60000,
  tips:4800,checkins:36,peak:31}]);
let receipt;
let receiptFromEnd=false;
let receiptOriginScroll=0;
let favorite = new Set(read('favorite',[]));
let tips = read('tips',{});
let attendance = read('attendance',{});
let active = read('active',null);
let published = read('published',null);
let confirmingEnd = false;
let draft;
const durationLimits={min:5,max:295};
let locationReselection=null;
let ticketTip = 0;
let customTip = false;
const player = createPreviewPlayer(updatePreviews);
let roleExpanded = false;
let simulatedOffline = read('offline',false);
let lastFocus;
const cachedMaps=new Map();
let navigationMarkup='';
const rolePages=new Map();
let pendingRolePage;

const img = (name,cls='',folder='assets') => '<img alt="" class="'+cls+'" src="'+folder+'/'+name+'">';
const icon = (name,cls='icon') => night ? img(name+'-night.svg',cls) : img(name+'.svg',cls,'assets/app-shell');
const button = (label,action,cls='',extra='') => '<button type="button" class="'+cls+'" data-action="'+action+'" '+extra+'>'+label+'</button>';
const goButton = (label,destination,cls='',extra='') => button(label,'go:'+destination,cls,extra);
const ui = (name,cls='ui-icon') => {
  const themed = night && ['filters','map-location'].includes(name);
  return img(name+(themed?'-night':'')+'.svg',cls+' mono-icon');
};
const back = () => button(ui('back'),'back','circle','aria-label="Back"');
const heading = (title,action='') => '<header class="page-heading">'+back()+action+'<h1>'+title+'</h1></header>';
const streetArt = {hubble:'hubble',newton:'newton',kepler:'kepler','your-set':'hubble'};
const photo = (item,kind='card') => {
  const subject=streetArt[item.id];
  const ticketSubject=subject==='hubble'?'Newton':subject==='newton'?'Hubble':'Kepler';
  const name=kind==='ticket'?'ticket'+ticketSubject:kind+subject[0].toUpperCase()+subject.slice(1);
  return img('refine/'+(kind==='ticket'&&night?'ticket'+subject[0].toUpperCase()+subject.slice(1)+'-night':name)+'.png','cover performer-art');
};
const areaPhoto = (item,cls='') => item.photo ? img(item.photo,cls,'assets/performer-home') : '';
const heart = (item,onPhoto=false) => button(img((favorite.has(item.id)?'favorite-solid':'favorite-outline')+(night&&!onPhoto?'-night':'')+'.svg','ui-icon'),'favorite:'+item.id,'heart','aria-label="Favorite '+item.name+'" aria-pressed="'+favorite.has(item.id)+'"');
function previewButton(item) {
  return button('','preview:'+item.id,'preview','data-preview="'+item.id+'" aria-label="Preview 15 seconds"');
}

function updatePreviews() {
  for (const control of screen.querySelectorAll('[data-preview]')) {
    const {status,elapsed} = player.state(control.dataset.preview);
    const active = status==='playing'||status==='paused';
    if (control.classList.contains('ticket-wave')) {
      control.setAttribute('aria-label',status==='playing'?'Pause song preview':status==='paused'?'Resume song preview':'Play song preview');
      control.setAttribute('aria-pressed',String(status==='playing'));
      continue;
    }
    if (control.dataset.status!==status) {
      control.dataset.status=status;
      control.setAttribute('aria-disabled',String(status==='connecting'));
      const art = {idle:ui('play'),connecting:ui('connecting','ui-icon preview-spinner'),
        playing:ui('pause'),paused:ui('play'),completed:ui('replay')}[status];
      const label = {idle:'Preview <small>15s</small>',connecting:'Connecting...',playing:'',paused:'',completed:'Replay'}[status];
      control.innerHTML='<span class="preview-content">'+art+' <span>'+label+'</span></span>';
      control.setAttribute('aria-label',{idle:'Preview 15 seconds',connecting:'Connecting...',playing:'Pause preview',paused:'Resume preview',completed:'Replay preview'}[status]);
    }
    if (active) {
      const time = '00:'+String(Math.floor(elapsed)).padStart(2,'0')+' / 15s';
      const label = control.querySelector('.preview-content > span');
      if (label.textContent!==time) label.textContent=time;
      control.style.setProperty('--playback',elapsed/15*100+'%');
    }
  }
}

const instrumentName = item => item.genre==='Keyboard'?'Electronic Keyboard':item.genre;
const nCrowd = item => item.audience + (attendance[item.id] ? 1 : 0);
function nowShow() {
  if (!(published?.ends>Date.now())) return null;
  const publicArea = areas.find(item=>item.id===published.area);
  return {...shows[0],id:'your-set',area:publicArea,distance:publicArea.distance,
    remaining:Math.ceil((published.ends-Date.now())/60000),
    time:clock(published.starts)+' - '+clock(published.ends)};
}
const allShows = () => [...shows,...[nowShow()].filter(Boolean)];
const findShow = id => allShows().find(item=>item.id===id);
const root = () => role==='audience'?'discover':'home';
const offline = () => simulatedOffline || !navigator.onLine;

function move(destination,{replace=false,before,transition='forward'}={}) {
  const changed = destination!==page;
  roleExpanded = false;
  if (!replace) history.push({page,view,category,selected,show,area,search,instrumentScroll:page==='instrument'?screen.scrollTop:0,sheetScroll:screen.querySelector('.sheet-cards')?.scrollTop});
  before?.();
  page = destination;
  render();
  screen.scrollTop = 0;
  if (changed) animatePage(transition);
}

function animatePage(direction) {
  screen.getAnimations().forEach(animation=>animation.cancel());
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const frames = direction==='tab' ? [{opacity:.7},{opacity:1}] :
    [{transform:'translateX('+(direction==='back'?'-100%':'100%')+')'},{transform:'translateX(0)'}];
  screen.animate(frames,{duration:direction==='tab'?200:245,easing:'cubic-bezier(.22,.72,.28,1)'});
}

function topLevel(destination,transition='tab') {
  locationReselection=null;
  history = [];
  view = 'map';
  category = selected = undefined;
  search = '';
  move(destination,{replace:true,transition});
}

function goBack() {
  roleExpanded = false;
  const previous = history.pop() || {page:root()};
  Object.assign(route,previous);
  render();
  const cards = screen.querySelector('.sheet-cards');
  if (cards) cards.scrollTop = previous.sheetScroll || 0;
  screen.scrollTop = previous.instrumentScroll || 0;
  animatePage('back');
}

const route = {
  set page(value){page=value;},set view(value){view=value;},set category(value){category=value;},
  set selected(value){selected=value;},set show(value){show=value;},set area(value){area=value;},
  set search(value){search=value;}
};

function modal(title,body,actions=button('OK','close','purple'),variant='') {
  if (!dialog.open) lastFocus = document.activeElement;
  dialog.className=variant;
  modalOverlay.dataset.variant=variant;
  dialog.innerHTML = '<h2 id="modal-title">'+title+'</h2>'+body+'<div class="dialog-actions">'+actions+'</div>';
  modalOverlay.hidden=false;
  screen.inert=nav.inert=true;
  if (!dialog.open) dialog.show();
  dialog.querySelector('button, input')?.focus();
}

function closeModal() {
  dialog.close();
  modalOverlay.hidden=true;
  screen.inert=nav.inert=false;
  lastFocus?.focus();
}

function comingSoon() {
  modal('Coming Soon','<p>This feature will be available in a future update.</p>');
}

function roleArt(key) {
  return img('role-'+key+(night?'-night':'')+'.svg','icon '+key+'-art');
}

function rolePicker(onlyIcon=false) {
  return button(roleArt(role)+(onlyIcon?'':titleRole[role])+ui('role-chevron','role-chevron'),'role','role',
    'aria-label="Switch role, current role '+titleRole[role]+'" aria-controls="role-selector" aria-expanded="'+roleExpanded+'"');
}

function roleOptions() {
  return '<div id="role-selector" class="role-selector" data-expanded="'+roleExpanded+'" '+(roleExpanded?'':'inert')+'>'+
    '<div><div class="role-options" role="group" aria-label="Choose role">'+Object.keys(titleRole).map(key=>
    button(roleArt(key)+titleRole[key],'switch:'+key,'role-choice','aria-pressed="'+(key===role)+'"')).join('')+'</div></div></div>';
}

function alignRolePointer() {
  const panel=screen.querySelector('#role-selector');
  const artwork=screen.querySelector('[data-action="role"] .icon');
  if (!panel || !artwork) return;
  const icon=artwork.getBoundingClientRect();
  panel.style.setProperty('--role-pointer-x',icon.left+icon.width/2-panel.getBoundingClientRect().left+'px');
}

function setRoleExpanded(expanded,restoreFocus=false) {
  roleExpanded=expanded;
  const panel=screen.querySelector('#role-selector');
  const toggle=screen.querySelector('[data-action="role"]');
  if (!panel || !toggle) return;
  if (expanded) alignRolePointer();
  if (restoreFocus) toggle.focus();
  toggle.setAttribute('aria-expanded',String(expanded));
  panel.dataset.expanded=String(expanded);
  panel.inert=!expanded;
}

function modeHeader() {
  return '<header class="mode-header">'+rolePicker()+button(img('sun.svg','sun')+(night?'NIGHT':'DAY'),'theme','theme',
    'aria-label="Toggle day or night appearance"')+'</header>'+roleOptions();
}

function showCard(item) {
  const timeClass = item.remaining<=10?'short':item.remaining<=20?'medium':'long';
  return '<article class="show-card interactive-card">'+button('','details:'+item.id,'card-primary-action','aria-label="View '+item.name+' details"')+'<button type="button" class="show-image" data-action="details:'+item.id+'" tabindex="-1" aria-label="View '+item.name+'">'+photo(item)+
    '<span class="remaining '+timeClass+'">'+item.remaining+'min left</span>'+img(performerIconPath(item.avatar,night),'avatar')+'</button>'+
    '<div class="show-name">'+button(item.name,'details:'+item.id,'text-button','tabindex="-1"')+heart(item)+'</div>'+
    '<div class="show-meta"><span>Perform Time: '+item.time+'</span><span class="crowd">'+ui('audience-count','icon')+nCrowd(item)+'</span><span>'+distance(item.distance)+'</span></div>'+
    '<div class="show-actions">'+icon(item.genre.toLowerCase())+instrumentName(item)+previewButton(item)+'</div></article>';
}

function section(title,destination,items) {
  return '<section><div class="section-heading"><h2>'+title+'</h2>'+goButton(ui('next-chevron'),destination,'circle','aria-label="See all '+title+'"')+'</div><div class="carousel">'+items.map(showCard).join('')+'</div></section>';
}

function discover() {
  const items = allShows();
  return modeHeader()+'<div class="content discover">'+section('Live near You','nearby',items)+
    '<div class="categories" aria-label="Music Categories">'+categories.map(name=>button(icon(name.toLowerCase())+name,'category:'+name)).join('')+'</div>'+
    section('Recommend for You','recommended',[items[1],items[2],items[0]])+'</div>';
}

function showList(title,items) {
  return '<div class="content">'+heading(title)+'<div class="cards">'+(items.length?items.map(showCard).join(''):'<p>No performances yet.</p>')+'</div></div>';
}

function home() {
  const next = scheduled.filter(set=>set.starts+set.minutes*60000>Date.now()).sort((a,b)=>a.starts-b.starts);
  const summary = (item,action,sub='') => button(areaPhoto(item,'area-avatar')+'<span><strong>'+item.name+'</strong>'+sub+'</span>'+ui('next-chevron'),action,'set-card');
  return modeHeader()+'<div class="content home">'+
    button('Place A Set '+img('place-arrow.svg','place-arrow'),'place','place')+
    (active?button('Active Performance','go:active','lime wide'):'')+
    '<section class="set-section"><div class="section-heading"><h2>'+ui('next','icon')+' Next Set</h2>'+button('See all','go:upcoming','underlined')+'</div>'+
    (next.length?next.slice(0,1).map(set=>'<p>'+day(set.starts)+'</p>'+summary(areas.find(item=>item.id===set.area),'edit:'+set.id,'<small>'+clock(set.starts)+'</small>')).join(''):'<p>No upcoming sets.</p>')+
    '</section><section class="set-section"><div class="section-heading"><h2>'+ui('history','icon')+' Past Set</h2>'+
    button('See all','go:past','underlined')+'</div>'+
    (receipts.length?'<p>'+day(receipts[0].starts)+'</p>'+summary(areas.find(item=>item.id===receipts[0].area),'receipt:'+receipts[0].id):'<p>No completed sets.</p>')+
    '</section></div>';
}

function upcoming() {
  const next = scheduled.filter(set=>set.starts+set.minutes*60000>Date.now()).sort((a,b)=>a.starts-b.starts);
  return '<div class="content">'+heading('Next Set')+(next.length?'':'<p>No upcoming sets.</p>')+next.map(set=>{
    const item = areas.find(value=>value.id===set.area);
    return '<p>'+day(set.starts)+'</p>'+button(areaPhoto(item,'area-avatar')+'<span><strong>'+item.name+'</strong><small>'+clock(set.starts)+'</small></span>','edit:'+set.id,'set-card');
  }).join('')+'</div>';
}

const profileInformation = {
  Account:['Account Profile','This page would let you view and edit your personal account information.'],
  Trace:['Activity History','This page would show your recent activity and interactions in Corner Set.'],
  Following:['Following','This page would show the performers you follow and let you manage your following list.'],
  Reward:['Rewards','This page would show your rewards and related activity in Corner Set.'],
  'Favorite Music Genre':['Music Preferences','This page would let you choose your favorite music genres to personalize performance recommendations.'],
  Notification:['Notifications','This page would let you manage notifications about nearby performances and followed performers.'],
  'Help Center':['Help Center','This page would provide answers to common questions and information about using Corner Set.'],
  Settings:['Settings','This page would let you manage account preferences, privacy, and appearance settings.'],
  'Music Genre':['Music Genre','This page would let you choose the music genres shown on your performer profile.'],
  'Audio Preview':['Audio Preview','This page would let you manage the audio preview on your performer profile.'],
  'Public Profile':['Public Profile','This page would let you view and edit the profile shown to audiences.']
};

function profile() {
  const audience = role==='audience';
  const rows = (names,art) => names.map((name,i)=>button(ui(art[i],'ui-icon profile-icon')+name+ui('next-chevron','ui-icon profile-chevron'),'profile-info:'+name,'profile-row')).join('');
  const stats = audience ? [['12','Trace'],['8','Following'],['46','Reward']] : [['12','Sets'],['8','Followers'],['$146','Tips Received']];
  return '<div class="content profile"><header>'+rolePicker(true)+'</header>'+roleOptions()+'<div class="profile-person">'+img(audience?'profile.png':'performer-avatar.png','profile-photo')+
    '<div><h1>Eric</h1><span>'+titleRole[role]+' account</span></div>'+button(ui('next-chevron'),'profile-info:Account','plain','aria-label="Account details"')+'</div>'+
    '<div class="stats">'+stats.map(([value,label])=>'<div>'+(audience?button('<strong>'+value+'</strong><span>'+label+'</span>','profile-info:'+label,'profile-stat'):'<strong>'+value+'</strong><span>'+label+'</span>')+'</div>').join('')+'</div>'+
    '<h2>'+(audience?'Preference':'Performer Profile')+'</h2>'+
    (audience?rows(['Favorite Music Genre','Notification'],['music','notification']):rows(['Music Genre','Audio Preview','Public Profile'],['music','disc','public-profile']))+
    '<h2>My Service</h2>'+rows(['Help Center','Settings'],['help','settings'])+'</div>';
}

function matching() {
  const query=instrumentContext()?'':search.trim().toLowerCase();
  const f=currentFilters();
  if (role==='performer') return performanceLocations.filter(item=>
    (!item.restricted||f.restricted) && item.distance<=f.distance &&
    f.facilities.every(name=>item.facilities.includes(name)) &&
    (!f.traffic.length||f.traffic.includes(item.traffic)) &&
    (!query||[item.name,item.address].some(value=>value.toLowerCase().includes(query))));
  return allShows().filter(item=>
    (!(instrumentContext()?selectedInstrument:category)||(instrumentContext()?selectedInstrument:category)===item.genre) && (!f.categories.length||f.categories.includes(item.genre)) &&
    (f.minTime===0&&f.maxTime===0 || item.remaining>=f.minTime&&item.remaining<=f.maxTime) && item.distance<=f.distance &&
    (!f.crowds.length||f.crowds.includes(crowdLabel(nCrowd(item)))) &&
    (!query||[item.name,item.genre,item.area.name].some(value=>value.toLowerCase().includes(query))));
}

function filterChanged(name) {
  const f=currentFilters();
  return {'Category':f.categories.length,'Time Left':f.minTime!==0||f.maxTime!==0,
    Distance:f.distance!==Infinity,'Crowd Size':f.crowds.length,Facilities:f.facilities.length,
    'Foot Traffic':f.traffic.length,'Show restricted locations':f.restricted}[name];
}

function instrumentPage() {
  return '<div class="content instrument-page"><header class="instrument-header">'+back()+
    button('Map <span class="segment-icon map-icon" aria-hidden="true"></span>','instrument-map','lime instrument-map')+'</header><h1>'+selectedInstrument+'</h1>'+
    '<div class="filter-row">'+button(ui('filters'),'filter:all','circle filter-settings','aria-label="All Filters"')+
    '<div class="chips">'+['Time Left','Distance','Crowd Size'].map(name=>button(name+ui('chip-chevron'),'filter:'+name,
      'chip'+(filterChanged(name)?' on':''))).join('')+'</div></div>'+
    '<section class="cards instrument-results" aria-label="'+selectedInstrument+' performances">'+audienceCards(matching())+'</section></div>';
}

function filterBar() {
  return '<div class="filter-row">'+button(ui('filters'),'filter:all','circle filter-settings','aria-label="All Filters"')+
    '<div class="chips">'+filterLabels[role].map(name=>button(name+ui('chip-chevron'),'filter:'+name,
    'chip'+(filterChanged(name)?' on':''))).join('')+
    (role==='audience'?button('Random Pick','random','purple'):'')+'</div></div>';
}

function filterControls(names) {
  const f=filterDraft;
  const choices=(key,values,art=false)=>'<div class="filter-choices '+key+'">'+values.map(value=>{
    const chosen=f[key].includes(value);
    const facilityIcon={'Power Outlet':'location-power',Shelter:'location-shelter'}[value];
    const text=key==='traffic'?{Low:'Small',Medium:'Medium',High:'Large'}[value]:value;
    const label=art?icon(value.toLowerCase())+text:facilityIcon?ui(facilityIcon)+text:text;
    return button(label,'filter-option:'+key+'|'+value,'chip'+(chosen?' on':''),'aria-pressed="'+chosen+'"');
  }).join('')+'</div>';
  return names.map(name=>{
    let content;
    switch(name) {
      case 'Category': content=choices('categories',categories,true); break;
      case 'Time Left':
        content='<div class="time-range">'+timeWheel('minTime',f.minTime)+
          '<span>to</span>'+timeWheel('maxTime',f.maxTime,true)+'</div>'; break;
      case 'Distance': {
        const steps=distanceSteps[role];
        const index=Math.max(0,steps.indexOf(f.distance));
        content='<label class="distance-range"><output>'+distance(steps[index])+'</output>'+
          '<input type="range" name="distance" min="0" max="'+(steps.length-1)+'" step="1" value="'+index+
          '" aria-label="Maximum distance" aria-valuetext="'+distance(steps[index])+'" style="--range-progress:'+(index/(steps.length-1)*100)+'%">'+
          '<span class="range-labels">'+steps.map(n=>'<span>'+distance(n).replace('m',' m').replace('k m','km')+'</span>').join('')+'</span></label>'; break;
      }
      case 'Crowd Size': content=choices('crowds',['Small','Medium','Large']); break;
      case 'Facilities': content=choices('facilities',['Shelter','Power Outlet']); break;
      case 'Foot Traffic': content=choices('traffic',['Low','Medium','High']); break;
      case 'Show restricted locations':
        content='<label class="restriction-toggle"><span>Show restricted locations</span><input type="checkbox" role="switch" name="restricted"'+(f.restricted?' checked':'')+'></label>';break;
    }
    return '<section class="filter-section">'+(name==='Show restricted locations'?'':'<h2>'+name+'</h2>')+content+'</section>';
  }).join('');
}

function timeWheel(key,value,reverse=false) {
  const values=reverse?[...timeSteps].reverse():timeSteps;
  return '<div class="time-wheel" data-time-wheel="'+key+'" data-initial="'+value+'" role="listbox" tabindex="0" aria-label="'+
    (key==='minTime'?'Minimum':'Maximum')+' time left">'+values.map(n=>
    '<div role="option" aria-selected="'+(value===n)+'" data-time-value="'+n+'">'+n+' min</div>').join('')+'</div>';
}

const filterKeys = {'Category':['categories'],'Time Left':['minTime','maxTime'],Distance:['distance'],
  'Crowd Size':['crowds'],Facilities:['facilities'],'Foot Traffic':['traffic'],'Show restricted locations':['restricted']};

function resetIsDisabled() {
  const defaults=defaultFilters();
  const keys=filterScope==='all'?(instrumentContext()?['minTime','maxTime','distance','crowds']:Object.keys(defaults)):filterKeys[filterScope];
  return keys.every(key=>{
    const value=filterDraft[key];
    if(key==='distance') return value===Infinity;
    return Array.isArray(value)?value.length===0:value===defaults[key];
  });
}

function updateResetButton() {
  const reset=document.querySelector('[data-action="filter-reset"]');
  if(reset) reset.disabled=resetIsDisabled();
}

function filterActions() {
  return button('Reset','filter-reset','muted',resetIsDisabled()?'disabled':'')+button('Apply','filter-apply','purple');
}

function bindWheels(wheels,onChoose) {
  for(const wheel of wheels) {
    const options=[...wheel.children];
    const initial=options.findIndex(option=>Number(option.dataset.timeValue)===Number(wheel.dataset.initial));
    wheel.scrollTop=initial*44;
    const choose=()=>{
      const index=Math.max(0,Math.min(options.length-1,Math.round(wheel.scrollTop/44)));
      options.forEach((option,i)=>option.setAttribute('aria-selected',String(i===index)));
      onChoose(wheel,Number(options[index].dataset.timeValue));
    };
    wheel.addEventListener('scroll',choose,{passive:true});
    let drag;
    wheel.addEventListener('pointerdown',event=>{
      if(event.pointerType!=='mouse'||event.button!==0) return;
      drag={id:event.pointerId,y:event.clientY,top:wheel.scrollTop};
      wheel.style.scrollSnapType='none';
      wheel.setPointerCapture(event.pointerId);
      event.preventDefault();
    });
    wheel.addEventListener('pointermove',event=>{
      if(drag?.id!==event.pointerId) return;
      event.preventDefault();
      wheel.scrollTop=drag.top+drag.y-event.clientY;
    });
    const finish=event=>{
      if(drag?.id!==event.pointerId) return;
      drag=undefined;
      wheel.style.scrollSnapType='';
      wheel.scrollTo({top:Math.round(wheel.scrollTop/44)*44,behavior:'smooth'});
      if(wheel.hasPointerCapture(event.pointerId)) wheel.releasePointerCapture(event.pointerId);
    };
    wheel.addEventListener('pointerup',finish);
    wheel.addEventListener('pointercancel',finish);
    wheel.addEventListener('lostpointercapture',finish);
    wheel.addEventListener('keydown',event=>{
      const step={ArrowDown:1,ArrowUp:-1,PageDown:2,PageUp:-2}[event.key];
      if(!step) return;
      event.preventDefault();
      wheel.scrollTo({top:wheel.scrollTop+step*44,behavior:'smooth'});
    });
  }
}

function bindTimeWheels() {
  bindWheels(document.querySelectorAll('[data-time-wheel]'),(wheel,value)=>{
    filterDraft[wheel.dataset.timeWheel]=value;
    updateResetButton();
  });
}

function customDuration() {
  const initial=Math.max(durationLimits.min,Math.min(durationLimits.max,Math.round(draft.minutes/5)*5));
  const parts={hours:Math.floor(initial/60),minutes:initial%60};
  const minuteSteps=Array.from({length:12},(_,i)=>i*5);
  const column=(key,title,values,suffix)=>'<div><h3>'+title+'</h3><div class="time-wheel" data-duration-wheel="'+key+'" data-initial="'+parts[key]+'" role="listbox" tabindex="0" aria-label="'+title+'">'+values.map(n=>'<div role="option" aria-selected="'+(n===parts[key])+'" data-time-value="'+n+'">'+n+suffix+'</div>').join('')+'</div></div>';
  modal('Custom Duration','<div class="duration-picker-content"><div class="duration-wheels">'+column('hours','Hours',[0,1,2,3,4],' h')+column('minutes','Minutes',minuteSteps,' min')+'</div><p class="duration-total" aria-live="polite"></p></div>',
    button('Cancel','close','muted')+button('Apply','apply-duration','purple'),'custom-duration-dialog');
  const update=()=>{
    const total=parts.hours*60+parts.minutes;
    dialog.dataset.durationMinutes=String(total);
    dialog.querySelector('[data-action="apply-duration"]').disabled=total<durationLimits.min||total>durationLimits.max;
    dialog.querySelector('.duration-total').innerHTML='Total duration: <strong>'+(parts.hours?parts.hours+' hr'+(parts.minutes?' ':''):'')+(parts.minutes||!parts.hours?parts.minutes+' min':'')+'</strong>';
  };
  bindWheels(dialog.querySelectorAll('[data-duration-wheel]'),(wheel,value)=>{
    parts[wheel.dataset.durationWheel]=value;
    update();
  });
  update();
}

function filtersPage() {
  return '<div class="content filters-page">'+heading('Filters')+'<div class="filter-scroll">'+filterControls(currentFilterSections())+'</div>'+ 
    '<footer class="filter-actions">'+filterActions()+'</footer></div>';
}

function openFilter(scope) {
  filterScope=scope;
  filterDraft=structuredClone(currentFilters());
  if(scope==='all') move('filters');
  else {
    modal(scope,button(ui('close-filter'),'close','circle panel-close','aria-label="Close filter"')+'<div class="filter-scroll">'+filterControls([scope])+'</div>',filterActions(),'filter-panel');
    bindTimeWheels();
  }
}

function refreshFilterControls() {
  if(page==='filters') {
    const content=screen.querySelector('.filter-scroll');
    const scrollTop=content.scrollTop;
    content.innerHTML=filterControls(currentFilterSections());
    bindTimeWheels();
    content.scrollTop=scrollTop;
    updateResetButton();
  } else {
    const old=dialog.querySelector('.filter-section');
    old.outerHTML=filterControls([filterScope]);
    bindTimeWheels();
    updateResetButton();
  }
}

function commitFilters() {
  if(filterDraft.minTime>filterDraft.maxTime) {
    const max=filterDraft.minTime;
    filterDraft.minTime=filterDraft.maxTime;
    filterDraft.maxTime=max;
  }
  if (instrumentContext()) {
    instrumentFilters=structuredClone(filterDraft);
    if(page==='filters') goBack();
    else {closeModal(); render({preserve:true});}
    return;
  }
  appliedFilters[role]=structuredClone(filterDraft);
  if(category && !filterDraft.categories.includes(category)) category=undefined;
  if(!matching().some(item=>item.id===selected)) selected=undefined;
  if(page==='filters') { if(history.length) history.at(-1).category=category; goBack(); }
  else { closeModal(); render({preserve:true}); }
}

function locationCards(items) {
  return items.length?items.map(item=>locationCard(item,true)).join(''):'<p>No locations found.</p>';
}

function facilityItems(item) {
  const icons = {'Power Outlet':'location-power',Shelter:'location-shelter'};
  return item.facilities.map(name=>'<span>'+ui(icons[name])+' '+name+'</span>').join('');
}

function locationCard(item,inList=false) {
  const cover = areaPhoto(item,'cover');
  const chosen = selected===item.id;
  const title = inList?button(item.name,'select-location:'+item.id,'location-select','tabindex="-1"'):item.name;
  const state = inList?' data-selected="'+chosen+'"':'';
  return '<article class="location-card interactive-card'+(item.restricted?' restricted-card':'')+'"'+state+'>'+button('',(inList?'select-location:':'location:')+item.id,'card-primary-action','aria-label="'+(inList?'Select ':'View ')+item.name+(inList?'':' details')+'"')+'<div class="location-photo">'+cover+
    '<span class="remaining traffic-badge" data-level="'+item.traffic.toLowerCase()+'">'+item.traffic+' Traffic</span></div><h3>'+title+'</h3>'+
    '<p class="location-meta">'+facilityItems(item)+'<span>'+ui('active-location')+' '+distance(item.distance)+'</span></p>'+
    button('More Details '+ui('location-chevron'),'location:'+item.id,'location-detail-link')+
    (chosen?button('Use This Area','setup:'+item.id,'lime wide',item.restricted?'disabled':''):'')+'</article>';
}

function browseSearch() {
  const label=role==='audience'?'Search performances':'Search locations';
  return '<div class="browse-search">'+(role==='performer'&&locationReselection?button(ui('back'),'cancel-location-reselection','circle','aria-label="Back to Performance Setup"'):'')+'<input id="browse-search" type="search" aria-label="'+label+'" autocomplete="off">'+
    button(ui('map-location'),'map-reset','circle','aria-label="Reset map position"')+'</div>';
}

function audienceCards(items) {
  return items.length?items.map(showCard).join(''):'<p>No shows found.</p>';
}

function audienceBrowse(items) {
  const mapView = view==='map';
  const segments = ['map','list'].map(option=>{
    const label = option==='map'?'Map':'List';
    return button('<span class="segment-icon '+option+'-icon" aria-hidden="true"></span>'+label,
      'audience-view:'+option,'segment','aria-pressed="'+(option===view)+'"');
  }).join('');
  return '<div class="audience-browse" data-view="'+view+'">'+
    (mapView?'<div id="map" class="map"></div>':'')+
    '<header class="browse-controls">'+(category?'<div class="browse-category">'+back()+'<h1>'+category+'</h1></div>':'')+
    browseSearch()+filterBar()+'</header>'+
    (mapView?'<div class="map-dock"><div class="map-result">'+(items.length?'':'<p class="no-results">No performances match your filters.</p>')+'</div></div>':
      '<section class="sheet-cards cards" aria-label="Live shows">'+audienceCards(items)+'</section>')+
    '<div class="view-segments" role="group" aria-label="Browse view">'+segments+'</div></div>';
}

function browse() {
  const list = matching();
  if (role==='audience') return audienceBrowse(list);
  const item = list.find(entry=>entry.id===selected);
  const toggle = button(view==='map'?ui('list-view')+' List':'Map '+ui('map-view'),'view','purple view-toggle');
  if (view==='list') return '<div class="browse-list"><header class="browse-controls">'+browseSearch()+filterBar()+'</header>'+
    '<div class="sheet-cards cards">'+locationCards(list)+'</div><div class="list-footer">'+
    button(ui('map-view')+' Map','view','purple map-return')+'</div></div>';
  return '<div class="map-screen performer-browse" data-selected="'+Boolean(item)+'"><div id="map" class="map"></div>'+
    '<header class="browse-controls">'+browseSearch()+filterBar()+'</header>'+
    '<div class="map-dock">'+toggle+'<div class="map-result">'+(item?locationCard(item):list.length?'':'<p>No locations found.</p>')+'</div></div></div>';
}

function drawMap() {
  let container=screen.querySelector('#map');
  const cached=cachedMaps.get(role);
  if(cached && cached!==container) { container.replaceWith(cached); container=cached; }
  container.dataset.role=role;
  mountMap(container,matching().map(item=>role==='audience'?{...item,audience:nCrowd(item)}:item),role,selected,id=>action('marker:'+id),()=>{if (selected) restoreOverview();});
  if (selected) mapSelection(selected,false);
}

function detail() {
  show = findShow(show.id) || show;
  return '<div class="details performer-details"><div class="hero">'+photo(show,'detail')+'<div class="hero-controls">'+back()+heart(show,true)+'</div>'+
    '<div class="badges"><span class="remaining long">'+show.remaining+'min left</span><span class="remaining">Audience: '+nCrowd(show)+'</span></div></div>'+
    '<div class="content"><div class="identity">'+img(performerIconPath(show.avatar,night),'avatar')+'<div><h2>'+show.name+'</h2>'+icon(show.genre.toLowerCase())+' '+instrumentName(show)+'</div></div>'+
    '<p>'+ui('time')+' Perform Time: '+show.time+'<br>'+ui('location-pin')+' '+(show.id==='hubble'?'Near Westmount Park, Montreal, QC, H3Z 2J7':'Near '+show.area.name+', Montréal')+'</p>'+
    '<section class="detail-section about-section"><h2>About Performer</h2><p>'+
    ({hubble:'Guitar melodies and familiar indie favorites, performed in a relaxed outdoor set.',
      newton:'Electronic keyboard textures, gentle rhythms, and an open-air instrumental set.',
      kepler:'A warm saxophone set with jazz melodies and spontaneous improvisation.',
      'your-set':'Guitar melodies and familiar indie favorites, performed in a relaxed outdoor set.'}[show.id])+'</p>'+previewButton(show)+'</section>'+
    '<section class="detail-section direction-section"><h2>Direction</h2>'+button(directionPreview(show),'direction','map-link','aria-label="Direction near '+show.area.name+'"')+'<small class="direction-helper">Click to open map</small></section></div>'+
    '<footer class="detail-actions"><small>Already at the performance?</small>'+
    button(img('refine/check-in-action.svg','action-icon')+'Check In','arrive','mint')+button(img('refine/directions-action.svg','action-icon')+'Get Directions','direction','lime')+'</footer></div>';
}

function mapPreview(location) {
  return img('direction-'+location.id+(night?'-night':'-day')+'.png','mini-map');
}

function directionPreview(item) {
  return '<span class="direction-preview">'+mapPreview(item.area)+
    '<span class="direction-performer">'+img(performerIconPath(item.avatar,night),'avatar')+'</span><small>© OpenStreetMap contributors · OpenFreeMap</small></span>';
}

function ticket() {
  show = findShow(show.id) || show;
  const amounts = [100,200,500];
  const tipChips = amounts.map(cents=>{
    const chosen = !customTip && ticketTip===cents;
    return button(money(cents).replace('.00',''),'tip:'+cents,'chip'+(chosen?' on':''),'aria-pressed="'+chosen+'"');
  }).join('');
  const cover = photo(show,'ticket');
  const stat = (label,art,value) => '<div><span>'+ui(art)+' '+label+'</span><strong>'+value+'</strong></div>';
  const wave = button(img('wave.svg','ticket-icon'),'preview:'+show.id,'ticket-wave',
    'data-preview="'+show.id+'" aria-label="Play song preview"');
  const confirmArt = '<span class="confirm-art"><span class="confirm-hand-layout">'+img('confirm-hand.svg','ticket-icon confirm-hand')+'</span>'+img('confirm-coin.svg','confirm-coin')+'</span>';
  return '<div class="ticket"><header class="ticket-cover" data-performer="'+streetArt[show.id]+'">'+cover+'<div>'+back()+'<h1>'+show.name+'</h1>'+heart(show,true)+'</div></header>'+
    '<div class="ticket-body"><div class="now">'+img('ticket-vinyl.svg','ticket-icon')+'<div><h2>Now Playing</h2><span>'+show.track+'</span></div>'+wave+'</div>'+
    '<div class="ticket-stats">'+stat('Time Left','timer',show.remaining+':00')+stat('Audience','crowd',nCrowd(show))+
    stat('Tips','tips',money((show.id==='your-set'?4850:2300)+(tips[show.id]||0)).replace(/\.00$/,''))+'</div>'+
    '<h2 class="tip-heading">'+img('ticket-cash.svg','ticket-icon')+' Tip Performer</h2><div class="tip-options">'+tipChips+
    button('Custom','custom-tip','chip'+(customTip?' on':''),'aria-pressed="'+customTip+'"')+'</div>'+
    '<p class="selected-tip">'+(ticketTip?'Selected tip: '+money(ticketTip).replace(/\.00$/,'')+' CAD':'')+'</p>'+img('refine/tipping-stamp.svg','ticket-stamp')+'</div>'+
    '<footer>'+img('ticket-perforation.svg','ticket-perforation')+
    button(confirmArt+'Confirm','confirm-tip','lime wide',ticketTip?'':'disabled')+'</footer><svg class="ticket-outline" aria-hidden="true"><path /></svg></div>';
}

function locationDetails() {
  const cover = areaPhoto(area,'cover');
  const preview = mapPreview(area)+areaPhoto(area,'location-map-marker');
  const address = ui('location-address-pin')+'<span><strong>'+area.address+'</strong><small>Click to open map</small></span>'+ui('location-chevron');
  return '<div class="details location-details'+(area.restricted?' restricted-location':'')+'"><div class="hero">'+cover+'<div class="hero-controls">'+back()+'</div><h2>'+area.name+'</h2></div>'+(area.restricted?'<aside class="restriction-note">'+img('refine/restricted-warning.svg','restriction-warning-icon')+'<span>Guitar performances are not permitted here.<br>Please choose another location.</span></aside>':'')+'<div class="content">'+
    '<section class="detail-section"><h2>Location Description</h2><p>'+area.description+'</p></section>'+
    '<section class="detail-section"><h2>Local Rules</h2><p>'+area.rules+'</p></section>'+
    '<section class="detail-section"><h2>Additional Facilities</h2><p class="location-facilities">'+facilityItems(area)+'</p></section>'+
    '<section class="detail-section"><h2>Crowd Activity</h2><p>'+area.activity+'</p></section>'+
    '<section class="detail-section"><h2>Direction</h2>'+button(preview,'direction','map-link','aria-label="Direction near '+area.name+'"')+
    button(address,'direction','location-address')+'</section></div><footer class="location-actions">'+
    button('Use This Area','setup:'+area.id,'lime wide',area.restricted?'disabled':'')+'</footer></div>';
}

function beginLocationReselection() {
  if(role!=='performer'||page!=='setup'||!draft) return;
  const currentArea=areas.find(item=>item.id===draft.area);
  locationReselection={depth:history.length,area:currentArea,scrollTop:screen.scrollTop,view,selected,search};
  if(!matching().some(item=>item.id===currentArea.id)) {
    locationReselection.filters=structuredClone(appliedFilters.performer);
    appliedFilters.performer=defaultFilters();
  }
  move('browse',{before:()=>{area=currentArea;selected=currentArea.id;view='map';search='';}});
}

function finishLocationReselection(item) {
  if(!locationReselection||item?.restricted) return;
  const context=locationReselection;
  if(item) draft.area=item.id;
  area=areas.find(value=>value.id===draft.area);
  history.length=context.depth;
  view=context.view;
  selected=item?item.id:context.selected;
  search=context.search;
  if(context.filters) appliedFilters.performer=context.filters;
  locationReselection=null;
  page='setup';
  render();
  screen.scrollTop=context.scrollTop;
  animatePage('back');
}

function scheduleDate(timestamp) {
  const date = new Date(timestamp);
  const pad = n => String(n).padStart(2,'0');
  return [date.getFullYear(),pad(date.getMonth()+1),pad(date.getDate())].join('/');
}

function createDraft(item,set) {
  if(!item || item.restricted) return;
  area = item;
  const demoStart = new Date();
  demoStart.setDate(demoStart.getDate()+1);
  demoStart.setHours(16,20,0,0);
  draft = set?{...set,mode:'later'}:{area:item.id,starts:+demoStart,minutes:45,mode:'now'};
  move('setup');
}

function setup() {
  const start = draft.mode==='now'?Date.now():draft.starts;
  const date = scheduleDate(draft.starts);
  return '<div class="setup">'+heading('Performance Detail')+
    '<section><h2>Location</h2>'+button(mapPreview(area)+'<span class="area-radius">'+areaPhoto(area,'area-avatar')+'</span>','reselect-location','area-preview setup-location-map','aria-label="Change performance location"')+
    '<p>'+button(ui('location-pin')+' Near '+area.name+', Montréal<br><small>Only an approximate area will be visible to the audience.</small>','reselect-location','setup-location-info')+'</p></section>'+
    '<section><h2>Performance Time</h2><div class="setup-tabs">'+['now','later'].map(mode=>
    button(mode==='now'?'Start Now':'Schedule Later','mode:'+mode,draft.mode===mode?'on':'','aria-pressed="'+(draft.mode===mode)+'"'+(draft.id&&mode==='now'?' disabled':''))).join('')+'</div>'+
    (draft.mode==='later'?'<dl class="schedule-fields"><div><dt>Start Date</dt><dd>'+ui('schedule-calendar')+date+'</dd></div>'+
    '<div><dt>Start Time</dt><dd>'+clock(draft.starts)+'</dd></div></dl>':'')+
    '<div class="durations">'+[30,45,60].map(minutes=>button('<strong>'+minutes+'</strong> '+'<span class="duration-indicator" aria-hidden="true"></span>'+'<small>minutes</small>','duration:'+minutes,draft.minutes===minutes?'on':'','aria-pressed="'+(draft.minutes===minutes)+'"')).join('')+'</div>'+
    button(([30,45,60].includes(draft.minutes)?'Custom Duration':'Custom Duration · '+draft.minutes+' minutes')+' '+ui('chip-chevron'),'custom-duration','custom-duration')+
    '<div class="times"><span>Starts: '+clock(start)+'</span><span>Ends: '+clock(start+draft.minutes*60000)+'</span></div></section>'+
    '<section><div class="section-heading"><div><h2>Audience Preview</h2><small>what the audience will see about you</small></div>'+button(ui('edit')+' Edit','audience-preview','chip setup-edit')+'</div>'+
    '<article class="show-card setup-preview"><div class="show-image">'+photo(shows[0])+img(performerIconPath('guitar-avatar',night),'avatar')+'</div><strong>'+shows[0].name+'</strong>'+
    '<div>Perform Time: '+clock(start)+' - '+clock(start+draft.minutes*60000)+' · '+day(start)+'</div><div class="show-actions">'+icon('guitar')+' Guitar <span class="preview"><span class="preview-content">'+
    ui('play')+' <span>'+shows[0].track+' <small>15s</small></span></span></span></div></article></section>'+
    '<footer class="setup-actions">'+(draft.id?button('Cancel','cancel-set','muted'):'')+
    button(draft.mode==='now'?'Confirm Performance':'Schedule Performance','confirm-set','lime')+'</footer></div>';
}

function activePage() {
  const item = areas.find(value=>value.id===active.area);
  const disconnected = offline();
  const status = disconnected?'OFFLINE | Updates paused':'LIVE | Visible to audience';
  const tipTotal = disconnected ? active.lastSyncedTips ?? liveTips() : liveTips();
  const pending = active.pending || 0;
  const feedback = active.localAdjustment===15?'+15 minutes added locally':
    active.localAdjustment===-15?'15 minutes removed locally':'Duration adjusted locally';
  const controls = confirmingEnd && !disconnected
    ? '<section class="end-inline" aria-label="Confirm ending your set"><h2>This will end your set</h2>'+
      button('Keep Performing','keep-performing','purple wide')+button('End Performance','end-confirm','wide confirm-end')+'</section>'
    : '<div class="duration-actions">'+button('+15 MINUTES','adjust:15','lime')+
      button('-15','adjust:-15','muted')+'</div>'+button('End Set','end-set','end-set');
  return '<div class="active"><header>'+button(ui(disconnected?'offline-status':'live-status')+' '+status,'offline','status '+(disconnected?'warning':'lime'),'aria-label="'+status+'; switch connection mode"')+
    (disconnected?'<p class="offline-helper">Your timer still works. Changes will sync when reconnected.</p>':'')+
    '<div class="active-location">'+ui('active-location')+' '+item.name+'</div></header>'+
    '<div class="timer"><strong>TIME REMAINING</strong><output id="countdown"></output><div id="active-end"></div>'+
    (disconnected&&pending?'<div class="local-sync" role="status">'+(active.localAdjustment!==undefined?'<strong>'+feedback+'</strong>':'')+
      '<p>'+pending+(pending===1?' change':' changes')+' pending sync</p></div>':'')+'</div>'+
    '<div class="active-metrics">'+(!disconnected&&!confirmingEnd?'<p class="active-audience">'+ui('live-audience')+' Audience: '+nCrowd({...shows[0],id:'your-set'})+'</p>':'')+
    '<p class="active-tips"><span>'+ui('active-tip-jar')+' Tips This Set</span><strong>'+money(tipTotal)+'</strong></p>'+
    (disconnected?'<p class="last-sync">Last updated at '+clock(active.lastSync||active.starts)+'</p>':'')+'</div>'+controls+'</div>';
}

function liveTips() {
  return 4850+(tips['your-set']||0);
}

function receiptView() {
  const item=areas.find(value=>value.id===receipt.area);
  const seconds=Math.max(0,Math.round((receipt.ends-receipt.starts)/1000));
  const duration=seconds<60?seconds+' sec':Math.floor(seconds/60)+' min';
  const pendingEnd=read('pending-end',null);
  return '<div class="receipt-page"><header class="receipt-navigation">'+button(ui('back'),'receipt-return','circle','aria-label="Back"')+'</header><div class="receipt"><div class="receipt-body"><h1>'+ui('refine/complete-check')+' SET COMPLETE!</h1>'+
    '<p class="receipt-sub">'+day(receipt.starts)+' · '+item.name+'</p>'+
    (pendingEnd?.receiptId===receipt.id?'<p class="receipt-sub">'+pendingEnd.changes+' '+(pendingEnd.changes===1?'change':'changes')+' pending sync, including the end update.</p>':'')+
    '<section class="receipt-tips"><strong>TOTAL TIPS</strong><b>'+money(receipt.tips)+' CAD</b></section>'+
    '<div class="receipt-stats"><div>'+ui('refine/receipt-audience')+'<strong>'+receipt.checkins+'</strong><span>Audience Check-ins</span></div>'+
    '<div>'+ui('refine/receipt-duration')+'<strong>'+duration+'</strong><span>Performance Duration</span></div></div>'+
    '<dl class="receipt-summary"><div><dt>Peak Audience</dt><dd>'+receipt.peak+'</dd></div>'+
    '<div><dt>Start Time</dt><dd>'+clock(receipt.starts)+'</dd></div><div><dt>End Time</dt><dd>'+clock(receipt.ends)+'</dd></div></dl>'+
    img('refine/stamp.svg','receipt-stamp-reservation')+img('refine/stamp.svg','receipt-stamp')+'<h2>THANK YOU</h2>'+img('refine/barcode.svg','receipt-barcode')+'</div>'+
    '<footer>'+button('Return','receipt-return','lime wide')+'</footer><svg class="receipt-outline" aria-hidden="true"><path /></svg></div></div>';
}

function pastSets() {
  return '<div class="content">'+heading('Past Set')+'<div class="past-sets">'+receipts.map(set=>{
    const item=areas.find(value=>value.id===set.area);
    return button(areaPhoto(item,'area-avatar')+'<span><strong>'+item.name+'</strong><small>'+day(set.starts)+' · '+clock(set.starts)+'</small></span>'+
      ui('next-chevron'),'receipt:'+set.id,'set-card');
  }).join('')+'</div></div>';
}

const ticketOutlineObserver = new ResizeObserver(([{target}])=>{
  const {width:w,height:h}=target.getBoundingClientRect();
  if(target.classList.contains('receipt')) {
    target.querySelector('.receipt-outline path').setAttribute('d',
      `M 30 .5 H ${w-30} L ${w-.5} 30 V ${h-30} L ${w-30} ${h-.5} H 30 L .5 ${h-30} V 30 Z`);
    return;
  }
  const seam=h-target.querySelector('footer').offsetHeight;
  const bottom=15, notch=15;
  const left=.5, right=w-.5, end=h-.5;
  target.querySelector('.ticket-outline path').setAttribute('d',
    `M ${right} ${target.querySelector('.ticket-cover').offsetHeight}
    V ${seam-notch} A ${notch} ${notch} 0 0 0 ${right} ${seam+notch}
    V ${h-bottom} A ${bottom} ${bottom} 0 0 0 ${w-bottom} ${end}
    H ${bottom} A ${bottom} ${bottom} 0 0 0 ${left} ${h-bottom}
    V ${seam+notch} A ${notch} ${notch} 0 0 0 ${left} ${seam-notch}
    V ${target.querySelector('.ticket-cover').offsetHeight}`);
});

function rolePageKey() {
  const data=page==='home'?[scheduled,receipts,Boolean(active)]:
    page==='discover'?[[...favorite],attendance,tips,published,Math.floor(Date.now()/60000)]:[];
  return JSON.stringify([role,page,night,data]);
}

function switchRole(nextRole) {
  if(nextRole===role) { setRoleExpanded(false,true); return; }
  const selector=screen.querySelector('#role-selector');
  selector.dataset.expanded='false';
  selector.inert=true;
  screen.querySelector('[data-action="role"]').setAttribute('aria-expanded','false');
  const key=rolePageKey();
  const fragment=document.createDocumentFragment();
  fragment.append(...screen.childNodes);
  rolePages.set(key,fragment);
  while(rolePages.size>8) rolePages.delete(rolePages.keys().next().value);
  roleExpanded=false;
  const destination=page==='profile'?'profile':nextRole==='audience'?'discover':'home';
  role=nextRole;
  page=destination;
  pendingRolePage=rolePages.get(rolePageKey());
  rolePages.delete(rolePageKey());
  save('role',role);
  player.stop();
  topLevel(destination);
  animatePage('tab');
}

function render({preserve=false}={}) {
  const oldMap=screen.querySelector('#map');
  if(oldMap) cachedMaps.set(oldMap.dataset.role,oldMap);
  const scroll = screen.scrollTop;
  const rowPositions = preserve ? Array.from(screen.querySelectorAll('.carousel, .chips'),row=>row.scrollLeft) : [];
  const listScroll = screen.querySelector('.sheet-cards')?.scrollTop || 0;
  document.documentElement.dataset.theme = night?'night':'day';
  const tabs = ['discover','home','browse','favorite','profile','filters'];
  nav.hidden = !tabs.includes(page);
  const nextNavigation = navigation[role].map(tab=>{
    const activeTab = tab.page===page || page==='filters'&&tab.page==='browse';
    const name = role==='performer'&&tab.page!=='home'?'performer-'+tab.page:'nav-'+tab.page;
    const idleName = ['home','discover'].includes(tab.page)?name+'-idle':name;
    const activeName = ['home','discover'].includes(tab.page)?name:name+'-active';
    const fill = activeTab && role==='audience' && tab.page!=='discover'
      ? img(name+'-fill.svg','nav-fill '+tab.page) : '';
    const art = '<span class="nav-art">'+fill+img((activeTab?activeName:idleName)+'.svg','icon')+'</span>';
    return button(art+tab.label,'tab:'+tab.page,activeTab?'on':'',activeTab?'aria-current="page"':'');
  }).join('');
  if(nextNavigation!==navigationMarkup) { nav.innerHTML=nextNavigation; navigationMarkup=nextNavigation; }
  const views = {discover,instrument:instrumentPage,home,browse,profile,upcoming,detail,ticket,location:locationDetails,setup,active:activePage,filters:filtersPage,receipt:receiptView,past:pastSets,
    nearby:()=>showList('Live near You',allShows()),recommended:()=>showList('Recommend for You',[...allShows()].sort((a,b)=>a.distance-b.distance)),
    favorite:()=>showList('Favorite',allShows().filter(item=>favorite.has(item.id)))};
  ticketOutlineObserver.disconnect();
  if(pendingRolePage) {
    screen.replaceChildren(pendingRolePage);
    pendingRolePage=undefined;
  } else screen.innerHTML=views[page]();
  if (page==='ticket'||page==='receipt') ticketOutlineObserver.observe(screen.querySelector('.ticket,.receipt'));
  if (page==='browse') screen.querySelector('#browse-search').value = search;
  if (page==='browse' && view==='map') drawMap();
  if (page==='active') updateTimer();
  if (preserve) {
    screen.scrollTop = scroll;
    screen.querySelectorAll('.carousel, .chips').forEach((row,index)=>{row.scrollLeft = rowPositions[index] || 0;});
    const cards = screen.querySelector('.sheet-cards');
    if (cards) cards.scrollTop = listScroll;
  }
  updatePreviews();
  if(page==='filters') bindTimeWheels();
}

function syncPerformance() {
  if (offline()) return;
  if (active) {
    active.pending = 0;
    delete active.localAdjustment;
    active.lastSyncedTips = liveTips();
    active.lastSync = Date.now();
    save('active',active);
  }
  published = active && {...active};
  save('published',published);
  save('pending-end',null);
}

function setOnlineState() {
  if (offline()) confirmingEnd=false;
  else if (dialog.open && dialog.classList.contains('offline-end-dialog')) {
    closeModal();
    confirmingEnd=true;
  }
  syncPerformance();
  if (['active','home','receipt'].includes(page)) render({preserve:true});
}

function updateTimer() {
  if (!active) return;
  const remaining = Math.max(0,Math.ceil((active.ends-Date.now())/1000));
  if (!remaining) {
    endPerformance();
    return;
  }
  const output = document.querySelector('#countdown');
  if (!output) return;
  const text=Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0');
  if(output.value!==text) output.value=text;
  const ending=document.querySelector('#active-end');
  const label='Ends at '+clock(active.ends);
  if(ending.textContent!==label) ending.textContent=label;
}

function endPerformance() {
  if(!active) return;
  const endedAt=Math.min(Date.now(),active.ends);
  receipt={id:crypto.randomUUID(),area:active.area,starts:active.starts,ends:Math.max(active.starts,endedAt),
    tips:offline()?active.lastSyncedTips??liveTips():liveTips(),
    checkins:(active.checkins??36)+(attendance['your-set']?1:0),peak:(active.peak??23)+(attendance['your-set']?1:0)};
  receipts=[receipt,...receipts];
  save('receipts',receipts);
  if (offline() && active) {
    save('pending-end',{receiptId:receipt.id,area:active.area,ends:Date.now(),changes:(active.pending||0)+1});
  }
  confirmingEnd=false;
  if (dialog.open && dialog.classList.contains('offline-end-dialog')) closeModal();
  active = null;
  save('active',null);
  syncPerformance();
  if (page==='active') {
    receiptFromEnd=true;
    move('receipt',{replace:true});
  }
}

function submitSet() {
  if (draft.mode==='later') {
    const set = {...draft,id:draft.id||crypto.randomUUID()};
    scheduled = [...scheduled.filter(item=>item.id!==set.id),set];
    save('scheduled',scheduled);
    topLevel('home');
    return;
  }
  if (active) {
    modal('Performance already active','<p>End the current set before starting a new performance.</p>');
    return;
  }
  if(area.restricted) return;
  const starts = Date.now();
  delete attendance['your-set'];
  delete tips['your-set'];
  save('attendance',attendance);
  save('tips',tips);
  active = {area:draft.area,starts,ends:starts+draft.minutes*60000,pending:offline()?1:0,lastSync:starts,lastSyncedTips:liveTips(),checkins:36,peak:23};
  save('active',active);
  syncPerformance();
  move('active',{replace:true});
}

function numericDialog(title,label,id,min,max,step,apply) {
  modal(title,'<form id="numeric-form" data-submit="'+apply+'"><label>'+label+'<input required id="'+id+'" type="number" inputmode="decimal" min="'+min+'" max="'+max+'" step="'+step+'"></label></form>',
    button('Cancel','close','muted')+button('Apply',apply,'purple'));
}

function mapSelection(id,smooth=true) {
  const map = document.querySelector('#map');
  const result = document.querySelector('.map-result');
  if (!map||!result) return;
  const item = matching().find(entry=>entry.id===id);
  if (!item) return;
  const afterCamera = role==='audience' && smooth && !selected;
  selected = id;
  result.innerHTML = role==='audience'?showCard(item):locationCard(item);
  if (afterCamera) result.firstElementChild.classList.add('after-camera');
  const browse = screen.querySelector('.audience-browse, .performer-browse');
  if (browse) browse.dataset.selected='true';
  const audienceMap = role==='audience';
  centerMarker(id,audienceMap?result.offsetHeight+55:result.parentElement.offsetHeight,smooth,
    audienceMap?result.getBoundingClientRect().top-map.getBoundingClientRect().top:null);
  updatePreviews();
}

function restoreOverview() {
  selected=undefined;
  const browse=screen.querySelector('.audience-browse, .performer-browse');
  if (browse) {
    delete browse.dataset.selected;
    browse.querySelector('.map-result').innerHTML=matching().length?'':'<p class="no-results">No '+(role==='audience'?'performances':'locations')+' match your filters.</p>';
  }
  if (role==='performer' && search) {
    search='';
    screen.querySelector('#browse-search').value='';
    if (view==='map') drawMap();
  } else if (view==='map') resetMap();
  if (role==='performer' && view==='list') screen.querySelector('.browse-list .cards').innerHTML=locationCards(matching());
}

function action(command) {
  const separator = command.indexOf(':');
  const type = separator<0?command:command.slice(0,separator);
  const value = separator<0?'':command.slice(separator+1);
  switch (type) {
    case 'tab': topLevel(value); return;
    case 'go': move(value); return;
    case 'back':
      if(locationReselection&&page==='browse') finishLocationReselection();
      else goBack();
      return;
    case 'reselect-location': beginLocationReselection(); return;
    case 'cancel-location-reselection': finishLocationReselection(); return;
    case 'close': closeModal(); return;
    case 'soon': comingSoon(); return;
    case 'profile-info': {
      const information=profileInformation[value];
      if(information) modal(information[0],'<p>'+information[1]+'</p>');
      return;
    }
    case 'role':
      setRoleExpanded(!roleExpanded);
      return;
    case 'switch': switchRole(value); return;
    case 'theme':
      night=!night;
      save('night',night);
      break;
    case 'favorite':
      favorite.has(value)?favorite.delete(value):favorite.add(value);
      save('favorite',[...favorite]);
      break;
    case 'preview': {
      const item = findShow(value);
      if (item) player.toggle(item);
      return;
    }
    case 'category': {
      move('instrument',{before:()=>{
        selectedInstrument=value;
        instrumentFilters=defaultFilters();
      }});
      return;
    }
    case 'instrument-map':
      appliedFilters.audience={...structuredClone(instrumentFilters),categories:[selectedInstrument]};
      topLevel('browse','forward');
      return;
    case 'audience-view':
      if (view===value) return;
      view=value;
      render({preserve:true});
      screen.querySelector('.segment[aria-pressed="true"]').focus({preventScroll:true});
      return;
    case 'view':
      view=view==='map'?'list':'map';
      screen.scrollTop=0;
      break;
    case 'filter': openFilter(value); return;
    case 'filter-option': {
      const [key,option]=value.split('|');
      const values=filterDraft[key];
      filterDraft[key]=values.includes(option)?values.filter(item=>item!==option):[...values,option];
      const container=page==='filters'?screen:dialog;
      for(const control of container.querySelectorAll('[data-action^="filter-option:"]')) {
        const [controlKey,controlValue]=control.dataset.action.slice('filter-option:'.length).split('|');
        if(controlKey!==key) continue;
        const chosen=filterDraft[key].includes(controlValue);
        control.classList.toggle('on',chosen);
        control.setAttribute('aria-pressed',String(chosen));
      }
      updateResetButton();
      return;
    }
    case 'filter-reset':
      if(filterScope==='all') filterDraft=defaultFilters();
      else {
        const keys=filterKeys[filterScope];
        const defaults=defaultFilters();
        keys.forEach(key=>{filterDraft[key]=defaults[key];});
      }
      refreshFilterControls();
      return;
    case 'filter-apply': commitFilters(); return;
    case 'receipt':
      receipt=receipts.find(set=>set.id===value);
      if(!receipt) return;
      receiptFromEnd=false;
      receiptOriginScroll=screen.scrollTop;
      move('receipt');
      return;
    case 'receipt-return':
      if(receiptFromEnd) topLevel('home');
      else { goBack(); screen.scrollTop=receiptOriginScroll; }
      return;
    case 'random': {
      const matches=matching();
      if(!matches.length) return;
      const candidates=matches.length>1?matches.filter(item=>item.id!==selected):matches;
      const chosen=candidates[Math.floor(Math.random()*candidates.length)];
      if(view!=='map') { view='map'; selected=undefined; render({preserve:true}); }
      mapSelection(chosen.id);
      return;
    }
    case 'marker': mapSelection(value); return;
    case 'select-location': {
      if(role!=='performer'||page!=='browse'||view!=='list'||!matching().some(item=>item.id===value)) return;
      selected=value;
      const list=screen.querySelector('.browse-list .cards');
      const scrollTop=list.scrollTop;
      list.innerHTML=locationCards(matching());
      list.scrollTop=scrollTop;
      list.querySelector('.location-card[data-selected="true"] .location-select')?.focus({preventScroll:true});
      return;
    }
    case 'map-reset': restoreOverview(); return;
    case 'details':
      move('detail',{before:()=>{show=findShow(value);}});
      break;
    case 'direction':
      modal('Directions','<p>'+(role==='audience'?"This feature would show a route to the performer's approximate location.":'This feature would show directions to the selected performance location.')+'</p>');
      return;
    case 'arrive':
      attendance[show.id]=true;
      save('attendance',attendance);
      ticketTip=0;
      customTip=false;
      move('ticket');
      return;
    case 'tip':
      ticketTip=Number(value);
      customTip=false;
      break;
    case 'custom-tip': numericDialog('Custom tip','Amount (CAD)','amount',1,500,.01,'apply-tip'); return;
    case 'apply-tip': {
      const amount=document.querySelector('#amount');
      if (!amount.reportValidity()) return;
      ticketTip=Math.round(amount.valueAsNumber*100);
      customTip=true;
      closeModal();
      break;
    }
    case 'confirm-tip':
      if (!ticketTip) return;
      tips[show.id]=(tips[show.id]||0)+ticketTip;
      save('tips',tips);
      ticketTip=0;
      customTip=false;
      render({preserve:true});
      modal('Tip Confirmed','<p>Thanks for supporting '+show.name+'!</p>');
      return;
    case 'audience-preview':
      if(role==='performer'&&page==='setup'&&draft) modal('Edit Audience Card','<p>This button would let you edit the information shown on your audience-facing card. You can already see a preview of the card below.</p>');
      return;
    case 'place': topLevel('browse','forward'); return;
    case 'location':
      move('location',{before:()=>{area=areas.find(item=>item.id===value);}});
      break;
    case 'setup': {
      const item=areas.find(entry=>entry.id===value);
      if(!item||item.restricted) return;
      if(locationReselection) finishLocationReselection(item);
      else createDraft(item);
      return;
    }
    case 'edit': {
      const set=scheduled.find(item=>item.id===value);
      createDraft(areas.find(item=>item.id===set.area),set);
      return;
    }
    case 'mode': draft.mode=value; break;
    case 'duration': draft.minutes=Number(value); break;
    case 'custom-duration': customDuration(); return;
    case 'apply-duration': {
      const minutes=Number(dialog.dataset.durationMinutes);
      if(!Number.isInteger(minutes)||minutes<durationLimits.min||minutes>durationLimits.max||minutes%5!==0) return;
      draft.minutes=minutes;
      closeModal();
      break;
    }
    case 'confirm-set': submitSet(); return;
    case 'cancel-set':
      modal('Cancel Scheduled Performance?',
        '<p>This will remove the performance from your upcoming sets.</p>',
        button('Keep Performance','close','lime wide')+button('Cancel Performance','cancel-confirm','wide confirm-end'),
        'confirmation-dialog');
      return;
    case 'cancel-confirm':
      scheduled=scheduled.filter(set=>set.id!==draft.id);
      save('scheduled',scheduled);
      closeModal();
      topLevel('home');
      return;
    case 'offline':
      simulatedOffline=!offline();
      save('offline',simulatedOffline);
      setOnlineState();
      screen.querySelector('[data-action="offline"]')?.focus({preventScroll:true});
      return;
    case 'adjust': {
      const previous = active.ends;
      active.ends=Math.max(Date.now()+60000,previous+Number(value)*60000);
      if (offline()) {
        active.pending=(active.pending||0)+1;
        active.localAdjustment=(active.ends-previous)/60000;
        active.lastSyncedTips ??= liveTips();
      }
      save('active',active);
      syncPerformance();
      break;
    }
    case 'end-set':
      if (offline()) {
        modal('End Set While Offline?',
          '<p>Your timer will stop on this device, but your performance may <em>still appear on the audience map</em> until the end update is synced.</p>',
          button('Keep Performing','close','lime wide')+button('End Set','end-confirm','wide offline-end-neutral'),
          'confirmation-dialog offline-end-dialog');
        return;
      }
      confirmingEnd=true;
      render({preserve:true});
      screen.querySelector('[data-action="keep-performing"]').focus();
      return;
    case 'keep-performing':
      confirmingEnd=false;
      render({preserve:true});
      screen.querySelector('[data-action="end-set"]').focus();
      return;
    case 'end-confirm':
      if (dialog.open) closeModal();
      endPerformance();
      return;
  }
  render({preserve:true});
}

// Capture outside taps before background actions, including the unused navigation
// strip beneath category sheets. Keep Browse's exposed-map behavior unchanged.
modalOverlay.parentElement.addEventListener('click',event=>{
  if(!dialog.open || !dialog.classList.contains('filter-panel') || dialog.contains(event.target) ||
    !(page==='instrument' || page==='browse' && view==='map' && event.target===modalOverlay)) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  closeModal();
},true);

dialog.addEventListener('keydown',event=>{
  if (event.key==='Escape') {
    event.preventDefault();
    closeModal();
  }
  if (event.key!=='Tab') return;
  const controls = [...dialog.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href], [tabindex="0"]')];
  const first=controls[0], last=controls.at(-1);
  if (event.shiftKey && document.activeElement===first) {
    event.preventDefault();
    last?.focus();
  } else if (!event.shiftKey && document.activeElement===last) {
    event.preventDefault();
    first?.focus();
  }
});

enableDragScroll(screen);

document.addEventListener('keydown',event=>{
  if (event.key==='Escape' && roleExpanded && !dialog.open) setRoleExpanded(false,true);
});
document.addEventListener('click',event=>{
  if (roleExpanded && !event.target.closest('#role-selector, [data-action="role"]')) setRoleExpanded(false);
  const control=event.target.closest('[data-action]');
  if (control && !control.disabled) action(control.dataset.action);
});
document.addEventListener('submit',event=>{
  event.preventDefault();
  if (event.target.dataset.submit) action(event.target.dataset.submit);
});
document.addEventListener('input',event=>{
  const input=event.target;
  if(!input.closest('.filter-section') || !filterDraft) return;
  if(input.name==='distance') {
    filterDraft.distance=distanceSteps[role][Number(input.value)];
    input.style.setProperty('--range-progress',Number(input.value)/(distanceSteps[role].length-1)*100+'%');
    input.setAttribute('aria-valuetext',distance(filterDraft.distance));
    input.closest('label').querySelector('output').textContent=distance(filterDraft.distance);
    updateResetButton();
  }
});
document.addEventListener('change',event=>{
  const input=event.target;
  if(!input.closest('.filter-section') || !filterDraft) return;
  if(input.name==='restricted') filterDraft.restricted=input.checked;
  else if(['minTime','maxTime'].includes(input.name)) filterDraft[input.name]=Number(input.value);
  updateResetButton();
});
// One delegated listener updates the edge fade without rebuilding the toolbar.
screen.addEventListener('scroll',event=>{
  const row=event.target;
  if(row instanceof Element && row.matches('.browse-controls .chips, .instrument-page .chips')) {
    row.style.setProperty('--filter-edge-fade',Math.min(24,row.scrollLeft)+'px');
  }
},true);
screen.addEventListener('input',event=>{
  if (event.target.id!=='browse-search') return;
  search=event.target.value;
  selected=undefined;
  const items=matching();
  if (role==='performer') {
    const list=screen.querySelector('.browse-list .cards');
    if (list) list.innerHTML=locationCards(items);
    else {
      const browse=screen.querySelector('.performer-browse');
      delete browse.dataset.selected;
      browse.querySelector('.map-result').innerHTML=items.length?'':'<p>No locations found.</p>';
      drawMap();
    }
    return;
  }
  if (view==='list') {
    const cards=screen.querySelector('.sheet-cards');
    cards.innerHTML=audienceCards(items);
    cards.scrollTop=0;
  } else {
    restoreOverview();
    drawMap();
  }
  updatePreviews();
});
window.addEventListener('resize',()=>{
  if (roleExpanded) alignRolePointer();
  if (page==='browse' && role==='audience' && view==='map' && selected) mapSelection(selected,false);
});
window.addEventListener('online',setOnlineState);
window.addEventListener('offline',setOnlineState);
setInterval(updateTimer,1000);
updateTimer();
syncPerformance();
render();

// Decode common role-switch assets during idle time without delaying the first screen.
const warmAssets=()=>{
  const paths=['role-audience','role-performer','role-audience-night','role-performer-night',
    'nav-home','nav-home-idle','nav-discover','nav-discover-idle','nav-browse','nav-profile','nav-favorite',
    'performer-avatar','profile'];
  for(const name of paths) {
    const image=new Image();
    image.src='assets/'+name+(name.includes('avatar')||name==='profile'?'.png':'.svg');
    image.decode().catch(()=>{});
  }
};
if('requestIdleCallback' in window) requestIdleCallback(warmAssets,{timeout:1500});
else setTimeout(warmAssets,300);
