/* BRUH CASES — rendering, interface helpers and navigation */
function setSaveToolsStatus(message){
 const status=document.getElementById("saveToolsStatus");
 if(status)status.textContent=message;
}

function exportGameSave(){
 try{
  const snapshot=JSON.parse(JSON.stringify(state));
  const payload={format:"BRUH_CASES_SAVE",version:1,exportedAt:new Date().toISOString(),state:snapshot};
  const blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"});
  const url=URL.createObjectURL(blob),link=document.createElement("a");
  link.href=url;link.download="bruh-cases-save-"+new Date().toISOString().slice(0,10)+".json";
  document.body.appendChild(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
  setSaveToolsStatus("Резервная копия подготовлена. Сохрани скачанный JSON-файл в надёжном месте.");
 }catch(error){
  setSaveToolsStatus("Не удалось создать резервную копию: "+String(error?.message||error));
 }
}

async function importGameSaveFile(file){
 if(!file)return;
 try{
  if(file.size>2*1024*1024)throw new Error("Файл больше допустимых 2 МБ.");
  const payload=JSON.parse(await file.text()),candidate=payload?.state;
  if(!payload||payload.format!=="BRUH_CASES_SAVE"||payload.version!==1||!candidate||typeof candidate!=="object"||Array.isArray(candidate))throw new Error("Это не файл резервной копии BRUH CASES.");
  const schema=Number(candidate.schemaVersion),balance=Number(candidate.balance);
  if(!Number.isInteger(schema)||schema<1||schema>3)throw new Error("Версия сохранения не поддерживается.");
  if(!Number.isSafeInteger(balance)||balance<0)throw new Error("В сохранении некорректный баланс.");
  if(!Array.isArray(candidate.inventory)||candidate.inventory.length>10000)throw new Error("В сохранении некорректный инвентарь.");
  const invalidItem=candidate.inventory.some(item=>{
   if(Number.isSafeInteger(item))return item<0||item>=catalog.length;
   return !(item&&typeof item==="object"&&typeof item.name==="string"&&Number.isFinite(Number(item.value)));
  });
  if(invalidItem)throw new Error("В сохранении обнаружены неизвестные предметы.");
  if(!window.confirm("Импорт заменит текущий прогресс BRUH CASES. Перед заменой будет создана локальная резервная копия. Продолжить?"))return;
  const previous=localStorage.getItem("bruhDemo");
  if(previous)localStorage.setItem("bruhDemoPreImportBackup",previous);
  candidate.syncUpdatedAt=Date.now();
  localStorage.setItem("bruhDemo",JSON.stringify(candidate));
  setSaveToolsStatus("Сохранение проверено и импортировано. Перезапускаем игру…");
  window.location.reload();
 }catch(error){
  setSaveToolsStatus("Импорт отменён: "+String(error?.message||error));
 }
}

function renderProfile(){
 const tg=window.Telegram?.WebApp?.initDataUnsafe?.user;
 const name=tg?(tg.first_name||"Игрок")+(tg.last_name?" "+tg.last_name:""):"Игрок BRUH";
 const handle=tg?.username?"@"+tg.username:"Локальный профиль";
 document.getElementById("profileName").textContent=name;
 document.getElementById("profileHandle").textContent=handle+(tg?.id?" • Telegram":" • данные только в этом браузере");
 const avatar=document.getElementById("profileAvatar");avatar.textContent=(tg?.first_name||"B").trim().charAt(0).toUpperCase();
 document.getElementById("profileScore").textContent=bruhScore().toLocaleString("ru-RU");renderPlayerProgression();
 const showcase=state.inventory.map(id=>catalog[id]).filter(Boolean).sort((a,b)=>b.value-a.value).slice(0,3);
 const showcaseGrid=document.getElementById("profileShowcaseGrid");
 document.getElementById("profileShowcaseCount").textContent=state.inventory.length+" в инвентаре";
 showcaseGrid.innerHTML=showcase.length?showcase.map((item,i)=>'<article class="profile-showcase-item bruh-skin-card rarity-'+item.rarity+'">'+skinCardBody(item,{status:"ТОП "+(i+1),priceLabel:"СТОИМОСТЬ"})+'</article>').join(""):'<div class="inventory-empty">Витрина пока пуста. Открой кейс и найди свой первый предмет!</div>'
 document.getElementById("profileCases").textContent=state.stats.cases;
 document.getElementById("profileUpgrades").textContent=state.stats.upgrades;
 document.getElementById("profileWins").textContent=state.stats.wins;
 document.getElementById("profileSales").textContent=state.stats.sales;
 const winRate=state.stats.upgrades?Math.round(state.stats.wins/state.stats.upgrades*100):0;
 document.getElementById("profileBreakdown").innerHTML=[["Успешность апгрейдов",winRate+"%"],["Поражения",state.stats.losses],["Предметов в инвентаре",state.inventory.length],["Стоимость инвентаря",state.inventory.reduce((s,id)=>s+catalog[id].value,0).toLocaleString("ru-RU")+" ₽"],["Баланс",state.balance.toLocaleString("ru-RU")+" ₽"]].map(([k,v])=>'<div class="profile-stat-row"><span>'+k+'</span><b>'+v+'</b></div>').join("");
  const earned=achievementDefs.filter(a=>state.achievements.unlocked.includes(a.id));renderAchievementCollection();
 const titleOptions=earned.filter(a=>a.title),frameOptions=earned.filter(a=>a.frame),titleSelect=document.getElementById("profileTitleSelect"),frameSelect=document.getElementById("profileFrameSelect");titleSelect.innerHTML='<option value="">Без титула</option>'+titleOptions.map(a=>'<option value="'+a.title+'">'+a.title+'</option>').join("");frameSelect.innerHTML='<option value="">Стандартная</option>'+frameOptions.map(a=>'<option value="'+a.frame+'">'+({bronze:"Бронзовая",electric:"Электрическая",mythic:"Мифическая"}[a.frame]||a.frame)+'</option>').join("");titleSelect.value=titleOptions.some(a=>a.title===state.achievements.title)?state.achievements.title:"";frameSelect.value=frameOptions.some(a=>a.frame===state.achievements.frame)?state.achievements.frame:"";const titleEl=document.getElementById("profileTitle");titleEl.hidden=!titleSelect.value;titleEl.textContent=titleSelect.value;avatar.classList.remove("frame-bronze","frame-electric","frame-mythic");if(frameSelect.value)avatar.classList.add("frame-"+frameSelect.value);
 document.getElementById("profileHistory").innerHTML=state.history.length?state.history.map(h=>'<div class="profile-history-row"><span class="history-dot '+(h.type||"")+'"></span><div><b>'+escapeHTML(h.title)+'</b><small>'+escapeHTML(h.detail)+'</small></div><time>'+new Date(h.time).toLocaleString("ru-RU",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})+'</time></div>').join(""):'<div class="inventory-empty">Пока нет событий. Открой кейс, попробуй апгрейд или продай предмет.</div>';
 const league=getPlayerLeague(bruhScore());document.getElementById("profileLeaderboard").innerHTML='<div class="leaderboard-self"><span>'+league.icon+'</span><div><b>'+escapeHTML(name)+'</b><small>'+league.name+' · до следующей: '+league.next+'</small></div><strong>'+bruhScore().toLocaleString("ru-RU")+' BP</strong></div>';
}

function setAchievementFilter(filter){achievementFilter=["all","common","rare","epic","legendary"].includes(filter)?filter:"all";document.querySelectorAll("[data-ach-filter]").forEach(b=>b.classList.toggle("active",b.dataset.achFilter===achievementFilter));renderAchievementCollection()}

function renderAchievementCollection(){const unlocked=state.achievements.unlocked,earned=achievementDefs.filter(a=>unlocked.includes(a.id)),pct=Math.round(earned.length/achievementDefs.length*100);document.getElementById("achievementCount").textContent=earned.length+"/"+achievementDefs.length+" открыто";document.getElementById("achievementPercent").textContent=pct+"%";document.getElementById("achievementProgressBar").style.width=pct+"%";document.getElementById("profileAchievements").innerHTML=achievementDefs.filter(a=>achievementFilter==="all"||a.rarity===achievementFilter).map(a=>{const ok=unlocked.includes(a.id),value=Math.min(a.goal,achievementValue(a)),hidden=a.secret&&!ok,label={common:"ОБЫЧНОЕ",rare:"РЕДКОЕ",epic:"ЭПИЧЕСКОЕ",legendary:"ЛЕГЕНДАРНОЕ"}[a.rarity];return '<div class="profile-achievement rarity-'+a.rarity+' '+(ok?"earned":"")+'"><span>'+(ok?"✓":hidden?"?":"◇")+'</span><div><b>'+(hidden?"Секретное достижение":a.name)+'</b><small>'+(hidden?"Открой его сам, без подсказок":a.desc+" · "+value+"/"+a.goal)+" · Награда "+a.reward.toLocaleString("ru-RU")+" ₽"+'</small></div><strong class="achievement-rarity">'+label+'</strong></div>'}).join("")||'<div class="inventory-empty">В этой категории пока нет достижений.</div>';}

function renderPlayerProgression(){const level=playerLevel(),within=state.progression.xp%500,league=getPlayerLeague(bruhScore());document.getElementById("playerLevelName").textContent="Уровень "+level+" / 100";document.getElementById("playerLevelXp").textContent=level===100?"МАКСИМУМ":within+" / 500 XP";document.getElementById("playerLevelBar").style.width=(level===100?100:within/5)+"%";document.getElementById("playerLeague").textContent="Лига: "+league.name;const next=playerMilestoneLevels.find(x=>x>level);document.getElementById("playerNextReward").textContent=next?"Награда на "+next+" уровне: "+(next*20).toLocaleString("ru-RU")+" ₽":"Все награды получены"}

function renderSeasonEvent(){const ev=state.seasonEvent,remaining=Math.max(0,ev.endsAt-Date.now()),days=Math.floor(remaining/86400000),hours=Math.floor(remaining%86400000/3600000);document.getElementById("eventReset").textContent="Осталось "+days+" дн. "+hours+" ч.";document.getElementById("seasonEventTasks").innerHTML=eventQuestDefs.map(q=>{const progress=Math.min(q.goal,ev[q.id]||0),claimed=ev.claimed.includes(q.id),ready=progress>=q.goal;return '<div class="weekly-task '+(claimed?"is-claimed":ready?"is-ready":"")+'"><div><b>'+q.title+'</b><small>'+progress+'/'+q.goal+' · +'+q.reward.toLocaleString("ru-RU")+' ₽ · +'+q.xp+' XP</small><div class="weekly-progress"><i style="width:'+(progress/q.goal*100)+'%"></i></div></div><button data-claim-event="'+q.id+'" '+(!ready||claimed?'disabled':'')+'>'+(claimed?'✓ Получено':ready?'ЗАБРАТЬ':'В ПРОЦЕССЕ')+'</button></div>'}).join("");const done=eventQuestDefs.filter(q=>(ev[q.id]||0)>=q.goal).length;document.getElementById("eventGrandInfo").textContent=done+"/3 испытания завершено. Финальная награда: 300 ₽ + 300 XP.";const b=document.getElementById("eventGrandClaim");b.disabled=done!==3||ev.grandClaimed;b.textContent=ev.grandClaimed?"✓ ПОЛУЧЕНО":done===3?"ЗАБРАТЬ 300 ₽ + 300 XP":"ВЫПОЛНИ ВСЕ ИСПЫТАНИЯ"}

function renderCollectionRewards(owned,total){const pct=total?Math.floor(owned/total*100):0;document.getElementById("collectionPercent").textContent=pct+"%";document.getElementById("collectionCount").textContent=owned+" / "+total+" предметов";const rewards=[{n:25,bc:250,xp:100},{n:50,bc:500,xp:200},{n:75,bc:1000,xp:300},{n:100,bc:2000,xp:500}];document.getElementById("collectionRewardList").innerHTML=rewards.map(r=>{const done=state.collectionRewards.includes(r.n),ready=pct>=r.n;return '<div class="weekly-task"><div><b>'+r.n+'% коллекции</b><small>Награда: +'+r.bc.toLocaleString("ru-RU")+' ₽ · +'+r.xp+' XP</small></div><button data-claim-collection="'+r.n+'" '+(!ready||done?'disabled':'')+'>'+(done?'✓ Получено':ready?'ЗАБРАТЬ':'ЗАКРЫТО')+'</button></div>'}).join("")}

function renderWeeklyTasks(){ensureWeeklyTasksCurrent();const w=state.weeklyTasks,done=weeklyQuestDefs.filter(t=>(w[t.id]||0)>=t.goal).length;document.getElementById("weeklyTasksList").innerHTML=weeklyQuestDefs.map(t=>{const progress=Math.min(t.goal,w[t.id]||0),claimed=!!w.claimed[t.id],ready=progress>=t.goal;return '<div class="weekly-task '+(claimed?"is-claimed":ready?"is-ready":"")+'"><div><b>'+t.title+'</b><small>'+t.desc+' · '+progress+'/'+t.goal+'</small><div class="weekly-progress"><i style="width:'+(progress/t.goal*100)+'%"></i></div><small>Награда: +'+t.reward.toLocaleString("ru-RU")+' ₽ · +'+t.xp+' XP</small></div><button data-claim-weekly="'+t.id+'" '+(!ready||claimed?'disabled':'')+' class="'+(ready&&!claimed?'primary':'')+'">'+(claimed?'✓ Получено':ready?'ЗАБРАТЬ':'В ПРОЦЕССЕ')+'</button></div>'}).join("");const grand=done===weeklyQuestDefs.length,btn=document.getElementById("weeklyGrandClaim");document.getElementById("weeklyGrandInfo").textContent=done+'/4 заданий завершено. Бонус: 500 ₽ + 400 XP.';document.getElementById("weeklyGrandBar").style.width=(done/4*100)+'%';btn.disabled=!grand||w.grandClaimed;btn.textContent=w.grandClaimed?"✓ СУПЕРПРИЗ ПОЛУЧЕН":grand?"ЗАБРАТЬ СУПЕРПРИЗ":"ВЫПОЛНИ ВСЕ ЗАДАНИЯ";const now=new Date(),days=(7-(now.getDay()||7))%7,next=new Date(now.getFullYear(),now.getMonth(),now.getDate()+days);next.setHours(23,59,59,999);const remaining=next.getTime()-now.getTime(),hours=Math.floor(remaining/3600000),mins=Math.floor(remaining%3600000/60000);document.getElementById("weeklyReset").textContent="Сброс через "+(days?days+" дн. ":"")+hours+" ч "+mins+" мин";}

function renderPass(){renderSeasonEvent();
 const xp=state.battlePass.xp,level=Math.min(50,Math.max(1,Math.ceil(xp/100))),progress=xp>=5000?100:xp%100;
 document.getElementById("passLevel").textContent=xp>=5000?"МАКСИМАЛЬНЫЙ УРОВЕНЬ":"УРОВЕНЬ "+level;
 document.getElementById("passXp").textContent=(xp>=5000?100:progress)+" / 100 XP";
 document.getElementById("passBar").style.width=progress+"%";
 document.getElementById("passTotalXp").textContent=xp.toLocaleString("ru-RU")+" / 5 000 XP";
 document.getElementById("passPremiumStatus").textContent=state.battlePass.premium?"✦ PREMIUM ОТКРЫТ":"Премиум-ветка закрыта";
 const premiumBtn=document.getElementById("passPremiumBtn");
 premiumBtn.textContent=state.battlePass.premium?"✦ PREMIUM АКТИВЕН":"ОТКРЫТЬ PREMIUM • "+PASS_PREMIUM_PRICE.toLocaleString("ru-RU")+" ₽";
 premiumBtn.disabled=state.battlePass.premium||state.balance<PASS_PREMIUM_PRICE;
 const rewardNames=Array.from({length:50},(_,i)=>i<10?["Стартовый запас","Усиление баланса","Редкий дроп","Кейс-бонус","Запас монет","Эпический дроп","Большой бонус","Легендарный дроп","Крупный запас","Финальная награда"][i]:(i%10===9?"НАГРАДА МАСТЕРА":i%5===4?"СЕЗОННЫЙ БОНУС":"НАГРАДА СЕЗОНА"));
 
 let claimable=0;
 document.getElementById("passRewards").innerHTML=passFree.map((v,i)=>{
  const freeClaimed=state.battlePass.claimedFree.includes(i),premiumClaimed=state.battlePass.claimedPremium.includes(i),unlocked=xp>=(i+1)*100;
  if(unlocked&&!freeClaimed)claimable++;
  if(unlocked&&state.battlePass.premium&&!premiumClaimed)claimable++;
  const freeExclusive=seasonExclusive.free[i],premiumExclusive=seasonExclusive.premium[i];
  const freeLabel=v?v.toLocaleString("ru-RU")+" ₽":freeExclusive?freeExclusive.name+" • ЭКСКЛЮЗИВ":"НАГРАДА";
  const premiumLabel=passPremium[i]?passPremium[i].toLocaleString("ru-RU")+" ₽":premiumExclusive?premiumExclusive.name+" • ЭКСКЛЮЗИВ":"НАГРАДА";
  const status=unlocked?"ДОСТУПНО":"НУЖНО "+((i+1)*100)+" XP";
  return '<article class="pass-level '+(unlocked?"is-unlocked":"is-locked")+(unlocked&&(!freeClaimed||(state.battlePass.premium&&!premiumClaimed))?" is-claimable":"")+'"><div class="pass-level-head"><b>УРОВЕНЬ '+String(i+1).padStart(2,"0")+'</b><span>'+(unlocked?"✓ "+status:"🔒 "+status)+'</span></div><div class="pass-level-name">'+rewardNames[i]+'</div><div class="pass-reward-row"><span class="pass-free-label"><i></i><b>FREE</b><small>'+freeLabel+'</small></span><button data-pass-claim="free" data-pass-index="'+i+'" '+(!unlocked||freeClaimed?"disabled":"")+'>'+(freeClaimed?"✓ Забрано":unlocked?"Забрать":"Закрыто")+'</button></div><div class="pass-reward-row premium-row"><span class="pass-premium-label"><i></i><b>PREMIUM</b><small>'+premiumLabel+'</small></span><button data-pass-claim="premium" data-pass-index="'+i+'" '+(!unlocked||premiumClaimed||!state.battlePass.premium?"disabled":"")+'>'+(premiumClaimed?"✓ Забрано":!state.battlePass.premium?"Нужен Premium":unlocked?"Забрать":"Закрыто")+'</button></div></article>';
 }).join("");
 const claimAll=document.getElementById("passClaimAllBtn");
 claimAll.disabled=claimable===0;
 claimAll.textContent=claimable?"ЗАБРАТЬ ДОСТУПНЫЕ НАГРАДЫ ("+claimable+")":"НЕТ ДОСТУПНЫХ НАГРАД";
 renderWeeklyTasks();
}

