const CFG=window.CFG, DEMO=!CFG.SUPABASE_URL;
const $=s=>document.querySelector(s), esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rp=n=>'Rp '+Number(n).toLocaleString('id-ID');
const SBURL=DEMO?"":new URL(CFG.SUPABASE_URL.trim()).origin; // buang "/rest/v1/" kalau ikut tertempel
const sb=DEMO?null:supabase.createClient(SBURL,CFG.SUPABASE_ANON_KEY.trim());
function qrSvg(t){const q=qrcode(0,'M');q.addData(t);q.make();return q.createSvgTag({cellSize:5,margin:0,scalable:true})}
/* ---------------- MODE DEMO (data di browser, hanya untuk uji coba) ---------------- */
const DK='yjk_demo_v1',HOLD=(CFG.HOLD_MENIT||120)*60000;
const SEED=[['jum1','Jumat · Sesi I','Jumat, 8 Januari 2027','10.00 WIB',1,[]],['jum2','Jumat · Sesi II (Orang Tua/Wali)','Jumat, 8 Januari 2027','14.00 WIB',0,[]],['sab1','Sabtu · Sesi I','Sabtu, 9 Januari 2027','10.00 WIB',1,[]],['sab2','Sabtu · Sesi II','Sabtu, 9 Januari 2027','14.00 WIB',1,[]],['min1','Minggu · Sesi I','Minggu, 10 Januari 2027','10.00 WIB',1,['jum1','sab1','sab2']],['min2','Minggu · Sesi II','Minggu, 10 Januari 2027','14.00 WIB',1,['jum1','sab1','sab2','min1']]];
function dget(){let s=JSON.parse(localStorage.getItem(DK)||'null');if(!s){s={sessions:SEED.map((x,i)=>({id:x[0],label:x[1],day:x[2],time:x[3],capacity:350,price:10000,is_open:!!x[4],requires_full:x[5],sort:i+1})),orders:[],tickets:[]};dset(s)}return s}
const dset=s=>localStorage.setItem(DK,JSON.stringify(s));
const dtaken=(s,id)=>s.orders.filter(o=>o.session_id===id&&(o.status==='paid'||(o.status==='pending'&&Date.now()-o.created<HOLD))).reduce((a,o)=>a+o.qty,0);
const rnd=n=>[...crypto.getRandomValues(new Uint8Array(n))].map(b=>'0123456789ABCDEFGHJKLMNPQRSTUVWXYZ'[b%34]).join('');
const demo={
 async sessions(){const s=dget();return s.sessions.map(x=>({...x,taken:dtaken(s,x.id),bookable:x.is_open&&x.requires_full.every(r=>dtaken(s,r)>=s.sessions.find(q=>q.id===r).capacity)})).sort((a,b)=>a.sort-b.sort)},
 async place(sid,name,wa,qty){const s=dget(),x=s.sessions.find(q=>q.id===sid);
  if(name.trim().length<2||wa.replace(/\D/g,'').length<9)throw Error('Nama dan nomor WhatsApp wajib diisi');
  if(qty<1||qty>6)throw Error('Jumlah tiket 1 sampai 6 per pesanan');
  const ss=await demo.sessions(),v=ss.find(q=>q.id===sid);if(!v||!v.bookable)throw Error('Sesi ini belum dibuka');
  if(v.taken+qty>x.capacity)throw Error('Sisa kursi tinggal '+(x.capacity-v.taken));
  const amt=qty*x.price;
  const o={id:rnd(12),code:'YJK-'+rnd(8),session_id:sid,name:name.trim(),wa:wa.replace(/\D/g,''),qty,amount:amt,status:'pending',created:Date.now()};
  s.orders.push(o);for(let i=0;i<qty;i++)s.tickets.push({code:'T'+rnd(10),order_id:o.id,used:null});dset(s);return{code:o.code}},
 async order(code){const s=dget(),o=s.orders.find(q=>q.code===code.trim().toUpperCase());if(!o)return null;const x=s.sessions.find(q=>q.id===o.session_id);
  return{code:o.code,name:o.name,qty:o.qty,amount:o.amount,created_at:new Date(o.created).toISOString(),status:o.status==='pending'&&Date.now()-o.created>=HOLD?'expired':o.status,session:{label:x.label,day:x.day,time:x.time},tickets:o.status==='paid'?s.tickets.filter(t=>t.order_id===o.id).map(t=>({code:t.code,used:!!t.used})):[]}},
 async adminAdd(sid,name,wa,qty){const s=dget(),x=s.sessions.find(q=>q.id===sid);if(!x)throw Error('Sesi tidak ditemukan');if(name.trim().length<2)throw Error('Nama pembeli wajib diisi');if(!(qty>=1&&qty<=50))throw Error('Jumlah tiket 1 sampai 50');
  const t=dtaken(s,sid);if(t+qty>x.capacity)throw Error('Kapasitas sesi terlampaui. Sisa kursi tinggal '+(x.capacity-t));
  const o={id:rnd(12),code:'YJK-'+rnd(8),session_id:sid,name:name.trim(),wa:wa.replace(/\D/g,'')||'-',qty,amount:qty*x.price,status:'paid',created:Date.now(),source:'offline'};s.orders.push(o);for(let i=0;i<qty;i++)s.tickets.push({code:'T'+rnd(10),order_id:o.id,used:null});dset(s);return{code:o.code}},
 async claim(code){const s=dget(),o=s.orders.find(q=>q.code===code.trim().toUpperCase());if(o&&o.status==='pending'){o.claimed=Date.now();dset(s)}},
 async login(e,p){if(p!=='demo')throw Error('Mode demo: kata sandi "demo"');sessionStorage.yjkAdmin=1},
 async isAdmin(){return !!sessionStorage.yjkAdmin},async logout(){delete sessionStorage.yjkAdmin},
 async orders(){const s=dget();return s.orders.map(o=>({...o,created_at:new Date(o.created).toISOString(),claimed_at:o.claimed?new Date(o.claimed).toISOString():null,source:o.source||'online',sess:s.sessions.find(q=>q.id===o.session_id)})).sort((a,b)=>b.created-a.created)},
 async tickets(){const s=dget();return s.tickets.map(t=>{const o=s.orders.find(q=>q.id===t.order_id);return{code:t.code,used:t.used,session_id:o.session_id,status:o.status}})},
 async confirm(id){const s=dget();s.orders.find(o=>o.id===id).status='paid';dset(s)},
 async reject(id){const s=dget();const o=s.orders.find(o=>o.id===id);if(o.status!=='paid')o.status='rejected';dset(s)},
 async patchSession(id,p){const s=dget();Object.assign(s.sessions.find(q=>q.id===id),p);dset(s)},
 async checkin(code){const s=dget(),t=s.tickets.find(q=>q.code===code.trim().toUpperCase());if(!t)return{ok:false,msg:'Tiket tidak dikenal'};
  const o=s.orders.find(q=>q.id===t.order_id),x=s.sessions.find(q=>q.id===o.session_id);
  if(o.status!=='paid')return{ok:false,msg:'Tiket belum lunas',name:o.name};
  if(t.used)return{ok:false,msg:'SUDAH DIPAKAI '+new Date(t.used).toLocaleString('id-ID'),name:o.name,session:x.label};
  t.used=Date.now();dset(s);return{ok:true,msg:'Silakan masuk',name:o.name,session:x.label+' · '+x.time}}
};
/* ---------------- MODE ASLI (Supabase) ---------------- */
const rpc=async(f,a)=>{const{data,error}=await sb.rpc(f,a);if(error)throw Error(error.message);return data};
const live={
 sessions:()=>rpc('get_sessions'),place:(sid,n,w,q)=>rpc('place_order',{p_session:sid,p_name:n,p_wa:w,p_qty:q}),order:c=>rpc('get_order',{p_code:c}),
 adminAdd:(sid,n,w,q)=>rpc('admin_add_order',{p_session:sid,p_name:n,p_wa:w,p_qty:q}),
 claim:async c=>{try{await rpc('claim_order',{p_code:c})}catch(e){}},
 async login(e,p){const{error}=await sb.auth.signInWithPassword({email:e,password:p});if(error)throw Error(error.message)},
 async isAdmin(){const{data}=await sb.auth.getSession();return !!data.session},logout:()=>sb.auth.signOut(),
 async orders(){const{data,error}=await sb.from('orders').select('*').order('created_at',{ascending:false}).limit(2000);if(error)throw Error(error.message);return data},
 async tickets(){const{data,error}=await sb.from('tickets').select('code,used_at,order_id').limit(5000);if(error)throw Error(error.message);return data},
 confirm:id=>rpc('confirm_order',{p_id:id}),reject:id=>rpc('reject_order',{p_id:id}),
 async patchSession(id,p){const{error}=await sb.from('sessions').update(p).eq('id',id);if(error)throw Error(error.message)},
 checkin:c=>rpc('checkin',{p_code:c})
};
const API=DEMO?demo:live;
