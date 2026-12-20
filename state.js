/* BRUH CASES — persistent player state, migration and storage */
// Loaded after data.js and before the main game script.
 const defaultState=()=>({schemaVersion:3,balance:500,inventory:[],lastDaily:"",stats:{cases:0,upgrades:0,wins:0,losses:0,sales:0,mythicDrops:0},achievements:{unlocked:[],title:"",frame:""},progression:{xp:0,claimedLevels:[]},collectionSeen:[],collectionRewards:[],seasonEvent:{endsAt:Date.now()+12096e5,cases:0,upgrades:0,sales:0,claimed:[],grandClaimed:false},history:[],battlePass:{xp:0,claimedFree:[],claimedPremium:[],premium:false},jackpot:{entries:[],lastResult:"",botRatios:null,difficulty:"normal",history:[]},market:{listings:[],nextId:1},dailyTasks:{date:"",opens:0,upgrades:0,sells:0,claimed:{}},weeklyTasks:{week:"",cases:0,upgrades:0,sales:0,passRewards:0,claimed:{},grandClaimed:false},pendingDrop:null});
let state;
try{
 const readSavedState=key=>{try{const parsed=JSON.parse(localStorage.getItem(key)||"null");return parsed&&typeof parsed==="object"&&!Array.isArray(parsed)?parsed:null}catch(error){return null}};
 const stored=readSavedState("bruhDemo")||readSavedState("bruhDemoBackup")||readSavedState("bruhDemoPreImportBackup");
 state=stored?{...defaultState(),...stored}:defaultState();
 if(!readSavedState("bruhDemo")&&(readSavedState("bruhDemoBackup")||readSavedState("bruhDemoPreImportBackup")))console.warn("Основное сохранение повреждено: восстановлено из резервной копии.");
}catch(e){state=defaultState();console.warn("Не удалось загрузить локальное сохранение",e)}
state.schemaVersion=3;state.inventory=Array.isArray(state.inventory)?state.inventory.filter(id=>Number.isSafeInteger(id)&&id>=0&&id<catalog.length&&!!catalog[id]):[];state.progression=state.progression&&typeof state.progression==="object"?state.progression:{xp:0,claimedLevels:[]};state.progression.xp=Math.max(0,Math.min(49500,Math.floor(Number(state.progression.xp)||0)));state.progression.claimedLevels=[...new Set((Array.isArray(state.progression.claimedLevels)?state.progression.claimedLevels:[]).filter(n=>Number.isInteger(n)&&n>=5&&n<=100&&n%5===0))];state.collectionSeen=[...new Set([...(Array.isArray(state.collectionSeen)?state.collectionSeen:[]),...(Array.isArray(state.inventory)?state.inventory:[]).filter(Number.isInteger)])].filter(id=>id>=0&&id<catalog.length);state.collectionRewards=[...new Set((Array.isArray(state.collectionRewards)?state.collectionRewards:[]).filter(n=>[25,50,75,100].includes(n)))];state.seasonEvent=state.seasonEvent&&typeof state.seasonEvent==="object"?state.seasonEvent:{endsAt:Date.now()+12096e5,cases:0,upgrades:0,sales:0,claimed:[],grandClaimed:false};if(!Number.isFinite(Number(state.seasonEvent.endsAt))||Number(state.seasonEvent.endsAt)<=Date.now())state.seasonEvent={endsAt:Date.now()+12096e5,cases:0,upgrades:0,sales:0,claimed:[],grandClaimed:false};["cases","upgrades","sales"].forEach(k=>state.seasonEvent[k]=Math.max(0,Math.floor(Number(state.seasonEvent[k])||0)));state.seasonEvent.claimed=[...new Set((Array.isArray(state.seasonEvent.claimed)?state.seasonEvent.claimed:[]).filter(x=>["cases","upgrades","sales"].includes(x)))];state.seasonEvent.grandClaimed=!!state.seasonEvent.grandClaimed;
const savedBalance=Number(state.balance);state.balance=Number.isFinite(savedBalance)?Math.min(Number.MAX_SAFE_INTEGER,Math.max(0,Math.floor(savedBalance))):500;
const savedPendingDrop=state.pendingDrop;state.pendingDrop=savedPendingDrop&&Number.isInteger(savedPendingDrop.id)&&!!catalog[savedPendingDrop.id]&&Number.isInteger(savedPendingDrop.caseIndex)&&!!cases[savedPendingDrop.caseIndex]&&cases[savedPendingDrop.caseIndex].drops.some(drop=>drop&&drop.id===savedPendingDrop.id)?{id:savedPendingDrop.id,caseIndex:savedPendingDrop.caseIndex}:null;
state.stats=state.stats&&typeof state.stats==="object"&&!Array.isArray(state.stats)?state.stats:{};const safeCounter=value=>{const n=Number(value);return Number.isSafeInteger(n)&&n>=0?n:0};
["cases","upgrades","wins","losses","sales","mythicDrops"].forEach(k=>state.stats[k]=safeCounter(state.stats[k]));state.achievements=state.achievements&&typeof state.achievements==="object"?state.achievements:{unlocked:[],title:"",frame:""};state.achievements.unlocked=[...new Set((Array.isArray(state.achievements.unlocked)?state.achievements.unlocked:[]).filter(x=>typeof x==="string"))];state.achievements.title=String(state.achievements.title||"");state.achievements.frame=String(state.achievements.frame||"");
const historyTypes=["bonus","buy","case","contract","loss","market","sell","win"];state.history=Array.isArray(state.history)?state.history.filter(x=>x&&typeof x==="object"&&typeof x.title==="string").slice(0,30).map(x=>({type:historyTypes.includes(x.type)?x.type:"bonus",title:x.title.slice(0,120),detail:String(x.detail??"").slice(0,240),rarity:["common","uncommon","rare","epic","legend","legendary","mythic"].includes(x.rarity)?x.rarity:"",time:Number.isFinite(Number(x.time))?Number(x.time):Date.now()})):[];
state.battlePass=state.battlePass&&typeof state.battlePass==="object"?state.battlePass:{xp:0,claimedFree:[],claimedPremium:[],premium:false};state.battlePass.xp=Math.max(0,Math.min(5000,Math.floor(Number(state.battlePass.xp)||0)));state.battlePass.claimedFree=[...new Set((Array.isArray(state.battlePass.claimedFree)?state.battlePass.claimedFree:[]).filter(i=>Number.isInteger(i)&&i>=0&&i<50))];state.battlePass.claimedPremium=[...new Set((Array.isArray(state.battlePass.claimedPremium)?state.battlePass.claimedPremium:[]).filter(i=>Number.isInteger(i)&&i>=0&&i<50))];state.battlePass.premium=!!state.battlePass.premium;state.progression.xp=Math.max(state.progression.xp,state.battlePass.xp);
state.jackpot=state.jackpot&&typeof state.jackpot==="object"?state.jackpot:{entries:[],lastResult:""};state.jackpot.entries=Array.isArray(state.jackpot.entries)?state.jackpot.entries.filter(x=>x&&x.name==="Ты"&&Number.isSafeInteger(Number(x.amount))&&Number(x.amount)>0).map(x=>({name:"Ты",amount:Number(x.amount)})).slice(-20):[];state.jackpot.lastResult=String(state.jackpot.lastResult||"");state.jackpot.botRatios=Array.isArray(state.jackpot.botRatios)&&state.jackpot.botRatios.length===3?state.jackpot.botRatios.map(x=>Math.max(.1,Math.min(2.5,Number(x)||.1))):null;state.jackpot.difficulty=["calm","normal","aggressive"].includes(state.jackpot.difficulty)?state.jackpot.difficulty:"normal";state.jackpot.history=Array.isArray(state.jackpot.history)?state.jackpot.history.filter(x=>x&&typeof x.winner==="string"&&Number.isSafeInteger(Number(x.pot))&&Number(x.pot)>=0).slice(0,10).map(x=>({winner:x.winner.slice(0,32),pot:Number(x.pot),mine:safeCounter(x.mine),date:String(x.date??"").slice(0,40)})):[];
function markCollectionItem(id){if(Number.isInteger(id)&&id>=0&&id<catalog.length&&!state.collectionSeen.includes(id))state.collectionSeen.push(id)}
state.lastDaily=typeof state.lastDaily==="string"?state.lastDaily:"";
const todayKey=new Date().toDateString(),oldTasks=state.dailyTasks&&typeof state.dailyTasks==="object"?state.dailyTasks:{};
const validDailyClaims=oldTasks.claimed&&typeof oldTasks.claimed==="object"&&!Array.isArray(oldTasks.claimed)?oldTasks.claimed:{};state.dailyTasks=oldTasks.date===todayKey?{date:todayKey,opens:Math.min(2,Math.max(0,Math.floor(Number(oldTasks.opens)||0))),upgrades:Math.min(1,Math.max(0,Math.floor(Number(oldTasks.upgrades)||0))),sells:Math.min(1,Math.max(0,Math.floor(Number(oldTasks.sells)||0))),claimed:{opens:validDailyClaims.opens===true,upgrades:validDailyClaims.upgrades===true,sells:validDailyClaims.sells===true}}:{date:todayKey,opens:0,upgrades:0,sells:0,claimed:{}};
function currentWeekKey(date=new Date()){const d=new Date(date.getFullYear(),date.getMonth(),date.getDate()),day=(d.getDay()+6)%7;d.setDate(d.getDate()-day);return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")}
const oldWeekly=state.weeklyTasks&&typeof state.weeklyTasks==="object"?state.weeklyTasks:{},validWeeklyClaims=oldWeekly.claimed&&typeof oldWeekly.claimed==="object"&&!Array.isArray(oldWeekly.claimed)?oldWeekly.claimed:{};state.weeklyTasks=oldWeekly.week===currentWeekKey()?{week:oldWeekly.week,cases:Math.min(20,Math.max(0,Math.floor(Number(oldWeekly.cases)||0))),upgrades:Math.min(10,Math.max(0,Math.floor(Number(oldWeekly.upgrades)||0))),sales:Math.min(10,Math.max(0,Math.floor(Number(oldWeekly.sales)||0))),passRewards:Math.min(3,Math.max(0,Math.floor(Number(oldWeekly.passRewards)||0))),claimed:{cases:validWeeklyClaims.cases===true,upgrades:validWeeklyClaims.upgrades===true,sales:validWeeklyClaims.sales===true,passRewards:validWeeklyClaims.passRewards===true},grandClaimed:oldWeekly.grandClaimed===true}:{week:currentWeekKey(),cases:0,upgrades:0,sales:0,passRewards:0,claimed:{},grandClaimed:false};
state.market=state.market&&typeof state.market==="object"&&!Array.isArray(state.market)?state.market:{listings:[],nextId:1};
const marketSeenIds=new Set(),rawMarketListings=Array.isArray(state.market.listings)?state.market.listings:[];
state.market.listings=[];
rawMarketListings.forEach(x=>{
 if(!x||typeof x!=="object"||Array.isArray(x))return;
 const owner=x.owner,itemId=Number(x.itemId),id=Number(x.id),item=Number.isSafeInteger(itemId)?catalog[itemId]:null;
 if(Number.isSafeInteger(id)&&id>0&&marketSeenIds.has(id)){if(owner==="player"&&item)state.inventory.push(itemId);return}
 const restorePlayerItem=()=>{if(owner==="player"&&item)state.inventory.push(itemId)};
 if(!Number.isSafeInteger(id)||id<1||!Number.isSafeInteger(itemId)||!item||item.seasonExclusive||!["player","bot"].includes(owner)){restorePlayerItem();return}
 const rawPrice=Number(x.price);
 if(!Number.isSafeInteger(rawPrice)||rawPrice<1){restorePlayerItem();return}
 if(owner==="player"&&rawPrice>Math.floor(item.value*1.2)){restorePlayerItem();return}
 if(state.market.listings.length>=500){restorePlayerItem();return}
 marketSeenIds.add(id);
 const botMistake=owner==="bot"&&x.botMistake===true;
 const price=owner==="bot"?(botMistake?Math.max(1,Math.floor(item.value*.05)):Math.max(1,Math.floor(item.value))):rawPrice;
 state.market.listings.push({id,itemId,price,botMistake,seller:String(x.seller||"Игрок").slice(0,40),owner});
});
const maxMarketId=state.market.listings.reduce((m,x)=>Math.max(m,x.id),0),savedNextId=Number(state.market.nextId);
state.market.nextId=Number.isSafeInteger(savedNextId)&&savedNextId>maxMarketId?savedNextId:maxMarketId<Number.MAX_SAFE_INTEGER?maxMarketId+1:Number.MAX_SAFE_INTEGER;
if(!state.market.listings.length){
 state.market.nextId=1;
 const stock=[0,3,7,11,15,19,23,27,31,35,39,41].filter(id=>catalog[id]),sellers=["MarketBot","SkinDealer","TradeHub","BRUH Trader"];
 state.market.listings=stock.map((itemId,index)=>{
  const botMistake=Math.random()<0.0005,basePrice=Math.max(1,Math.floor(Number(catalog[itemId].value)||1));
  return{id:state.market.nextId++,itemId,price:botMistake?Math.max(1,Math.floor(basePrice*.05)):basePrice,botMistake,seller:sellers[index%sellers.length],owner:"bot"};
 });
}
if(!state.market.butterflyDopplerSeeded){
 const dopplerSeedIds=Object.values(butterflyDopplerIds),sellers=["MarketBot","SkinDealer","TradeHub","BRUH Trader"];
 dopplerSeedIds.forEach((itemId,index)=>{
  if(!Number.isSafeInteger(state.market.nextId)||state.market.nextId>=Number.MAX_SAFE_INTEGER)return;
  if(state.market.listings.some(listing=>listing.owner==="bot"&&listing.itemId===itemId))return;
  const item=catalog[itemId],botMistake=Math.random()<0.0005,basePrice=Math.max(1,Math.floor(Number(item.value)||1));
  state.market.listings.push({id:state.market.nextId++,itemId,price:botMistake?Math.max(1,Math.floor(basePrice*.05)):basePrice,botMistake,seller:sellers[index%sellers.length],owner:"bot"});
 });
 state.market.butterflyDopplerSeeded=true;
}
state.inventory=(Array.isArray(state.inventory)?state.inventory:[]).map(item=>{
 if(Number.isInteger(item)&&catalog[item])return item;
 if(item&&typeof item==="object"){const byName=catalog.findIndex(x=>x.name===item.name);if(byName>=0)return byName;const byValue=catalog.findIndex(x=>Number(x.value)===Number(item.value));if(byValue>=0)return byValue}
 const n=Number(item);return Number.isInteger(n)&&catalog[n]?n:null;
}).filter(x=>x!==null);state.inventory.forEach(markCollectionItem);

state.syncUpdatedAt=Math.max(0,Number(state.syncUpdatedAt)||0);

/* Telegram CloudStorage sync — optional cross-device backup for Mini App users. */
const bruhCloudApi=(()=>{try{return window.Telegram?.WebApp?.CloudStorage||null}catch(e){return null}})();
const bruhCloudPrefix="bruh_state_v1";
const bruhCloudChunkSize=3500;
const bruhCloudMaxChunks=48;
let bruhCloudWritesReady=false;
let bruhCloudPendingSnapshot=null;
let bruhCloudWriteActive=false;
let bruhCloudGeneration=0;
let bruhCloudLastSeenGeneration=null;
const bruhCloudChecksum=value=>{let hash=2166136261;for(let i=0;i<value.length;i++)hash=Math.imul(hash^value.charCodeAt(i),16777619);return(hash>>>0).toString(16)};
const bruhCloudGet=key=>new Promise((resolve,reject)=>{let settled=false;const timer=setTimeout(()=>{if(!settled){settled=true;reject(new Error("CloudStorage get timeout"))}},4500);try{bruhCloudApi.getItem(key,(error,value)=>{if(settled)return;settled=true;clearTimeout(timer);if(error)reject(new Error(String(error)));else resolve(value||"")})}catch(error){clearTimeout(timer);reject(error)}});
const bruhCloudSet=(key,value)=>new Promise((resolve,reject)=>{let settled=false;const timer=setTimeout(()=>{if(!settled){settled=true;reject(new Error("CloudStorage set timeout"))}},4500);try{bruhCloudApi.setItem(key,value,(error,stored)=>{if(settled)return;settled=true;clearTimeout(timer);if(error)reject(new Error(String(error)));else if(stored===false)reject(new Error("CloudStorage did not confirm the write"));else resolve(true)})}catch(error){clearTimeout(timer);reject(error)}});
const bruhCloudRemove=key=>new Promise(resolve=>{let settled=false;const timer=setTimeout(()=>{if(!settled){settled=true;resolve(false)}},1500);try{bruhCloudApi.removeItem(key,error=>{if(settled)return;settled=true;clearTimeout(timer);resolve(!error)})}catch(e){clearTimeout(timer);resolve(false)}});
const bruhCloudQueueSnapshot=serialized=>{bruhCloudPendingSnapshot=serialized;if(!bruhCloudWriteActive)void bruhCloudPumpWrites()};
const bruhCloudPumpWrites=async()=>{
 if(bruhCloudWriteActive||!bruhCloudWritesReady||!bruhCloudApi)return;
 bruhCloudWriteActive=true;
 while(bruhCloudPendingSnapshot){
  const payload=bruhCloudPendingSnapshot;bruhCloudPendingSnapshot=null;
  try{
   if(payload.length>bruhCloudChunkSize*bruhCloudMaxChunks)throw new Error("Save is too large for Telegram CloudStorage");
   const previousRaw=await bruhCloudGet(bruhCloudPrefix+"_meta").catch(()=> "");
   let currentGeneration=null;
   if(previousRaw){const currentManifest=JSON.parse(previousRaw);if(typeof currentManifest.generation!=="string")throw new Error("Invalid current CloudStorage manifest");currentGeneration=currentManifest.generation}
   if(currentGeneration!==bruhCloudLastSeenGeneration){
    bruhCloudWritesReady=false;
    console.warn("Облачное сохранение изменилось на другом устройстве. Запись остановлена, чтобы не затереть более новую версию.");
    break;
   }
   const chunks=[];for(let i=0;i<payload.length;i+=bruhCloudChunkSize)chunks.push(payload.slice(i,i+bruhCloudChunkSize));
   const generation=Date.now().toString(36)+"_"+(++bruhCloudGeneration).toString(36)+"_"+Math.random().toString(36).slice(2,7);
   for(let i=0;i<chunks.length;i++)await bruhCloudSet(bruhCloudPrefix+"_"+generation+"_"+i,chunks[i]);
   const latestRaw=await bruhCloudGet(bruhCloudPrefix+"_meta");
   if(latestRaw!==previousRaw){
    bruhCloudWritesReady=false;
    console.warn("Облачное сохранение изменилось во время подготовки записи. Публикация остановлена, чтобы не затереть данные другого устройства.");
    break;
   }
   const snapshot=JSON.parse(payload);
   const manifest={version:1,generation,chunks:chunks.length,length:payload.length,checksum:bruhCloudChecksum(payload),updatedAt:Number(snapshot.syncUpdatedAt)||Date.now()};
   await bruhCloudSet(bruhCloudPrefix+"_meta",JSON.stringify(manifest));
   bruhCloudLastSeenGeneration=generation;
   if(previousRaw){try{const previous=JSON.parse(previousRaw);if(previous.generation&&Number.isInteger(previous.chunks)&&previous.chunks>0&&previous.chunks<=bruhCloudMaxChunks){for(let i=0;i<previous.chunks;i++)await bruhCloudRemove(bruhCloudPrefix+"_"+previous.generation+"_"+i)}}catch(e){}}
  }catch(error){console.warn("Не удалось синхронизировать сохранение с Telegram CloudStorage",error)}
 }
 bruhCloudWriteActive=false;
 if(bruhCloudPendingSnapshot)void bruhCloudPumpWrites();
};
window.bruhCloudSyncReady=(async()=>{
 if(!bruhCloudApi||typeof bruhCloudApi.getItem!=="function"||typeof bruhCloudApi.setItem!=="function")return{available:false,mode:"local-only"};
 try{
  const rawManifest=await bruhCloudGet(bruhCloudPrefix+"_meta");
  if(rawManifest){
   const manifest=JSON.parse(rawManifest);
   if(manifest.version!==1||typeof manifest.generation!=="string"||!Number.isInteger(manifest.chunks)||manifest.chunks<1||manifest.chunks>bruhCloudMaxChunks||!Number.isInteger(manifest.length)||manifest.length<1||manifest.length>bruhCloudChunkSize*bruhCloudMaxChunks)throw new Error("Invalid CloudStorage manifest");
   bruhCloudLastSeenGeneration=manifest.generation;
   let payload="";for(let i=0;i<manifest.chunks;i++){const part=await bruhCloudGet(bruhCloudPrefix+"_"+manifest.generation+"_"+i);if(!part)throw new Error("CloudStorage snapshot is incomplete");payload+=part}
   if(payload.length!==manifest.length||bruhCloudChecksum(payload)!==manifest.checksum)throw new Error("CloudStorage snapshot checksum mismatch");
   const remote=JSON.parse(payload);
   if(!remote||typeof remote!=="object"||Array.isArray(remote)||!Number.isFinite(Number(remote.schemaVersion))||Number(remote.schemaVersion)>3)throw new Error("CloudStorage snapshot has an unsupported format");
   const remoteTime=Math.max(0,Number(manifest.updatedAt)||Number(remote.syncUpdatedAt)||0);
   if(remoteTime>state.syncUpdatedAt){
    try{const local=localStorage.getItem("bruhDemo");if(local)localStorage.setItem("bruhDemoBackup",local);localStorage.setItem("bruhDemo",payload);return{available:true,mode:"cloud-restored",reloadRequired:true}}catch(error){console.warn("Не удалось восстановить сохранение из Telegram CloudStorage",error)}
   }
  }
  bruhCloudWritesReady=true;
  return{available:true,mode:"cloud-ready"};
 }catch(error){console.warn("Telegram CloudStorage недоступен, продолжаем с локальным сохранением",error);bruhCloudWritesReady=true;return{available:true,mode:"local-fallback"}}
})();
const save=()=>{syncAchievements();syncPlayerLevelRewards();state.syncUpdatedAt=Math.max(Date.now(),Number(state.syncUpdatedAt||0)+1);const serialized=JSON.stringify(state);try{const previous=localStorage.getItem("bruhDemo");if(previous){try{const parsed=JSON.parse(previous);if(parsed&&typeof parsed==="object"&&!Array.isArray(parsed))localStorage.setItem("bruhDemoBackup",previous)}catch(e){}}}catch(e){console.warn("Не удалось обновить резервную копию сохранения",e)}try{localStorage.setItem("bruhDemo",serialized)}catch(e){console.warn("Не удалось сохранить локальное состояние игры",e)}if(bruhCloudWritesReady)bruhCloudQueueSnapshot(serialized);else bruhCloudPendingSnapshot=serialized;render()};