function renderJackpot(){const es=state.jackpot.entries,pool=jackpotPool(),total=pool.reduce((s,e)=>s+e.amount,0),mine=es.filter(e=>e.name==="Ты").reduce((s,e)=>s+e.amount,0),wheel=document.getElementById("jackpotWheel");document.getElementById("jackpotPot").textContent=total.toLocaleString("ru-RU")+" ₽";document.getElementById("jackpotChance").textContent="Твой шанс: "+(total?Math.round(mine/total*10000)/100:0)+"%";if(pool.length){const colors=["#e5b84f","#4c91d5","#a477e8","#39b98b","#e36d78","#71839d","#d58c49","#58b6c8"],parts=[];let cursor=0;pool.forEach((e,i)=>{const end=cursor+e.amount/total*360;parts.push(colors[i%colors.length]+" "+cursor.toFixed(3)+"deg "+end.toFixed(3)+"deg");cursor=end});wheel.style.background="conic-gradient("+parts.join(",")+")"}else wheel.style.background="conic-gradient(#39465b 0 25%,#202938 25% 50%,#56647a 50% 75%,#202938 75%)";document.getElementById("jackpotEntries").innerHTML=pool.length?pool.map((e,i)=>{const color=["#e5b84f","#4c91d5","#a477e8","#39b98b","#e36d78","#71839d","#d58c49","#58b6c8"][i%8],share=total?e.amount/total*100:0;return '<div class="jackpot-entry"><div class="jackpot-entry-main"><i class="jackpot-entry-dot" style="color:'+color+';background:'+color+'"></i><span>'+escapeHTML(e.name)+'<small>'+share.toFixed(1)+'% шанса</small></span></div><b>'+e.amount.toLocaleString("ru-RU")+' ₽</b></div>'}).join(""):'<p class="muted">Пока нет участников — внеси ставку, чтобы запустить раунд.</p>';const betInput=document.getElementById("jackpotBet"),betAmount=Number(betInput.value);document.getElementById("jackpotJoin").disabled=jackpotSpinning||!Number.isSafeInteger(betAmount)||betAmount<1||state.balance<betAmount||es.length>=20;betInput.disabled=jackpotSpinning;betInput.max=String(state.balance);document.getElementById("jackpotSpin").disabled=jackpotSpinning||!es.some(e=>e.name==="Ты");const difficulty=document.getElementById("jackpotDifficulty");difficulty.value=state.jackpot.difficulty;difficulty.disabled=jackpotSpinning||es.length>0;document.getElementById("jackpotHistory").innerHTML=state.jackpot.history.length?state.jackpot.history.map((h,i)=>'<div class="jackpot-history-row"><span><b>#'+(state.jackpot.history.length-i)+' · '+escapeHTML(h.winner)+'</b><small>'+escapeHTML(h.date)+' · твоя ставка: '+Number(h.mine||0).toLocaleString("ru-RU")+' ₽</small></span><strong>'+Number(h.pot).toLocaleString("ru-RU")+' ₽</strong></div>').join(""):'<p class="muted">История появится после первого розыгрыша.</p>'}

function rarityName(value){return rarityLabels[value]||String(value||"").toUpperCase()}

function itemArt(item){
 if(item.collectorItem)return collectorItemArt(item);
 if(item.seasonExclusive)return seasonSkinArt(item);
 const fallback=escapeHTML(item.emoji||"◇");
 if(item.bruhOriginal&&!item.image){
  const hue=Array.from(item.name||"BRUH").reduce((n,c)=>(n*31+c.charCodeAt(0))>>>0,7)%360;
  return '<div class="item-art bruh-original-art" style="--skin-hue:'+hue+'" role="img" aria-label="'+escapeHTML(item.name||"Авторский предмет BRUH")+'"><span>'+fallback+'</span><i></i><b>BRUH</b></div>';
 }
 if(item.image){
  return '<div class="item-art skin-image-art"><img src="'+escapeHTML(item.image)+'" alt="'+escapeHTML(item.name||"Предмет")+'" loading="lazy" decoding="async" onerror="this.parentElement.classList.add(\'is-fallback\');this.remove()" onload="this.parentElement.classList.add(\'is-loaded\')"><span class="item-art-fallback" aria-hidden="true">'+fallback+'</span></div>';
 }
 return '<div class="item-art skin-image-art is-fallback"><span class="item-art-fallback" aria-hidden="true">'+fallback+'</span></div>';
}

function skinWearLabel(item){const wear=item.marketQuote?.wear;if(wear)return (wear==="Minimal Wear"?"MW · НЕМНОГО ПОНОШЕННОЕ":wear==="Field-Tested"?"FT · ПОСЛЕ ПОЛЕВЫХ":wear.toUpperCase())+(item.marketPriceStatus==="reference"?" · ОРИЕНТИР":"");if(item.seasonExclusive)return "SEASON 01";if(item.bruhOriginal)return "BRUH ORIGINAL";if(item.collectorItem)return "COLLECTOR DROP";if(item.marketPriceStatus==="out_of_stock")return "НЕТ В НАЛИЧИИ";if(item.marketPriceStatus==="needs_verification")return "ИЗНОС НЕ УТОЧНЁН";return "ИЗНОС НЕ УКАЗАН"}

function skinCardBody(item,opts={}){const rarity=item.rarity||"common",name=String(item.name||"Предмет"),model=name.split("|")[0].replace(/^★\s*/,"").trim()||"CS2 ITEM",kind=item.seasonExclusive?"SEASON EXCLUSIVE":item.bruhOriginal?"BRUH ORIGINAL":item.collectorItem?(item.category==="agent"?"AGENT":"COLLECTOR ITEM"):"CS2 SKIN",status=opts.status?'<span class="bruh-skin-status">'+escapeHTML(opts.status)+'</span>':"",value=Number(opts.price??item.value)||0,price=opts.showPrice===false?"":'<div class="bruh-skin-value"><small>'+escapeHTML(opts.priceLabel||"СТОИМОСТЬ")+'</small><strong>'+Math.floor(value).toLocaleString("ru-RU")+' <i>₽</i></strong></div>',extra=opts.extra?'<div class="bruh-skin-extra">'+opts.extra+'</div>':"";return '<div class="bruh-skin-body"><div class="bruh-skin-topline"><span>'+kind+'</span><b class="bruh-skin-rarity '+rarity+'">'+escapeHTML(rarityName(rarity))+'</b></div><div class="bruh-skin-stage '+rarity+'">'+itemArt(item)+'</div><div class="bruh-skin-name-wrap"><small>'+escapeHTML(model)+'</small><strong>'+escapeHTML(name)+'</strong></div><div class="bruh-skin-badges"><span class="bruh-skin-wear">'+escapeHTML(skinWearLabel(item))+'</span>'+status+'</div>'+price+extra+'</div>'}

function caseArtwork(index){
 const t=caseThemes[index%caseThemes.length],n=String(index+1).padStart(2,"0");
 const art={
  crate:'<path d="M47 48 110 24 174 48 110 74Z" fill="url(#metal)" stroke="#dce6f2" stroke-opacity=".65" stroke-width="2"/><path d="M47 48 110 74V132L47 106Z" fill="'+t.b+'" stroke="#dce6f2" stroke-opacity=".5" stroke-width="2"/><path d="m110 74 64-26v58l-64 26Z" fill="url(#metal)" stroke="#dce6f2" stroke-opacity=".5" stroke-width="2"/><path d="m62 54 48 19v43l-48-19Z" fill="#111a28" stroke="'+t.a+'" stroke-width="3"/><path d="m110 73 49-20v42l-49 21Z" fill="#111a28" stroke="'+t.a+'" stroke-width="3"/><path d="M81 63v51m58-58v51M47 78l63 28 64-26" fill="none" stroke="#fff" stroke-opacity=".38" stroke-width="5"/><path d="M94 88h32v18H94z" fill="'+t.a+'" stroke="#fff" stroke-opacity=".5"/><text x="110" y="101" text-anchor="middle" fill="#fff" font-size="8" font-weight="900">BRUH</text>',
  ammo:'<path d="M55 49h110v78H55z" rx="8" fill="url(#metal)" stroke="#dce6f2" stroke-width="2"/><path d="M49 49h122v15H49z" fill="'+t.a+'" stroke="#fff" stroke-opacity=".5"/><path d="M68 45V33h18v12m48 0V33h18v12" fill="none" stroke="#dce6f2" stroke-width="5"/><g fill="#e9c77d" stroke="#fff" stroke-opacity=".6"><path d="M76 83v-22q0-12 9-12t9 12v22z"/><path d="M101 83V56q0-12 9-12t9 12v27z"/><path d="M126 83V61q0-12 9-12t9 12v22z"/></g><path d="M65 94h90v21H65z" fill="#111a28" stroke="'+t.a+'" stroke-width="2"/><text x="110" y="108" text-anchor="middle" fill="#fff" font-size="10" font-weight="900">AMMO</text>',
  target:'<circle cx="110" cy="79" r="55" fill="#101722" stroke="'+t.a+'" stroke-width="8"/><circle cx="110" cy="79" r="38" fill="none" stroke="#e8eef7" stroke-width="7"/><circle cx="110" cy="79" r="20" fill="'+t.a+'" stroke="#fff" stroke-width="3"/><circle cx="110" cy="79" r="7" fill="#fff"/><path d="M110 12v27m0 80v27M43 79h27m80 0h27" stroke="#fff" stroke-width="3" stroke-linecap="round"/><path d="m143 45 27-22" stroke="'+t.a+'" stroke-width="6" stroke-linecap="round"/><path d="m163 18 13 3-4 13" fill="none" stroke="'+t.a+'" stroke-width="4"/>',
  scope:'<circle cx="110" cy="80" r="53" fill="#101722" stroke="#a9b5c8" stroke-width="9"/><circle cx="110" cy="80" r="40" fill="#17283a" stroke="'+t.a+'" stroke-width="3"/><circle cx="110" cy="80" r="23" fill="none" stroke="#d8e6f4" stroke-opacity=".7" stroke-width="2"/><path d="M110 20v47m0 26v47M50 80h47m26 0h47" stroke="'+t.a+'" stroke-width="3"/><circle cx="110" cy="80" r="6" fill="'+t.a+'"/><path d="M74 44 91 61m38 38 17 17m0-72-17 17m-38 38-17 17" stroke="#fff" stroke-opacity=".6" stroke-width="2"/>',
  swords:'<path d="m64 32 17-10 67 91-12 12z" fill="#dce6f2" stroke="#fff" stroke-width="2"/><path d="m156 32-17-10-67 91 12 12z" fill="#9fb4ca" stroke="#fff" stroke-width="2"/><path d="m53 111 27 27m-5-35-16 16m88-8-27 27m5-35 16 16" stroke="'+t.a+'" stroke-width="10" stroke-linecap="round"/><path d="m83 34 54 72m-54 0 54-72" stroke="#fff" stroke-opacity=".45" stroke-width="2"/>',
  diamond:'<path d="m110 20 57 42-57 82-57-82z" fill="url(#metal)" stroke="#fff" stroke-width="3"/><path d="m53 62 57 82 57-82M81 22l29 122 29-122M53 62h114" fill="none" stroke="'+t.a+'" stroke-width="3"/><path d="m110 20 29 2 28 40-57 82-57-82 28-40z" fill="#fff" fill-opacity=".08"/>',
  knife:'<path d="m105 20 37 75-24 22-33-83z" fill="url(#metal)" stroke="#fff" stroke-width="2"/><path d="m85 34 33 83-16 13-38-25z" fill="'+t.a+'" stroke="#fff" stroke-width="2"/><path d="m67 104 31 27-16 15-31-27z" fill="#1a2433" stroke="#d9e3ef" stroke-width="3"/><path d="m118 117 21 21m-32-14 21 21" stroke="#fff" stroke-width="5" stroke-linecap="round"/><path d="m105 20 37 75-24 22" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="2"/>',
  crown:'<path d="m42 54 34 28 34-51 34 51 34-28-13 78H55z" fill="url(#metal)" stroke="#fff" stroke-width="3"/><path d="M55 111h110v21H55z" fill="'+t.a+'" stroke="#fff" stroke-width="2"/><circle cx="42" cy="51" r="9" fill="#fff"/><circle cx="110" cy="27" r="10" fill="#fff"/><circle cx="178" cy="51" r="9" fill="#fff"/><path d="m76 82 34 29 34-29" fill="none" stroke="'+t.a+'" stroke-width="5"/>',
  pistol:'<path d="M38 52h131l13 17-15 17h-45l-9 47H82l3-48H57z" fill="url(#metal)" stroke="#fff" stroke-width="3" stroke-linejoin="round"/><path d="M83 85h38l-8 43H84z" fill="'+t.b+'" stroke="'+t.a+'" stroke-width="3"/><path d="M42 59h117m-82 14h43" stroke="#fff" stroke-opacity=".6" stroke-width="4"/><path d="M150 52v-9h22v9" fill="none" stroke="'+t.a+'" stroke-width="4"/>',
  medal:'<path d="m77 18 33 42 33-42 17 10-24 54H84L60 28z" fill="'+t.a+'" stroke="#fff" stroke-width="2"/><circle cx="110" cy="91" r="43" fill="url(#metal)" stroke="#fff" stroke-width="4"/><circle cx="110" cy="91" r="30" fill="'+t.b+'" stroke="#f8d77d" stroke-width="3"/><path d="m110 65 8 17 19 3-14 13 4 19-17-9-17 9 4-19-14-13 19-3z" fill="#f8d77d"/><path d="M91 130 82 151l28-11 28 11-9-21" fill="'+t.a+'" stroke="#fff" stroke-width="2"/>',
  mask:'<path d="M55 48q55-38 110 0l-7 56q-48 54-96 0z" fill="url(#metal)" stroke="#dce6f2" stroke-width="3"/><path d="M67 71q19-15 38 0l-7 16H74zm48 0q19-15 38 0l-7 16h-24z" fill="#090e17" stroke="'+t.a+'" stroke-width="3"/><path d="M91 111h38l-7 17h-24z" fill="#090e17" stroke="#fff" stroke-opacity=".6" stroke-width="2"/><path d="M55 55 38 43m127 12 17-12" stroke="'+t.a+'" stroke-width="6" stroke-linecap="round"/>',
  dagger:'<path d="m110 15 27 77-27 35-27-35z" fill="url(#metal)" stroke="#fff" stroke-width="3"/><path d="m110 15 0 112m-27-35 54 0" stroke="'+t.a+'" stroke-width="3"/><path d="m110 127 0 20m-17-10h34" stroke="#d7e1ed" stroke-width="9" stroke-linecap="round"/><path d="m96 136 14-9 14 9-14 11z" fill="'+t.a+'" stroke="#fff" stroke-width="2"/>',
  gem:'<path d="m72 27 76 0 35 42-73 75-73-75z" fill="url(#metal)" stroke="#fff" stroke-width="3"/><path d="m72 27 38 117 38-117m-111 42h146M72 27l-35 42m111-42 35 42" fill="none" stroke="'+t.a+'" stroke-width="4"/><path d="m110 144-73-75 146 0z" fill="#fff" fill-opacity=".1"/>',
  crest:'<path d="M110 18 166 42v42q-8 40-56 62Q62 124 54 84V42z" fill="url(#metal)" stroke="#fff" stroke-width="3"/><path d="M110 35 151 52v30q-7 29-41 47Q76 111 69 82V52z" fill="#451722" stroke="'+t.a+'" stroke-width="4"/><path d="M85 76 99 62l11 12 11-12 14 14-8 28h-34z" fill="'+t.a+'" stroke="#fff" stroke-width="2"/><circle cx="110" cy="88" r="8" fill="#fff"/>',
  trophy:'<path d="M80 25h60v34q0 43-30 52-30-9-30-52z" fill="url(#metal)" stroke="#fff" stroke-width="3"/><path d="M80 39H52q-4 35 29 42m59-42h28q4 35-29 42" fill="none" stroke="'+t.a+'" stroke-width="10"/><path d="M110 111v22m-28 9h56v-9H82z" fill="'+t.a+'" stroke="#fff" stroke-width="3"/><path d="m110 43 7 15 17 2-13 12 4 17-15-9-15 9 4-17-13-12 17-2z" fill="#fff" fill-opacity=".85"/>',
  ingot:'<path d="m49 72 24-38h74l24 38-14 64H63z" fill="url(#metal)" stroke="#fff" stroke-width="3"/><path d="m49 72 61 24 61-24m-61 24v40" fill="none" stroke="'+t.a+'" stroke-width="4"/><path d="m73 34 37 62 37-62" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="3"/><text x="110" y="119" text-anchor="middle" fill="#fff" font-size="15" font-weight="900">999</text>',
  emperor:'<path d="m48 50 31 21 31-39 31 39 31-21-9 44H57z" fill="url(#metal)" stroke="#fff" stroke-width="3"/><path d="M63 97h94v44H63z" fill="'+t.b+'" stroke="'+t.a+'" stroke-width="3"/><path d="M75 100v36m23-36v36m24-36v36m23-36v36" stroke="#e8d59c" stroke-width="8"/><path d="M55 143h110" stroke="#fff" stroke-width="5"/><circle cx="110" cy="31" r="8" fill="#fff"/>',
  dragon:'<path d="M44 111q10-40 48-43l-8-25 34 14 20-28 5 35q35 12 39 48l-26-8-10 25-23-15-24 20-9-25-25 8z" fill="url(#metal)" stroke="#fff" stroke-width="3" stroke-linejoin="round"/><path d="m84 66-21-30 39 13m26 4 27-30-4 42" fill="'+t.a+'" stroke="#fff" stroke-width="3"/><circle cx="137" cy="79" r="5" fill="#fff"/><path d="m153 95 25 7-22 8" fill="none" stroke="'+t.a+'" stroke-width="5"/>',
  vault:'<circle cx="110" cy="83" r="62" fill="url(#metal)" stroke="#fff" stroke-width="5"/><circle cx="110" cy="83" r="47" fill="#111a27" stroke="'+t.a+'" stroke-width="5"/><circle cx="110" cy="83" r="31" fill="none" stroke="#d8e2ef" stroke-width="6"/><circle cx="110" cy="83" r="10" fill="'+t.a+'"/><path d="M110 36v94m-47-47h94m-80-33 66 66m0-66-66 66" stroke="#dce6f2" stroke-width="5" stroke-linecap="round"/><path d="M110 21v18m0 88v18M48 83h18m88 0h18" stroke="'+t.a+'" stroke-width="7"/>',
  gift:'<path d="M45 70h130v70H45z" fill="url(#metal)" stroke="#fff" stroke-opacity=".8" stroke-width="3"/><path d="M38 57h144v22H38z" fill="'+t.a+'" stroke="#fff" stroke-opacity=".65" stroke-width="2"/><path d="M99 57c-32-5-42-34-22-37 18-3 29 20 33 37m-9 0c32-5 42-34 22-37-18-3-29 20-33 37" fill="none" stroke="#ffe8a6" stroke-width="9"/><path d="M101 80h18v60h-18z" fill="#ffe5a0"/><path d="M45 105h130" stroke="#ffe5a0" stroke-width="5"/><circle cx="110" cy="111" r="13" fill="#f8d77b" stroke="#fff" stroke-width="2"/><path d="M110 100v22m-11-11h22" stroke="#9d273e" stroke-width="4"/><path d="M52 48l8-18 8 18m96 0 8-18 8 18" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="3"/>',
  snowglobe:'<circle cx="110" cy="78" r="61" fill="url(#metal)" stroke="#d9f6ff" stroke-width="4"/><path d="M53 93q57 24 114 0v28q-57 28-114 0z" fill="#eafaff" fill-opacity=".85"/><path d="M75 110l35-55 35 55z" fill="#164b72" stroke="#d9f6ff" stroke-width="3"/><path d="M110 55v55M92 83h36" stroke="#d9f6ff" stroke-width="3"/><path d="M65 45l5-8m80 18 7-8M83 29l3-7m43 12 4-9m-3 67 5-7" stroke="#fff" stroke-width="4" stroke-linecap="round"/><path d="M68 135h84l-8 12H76z" fill="'+t.a+'" stroke="#d9f6ff" stroke-width="2"/><path d="M80 143h60" stroke="#fff" stroke-width="3" stroke-linecap="round"/>' ,
  blackdiamond:'<path d="m110 13 37 25 42 31-79 82-79-82 42-31z" fill="url(#metal)" stroke="#fff" stroke-width="3"/><path d="m73 38 37 113 37-113m-79 31h84M31 69l79 82 79-82" fill="none" stroke="'+t.a+'" stroke-width="4"/><path d="m110 13 37 25-37 31-37-31z" fill="#fff" fill-opacity=".16"/><path d="m31 69 42-31 37 31 37-31 42 31" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="2"/>'
 };
 return '<div class="case-visual" style="--case-a:'+t.a+';--case-b:'+t.b+'"><div class="case-visual-glow"></div><svg viewBox="0 0 220 160" role="img" aria-label="'+(cases[index]?.name||"Кейс "+n)+'"><defs><linearGradient id="metal'+n+'" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#f3f6fb"/><stop offset=".35" stop-color="'+t.a+'"/><stop offset="1" stop-color="'+t.b+'"/></linearGradient><radialGradient id="shine'+n+'"><stop stop-color="'+t.a+'" stop-opacity=".45"/><stop offset="1" stop-color="'+t.b+'" stop-opacity="0"/></radialGradient></defs><ellipse cx="110" cy="145" rx="65" ry="9" fill="#000" opacity=".35"/><circle cx="110" cy="78" r="68" fill="url(#shine'+n+')"/><g filter="drop-shadow(0 8px 7px #0009)">'+art[t.kind].replaceAll("url(#metal)","url(#metal"+n+")")+'</g><path d="M22 30h18m-9-9v18m148 86h18m-9-9v18" stroke="#fff" stroke-opacity=".25" stroke-width="2" stroke-linecap="round"/></svg><span class="case-visual-tag">'+t.tag+' <b>'+n+'</b></span></div>';
}

