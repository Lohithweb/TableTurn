import { Server } from "socket.io";
import type { Server as HttpServer } from "node:http";
import type { PrismaClient } from "@prisma/client";

// Synthetic QA fixtures only. Never use these routes for client kitchens.
const routes = {
  A: new Set(["dish-001","dish-003","dish-005","dish-007","dish-009"]),
  B: new Set(["dish-002","dish-004","dish-006","dish-008"]),
};
type Station = keyof typeof routes;
type Ticket = {orderId:string; kitchenId:string; source:string; status:string; createdAt:string;
  items:{dishId:string; name:string; quantity:number}[]};
const filtered = (ticket: Ticket, station: Station) => ({
  orderId:ticket.orderId, kitchenId:ticket.kitchenId, source:ticket.source,
  status:ticket.status, createdAt:ticket.createdAt, station,
  items:ticket.items.filter(i=>routes[station].has(i.dishId))
    .map(({dishId,name,quantity})=>({dishId,name,quantity}))
});

export function stationHub(db:PrismaClient, company:string, kitchens:string[], origins:Set<string | undefined>) {
  const io = new Server({serveClient:false,allowRequest:(req,done)=>{
    const origin=req.headers.origin;
    done(null, !origin || origins.has(origin));
  }});
  const room=(k:string,s:Station)=>JSON.stringify([company,k,s]);
  io.use((socket,next)=>{
    const {kitchen,station}=socket.handshake.auth;
    if(process.env.STATION_QA!=="1" || !kitchens.includes(kitchen) || (station!=="A"&&station!=="B"))
      return next(new Error("Invalid station or QA mode disabled"));
    next();
  });
  io.on("connection",async socket=>{
    const {kitchen,station}=socket.handshake.auth as {kitchen:string;station:Station};
    try {
      // Join first. The browser buffers live changes until this snapshot arrives.
      await socket.join(room(kitchen,station));
      const rows=await db.orders.findMany({
        where:{company_id:company,kitchen_id:kitchen,order_status:"CREATED"},
        include:{order_items:{include:{menu_dishes:{select:{name:true}}}}},
        orderBy:[{created_at:"asc"},{id:"asc"}]
      });
      socket.emit("station-snapshot",rows.map(r=>filtered({
        orderId:r.id,kitchenId:kitchen,status:r.order_status,source:r.order_source,
        createdAt:r.created_at.toISOString(),
        items:r.order_items.map(i=>({dishId:i.dish_id,name:i.menu_dishes.name,quantity:i.quantity}))
      },station)).filter(t=>t.items.length));
    } catch {
      socket.emit("station-error");
    }
  });
  return {
    attach:(server:HttpServer)=>io.attach(server),
    close:()=>io.close(),
    publish:(ticket:Ticket)=>{
      for(const station of ["A","B"] as const){
        const part=filtered(ticket,station);
        if(part.items.length) io.to(room(ticket.kitchenId,station))
          .emit(ticket.status==="CREATED"?"new-ticket":"ticket-updated",part);
      }
    }
  };
}
