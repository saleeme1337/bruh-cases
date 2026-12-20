/* BRUH CASES — game rules and state-changing operations */
function addHistory(type,title,detail,rarity=""){state.history.unshift({type,title,detail,rarity,time:Date.now()});state.history=state.history.slice(0,30)}

function bruhScore(){return state.stats.cases*10+state.stats.wins*35+state.stats.upgrades*8+state.stats.sales*3+state.inventory.reduce((sum,id)=>sum+Math.floor(catalog[id].value/100),0)}

function achievementValue(def){return def.stat==="passXP"?state.battlePass.xp:Number(state.stats[def.stat])||0}

function syncAchievements(){if(!state.achievements||!Array.isArray(state.achievements.unlocked))state.achievements={unlocked:[],title:"",frame:""};let changed=false;for(const a of achievementDefs){if(achievementValue(a)>=a.goal&&!state.achievements.unlocked.includes(a.id)){state.achievements.unlocked.push(a.id);state.balance+=a.reward;addHistory("bonus","🏆 Достижение: "+a.name,"Награда +"+a.reward.toLocaleString("ru-RU")+" ₽");changed=true}}return changed}

function playerLevel(){return Math.min(100,Math.floor(state.progression.xp/500)+1)}

function syncPlayerLevelRewards(){for(const level of playerMilestoneLevels)if(playerLevel()>=level&&!state.progression.claimedLevels.includes(level)){state.progression.claimedLevels.push(level);const reward=level*20;state.balance+=reward;addHistory("bonus","Уровень игрока "+level,"Награда за уровень: +"+reward.toLocaleString("ru-RU")+" ₽")}}

function addPassXP(n){const amount=Math.max(0,Math.floor(Number(n)||0));state.battlePass.xp=Math.min(5000,state.battlePass.xp+amount);state.progression.xp=Math.min(49500,state.progression.xp+amount)}

function addSeasonProgress(id,n=1){const q=eventQuestDefs.find(x=>x.id===id);if(q)state.seasonEvent[id]=Math.min(q.goal,(state.seasonEvent[id]||0)+Math.max(0,Math.floor(Number(n)||0)))}

function addWeeklyProgress(id,amount=1){if(!state.weeklyTasks||state.weeklyTasks.week!==currentWeekKey())state.weeklyTasks={week:currentWeekKey(),cases:0,upgrades:0,sales:0,passRewards:0,claimed:{},grandClaimed:false};const def=weeklyQuestDefs.find(x=>x.id===id);if(def)state.weeklyTasks[id]=Math.min(def.goal,(Number(state.weeklyTasks[id])||0)+Math.max(0,Math.floor(Number(amount)||0)))}

function claimPassReward(track,i,persist=true){if(!["free","premium"].includes(track)||!Number.isInteger(i)||i<0||i>49)return;const prem=track==="premium",claimed=prem?state.battlePass.claimedPremium:state.battlePass.claimedFree,reward=prem?passPremium[i]:passFree[i];if(state.battlePass.xp<(i+1)*100||claimed.includes(i)||(prem&&!state.battlePass.premium))return;let detail="";if(reward){state.balance+=reward;detail="+"+reward+" ₽"}else{const itemId=seasonExclusiveIds[track]?.[i];if(!Number.isInteger(itemId)||!catalog[itemId])return;state.inventory.push(itemId);markCollectionItem(itemId);detail="Эксклюзивный предмет: "+catalog[itemId].name}claimed.push(i);addWeeklyProgress("passRewards");addHistory("bonus","Награда Battle Pass",detail);if(persist){bruhFeedback("Награда Battle Pass получена");save()}}

function syncJackpotBots(){const mine=state.jackpot.entries.filter(e=>e.name==="Ты").reduce((s,e)=>s+e.amount,0);if(!mine){state.jackpot.botRatios=null;return[]}if(!state.jackpot.botRatios){const profile=jackpotBotProfiles[state.jackpot.difficulty]||jackpotBotProfiles.normal;state.jackpot.botRatios=profile.map(([min,max])=>min+Math.random()*(max-min))}return jackpotBotNames.map((name,i)=>({name,amount:Math.max(1,Math.round(mine*state.jackpot.botRatios[i]))}))}

function jackpotPool(){return state.jackpot.entries.length?[...state.jackpot.entries,...syncJackpotBots()]:[]}

function sellSelectedItems(){
 if(caseOpening||upgradeRunning)return;
 const indexes=[...inventorySelection].filter(i=>Number.isInteger(i)&&i>=0&&i<state.inventory.length&&catalog[state.inventory[i]]&&!catalog[state.inventory[i]].seasonExclusive).sort((a,b)=>b-a);
 if(!indexes.length)return;
 const payoutPreview=indexes.reduce((sum,i)=>sum+Math.floor(catalog[state.inventory[i]].value),0);
 const valuable=indexes.map(i=>catalog[state.inventory[i]]).filter(item=>item.value>=10000);
 let confirmText="Продать "+indexes.length+" предметов за "+payoutPreview.toLocaleString("ru-RU")+" ₽?";
 if(valuable.length)confirmText+="\\n\\nВНИМАНИЕ: среди них дорогие предметы:\\n"+valuable.map(item=>item.name+" — "+item.value.toLocaleString("ru-RU")+" ₽").join("\\n")+"\\n\\nПродажа необратима. Продолжить?";
 if(!window.confirm(confirmText))return;
 let payout=0;upgradeSourceSelection.clear();
 indexes.forEach(i=>{const id=state.inventory.splice(i,1)[0];payout+=Math.floor(catalog[id].value);state.stats.sales++;addSeasonProgress("sales");addPassXP(10);addWeeklyProgress("sales");});
 state.balance+=payout;state.dailyTasks.sells=Math.min(1,(state.dailyTasks.sells||0)+1);
 addHistory("sell","Массовая продажа: "+indexes.length+" предметов","+"+payout.toLocaleString("ru-RU")+" ₽");
 inventorySelection.clear();document.getElementById("dropResult").textContent="Продано предметов: "+indexes.length+" • +"+payout.toLocaleString("ru-RU")+" ₽";
 save();
}

