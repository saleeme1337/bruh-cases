/* BRUH CASES — game rules and state-changing operations */
function addHistory(type,title,detail,rarity=""){state.history.unshift({type,title,detail,rarity,time:Date.now()});state.history=state.history.slice(0,30)}

function bruhScore(){return state.stats.cases*10+state.stats.wins*35+state.stats.upgrades*8+state.stats.sales*3+state.inventory.reduce((sum,id)=>sum+Math.floor(catalog[id].value/100),0)}

function achievementValue(def){return def.stat==="passXP"?state.battlePass.xp:Number(state.stats[def.stat])||0}

function syncAchievements(){
 if(!state.achievements||!Array.isArray(state.achievements.unlocked))state.achievements={unlocked:[],title:"",frame:""};
 let changed=false;
 for(const a of achievementDefs){
  if(achievementValue(a)<a.goal||state.achievements.unlocked.includes(a.id))continue;
  if(!Number.isSafeInteger(a.reward)||a.reward<0||!canCreditBalance(a.reward))continue;
  state.achievements.unlocked.push(a.id);state.balance+=a.reward;
  addHistory("bonus","🏆 Достижение: "+a.name,"Награда +"+a.reward.toLocaleString("ru-RU")+" ₽");changed=true;
 }
 return changed;
}

function playerLevel(){return Math.min(100,Math.floor(state.progression.xp/500)+1)}

function syncPlayerLevelRewards(){
 for(const level of playerMilestoneLevels){
  if(playerLevel()<level||state.progression.claimedLevels.includes(level))continue;
  const reward=level*20;
  if(!Number.isSafeInteger(reward)||reward<0||!canCreditBalance(reward))continue;
  state.progression.claimedLevels.push(level);state.balance+=reward;
  addHistory("bonus","Уровень игрока "+level,"Награда за уровень: +"+reward.toLocaleString("ru-RU")+" ₽");
 }
}

function addPassXP(n){const value=Number(n),amount=Number.isFinite(value)?Math.max(0,Math.floor(value)):0;if(!amount)return false;state.battlePass.xp=Math.min(5000,Math.max(0,Math.floor(Number(state.battlePass.xp)||0))+amount);state.progression.xp=Math.min(49500,Math.max(0,Math.floor(Number(state.progression.xp)||0))+amount);return true}

function addSeasonProgress(id,n=1){const q=eventQuestDefs.find(x=>x.id===id);if(q)state.seasonEvent[id]=Math.min(q.goal,(state.seasonEvent[id]||0)+Math.max(0,Math.floor(Number(n)||0)))}

function addWeeklyProgress(id,amount=1){if(!state.weeklyTasks||state.weeklyTasks.week!==currentWeekKey())state.weeklyTasks={week:currentWeekKey(),cases:0,upgrades:0,sales:0,passRewards:0,claimed:{},grandClaimed:false};const def=weeklyQuestDefs.find(x=>x.id===id);if(def)state.weeklyTasks[id]=Math.min(def.goal,(Number(state.weeklyTasks[id])||0)+Math.max(0,Math.floor(Number(amount)||0)))}

function ensureDailyTasksCurrent(){
 const today=new Date().toDateString();
 if(!state.dailyTasks||state.dailyTasks.date!==today)state.dailyTasks={date:today,opens:0,upgrades:0,sells:0,claimed:{}};
 if(!state.dailyTasks.claimed||typeof state.dailyTasks.claimed!=="object"||Array.isArray(state.dailyTasks.claimed))state.dailyTasks.claimed={};
 return state.dailyTasks;
}

function claimPassReward(track,i,persist=true){
 if(!["free","premium"].includes(track)||!Number.isInteger(i)||i<0||i>49||!state.battlePass)return false;
 const prem=track==="premium",claimed=prem?state.battlePass.claimedPremium:state.battlePass.claimedFree,reward=prem?passPremium[i]:passFree[i];
 if(!Array.isArray(claimed)||!Number.isSafeInteger(state.battlePass.xp)||state.battlePass.xp<(i+1)*100||claimed.includes(i)||(prem&&!state.battlePass.premium))return false;
 if(!Number.isSafeInteger(reward)||reward<0)return false;
 let detail="";
 if(reward>0){
  if(!canCreditBalance(reward))return false;
  state.balance+=reward;detail="+"+reward+" ₽";
 }else{
  const itemId=seasonExclusiveIds[track]?.[i];
  if(!Number.isInteger(itemId)||!catalog[itemId])return false;
  state.inventory.push(itemId);markCollectionItem(itemId);detail="Эксклюзивный предмет: "+catalog[itemId].name;
 }
 claimed.push(i);addWeeklyProgress("passRewards");addHistory("bonus","Награда Battle Pass",detail);
 if(persist){bruhFeedback("Награда Battle Pass получена");save()}
 return true;
}

function syncJackpotBots(){
 const entries=Array.isArray(state.jackpot?.entries)?state.jackpot.entries:[];
 const mine=entries.filter(e=>e&&e.name==="Ты"&&Number.isSafeInteger(e.amount)&&e.amount>0).reduce((sum,e)=>sum+e.amount,0);
 if(!Number.isSafeInteger(mine)||mine<1){state.jackpot.botRatios=null;return[]}
 if(!Array.isArray(state.jackpot.botRatios)||state.jackpot.botRatios.length!==3||state.jackpot.botRatios.some(r=>!Number.isFinite(r)||r<=0||r>2.5)){
  const profile=jackpotBotProfiles[state.jackpot.difficulty]||jackpotBotProfiles.normal;
  state.jackpot.botRatios=profile.map(([min,max])=>min+Math.random()*(max-min));
 }
 const bots=jackpotBotNames.map((name,i)=>({name,amount:Math.max(1,Math.round(mine*state.jackpot.botRatios[i]))}));
 return bots.every(bot=>Number.isSafeInteger(bot.amount))?bots:[];
}

function jackpotPool(){return state.jackpot.entries.length?[...state.jackpot.entries,...syncJackpotBots()]:[]}