function renderInventory(){
 const query=(document.getElementById("inventorySearch")?.value||"").trim().toLowerCase(),sort=document.getElementById("inventorySort")?.value||"new";
 inventorySelection=new Set([...inventorySelection].filter(i=>Number.isInteger(i)&&i>=0&&i<state.inventory.length));
 let rows=state.inventory.map((id,index)=>({id,index,item:catalog[id]})).filter(x=>x.item&&(inventoryRarity==="all"||x.item.rarity===inventoryRarity)&&x.item.name.toLowerCase().includes(query));
 if(sort==="price-desc")rows.sort((a,b)=>b.item.value-a.item.value);else if(sort==="price-asc")rows.sort((a,b)=>a.item.value-b.item.value);else if(sort==="name")rows.sort((a,b)=>a.item.name.localeCompare(b.item.name,"ru"));else rows.sort((a,b)=>b.index-a.index);
 const root=document.getElementById("inventoryList");root.className="bruh-skin-grid inventory-skin-grid";
 root.innerHTML=rows.length?rows.map(({index,item})=>'<article class="bruh-skin-card inventory-skin-card rarity-'+item.rarity+'">'+skinCardBody(item,{priceLabel:"СТОИМОСТЬ"})+'<div class="bruh-skin-actions"><label class="bruh-skin-select"><input type="checkbox" '+(item.seasonExclusive?"disabled":"")+' '+(inventorySelection.has(index)?"checked":"")+' onchange="toggleInventorySelection('+index+',this.checked)"><span>ВЫБРАТЬ</span></label><div class="bruh-skin-action-buttons"><button type="button" class="inventory-details-btn" onclick="openInventoryItem('+index+')">СВЕДЕНИЯ</button><button type="button" class="sell-btn" '+(item.seasonExclusive?'disabled title="Сезонный эксклюзив нельзя продать"':'')+' onclick="sellItem('+index+')">ПРОДАТЬ</button></div></div></article>').join(""):'<div class="inventory-empty">'+(state.inventory.length?"Ничего не найдено по этому фильтру.":"Пока пусто. Открой первый кейс!")+'</div>';
 updateInventoryActions();
}

function findContractSwapSuggestion(selectedIndexes,rarity,next,pool,stake){
 if(!Array.isArray(selectedIndexes)||selectedIndexes.length!==5||!rarity||!next||!Array.isArray(pool)||!pool.length)return null;
 const selectedSet=new Set(selectedIndexes),currentIds=selectedIndexes.map(index=>state.inventory[index]),currentItems=currentIds.map(id=>catalog[id]);
 if(currentItems.some(item=>!item||item.rarity!==rarity||item.seasonExclusive||item.contractEligible===false))return null;
 let best=null;
 for(const removeIndex of selectedIndexes){
  const removedItem=catalog[state.inventory[removeIndex]];
  for(let addIndex=0;addIndex<state.inventory.length;addIndex++){
   if(selectedSet.has(addIndex))continue;
   const addedItem=catalog[state.inventory[addIndex]];
   if(!addedItem||addedItem.seasonExclusive||addedItem.contractEligible===false||addedItem.rarity!==rarity||!Number.isSafeInteger(addedItem.value)||addedItem.value<1)continue;
   const nextStake=stake-removedItem.value+addedItem.value;
   if(!Number.isSafeInteger(nextStake)||nextStake<1)continue;
   const distribution=getBalancedContractDistribution(pool,nextStake);
   if(!isTradeUpContractAllowed(distribution,nextStake))continue;
   const candidate={removeIndex,addIndex,fromName:removedItem.name,toName:addedItem.name,stake:nextStake,returnPct:distribution.expectedValue/nextStake*100,delta:Math.abs(nextStake-stake)};
   if(!best||candidate.delta<best.delta||(candidate.delta===best.delta&&Math.abs(candidate.returnPct-87.5)<Math.abs(best.returnPct-87.5)))best=candidate;
  }
 }
 return best;
}

function applyContractSwapSuggestion(removeIndex,addIndex){
 const selected=[...inventorySelection];
 if(selected.length!==5||!selected.includes(removeIndex)||selected.includes(addIndex)||!Number.isInteger(addIndex)||addIndex<0||addIndex>=state.inventory.length)return;
 const from=catalog[state.inventory[removeIndex]],to=catalog[state.inventory[addIndex]];
 if(!from||!to||from.seasonExclusive||to.seasonExclusive||from.contractEligible===false||to.contractEligible===false||from.rarity!==to.rarity)return;
 inventorySelection.delete(removeIndex);inventorySelection.add(addIndex);renderInventory();
}

function updateInventoryActions(){
 const selected=[...inventorySelection].filter(i=>Number.isInteger(i)&&i>=0&&i<state.inventory.length),count=selected.length;
 const info=document.getElementById("inventorySelectedInfo"),sell=document.getElementById("inventorySellSelected"),clear=document.getElementById("inventoryClearSelected");
 const selectedItems=selected.map(i=>catalog[state.inventory[i]]).filter(Boolean),selectedValue=selectedItems.reduce((sum,item)=>sum+item.value,0),selectedPayout=selectedItems.reduce((sum,item)=>sum+Math.floor(item.value),0);if(info)info.textContent="Выбрано: "+count+" · оценка "+selectedValue.toLocaleString("ru-RU")+" ₽ · продажа "+selectedPayout.toLocaleString("ru-RU")+" ₽";
 if(sell)sell.disabled=count===0||caseOpening||upgradeRunning;
 if(clear)clear.disabled=count===0;
 const allBtn=document.getElementById("inventorySelectAll");if(allBtn){const q=(document.getElementById("inventorySearch")?.value||"").trim().toLowerCase();const visible=state.inventory.map((id,index)=>({id,index,item:catalog[id]})).filter(x=>!x.item.seasonExclusive&&(inventoryRarity==="all"||x.item.rarity===inventoryRarity)&&x.item.name.toLowerCase().includes(q));const allVisible=visible.length>0&&visible.every(x=>inventorySelection.has(x.index));allBtn.textContent=allVisible?"СНЯТЬ ВЫБОР":"ВЫБРАТЬ ВСЁ";allBtn.disabled=visible.length===0||caseOpening||upgradeRunning;}
 const ids=selected.map(i=>state.inventory[i]),rarities=ids.map(id=>catalog[id]?.rarity),same=rarities.length>0&&rarities.every(r=>r===rarities[0]);
 const next={rare:"epic",epic:"legend",legend:"mythic"}[rarities[0]],stake=ids.reduce((sum,id)=>sum+(catalog[id]?.value||0),0);
 const pool=next?catalog.map((item,id)=>({item,id})).filter(x=>x.item&&x.item.rarity===next&&!x.item.seasonExclusive&&x.item.contractEligible!==false&&Number.isSafeInteger(x.item.value)&&x.item.value>0):[];
 const eligible=same&&count===5&&!!next&&pool.length>0&&selectedItems.every(item=>item.contractEligible!==false);
 const distribution=eligible?getBalancedContractDistribution(pool,stake):null;
 const contractAllowed=eligible&&isTradeUpContractAllowed(distribution,stake);
 const countEl=document.getElementById("contractCount"),fill=document.getElementById("contractProgressFill"),infoEl=document.getElementById("contractInfo"),btn=document.getElementById("contractBtn");
 if(countEl)countEl.textContent=count+" / 5";
 if(fill)fill.style.width=Math.min(100,count/5*100)+"%";
 const expected=distribution?Math.round(distribution.expectedValue):0,returnPct=distribution?distribution.expectedValue/Math.max(1,stake)*100:0;
 const expectedText=distribution?"Ожидаемый возврат ~"+expected.toLocaleString("ru-RU")+" ₽ ("+returnPct.toFixed(1).replace(".",",")+"%).":"";
 const breakEvenPct=distribution?pool.reduce((sum,entry,index)=>sum+(entry.item.value>=stake?distribution.weights[index]:0),0):0;
 const poolCount=document.getElementById("contractPoolCount"),poolRange=document.getElementById("contractPoolRange"),poolReturn=document.getElementById("contractPoolReturn"),poolStake=document.getElementById("contractPoolStake"),poolItems=document.getElementById("contractPoolItems"),poolDetails=document.getElementById("contractPoolDetails"),poolBreakEven=document.getElementById("contractPoolBreakEven");
 if(poolCount)poolCount.textContent=distribution?pool.length+" предметов":"—";
 if(poolRange)poolRange.textContent=distribution?Math.floor(distribution.minValue).toLocaleString("ru-RU")+"–"+Math.floor(distribution.maxValue).toLocaleString("ru-RU")+" ₽":"—";
 if(poolReturn)poolReturn.textContent=distribution?returnPct.toFixed(1).replace(".",",")+"%":"—";
 if(poolStake)poolStake.textContent=count===5&&same?stake.toLocaleString("ru-RU")+" ₽":"—";
 if(poolBreakEven)poolBreakEven.textContent=distribution?breakEvenPct.toFixed(3).replace(".",",")+"%":"—";
 if(poolItems)poolItems.innerHTML=distribution?pool.map((entry,index)=>({entry,weight:distribution.weights[index]})).sort((a,b)=>b.weight-a.weight).map(({entry,weight})=>'<div class="contract-pool-row"><span>'+escapeHTML(entry.item.name||"Предмет")+'</span><b>'+Math.floor(entry.item.value).toLocaleString("ru-RU")+' ₽</b><em>'+weight.toFixed(3).replace(".",",")+'%</em></div>').join(""):"";
 if(poolDetails)poolDetails.hidden=!distribution;
 const suggestionEl=document.getElementById("contractSuggestion");
 const suggestion=count===5&&same&&next&&pool.length&&!contractAllowed?findContractSwapSuggestion(selected,rarities[0],next,pool,stake):null;
 if(suggestionEl){
  if(suggestion){
   suggestionEl.hidden=false;
   suggestionEl.innerHTML='<span>Подсказка: замени «'+escapeHTML(suggestion.fromName)+'» на «'+escapeHTML(suggestion.toName)+'». Новая ставка — '+suggestion.stake.toLocaleString("ru-RU")+' ₽, ожидаемый возврат — '+suggestion.returnPct.toFixed(1).replace(".",",")+'%.</span><button type="button" onclick="applyContractSwapSuggestion('+suggestion.removeIndex+','+suggestion.addIndex+')">ПРИМЕНИТЬ ЗАМЕНУ</button>';
  }else if(count===5&&same&&next&&pool.length&&!contractAllowed){
   suggestionEl.hidden=false;suggestionEl.textContent="Одной заменой из текущего инвентаря подходящую комбинацию не найти. Попробуй другую пятёрку предметов той же редкости.";
  }else{suggestionEl.hidden=true;suggestionEl.textContent="";}
 }
 if(infoEl)infoEl.textContent=count===0?"Выбери 5 предметов одной редкости в инвентаре.":!same?"Для контракта нужны предметы одной редкости.":count!==5?"Выбрано "+count+". Нужно ровно 5 предметов "+rarities[0].toUpperCase()+".":!next?"Для этой редкости пока нет следующего уровня.":!pool.length?"Для следующей редкости пока нет доступных наград.":!distribution?"Не удалось рассчитать вероятности. Попробуй другую комбинацию.":!contractAllowed?(returnPct<80?"Ожидаемый возврат ниже 80%. Выбери предметы меньшей стоимости. ":"Ожидаемый возврат выше 95%. Увеличь суммарную стоимость ставки. ")+expectedText:"Контракт доступен. В пуле все предметы следующей редкости; дорогие награды выпадают реже. "+expectedText;
 if(btn)btn.disabled=!contractAllowed||caseOpening||upgradeRunning;
}

