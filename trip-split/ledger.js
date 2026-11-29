function summarize(book) {
  const rows = new Map(book.members.map(m => [m.id, {...m, paid: 0, share: 0}]));
  let total = 0;
  for (const e of book.expenses) {
    total += e.amount;
    rows.get(e.payer).paid += e.amount;
    const base = Math.floor(e.amount / e.people.length);
    let remainder = e.amount % e.people.length;
    for (const id of e.people) {
      const extra = id !== e.payer && remainder > 0 ? 1 : 0;
      rows.get(id).share += base + extra;
      remainder -= extra;
    }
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
      transfers.push({from: m.name, to: c.name, amount});
      debt -= amount;
      c.net -= amount;
      if (!c.net) index++;
    }
  }
  return {total, members, transfers};
}
if (typeof module !== 'undefined') module.exports = summarize;
