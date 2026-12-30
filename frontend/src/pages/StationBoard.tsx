import {useEffect,useState} from 'react';
import {io} from 'socket.io-client';
import {KITCHENS} from '../kitchens';
import './station.css';

type Ticket={orderId:string;createdAt:string;status:string;station:string;kitchenId:string;source:string;
  items:{dishId:string;name:string;quantity:number}[]};
function merge(current:Ticket[],events:Ticket[]){
  const known=new Map(current.map(t=>[t.orderId,t]));
  for(const ticket of events){
    if(ticket.status==='CREATED') known.set(ticket.orderId,ticket);
    else known.delete(ticket.orderId);
  }
  return [...known.values()].sort((a,b)=>a.createdAt.localeCompare(b.createdAt)||a.orderId.localeCompare(b.orderId));
}

export default function StationBoard(){
  const query=new URLSearchParams(location.search);
  const station=query.get('station')==='B'?'B':'A';
  const kitchen=query.get('kitchen')==='WHITEFIELD'?'WHITEFIELD':'HSR';
  const url=(s:string,k:string=kitchen)=>'?station='+s+'&kitchen='+k;
  const [tickets,setTickets]=useState<Ticket[]>([]);
  const [state,setState]=useState('Connecting');
  const [now,setNow]=useState(Date.now);
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    document.title='Station '+station+' · '+kitchen+' | TableTurn';
    const timer=setInterval(()=>setNow(Date.now()),1000);
    let ready=false;
    let pending:Ticket[]=[];
    const socket=io({auth:{station,kitchen},transports:['websocket']});
    socket.on('connect',()=>{setState('Syncing');ready=false;pending=[]});
    socket.on('disconnect',()=>{ready=false;setState('Offline')});
    socket.on('connect_error',()=>setState('Disconnected'));
    socket.on('station-error',()=>setState('Sync failed'));
    const matches=(t:Ticket)=>t.station===station && t.kitchenId===kitchen;
    const receive=(t:Ticket)=>{
      if(!matches(t))return;
      if(!ready)pending.push(t);
      else setTickets(old=>merge(old,[t]));
    };
    socket.on('new-ticket',receive);
    socket.on('ticket-updated',receive);
    socket.on('station-snapshot',(snapshot:Ticket[])=>{
      setTickets(merge(snapshot.filter(matches),pending));
      pending=[];ready=true;setState('Live');
    });
    const offline=()=>{socket.disconnect();setState('Offline')};
    const online=()=>{socket.connect()};
    window.addEventListener('offline',offline);
    window.addEventListener('online',online);
    return ()=>{
      window.removeEventListener('offline',offline);
      window.removeEventListener('online',online);
      clearInterval(timer);socket.removeAllListeners();socket.disconnect()};
  },[kitchen,station,retry]);
  const count=tickets.flatMap(t=>t.items).reduce((n,i)=>n+i.quantity,0);
  const other=station==='A'?'B':'A';
  return <div className="wall" data-station={station}>
    <div className="rail">
      <a href="/" className="word">TableTurn</a>
      <select aria-label="Kitchen" value={kitchen} onChange={e=>location.assign(url(station,e.target.value))}>
        {KITCHENS.map(k=><option key={k.id} value={k.id}>{k.label}</option>)}
      </select>
      <span className="signal" role="status" data-live={state==='Live'}>{state}</span>
      <time>{new Date(now).toLocaleTimeString('en-GB')}</time>
    </div>
    <div className="wallbody">
      <div className="walltitle">
        <div><small>QA ONLY · TEST ROUTING</small><h1>Station {station}</h1></div>
        <div className="stationlinks"><a href={url(other)} target="_blank" rel="noopener">Open station {other} ↗︎</a>
        <a href={"/?kitchen="+kitchen} target="_blank" rel="noopener">+ New order</a></div>
      </div>
      {state!=='Live'&&<p className="offline">Updates paused. Displayed tickets may be out of date. <button onClick={()=>setRetry(n=>n+1)}>Reconnect</button></p>}
      <div className="queue"><b>Open tickets · {tickets.length}</b><span>{count} {count===1?'item':'items'} · Oldest first</span></div>
      <div className="slips" aria-live="polite">
        {tickets.map(t=>{
          const age=Math.max(0,Math.floor((now-Date.parse(t.createdAt))/60000));
          return <article key={t.orderId} data-ticket={t.orderId}>
            <div className="sliptop"><b title={t.orderId}>#{t.orderId.slice(0,8)}</b><span>{age===0?'Just in':age+' min'}</span></div>
            {t.items.map(i=><div className="dishline" key={i.dishId}><b>{i.quantity}×</b>{i.name}</div>)}
            <div className="slipfoot"><span>{t.source.replaceAll('_',' ')}</span><time>{new Date(t.createdAt).toLocaleTimeString('en-GB')}</time></div>
          </article>
        })}
      </div>
      {!tickets.length&&state==='Live'&&<div className="clearqueue">No open tickets. New orders will appear here.</div>}
    </div>
  </div>
}