function renderBruhPriceRegister(){
 const root=document.getElementById("bruhPriceRegisterBody");if(!root)return;
 const list=catalog.filter(item=>item&&item.marketPriceStatus&&!item.bruhOriginal&&!item.seasonExclusive&&!item.collectorItem);
 const rows=list.map((item,index)=>{
  const q=item.marketQuote,price=Math.floor(Number(item.value)||0);
  const status=item.marketPriceStatus==="verified"&&q?'<span style="color:#36c98b">'+escapeHTML(q.source||"Проверено")+' · '+escapeHTML(q.wear||"")+(q.checked?' · '+escapeHTML(q.checked):'')+'</span>':item.marketPriceStatus==="reference"&&q?'<span style="color:#e6ad58">Ориентир · фаза не уточнена</span>':item.marketPriceStatus==="out_of_stock"?'<span style="color:#e6ad58">Нет в наличии</span>':'<span style="color:#aab4c3">Нужна точная проверка</span>';
  const source=q?'<a href="'+escapeHTML(q.url)+'" target="_blank" rel="noopener" style="color:#8fc7ff">Источник</a>':'—';
  const note=q?.note?'<small style="display:block;max-width:280px;white-space:normal;color:#aab4c3">'+escapeHTML(q.note)+'</small>':"";
  return '<tr><td style="padding:7px;border-bottom:1px solid #ffffff14">'+(index+1)+'</td><td style="padding:7px;border-bottom:1px solid #ffffff14;white-space:nowrap">'+escapeHTML(item.name)+note+'</td><td style="padding:7px;border-bottom:1px solid #ffffff14;text-align:right;white-space:nowrap">'+price.toLocaleString("ru-RU")+' ₽</td><td style="padding:7px;border-bottom:1px solid #ffffff14;white-space:nowrap">'+status+'</td><td style="padding:7px;border-bottom:1px solid #ffffff14">'+source+'</td></tr>';
 }).join("");
 const verified=list.filter(x=>x.marketPriceStatus==="verified"&&x.marketQuote).length,reference=list.filter(x=>x.marketPriceStatus==="reference"&&x.marketQuote).length;
 root.innerHTML='<div style="font-size:12px;color:#aab4c3;margin:10px 0">Подтверждённые котировки: '+verified+' / '+list.length+' · ориентировочные цены: '+reference+'. Неуточнённые фазы и товары без наличия не выдаются за точные котировки.</div><table style="width:100%;border-collapse:collapse;font-size:12px"><thead><tr><th style="padding:7px;text-align:left">№</th><th style="padding:7px;text-align:left">Предмет</th><th style="padding:7px;text-align:right">Цена</th><th style="padding:7px;text-align:left">Статус / износ</th><th style="padding:7px;text-align:left">Ссылка</th></tr></thead><tbody>'+rows+'</tbody></table>';
}

function renderMarket(){
 const listings=state.market.listings,sort=document.getElementById("marketSort")?.value||"new",rarity=document.getElementById("marketRarity")?.value||"all";
 const filtered=listings.filter(l=>rarity==="all"||catalog[l.itemId]?.rarity===rarity);
 const sorted=[...filtered].sort((a,b)=>sort==="cheap"?a.price-b.price:sort==="expensive"?b.price-a.price:b.id-a.id);
 document.getElementById("marketBalance").textContent=state.balance.toLocaleString("ru-RU")+" ₽";
 const sel=document.getElementById("marketItem"),old=sel.value,oldIndex=old===""?-1:Number(old),oldItemId=Number.isInteger(oldIndex)&&oldIndex>=0?state.inventory[oldIndex]:null;
 sel.innerHTML='<option value="">Выбери предмет</option>'+state.inventory.map((id,i)=>({id,i})).filter(x=>!catalog[x.id].seasonExclusive).map(({id,i})=>'<option value="'+i+'">'+escapeHTML(catalog[id].name)+' — '+catalog[id].value.toLocaleString("ru-RU")+' ₽</option>').join("");
 if(oldItemId!==null&&oldItemId!==undefined&&state.inventory[oldIndex]===oldItemId)sel.value=old;else sel.value="";
 document.getElementById("marketListBtn").disabled=!state.inventory.some(id=>!catalog[id].seasonExclusive);
  updateMarketPriceLimit();
 document.getElementById("marketCount").textContent=rarity==="all"?listings.length+" предложений":"Показано "+sorted.length+" из "+listings.length+" лотов";
 document.getElementById("marketListings").innerHTML=sorted.length?sorted.map(l=>{const item=catalog[l.itemId],own=l.owner==="player";return '<article class="bruh-skin-card market-card rarity-'+item.rarity+'">'+skinCardBody(item,{price:l.price,priceLabel:"ЦЕНА ЛОТА",status:own?"МОЙ ЛОТ":l.owner==="bot"?"ПРЕДЛОЖЕНИЕ БОТА":"ОТ ИГРОКА"})+'<div class="market-seller">Продавец: '+escapeHTML(l.seller)+'</div><button type="button" class="bruh-skin-market-action '+(own?'':'primary')+'" '+(own?'disabled':'')+' onclick="buyMarketListing('+l.id+')">'+(own?'ТВОЙ ЛОТ':'КУПИТЬ')+'</button></article>'}).join(""):'<div class="market-empty">'+(listings.length?'В этой редкости пока нет лотов. Попробуй другой фильтр.':'Пока нет объявлений. Выставь первый скин!')+'</div>'
 const mine=listings.filter(l=>l.owner==="player");
 document.getElementById("marketOwnListings").innerHTML=mine.length?mine.map(l=>{const item=catalog[l.itemId],offer=marketBotOffer(item,l.price);return '<div class="market-own-row"><span><b>'+escapeHTML(item.name)+'</b><small>Цена лота: '+l.price.toLocaleString("ru-RU")+' ₽ · выплата бота: '+offer.toLocaleString("ru-RU")+' ₽ (без комиссии)</small></span><div class="market-own-actions"><button class="primary" onclick="sellMarketListingToBot('+l.id+')">🤖 ПРОДАТЬ БОТУ</button><button onclick="cancelMarketListing('+l.id+')">СНЯТЬ ЛОТ</button></div></div>'}).join(""):'<p class="muted">У тебя пока нет активных объявлений.</p>';
 renderBruhPriceRegister();
}

let bruhCalendarRefreshTimer=null;
function refreshBruhCalendarWhenIdle(){
 if(caseOpening||upgradeRunning){bruhCalendarRefreshTimer=setTimeout(refreshBruhCalendarWhenIdle,5000);return}
 bruhCalendarRefreshTimer=null;
 render();
}
function scheduleBruhCalendarRefresh(){
 if(bruhCalendarRefreshTimer!==null)return;
 const now=new Date(),nextMidnight=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1,0,0,1);
 bruhCalendarRefreshTimer=setTimeout(refreshBruhCalendarWhenIdle,Math.max(1000,nextMidnight.getTime()-now.getTime()));
}
document.addEventListener("visibilitychange",()=>{
 if(!document.hidden&&!caseOpening&&!upgradeRunning)render();
});

function render(){
 ensureDailyTasksCurrent();
 const catalogCountTag=document.getElementById("catalogCountTag"),caseCountTag=document.getElementById("caseCountTag");if(catalogCountTag)catalogCountTag.textContent="✦ "+catalog.length+" предметов";if(caseCountTag)caseCountTag.textContent="◈ "+cases.length+" кейсов";
 const caseGrid=document.getElementById("caseGrid");if(caseGrid){caseGrid.innerHTML=cases.map((c,i)=>`<div class="card case-card case-tone-${i%4} ${c.seasonal?"winter-case-card":""}"><div class="case-card-top"><span class="case-index">${c.seasonal?"❄️ WINTER EVENT":"CASE / "+String(i+1).padStart(2,"0")}</span><span class="case-mark">${c.seasonal?"✦ LIMITED":"✦ DROP"}</span></div><div class="caseart">${caseArtwork(i)}</div><div class="case-card-info"><h3>${c.name}</h3><div class="case-price-row"><span class="price">${c.price.toLocaleString("ru-RU")} <small>₽</small></span><span class="case-drop-count">${c.drops.length} предметов</span></div></div><button class="primary case-open-btn" onclick="showCaseDetails(${i})">ОТКРЫТЬ КЕЙС <span>↗</span></button></div>`).join("");}
 document.getElementById("cases").classList.remove("case-view-active");
 document.getElementById("balance").textContent=state.balance.toLocaleString("ru-RU");
 const heroArt=document.getElementById("heroSkinArt");if(heroArt&&catalog[35])heroArt.innerHTML=itemArt(catalog[35]);
 const inventoryValue=state.inventory.reduce((sum,id)=>sum+catalog[id].value,0);document.getElementById("inventorySummary").textContent=state.inventory.length+" шт. • оценка "+inventoryValue.toLocaleString("ru-RU")+" ₽";document.getElementById("statItems").textContent=state.inventory.length;document.getElementById("statValue").textContent=inventoryValue.toLocaleString("ru-RU")+" ₽";document.getElementById("statBalance").textContent=state.balance.toLocaleString("ru-RU")+" ₽";
 renderInventory();renderProfile();renderPass();renderJackpot();renderMarket();
 const ownedCounts=new Array(catalog.length).fill(0);state.inventory.forEach(id=>{if(ownedCounts[id]!==undefined)ownedCounts[id]++});
 const uniqueOwned=state.collectionSeen.length;renderCollectionRewards(uniqueOwned,catalog.length);document.getElementById("collectionGrid").innerHTML=catalog.map((x,i)=>{const seen=state.collectionSeen.includes(i);return '<article class="bruh-skin-card collection-skin-card rarity-'+x.rarity+' '+(seen?"collection-owned":"collection-locked")+'">'+skinCardBody(x,{status:seen?"НАЙДЕН":"ЕЩЁ НЕ ОТКРЫТ",extra:"В ИНВЕНТАРЕ: "+ownedCounts[i]})+'</article>'}).join("");
 const oldSource=document.getElementById("upgradeItem").value,oldTarget=document.getElementById("targetItem").value;
 const sourceIndex=oldSource!==""?Number(oldSource):-1,targetIndex=oldTarget!==""?Number(oldTarget):-1;
 document.getElementById("upgradeItem").innerHTML='<option value="">Выбери предмет</option>'+(Number.isInteger(sourceIndex)&&sourceIndex>=0&&sourceIndex<state.inventory.length?'<option value="'+sourceIndex+'">'+escapeHTML(catalog[state.inventory[sourceIndex]].name)+' — '+catalog[state.inventory[sourceIndex]].value+' ₽</option>':"");
 document.getElementById("targetItem").innerHTML='<option value="">Сначала выбери цель</option>'+(Number.isInteger(targetIndex)&&targetIndex>=0&&targetIndex<catalog.length?'<option value="'+targetIndex+'">'+escapeHTML(catalog[targetIndex].name)+' — '+catalog[targetIndex].value+' ₽</option>':"");
 if(sourceIndex>=0)document.getElementById("upgradeItem").value=String(sourceIndex);
 if(targetIndex>=0)document.getElementById("targetItem").value=String(targetIndex);
 renderUpgradePanels();
 document.getElementById("dailyBtn").disabled=state.lastDaily===new Date().toDateString();
 const tasks=[{id:"opens",title:"Открой 2 кейса",desc:"Прокрути рулетку и забери дроп",goal:2,reward:50,xp:50},{id:"upgrades",title:"Проведи 1 апгрейд",desc:"Попробуй улучшить любой предмет",goal:1,reward:75,xp:75},{id:"sells",title:"Продай 1 предмет",desc:"Освободи место в инвентаре",goal:1,reward:50,xp:25}];
 const tasksDone=tasks.filter(t=>state.dailyTasks[t.id]>=t.goal).length;
 document.getElementById("dailyTasksList").innerHTML=tasks.map(t=>{const progress=Math.min(t.goal,state.dailyTasks[t.id]||0),claimed=!!state.dailyTasks.claimed[t.id],ready=progress>=t.goal;return '<div class="daily-task '+(claimed?"is-claimed":ready?"is-ready":"")+'"><div class="daily-task-info"><b>'+t.title+' • +'+t.reward+' ₽ · +'+t.xp+' XP</b><small>'+t.desc+' · '+progress+'/'+t.goal+'</small><div class="daily-task-progress"><span style="width:'+(progress/t.goal*100)+'%"></span></div></div><button class="'+(ready&&!claimed?'primary':'')+'" data-claim-task="'+t.id+'" '+(!ready||claimed?'disabled':'')+'>'+(claimed?'Получено':ready?'Забрать':'В процессе')+'</button></div>'}).join("");
 document.getElementById("dailyTasksSummary").textContent=tasksDone+"/"+tasks.length+" заданий выполнено сегодня.";

 document.getElementById("refCode").textContent="BRUH"+String((window.Telegram?.WebApp?.initDataUnsafe?.user?.id)||"PLAYER").slice(-6);
 updateChance();
 scheduleBruhCalendarRefresh();
}

function renderUpgradeHistory(){
 const el=document.getElementById("upgradeHistory");if(!el)return;
 const rows=state.history.filter(h=>h.type==="win"||h.type==="loss").slice(0,5);
 el.innerHTML=rows.length?'<div style="font-weight:800;color:#dce5f2;padding:4px 8px 7px">ПОСЛЕДНИЕ АПГРЕЙДЫ</div>'+rows.map(h=>'<div class="upgrade-history-row"><span><b>'+escapeHTML(h.title)+'</b><br><small>'+escapeHTML(h.detail)+'</small></span><small>'+new Date(h.time).toLocaleTimeString("ru-RU",{hour:"2-digit",minute:"2-digit"})+'</small></div>').join(""):'<div class="upgrade-history-row">Здесь появятся результаты твоих апгрейдов.</div>';
}