function sellSelectedItems(){
 if(caseOpening||upgradeRunning)return;
 const indexes=[...inventorySelection].filter(i=>Number.isInteger(i)&&i>=0&&i<state.inventory.length&&catalog[state.inventory[i]]&&!catalog[state.inventory[i]].seasonExclusive).sort((a,b)=>b-a);
 if(!indexes.length)return;
 const payoutPreview=indexes.reduce((sum,i)=>sum+Math.floor(catalog[state.inventory[i]].value),0);
 if(!canCreditBalance(payoutPreview)){bruhFeedback("Невозможно безопасно начислить выплату. Проверь баланс.","error");return}
 const valuable=indexes.map(i=>catalog[state.inventory[i]]).filter(item=>item.value>=10000);
 let confirmText="Продать "+indexes.length+" предметов за "+payoutPreview.toLocaleString("ru-RU")+" ₽?";
 if(valuable.length)confirmText+="\n\nВНИМАНИЕ: среди них дорогие предметы:\n"+valuable.map(item=>item.name+" — "+item.value.toLocaleString("ru-RU")+" ₽").join("\n")+"\n\nПродажа необратима. Продолжить?";
 if(!window.confirm(confirmText))return;
 let payout=0;upgradeSourceSelection.clear();
 indexes.forEach(i=>{const id=state.inventory.splice(i,1)[0];payout+=Math.floor(catalog[id].value);state.stats.sales++;addSeasonProgress("sales");addPassXP(10);addWeeklyProgress("sales");});
 state.balance+=payout;ensureDailyTasksCurrent();state.dailyTasks.sells=Math.min(1,(state.dailyTasks.sells||0)+1);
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
 if(items.some(item=>item.contractEligible===false)){bruhFeedback("Граффити и значки — коллекционные предметы, они не участвуют в контрактах обмена.","error");return}
 const rarity=items[0].rarity,next={rare:"epic",epic:"legend",legend:"mythic"}[rarity];
 if(!next||!items.every(item=>item.rarity===rarity))return;
 const values=items.map(item=>Number(item.value));
 if(values.some(value=>!Number.isSafeInteger(value)||value<1)){bruhFeedback("В контракте обнаружена некорректная стоимость предмета.","error");return}
 const stake=values.reduce((sum,value)=>sum+value,0);
 if(!Number.isSafeInteger(stake)||stake<1){bruhFeedback("Суммарная стоимость контракта слишком велика.","error");return}
 const pool=catalog.map((item,id)=>({item,id})).filter(x=>x.item&&x.item.rarity===next&&!x.item.seasonExclusive&&x.item.contractEligible!==false&&Number.isSafeInteger(x.item.value)&&x.item.value>0);
 if(!pool.length){bruhFeedback("Для следующей редкости пока нет доступных наград.","error");return}
 const distribution=getBalancedContractDistribution(pool,stake);
 if(!isTradeUpContractAllowed(distribution,stake)){
  const returnPct=distribution?distribution.expectedValue/stake*100:0;
  bruhFeedback(returnPct>95?"Обмен недоступен: ожидаемый возврат выше 95%. Выбери более дорогие предметы для ставки.":"Обмен недоступен: ожидаемый возврат ниже 80%. Выбери менее дорогие предметы для ставки.","error");return
 }
 const selectedNames=items.map(item=>item.name).join("\n");
 const expected=Math.round(distribution.expectedValue).toLocaleString("ru-RU");
 const range=Math.floor(distribution.minValue).toLocaleString("ru-RU")+"–"+Math.floor(distribution.maxValue).toLocaleString("ru-RU");
 const confirmText="Обменять 5 предметов на 1?\n\n"+selectedNames+"\n\nСтавка: "+stake.toLocaleString("ru-RU")+" ₽\nОжидаемый возврат: ~"+expected+" ₽ ("+(distribution.expectedValue/stake*100).toFixed(1).replace(".",",")+"%)\nВозможный диапазон: "+range+" ₽\n\nОбмен необратим. Продолжить?";
 if(!window.confirm(confirmText))return;
 const chosen=pickBalancedContractDrop(pool,stake,distribution);
 if(!chosen||!Number.isInteger(chosen.id)||!catalog[chosen.id]||chosen.item!==catalog[chosen.id]||!pool.some(entry=>entry.id===chosen.id)){bruhFeedback("Не удалось безопасно рассчитать результат контракта.","error");return}
 upgradeSourceSelection.clear();
 indexes.slice().sort((a,b)=>b-a).forEach(i=>state.inventory.splice(i,1));
 state.inventory.push(chosen.id);markCollectionItem(chosen.id);
 addHistory("contract","Контракт обмена: "+rarityName(rarity)+" → "+next.toUpperCase(),chosen.item.name+" • "+chosen.item.value.toLocaleString("ru-RU")+" ₽ (ставка "+stake.toLocaleString("ru-RU")+" ₽)",next);
 inventorySelection.clear();save();
 document.getElementById("dropResult").textContent="Контракт успешен! Получен "+chosen.item.name+" • "+chosen.item.value.toLocaleString("ru-RU")+" ₽";
 const panel=document.querySelector(".contract-panel");if(panel){panel.scrollIntoView({behavior:"smooth",block:"center"});}
}

function marketBotOffer(item,ask){return Math.max(0,Math.min(Math.floor(Number(ask)||0),Math.floor(Number(item?.value)||0)))}

function getBalancedContractDistribution(pool,stake){
 if(!Array.isArray(pool)||!pool.length||!Number.isSafeInteger(stake)||stake<=0)return null;
 const values=pool.map(entry=>entry?.item?.value);
 if(values.some(value=>!Number.isSafeInteger(value)||value<=0))return null;
 if(pool.length===1)return {weights:[100],expectedValue:values[0],minValue:values[0],maxValue:values[0],targetValue:values[0]};
 const floors=values.map(value=>{
  const ratio=value/stake;
  return ratio<=5?0.04:ratio<=20?0.02:ratio<=80?0.005:0.001;
 });
 const floorTotal=floors.reduce((sum,value)=>sum+value,0);
 if(floorTotal>=100)return null;
 const remaining=100-floorTotal;
 const baseReturn=values.reduce((sum,value,index)=>sum+value*floors[index],0)/100;
 const minReturn=baseReturn+remaining*Math.min(...values)/100;
 const maxReturn=baseReturn+remaining*Math.max(...values)/100;
 if(maxReturn-minReturn<0.000001){
  const weights=values.map(()=>100/values.length);
  weights[0]+=100-weights.reduce((sum,value)=>sum+value,0);
  return {weights,expectedValue:values.reduce((sum,value,index)=>sum+value*weights[index]/100,0),minValue:Math.min(...values),maxValue:Math.max(...values),targetValue:minReturn};
 }
 const equalScore=1/pool.length;
 const equalWeights=floors.map(floor=>floor+remaining*equalScore);
 const equalReturn=values.reduce((sum,value,index)=>sum+value*equalWeights[index]/100,0);
 const lowerTarget=minReturn*1.015,upperTarget=Math.min(maxReturn*0.985,equalReturn);
 const target=upperTarget>=lowerTarget?Math.min(upperTarget,Math.max(lowerTarget,stake*0.90)):equalReturn;
 const logValues=values.map(value=>Math.log(value));
 const expectedAt=alpha=>{
  const exponents=logValues.map(value=>-alpha*value),maxExponent=Math.max(...exponents);
  const scores=exponents.map(value=>Math.exp(value-maxExponent));
  const total=scores.reduce((sum,value)=>sum+value,0)||1;
  return values.reduce((sum,value,index)=>sum+value*(floors[index]+remaining*scores[index]/total)/100,0);
 };
 let low=0,high=1;
 for(let expansion=0;expansion<40&&expectedAt(high)>target;expansion++)high*=2;
 for(let iteration=0;iteration<80;iteration++){
  const mid=(low+high)/2;
  if(expectedAt(mid)>target)low=mid;else high=mid;
 }
 const alpha=(low+high)/2;
 const exponents=logValues.map(value=>-alpha*value),maxExponent=Math.max(...exponents);
 const scores=exponents.map(value=>Math.exp(value-maxExponent));
 const total=scores.reduce((sum,value)=>sum+value,0)||1;
 const weights=floors.map((floor,index)=>floor+remaining*scores[index]/total);
 weights[0]+=100-weights.reduce((sum,value)=>sum+value,0);
 const expectedValue=values.reduce((sum,value,index)=>sum+value*weights[index]/100,0);
 return {weights,expectedValue,minValue:Math.min(...values),maxValue:Math.max(...values),targetValue:target};
}

