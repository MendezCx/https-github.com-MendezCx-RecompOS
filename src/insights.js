const mean = xs => xs.length ? xs.reduce((a,b) => a+b,0)/xs.length : null;
export function getInsights(days, proteinFloor, endDate) {
  const end = new Date(`${endDate}T12:00:00Z`).getTime();
  const rows = Object.entries(days).map(([date, day]) => ({date, day, age: (end-new Date(`${date}T12:00:00Z`).getTime())/86400000})).filter(r => r.age >= 0 && r.age < 30).sort((a,b)=>a.date.localeCompare(b.date));
  const weights = rows.filter(r => Number(r.day.weight)>0 && Number.isFinite(Number(r.day.weight))).map(r=>({date:r.date, value:Number(r.day.weight), age:r.age}));
  const recent = weights.filter(r=>r.age<7), prior=weights.filter(r=>r.age>=7&&r.age<14);
  const avg=mean(recent.map(r=>r.value)), prev=mean(prior.map(r=>r.value));
  const food=rows.filter(r=>r.day.meals.length);
  const hits=food.filter(r=>r.day.meals.reduce((a,m)=>a+Number(m.protein||0),0)>=proteinFloor).length;
  return {weights, avg, change: recent.length>=3&&prior.length>=3?avg-prev:null, recentCount:recent.length, priorCount:prior.length, hits, foodDays:food.length, trainingDays:rows.filter(r=>r.day.sets.length).length};
}
