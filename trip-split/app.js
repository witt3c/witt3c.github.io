"use strict";
const $ = id => document.getElementById(id);
const cfg = window.TRIP_CONFIG;
const online = Boolean(cfg.url && cfg.publishableKey);
const cash = n => "NT$ " + n.toLocaleString("zh-TW");
const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2,"0")).join("");
const read = (k, fallback) => JSON.parse(localStorage.getItem(k) || JSON.stringify(fallback));
const save = (k,v) => localStorage.setItem(k,JSON.stringify(v));
const el = (tag, value, cls) => {
  const node = document.createElement(tag);
  node.textContent = value;
  if (cls) node.className = cls;
  return node;
};
let key = "", current = null, edit = null, lastVersion = 0, editingKey = "";
const historyKey = "trip-index-" + (online ? cfg.url : "local");
function message(e) { $("status").textContent = e.message || e; }
async function rpc(secret, expected = null, proposed = null) {
  if (!online) {
    const storageKey = "trip-book-" + secret;
    const old = read(storageKey, null);
    if (!proposed) return old;
    if ((old?.version || 0) !== expected) return {conflict:true};
    const next = {book:proposed,version:expected+1};
    save(storageKey,next);
    return next;
  }
  const response = await fetch(cfg.url.replace(/\/$/,"") + "/rest/v1/rpc/trip_book",{
    method:"POST",headers:{apikey:cfg.publishableKey,"Content-Type":"application/json"},
    body:JSON.stringify({secret,expected,proposed}),signal:AbortSignal.timeout(15000)
  });
  if (!response.ok) throw Error("同步失敗，請確認網路及 Supabase 設定後重試。");
  return response.json();
}
async function change(apply) {
  const target = key;
  for (let attempt=0;attempt<6;attempt++) {
    const old = await rpc(target);
    if (!old) throw Error("找不到旅程，請確認邀請連結。");
    apply(old.book);
    prunePaymentNotes(old.book);
    const next = await rpc(target,old.version,old.book);
    if (!next.conflict) {
      if (target===key) show(next);
      return;
    }
  }
  throw Error("有其他人正在更新，請再試一次。");
}
function remember(id,title) {
  const list = read(historyKey,[]).filter(i=>i.id!==id);
  save(historyKey,[{id,title},...list].slice(0,60));
}
function openBook(id) { location.hash = (online?"trip=":"local=")+id; }
function page(name) {
  for (const id of ["list","members","balance"]) $(id).hidden = id!==name;
  for (const b of document.querySelectorAll("nav button")) b.classList.toggle("active",b.dataset.page===name);
}
function show(state) {
  if (state.version < lastVersion) return;
  current=state.book;
  lastVersion=state.version;
  const {members,expenses,title}=current;
  const summary=summarize(current);
  $("start").hidden=true; $("history").hidden=true; $("room").hidden=false;
  $("title").textContent=title; $("sum").textContent=cash(summary.total);
  const active=members.filter(m=>!m.removed);
  $("add").disabled=!active.length;
  $("stats").textContent=active.length+" 位同行・"+expenses.length+" 筆代墊";
  const name=id=>members.find(m=>m.id===id).name;
  $("items").replaceChildren();
  if (!expenses.length) $("items").append(el("p","還沒有代墊紀錄。點「記一筆」登記第一筆費用。"));
  let dayGroup, previousDate;
  for (const e of [...expenses].reverse().sort((a,b)=>(b.date||"").localeCompare(a.date||"") || (b.hour??-1)-(a.hour??-1) || (b.created||0)-(a.created||0))) {
    const date=e.date||"日期未填";
    if(date!==previousDate) {
      dayGroup=el("section","","expense-day");
      dayGroup.append(el("h3",date));
      $("items").append(dayGroup);
      previousDate=date;
    }
    const row=el("div","","row"), info=el("div","");
    info.append(el("small",e.hour==null?"時間未填":String(e.hour).padStart(2,"0")+" 時"),el("b",e.item),el("small",name(e.payer)+" 代墊 · "+e.people.map(name).join("、")+" 分攤"));
    const shares=expenseShares(e);
    const base=Math.floor(e.amount/shares.length);
    const extra=shares.filter(x=>x.amount>base);
    const detail=extra.length
      ? (shares.length-extra.length)+" 人各 "+cash(base)+"，"+extra.map(x=>name(x.id)).join("、")+" 各 "+cash(base+1)
      : "每人 "+cash(base);
    info.append(el("small",shares.length+" 人分攤 · "+detail));
    const btn=el("button","編輯","link"); btn.onclick=()=>editor(e);
    row.append(info,el("b",cash(e.amount),"amt"),btn); dayGroup.append(row);
  }
  $("names").replaceChildren();
  for (const m of active) {
    const row=el("div","","row"), buttons=el("div","","actions");
    const rename=el("button","編輯","secondary"), remove=el("button","刪除","danger");
    rename.onclick=()=>manageMember(m,false);
    remove.onclick=()=>manageMember(m,true);
    buttons.append(rename,remove);
    row.append(el("b",m.name),buttons);
    $("names").append(row);
  }
  $("transfers").replaceChildren();
  if (!summary.transfers.length) $("transfers").append(el("p",expenses.length?"已平衡，大家無須互相轉帳。":"登記代墊後，這裡會列出轉帳對象與金額。"));
  for (const t of summary.transfers) {
    const line=el("div","","payment-line"), row=el("div","","row");
    row.append(el("b",t.from+" 付給 "+t.to),el("b",cash(t.amount),"amt"));
    const note=current.paymentNotes?.[transferKey(t)];
    const actions=el("div","","payment-actions");
    const status=el("small",note?.by?"已付款 · "+(members.find(m=>m.id===note.by)?.name||note.name)+" 確認":"尚未確認");
    const button=el("button",note?.by?"撤銷確認":"確認已付款","secondary");
    button.onclick=()=>paymentDialog(t,note);
    actions.append(status,button);
    line.append(row,actions);
    $("transfers").append(line);
  }
  $("balances").replaceChildren();
  for (const m of summary.members) {
    if(m.removed && !expenses.some(e=>e.payer===m.id || e.people.includes(m.id))) continue;
    const row=el("div","","row"), info=el("div","");
    info.append(el("b",m.name+(m.removed?"（已移除）":"")),el("small","已代墊 "+cash(m.paid)+" · 應分攤 "+cash(m.share)));
    row.append(info,el("b",m.net===0?"已平衡":(m.net>0?"應收 ":"應付 ")+cash(Math.abs(m.net))));$("balances").append(row);
  }
}
async function manageMember(member,remove) {
  const name=remove ? member.name : prompt("編輯成員暱稱",member.name)?.trim();
  if(remove && !confirm("從同行名單刪除「"+member.name+"」？已有的代墊和分攤會保留。")) return;
  if(!remove && (name===undefined || name===member.name)) return;
  try {
    if(!name || name.length>20) throw Error("暱稱請填 1 到 20 個字。");
    await change(book=>{
      const m=book.members.find(x=>x.id===member.id);
      if(!m || m.removed || m.name!==member.name) throw Error("成員資料已更新，請重新操作。");
      if(!remove && book.members.some(x=>x.id!==m.id && !x.removed && x.name===name)) throw Error("已有同名成員。");
      if(remove) m.removed=true;
      else m.name=name;
      m.updated=Date.now();
    });
  } catch(error){message(error);}
}
function mergeBook(merged,book) {
        const deleted=new Set([...(merged.deletedExpenses||[]),...(book.deletedExpenses||[])]);
        if(deleted.size) {
          merged.deletedExpenses=[...deleted];
          merged.expenses=merged.expenses.filter(e=>!deleted.has(e.id));
        }
        for(const m of book.members) {
          const i=merged.members.findIndex(x=>x.id===m.id);
          if(i<0) merged.members.push(m);
          else if(!merged.members[i].removed && (m.removed || (m.updated||0)>(merged.members[i].updated||0))) merged.members[i]=m;
        }
        for (const e of book.expenses) {
          if(deleted.has(e.id)) continue;
          const i=merged.expenses.findIndex(x=>x.id===e.id);
          if(i<0) merged.expenses.push(e);
          else if((e.updated||0)>(merged.expenses[i].updated||0)) merged.expenses[i]=e;
        }
        if(!online && book.paymentNotes) {
          const notes=merged.paymentNotes??={};
          for(const [k,n] of Object.entries(book.paymentNotes)) {
            if(Number.isSafeInteger(n?.updated) && n.updated>(notes[k]?.updated||0)) notes[k]=n;
          }
        }
        prunePaymentNotes(merged);
}

