function expenseShares(e) {
  const base=Math.floor(e.amount/e.people.length);
  let remainder=e.amount%e.people.length;
  return e.people.map(id=>{
    const extra=id!==e.payer && remainder>0 ? 1 : 0;
    remainder-=extra;
    return {id,amount:base+extra};
  });
}
function transferKey(t) { return [t.fromId,t.toId,t.amount].join(":"); }
function prunePaymentNotes(book) {
  if (!book.paymentNotes) return;
  const valid=new Set(summarize(book).transfers.map(transferKey));
  for(const k of Object.keys(book.paymentNotes)) if(!valid.has(k)) delete book.paymentNotes[k];
}
function summarize(book) {
  const rows = new Map(book.members.map(m => [m.id, {...m, paid: 0, share: 0}]));
  let total = 0;
  for (const e of book.expenses) {
    total += e.amount;
    rows.get(e.payer).paid += e.amount;
    for (const share of expenseShares(e)) rows.get(share.id).share += share.amount;
  }
  const members = [...rows.values()].map(m => ({...m, net: m.paid - m.share}));
  const creditors = members.filter(m => m.net > 0).map(m => ({...m}));
  const transfers = [];
  let index = 0;
  for (const m of members.filter(m => m.net < 0)) {
    let debt = -m.net;
    while (debt > 0) {
      const c = creditors[index];
      const amount = Math.min(debt, c.net);
      transfers.push({from: m.name, to: c.name, fromId:m.id, toId:c.id, amount});
      debt -= amount;
      c.net -= amount;
      if (!c.net) index++;
    }
  }
  return {total, members, transfers};
}
if (typeof module !== 'undefined') module.exports = summarize;