function isTradeUpContractAllowed(distribution,stake){
 if(!distribution||!Number.isSafeInteger(stake)||stake<=0||!Array.isArray(distribution.weights)||!distribution.weights.length)return false;
 if(distribution.weights.some(weight=>!Number.isFinite(weight)||weight<=0))return false;
 const totalWeight=distribution.weights.reduce((sum,weight)=>sum+weight,0);
 return Math.abs(totalWeight-100)<=0.001&&Number.isFinite(distribution.expectedValue)
  &&Number.isFinite(distribution.minValue)&&Number.isFinite(distribution.maxValue)
  &&distribution.minValue>0&&distribution.minValue<=distribution.expectedValue
  &&distribution.expectedValue<=distribution.maxValue
  &&distribution.expectedValue>=stake*.80&&distribution.expectedValue<=stake*.95;
}

function pickBalancedContractDrop(pool,stake,distribution=getBalancedContractDistribution(pool,stake)){
 if(!Array.isArray(pool)||!distribution||distribution.weights.length!==pool.length||!isTradeUpContractAllowed(distribution,stake))return null;
 let roll=Math.random()*100;
 for(let i=0;i<pool.length;i++){roll-=distribution.weights[i];if(roll<0)return pool[i]}
 return pool[pool.length-1];
}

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

function adminChange(sign){let amount=Number(document.getElementById("adminAmount").value);if(!Number.isFinite(amount)||amount<=0){document.getElementById("adminMsg").textContent="Укажи корректное количество ₽ больше нуля.";return}amount=Math.floor(amount);if(!Number.isSafeInteger(amount)||amount<1){document.getElementById("adminMsg").textContent="Укажи целое безопасное количество ₽ больше нуля.";return}if(sign>0&&!canCreditBalance(amount)){document.getElementById("adminMsg").textContent="Начисление превысит безопасный предел баланса.";return}if(sign<0&&amount>state.balance)amount=state.balance;state.balance+=sign*amount;document.getElementById("adminMsg").textContent=(sign>0?"Начислено ":"Списано ")+amount+" ₽ для локального профиля.";save()}


/* Additional game actions extracted from index.html */
function canCreditBalance(amount){
 return Number.isSafeInteger(amount)&&amount>=0&&Number.isSafeInteger(state.balance)&&state.balance<=Number.MAX_SAFE_INTEGER-amount;
}

function marketListingIndex(id,owner){
 if(!Number.isSafeInteger(id)||!Array.isArray(state.market?.listings))return -1;
 return state.market.listings.findIndex(listing=>listing&&listing.id===id&&(!owner||listing.owner===owner));
}

window.buyMarketListing=id=>{
 if(caseOpening||upgradeRunning)return;
 const index=marketListingIndex(id);
 if(index<0)return;
 const listing=state.market.listings[index];
 if(!Number.isSafeInteger(listing.itemId)||listing.itemId<0||listing.itemId>=catalog.length)return;
 const item=catalog[listing.itemId];
 if(listing.owner!=="bot"||!item||item.seasonExclusive||!Number.isSafeInteger(item.value)||item.value<1||!Number.isSafeInteger(listing.price)||listing.price<1||listing.price>Math.floor(item.value*1.2))return;
 if(!Number.isSafeInteger(state.balance)||state.balance<listing.price){bruhFeedback("Не хватает ₽ для покупки.","error");return}
 state.balance-=listing.price;
 upgradeSourceSelection.clear();
 state.inventory.push(listing.itemId);
 markCollectionItem(listing.itemId);
 state.market.listings.splice(index,1);
 if(state.market.nextId<Number.MAX_SAFE_INTEGER){
  const listedBotItems=new Set(state.market.listings.filter(entry=>entry.owner==="bot").map(entry=>entry.itemId));
  let pool=catalog.map((entry,itemId)=>({item:entry,itemId})).filter(entry=>entry.item.marketPriceStatus==="verified"&&!entry.item.bruhOriginal&&!entry.item.seasonExclusive&&!entry.item.collectorItem&&!listedBotItems.has(entry.itemId));
  if(!pool.length)pool=catalog.map((entry,itemId)=>({item:entry,itemId})).filter(entry=>entry.item.marketPriceStatus==="verified"&&!entry.item.bruhOriginal&&!entry.item.seasonExclusive&&!entry.item.collectorItem);
  if(pool.length){
   const pick=pool[Math.floor(Math.random()*pool.length)],botMistake=Math.random()<0.0005,basePrice=Math.max(1,Math.floor(Number(pick.item.value)||1)),sellers=["MarketBot","SkinDealer","TradeHub","BRUH Trader"];
   state.market.listings.push({id:state.market.nextId++,itemId:pick.itemId,price:botMistake?Math.max(1,Math.floor(basePrice*0.05)):basePrice,botMistake,seller:sellers[Math.floor(Math.random()*sellers.length)],owner:"bot"});
  }
 }
 addHistory("buy","Покупка на рынке",item.name+" · -"+listing.price+" ₽",item.rarity);
 save();
};

window.sellMarketListingToBot=id=>{
 if(caseOpening||upgradeRunning)return;
 const index=marketListingIndex(id,"player");
 if(index<0)return;
 const listing=state.market.listings[index];
 if(!Number.isSafeInteger(listing.itemId)||listing.itemId<0||listing.itemId>=catalog.length){bruhFeedback("В лоте повреждён ID предмета. Операция отменена.","error");return}
 const item=catalog[listing.itemId];
 if(!item||item.seasonExclusive||!Number.isSafeInteger(item.value)||item.value<1){bruhFeedback("Этот предмет нельзя продавать: данные предмета некорректны.","error");return}
 const maxPrice=Math.floor(item.value*1.2),payout=marketBotOffer(item,listing.price);
 if(!Number.isSafeInteger(maxPrice)||maxPrice<1||!Number.isSafeInteger(listing.price)||listing.price<1||listing.price>maxPrice){bruhFeedback("Этот лот превышает лимит цены. Сними его и выставь заново не дороже "+maxPrice.toLocaleString("ru-RU")+" ₽.","error");return}
 if(payout<1||!canCreditBalance(payout)){bruhFeedback("Невозможно безопасно начислить выплату. Проверь баланс.","error");return}
 if(!window.confirm("Бот выкупит "+item.name+" за "+payout.toLocaleString("ru-RU")+" ₽ без комиссии. Максимальная выплата — 100% базовой стоимости. Подтвердить?"))return;
 state.market.listings.splice(index,1);
 state.balance+=payout;
 state.stats.sales++;
 addSeasonProgress("sales");
 addPassXP(10);
 addWeeklyProgress("sales");
 ensureDailyTasksCurrent();state.dailyTasks.sells=Math.min(1,(state.dailyTasks.sells||0)+1);
 addHistory("sell","Продажа скина боту",item.name+" · +"+payout.toLocaleString("ru-RU")+" ₽",item.rarity);
 document.getElementById("dropResult").textContent="Бот купил "+item.name+" за "+payout.toLocaleString("ru-RU")+" ₽ (без комиссии)";
 save();
};

window.cancelMarketListing=id=>{
 if(caseOpening||upgradeRunning)return;
 const index=marketListingIndex(id,"player");
 if(index<0)return;
 const listing=state.market.listings[index];
 if(!Number.isSafeInteger(listing.itemId)||listing.itemId<0||listing.itemId>=catalog.length)return;
 const item=catalog[listing.itemId];
 if(!item||item.seasonExclusive)return;
 upgradeSourceSelection.clear();
 state.inventory.push(listing.itemId);
 state.market.listings.splice(index,1);
 addHistory("market","Лот снят с продажи",item.name);
 save();
};