function runTradeUpContract(){
 if(caseOpening||upgradeRunning)return;
 const indexes=[...new Set([...inventorySelection])].sort((a,b)=>a-b);
 if(indexes.length!==5||indexes.some(i=>!Number.isInteger(i)||i<0||i>=state.inventory.length))return;
 const ids=indexes.map(i=>state.inventory[i]),items=ids.map(id=>catalog[id]);
 if(items.some(item=>!item||item.seasonExclusive)){bruhFeedback("Сезонные эксклюзивы защищены от контрактов обмена.","error");return}
 const rarity=items[0].rarity,next={rare:"epic",epic:"legend",legend:"mythic"}[rarity];
 if(!next||!items.every(item=>item.rarity===rarity))return;
 const stake=items.reduce((sum,item)=>sum+item.value,0),cap=Math.floor(stake*.95);
 const pool=catalog.map((item,id)=>({item,id})).filter(x=>x.item.rarity===next&&!x.item.seasonExclusive&&x.item.value<=cap);
 if(!pool.length){bruhFeedback("Недостаточная стоимость ставки. Результат должен быть не дороже 95% суммарной стоимости пяти предметов.","error");return}
 const chosen=pool[Math.floor(Math.random()*pool.length)];
 upgradeSourceSelection.clear();
 indexes.slice().sort((a,b)=>b-a).forEach(i=>state.inventory.splice(i,1));
 state.inventory.push(chosen.id);markCollectionItem(chosen.id);
 addHistory("contract","Контракт обмена: "+rarityName(rarity)+" → "+next.toUpperCase(),chosen.item.name+" • "+chosen.item.value.toLocaleString("ru-RU")+" ₽ (ставка "+stake.toLocaleString("ru-RU")+" ₽)",next);
 inventorySelection.clear();save();
 document.getElementById("dropResult").textContent="Контракт успешен! Получен "+chosen.item.name+" • "+chosen.item.value.toLocaleString("ru-RU")+" ₽";
 const panel=document.querySelector(".contract-panel");if(panel){panel.scrollIntoView({behavior:"smooth",block:"center"});}
}

function marketBotOffer(item,ask){return Math.max(0,Math.min(Math.floor(Number(ask)||0),Math.floor(Number(item?.value)||0)))}

function formatUpgradeChance(value){
 const n=Math.max(0,Number(value)||0);
 return n.toFixed(4).replace(/0+$/,"").replace(/\.$/,"").replace(".",",")+"%";
}

function getUpgradeChance(sourceIndex,targetIndex){
 const sourceId=state.inventory[sourceIndex],source=catalog[sourceId],target=catalog[targetIndex];
 if(!source||!target||!Number.isFinite(Number(source.value))||!Number.isFinite(Number(target.value))||Number(source.value)<=0||Number(target.value)<=0)return null;
 if(Number(target.value)<Number(source.value))return null;
 // Честный ценовой шанс: стоимость ставки / стоимость выбранного дропа × 100.
 // Поэтому точный ×2 = 50%, ×5 = 20%, ×10 = 10%; более дорогая цель снижает шанс.
 const exactChance=Number(source.value)/Number(target.value)*100;
 return Math.min(100,Math.max(0,Number(exactChance.toFixed(4))));
}

function rollDrop(drops){if(!Array.isArray(drops)||!drops.length)throw new Error("У кейса нет списка предметов");const valid=drops.filter(d=>d&&Number.isInteger(d.id)&&catalog[d.id]&&Number.isFinite(d.weight)&&d.weight>0);const total=valid.reduce((sum,d)=>sum+d.weight,0);if(!total)throw new Error("Некорректные веса дропа");let roll=Math.random()*total;for(const drop of valid){roll-=drop.weight;if(roll<0)return drop.id}return valid[valid.length-1].id}

function withLock(fn){
 if(actionLocked)return;
 actionLocked=true;
 let result;
 try{result=fn()}
 catch(error){actionLocked=false;throw error}
 if(result&&typeof result.then==="function")return result.finally(()=>{actionLocked=false});
 actionLocked=false;
 return result;
}

function sleep(ms){return new Promise(resolve=>setTimeout(resolve,ms))}

function adminChange(sign){let amount=Number(document.getElementById("adminAmount").value);if(!Number.isFinite(amount)||amount<=0){document.getElementById("adminMsg").textContent="Укажи корректное количество ₽ больше нуля.";return}amount=Math.floor(amount);if(amount<1){document.getElementById("adminMsg").textContent="Минимальное количество — 1 ₽.";return}if(sign<0&&amount>state.balance)amount=state.balance;state.balance+=sign*amount;document.getElementById("adminMsg").textContent=(sign>0?"Начислено ":"Списано ")+amount+" ₽ для локального профиля.";save()}
