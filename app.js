// Access control handled by Netlify private site settings (LT 2026-12-28); no invite gate in app.
const CONF={high:4,medium:3,"medium-low":2,low:1};
const confLabel=c=>({high:"可信度高",medium:"可信度中","medium-low":"可信度中低",low:"可信度低"}[c]||c);
// Space rank(): expiry exclusion, eligibility min/maxExclusive, dedupe bank+rate+min by
// confidence, then ONE row per bank (highest eligible tier; tie lowest min, then confidence).
// CNCBI HKD existing 3M 100k: official app 3.40% supersedes etnet 3.41% (2026-12-29).
function collapse(rows){
  const dedup=new Map();
  for(const r of rows){const k=`${r.bank}|${r.rate}|${r.min}`;const old=dedup.get(k);
    if(!old||(CONF[r.confidence]||0)>(CONF[old.confidence]||0))dedup.set(k,r);}
  const byBank=new Map();
  for(const r of dedup.values()){const old=byBank.get(r.bank);
    if(!old||r.rate>old.rate||(r.rate===old.rate&&((CONF[r.confidence]||0)>(CONF[old.confidence]||0)||((CONF[r.confidence]||0)===(CONF[old.confidence]||0)&&r.min<old.min))))byBank.set(r.bank,r);}
  return [...byBank.values()].sort((a,b)=>b.rate-a.rate||(CONF[b.confidence]||0)-(CONF[a.confidence]||0)||a.min-b.min||a.bank.localeCompare(b.bank,"zh-HK"));
}
function rank(rows,{currency,tenor,funds,amount,today}){
  const expired=rows.filter(r=>r.expiry&&r.expiry<today);
  const live=rows.filter(r=>!(r.expiry&&r.expiry<today));
  const eligible=r=>r.currency===currency&&r.tenor===tenor&&amount>=r.min&&(r.maxExclusive==null||amount<r.maxExclusive);
  const verifiedRaw=live.filter(r=>eligible(r)&&r.funds===funds);
  const unverifiedRaw=live.filter(r=>eligible(r)&&r.funds==="unspecified");
  return{verified:collapse(verifiedRaw),unverified:collapse(unverifiedRaw),verifiedRaw,unverifiedRaw,
    expiredCount:expired.length,liveCount:live.length,
    comboBanks:new Set(live.filter(r=>r.currency===currency&&r.funds===funds).map(r=>r.bank)).size,
    minEligible:Math.min(...live.filter(r=>r.currency===currency&&r.tenor===tenor&&r.funds===funds).map(r=>r.min),Infinity)};
}
if(typeof module!=="undefined")module.exports={rank,collapse};