window.selectUpgradeSource=n=>{
 if(upgradeRunning||!Number.isInteger(n)||n<0||n>=state.inventory.length||catalog[state.inventory[n]]?.seasonExclusive)return;
 if(upgradeSourceSelection.has(n))upgradeSourceSelection.delete(n);
 else{const max=Number(document.getElementById("upgradeBatchSize").value||1);if(upgradeSourceSelection.size>=max)upgradeSourceSelection.delete([...upgradeSourceSelection][0]);upgradeSourceSelection.add(n)}
 document.getElementById("upgradeItem").value=upgradeSourceSelection.size?String([...upgradeSourceSelection][0]):"";
 document.getElementById("targetItem").value="";
 document.getElementById("upgradeResult").textContent="";
 updateChance();
};

window.selectUpgradeTarget=n=>{if(upgradeRunning||!Number.isInteger(n)||!catalog[n]||catalog[n].seasonExclusive)return;const selected=[...upgradeSourceSelection].filter(i=>Number.isInteger(i)&&i>=0&&i<state.inventory.length&&!catalog[state.inventory[i]].seasonExclusive);if(!selected.length)return;const floor=Math.max(...selected.map(i=>catalog[state.inventory[i]].value))*upgradeMultiplier;if(catalog[n].value<floor)return;document.getElementById("targetItem").value=String(n);updateChance();renderUpgradePanels()};

window.sellItem=i=>{
 if(upgradeRunning||caseOpening||!Number.isInteger(i)||i<0||i>=state.inventory.length)return;
 const item=catalog[state.inventory[i]];
 if(!item||!Number.isSafeInteger(item.value)||item.value<1){bruhFeedback("Предмет или его стоимость некорректны. Инвентарь не изменён.","error");return}
 if(item.seasonExclusive){bruhFeedback("Сезонный эксклюзив нельзя продать.","error");return}
 const payout=Math.floor(item.value);
 if(!canCreditBalance(payout)){bruhFeedback("Невозможно безопасно начислить выплату. Предмет сохранён, баланс не изменён.","error");return}
 if(item.value>=10000&&!window.confirm("ДОРОГОЙ ПРЕДМЕТ\n\n"+item.name+"\nСтоимость: "+item.value.toLocaleString("ru-RU")+" ₽\nВыплата: "+payout.toLocaleString("ru-RU")+" ₽\n\nПродажа необратима. Точно продать?"))return;
 inventorySelection.clear();upgradeSourceSelection.clear();
 const id=state.inventory.splice(i,1)[0];
 state.balance+=payout;state.stats.sales++;addSeasonProgress("sales");addPassXP(10);addWeeklyProgress("sales");
 addHistory("sell","Продан предмет: "+catalog[id].name,"+"+payout.toLocaleString("ru-RU")+" ₽",catalog[id].rarity);
 document.getElementById("dropResult").textContent="Продано: "+catalog[id].name+" • +"+payout.toLocaleString("ru-RU")+" ₽";
 ensureDailyTasksCurrent();state.dailyTasks.sells=Math.min(1,(state.dailyTasks.sells||0)+1);
 bruhFeedback("Продано · +"+payout.toLocaleString("ru-RU")+" ₽");save();
};

function decideDrop(action){
 if(!pendingDrop||!["keep","sell"].includes(action))return false;
 const id=pendingDrop.id,caseIndex=pendingDrop.caseIndex,item=Number.isInteger(id)?catalog[id]:null,selectedCase=Number.isInteger(caseIndex)?cases[caseIndex]:null;
 if(!item||!selectedCase||!Number.isSafeInteger(item.value)||item.value<1)return false;
 if(action==="sell"&&item.seasonExclusive){bruhFeedback("Сезонный эксклюзив нельзя продать. Сохрани его в коллекцию.","error");return false}
 const payout=item.value;
 if(action==="sell"&&!canCreditBalance(payout)){bruhFeedback("Невозможно безопасно начислить выплату. Предмет сохранён, баланс не изменён.","error");return false}
 if(action==="sell"&&item.value>=10000&&!window.confirm("ДОРОГОЙ ДРОП\n\n"+item.name+"\nСтоимость: "+item.value.toLocaleString("ru-RU")+" ₽\nВыплата: "+payout.toLocaleString("ru-RU")+" ₽\n\nПродажа необратима. Точно продать?"))return false;
 const keepBtn=document.getElementById("keepDropBtn"),sellBtn=document.getElementById("sellDropBtn");
 if(!keepBtn||!sellBtn)return false;
 keepBtn.disabled=true;sellBtn.disabled=true;
 state.stats.cases++;addSeasonProgress("cases");markCollectionItem(id);if(item.rarity==="mythic")state.stats.mythicDrops++;addPassXP(35);addWeeklyProgress("cases");ensureDailyTasksCurrent();state.dailyTasks.opens=Math.min(2,(state.dailyTasks.opens||0)+1);
 if(action==="keep"){
  state.inventory.push(id);
  addHistory("case","Открыт кейс: "+selectedCase.name,item.name+" • "+item.value.toLocaleString("ru-RU")+" ₽",item.rarity);
  document.getElementById("dropResult").textContent="Оставлено в инвентаре: "+item.name;
 }else{
  state.balance+=payout;state.stats.sales++;addSeasonProgress("sales");addPassXP(10);addWeeklyProgress("sales");ensureDailyTasksCurrent();state.dailyTasks.sells=Math.min(1,(state.dailyTasks.sells||0)+1);
  addHistory("case","Дроп продан: "+item.name,"+"+payout.toLocaleString("ru-RU")+" ₽",item.rarity);
  document.getElementById("dropResult").textContent="Продано: "+item.name+" • +"+payout.toLocaleString("ru-RU")+" ₽";
 }
 pendingDrop=null;state.pendingDrop=null;save();bruhFeedback(action==="keep"?"Предмет добавлен в инвентарь":"Предмет продан · +"+payout.toLocaleString("ru-RU")+" ₽");
 document.getElementById("dropDecision").classList.add("hidden");
 document.getElementById("caseModal").classList.add("done");
 const canOpenAgain=state.balance>=selectedCase.price;document.getElementById("caseAgainBtn").disabled=!canOpenAgain;document.getElementById("caseCloseBtn").disabled=false;document.getElementById("dropQuickOpenBtn").disabled=!canOpenAgain;document.getElementById("caseDetailsOpenBtn").disabled=true;
 return true;
}