// Import each browser's legacy data into the same shared book.
// Retry a version conflict so simultaneous first opens preserve both copies.
async function loadBook(id) {
  const local=online && read("trip-book-"+id,null);
  if (!local) return rpc(id);
  for (let attempt=0;attempt<6;attempt++) {
    const remote=await rpc(id);
    const merged=remote ? structuredClone(remote.book) : local.book;
    if(remote) {
      mergeBook(merged,local.book);
      if(JSON.stringify(merged)===JSON.stringify(remote.book)) return remote;
    }
    const result=await rpc(id,remote?.version||0,merged);
    if(!result.conflict) return result;
  }
  throw Error("其他人正在更新帳本，請重新整理以合併舊資料。");
}
async function route() {
  key="";current=null;lastVersion=0;$("status").textContent="";
  if ($("paymentDialog").open) $("paymentDialog").close();
  if ($("editor").open) $("editor").close();
  $("room").hidden=true;$("start").hidden=false;
  const list=read(historyKey,[]);
  if (online) for(const old of read("trip-index-local",[])) {
    if(!list.some(recent=>recent.id===old.id)) list.push(old);
  }
  $("history").hidden=!list.length;$("recent").replaceChildren();
  for (const i of list) {
    const b=el("button",i.title,"link"); b.onclick=()=>openBook(i.id);$("recent").append(b);
  }
  if (!location.hash) return;
  if (location.hash.startsWith("#share=")) {
    try {
      const [id, packed] = location.hash.slice(7).split(".");
      if (!/^[0-9a-f]{64}$/.test(id) || packed.length>100000) throw Error();
      const book=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(packed), c=>c.charCodeAt(0))));
      const validId=v=>typeof v==="string"&&/^[0-9a-f]{64}$/.test(v);
      const validText=(v,n)=>typeof v==="string"&&v.trim().length>0&&v.length<=n;
      if (!validText(book.title,60)||!Array.isArray(book.members)||!book.members.length||!Array.isArray(book.expenses)) throw Error();
      const ids=new Set(book.members.map(m=>m.id));
      if(ids.size!==book.members.length || book.members.some(m=>!validId(m.id)||!validText(m.name,20))) throw Error();
      for(const e of book.expenses) {
        if(e.hour!=null && (!Number.isInteger(e.hour)||e.hour<0||e.hour>23)) throw Error();
        if(!validId(e.id)||!validText(e.item,80)||!Number.isSafeInteger(e.amount)||e.amount<1||e.amount>99999999||
          !ids.has(e.payer)||!Array.isArray(e.people)||!e.people.length||e.people.some(i=>!ids.has(i))||
          new Set(e.people).size!==e.people.length||(e.updated!==undefined&&!Number.isSafeInteger(e.updated))) throw Error();
      }
      const stored=read("trip-book-"+id,null);
      if(stored) {
        const merged=stored.book;
        mergeBook(merged,book);
        save("trip-book-"+id,{version:stored.version+1,book:merged});
      } else save("trip-book-"+id,{version:1,book});
      history.replaceState(null,"","#local="+id);
      await route();
      if (!localStorage.getItem("me-"+id)) page("members");
      if(current) message(online?"已合併到共用帳本，之後會自動同步。":"已匯入並合併帳本。記完後，請把更新連結貼回群組。");
    } catch {message("無法匯入，請重新複製完整的帳本連結。");}
    return;
  }
  const match=location.hash.match(/^#(trip|local)=([0-9a-f]{64})$/);
  if (!match || (match[1]==="trip" && !online)) return message("此連結與目前帳本模式不符，請確認網址及多人設定。");
  const target=key=match[2];
  try {
    const state=await loadBook(target);
    if (target!==key) return;
    if (!state) throw Error("找不到這趟旅程。請確認連結；單機帳本只能在原瀏覽器開啟。");
    if(online && match[1]==="local") history.replaceState(null,"","#trip="+target);
    remember(target,state.book.title);show(state);page(online&&!localStorage.getItem("me-"+key)?"members":"list");
  } catch(e) {if(target===key) message(e);}
}
function submit(id,action) {
  $(id).onsubmit=async event=>{
    event.preventDefault();const form=event.currentTarget,button=form.querySelector("button:not([type=button])");
    if (button.disabled) return;
    button.disabled=true;const output=id==="expense"?$("formError"):id==="paymentForm"?$("paymentError"):$("status");output.textContent="";
    try {await action(form);} catch(e){output.textContent=e.message;} finally {button.disabled=false;}
  };
}
submit("create",async f=>{
  const title=f.elements.namedItem("title").value.trim();
  const name=f.person.value.trim();
  if (!title||!name) throw Error("請填寫旅程名稱與暱稱。");
  const id=uid(),member=uid();
  await rpc(id,0,{title,members:[{id:member,name}],expenses:[]});
  localStorage.setItem("me-"+id,member);remember(id,title);f.reset();openBook(id);
});
submit("join",async f=>{
  const name=f.person.value.trim(), id=uid(),target=key;
  if (!name) throw Error("請填寫暱稱。");
  await change(book=>{
    if (book.members.some(m=>!m.removed && m.name===name)) throw Error("已有同名成員，請換個稱呼。");
    book.members.push({name,id});
  });
  if (!localStorage.getItem("me-"+target)) localStorage.setItem("me-"+target,id);f.reset();page("list");
});
let pendingPayment=null;
function paymentDialog(t,note) {
  pendingPayment={t,note,trip:key};
  const members=current.members.filter(m=>!m.removed || m.id===t.fromId || m.id===t.toId);
  const f=$("paymentForm");
  f.actor.replaceChildren(new Option("請選擇同行成員",""));
  for(const m of members) f.actor.add(new Option(m.name,m.id));
  f.actor.value=members.find(m=>m.id===localStorage.getItem("me-"+key))?.id||"";
  $("paymentTitle").textContent=note?.by?"撤銷付款確認":"確認已付款";
  $("paymentSummary").textContent=t.from+" 付給 "+t.to+" · "+cash(t.amount);
  $("paymentError").textContent="";
  $("paymentDialog").showModal();
}
$("cancelPayment").onclick=()=>$("paymentDialog").close();
submit("paymentForm",async f=>{
  const {t,note,trip}=pendingPayment;
  const actor=f.actor.value;
  if(key!==trip) throw Error("請重新開啟帳本。");
  await change(book=>{
    const k=transferKey(t);
    if(!summarize(book).transfers.some(row=>transferKey(row)===k)) throw Error("建議轉帳已更新，請關閉後重新確認。");
    const notes=book.paymentNotes??={};
    if((notes[k]?.updated||0)!==(note?.updated||0)) throw Error("付款註記已更新，請關閉後重新確認。");
    const m=book.members.find(member=>member.id===actor);
    if(!m || (m.removed && m.id!==t.fromId && m.id!==t.toId)) throw Error("請選擇有效的確認者。");
    notes[k]={by:note?.by?null:m.id,name:m.name,updated:Math.max(Date.now(),(note?.updated||0)+1)};
  });
  $("paymentDialog").close();
});
function editor(entry) {
  edit=entry?structuredClone(entry):null;editingKey=key;
  const f=$("expense");
  f.reset();$("formError").textContent="";$("editorTitle").textContent=entry?"編輯代墊":"新增代墊";
  f.item.value=entry?.item||"";f.amount.value=entry?.amount||"";
  f.payer.replaceChildren();$("people").replaceChildren();
  for (const m of current.members) {
    if(m.removed && entry?.payer!==m.id && !entry?.people.includes(m.id)) continue;
    if(!m.removed || entry?.payer===m.id) f.payer.add(new Option(m.name,m.id));
    if(m.removed && !entry?.people.includes(m.id)) continue;
    const label=el("label",""), box=document.createElement("input");
    box.type="checkbox";box.value=m.id;box.checked=entry?entry.people.includes(m.id):true;
    label.append(box,document.createTextNode(m.name));$("people").append(label);
  }
  const me=localStorage.getItem("me-"+key);
  f.payer.value=entry?.payer||current.members.find(m=>!m.removed && m.id===me)?.id||f.payer.options[0]?.value||"";
  const now=new Date();
  f.spentDate.value=entry ? entry.date||"" : [now.getFullYear(),String(now.getMonth()+1).padStart(2,"0"),String(now.getDate()).padStart(2,"0")].join("-");
  f.spentDate.required=!entry || !!entry.date;
  f.spentHour.value=entry ? String(entry.hour??"") : String(now.getHours());
  f.spentHour.required=!entry || entry.hour!=null;
  $("editor").showModal();
}
function same(a,b) {
  return a && b && a.id===b.id && a.item===b.item && a.amount===b.amount && a.payer===b.payer &&
    (a.date||"")===(b.date||"") && (a.hour??null)===(b.hour??null) && a.people.join()===b.people.join();
}
$("removeExpense").onclick=async()=>{
  const original=edit;
  if(!confirm(original?"刪除「"+original.item+"」並重新計算分帳？":"捨棄這筆尚未儲存的代墊？")) return;
  try {
    if(original) await change(book=>{
      const row=book.expenses.find(e=>e.id===original.id);
      if(!row) return;
      if(!same(row,original)) throw Error("這筆代墊已更新，請關閉後重新確認。");
      book.expenses=book.expenses.filter(e=>e.id!==original.id);
      (book.deletedExpenses??=[]).push(original.id);
    });
    $("editor").close();
  } catch(error){$("formError").textContent=error.message;}
};
submit("expense",async f=>{
  if (editingKey!==key) throw Error("請重新開啟這筆代墊。");
  const original=edit;
  const value={date:f.spentDate.value,hour:f.spentHour.value==="" ? null : Number(f.spentHour.value),created:original ? original.created||0 : Date.now(),updated:Date.now(),id:original?.id||f.dataset.draft,item:f.item.value.trim(),amount:Number(f.amount.value),payer:f.payer.value,
    people:[...$("people").querySelectorAll("input:checked")].map(b=>b.value)};
  if (!value.item||!value.people.length||!Number.isSafeInteger(value.amount)||value.amount<1||value.amount>99999999) throw Error("請填寫品項、正整數金額，並至少勾選一位分攤者。");
  await change(book=>{
    const i=book.expenses.findIndex(e=>e.id===value.id);
    if(book.deletedExpenses?.includes(value.id)) throw Error("這筆代墊已被刪除。");
    const available=id=>book.members.some(m=>m.id===id && !m.removed);
    if((!available(value.payer) && original?.payer!==value.payer) ||
       value.people.some(id=>!available(id) && !original?.people.includes(id))) throw Error("成員名單已更新，請重新開啟代墊。");
    if (same(book.expenses[i],value)) return;
    if (original&&!same(book.expenses[i],original)) throw Error("這筆已被更新，請關閉後重新開啟編輯。");
    if (i===-1) book.expenses.push(value);else book.expenses[i]=value;
  });
  $("editor").close();
});
$("close").onclick=()=>$("editor").close();
$("add").onclick=()=>{$("expense").dataset.draft=uid();editor(null);};
$("home").onclick=()=>{location.hash="";};
$("invite").hidden=!online && location.protocol==="file:";
if(!online) $("invite").textContent="複製帳本連結";
$("invite").onclick=async()=>{
  let link=location.href;
  if(!online) {
    const packed=btoa(Array.from(new TextEncoder().encode(JSON.stringify(current)),c=>String.fromCharCode(c)).join(""));
    if(packed.length>100000) return message("帳本超過連結容量，請使用多人雲端模式。");
    link=link.split("#")[0]+"#share="+key+"."+packed;
  }
  try{await navigator.clipboard.writeText(link);message(online?"已複製，貼到 LINE 群組即可邀請好友。":"已複製目前帳本。好友記完後需回傳新連結，點開即可合併。");}
  catch{prompt("複製完整帳本連結",link);}
};
document.querySelector("nav").onclick=e=>{if(e.target.dataset.page)page(e.target.dataset.page);};
$("mode").textContent=online?"多人共用帳本":(location.protocol==="file:"?"單機試用":"連結合併模式");
$("hint").textContent=online?"建立後，將邀請連結貼到好友群組。":"資料存在此瀏覽器。網站版可將帳本連結貼到 LINE，點開好友回傳的新連結即可合併。";
async function refresh(){const target=key;if (!target||!current||document.hidden)return;
  try{const state=await rpc(target);if(target===key&&state&&state.version>lastVersion)show(state);}
  catch{if(target===key)message("暫時無法同步，正在顯示上次讀取的資料。");}
}
window.addEventListener("hashchange",route);window.addEventListener("focus",refresh);
setInterval(refresh,5000);route();