function renderUpgradePanels(){
 const sg=document.getElementById("upgradeSourceGrid"),tg=document.getElementById("upgradeTargetGrid");
 const ss=document.getElementById("upgradeItem"),ts=document.getElementById("targetItem");
 if(!sg||!tg||!ss||!ts)return;
 const selected=[...upgradeSourceSelection].filter(i=>Number.isInteger(i)&&i>=0&&i<state.inventory.length&&!catalog[state.inventory[i]]?.seasonExclusive);
 const sourceIndex=selected.length?selected[0]:-1,source=sourceIndex>=0?catalog[state.inventory[sourceIndex]]:null;
 const sourceQuery=(document.getElementById("upgradeSourceSearch")?.value||"").trim().toLowerCase();
 const sourceRarity=document.getElementById("upgradeSourceRarity")?.value||"all";
 const sourceSort=document.getElementById("upgradeSourceSort")?.value||"newest";
 let sourceList=state.inventory.map((id,index)=>({x:catalog[id],id,index}))
  .filter(o=>o.x&&!o.x.seasonExclusive&&Number.isSafeInteger(o.x.value)&&o.x.value>0
   &&(sourceRarity==="all"||o.x.rarity===sourceRarity)
   &&o.x.name.toLowerCase().includes(sourceQuery));
 if(sourceSort==="value-asc")sourceList.sort((a,b)=>a.x.value-b.x.value||b.index-a.index);
 else if(sourceSort==="value-desc")sourceList.sort((a,b)=>b.x.value-a.x.value||b.index-a.index);
 else sourceList.sort((a,b)=>b.index-a.index);
 if(source&& !sourceList.some(o=>o.index===sourceIndex))sourceList.unshift({x:source,id:state.inventory[sourceIndex],index:sourceIndex});
 const sourcePageSize=48,sourceVisible=sourceList.slice(0,upgradeSourcePage*sourcePageSize+sourcePageSize);
 document.getElementById("upgradeSourceCount").textContent=sourceList.length+" доступно";
 sg.innerHTML=sourceVisible.length?sourceVisible.map(o=>'<button type="button" class="bruh-skin-card upgrade-choice rarity-'+o.x.rarity+' '+(o.index===sourceIndex?"selected":"")+'" onclick="selectUpgradeSource('+o.index+')" aria-pressed="'+(o.index===sourceIndex)+'">'+skinCardBody(o.x,{status:o.index===sourceIndex?"В СТАВКЕ":"ВЫБРАТЬ"})+'</button>').join(""):'<div class="inventory-empty">Нет подходящих предметов. Проверь фильтр или открой кейс.</div>';
 const sourceMore=document.getElementById("upgradeSourceMore");
 if(sourceMore){sourceMore.hidden=sourceVisible.length>=sourceList.length;sourceMore.textContent="Показать ещё ("+Math.max(0,sourceList.length-sourceVisible.length)+")";}
 const maxValue=source?source.value:0;
 const targetRarity=document.getElementById("upgradeTargetRarity").value;
 const targetQuery=(document.getElementById("upgradeTargetSearch").value||"").trim().toLowerCase();
 const targetSort=document.getElementById("upgradeTargetSort")?.value||"value-asc";
 const minTargetValue=Math.ceil(maxValue*upgradeMultiplier);
 let targetList=source?catalog.map((x,id)=>({x,id}))
  .filter(o=>o.x&&!o.x.seasonExclusive&&Number.isSafeInteger(o.x.value)&&o.x.value>=minTargetValue
   &&(targetRarity==="all"||o.x.rarity===targetRarity)
   &&o.x.name.toLowerCase().includes(targetQuery)):[];
 if(targetSort==="value-desc")targetList.sort((a,b)=>b.x.value-a.x.value||a.x.name.localeCompare(b.x.name,"ru"));
 else targetList.sort((a,b)=>a.x.value-b.x.value||a.x.name.localeCompare(b.x.name,"ru"));
 const targetPageSize=48,targetVisible=targetList.slice(0,upgradeTargetPage*targetPageSize+targetPageSize),targetId=ts.value===""?-1:Number(ts.value);
 document.getElementById("upgradeTargetCount").textContent=source?targetList.length+" целей · от "+minTargetValue.toLocaleString("ru-RU")+" ₽":"Сначала выбери ставку";
 tg.innerHTML=source?(targetVisible.length?targetVisible.map(o=>'<button type="button" class="bruh-skin-card upgrade-choice rarity-'+o.x.rarity+' '+(o.id===targetId?"selected":"")+'" onclick="selectUpgradeTarget('+o.id+')" aria-pressed="'+(o.id===targetId)+'">'+skinCardBody(o.x,{status:o.id===targetId?"ВЫБРАНО":"ВЫБРАТЬ"})+'</button>').join(""):'<div class="inventory-empty">Подходящих целей нет. Попробуй изменить коэффициент или фильтры.</div>'):'<div class="inventory-empty">Сначала выбери исходный предмет — здесь появятся подходящие цели.</div>';
 const targetMore=document.getElementById("upgradeTargetMore");
 if(targetMore){targetMore.hidden=targetVisible.length>=targetList.length;targetMore.textContent="Показать ещё ("+Math.max(0,targetList.length-targetVisible.length)+")";}
 document.getElementById("upgradeMultiplierHint").textContent=source?"Минимальная цена цели — "+minTargetValue.toLocaleString("ru-RU")+" ₽. Чем дороже цель, тем ниже шанс.":"Сначала выбери предмет. Цели будут рассчитаны от его стоимости.";
 const sourceHint=document.getElementById("upgradeSourceHint");
 if(sourceHint)sourceHint.textContent=source?source.name+" · "+source.value.toLocaleString("ru-RU")+" ₽":"Один предмет из инвентаря";
 const chance=source&&targetId>=0?getUpgradeChance(sourceIndex,targetId):null;
 const target=targetId>=0?catalog[targetId]:null;
 const validTarget=!!(source&&target&&!target.seasonExclusive&&target.value>=source.value*upgradeMultiplier&&(targetRarity==="all"||target.rarity===targetRarity)&&target.name.toLowerCase().includes(targetQuery));
 const insurance=document.getElementById("upgradeInsurance").checked;
 const fee=source&&chance!==null&&validTarget&&insurance?Math.ceil(source.value*.15*(1-chance/100)*1.10):0;
 const summary=document.getElementById("upgradeSelectionSummary");
 if(summary){
  const money=n=>Math.floor(Number(n)||0).toLocaleString("ru-RU")+" ₽";
  summary.innerHTML='<div><small>ТВОЯ СТАВКА</small><b>'+(source?money(source.value):"—")+'</b></div><div><small>ЦЕЛЬ</small><b>'+(validTarget?money(target.value):"Не выбрана")+'</b></div><div><small>КОЭФФИЦИЕНТ</small><b>'+(validTarget?"×"+(target.value/source.value).toFixed(2).replace(".",","):"—")+'</b></div><div><small>ВОЗВРАТ ДО СТРАХОВКИ</small><b>'+(validTarget?"100%":"—")+'</b></div>';
 }
 const insuranceHint=document.getElementById("upgradeInsuranceHint");
 if(insuranceHint){
  insuranceHint.textContent=source&&validTarget?(insurance?"Премия "+money(fee)+" за попытку. При проигрыше 15% шанс вернуть исходный предмет; премия списывается при любом исходе.":"Страховка выключена. При проигрыше ставка теряется полностью."):"Выбери ставку и цель, чтобы увидеть стоимость страховки.";
 }
 ss.innerHTML='<option value="">Выбери предмет</option>'+(source?'<option value="'+sourceIndex+'">'+escapeHTML(source.name)+' — '+source.value+' ₽</option>':"");
 ss.value=source?String(sourceIndex):"";
 ts.innerHTML='<option value="">Сначала выбери цель</option>'+(validTarget?'<option value="'+targetId+'">'+escapeHTML(target.name)+' — '+target.value+' ₽</option>':"");
 ts.value=validTarget?String(targetId):"";
}

window.loadMoreUpgradeSources=()=>{upgradeSourcePage++;renderUpgradePanels()};
window.loadMoreUpgradeTargets=()=>{upgradeTargetPage++;renderUpgradePanels()};

function updateChance(){
 const selected=[...upgradeSourceSelection].filter(i=>Number.isInteger(i)&&i>=0&&i<state.inventory.length&&!catalog[state.inventory[i]]?.seasonExclusive);
 const sourceIndex=selected.length?selected[0]:-1,source=sourceIndex>=0?catalog[state.inventory[sourceIndex]]:null;
 const targetSelect=document.getElementById("targetItem"),targetId=targetSelect.value===""?-1:Number(targetSelect.value);
 const target=targetId>=0?catalog[targetId]:null;
 const rarity=document.getElementById("upgradeTargetRarity").value;
 const query=(document.getElementById("upgradeTargetSearch").value||"").trim().toLowerCase();
 const valid=!!(source&&target&&!target.seasonExclusive&&Number.isSafeInteger(target.value)&&target.value>=source.value*upgradeMultiplier
  &&(rarity==="all"||target.rarity===rarity)&&target.name.toLowerCase().includes(query));
 const chance=valid?getUpgradeChance(sourceIndex,targetId):null;
 const insurance=document.getElementById("upgradeInsurance").checked;
 const fee=source&&valid&&chance!==null&&insurance?Math.ceil(source.value*.15*(1-chance/100)*1.10):0;
 const chanceLine=document.getElementById("chance"),btn=document.getElementById("upgradeBtn");
 const big=document.getElementById("upgradeChanceBig");
 if(!source){
  chanceLine.textContent="Выбери один предмет из инвентаря.";
  big.textContent="—%";
 }else if(!valid){
  chanceLine.textContent="Выбери цель дороже ставки минимум в "+upgradeMultiplier+" раза.";
  big.textContent="—%";
 }else{
  const ratio=target.value/source.value;
  chanceLine.textContent="Цена ставки ÷ цена цели. ×"+ratio.toFixed(2).replace(".",",")+" даёт шанс "+formatUpgradeChance(chance)+". Ожидаемая стоимость награды — 100% ставки до страховки."+(document.getElementById("upgradeInsurance").checked&&fee>state.balance?" Недостаточно средств на страховку.":"");
  big.textContent=formatUpgradeChance(chance);
 }
 btn.disabled=!valid||chance===null||upgradeRunning||(insurance&&fee>state.balance);
 renderUpgradePanels();
}

function bruhFeedback(message,kind="success"){let el=document.getElementById("bruhActionToast");if(!el){el=document.createElement("div");el.id="bruhActionToast";el.className="bruh-action-toast";el.setAttribute("role","status");el.setAttribute("aria-live","polite");document.body.appendChild(el)}el.textContent=message;el.dataset.kind=kind;el.classList.remove("visible");void el.offsetWidth;el.classList.add("visible");clearTimeout(window.__bruhToastTimer);window.__bruhToastTimer=setTimeout(()=>el.classList.remove("visible"),2100)}

function playCaseSound(kind="tick",speed=0,rarity="common"){
 if(!soundEnabled)return;
 try{
  const AudioCtx=window.AudioContext||window.webkitAudioContext;
  if(!AudioCtx)return;
  audioContext=audioContext||new AudioCtx();
  if(audioContext.state==="suspended")audioContext.resume();
  const now=audioContext.currentTime,fast=Math.max(0,Math.min(1,speed/2));
  const profiles={common:{tones:[440,554],type:"sine",duration:.24,volume:.085},rare:{tones:[523,659,784],type:"sine",duration:.34,volume:.095},epic:{tones:[587,740,880],type:"triangle",duration:.42,volume:.105},legend:{tones:[659,831,988,1318],type:"sine",duration:.58,volume:.12},mythic:{tones:[784,988,1175,1568],type:"sine",duration:.72,volume:.13}};
  const profile=profiles[rarity]||profiles.common;
  const tones=kind==="win"?profile.tones:kind==="land"?[rarity==="mythic"?196:rarity==="legend"?220:rarity==="epic"?247:294,rarity==="mythic"?392:rarity==="legend"?440:rarity==="epic"?494:587]:kind==="open"?[180,260]:[210+fast*260,300+fast*300];
  const duration=kind==="tick"?.045:kind==="land"?.42:kind==="win"?profile.duration:.32;
  const osc=audioContext.createOscillator(),gain=audioContext.createGain();osc.connect(gain);gain.connect(audioContext.destination);
  osc.type=kind==="tick"?"triangle":kind==="win"?profile.type:"sine";
  osc.frequency.setValueAtTime(tones[0],now);
  if(tones.length>1)osc.frequency.exponentialRampToValueAtTime(tones[tones.length-1],now+duration*.72);
  gain.gain.setValueAtTime(.0001,now);gain.gain.exponentialRampToValueAtTime(kind==="tick"?.025+fast*.025:kind==="land"?.085:kind==="win"?profile.volume:.11,now+.006);gain.gain.exponentialRampToValueAtTime(.0001,now+duration);
  osc.start(now);osc.stop(now+duration+.01);
  if((kind==="win"||kind==="land")&&(rarity==="legend"||rarity==="mythic")){const sub=audioContext.createOscillator(),subGain=audioContext.createGain();sub.type="sine";sub.frequency.setValueAtTime(rarity==="mythic"?110:146.83,now);sub.connect(subGain);subGain.connect(audioContext.destination);subGain.gain.setValueAtTime(.0001,now);subGain.gain.exponentialRampToValueAtTime(.055,now+.025);subGain.gain.exponentialRampToValueAtTime(.0001,now+.48);sub.start(now);sub.stop(now+.5)}
 }catch(e){}
}

function syncMediaToggles(){
 const soundBtn=document.getElementById("soundToggle"),vibrationBtn=document.getElementById("vibrationToggle"),motionBtn=document.getElementById("motionToggle");
 soundBtn.textContent=soundEnabled?"🔊 Звук: ВКЛ":"🔇 Звук: ВЫКЛ";soundBtn.title=soundEnabled?"Звук включён":"Звук выключен";soundBtn.setAttribute("aria-pressed",String(soundEnabled));
 vibrationBtn.textContent=vibrationEnabled?"📳 Вибрация: ВКЛ":"📴 Вибрация: ВЫКЛ";vibrationBtn.title=vibrationEnabled?"Вибрация включена":"Вибрация выключена";vibrationBtn.setAttribute("aria-pressed",String(vibrationEnabled));
 document.body.classList.toggle("bruh-lite-fx",liteEffectsEnabled);motionBtn.textContent=liteEffectsEnabled?"✨ FX: LITE":"✨ FX";motionBtn.title=liteEffectsEnabled?"Упрощённые декоративные эффекты":"Полные эффекты включены";motionBtn.setAttribute("aria-pressed",String(!liteEffectsEnabled));
}

function makeReelItem(id){const x=catalog[id];return `<div class="reel-item ${x.rarity}"><div class="reel-rarity-bar"></div><div class="reel-art">${itemArt(x)}</div><small>${x.name}</small><b class="reel-price">${x.value.toLocaleString("ru-RU")} ₽</b></div>`;}