/* Case opening flow */
window.openCase=(i,quick=false)=>withLock(async()=>{
 const selected=cases[i];if(caseOpening||upgradeRunning)return;
 if(!selected||state.balance<selected.price){document.getElementById("dropResult").textContent="Не хватает монет!";return}
 caseOpening=true;document.querySelectorAll("#caseGrid button").forEach(b=>b.disabled=true);document.getElementById("caseDetailsOpenBtn").disabled=true;document.getElementById("caseQuickOpenBtn").disabled=true;
 let awarded=false,charged=false;
 try{
  const id=rollDrop(selected.drops),track=document.getElementById("caseReelTrack"),modal=document.getElementById("caseModal"),stage=document.getElementById("caseOpeningStage");
  stage.classList.remove("is-revealing","is-complete");
  void stage.offsetWidth;
  stage.classList.add("is-revealing");
  modal.classList.remove("revealed","done","cinematic-win","cinematic-rare","cinematic-epic","cinematic-legend","cinematic-mythic");const oldWindow=modal.querySelector(".reel-window");if(oldWindow)oldWindow.classList.remove("is-spinning","is-landed","is-tension");track.querySelectorAll(".reel-item").forEach(el=>el.classList.remove("is-focused","is-winner","landed"));
  document.getElementById("caseModalTitle").textContent=selected.name+" — открытие";
  document.getElementById("caseResultText").textContent="Крутим рулетку...";
  document.getElementById("caseResultText").className="case-result-line";
  document.getElementById("casePrizeReveal").className="case-prize-reveal";document.getElementById("casePrizeReveal").innerHTML="";
  document.getElementById("caseAgainBtn").disabled=true;document.getElementById("caseCloseBtn").disabled=true;
  state.balance-=selected.price;charged=true;pendingDrop={id,caseIndex:i};state.pendingDrop={...pendingDrop};save();modal.classList.add("show");modal.setAttribute("aria-hidden","false");playCaseSound("open");
  if(quick){
   track.style.transition="none";track.style.transform="translateX(0)";track.style.justifyContent="center";track.innerHTML=makeReelItem(id);
   document.getElementById("caseResultText").textContent="⚡ Быстрое открытие...";
   await new Promise(resolve=>setTimeout(resolve,window.matchMedia("(prefers-reduced-motion: reduce)").matches?0:360));const quickWinner=track.firstElementChild;if(quickWinner)quickWinner.classList.add("is-winner","winner-"+catalog[id].rarity);
  }else{
   const sequence=Array.from({length:56},()=>rollDrop(selected.drops)),winnerIndex=49;
   sequence[winnerIndex]=id;track.style.justifyContent="flex-start";track.style.transition="none";track.style.transform="translateX(0)";track.innerHTML=sequence.map(makeReelItem).join("");
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   if(!window.matchMedia("(prefers-reduced-motion: reduce)").matches)await new Promise(resolve=>setTimeout(resolve,360));
   const card=track.children[winnerIndex],reelWindow=modal.querySelector(".reel-window");
   if(!card||!reelWindow)throw new Error("Не удалось подготовить рулетку");
   const reelRect=reelWindow.getBoundingClientRect(),cardRect=card.getBoundingClientRect();
   const delta=reelRect.left+reelRect.width/2-(cardRect.left+cardRect.width/2);
   track.style.transition="none";track.style.transform="translateX(0px)";void track.offsetWidth;
   const reduceMotion=window.matchMedia("(prefers-reduced-motion: reduce)").matches;track.style.transition=reduceMotion?"none":"transform 8.2s cubic-bezier(.075,.72,.12,1)";void track.offsetWidth;reelWindow.classList.add("is-spinning");track.style.transform="translateX("+Math.round(delta)+"px)";
   await playReelTicks(track,reelWindow,reduceMotion?0:8300);card.classList.add("is-winner","landed","winner-"+catalog[id].rarity);reelWindow.classList.remove("is-spinning","is-tension");reelWindow.classList.add("is-landed","landed-"+catalog[id].rarity);playCaseSound("land",0,catalog[id].rarity);
  }
  awarded=true;finishCaseModal(id,i);
 }catch(error){
  if(charged&&!awarded){state.balance+=selected.price;pendingDrop=null;state.pendingDrop=null;}save();
  document.getElementById("dropResult").textContent="Не удалось открыть кейс. Монеты возвращены. Попробуй ещё раз.";
  console.error("Ошибка открытия кейса:",error);
  const modal=document.getElementById("caseModal");document.getElementById("caseOpeningStage").classList.remove("is-revealing","is-complete");modal.classList.remove("show");modal.setAttribute("aria-hidden","true");
 }finally{if(!awarded){caseOpening=false;document.querySelectorAll("#caseGrid button").forEach(b=>b.disabled=false);const openBtn=document.getElementById("caseDetailsOpenBtn");openBtn.disabled=state.balance<selected.price}}
});