if(typeof document!=="undefined"){
  let DATA=null,state={currency:"HKD",funds:"existing",tenor:3,amount:100000},expanded=null;
  const $=id=>document.getElementById(id);
  const todayHKT=()=>new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Hong_Kong"});
  const fmt=n=>Math.round(n).toLocaleString("en-US");
  const curLabel=()=>state.currency==="HKD"?"港元":"美元";
  const prefix=()=>state.currency==="HKD"?"HK$":"US$";
  const fundsLabel=()=>state.funds==="existing"?"現有資金":"新資金";
  const interest=r=>state.amount*r.rate/100*state.tenor/12;
  function sourceName(r){
    if(r.sourceType==="official")return `${r.bank}官方網站／文件`;
    const n=r.sourceName||"";
    if(n.startsWith("moneyhero"))return "MoneyHero";if(n.startsWith("syfe"))return "Syfe";
    if(n.startsWith("etnet"))return "ET Net（經濟通）";if(n.startsWith("10life"))return "10Life";
    return n||"公開來源";
  }
  const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  function detailHtml(r,raw){
    const others=(raw||[]).filter(x=>x.bank===r.bank&&x!==r);
    const otherNote=others.length?`<br>同行其他適用級別／來源 ${others.length} 行已收起唔重複顯示（${others.map(x=>`${x.rate.toFixed(2)}% 起存 ${prefix()}${fmt(x.min)}`).join("、")}）；上面係呢個銀碼最高適用價。`:"";
    return `起存額：${prefix()}${fmt(r.min)}${r.maxExclusive?`（低於 ${prefix()}${fmt(r.maxExclusive)}）`:""} · 渠道：${r.channel||"未標明"} · ${confLabel(r.confidence)}`
      +(r.expiry?`<br>推廣至：${r.expiry}（到期日當日仍有效）`:"")
      +`<br>來源：${sourceName(r)} · 數據日期：${r.observedAt}${r.sourceUrl?` <a href="${r.sourceUrl}" target="_blank" rel="noopener">睇來源</a>`:""}${(r.sourceName||"").includes("manual")?"（手動核實補充）":""}`
      +(r.conditions?`<details class="cond"><summary>條件原文</summary><span class="condtext">${esc(r.conditions)}</span></details>`:"")+otherNote;
  }
  load();
  async function load(){
    DATA=await(await fetch("data.json")).json();
    $("meta").textContent=`數據日期：${DATA.dataDate} · ${DATA.banks.length} 間銀行 · ${DATA.rows.length} 行`;
    $("status").textContent=`上次更新合併：到期剔走 ${DATA.expiredDroppedCount??0} 行、去重 ${DATA.dedupedCount??0} 行，儲存 ${DATA.rows.length} 行。`;
    renderStatic();render();
  }
  function seg(id,key,parse){$(id).querySelectorAll("button").forEach(b=>b.onclick=()=>{
    $(id).querySelectorAll("button").forEach(x=>x.classList.remove("active"));b.classList.add("active");
    state[key]=parse(b.dataset.v);expanded=null;if(key==="currency")renderChips();render();});}
  seg("curSeg","currency",v=>v);seg("fundsSeg","funds",v=>v);seg("tenorSeg","tenor",v=>+v);
  function renderChips(){
    $("amtLabel").textContent=`銀碼（${curLabel()}）`;
    const chips=state.currency==="HKD"?[10000,50000,100000,500000,1000000]:[1500,10000,25000,65000,100000];
    $("chips").innerHTML=chips.map(c=>`<button class="chip${state.amount===c?" active":""}" data-v="${c}">${fmt(c)}</button>`).join("");
    $("chips").querySelectorAll("button").forEach(b=>b.onclick=()=>{state.amount=+b.dataset.v;$("amt").value=fmt(state.amount);renderChips();render();});
  }
  $("amt").addEventListener("input",e=>{state.amount=+e.target.value.replace(/[^\d]/g,"")||0;renderChips();render();});
  $("amt").addEventListener("blur",e=>{e.target.value=state.amount?fmt(state.amount):"";});
  renderChips();
  function render(){
    if(!DATA)return;
    const today=todayHKT();
    const r=rank(DATA.rows,{...state,today});
    let warn="";
    if(r.expiredCount)warn+=`<div class="warnbox">⚠ 今日 ${today}：${r.expiredCount} 行已到期推廣已排除排名，覆蓋可能減少，待重新核實。</div>`;
    if(r.comboBanks<=3)warn+=`<div class="warnbox">覆蓋偏薄：${curLabel()}${fundsLabel()}目前只有 ${r.comboBanks} 間銀行有已核實公開價（核實工作進行中）。以下「最佳」只係已核實數據入面最好，唔代表全市場。</div>`;
    $("warn").innerHTML=warn;
    let html="";
    if(state.amount<=0){
      html=`<div class="card"><strong>入銀碼先出到最佳利率</strong><p class="dim">起存額同金額級別會影響邊個價適用。</p></div>`;
    }else if(!r.verified.length){
      html=`<div class="card"><strong>呢個銀碼未有已核實利率適用</strong><p class="dim">${isFinite(r.minEligible)?`此組合最低起存額係 ${prefix()}${fmt(r.minEligible)}，入大啲銀碼再試。`:"此組合暫時冇已核實公開價適用於呢個銀碼。"}<br>未標明資金類型嘅價喺下面作參考，唔入排名。</p></div>`;
    }else{
      const best=r.verified[0],top=r.verified.slice(0,5);
      html=`<div class="hero"><div class="small">已核實數據中最佳 · ${curLabel()} ${fundsLabel()} · ${state.tenor} 個月 · ${prefix()}${fmt(state.amount)}</div>`
        +`<div><span class="rate">${best.rate.toFixed(2)}%</span><span class="bank">${best.bank}</span></div>`
        +`<div>預計利息 ${prefix()}${fmt(interest(best))}（估算）· 到期約 ${prefix()}${fmt(state.amount+interest(best))}</div>`
        +`<div class="small">利息估算 = 銀碼 × 年利率 × ${state.tenor}/12，未計實際日數同銀行條款。</div></div>`
        +`<div class="detail">${detailHtml(best,r.verifiedRaw)}</div>`
        +`<h2>頭 ${top.length} 名（已核實）</h2><p class="sub">共 ${r.verified.length} 間銀行適用於呢個銀碼</p><div class="rankcard">`
        +top.map((x,i)=>`<button class="rankrow" data-bank="${x.bank}" aria-label="第${i+1}名 ${x.bank} ${x.rate.toFixed(2)}%"><span class="rankno">${i+1}</span><span class="rankmid"><span class="rankbank">${x.bank}${i===0?'<span class="badge">最佳</span>':""}</span><span class="ranksub">起存 ${prefix()}${fmt(x.min)} · 預計利息 ${prefix()}${fmt(interest(x))}</span></span><span class="rankrate">${x.rate.toFixed(2)}%</span></button>`
          +(expanded===x.bank?`<div class="expand">${detailHtml(x,r.verifiedRaw)}</div>`:"")).join("")
        +`</div>`;
    }
    const unv=r.unverified.slice(0,5);
    html+=`<details class="unv"><summary>未核實參考（未標明新／舊資金，唔入排名）</summary>`
      +(unv.length?unv.map(x=>`<div class="unvrow"><span>${x.bank}<br><span class="dim">起存 ${prefix()}${fmt(x.min)} · ${x.channel||"渠道未標明"}<br>來源：${sourceName(x)} · 數據日期：${x.observedAt} <a href="${x.sourceUrl}" target="_blank" rel="noopener">睇來源</a></span></span><strong>${x.rate.toFixed(2)}%</strong></div>`).join("")
        :`<p class="dim">冇未標明資金類型嘅參考行</p>`)
      +`<p class="dim">呢啲價未核實適用於新資金定現有資金，所以唔會當最佳利率。想用要先向銀行確認適用邊種資金。</p></details>`;
    $("results").innerHTML=html;
    $("results").querySelectorAll(".rankrow").forEach(b=>b.onclick=()=>{expanded=expanded===b.dataset.bank?null:b.dataset.bank;render();});
  }
  function renderStatic(){
    const combos=[["HKD","new","港元·新資金"],["HKD","existing","港元·現有資金"],["HKD","unspecified","港元·未標明"],["USD","new","美元·新資金"],["USD","existing","美元·現有資金"],["USD","unspecified","美元·未標明"]];
    $("coverage").innerHTML=`<div class="card"><strong style="font-size:14px">覆蓋一覽（銀行數目）</strong>`
      +combos.map(([c,f,label])=>`<div class="covrow"><span>${label}</span><span>${new Set(DATA.rows.filter(r=>r.currency===c&&r.funds===f).map(r=>r.bank)).size} 間</span></div>`).join("")+`</div>`;
    const official=DATA.rows.filter(r=>r.sourceType==="official"),agg=DATA.rows.filter(r=>r.sourceType!=="official");
    const aggNames=[...new Map(agg.map(r=>[sourceName(r),r.sourceUrl])).entries()];
    $("sources").innerHTML=`<div class="card"><strong style="font-size:14px">資料來源一覽</strong><p class="dim">銀行官方網站／文件（${official.length} 行）：${[...new Set(official.map(r=>r.bank))].sort((a,b)=>a.localeCompare(b,"zh-HK")).join("、")}<br>公開比較／聚合來源（${agg.length} 行）：${aggNames.map(([n,u])=>`<a href="${u}" target="_blank" rel="noopener">${n}</a>`).join("、")}<br>逐行來源、數據日期同連結，見上面排名詳情同未核實參考。</p></div>`;
    $("disclaimer").innerHTML=`<p>「最佳」指已收集同已核實數據入面最好，唔係全市場保證；未公開現有資金價嘅銀行唔會出現喺排名。</p>`
      +`<p>數據日期 ${DATA.dataDate}，係收集器快照日；個別來源報價日期可能較早，條件原文有註明。手動核實補充行（例如逐間銀行官網核實嗰批）會保留到推廣到期、或者有新核實取代為止，每行有標明自己嘅數據日期。讀取時會用香港今日日期把關：推廣已到期嘅行（到期日當日仍有效）會即時排除出排名，唔使等更新成功；被排除行數會喺上面警告標明。</p>`
      +`<p class="red">落單前請向銀行確認利率、起存額同資金類型定義。</p>`
      +`<p>本工具只供參考，唔構成財務建議或任何銀行產品推介；利率以銀行最終公布為準。</p>`;
  }
}