function playReelTicks(track,reelWindow,duration){return new Promise(resolve=>{const first=track.children[0],second=track.children[1];if(!first||!second){resolve();return}const step=second.offsetLeft-first.offsetLeft,base=first.offsetLeft+first.offsetWidth/2,center=reelWindow.clientWidth/2,last={x:0,time:0,index:-1};let start=0,raf=0;const frame=time=>{if(!start)start=time;const elapsed=time-start,transform=getComputedStyle(track).transform;let x=0;try{x=transform&&transform!=="none"?new DOMMatrixReadOnly(transform).m41:0}catch(e){const m=transform&&transform.match(/matrix\([^,]+,[^,]+,[^,]+,[^,]+,([^,]+),/);if(m)x=Number(m[1])||0}const dt=last.time?Math.max(1,time-last.time):16,speed=Math.abs(x-last.x)/dt,index=Math.max(0,Math.min(track.children.length-1,Math.round((center-(base+x))/step)));if(index!==last.index){if(last.index!==-1)playCaseSound("tick",speed);const previous=track.children[last.index];if(previous)previous.classList.remove("is-focused");const current=track.children[index];if(current)current.classList.add("is-focused")}reelWindow.classList.toggle("is-tension",elapsed>duration*.68&&speed<.42);last.x=x;last.time=time;last.index=index;if(elapsed<duration)raf=requestAnimationFrame(frame);else{if(raf)cancelAnimationFrame(raf);reelWindow.classList.remove("is-tension");resolve()}};raf=requestAnimationFrame(frame)})}

function playDropHaptic(item){
 if(!vibrationEnabled)return;
 try{
  const tg=window.Telegram&&window.Telegram.WebApp;
  const h=tg&&tg.HapticFeedback;
  const rarity=item&&item.rarity;
  const impact=rarity==="mythic"||rarity==="legend"||rarity==="legendary"?"heavy":rarity==="epic"?"medium":rarity==="rare"?"light":"soft";
  if(h&&typeof h.impactOccurred==="function"){
   h.impactOccurred(impact);
   if(rarity==="mythic"||rarity==="legend"||rarity==="legendary")setTimeout(()=>{try{h.impactOccurred("heavy")}catch(e){}},110);
   if(typeof h.notificationOccurred==="function"&&(rarity==="mythic"||rarity==="legend"||rarity==="legendary"))h.notificationOccurred("success");
   return;
  }
  if(navigator.vibrate){
   const pattern=rarity==="mythic"?[70,35,90,35,120]:rarity==="legend"||rarity==="legendary"?[60,30,80]:rarity==="epic"?[55,25,55]:rarity==="rare"?35:15;
   navigator.vibrate(pattern);
  }
 }catch(e){}
}

function finishCaseModal(id,caseIndex){
 caseOpening=false;
 const item=catalog[id];pendingDrop={id,caseIndex};state.pendingDrop={id,caseIndex};
 const modal=document.getElementById("caseModal");modal.classList.add("show","revealed");modal.setAttribute("aria-hidden","false");document.getElementById("cases").classList.add("case-view-active");document.querySelector(".wrap")?.classList.add("case-open-view");document.body.classList.add("case-open-view");document.getElementById("caseOpeningStage").classList.add("is-complete");modal.classList.remove("done","cinematic-win","cinematic-rare","cinematic-epic","cinematic-legend","cinematic-mythic");modal.classList.add("cinematic-win","cinematic-"+item.rarity);
 const prize=document.getElementById("casePrizeReveal");
 const isSeason=!!item.seasonExclusive,isRelic=item.name==="BRUH Relic | Season One",isHighValue=item.value>=10000;
 prize.className="case-prize-reveal "+item.rarity+(isSeason?" season-exclusive-reveal":"")+(isRelic?" season-relic-reveal":"")+(isHighValue?" high-value-reveal":"");
 const highValueFX=isHighValue?'<div class="high-value-aura"></div><div class="high-value-ring ring-one"></div><div class="high-value-ring ring-two"></div><div class="high-value-stamp">✦ HIGH VALUE DROP ✦</div>':'';
 const seasonFX=isSeason?'<div class="season-reveal-aura"></div><div class="season-reveal-ring ring-one"></div><div class="season-reveal-ring ring-two"></div><div class="season-reveal-sparks">'+Array.from({length:isRelic?34:18},(_,n)=>'<i style="--sx:'+Math.random()*100+'%;--sy:'+Math.random()*100+'%;--sd:'+Math.random()*.8+'s;--sr:'+Math.floor(Math.random()*360)+'deg"></i>').join("")+'</div><div class="season-reveal-stamp">'+(isRelic?"✦ ONE OF ONE ✦":"✦ SEASON 01 EXCLUSIVE ✦")+'</div>':'';
 prize.innerHTML=seasonFX+highValueFX+itemArt(item)+'<div class="case-prize-rarity">'+(isRelic?"MYTHIC RELIC":rarityName(item.rarity)+" DROP")+'</div><h3>'+item.name+'</h3><div class="prize-value">'+item.value.toLocaleString("ru-RU")+' ₽</div><div class="case-confetti">'+Array.from({length:isRelic?46:isHighValue?40:item.rarity==="mythic"?30:item.rarity==="legend"?22:12},(_,n)=>'<i style="--x:'+(Math.random()*100)+'%;--h:'+Math.floor(Math.random()*360)+';--d:'+(Math.random()*.35)+'s;--drift:'+(Math.random()*100-50)+'px"></i>').join("")+'</div>';
 prize.classList.remove("show");void prize.offsetWidth;prize.classList.add("show");const reelWindow=modal.querySelector(".reel-window");if(reelWindow){reelWindow.classList.remove("is-spinning","is-tension");reelWindow.classList.add("is-landed","landed-"+item.rarity);const winner=modal.querySelector("#caseReelTrack .reel-item.is-winner");if(winner)winner.classList.add("landed","winner-"+item.rarity);}modal.classList.add("rarity-impact-"+item.rarity);
 document.getElementById("caseResultText").innerHTML="ВЫПАЛО: <b>"+item.name+"</b> • "+item.value.toLocaleString("ru-RU")+" ₽";
 document.getElementById("caseResultText").className="case-result-line case-open-glow";
 const decision=document.getElementById("dropDecision");decision.classList.remove("hidden");
 document.getElementById("sellDropBtn").textContent=item.seasonExclusive?"✦ ЭКСКЛЮЗИВ — ТОЛЬКО В КОЛЛЕКЦИЮ":"🪙 ПРОДАТЬ ЗА "+Math.floor(item.value).toLocaleString("ru-RU")+" ₽";
 document.getElementById("keepDropBtn").disabled=false;document.getElementById("sellDropBtn").disabled=!!item.seasonExclusive;
 document.getElementById("caseAgainBtn").disabled=true;document.getElementById("caseCloseBtn").disabled=true;
 document.getElementById("caseAgainBtn").onclick=()=>{caseOpening=false;document.getElementById("caseAgainBtn").disabled=true;document.getElementById("caseCloseBtn").disabled=true;window.openCase(caseIndex)};
 
 document.getElementById("caseCloseBtn").onclick=closeCaseModal;
 document.getElementById("dropQuickOpenBtn").onclick=()=>{if(!pendingDrop||caseOpening)return;decideDrop("keep");if(state.balance>=cases[caseIndex].price){window.openCase(caseIndex,true)}else{document.getElementById("caseResultText").textContent="Дроп сохранён. Не хватает ₽ для следующего открытия."}};
 document.getElementById("dropResult").textContent="Новый дроп: "+item.emoji+" "+item.name+" • выбери действие";
 playCaseSound("land",0,item.rarity);setTimeout(()=>playCaseSound("win",0,item.rarity),90);playDropHaptic(item);
}

function closeCaseModal(){
 if(pendingDrop)return;
 document.querySelector(".wrap")?.classList.remove("case-open-view");
 document.body.classList.remove("case-open-view");
 const modal=document.getElementById("caseModal");
 modal.classList.remove("show");modal.setAttribute("aria-hidden","true");
 document.getElementById("cases").classList.remove("case-view-active");
 caseOpening=false;
 document.querySelectorAll("#caseGrid button").forEach(b=>b.disabled=false);
 const opener=caseViewOpener;caseViewOpener=null;
 if(opener&&opener.isConnected&&typeof opener.focus==="function")requestAnimationFrame(()=>opener.focus({preventScroll:true}));
}

function ensurePageIntros(){Object.entries(pageMeta).forEach(([id,meta])=>{const panel=document.getElementById(id);if(!panel||panel.querySelector(":scope > .page-intro"))return;const intro=document.createElement("header");intro.className="page-intro";intro.innerHTML='<div><span class="page-kicker">'+meta[0]+'</span><h1>'+meta[1]+'</h1><p>'+meta[2]+'</p></div><div class="page-intro-mark"><span>BRUH</span><b>✦</b></div>'+(id!=="cases"?'<button type="button" class="page-window-close" aria-label="Закрыть раздел" onclick="window.closeGameWindow()">✕</button>':'');panel.insertBefore(intro,panel.firstChild);});}

function switchTab(tab,scrollToPanel=true){
 const allowed=["cases","profile","modes","upgrade","inventory","collection","ref","pass","jackpot","market","daily","admin"];
 if(!allowed.includes(tab))return;
 const changed=currentTab!==tab;currentTab=tab;ensurePageIntros();const pageTitles={cases:["ГЛАВНАЯ / КЕЙСЫ","Выбери свой дроп"],profile:["ЛИЧНЫЙ КАБИНЕТ","Профиль игрока"],modes:["ИГРОВОЙ ЦЕНТР","Выбери режим"],upgrade:["МАСТЕРСКАЯ","Апгрейд предметов"],inventory:["ТВОИ ПРЕДМЕТЫ","Инвентарь"],collection:["КОЛЛЕКЦИОНЕР","Коллекция"],ref:["СООБЩЕСТВО","Реферальная программа"],pass:["СЕЗОН 01","Battle Pass"],jackpot:["СООБЩЕСТВО","Джекпот"],market:["ТОРГОВАЯ ПЛОЩАДКА","Рынок"],daily:["НАГРАДЫ","Ежедневный бонус"],admin:["СИСТЕМА","Админ-панель"]};const pageLabel=document.getElementById("currentPageLabel"),pageTitle=document.getElementById("currentPageTitle");if(pageLabel&&pageTitle){pageLabel.textContent=pageTitles[tab][0];pageTitle.textContent=pageTitles[tab][1];}
 document.querySelector(".wrap").classList.toggle("tab-page-mode",tab!=="cases");document.body.classList.toggle("game-window-open",tab!=="cases");
 const mobileNavTab=["upgrade","jackpot","pass"].includes(tab)?"modes":["collection","ref","daily","admin"].includes(tab)?"profile":tab;
 const useMobileNav=window.matchMedia("(max-width:760px)").matches;
 document.querySelectorAll("nav.tabs [data-tab]").forEach(b=>b.classList.toggle("active",b.dataset.tab===(useMobileNav?mobileNavTab:tab)));
 const mobileDockTab=["upgrade","jackpot","pass"].includes(tab)?"modes":["collection","ref","daily","admin"].includes(tab)?"profile":tab;document.querySelectorAll(".mobile-dock [data-mobile-tab]").forEach(b=>b.classList.toggle("active",b.dataset.mobileTab===mobileDockTab));
 allowed.forEach(id=>{const panel=document.getElementById(id);if(!panel)return;const isActive=id===tab;panel.classList.toggle("hidden",!isActive);if(isActive&&changed){panel.classList.remove("tab-enter");void panel.offsetWidth;panel.classList.add("tab-enter");}});
 if(tab==="inventory")renderInventory();
 if(scrollToPanel){
  const panel=document.getElementById(tab);
  if(panel)requestAnimationFrame(()=>panel.scrollIntoView({behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"start"}));
 }
}

async function playUpgradeWheel(chance,won){
 const machine=document.getElementById("upgradeMachine"),wheel=document.getElementById("upgradeWheel"),items=document.getElementById("wheelItems");
 document.getElementById("wheelChanceLabel").textContent=formatUpgradeChance(chance);
 machine.classList.remove("success","fail");machine.classList.add("show");
 wheel.style.setProperty("--success-angle",(chance*3.6)+"deg");
 items.innerHTML="";
 wheel.style.transition="none";wheel.style.transform="rotate(0deg)";
 await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
 const successAngle=chance*3.6;
 const landingAngle=won?successAngle/2:successAngle+(360-successAngle)/2;
 const finalRotation=360*6+(360-landingAngle);
 wheel.style.transition="transform 3.4s cubic-bezier(.08,.72,.12,1)";
 wheel.style.transform="rotate("+finalRotation+"deg)";
 document.getElementById("upgradeStatus").textContent="Колесо вращается...";
 await sleep(3500);
 machine.classList.add(won?"success":"fail");
 document.getElementById("upgradeStatus").textContent=won?"✨ Успех! Колесо остановилось в зелёной зоне":"💥 Неудача. Колесо остановилось в тёмной зоне";
}


/* Additional interface helpers extracted from index.html */
function escapeHTML(value){return String(value??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]))}

function getPlayerLeague(score){const tiers=[{min:0,name:"Бронза",icon:"🥉"},{min:250,name:"Серебро",icon:"🥈"},{min:700,name:"Золото",icon:"🥇"},{min:1500,name:"Платина",icon:"💠"},{min:3000,name:"Алмаз",icon:"💎"},{min:6000,name:"Элита",icon:"👑"}],index=tiers.reduce((n,t,i)=>score>=t.min?i:n,0),current=tiers[index],next=tiers[index+1];return {...current,next:next?next.name+" ("+next.min+" BP)":"Максимальная лига"}}

function seasonSkinArt(item){
 const designs={
 "MP9 | BRUH Genesis":{a:"#35e5a0",b:"#102d39",glow:"#73ffd0",kind:"smg"},
 "M4A1-S | Solar Flare":{a:"#ffad42",b:"#53251d",glow:"#ffe19a",kind:"rifle"},
 "AK-47 | Neon Crown":{a:"#b28bff",b:"#241b48",glow:"#e1d3ff",kind:"ak"},
 "USP-S | Golden Oath":{a:"#f0ca69",b:"#42301a",glow:"#fff0b0",kind:"pistol"},
 "AWP | Celestial Rift":{a:"#65baff",b:"#19234f",glow:"#b9d7ff",kind:"sniper"},
 "Butterfly Knife | BRUH Eclipse":{a:"#bd8cff",b:"#281947",glow:"#ead7ff",kind:"knife"},
 "BRUH Relic | Season One":{a:"#f1d17a",b:"#3d2c19",glow:"#fff2bd",kind:"relic"}
 };
 const d=designs[item.name];if(!d)return '<div class="item-art season-art-fallback"><span>'+item.emoji+'</span></div>';
 const id="sx"+Math.abs(item.name.split("").reduce((a,c)=>a+c.charCodeAt(0),0));
 const defs='<defs><linearGradient id="'+id+'m" x1="0" y1="0" x2="1" y2="1"><stop stop-color="'+d.a+'"/><stop offset="1" stop-color="'+d.b+'"/></linearGradient><linearGradient id="'+id+'g" x1="0" y1="0" x2="1" y2="0"><stop stop-color="'+d.glow+'" stop-opacity=".05"/><stop offset=".5" stop-color="'+d.glow+'" stop-opacity=".9"/><stop offset="1" stop-color="'+d.glow+'" stop-opacity=".05"/></linearGradient><filter id="'+id+'b"><feGaussianBlur stdDeviation="5"/></filter></defs>';
 const weapon='<g stroke="'+d.glow+'" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="M22 62 L42 52 L119 52 L143 43 L171 48 L184 57 L163 68 L130 68 L111 80 L91 77 L94 67 L51 73 L35 83 Z" fill="url(#'+id+'m)"/><path d="M88 76 L108 77 L116 116 L99 117 Z" fill="url(#'+id+'m)"/><path d="M145 48 L171 42 L178 48 L158 58 Z" fill="url(#'+id+'m)"/><path d="M43 57 L118 57 M53 66 L91 65 M121 58 L151 55" fill="none" stroke="#fff" opacity=".65"/><path d="M63 53 L74 43 L104 43 L112 53" fill="none" stroke="'+d.glow+'" stroke-width="3"/><path d="M31 60 L22 55 M174 63 L187 68" fill="none" stroke="'+d.glow+'" stroke-width="3"/><path d="M101 57 L101 72" stroke="#fff" stroke-width="3"/></g>';
 const variants={
 smg:'<path d="M44 76 L52 88 L48 112 L61 114 L72 84 M75 50 L82 39 L112 39 L121 52" fill="none" stroke="'+d.glow+'" stroke-width="5"/>',
 rifle:'<path d="M28 61 L15 55 L14 66 L29 72 M63 72 L65 91 L78 93 L80 75 M130 54 L137 37 L146 39 L143 56" fill="none" stroke="'+d.glow+'" stroke-width="4"/>',
 ak:'<path d="M35 69 L24 89 L35 97 L53 75 M76 75 L87 91 L101 88 M123 55 L136 39 L145 44 L137 59" fill="none" stroke="'+d.glow+'" stroke-width="4"/><path d="M104 35 L112 23 L120 35 L132 38 L121 46 L124 58 L112 51 L100 58 L103 45 L93 38 Z" fill="'+d.a+'" stroke="'+d.glow+'" stroke-width="2"/>',
 pistol:'<path d="M44 64 L56 75 L52 105 L67 107 L76 74 M144 53 L177 53 L181 59 L147 62" fill="none" stroke="'+d.glow+'" stroke-width="4"/><path d="M85 50 L92 42 L119 42 L126 51" fill="none" stroke="'+d.glow+'" stroke-width="3"/>',
 sniper:'<path d="M78 49 L82 28 L124 28 L130 50 M87 28 L87 20 L119 20 L119 28 M46 62 L46 85 L61 88" fill="none" stroke="'+d.glow+'" stroke-width="4"/><circle cx="103" cy="24" r="13" fill="none" stroke="'+d.glow+'" stroke-width="3"/>',
 knife:'<path d="M100 65 L38 28 Q25 23 30 39 L82 69 L30 99 Q25 114 39 108 L100 74 L161 108 Q175 114 170 99 L118 69 L170 39 Q175 23 161 28 Z" fill="url(#'+id+'m)" stroke="'+d.glow+'" stroke-width="2.5"/><path d="M94 58 L106 58 L106 82 L94 82 Z" fill="#171323" stroke="'+d.glow+'" stroke-width="2"/><circle cx="100" cy="69" r="4" fill="'+d.glow+'"/>',
 relic:'<path d="M100 13 L119 42 L153 48 L128 74 L134 111 L100 94 L66 111 L72 74 L47 48 L81 42 Z" fill="url(#'+id+'m)" stroke="'+d.glow+'" stroke-width="3"/><path d="M100 31 L112 55 L100 79 L88 55 Z" fill="'+d.glow+'" opacity=".9"/><circle cx="100" cy="64" r="37" fill="none" stroke="'+d.glow+'" stroke-width="2" opacity=".7"/><path d="M75 100 Q100 119 125 100" fill="none" stroke="'+d.glow+'" stroke-width="4"/>'
 };
 const body=d.kind==="knife"||d.kind==="relic"?variants[d.kind]:weapon+variants[d.kind];
 const label=d.kind==="relic"?"ONE OF ONE":"SEASON 01 • EXCLUSIVE";
 return '<div class="item-art season-skin-art season-skin-'+d.kind+'" style="--skin-a:'+d.a+';--skin-b:'+d.b+';--skin-glow:'+d.glow+'"><svg viewBox="0 0 200 130" role="img" aria-label="'+item.name+'">'+defs+'<ellipse cx="100" cy="69" rx="76" ry="31" fill="'+d.glow+'" opacity=".18" filter="url(#'+id+'b)"/>'+body+'<path d="M18 15 H182 M18 116 H182" stroke="url(#'+id+'g)" stroke-width="1.5"/><text x="100" y="126" text-anchor="middle" fill="#fff" opacity=".8" font-size="7" font-weight="900" letter-spacing="2">BRUH • '+label+'</text></svg><span class="season-art-rarity">✦ '+(d.kind==="relic"?"ONE OF ONE":"SEASON EXCLUSIVE")+' ✦</span></div>';
}