/* Upgrade execution flow */
window.performUpgrade=()=>withLock(async()=>{
 if(upgradeRunning||caseOpening)return;
 const indexes=[...new Set([...upgradeSourceSelection])].filter(i=>Number.isInteger(i)&&i>=0&&i<state.inventory.length&&!catalog[state.inventory[i]].seasonExclusive).sort((a,b)=>a-b);
 const batch=Number(document.getElementById("upgradeBatchSize").value||1),targetRaw=document.getElementById("targetItem").value,ti=targetRaw===""?-1:Number(targetRaw),target=Number.isInteger(ti)?catalog[ti]:null;
 if(indexes.length!==batch||!target||target.seasonExclusive){document.getElementById("upgradeResult").textContent="Выбери нужное количество исходных предметов и конкретный дроп из списка справа.";return}
 if(indexes.some(i=>!catalog[state.inventory[i]]||catalog[state.inventory[i]].seasonExclusive)){document.getElementById("upgradeResult").textContent="Эти предметы нельзя расходовать в апгрейде.";return}
 const maxSourceValue=Math.max(...indexes.map(i=>catalog[state.inventory[i]].value));
 const requiredValue=maxSourceValue*upgradeMultiplier;
 if(target.value<requiredValue){document.getElementById("upgradeResult").textContent="Цель не соответствует выбранному множителю ×"+upgradeMultiplier+".";return}
 const attemptChances=indexes.map(i=>getUpgradeChance(i,ti));
 if(attemptChances.some(chance=>chance===null)){document.getElementById("upgradeResult").textContent="Не удалось рассчитать шанс. Проверь выбранные предметы.";return}
 if(document.getElementById("upgradeTargetRarity").value!=="all"&&target.rarity!==document.getElementById("upgradeTargetRarity").value){document.getElementById("upgradeResult").textContent="Выбранный дроп не подходит под фильтр редкости.";return}
 const insurance=document.getElementById("upgradeInsurance").checked;
 const insuranceFees=indexes.map((i,position)=>insurance?Math.ceil(catalog[state.inventory[i]].value*.15*(1-attemptChances[position]/100)*1.10):0);
 const insuranceFee=insuranceFees.reduce((sum,fee)=>sum+fee,0);
 if(!Number.isSafeInteger(insuranceFee)||insuranceFee<0||state.balance<insuranceFee){document.getElementById("upgradeResult").textContent="Не хватает ₽ на страховку ("+insuranceFee.toLocaleString("ru-RU")+" ₽).";return}
 if(insurance&& !window.confirm("Подключить страховку за "+insuranceFee.toLocaleString("ru-RU")+" ₽? Она даёт 15% шанс сохранить каждый проигравший предмет. Цена рассчитывается отдельно для каждой попытки."))return;
 upgradeSourceSelection.clear();inventorySelection.clear();
 upgradeRunning=true;
 const btn=document.getElementById("upgradeBtn"),sourceSelect=document.getElementById("upgradeItem"),targetSelect=document.getElementById("targetItem");
 btn.disabled=true;sourceSelect.disabled=true;targetSelect.disabled=true;document.getElementById("upgradeBatchSize").disabled=true;document.querySelectorAll("[data-upgrade-multiplier]").forEach(b=>b.disabled=true);document.getElementById("upgradeCustomMultiplier").disabled=true;document.getElementById("upgradeTargetRarity").disabled=true;document.getElementById("upgradeTargetSearch").disabled=true;document.getElementById("upgradeInsurance").disabled=true;
 let wins=0,losses=0,saved=0,spentValue=0;
 document.getElementById("upgradeResult").textContent="Запускаем серию апгрейдов...";
 try{
  for(const originalIndex of indexes){
   const currentIndex=originalIndex-spentValue;
   const sourceId=state.inventory[currentIndex],source=catalog[sourceId],chance=getUpgradeChance(currentIndex,ti);
   if(!source||chance===null)throw new Error("Исходный предмет изменился до завершения серии");
   const won=Math.random()*100<chance;
   document.getElementById("upgradeStatus").textContent="Попытка "+(wins+losses+1)+" из "+indexes.length;
   await playUpgradeWheel(chance,won);
   // Charge insurance only after the attempt animation completed. If the
   // animation fails, this attempt keeps its source and pays no fee.
   const attemptFee=insuranceFees[spentValue]||0;
   if(attemptFee>state.balance)throw new Error("Недостаточно средств для страховки текущей попытки");
   if(attemptFee)state.balance-=attemptFee;
   state.inventory.splice(currentIndex,1);
   state.stats.upgrades++;addSeasonProgress("upgrades");addPassXP(25);addWeeklyProgress("upgrades");
   ensureDailyTasksCurrent();state.dailyTasks.upgrades=Math.min(1,(state.dailyTasks.upgrades||0)+1);
   if(won){
    state.inventory.push(ti);markCollectionItem(ti);state.stats.wins++;wins++;
    addHistory("win","Апгрейд успешен: "+target.name,source.name+" → "+target.name+" • шанс "+formatUpgradeChance(chance),target.rarity);
   }else{
    state.stats.losses++;losses++;
    const protectedItem=insurance&&Math.random()<.15;
    if(protectedItem){state.inventory.push(sourceId);saved++;addHistory("loss","Страховка спасла предмет",source.name+" сохранился после проигрыша • шанс "+formatUpgradeChance(chance),source.rarity)}
    else addHistory("loss","Апгрейд не удался",source.name+" сгорел • шанс "+formatUpgradeChance(chance),source.rarity);
   }
   spentValue++;
   document.getElementById("upgradeSessionStats").innerHTML="<span>Попыток: <b>"+(wins+losses)+"</b></span><span>Побед: <b>"+wins+"</b></span><span>Поражений: <b>"+losses+"</b></span><span>Спасено: <b>"+saved+"</b></span>";
   save();
  }
  const chargedInsurance=insuranceFees.slice(0,spentValue).reduce((sum,fee)=>sum+fee,0);
  document.getElementById("upgradeResult").textContent="Серия завершена: "+wins+" побед · "+losses+" поражений"+(saved?" · страховка спасла "+saved:"")+"."+(chargedInsurance?" Страховка: −"+chargedInsurance.toLocaleString("ru-RU")+" ₽.":"");
  upgradeSourceSelection.clear();render();bruhFeedback("Апгрейд завершён · "+wins+" побед · "+losses+" поражений",wins?"success":"neutral");
 }catch(error){console.error("Ошибка мультиапгрейда:",error);document.getElementById("upgradeResult").textContent="Ошибка во время серии. Уже завершённые попытки сохранены."}
 finally{
  upgradeRunning=false;btn.disabled=false;sourceSelect.disabled=false;targetSelect.disabled=false;document.getElementById("upgradeBatchSize").disabled=false;document.querySelectorAll("[data-upgrade-multiplier]").forEach(b=>b.disabled=false);document.getElementById("upgradeCustomMultiplier").disabled=false;document.getElementById("upgradeTargetRarity").disabled=false;document.getElementById("upgradeTargetSearch").disabled=false;document.getElementById("upgradeInsurance").disabled=false;updateChance();
 }
});



