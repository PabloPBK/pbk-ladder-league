"use client";
import {useEffect,useRef,useState} from "react";
import {roomStandings,roomTeamCourts,usesDifferential,moneyBallRules,roomDisplaySlides,nextRoomDisplaySlide,roomDisplayDurationMs,roomRulesDurationMs,type RoomDisplaySlide,type RoomState,type RoomMatch} from "@/lib/data/event-room";
import type {MoneyBallTvData} from "@/lib/data/moneyball-tv";

const WIDTH=1600, HEIGHT=900;
const labels:Record<RoomDisplaySlide,string>={teams:"Teams & Courts",standings:"Live Standings",podium:"Prizes & Podium",courts:"Current Court Assignments",rules:"Rules"};
const css=`
.mb-screen{position:relative;width:100%;height:100%;overflow:hidden;background:#0d1524;color:#fff;font-family:Arial,Helvetica,sans-serif}
.mb-stage{position:absolute;width:1600px;height:900px;left:50%;top:50%;transform-origin:center;box-sizing:border-box;padding:36px 64px 32px;display:grid;grid-template-rows:92px 1fr 32px;gap:16px;background:#0d1524}
.mb-stage *{box-sizing:border-box;min-width:0}
.mb-heading{display:flex;gap:28px;align-items:center;justify-content:space-between;border-bottom:2px solid #304660;padding-bottom:14px}
.mb-label{font-size:22px;line-height:27px;font-weight:800;color:#fae21d;text-transform:uppercase;letter-spacing:1.2px;margin:0 0 5px}
.mb-title{font-size:40px;line-height:44px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin:0}
.mb-round{text-align:right;flex-shrink:0;color:#fae21d;font-size:26px;line-height:32px;font-weight:800}
.mb-status{font-size:17px;line-height:23px;color:#b1c3da;font-weight:400}
.mb-main{min-height:0;display:flex;flex-direction:column;overflow:hidden}
.mb-columns{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px;flex:1;min-height:0;align-items:stretch}
.mb-columns.one{grid-template-columns:minmax(0,1050px);justify-content:center}
.mb-table{border:1px solid #304660;border-radius:13px;overflow:hidden;display:flex;flex-direction:column;min-height:0;align-self:stretch}
.mb-row{display:grid;align-items:center;gap:12px;padding:0 14px;min-height:0;flex:1;max-height:57px;border-bottom:1px solid #304660;background:#15233a;font-size:24px;line-height:25px}
.mb-row:nth-child(odd){background:#101e34}
.mb-row:last-child{border-bottom:0}
.mb-row.team{grid-template-columns:minmax(0,1fr) 102px 66px}
.mb-row.rank{grid-template-columns:50px minmax(0,1fr) 46px 46px 70px}
.mb-row.header{flex:none;height:44px;background:#20314a;color:#c7d6e8;font-size:18px;font-weight:800;line-height:20px}
.mb-number{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.mb-gold{color:#fae21d;font-weight:800}
.mb-name{font-weight:700;overflow-wrap:anywhere;line-height:1.08}
.mb-note{font-size:18px;color:#b1c3da;margin:9px 0 0;line-height:22px}
.mb-courts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));grid-template-rows:repeat(3,minmax(0,1fr));gap:16px;flex:1;min-height:0}
.mb-card{border:1px solid #304660;background:#15233a;border-radius:14px;padding:14px;min-height:0;display:flex;flex-direction:column;justify-content:space-between}
.mb-card-header{display:flex;align-items:center;justify-content:space-between;gap:4px;color:#fae21d;font-size:26px;line-height:30px;font-weight:800}
.mb-card-status{color:#b1c3da;font-size:15px;font-weight:400;text-align:right}
.mb-match{display:grid;grid-template-columns:minmax(0,1fr) 42px;gap:9px;align-items:center;min-height:52px;font-size:22px;line-height:24px}
.mb-rule-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:repeat(2,minmax(0,1fr));gap:20px;flex:1;min-height:0}
.mb-rule{border:1px solid #304660;border-radius:14px;background:#15233a;padding:23px 25px;overflow:hidden}
.mb-rule h2{font-size:29px;color:#fae21d;font-weight:800;margin:0 0 14px;line-height:34px}
.mb-rule ul{font-size:25px;line-height:1.25;list-style:disc;padding-left:26px;margin:0}
.mb-rule li{margin:0 0 12px}
.mb-podium{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:22px;align-items:end;flex:1;padding:30px 40px 45px}
.mb-prize{display:flex;flex-direction:column;justify-content:center;text-align:center;border:2px solid;border-radius:17px;padding:24px;gap:22px}
.mb-prize h2{font-size:36px;line-height:42px;font-weight:800;margin:0}
.mb-prize p{font-size:27px;line-height:32px;margin:0}
.mb-prize strong{font-size:62px;line-height:70px;font-weight:900;color:#fae21d}
.mb-footer{display:flex;align-items:center;justify-content:center;gap:8px}
.mb-dot{height:7px;width:30px;border-radius:8px;background:#304660}
.mb-empty{height:100%;display:flex;align-items:center;justify-content:center;flex-direction:column;text-align:center;gap:18px;padding:26px}
.mb-empty h1{font-size:48px;line-height:1.2;color:#fae21d;font-weight:800;margin:0}
.mb-empty p{font-size:28px;line-height:1.3;margin:0}
`;
function columns<T>(items:T[]){
  const half=Math.ceil(items.length/2);
  return items.length>12?[items.slice(0,half),items.slice(half)]:[items];
}
// Long names use slightly smaller type instead of increasing a row's height.
function Name({name,compact=false}:{name:string;compact?:boolean}){
  const length=name.length;
  const size=compact?(length>48?17:length>35?19:22):(length>75?17:length>58?19:length>43?21:24);
  return <span className="mb-name" style={{fontSize:size}}>{name}</span>;
}
function Teams({room}:{room:RoomState}){
  const groups=columns(roomTeamCourts(room));
  return <div className={"mb-columns "+(groups.length===1?"one":"")}>{groups.map((rows,i)=><section key={i} className="mb-table" aria-label="Teams and courts">
    <div className="mb-row team header"><span>Team</span><span className="mb-number">DUPR sum</span><span className="mb-number">Court</span></div>
    {rows.map(t=><div key={t.id} className="mb-row team" data-team-row><Name name={t.name}/><span className="mb-number">{t.rating===null?"NR":t.rating.toFixed(3)}</span><span className="mb-number mb-gold">{t.court??"—"}</span></div>)}
  </section>)}</div>;
}
function Standings({room}:{room:RoomState}){
  const groups=columns(roomStandings(room));
  return <><div className={"mb-columns "+(groups.length===1?"one":"")}>{groups.map((rows,i)=><section key={i} className="mb-table" aria-label="Live standings">
    <div className="mb-row rank header"><span>Rank</span><span>Team</span><span className="mb-number">W</span><span className="mb-number">L</span><span className="mb-number">±</span></div>
    {rows.map(t=><div key={t.id} className="mb-row rank" data-standing-row><span className="mb-gold">{t.rank}</span><Name name={t.name}/><span className="mb-number" style={{color:"#86efac",fontWeight:800}}>{t.wins}</span><span className="mb-number">{t.losses}</span><span className="mb-number">{t.differential>0?"+":""}{t.differential}</span></div>)}
  </section>)}</div><p className="mb-note">{usesDifferential(room)?"Ranked by wins, fewest losses, then point differential. Exact ties share a place.":"Historical results: ranked by wins only; tied teams share a place."}</p></>;
}
function Courts({matches,names}:{matches:RoomMatch[];names:Map<string,string>}){
  return <div className="mb-courts">{matches.map(m=><article key={m.court} className="mb-card" data-court-card>
    <div className="mb-card-header"><span>Court {m.court}</span><span className="mb-card-status">{m.scoreA!==null&&m.scoreB!==null?"Completed":"Awaiting score"}</span></div>
    <div className="mb-match"><Name name={names.get(m.a)??"—"} compact/><span className="mb-number mb-gold">{m.scoreA??"—"}</span></div>
    <div style={{height:1,background:"#304660"}}/>
    <div className="mb-match"><Name name={names.get(m.b)??"—"} compact/><span className="mb-number mb-gold">{m.scoreB??"—"}</span></div>
  </article>)}</div>;
}
function Rules({room}:{room:RoomState}){
  return <div className="mb-rule-grid">{moneyBallRules(room).map(group=><article key={group.title} className="mb-rule"><h2>{group.title}</h2><ul>{group.items.map(item=><li key={item}>{item}</li>)}</ul></article>)}</div>;
}
function Podium({data,room}:{data:MoneyBallTvData;room:RoomState}){
  const standings=room.finalized?roomStandings(room):[];
  if(data.podium.length!==3)return <div className="mb-empty"><p>Prizes to be announced</p></div>;
  return <div className="mb-podium">{[1,0,2].map(i=>{
    const prize=data.podium[i],winners=standings.filter(t=>t.rank===prize.place);
    const winner=room.finalized?(winners.length===1?winners[0].name:"Tie / placement pending"):"To be determined";
    return <article key={prize.place} className="mb-prize" style={{height:[502,418,365][i],borderColor:["#facc15","#a8b6c9","#ea995c"][i],background:["#302a13","#1e2e42","#33241d"][i]}}>
      <h2>{["1st Place","2nd Place","3rd Place"][i]}</h2><p><Name name={winner}/></p>
      <strong>{(prize.cashCents/100).toLocaleString("en-US",{style:"currency",currency:"USD"})}</strong><p style={{color:"#b1c3da",fontSize:20}}>Cash prize · per team</p>
    </article>;
  })}</div>;
}
// Pure frame for testing all five layouts without fetching event data.
export function MoneyBallFrame({data,slide,stale=false,scale=1}:{data:MoneyBallTvData|null;slide:RoomDisplaySlide;stale?:boolean;scale?:number}){
  const room=data?.room;
  const round=room?.rounds[room.rounds.length-1];
  const names=new Map(room?.teams.map(t=>[t.id,t.name])??[]);
  return <><style>{css}</style><div className="mb-stage" style={{transform:`translate(-50%, -50%) scale(${scale})`}}>
    {!data||!room?<div className="mb-empty" style={{gridRow:"1 / -1"}}><h1>{data?.eventName??"Live Money Ball"}</h1><p>{data?"Waiting for event to start":"No event available – check the TV assignment"}</p>{stale&&<p>Connection interrupted</p>}</div>:<>
      <header className="mb-heading"><div><p className="mb-label">Money Ball · {labels[slide]}</p><h1 className="mb-title">{data.eventName}</h1></div><div className="mb-round">{room.finalized?"Final results":`Round ${round?.number??1} / ${room.planned}`}<div className="mb-status">{stale?"Reconnecting · last saved results":"LIVE · Auto updating"}</div></div></header>
      <main className="mb-main">
        {slide==="teams"&&<Teams room={room}/>}
        {slide==="standings"&&<Standings room={room}/>}
        {slide==="courts"&&<Courts matches={round?.matches??[]} names={names}/>}
        {slide==="rules"&&<Rules room={room}/>}
        {slide==="podium"&&<Podium data={data} room={room}/>}
      </main>
      <footer className="mb-footer">{!data.standingsOnly && roomDisplaySlides.map(s=><span key={s} aria-label={labels[s]} className="mb-dot" style={{background:s===slide?"#fae21d":undefined}}/>)}</footer>
    </>}
  </div></>;
}
export default function MoneyBallLiveDisplay({data,stale=false}:{data:MoneyBallTvData|null;stale?:boolean}){
  const [slide,setSlide]=useState<RoomDisplaySlide>("teams");
  const [scale,setScale]=useState(0);
  const viewport=useRef<HTMLDivElement>(null);
  const started=Boolean(data?.room && !data.standingsOnly);
  useEffect(()=>{
    const element=viewport.current;
    if(!element)return;
    const fit=()=>setScale(Math.min(element.clientWidth/WIDTH,element.clientHeight/HEIGHT));
    fit();
    window.addEventListener("resize",fit);
    const observer=typeof ResizeObserver!=="undefined"?new ResizeObserver(fit):null;
    observer?.observe(element);
    return()=>{observer?.disconnect();window.removeEventListener("resize",fit);};
  },[]);
  useEffect(()=>{
    if(!started)return;
    const timer=window.setTimeout(()=>setSlide(nextRoomDisplaySlide(slide)),slide==="rules"?roomRulesDurationMs:roomDisplayDurationMs);
    return()=>window.clearTimeout(timer);
  },[slide,started]);
  return <div ref={viewport} className="mb-screen" style={{width:"100%",height:"100%",position:"relative",overflow:"hidden",background:"#0d1524"}}><MoneyBallFrame data={data} slide={data?.standingsOnly ? "standings" : slide} stale={stale} scale={scale}/></div>;
}