function collectorItemArt(item){
 if(item.category==="agent" && Number.isInteger(item.agentArtIndex)){const col=item.agentArtIndex%8,row=Math.floor(item.agentArtIndex/8);return '<div class="item-art collector-art collector-agent-portrait" style="background-image:url(assets/agents/agent-roster.svg);background-size:800% 800%;background-position:'+((col/7)*100)+'% '+((row/7)*100)+'%"><strong>'+(item.agentSide==="CT"?"CT":"T")+'</strong><small>'+escapeHTML(item.faction||"")+'</small><i>'+escapeHTML(item.agentTier||"")+'</i></div>';}
 if(item.category==="agent"){
  const seed=Array.from(item.name||"AGENT").reduce((n,c)=>(n*31+c.charCodeAt(0))>>>0,7);
  const hue=seed%360,skin=["#d9a17c","#edbd98","#a96f50","#e4b18d","#79513e"][seed%5],hair=["#20232c","#49352d","#b7a18a","#17191f","#704a32"][Math.floor(seed/5)%5],gear=["#263b4b","#4b3b31","#263d34","#343747","#5a4433"][Math.floor(seed/11)%5];
  const side=item.agentSide==="CT"?"CT":"T",tier=String(item.agentTier||"AGENT").toUpperCase();
  const mask=seed%4===0,helmet=seed%3!==0,goggles=seed%5===0,beard=seed%4===1;
  const face=mask?'<path d="M66 103 Q90 115 114 103 L110 139 Q90 154 70 139Z" fill="#17212b" stroke="#718493" stroke-width="2"/><path d="M73 119 L107 119" stroke="#9eabb6" stroke-width="3"/>':'<path d="M70 105 Q90 114 110 105 L106 143 Q90 157 74 143Z" fill="'+skin+'"/>';
  const headgear=helmet?'<path d="M57 83 Q58 35 90 34 Q124 35 123 83 L113 91 L67 91Z" fill="'+gear+'" stroke="#8fa3b4" stroke-width="3"/><path d="M57 78 Q90 67 123 78" stroke="#b8c7d0" stroke-width="4"/>':'<path d="M61 70 Q90 21 119 70 L113 86 L67 86Z" fill="'+hair+'"/>';
  const beardShape=beard?'<path d="M72 137 Q90 157 108 137 L103 153 Q90 166 77 153Z" fill="'+hair+'"/>':'';
  const glasses=goggles?'<rect x="69" y="91" width="18" height="10" rx="4" fill="#111923" stroke="#9db6c6"/><rect x="93" y="91" width="18" height="10" rx="4" fill="#111923" stroke="#9db6c6"/><path d="M87 95 H93" stroke="#9db6c6" stroke-width="2"/>':'';
  const faction=escapeHTML(item.faction||"SPECIAL UNIT"),name=escapeHTML(item.name||"AGENT");
  return '<div class="item-art collector-art collector-agent-portrait" style="--agent-hue:'+hue+'"><svg viewBox="0 0 180 220" role="img" aria-label="'+name+'" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="ag'+seed+'" x2="0" y2="1"><stop stop-color="hsl('+hue+' 65% 38%)"/><stop offset="1" stop-color="#101722"/></linearGradient><radialGradient id="gl'+seed+'"><stop stop-color="hsl('+hue+' 90% 68%)" stop-opacity=".5"/><stop offset="1" stop-color="hsl('+hue+' 90% 40%)" stop-opacity="0"/></radialGradient></defs><rect width="180" height="220" fill="url(#ag'+seed+')"/><circle cx="90" cy="85" r="95" fill="url(#gl'+seed+')"/><path d="M20 220 Q25 163 62 151 L90 143 L118 151 Q155 163 160 220Z" fill="'+gear+'" stroke="#8798a6" stroke-width="2"/><path d="M65 150 L90 171 L115 150 L123 220 H57Z" fill="#17232e"/><path d="M79 139 H101 V163 Q90 174 79 163Z" fill="'+skin+'"/><path d="M64 83 Q64 55 90 53 Q116 55 116 83 V113 Q116 142 90 148 Q64 142 64 113Z" fill="'+skin+'" stroke="#3a2b27" stroke-width="2"/><path d="M65 99 Q73 91 83 98 M97 98 Q107 91 115 99" stroke="#28252a" stroke-width="4" fill="none"/><path d="M86 117 L90 120 L94 117" stroke="#754b3c" stroke-width="2" fill="none"/>'+face+beardShape+headgear+glasses+'<path d="M30 183 L56 163 M150 183 L124 163" stroke="#b8c6cf" stroke-opacity=".35" stroke-width="3"/><path d="M0 193 H180" stroke="hsl('+hue+' 90% 75%)" stroke-opacity=".6" stroke-width="2"/></svg><strong>'+side+'</strong><small>'+faction+'</small><i>'+tier+'</i></div>';
 }
 if(item.image&&(item.category==="graffiti"||item.category==="pin"))return '<div class="item-art skin-image-art collector-item-image"><img src="'+escapeHTML(item.image)+'" alt="'+escapeHTML(item.name||"Коллекционный предмет")+'" loading="lazy" decoding="async" onerror="this.parentElement.classList.add(\'is-fallback\');this.remove()" onload="this.parentElement.classList.add(\'is-loaded\')"><span class="item-art-fallback" aria-hidden="true">'+(item.category==="graffiti"?"🎨":"🏅")+'</span></div>';
 const palettes={graffiti:["#ff6bd6","#3c174a"],pin:["#f6d477","#4b3515"],music:["#a88cff","#211b4b"]},p=palettes[item.category]||palettes.pin;
 const symbol={smile:"☻",skull:"☠",dragon:"♨",gold:"★",ice:"❄",crown:"♛",night:"♫",round:"◖",anthem:"♪"}[item.art]||item.emoji;
 const title=item.category==="graffiti"?"SPRAY":item.category==="pin"?"COLLECTOR PIN":"MUSIC KIT";
 return '<div class="item-art collector-art collector-'+item.category+'" style="--collector-a:'+p[0]+';--collector-b:'+p[1]+'"><div class="collector-art-orbit"></div><strong>'+symbol+'</strong><small>'+title+'</small><i>BRUH</i></div>';
}

window.openInventoryItem=index=>{
 if(!Number.isInteger(index)||index<0||index>=state.inventory.length)return;
 const item=catalog[state.inventory[index]],modal=document.getElementById("inventoryItemModal");
 if(!item||!modal)return;
 document.getElementById("inventoryDetailArt").innerHTML=itemArt(item);
 document.getElementById("inventoryItemTitle").textContent=item.name;
 const rarity=document.getElementById("inventoryItemRarity");rarity.textContent=rarityName(item.rarity);rarity.className="inventory-detail-rarity "+item.rarity;
 document.getElementById("inventoryItemValue").textContent=item.value.toLocaleString("ru-RU")+" ₽";
 document.getElementById("inventoryItemPayout").textContent=Math.floor(item.value).toLocaleString("ru-RU")+" ₽";
 document.getElementById("inventoryItemNote").textContent=item.seasonExclusive?"Сезонный эксклюзив. Его нельзя продать или использовать в обмене.":"Продажа из инвентаря приносит 100% базовой стоимости. Выкуп лота ботом на рынке рассчитывается отдельно.";
 const sell=document.getElementById("inventoryDetailSell");sell.disabled=!!item.seasonExclusive;sell.textContent=item.seasonExclusive?"ЭКСКЛЮЗИВ":"ПРОДАТЬ ЗА "+Math.floor(item.value).toLocaleString("ru-RU")+" ₽";sell.onclick=()=>{closeInventoryItem();window.sellItem(index)};
 inventoryModalOpener=document.activeElement;
 modal.classList.add("show");modal.setAttribute("aria-hidden","false");
 document.querySelector("#inventoryItemModal .case-details-close")?.focus();
};

window.closeInventoryItem=()=>{const modal=document.getElementById("inventoryItemModal");if(modal){modal.classList.remove("show");modal.setAttribute("aria-hidden","true");if(inventoryModalOpener&&typeof inventoryModalOpener.focus==="function")inventoryModalOpener.focus();inventoryModalOpener=null}};

window.toggleInventorySelection=(index,checked)=>{
 if(!Number.isInteger(index)||index<0||index>=state.inventory.length)return;
 if(catalog[state.inventory[index]]?.seasonExclusive){inventorySelection.delete(index);return}if(checked)inventorySelection.add(index);else inventorySelection.delete(index);
 updateInventoryActions();
};

function updateMarketPriceLimit(){const select=document.getElementById("marketItem"),input=document.getElementById("marketPrice");if(!select||!input)return;const raw=select.value,index=raw===""?-1:Number(raw);if(!Number.isInteger(index)||index<0||index>=state.inventory.length){input.removeAttribute("max");input.placeholder=state.inventory.length?"Сначала выбери предмет":"Нет предметов";input.title=input.placeholder;input.disabled=true;return}const itemId=state.inventory[index],item=catalog[itemId];if(!item){input.removeAttribute("max");input.placeholder="Предмет недоступен";input.title=input.placeholder;input.disabled=true;return}const max=Math.floor(item.value*1.2);input.disabled=false;input.max=String(max);input.placeholder="Максимум: "+max.toLocaleString("ru-RU")+" ₽";input.title="Максимальная цена: "+max.toLocaleString("ru-RU")+" ₽"}

function setUpgradeMultiplier(value){if(upgradeRunning)return;const raw=Number(value),n=Math.max(1.5,Math.min(100,Math.round((Number.isFinite(raw)?raw:2)*100)/100));upgradeMultiplier=n;upgradeTargetPage=0;document.getElementById("upgradeCustomMultiplier").value=String(n);document.querySelectorAll("[data-upgrade-multiplier]").forEach(b=>b.classList.toggle("active",Number(b.dataset.upgradeMultiplier)===n));document.getElementById("targetItem").innerHTML='<option value="">Сначала выбери цель</option>';document.getElementById("upgradeResult").textContent="";updateChance()}

window.showCaseDetails=i=>{
 const c=cases[i];if(!c||caseOpening||upgradeRunning)return;caseViewOpener=document.activeElement;selectedCaseIndex=i;window.selectedCaseIndex=i;
 const modal=document.getElementById("caseModal");
 const stage=document.getElementById("caseOpeningStage");
 stage.classList.remove("is-revealing","is-complete");
 modal.classList.remove("revealed","done");
 document.getElementById("caseModalTitle").textContent=c.name;
 document.getElementById("caseDetailsSubtitle").textContent="Открывай кейс и смотри, какой предмет остановится на указателе.";
 document.getElementById("caseDetailsHero").innerHTML=caseArtwork(i);
 document.getElementById("caseDetailsSummary").innerHTML='<span>Цена: <b>'+c.price.toLocaleString("ru-RU")+' ₽</b></span><span>Предметов: <b>'+c.drops.length+'</b></span><span>Выпавший предмет можно оставить или продать</span>';
 const sortedCaseDrops=c.drops.slice().sort((a,b)=>b.weight-a.weight);
 const detailsGrid=document.getElementById("caseDetailsGrid");
 const renderCaseDrop=d=>{const item=catalog[d.id];return '<article class="bruh-skin-card drop-preview-card rarity-'+item.rarity+'">'+skinCardBody(item,{priceLabel:"СТОИМОСТЬ"})+'</article>'};
 const firstBatch=sortedCaseDrops.slice(0,80);
 detailsGrid.innerHTML=firstBatch.map(renderCaseDrop).join("");
 detailsGrid.dataset.shown=String(firstBatch.length);
 document.getElementById("caseMoreDropsBtn")?.remove();
 if(sortedCaseDrops.length>80){
  const more=document.createElement("button");more.id="caseMoreDropsBtn";more.className="secondary case-more-drops-btn";more.textContent="ПОКАЗАТЬ ЕЩЁ "+Math.min(80,sortedCaseDrops.length-80)+" ИЗ "+sortedCaseDrops.length;more.onclick=()=>window.showMoreCaseDrops();detailsGrid.insertAdjacentElement("afterend",more);
 }
 const track=document.getElementById("caseReelTrack");
 track.style.transition="none";track.style.transform="translateX(0)";
 track.innerHTML=sortedCaseDrops.slice(0,60).map(d=>makeReelItem(d.id)).join("");
 const openBtn=document.getElementById("caseDetailsOpenBtn");
 openBtn.textContent="ОТКРЫТЬ КЕЙС ЗА "+c.price.toLocaleString("ru-RU")+" ₽";
 openBtn.disabled=state.balance<c.price;
 openBtn.onclick=()=>window.openCase(i);
 const quickBtn=document.getElementById("caseQuickOpenBtn");quickBtn.disabled=state.balance<c.price;quickBtn.onclick=()=>window.openCase(i,true);
 document.getElementById("caseResultText").textContent="Лента готова к запуску";
 document.getElementById("caseResultText").className="case-result-line";
 document.getElementById("casePrizeReveal").className="case-prize-reveal";
 document.getElementById("casePrizeReveal").innerHTML="";
 document.getElementById("dropDecision").classList.add("hidden");
 document.getElementById("caseAgainBtn").disabled=true;
 document.getElementById("caseCloseBtn").disabled=true;
 document.getElementById("cases").classList.add("case-view-active");
 document.querySelector(".wrap")?.classList.add("case-open-view");
 document.body.classList.add("case-open-view");
 modal.classList.add("show");modal.setAttribute("aria-hidden","false");
 requestAnimationFrame(()=>{document.getElementById("cases").scrollIntoView({behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"start"});document.getElementById("caseModalTitle")?.focus({preventScroll:true})});
};

window.showMoreCaseDrops=()=>{
 const grid=document.getElementById("caseDetailsGrid"),button=document.getElementById("caseMoreDropsBtn"),c=cases[selectedCaseIndex];
 if(!grid||!button||!c)return;
 const sorted=c.drops.slice().sort((a,b)=>b.weight-a.weight),start=Number(grid.dataset.shown||0),end=Math.min(start+80,sorted.length);
 const html=sorted.slice(start,end).map(d=>{const item=catalog[d.id];return '<article class="bruh-skin-card drop-preview-card rarity-'+item.rarity+'">'+skinCardBody(item,{priceLabel:"СТОИМОСТЬ"})+'</article>'}).join("");
 grid.insertAdjacentHTML("beforeend",html);grid.dataset.shown=String(end);
 if(end>=sorted.length)button.remove();else button.textContent="ПОКАЗАТЬ ЕЩЁ "+Math.min(80,sorted.length-end)+" ИЗ "+sorted.length;
};
window.openContractMode=()=>{switchTab("inventory",false);requestAnimationFrame(()=>{const target=document.getElementById("contractPanel");if(target)target.scrollIntoView({behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"start"});});};


/* App data, event wiring and remaining interface setup */




 let achievementFilter="all";
 
 
 document.addEventListener("click",e=>{const b=e.target.closest("[data-ach-filter]");if(b)setAchievementFilter(b.dataset.achFilter)});








let jackpotSpinning=false;





const rarityLabels={common:"ОБЫЧНЫЙ",uncommon:"НЕОБЫЧНЫЙ",rare:"РЕДКИЙ",epic:"ЭПИЧЕСКИЙ",legend:"ЛЕГЕНДАРНЫЙ",mythic:"МИФИЧЕСКИЙ",exclusive:"ЭКСКЛЮЗИВНЫЙ"};






const caseThemes=[
 {a:"#e84b5b",b:"#631e32",kind:"crate",tag:"SUPPLY"},
 {a:"#4e9bd7",b:"#183c68",kind:"ammo",tag:"ARSENAL"},
 {a:"#54c7a0",b:"#164c49",kind:"target",tag:"HUNTER"},
 {a:"#9b7be8",b:"#39285f",kind:"scope",tag:"SNIPER"},
 {a:"#e18c45",b:"#60331f",kind:"swords",tag:"RAID"},
 {a:"#e4bf63",b:"#5a4520",kind:"diamond",tag:"ELITE"},
 {a:"#d95b77",b:"#59213c",kind:"knife",tag:"KNIFE"},
 {a:"#b28af0",b:"#39255d",kind:"crown",tag:"SECRET"},
 {a:"#6cb9d9",b:"#21435b",kind:"pistol",tag:"PISTOL"},
 {a:"#d4a15b",b:"#574022",kind:"medal",tag:"OPERATION"},
 {a:"#7f8da5",b:"#283448",kind:"mask",tag:"BLACK MARKET"},
 {a:"#e6c36a",b:"#594321",kind:"dagger",tag:"HUNT"},
 {a:"#67b9d8",b:"#21435b",kind:"gem",tag:"DOPPLER"},
 {a:"#e34b58",b:"#591c2a",kind:"crest",tag:"RED BARON"},
 {a:"#f0c45d",b:"#624516",kind:"trophy",tag:"GOLD"},
 {a:"#c99a55",b:"#382a1b",kind:"ingot",tag:"BLACK GOLD"},
 {a:"#e5c16c",b:"#55401d",kind:"emperor",tag:"EMPEROR"},
 {a:"#dc7650",b:"#4b1f26",kind:"dragon",tag:"DRAGON"},
 {a:"#9caec2",b:"#293b50",kind:"vault",tag:"LEGENDS"},
 {a:"#a98af0",b:"#2b214b",kind:"blackdiamond",tag:"BRUH EXCLUSIVE"},
 {a:"#e85c69",b:"#552034",kind:"gift",tag:"SANTA GIFT"},
 {a:"#9ce8ff",b:"#17436a",kind:"snowglobe",tag:"FROST ARSENAL"}
];

let inventoryRarity="all";
let inventorySelection=new Set();

let inventoryModalOpener=null;
let caseViewOpener=null;


