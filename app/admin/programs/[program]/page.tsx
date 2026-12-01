"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useFrontDesk } from "@/components/auth/useFrontDesk";
import { groups, NavIcon } from "@/components/navigation/programs";
export default function ProgramPage() {
 const { program } = useParams<{program:string}>();
 const frontDesk = useFrontDesk();
 const [revenue,setRevenue] = useState(false);
 useEffect(()=>{if(frontDesk!==false || program!=="administration") return; const c=new AbortController(); fetch("/api/league-revenue/access",{cache:"no-store",signal:c.signal}).then(r=>{if(!c.signal.aborted)setRevenue(r.ok)}).catch(()=>{});return ()=>c.abort();},[frontDesk,program]);
 const group=groups.find(g=>g.id===program);
 if(frontDesk!==false) return <p>{frontDesk===true?"Access restricted.":"Checking access..."}</p>;
 if(!group) return <p>Program not found.</p>;
 const links=[...group.links,...(program==="administration"&&revenue?[{href:"/admin/revenue",label:"Revenue Details",icon:"chart"}]:[])];
 return <section className="space-y-6"><h1 className="text-3xl font-bold text-white">{group.label}</h1><p className="text-[#b4c5db]">Choose a tool to get started.</p><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{links.map(link=><Link key={link.href} href={link.href} className="flex items-center gap-4 rounded-xl border border-[#33465d] bg-[#19283d] p-6 text-white hover:border-[#ffdf00] focus-visible:outline-2 focus-visible:outline-[#ffdf00]"><span className="text-[#ffdf00]"><NavIcon name={link.icon}/></span><span className="flex-1 font-semibold">{link.label}</span><NavIcon name="right" small/></Link>)}</div></section>;
}