/* Daily, weekly, seasonal and collection reward actions */
function setProfileTitle(value){state.achievements.title=String(value||"");save()}
function setProfileFrame(value){state.achievements.frame=String(value||"");save()}
function claimDailyBonus(){
 const today=new Date().toDateString();
 if(state.lastDaily===today||!canCreditBalance(50))return false;
 state.balance+=50;state.lastDaily=today;addHistory("bonus","Получен ежедневный бонус","+50 ₽");
 document.getElementById("dailyMsg").textContent="50 ₽ начислено!";bruhFeedback("Ежедневный бонус · +50 ₽");save();return true;
}
function claimWeeklyTask(id){
 const task=weeklyQuestDefs.find(t=>t.id===id),w=state.weeklyTasks;
 if(!task||!w||w.week!==currentWeekKey()||!w.claimed||w.claimed[id]||(w[id]||0)<task.goal||!Number.isSafeInteger(task.reward)||task.reward<0||!Number.isSafeInteger(task.xp)||task.xp<0||!canCreditBalance(task.reward))return false;
 w.claimed[id]=true;state.balance+=task.reward;addPassXP(task.xp);
 addHistory("bonus","Еженедельное задание: "+task.title,"+"+task.reward+" ₽ · +"+task.xp+" XP");bruhFeedback("Задание выполнено · +"+task.reward+" ₽");save();return true;
}
function claimWeeklyGrandReward(){
 const w=state.weeklyTasks;
 if(!w||w.week!==currentWeekKey()||w.grandClaimed||weeklyQuestDefs.some(t=>(w[t.id]||0)<t.goal)||!canCreditBalance(500))return false;
 w.grandClaimed=true;state.balance+=500;addPassXP(400);addHistory("bonus","Недельный суперприз","+500 ₽ · +400 XP");bruhFeedback("Недельный суперприз · +500 ₽");save();return true;
}
function claimSeasonEventTask(id){
 const q=eventQuestDefs.find(x=>x.id===id),ev=state.seasonEvent;
 if(!q||!ev||!Array.isArray(ev.claimed)||Date.now()>=Number(ev.endsAt)||ev.claimed.includes(q.id)||(ev[q.id]||0)<q.goal||!Number.isSafeInteger(q.reward)||q.reward<0||!Number.isSafeInteger(q.xp)||q.xp<0||!canCreditBalance(q.reward))return false;
 ev.claimed.push(q.id);state.balance+=q.reward;addPassXP(q.xp);addHistory("bonus","Событие: "+q.title,"+"+q.reward+" ₽ · +"+q.xp+" XP");bruhFeedback("Награда события · +"+q.reward+" ₽");save();return true;
}
function claimSeasonEventGrandReward(){
 const ev=state.seasonEvent;
 if(!ev||Date.now()>=Number(ev.endsAt)||ev.grandClaimed||eventQuestDefs.some(q=>(ev[q.id]||0)<q.goal)||!canCreditBalance(300))return false;
 ev.grandClaimed=true;state.balance+=300;addPassXP(300);addHistory("bonus","Финальная награда события","+300 ₽ · +300 XP");bruhFeedback("Финальная награда · +300 ₽");save();return true;
}
function claimCollectionReward(n){
 const seen=Array.isArray(state.collectionSeen)?new Set(state.collectionSeen.filter(id=>Number.isInteger(id)&&id>=0&&id<catalog.length)):new Set();
 const pct=Math.floor(seen.size/catalog.length*100),rewards={25:{rub:250,xp:100},50:{rub:500,xp:200},75:{rub:1000,xp:300},100:{rub:2000,xp:500}},r=rewards[n];
 if(!r||pct<n||!Array.isArray(state.collectionRewards)||state.collectionRewards.includes(n)||!canCreditBalance(r.rub))return false;
 state.collectionRewards.push(n);state.balance+=r.rub;addPassXP(r.xp);addHistory("bonus","Награда коллекционера: "+n+"%","+"+r.rub+" ₽ · +"+r.xp+" XP");bruhFeedback("Коллекция · +"+r.rub+" ₽");save();return true;
}
function claimDailyTask(id){
 const tasks={opens:{goal:2,reward:50,xp:50},upgrades:{goal:1,reward:75,xp:75},sells:{goal:1,reward:50,xp:25}},task=tasks[id],daily=ensureDailyTasksCurrent();
 if(!task||!daily||daily.date!==new Date().toDateString()||!daily.claimed||daily.claimed[id]||(daily[id]||0)<task.goal||!canCreditBalance(task.reward))return false;
 daily.claimed[id]=true;state.balance+=task.reward;addPassXP(task.xp);
 addHistory("bonus","Задание выполнено: "+({opens:"Открой 2 кейса",upgrades:"Проведи 1 апгрейд",sells:"Продай 1 предмет"}[id]),"+"+task.reward+" ₽ · +"+task.xp+" XP");save();return true;
}
function claimAllPassRewards(){
 if(!window.confirm("Забрать все доступные награды Battle Pass?"))return false;
 let claimed=0;
 for(let i=0;i<50;i++){
  if(state.battlePass.xp>=(i+1)*100){
   if(!state.battlePass.claimedFree.includes(i)&&claimPassReward("free",i,false))claimed++;
   if(state.battlePass.premium&&!state.battlePass.claimedPremium.includes(i)&&claimPassReward("premium",i,false))claimed++;
  }
 }
 if(!claimed){bruhFeedback("Нет доступных наград для получения","neutral");return false}
 bruhFeedback("Получено наград Battle Pass: "+claimed);save();return true;
}
function purchasePremiumPass(){
 if(state.battlePass.premium||!Number.isSafeInteger(PASS_PREMIUM_PRICE)||PASS_PREMIUM_PRICE<1||!Number.isSafeInteger(state.balance)||state.balance<PASS_PREMIUM_PRICE)return false;
 if(!window.confirm("Открыть Premium Battle Pass за "+PASS_PREMIUM_PRICE.toLocaleString("ru-RU")+" ₽? Откроются все премиальные награды текущего и будущих уровней."))return false;
 state.balance-=PASS_PREMIUM_PRICE;state.battlePass.premium=true;addHistory("bonus","Открыт Premium Battle Pass","-"+PASS_PREMIUM_PRICE.toLocaleString("ru-RU")+" ₽");save();return true;
}
function setJackpotDifficulty(value){if(jackpotSpinning||state.jackpot.entries.length)return false;state.jackpot.difficulty=["calm","normal","aggressive"].includes(value)?value:"normal";state.jackpot.botRatios=null;renderJackpot();save();return true}
function joinJackpot(){
 const input=document.getElementById("jackpotBet"),amount=Number(input?.value),entries=state.jackpot?.entries;
 if(jackpotSpinning||!Array.isArray(entries)||!Number.isSafeInteger(amount)||amount<1||!Number.isSafeInteger(state.balance)||state.balance<amount||entries.length>=20)return false;
 const currentMine=entries.filter(e=>e&&e.name==="Ты"&&Number.isSafeInteger(e.amount)&&e.amount>0).reduce((sum,e)=>sum+e.amount,0);
 if(!Number.isSafeInteger(currentMine+amount)){bruhFeedback("Сумма ставок превышает допустимый предел.","error");return false}
 const projectedMine=currentMine+amount,projectedTotal=projectedMine+3*Math.ceil(projectedMine*2.5);
 if(!Number.isSafeInteger(projectedTotal)){bruhFeedback("Банк слишком велик для безопасного расчёта.","error");return false}
 state.balance-=amount;entries.push({name:"Ты",amount});syncJackpotBots();
 if(input)input.value="";
 document.getElementById("jackpotResult").textContent="Ставка "+amount.toLocaleString("ru-RU")+" ₽ принята. Доля в банке добавлена на рулетку.";
 renderJackpot();save();return true;
}




/* Market listing and weekly state actions */
function createMarketListing(){
 if(caseOpening||upgradeRunning)return false;
 const select=document.getElementById("marketItem"),priceInput=document.getElementById("marketPrice");
 const rawIndex=select?.value??"",index=rawIndex===""?-1:Number(rawIndex),price=Number(priceInput?.value);
 if(!Number.isSafeInteger(index)||index<0||index>=state.inventory.length||!Number.isSafeInteger(price)||price<1){
  bruhFeedback("Выбери предмет и укажи целую цену от 1 ₽.","error");return false;
 }
 if(state.market.listings.length>=500){bruhFeedback("Достигнут лимит объявлений рынка. Сними старый лот и попробуй снова.","error");return false}
 const itemId=state.inventory[index],item=catalog[itemId];
 if(!item||item.seasonExclusive){bruhFeedback("Этот предмет нельзя выставить на рынок.","error");return false}
 if(!Number.isSafeInteger(item.value)||item.value<1){bruhFeedback("У предмета некорректная базовая стоимость. Лот не создан.","error");return false}
 const maxPrice=Math.floor(item.value*1.2);
 if(!Number.isSafeInteger(maxPrice)||maxPrice<1){bruhFeedback("Не удалось рассчитать допустимую цену предмета.","error");return false}
 if(price>maxPrice){bruhFeedback("Слишком высокая цена. Максимум за этот скин: "+maxPrice.toLocaleString("ru-RU")+" ₽ (120% от базовой стоимости).","error");if(priceInput)priceInput.value=String(maxPrice);return false}
 const maxId=state.market.listings.reduce((max,entry)=>Math.max(max,Number(entry.id)||0),0);
 if(!Number.isSafeInteger(state.market.nextId)||state.market.nextId<1||state.market.nextId<=maxId)state.market.nextId=maxId+1;
 if(!Number.isSafeInteger(state.market.nextId)||state.market.nextId>=Number.MAX_SAFE_INTEGER){bruhFeedback("Не удалось создать ID объявления. Обнови игру.","error");return false}
 inventorySelection.clear();
 upgradeSourceSelection.clear();
 state.inventory.splice(index,1);
 if(select)select.value="";
 const tg=window.Telegram?.WebApp?.initDataUnsafe?.user,seller=tg?.username?"@"+tg.username:tg?.first_name||"Ты";
 state.market.listings.push({id:state.market.nextId++,itemId,price,seller,owner:"player"});
 if(priceInput)priceInput.value="";
 addHistory("market","Предмет выставлен на рынок",item.name+" · "+price+" ₽",item.rarity);
 save();
 return true;
}
function ensureWeeklyTasksCurrent(){if(!state.weeklyTasks||state.weeklyTasks.week!==currentWeekKey())state.weeklyTasks={week:currentWeekKey(),cases:0,upgrades:0,sales:0,passRewards:0,claimed:{},grandClaimed:false};return state.weeklyTasks}