document.getElementById("inventoryItemModal").addEventListener("click",e=>{if(e.target===e.currentTarget)window.closeInventoryItem()});
document.addEventListener("keydown",e=>{
 const inventoryModal=document.getElementById("inventoryItemModal"),caseModal=document.getElementById("caseModal");
 if(e.key==="Escape"){
  if(inventoryModal?.classList.contains("show")){e.preventDefault();window.closeInventoryItem();return}
  if(caseModal?.classList.contains("show")&&!caseOpening&&!pendingDrop){e.preventDefault();closeCaseModal();return}
 }
 if(e.key==="Tab"&&inventoryModal?.classList.contains("show")){
  const focusable=[...inventoryModal.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter(el=>el.offsetWidth||el.offsetHeight||el.getClientRects().length);
  if(!focusable.length){e.preventDefault();return}
  const first=focusable[0],last=focusable[focusable.length-1];
  if(e.shiftKey&&(document.activeElement===first||!inventoryModal.contains(document.activeElement))){e.preventDefault();last.focus()}
  else if(!e.shiftKey&&(document.activeElement===last||!inventoryModal.contains(document.activeElement))){e.preventDefault();first.focus()}
 }
});




const saveExportButton=document.getElementById("saveExportBtn"),saveImportButton=document.getElementById("saveImportBtn"),saveImportInput=document.getElementById("saveImportInput");
if(saveExportButton)saveExportButton.addEventListener("click",exportGameSave);
if(saveImportButton&&saveImportInput)saveImportButton.addEventListener("click",()=>saveImportInput.click());
if(saveImportInput)saveImportInput.addEventListener("change",event=>{
 const file=event.target.files?.[0];
 void importGameSaveFile(file);
 event.target.value="";
});

document.getElementById("inventorySellSelected").onclick=()=>withLock(sellSelectedItems);
document.getElementById("inventorySelectAll").onclick=()=>{const q=(document.getElementById("inventorySearch")?.value||"").trim().toLowerCase();const visible=state.inventory.map((id,index)=>({id,index,item:catalog[id]})).filter(x=>!x.item.seasonExclusive&&(inventoryRarity==="all"||x.item.rarity===inventoryRarity)&&x.item.name.toLowerCase().includes(q));const allVisible=visible.length>0&&visible.every(x=>inventorySelection.has(x.index));visible.forEach(x=>allVisible?inventorySelection.delete(x.index):inventorySelection.add(x.index));renderInventory()};
document.getElementById("inventoryClearSelected").onclick=()=>{inventorySelection.clear();renderInventory()};
document.getElementById("contractBtn").onclick=()=>withLock(runTradeUpContract);










document.getElementById("marketItem").onchange=updateMarketPriceLimit;
document.getElementById("marketListBtn").onclick=createMarketListing;
document.getElementById("marketSort").onchange=renderMarket;document.getElementById("marketRarity").onchange=renderMarket;





let upgradeSourceSelection=new Set();
 let upgradeMultiplier=2;
 let upgradeSourcePage=0,upgradeTargetPage=0;
 


document.querySelectorAll("[data-upgrade-multiplier]").forEach(b=>b.addEventListener("click",()=>setUpgradeMultiplier(b.dataset.upgradeMultiplier)));
 document.getElementById("upgradeCustomMultiplier").addEventListener("change",e=>setUpgradeMultiplier(e.target.value));
 document.getElementById("upgradeCustomMultiplier").addEventListener("input",e=>{const n=Number(e.target.value);if(!upgradeRunning&&Number.isFinite(n)&&n>=1.5&&n<=100){upgradeMultiplier=Math.round(n*100)/100;upgradeSourcePage=0;upgradeTargetPage=0;document.querySelectorAll("[data-upgrade-multiplier]").forEach(b=>b.classList.toggle("active",Number(b.dataset.upgradeMultiplier)===upgradeMultiplier));document.getElementById("targetItem").innerHTML='<option value="">Сначала выбери цель</option>';document.getElementById("upgradeResult").textContent="";updateChance()}});
 document.getElementById("upgradeSourceSearch").addEventListener("input",()=>{upgradeSourcePage=0;renderUpgradePanels()});
document.getElementById("upgradeSourceRarity").addEventListener("change",()=>{upgradeSourcePage=0;renderUpgradePanels()});
document.getElementById("upgradeSourceSort").addEventListener("change",()=>{upgradeSourcePage=0;renderUpgradePanels()});
document.getElementById("upgradeTargetSearch").addEventListener("input",()=>{upgradeTargetPage=0;document.getElementById("targetItem").innerHTML='<option value="">Сначала выбери цель</option>';updateChance()});
document.getElementById("upgradeTargetRarity").addEventListener("change",()=>{upgradeTargetPage=0;document.getElementById("targetItem").innerHTML='<option value="">Сначала выбери цель</option>';updateChance()});
document.getElementById("upgradeTargetSort").addEventListener("change",()=>{upgradeTargetPage=0;renderUpgradePanels()});
window.refreshUpgradeInsurance=()=>{
 const checkbox=document.getElementById("upgradeInsurance"),hint=document.getElementById("upgradeInsuranceHint");
 const selected=[...upgradeSourceSelection],index=selected.length===1?selected[0]:-1;
 const source=index>=0?catalog[state.inventory[index]]:null,rawTarget=document.getElementById("targetItem").value,targetId=rawTarget===""?-1:Number(rawTarget),target=targetId>=0?catalog[targetId]:null;
 const rarity=document.getElementById("upgradeTargetRarity").value,query=(document.getElementById("upgradeTargetSearch").value||"").trim().toLowerCase();
 const valid=!!(source&&target&&!source.seasonExclusive&&!target.seasonExclusive&&Number.isSafeInteger(source.value)&&Number.isSafeInteger(target.value)&&target.value>=source.value*upgradeMultiplier&&(rarity==="all"||target.rarity===rarity)&&target.name.toLowerCase().includes(query));
 const chance=valid?getUpgradeChance(index,targetId):null;
 const fee=valid&&chance!==null&&checkbox.checked?Math.ceil(source.value*.15*(1-chance/100)*1.10):0;
 window.__upgradeInsuranceDebug={checked:checkbox.checked,index,sourceValue:source?.value??null,targetId,targetValue:target?.value??null,multiplier:upgradeMultiplier,chance,fee,valid};
 if(valid&&chance!==null){
  hint.textContent=checkbox.checked?"Премия "+fee.toLocaleString("ru-RU")+" ₽ за попытку. При проигрыше 15% шанс вернуть исходный предмет; премия списывается при любом исходе.":"Страховка выключена. При проигрыше ставка теряется полностью.";
  document.getElementById("chance").textContent="Цена ставки ÷ цена цели. ×"+(target.value/source.value).toFixed(2).replace(".",",")+" даёт шанс "+formatUpgradeChance(chance)+". Ожидаемая стоимость награды — 100% ставки до страховки."+(checkbox.checked&&fee>state.balance?" Недостаточно средств на страховку.":"");
 }else{
  hint.textContent=checkbox.checked?"Выбери ставку и подходящую цель, чтобы рассчитать страховку.":"Выбери ставку и цель, чтобы увидеть стоимость страховки.";
 }
 document.getElementById("upgradeBtn").disabled=!valid||chance===null||upgradeRunning||(checkbox.checked&&fee>state.balance);
 return window.__upgradeInsuranceDebug;
};
window.toggleUpgradeInsurance=()=>{
 const checkbox=document.getElementById("upgradeInsurance"),button=document.getElementById("upgradeInsuranceToggle");
 checkbox.checked=!checkbox.checked;
 button.setAttribute("aria-pressed",String(checkbox.checked));
 button.textContent=checkbox.checked?"🛡 Страховка включена":"🛡 Страховка выключена";
 window.refreshUpgradeInsurance();
};
document.getElementById("upgradeInsuranceToggle").onclick=window.toggleUpgradeInsurance;





let actionLocked=false;

let caseOpening=false;
let soundEnabled=true,vibrationEnabled=true,liteEffectsEnabled=false;
try{soundEnabled=localStorage.getItem("bruhSoundEnabled")!=="false";vibrationEnabled=localStorage.getItem("bruhVibrationEnabled")!=="false";liteEffectsEnabled=localStorage.getItem("bruhLiteEffectsEnabled")==="true"}catch(e){}
let audioContext=null;



document.getElementById("soundToggle").onclick=()=>{soundEnabled=!soundEnabled;try{localStorage.setItem("bruhSoundEnabled",String(soundEnabled))}catch(e){}syncMediaToggles();if(soundEnabled)playCaseSound("tick")};
document.getElementById("vibrationToggle").onclick=()=>{vibrationEnabled=!vibrationEnabled;try{localStorage.setItem("bruhVibrationEnabled",String(vibrationEnabled))}catch(e){}syncMediaToggles()};
document.getElementById("motionToggle").onclick=()=>{liteEffectsEnabled=!liteEffectsEnabled;try{localStorage.setItem("bruhLiteEffectsEnabled",String(liteEffectsEnabled))}catch(e){}syncMediaToggles();bruhFeedback(liteEffectsEnabled?"Упрощённые эффекты включены":"Полные эффекты включены","neutral")};
syncMediaToggles();

let pendingDrop=state.pendingDrop?{...state.pendingDrop}:null;



document.getElementById("keepDropBtn").onclick=()=>decideDrop("keep");
document.getElementById("sellDropBtn").onclick=()=>decideDrop("sell");

let selectedCaseIndex=null;
window.closeCaseDetails=closeCaseModal;


const pageMeta={profile:["PLAYER HUB","Профиль игрока","Твоя статистика, достижения и личная витрина предметов."],modes:["GAME MODES","Игровые режимы","Выбирай режим и переходи к любимым игровым активностям."],upgrade:["UPGRADE LAB","Апгрейд предметов","Выбери предметы, настрой шанс и попробуй собрать более дорогой дроп."],inventory:["MY INVENTORY","Твой инвентарь","Управляй предметами, отбирай лучшие и продавай ненужное."],collection:["COLLECTOR ARMORY","Коллекция","Отслеживай собранные предметы и открывай награды коллекционера."],ref:["INVITE PROGRAM","Реферальная программа","Приглашай друзей и получай игровые награды за приглашения."],pass:["SEASON 01 • PROGRESSION","Боевой пропуск","Зарабатывай опыт, выполняй задания и открывай сезонные награды."],jackpot:["COMMUNITY POT","Джекпот","Внеси ставку в демо-раунд и следи за шансами участников."],market:["COMMUNITY MARKET","Торговая площадка","Выставляй предметы и изучай предложения внутриигрового рынка."],daily:["DAILY REWARDS","Ежедневные награды","Забирай ежедневный бонус и закрывай задания."],admin:["SYSTEM CONTROL","Панель управления","Инструменты тестирования демо-экономики и локального баланса."]};

let currentTab="cases";

window.closeGameWindow=()=>switchTab("cases",true);
window.switchTab=switchTab;

document.querySelector("nav.tabs").addEventListener("click",e=>{
 const button=e.target.closest("button[data-tab]");
 if(!button)return;
 e.preventDefault();
 switchTab(button.dataset.tab,true);
});document.getElementById("inventorySearch").addEventListener("input",renderInventory);document.getElementById("inventorySort").addEventListener("change",renderInventory);document.querySelectorAll("[data-rarity]").forEach(b=>b.onclick=()=>{inventoryRarity=b.dataset.rarity;document.querySelectorAll("[data-rarity]").forEach(x=>x.classList.toggle("active",x===b));renderInventory()});
document.getElementById("upgradeItem").onchange=updateChance;document.getElementById("targetItem").onchange=updateChance;
let upgradeRunning=false;


document.getElementById("upgradeBtn").onclick=window.performUpgrade;
document.getElementById("profileTitleSelect").onchange=e=>setProfileTitle(e.target.value);document.getElementById("profileFrameSelect").onchange=e=>setProfileFrame(e.target.value);
document.getElementById("dailyBtn").onclick=claimDailyBonus;
document.getElementById("weeklyTasksList").addEventListener("click",e=>{const btn=e.target.closest("[data-claim-weekly]");if(btn)claimWeeklyTask(btn.dataset.claimWeekly)});
document.getElementById("weeklyGrandClaim").onclick=claimWeeklyGrandReward;document.getElementById("seasonEventTasks").addEventListener("click",e=>{const b=e.target.closest("[data-claim-event]");if(b)claimSeasonEventTask(b.dataset.claimEvent)});document.getElementById("eventGrandClaim").onclick=claimSeasonEventGrandReward;document.getElementById("collectionRewardList").addEventListener("click",e=>{const b=e.target.closest("[data-claim-collection]");if(b)claimCollectionReward(Number(b.dataset.claimCollection))});
document.getElementById("dailyTasksList").addEventListener("click",e=>{const btn=e.target.closest("[data-claim-task]");if(btn)claimDailyTask(btn.dataset.claimTask)});
document.getElementById("copyRef").onclick=async()=>{const btn=document.getElementById("copyRef"),code=document.getElementById("refCode").textContent,link="https://t.me/BruhCasesBot?start="+encodeURIComponent(code);try{if(navigator.clipboard&&window.isSecureContext)await navigator.clipboard.writeText(link);else{const field=document.createElement("textarea");field.value=link;field.style.position="fixed";field.style.opacity="0";document.body.appendChild(field);field.select();const ok=document.execCommand("copy");field.remove();if(!ok)throw new Error("copy unavailable")}btn.textContent="Ссылка скопирована";}catch(e){btn.textContent="Не удалось скопировать";console.warn("Clipboard unavailable",e)}setTimeout(()=>{btn.textContent="Скопировать ссылку"},2200)};

document.getElementById("passRewards").addEventListener("click",e=>{const b=e.target.closest("[data-pass-claim]");if(b)claimPassReward(b.dataset.passClaim,Number(b.dataset.passIndex))});
document.getElementById("passClaimAllBtn").onclick=claimAllPassRewards;
document.getElementById("passPremiumBtn").onclick=purchasePremiumPass;
document.getElementById("jackpotDifficulty").onchange=e=>setJackpotDifficulty(e.target.value);
 document.getElementById("jackpotBet").onchange=renderJackpot;
document.getElementById("jackpotBet").addEventListener("input",renderJackpot);document.getElementById("jackpotJoin").onclick=joinJackpot;
document.getElementById("jackpotSpin").onclick=async()=>{
 const entries=state.jackpot.entries;
 if(jackpotSpinning||!entries.some(e=>e.name==="Ты")){document.getElementById("jackpotResult").textContent="Сначала внеси ₽ в банк.";return}
 const round=drawJackpotWinner(jackpotPool());
 if(!round){document.getElementById("jackpotResult").textContent="Не удалось проверить банк. Обнови страницу и попробуй снова.";return}
 const {winner,total,mine,center}=round,wheel=document.getElementById("jackpotWheel");
 jackpotSpinning=true;renderJackpot();
 // Settle and persist BEFORE animation. A reload can no longer replay this pot.
 const result=settleJackpotRound(winner,total,mine,round.pool);
 if(!result){jackpotSpinning=false;document.getElementById("jackpotResult").textContent="Не удалось безопасно завершить раунд. Ставки сохранены.";renderJackpot();return}
 try{
  wheel.style.transition="none";wheel.style.transform="rotate(0deg)";void wheel.offsetWidth;
  wheel.style.transition="transform 6.4s cubic-bezier(.08,.72,.08,1)";
  wheel.style.transform="rotate("+(360*7-center)+"deg)";
  document.getElementById("jackpotResult").textContent="🎰 Рулетка вращается...";
  await new Promise(resolve=>setTimeout(resolve,6600));
  document.getElementById("jackpotResult").textContent=result;
 }catch(error){console.warn("Jackpot animation failed after the round was saved",error);document.getElementById("jackpotResult").textContent=result}
 finally{jackpotSpinning=false;renderJackpot()}
};
document.getElementById("adminGive").onclick=()=>adminChange(1);document.getElementById("adminTake").onclick=()=>adminChange(-1);

const initializeBruhApp=async()=>{
 if(window.Telegram?.WebApp){Telegram.WebApp.ready();Telegram.WebApp.expand();try{Telegram.WebApp.setHeaderColor("#0b0d12");Telegram.WebApp.setBackgroundColor("#0b0d12");Telegram.WebApp.enableClosingConfirmation()}catch(e){}}
 const cloudResult=await(window.bruhCloudSyncReady||Promise.resolve({available:false}));
 if(cloudResult?.reloadRequired){window.location.reload();return}
 if(pendingDrop&&state.pendingDrop)finishCaseModal(pendingDrop.id,pendingDrop.caseIndex);
 save();
 const heroGreeting=document.getElementById("heroGreeting");if(heroGreeting){const user=window.Telegram?.WebApp?.initDataUnsafe?.user,first=(user?.first_name||"").trim();heroGreeting.textContent=first?("ПРИВЕТ, "+first.toLocaleUpperCase("ru-RU")+"! 👋"):"РАДЫ ТЕБЯ ВИДЕТЬ 👋"}
};
initializeBruhApp().catch(error=>{console.warn("Ошибка запуска BRUH CASES",error);save()});
