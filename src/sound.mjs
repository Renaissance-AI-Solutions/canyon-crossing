// Original Canyon Drift instrumental plus four offline cues.
export function soundPlan(show){
  const events=[];
  function add(at,key,volume,kind){
    if(at>=0&&at<show.duration)events.push({at,key,volume,kind});
  }
  for(const c of show.chapters){
    if(!c.run){add(c.start,'whoosh',.25,c.kind);continue;}
    const r=c.run,take=t=>c.start+c.intro+t/c.rate;
    add(c.start||3.2,'click',.6,'card');
    for(const e of r.events){
      if(e.type==='release')add(take(e.t),r.bill.design.deck?'click':'whoosh',r.bill.design.deck?.65:.39,'release');
      if(e.type==='arrival'&&r.ok)add(take(e.t),'impact',.044,'landing');
      if(e.type==='stop')add(take(e.t),'click',.6,'stop');
    }
    const release=r.events.find(e=>e.type==='release')?.t??r.time;
    for(let t=.12;t<release;t+=.67)add(take(t),'click',.4,'bay');
    add(take(r.time),r.ok?'chime':'impact',r.ok?.83:.123,'verdict');
  }
  return events.sort((a,b)=>a.at-b.at);
}