function settleJackpotRound(winner,total,mine,roundPool){
 const allowedNames=new Set(["Ты",...jackpotBotNames]);
 if(!winner||typeof winner.name!=="string"||!allowedNames.has(winner.name)||!Number.isSafeInteger(winner.amount)||winner.amount<1||!Array.isArray(roundPool)||!roundPool.length||roundPool.length>23||roundPool.some(e=>!e||typeof e.name!=="string"||!allowedNames.has(e.name)||!Number.isSafeInteger(e.amount)||e.amount<1)||!Number.isSafeInteger(total)||total<1||!Number.isSafeInteger(mine)||mine<1||mine>total||!Array.isArray(state.jackpot?.entries)||!state.jackpot.entries.length)return null;
 const poolTotal=roundPool.reduce((sum,e)=>sum+e.amount,0);
 const actualMine=roundPool.filter(e=>e.name==="Ты").reduce((sum,e)=>sum+e.amount,0);
 const storedMine=state.jackpot.entries.filter(e=>e&&e.name==="Ты"&&Number.isSafeInteger(e.amount)&&e.amount>0).reduce((sum,e)=>sum+e.amount,0);
 const winnerInPool=roundPool.some(e=>e.name===winner.name&&e.amount===winner.amount);
 if(!Number.isSafeInteger(poolTotal)||poolTotal!==total||!Number.isSafeInteger(actualMine)||actualMine!==mine||storedMine!==mine||!winnerInPool)return null;
 if(winner.name==="Ты"){
  const payout=Math.floor(total*.95),fee=total-payout;
  if(!Number.isSafeInteger(payout)||payout<1)return null;
  if(canCreditBalance(payout)){
   state.balance+=payout;
   state.jackpot.lastResult="🏆 ПОБЕДА! Выплата: "+payout.toLocaleString("ru-RU")+" ₽ (комиссия 5%: "+fee.toLocaleString("ru-RU")+" ₽)";
   addHistory("win","Выигран джекпот","+"+payout.toLocaleString("ru-RU")+" ₽ · банк "+total.toLocaleString("ru-RU")+" ₽ · комиссия "+fee.toLocaleString("ru-RU")+" ₽");
  }else{
   if(!canCreditBalance(mine))return null;
   state.balance+=mine;
   state.jackpot.lastResult="Ставка возвращена: выплата превышает безопасный предел баланса.";
   addHistory("bonus","Возврат ставки джекпота","+"+mine.toLocaleString("ru-RU")+" ₽ · превышен предел выплаты");
  }
 }else{
  state.jackpot.lastResult="Победитель: "+winner.name+". Твой вклад проиграл в этом демо-раунде.";
  addHistory("loss","Джекпот проигран","Победитель: "+winner.name);
 }
 state.jackpot.history.unshift({winner:winner.name,pot:total,mine,date:new Date().toLocaleString("ru-RU",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})});
 state.jackpot.history=state.jackpot.history.slice(0,10);state.jackpot.entries=[];state.jackpot.botRatios=null;save();
 return state.jackpot.lastResult;
}


function drawJackpotWinner(pool){
 if(!Array.isArray(pool)||!pool.length||pool.length>23||pool.some(e=>!e||typeof e.name!=="string"||!Number.isSafeInteger(e.amount)||e.amount<1))return null;
 const total=pool.reduce((sum,e)=>sum+e.amount,0);
 if(!Number.isSafeInteger(total)||total<1)return null;
 const mine=pool.filter(e=>e.name==="Ты").reduce((sum,e)=>sum+e.amount,0);
 if(!Number.isSafeInteger(mine)||mine<1||mine>total)return null;
 let roll=Math.random()*total,winner=pool[pool.length-1],winnerIndex=pool.length-1;
 for(let i=0;i<pool.length;i++){roll-=pool[i].amount;if(roll<0){winner=pool[i];winnerIndex=i;break}}
 const before=pool.slice(0,winnerIndex).reduce((sum,e)=>sum+e.amount,0),center=(before+winner.amount/2)/total*360;
 return Number.isSafeInteger(before)&&Number.isFinite(center)?{winner,total,mine,center,pool:pool.map(e=>({name:e.name,amount:e.amount}))}:null;
}


/* Game configuration: achievements, progression, tasks, pass and jackpot bots */
const PASS_PREMIUM_PRICE=50000;
const achievementDefs=[{id:"first_case",name:"Первый дроп",desc:"Открой первый кейс",stat:"cases",goal:1,reward:100,title:"Новичок",rarity:"common"},{id:"case_100",name:"Кейс-марафонец",desc:"Открой 100 кейсов",stat:"cases",goal:100,reward:1500,frame:"bronze",rarity:"rare"},{id:"upgrade_25",name:"Апгрейдер",desc:"Проведи 25 апгрейдов",stat:"upgrades",goal:25,reward:800,title:"Апгрейдер",rarity:"rare"},{id:"wins_10",name:"Снайпер удачи",desc:"Выиграй 10 апгрейдов",stat:"wins",goal:10,reward:1200,frame:"electric",rarity:"epic"},{id:"sales_25",name:"Торговец",desc:"Продай 25 предметов",stat:"sales",goal:25,reward:700,title:"Торговец",rarity:"common"},{id:"pass_2500",name:"Гриндер сезона",desc:"Получи 2 500 XP Battle Pass",stat:"passXP",goal:2500,reward:1000,title:"Гриндер",rarity:"epic"},{id:"mythic_drop",name:"За гранью редкости",desc:"Получи предмет редкости Mythic из кейса",stat:"mythicDrops",goal:1,reward:2500,frame:"mythic",secret:true,rarity:"legendary"}];
const playerMilestoneLevels=Array.from({length:20},(_,i)=>(i+1)*5);
const eventQuestDefs=[{id:"cases",title:"Открой 15 кейсов",goal:15,reward:250,xp:150},{id:"upgrades",title:"Проведи 8 апгрейдов",goal:8,reward:300,xp:125},{id:"sales",title:"Продай 8 предметов",goal:8,reward:250,xp:100}];
const weeklyQuestDefs=[{id:"cases",title:"Открой 20 кейсов",desc:"Каждое открытие приближает к награде.",goal:20,reward:300,xp:150},{id:"upgrades",title:"Проведи 10 апгрейдов",desc:"Победы и поражения учитываются одинаково.",goal:10,reward:400,xp:200},{id:"sales",title:"Продай 10 предметов",desc:"Подойдут обычная продажа и выкуп ботом.",goal:10,reward:250,xp:100},{id:"passRewards",title:"Забери 3 награды Battle Pass",desc:"Получай открытые награды любой ветки.",goal:3,reward:250,xp:150}];
const passFree=[75,150,0,250,375,0,450,0,600,1000,...Array.from({length:40},(_,i)=>Math.round((300+Math.floor(i/5)*100+(i%5)*50)*.55))],passPremium=[150,300,0,450,750,0,900,0,1250,0,...Array.from({length:40},(_,i)=>Math.round((600+Math.floor(i/5)*200+(i%5)*100)*.6))];
const jackpotBotNames=["BOT • Shadow","BOT • Ace","BOT • Ghost"];
const jackpotBotProfiles={calm:[[.18,.28],[.12,.2],[.06,.12]],normal:[[.45,.8],[.25,.55],[.1,.35]],aggressive:[[.8,1.2],[.55,.9],[.35,.65]]};
