const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
class Element{
 get options(){return this.children}
 getAttribute(name){return this[name]??null}
 setAttribute(name,value){this[name]=String(value)}
 constructor(){this.children=[];this.style={};this.hidden=false;this.value='';this.textContent='';this.disabled=false;this.elements={name:{},hours:{},services:{},contact:{}}}
 get childElementCount(){return this.children.length}
 append(...nodes){this.children.push(...nodes)}
 replaceChildren(...nodes){this.children=nodes;this.textContent=''}
 scrollIntoView(){}
 querySelector(){return new Element()}
}
const elements={},storage=new Map(), get=id=>elements[id]??=new Element();
const context=vm.createContext({document:{getElementById:get,createElement:()=>new Element(),querySelectorAll:()=>[]},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},navigator:{},console,confirm:()=>true});
const exitHandlers=new Set(),storageHandlers=[];
context.window={location:{},
 addEventListener(type,fn){if(type==='storage')storageHandlers.push(fn);if(type==='beforeunload')exitHandlers.add(fn)},
 removeEventListener(type,fn){if(type==='beforeunload')exitHandlers.delete(fn)}
};
const html=fs.readFileSync('index.html','utf8');
vm.runInContext(html.match(/<script>([\s\S]*?)<\/script>/)[1],context);
let tests=0;function test(name,fn){fn();tests++;console.log('PASS '+name)}
const run=s=>vm.runInContext(s,context);const ask=q=>run('answer('+JSON.stringify(q)+')');
test('Tarifas correctas',()=>{for(const price of [15,25,50])assert(html.includes(','+price+']'));assert(!html.includes('99 €/mes'))});
test('Navegador sin WebGPU ofrece modo programado',()=>assert.match(get('aiStatus').textContent,/WebGPU no disponible/));
test('Vehículo y motor en contexto',()=>{run('resetConversation()');assert.match(ask('Seat León'),/motor/i);assert.match(ask('1.6 TDI'),/1.6 tdi/);assert.match(ask('pierde potencia'),/Seat leon 1.6 tdi/i)});
test('Respuesta a pérdida de potencia sí',()=>assert.match(ask('Sí, vuelve cuando reinicio'),/protección/));
test('Respuesta a pérdida de potencia no',()=>{ask('pierde potencia');assert.match(ask('No'),/fugas/)});
test('Arranque con clic',()=>{ask('No arranca');assert.match(ask('Solo hace clic'),/batería bajo carga/)});
test('Humo azul',()=>{ask('Sale humo');assert.match(ask('Azul'),/aceite/)});
test('Relleno vs cambio aceite',()=>{ask('Cambiar aceite');assert.match(ask('No, solo quiero echarle'),/rellenar/);assert.match(ask('Aviso amarillo'),/nivel/)});
test('Frenos inseguros prioritarios',()=>assert.match(ask('pedal de freno blando'),/No sigas conduciendo/));
test('Presión aceite prioritaria',()=>assert.match(ask('luz roja de aceite'),/apaga el motor/));
test('Cita siempre identificada como ficticia',()=>{assert.match(ask('pedir cita'),/ejemplo/);assert(!get('agendaBox').hidden);assert.match(run("createAppointment('Lunes 09:00')"),/SIMULADA/);assert.match(run("createAppointment('Lunes 09:00')"),/no está disponible/);assert.equal(run('appointments.length'),1)});
test('Cancelar devuelve el hueco',()=>{run("appointments[0].status='cancelada';renderAgenda()");assert(run("availableSlots().includes('Lunes 09:00')"))});
test('Almacenamiento de citas locales',()=>assert.equal(JSON.parse(storage.get('iconia_appointments')).length,1));
test('Consulta desconocida no inventa diagnóstico',()=>{run('resetConversation()');assert.match(ask('no sé qué decirte'),/información suficiente/)});
test('Agenda cancelada conserva historial y libera hueco',()=>{run('render()');assert.match(get('count').textContent,/0 citas simuladas pendientes/);assert.equal(get('adminBookings').children.length,1)});
test('Sin IBAN ni teléfono de cobro',()=>{assert(!/ES[0-9]{22}|\b[67]\d{8}\b/.test(html));assert.match(html,/Cobros desactivados/)});
console.log(tests+' comprobaciones superadas');
for(const [n,p] of [['Básico',15],['Profesional',25],['Premium',50]])test('Contratar '+n,()=>{run("requestPlan('"+n+"',"+p+")");const url=new URL(context.window.location.href);assert.equal(url.protocol,'mailto:');assert.equal(url.pathname,run('contactEmail'));assert(url.searchParams.get('subject').includes(n));assert(url.searchParams.get('body').includes(n+' · '+p+' €/mes'));assert.equal(get('planText').value,url.searchParams.get('body'));assert.equal(get('openMail').href,url.href);assert.equal(get('contactPlan').hidden,false);assert.equal(run('leads.length'),0)});
assert(!html.includes('contratación aún no disponible'));console.log(tests+' comprobaciones totales');

function fresh(){run('resetConversation()')}
for(const yes of ['Si','Sí','sí, por favor','vale','ok','Claro!','👍'])test('Aceptar cita con '+yes,()=>{
 fresh();ask('No arranca');ask('Hace clic');assert.match(ask(yes),/marca y modelo/);
 assert.equal(run('booking'),1);assert.match(ask('Seat León'),/horario/);assert(!get('agendaBox').hidden);
});
test('Motivo de arranque en el panel',()=>{ask('Martes 16:00');assert.match(run('appointments.at(-1).reason'),/clic/);assert.equal(run('appointments.at(-1).vehicle'),'Seat León')});
test('Con coche conocido pasa a horarios',()=>{fresh();ask('Seat León');ask('No arranca');ask('Hace clic');assert.match(ask('Sí'),/horario/);assert.match(ask('No gracias'),/no se ha creado/);assert(get('agendaBox').hidden)});
test('Rechazar oferta no abre agenda',()=>{fresh();ask('No arranca');ask('Hace clic');assert.match(ask('no'),/no se ha creado/);assert.equal(run('booking'),0)});
test('Sí de diagnóstico y sí de cita',()=>{fresh();ask('Mi coche pierde potencia');assert.match(ask('si'),/protección/);assert.equal(run('booking'),0);assert.match(ask('si'),/marca y modelo/)});
test('Riesgo cancela el flujo de cita',()=>{fresh();ask('Cambiar aceite');ask('Sí');assert.match(ask('no frena'),/No sigas/);assert.equal(run('booking'),0)});
test('Reiniciar elimina la pregunta previa',()=>{fresh();ask('Cambiar aceite');fresh();ask('sí');assert.equal(run('booking'),0)});
test('No arranca y hace clic juntos',()=>{fresh();assert.match(ask('No arranca y hace clic'),/batería bajo carga/);assert.match(ask('sí'),/marca y modelo/)});
console.log(tests+' comprobaciones finales');
test('León coloquial con precio y motivo hasta panel',()=>{fresh();const a=ask('mi leon 1.6 tdi no tira en cuestas, cuanto vale mirarlo');assert.match(a,/precio de diagnosis/);assert.match(a,/Recupera potencia/);assert.equal(run('car'),'Seat León');ask('no');ask('vale');assert(!get('agendaBox').hidden);ask('Jueves 15:30');assert.equal(run('appointments.at(-1).reason'),'potencia');assert.match(run('appointments.at(-1).vehicle'),/1.6 tdi/)});
test('Preferencia de día no reserva sin confirmación',()=>{fresh();ask('Seat León');ask('Cambiar aceite');ask('sí');const n=run('appointments.length');assert.match(ask('mañana por la tarde'),/no tiene fechas reales/);assert.match(ask('mejor el viernes'),/Viernes 12:00/);assert.equal(run('appointments.length'),n);ask('Viernes 12:00');assert.equal(run('appointments.length'),n+1);assert.equal(run('appointments.at(-1).reason'),'revision');get('agendaForm').onsubmit({preventDefault(){}});assert.equal(run('appointments.length'),n+1)});
test('Cancelar antes de indicar vehículo',()=>{fresh();ask('Pedir cita');assert.equal(run('booking'),1);assert.match(ask('ya no puedo ir'),/no se ha creado/);assert.equal(run('booking'),0);assert(get('agendaBox').hidden)});
test('Precio durante agenda conserva motivo y no reserva',()=>{fresh();ask('Seat León');ask('Cambiar aceite');ask('sí');const n=run('appointments.length');assert.match(ask('cuanto cuesta'),/precio depende/);assert.equal(run('booking'),2);assert.equal(run('appointments.length'),n);assert.equal(run('visitReason'),'revision');ask('ya no puedo ir');assert.equal(run('booking'),0)});
test('Cambiar horario sin crear otra solicitud',()=>{fresh();ask('Seat León');ask('Cambiar aceite');ask('sí');const n=run('appointments.length');assert.match(ask('otra hora'),/horario/);assert.equal(run('booking'),2);assert.equal(run('appointments.length'),n);assert.equal(run('visitReason'),'revision');ask('ya no puedo ir')});
for(const panel of ['clientBookings','adminBookings'])test('Cancelación fallida y reintento desde '+panel,()=>{
 const previous=run('appointments'),write=context.localStorage.setItem,backup=new Map(storage);
 const other=panel==='clientBookings'?'adminBookings':'clientBookings';
 const cancel=id=>get(id).children[0].children.find(b=>b.textContent==='Cancelar solicitud de ejemplo').onclick();
 try{
  run("appointments=[{slot:slots[0],status:'pendiente',vehicle:'Demo',reason:'Ejemplo'}];save('iconia_appointments',appointments);render()");
  const storedBeforeAction=new Map(storage);
  context.localStorage.setItem=()=>{throw Error('quota')};
  cancel(panel);
  assert.equal(run('appointments[0].status'),'pendiente');
  assert.equal(run('availableSlots().includes(slots[0])'),false);
  assert.deepEqual(storage,storedBeforeAction);
  run('render()');
  for(const id of [panel,other]){
   assert.match(get(id+'Summary').textContent,/Pendientes: 1 .*Canceladas: 0/);
   assert.match(get(id).children.at(-1).textContent,/No se pudo cancelar/);
  }
  context.localStorage.setItem=write;
  cancel(other);
  assert.equal(JSON.parse(storage.get('iconia_appointments'))[0].status,'cancelada');
  assert.equal(run('availableSlots().includes(slots[0])'),true);
  for(const id of [panel,other])assert.equal(get(id).children.length,1);
 }finally{
  context.localStorage.setItem=write;
  storage.clear();for(const [key,value] of backup)storage.set(key,value);
  context.previousBookings=previous;run('appointments=previousBookings;render()');delete context.previousBookings;
 }
});
for(const panel of ['clientBookings','adminBookings'])test('Aviso de propuestas coincidentes solo en '+panel,()=>{
 const before=run('appointments'),backup=new Map(storage);
 const other=panel==='clientBookings'?'adminBookings':'clientBookings';
 const row=(n,id=panel)=>get(id).children[n].children;
 const choose=(n,value,id)=>{
  const select=row(n,id).at(-4);
  select.value=value;select.onchange();
 };
 try{
  run("appointments=slots.slice(0,2).map(slot=>({slot,status:'pendiente',vehicle:'Demo',reason:'Ejemplo'}));render()");
  const time=run('slots[2]');
  choose(0,time);
  choose(1,time,other);
  assert.equal(row(0).at(-5).textContent,'');
  choose(1,time);
  for(const n of [0,1])assert.ok(row(n).at(-5).textContent.includes(time));
  assert.equal(row(1,other).at(-5).textContent,'');
  run('render()');
  for(const n of [0,1])assert.match(row(n).at(-5).textContent,/Solo una/);
  choose(1,run('slots[3]'));
  for(const n of [0,1])assert.equal(row(n).at(-5).textContent,'');
  choose(1,time);
  row(1).at(-4).focus=()=>{};
  row(1).at(-1).onclick();
  for(const n of [0,1])assert.equal(row(n).at(-5).textContent,'');
  assert.deepEqual(storage,backup);
 }finally{
  context.previousBookings=before;run('appointments=previousBookings;render()');delete context.previousBookings;
 }
});
for(const panel of ['clientBookings','adminBookings'])test('Borradores de horario independientes en '+panel,()=>{
 const previous=run('appointments'),backup=new Map(storage);
 const other=panel==='clientBookings'?'adminBookings':'clientBookings';
 const controls=(id,n)=>get(id).children[n].children.slice(-4);
 const choose=(n,dest)=>{
  const [select,move]=controls(panel,n);
  select.value=run('slots['+dest+']');select.onchange();
  return move;
 };
 try{
  run("appointments=slots.slice(0,2).map(slot=>({slot,status:'pendiente',vehicle:'Demo',reason:'Ejemplo'}));save('iconia_appointments',appointments);render()");
  choose(0,2);
  choose(1,3).onclick();
  const [select,move,notice]=controls(panel,0);
  assert.equal(select.value,run('slots[2]'));
  assert.ok(!move.disabled&&notice.textContent.includes(select.value));
  assert.ok(controls(other,0)[1].disabled);
  assert.equal(JSON.parse(storage.get('iconia_appointments'))[0].slot,run('slots[0]'));
  choose(1,2).onclick();
  assert.ok(controls(panel,0)[1].disabled);
  assert.match(controls(panel,0)[2].textContent,/ya no está libre/);
  choose(1,3).onclick();
  assert.ok(controls(panel,0)[1].disabled);
  choose(0,2);
  controls(panel,0)[0].value='';controls(panel,0)[0].onchange();
  run('render()');
  assert.ok(controls(panel,0)[1].disabled);
 }finally{
  storage.clear();for(const [key,value] of backup)storage.set(key,value);
  context.previousBookings=previous;run('appointments=previousBookings;render()');delete context.previousBookings;
 }
});
for(const panel of ['clientBookings','adminBookings'])test('Intro enfoca la primera cita visible sin modificarla en '+panel,()=>{
 const before=run('appointments'),saved=Array.from(storage);
 const search=get(panel+'Search'),filter=get(panel+'Filter'),old=[search.value,filter.value];
 try{
  search.value='';filter.value='';
  run("appointments=['pendiente','pendiente','cancelada'].map((status,i)=>({slot:slots[i],status,vehicle:i?'Demo':'Otro',reason:'Ejemplo'}));render()");
  const rows=get(panel).children,focused=[],scrolled=[];
  rows.forEach(({children},i)=>{
   children[0].focus=()=>focused.push(i);
   children[0].scrollIntoView=()=>scrolled.push(i);
  });
  const select=rows[0].children.at(-4);
  select.value=run('slots[3]');select.onchange();
  let prevented=0;
  const enter=(value,isComposing=false)=>{
   search.value=value;search.oninput();
   search.onkeydown({key:'Enter',isComposing,preventDefault:()=>prevented++});
  };
  enter('  ');enter('inexistente');enter('Demo',true);
  assert.equal(prevented,0);
  enter('Demo');
  filter.value='cancelada';filter.onchange();enter('Demo');
  assert.deepEqual(focused,[1,2]);assert.deepEqual(scrolled,focused);
  assert.equal(prevented,2);assert.equal(rows[2].children[0].tabIndex,-1);
  assert.equal(filter.value,'cancelada');assert.equal(search.value,'Demo');
  assert.equal(select.value,run('slots[3]'));assert.deepEqual(Array.from(storage),saved);
 }finally{
  [search.value,filter.value]=old;
  context.previous=before;run('appointments=previous;render()');delete context.previous;
 }
});
for(const panel of ['clientBookings','adminBookings'])test('Revisar el cambio visible antes de limpiar filtros en '+panel,()=>{
 const previous=run('appointments'),backup=new Map(storage);
 const button=get(panel+'Review'),search=get(panel+'Search'),filter=get(panel+'Filter');
 const oldSearch=search.value,oldFilter=filter.value;
 try{
  search.value='';filter.value='';
  run("appointments=slots.slice(0,2).map((slot,i)=>({slot,status:'pendiente',vehicle:'Demo'+i,reason:'Ejemplo'}));render()");
  assert.ok(html.includes('id="'+panel+'Review"'));
  assert.ok(button.hidden);
  let focused;
  for(const n of [0,1]){
   const select=get(panel).children[n].children.at(-4);
   select.focus=()=>{focused=n};
   select.value=run('slots['+(n+2)+']');select.onchange();
  }
  assert.equal(button.hidden,false);
  button.onclick();assert.equal(focused,0);
  button.onclick();assert.equal(focused,1);
  button.onclick();assert.equal(focused,0);
  assert.match(button.textContent,/2 de 2/);
  search.value='Demo1';search.oninput();button.onclick();
  assert.doesNotMatch(button.textContent,/2 de 2/);
  button.onclick();
  assert.equal(focused,1);assert.equal(search.value,'Demo1');
  filter.value='cancelada';filter.onchange();button.onclick();
  assert.equal(focused,0);assert.equal(search.value,'');assert.equal(filter.value,'');
  assert.deepEqual(storage,backup);
  for(const n of [0,1])get(panel).children[n].children.at(-1).onclick();
  assert.ok(button.hidden);
 }finally{
  search.value=oldSearch;filter.value=oldFilter;
  context.previousBookings=previous;run('appointments=previousBookings;render()');delete context.previousBookings;
 }
});
for(const panel of ['clientBookings','adminBookings'])test('Recuperar horarios ocultos sin aplicarlos en '+panel,()=>{
 const previous=run('appointments'),backup=new Map(storage);
 const other=panel==='clientBookings'?'adminBookings':'clientBookings';
 const button=get(panel+'Drafts'),search=get(panel+'Search'),filter=get(panel+'Filter');
 const oldSearch=search.value,oldFilter=filter.value;
 try{
  search.value='';filter.value='';
  run("appointments=slots.slice(0,2).map(slot=>({slot,status:'pendiente',vehicle:'Demo',reason:'Ejemplo'}));render()");
  const rows=get(panel).children;
  for(const n of [0,1]){
   const select=rows[n].children.at(-4);
   select.value=run('slots['+(n+2)+']');select.onchange();
  }
  assert.ok(button.hidden);
  search.value='09:00';search.oninput();
  assert.equal(button.hidden,false);assert.match(button.textContent,/1 cambio de hora/);
  filter.value='cancelada';filter.onchange();
  assert.match(button.textContent,/2 cambios de hora/);
  assert.ok(get(other+'Drafts').hidden);
  let focused=false;
  rows[0].children[0].focus=()=>{focused=true};
  button.onclick();
  assert.ok(focused&&button.hidden);
  assert.equal(search.value,'');assert.equal(filter.value,'');
  for(const n of [0,1]){
   assert.ok(!rows[n].hidden);
   assert.equal(rows[n].children.at(-4).value,run('slots['+(n+2)+']'));
   assert.ok(run('appointments['+n+'].slot===slots['+n+']'));
  }
  assert.deepEqual(storage,backup);
 }finally{
  search.value=oldSearch;filter.value=oldFilter;
  context.previousBookings=previous;run('appointments=previousBookings;render()');delete context.previousBookings;
 }
});
test('Administración explica el alcance de la copia y separa el borrado',()=>{
 const admin=html.split('<section id="admin"')[1].split('</section>')[0];
 assert.match(admin,/<label for="backupImport">Restaurar copia ficticia<\/label>/);
 assert.match(admin,/<input id="backupImport"[^>]*aria-describedby="backupHelp"/);
 const help=admin.match(/<p id="backupHelp">([^<]+)<\/p>/)[1];
 assert.match(help,/JSON.*200 000 bytes.*Si confirmas.*sustituirá.*citas simuladas.*oportunidades/);
 assert.ok(html.includes('file.size>200000'));
 assert.match(admin,/id="backupStatus" role="status"[\s\S]*class="backupDelete"[\s\S]*onclick="clearData\(\)"/);
});
test('El menú cuenta por separado los cambios de hora de cada agenda simulada',()=>{
 const previous=run('appointments');
 const client=get('clientDraftCount'),admin=get('adminDraftCount');
 const choose=(panel,index,slot)=>{
  const select=get(panel+'Bookings').children[index].children.at(-4);
  select.value=slot;select.onchange();
 };
 try{
  run("appointments=slots.slice(0,2).map(slot=>({slot,status:'pendiente',vehicle:'Demo',reason:'Ejemplo'}));render()");
  assert.ok(client.hidden&&admin.hidden);
  choose('client',0,run('slots[2]'));
  assert.equal(client.hidden,false);
  assert.equal(client.textContent,'1 cambio de hora sin aplicar');
  assert.ok(admin.hidden);
  choose('client',1,run('slots[3]'));
  choose('admin',0,run('slots[4]'));
  run('render()');
  assert.equal(client.textContent,'2 cambios de hora sin aplicar');
  assert.equal(admin.textContent,'1 cambio de hora sin aplicar');
  choose('admin',0,'');
  assert.ok(admin.hidden);
  assert.equal(admin.textContent,'');
  assert.equal(client.hidden,false);
 }finally{
  context.previousBookings=previous;run('appointments=previousBookings;render()');
 }
});
test('Un solo aviso al salir protege horarios de ambos paneles y ediciones de Cliente',()=>{
 const previous=run('appointments'),backup=new Map(storage),form=get('config'),field=form.elements.name;
 const initial=field.value;
 const choose=(panel,value)=>{
  const controls=get(panel).children[0].children;
  const select=controls.at(-4);
  select.value=value;select.onchange();
  return controls.at(-3);
 };
 try{
  run("appointments=[{slot:slots[0],status:'pendiente',vehicle:'Demo',reason:'Ejemplo'}];save('iconia_appointments',appointments);render()");
  const storedBeforeAction=new Map(storage);
  assert.equal(exitHandlers.size,0);
  choose('clientBookings',run('slots[1]'));
  assert.equal(exitHandlers.size,1);
  choose('adminBookings',run('slots[2]'));
  run('render()');
  field.value='Demo editada';form.oninput();
  assert.equal(get('clientConfigState').hidden,false);
  assert.equal(get('clientDraftCount').hidden,false);
  choose('clientBookings','');
  assert.equal(get('clientConfigState').hidden,false);
  assert.ok(get('clientDraftCount').hidden);
  assert.equal(exitHandlers.size,1);
  field.value='Demo editada';form.oninput();
  choose('adminBookings','');
  assert.equal(exitHandlers.size,1);
  field.value=initial;form.oninput();
  assert.equal(exitHandlers.size,0);
  const move=choose('adminBookings',run('slots[2]'));
  form.oninput();
  assert.equal(exitHandlers.size,1);
  assert.deepEqual(storage,storedBeforeAction);
  move.onclick();
  assert.equal(run('appointments[0].slot'),run('slots[2]'));
  assert.ok(get('adminDraftCount').hidden);
  assert.equal(exitHandlers.size,0);
 }finally{
  storage.clear();for(const [key,value] of backup)storage.set(key,value);
  field.value=initial;form.oninput();
  context.previousBookings=previous;run('appointments=previousBookings;render()');delete context.previousBookings;
 }
});
for(const panel of ['clientBookings','adminBookings'])test('Descartar solo el cambio de hora seleccionado en '+panel,()=>{
 const before=run('appointments'),backup=new Map(storage);
 const other=panel==='clientBookings'?'adminBookings':'clientBookings';
 const controls=id=>get(id).children[0].children.slice(-4);
 try{
  run("appointments=[{slot:slots[0],status:'pendiente',vehicle:'Demo',reason:'Ejemplo'}];render()");
  for(const id of [panel,other]){
   const [select,,,discard]=controls(id);
   assert.ok(discard.hidden);
   select.value=run('slots[1]');select.onchange();
   assert.equal(discard.hidden,false);
  }
  const [select,move,notice,discard]=controls(panel);
  let focused=false;
  select.focus=()=>{focused=true};
  assert.ok(discard['aria-label'].includes(run('slots[0]')));
  discard.onclick();
  assert.ok(focused&&move.disabled&&discard.hidden);
  assert.equal(select.value,'');
  assert.match(notice.textContent,/Cambio descartado/);
  assert.ok(get(panel.replace('Bookings','DraftCount')).hidden);
  assert.equal(controls(other)[0].value,run('slots[1]'));
  assert.ok(run("appointments[0].status==='pendiente'&&appointments[0].slot===slots[0]"));
  assert.deepEqual(storage,backup);
  run('render()');
  assert.ok(controls(panel)[3].hidden);
  assert.equal(controls(other)[0].value,run('slots[1]'));
 }finally{
  context.previousBookings=before;run('appointments=previousBookings;render()');
 }
});
for(const panel of ['clientBookings','adminBookings'])
test('Cambio explícito y reversible en '+panel,()=>{
 const before=run('appointments'),saveItem=context.localStorage.setItem;
 const controls=()=>get(panel).children[0].children;
 try{
  run("appointments=[{slot:slots[0],status:'pendiente',vehicle:'Demo',reason:'Ejemplo'}];save('iconia_appointments',appointments);render()");
  const [select,move,notice]=controls().slice(-4);
  assert.equal(select.options[0].value,'');assert(move.disabled);
  const initialLabel=move['aria-label'],originalStorage=new Map(storage);
  for(const next of [1,2]){
   select.value=run('slots['+next+']');select.onchange();assert(!move.disabled);
   const detail='de '+run('slots[0]')+' a '+select.value;
   assert.ok(notice.textContent.includes(detail));
   assert.ok(notice.textContent.includes(move.textContent));
   assert.ok(move['aria-label'].includes(detail));
   assert.ok(run('appointments[0].slot===slots[0]'));
   assert.deepEqual(storage,originalStorage);
  }
  select.value='';select.onchange();assert(move.disabled);
  assert.equal(notice.textContent,'');assert.equal(move['aria-label'],initialLabel);
  select.value=run('slots[1]');select.onchange();
  context.localStorage.setItem=()=>{throw Error('quota')};
  move.onclick();assert(run('appointments[0].slot===slots[0]'));assert.match(notice.textContent,/Se conserva/);
  context.localStorage.setItem=saveItem;
  run("appointments.push({slot:slots[1],status:'pendiente',vehicle:'Demo',reason:'Otra'})");
  move.onclick();assert(run('appointments[0].slot===slots[0]'));assert.match(get(panel+'Summary').textContent,/Revisa/);
  run("save('iconia_appointments',appointments);render()");
  const [retry,submit]=controls().slice(-4);
  retry.value=run('slots[2]');retry.onchange();submit.onclick();
  assert(run('appointments.length===2 && appointments[0].slot===slots[2] && availableSlots().includes(slots[0])'));
  assert.match(get(panel+'Summary').textContent,/Cambio simulado/);
 }finally{
  context.localStorage.setItem=saveItem;context.previous=before;
  run("appointments=previous;save('iconia_appointments',appointments);render();renderAgenda()");delete context.previous;
 }
});
for(const panel of ['clientBookings','adminBookings']){
 test('Actualizar la agenda sin repetir la operación bloqueada en '+panel,()=>{
  const key='iconia_appointments',backup=new Map(storage),before=run('appointments'),ask=context.confirm;
  const search=get(panel+'Search'),oldSearch=search.value,conflict=get(panel+'Conflict');
  try{
   assert.ok(html.includes('id="'+panel+'Refresh"'));
   search.value='Demo';
   run("appointments=[{slot:slots[0],status:'pendiente',vehicle:'Demo',reason:'Ejemplo'}];save('iconia_appointments',appointments);render()");
   const [select,move]=get(panel).children[0].children.slice(-4);
   select.value=run('slots[1]');select.onchange();
   const newer={...JSON.parse(storage.get(key))[0],slot:run('slots[2]')};
   const saved=JSON.stringify([newer]);
   storage.set(key,saved);move.onclick();
   assert.equal(conflict.hidden,false);
   const refresh=get(panel+'Refresh');
   context.confirm=()=>false;refresh.onclick();
   assert.equal(run('appointments[0].slot'),run('slots[0]'));
   context.confirm=()=>true;
   for(const invalid of ['{','[null]','null',JSON.stringify([newer,newer])]){
    storage.set(key,invalid);
    conflict.hidden=true;
    for(const handler of storageHandlers)handler({key,newValue:invalid});
    assert.equal(conflict.hidden,false);
    assert.match(get(panel+'ConflictText').textContent,/otra pestaña/);
    assert.equal(run('appointments[0].slot'),run('slots[0]'));
    assert.equal(get(panel).children[0].children.at(-4).value,run('slots[1]'));
    refresh.onclick();
    assert.equal(storage.get(key),invalid);
    assert.equal(conflict.hidden,false);
    assert.match(get(panel+'ConflictText').textContent,/Conservamos/);
    assert.equal(select.value,run('slots[1]'));
   }
   storage.set(key,saved);refresh.onclick();
   assert.equal(storage.get(key),saved);
   assert.ok(conflict.hidden);
   assert.equal(search.value,'Demo');
   for(const id of ['clientBookings','adminBookings']){
    assert.ok(get(id).children[0].children[0].textContent.includes(newer.slot));
   }
  }finally{
   search.value=oldSearch;context.confirm=ask;
   storage.clear();for(const [k,v] of backup)storage.set(k,v);
   context.previous=before;run('appointments=previous;render();renderAgenda()');delete context.previous;
  }
 });
 for(const redraw of [false,true])
 for(const action of ['cancelar','mover'])test('Otra pestaña cambia la agenda antes de '+action+' en '+panel+(redraw?' con redibujado':''),()=>{
  const before=run('appointments'),ask=context.confirm,key='iconia_appointments',saved=storage.get(key);
  try{
   run("appointments=[{id:'demo',slot:slots[0],status:'pendiente',vehicle:'Demo',reason:'Ejemplo'}];save('iconia_appointments',appointments);render()");
   const updated=JSON.stringify([{...JSON.parse(storage.get(key))[0],slot:run('slots[2]')}]);
   if(redraw){storage.set(key,updated);run('render()')}
   const controls=get(panel).children[0].children;
   if(action==='cancelar'){
    context.confirm=()=>{storage.set(key,updated);return true};
    controls.find(b=>b.textContent==='Cancelar solicitud de ejemplo').onclick();
   }else{
    const [select,move]=controls.slice(-4);
    select.value=run('slots[1]');select.onchange();
    storage.set(key,updated);move.onclick();
   }
   assert.equal(storage.get(key),updated);
   const conflict=get(panel+'Conflict'),warning=get(panel+'ConflictText');
   assert.equal(conflict.hidden,false);
   assert.match(warning.textContent,/No se aplicó/);
   assert.ok(warning.textContent.includes(action==='cancelar'?'la cancelación':'el cambio de hora'));
   assert.ok(warning.textContent.includes(run('slots[0]')));
   assert.match(get(panel+'Summary').textContent,/Pendientes: 1/);
   run("storageSyncIconia({key:'iconia_appointments'})");
   assert.equal(conflict.hidden,false);
   assert.match(warning.textContent,/No se aplicó/);
   assert.match(get(panel+'Summary').textContent,/Pendientes: 1/);
   get(panel+'Dismiss').onclick();
   assert.equal(conflict.hidden,true);
   assert.equal(storage.get(key),updated);
   for(const id of ['clientBookings','adminBookings']){
    assert.ok(get(id).children[0].children[0].textContent.includes(run('slots[2]')));
   }
  }finally{
   context.confirm=ask;
   if(saved===undefined)storage.delete(key);else storage.set(key,saved);
   context.previous=before;run('appointments=previous;render();renderAgenda()');delete context.previous;
  }
 });
}
for(const panel of ['clientBookings','adminBookings'])test('Confirmar solo propuestas distintas al mover desde '+panel,()=>{
 const before=run('appointments'),key='iconia_appointments',saved=storage.get(key),ask=context.confirm;
 const other=panel==='clientBookings'?'adminBookings':'clientBookings';
 const [original,next,alternative]=run('slots');
 const propose=(id,value)=>{
  const [select,move]=get(id).children[0].children.slice(-4);
  select.value=value;select.onchange();
  return move;
 };
 try{
  run("appointments=[{slot:slots[0],status:'pendiente',vehicle:'Demo',reason:'Ejemplo'}];save('iconia_appointments',appointments);render()");
  const initial=storage.get(key);
  const move=propose(panel,next);
  propose(other,alternative);
  let prompt='';
  context.confirm=text=>{prompt=text;return false};
  move.onclick();
  assert.match(prompt,/otro panel/);
  assert.ok(prompt.includes(original)&&prompt.includes(next)&&!prompt.includes(alternative));
  assert.equal(storage.get(key),initial);
  run('render()');
  assert.equal(get(panel).children[0].children.at(-4).value,next);
  assert.equal(get(other).children[0].children.at(-4).value,alternative);
  context.confirm=()=>true;
  get(panel).children[0].children.at(-3).onclick();
  assert.equal(JSON.parse(storage.get(key))[0].slot,next);
  context.confirm=()=>assert.fail('Propuestas idénticas');
  propose(other,original);
  propose(panel,original).onclick();
  assert.equal(JSON.parse(storage.get(key))[0].slot,original);
 }finally{
  context.confirm=ask;
  if(saved===undefined)storage.delete(key);else storage.set(key,saved);
  context.previous=before;run('appointments=previous;render()');delete context.previous;
 }
});
test('Cancelar avisa solo de los cambios sin aplicar de esa cita en ambos paneles',()=>{
 const previous=run('appointments'),ask=context.confirm,saved=Array.from(storage);
 let message='';
 try{
  context.confirm=text=>{message=text;return false};
  run("appointments=slots.slice(0,2).map(slot=>({slot,status:'pendiente',vehicle:'Demo',reason:'Ejemplo'}));render()");
  const client=get('clientBookings').children,admin=get('adminBookings').children;
  const cancel=row=>row.children.find(b=>b.textContent==='Cancelar solicitud de ejemplo').onclick();
  const propose=(row,slot)=>{
   const select=row.children.at(-4);
   select.value=slot;select.onchange();
   return select;
  };
  const first=propose(client[0],run('slots[2]'));
  cancel(admin[1]);
  assert.doesNotMatch(message,/sin aplicar/);
  cancel(admin[0]);
  assert.match(message,/1 cambio de hora sin aplicar/);
  assert.ok(!message.includes(first.value));
  const second=propose(admin[0],run('slots[3]'));
  cancel(client[0]);
  assert.match(message,/2 cambios de hora sin aplicar/);
  assert.ok(!message.includes(second.value));
  run('render()');
  assert.equal(get('clientBookings').children[0].children.at(-4).value,run('slots[2]'));
  assert.equal(get('adminBookings').children[0].children.at(-4).value,run('slots[3]'));
  assert.deepEqual(Array.from(storage),saved);
 }finally{
  context.confirm=ask;
  context.previous=previous;run('appointments=previous;render()');delete context.previous;
 }
});
test('Desistir de la cancelación conserva el hueco en ambos paneles sin escribir',()=>{
 const previous=run('appointments'),ask=context.confirm,write=context.localStorage.setItem;
 let writes=0;
 try{
  context.localStorage.setItem=()=>{writes++};
  run("appointments=slots.slice(0,2).map(slot=>({slot,status:'pendiente',vehicle:'Demo',reason:'Ejemplo'}));render()");
  for(const panel of ['clientBookings','adminBookings']){
   let prompt='';
   context.confirm=message=>{prompt=message;return false};
   const button=get(panel).children[1].children.find(b=>b.textContent==='Cancelar solicitud de ejemplo');
   const slot=run('slots[1]');
   assert.ok(button['aria-label'].includes(slot));
   button.onclick();
   assert.ok(prompt.includes(slot)&&!prompt.includes(run('slots[0]')));
   assert.match(prompt,/simulada/i);
   assert(run("appointments.every(a=>a.status==='pendiente'&&!availableSlots().includes(a.slot))"));
   assert.equal(writes,0);
  }
 }finally{
  context.confirm=ask;context.localStorage.setItem=write;
  context.previousBookings=previous;run('appointments=previousBookings;render()');delete context.previousBookings;
 }
});
for(const panel of ['clientBookings','adminBookings'])test('Orden semanal de pendientes y conservación del historial en '+panel,()=>{
 const before=run('appointments'),key='iconia_appointments',saved=storage.get(key);
 const filter=get(panel+'Filter'),oldFilter=filter.value;
 const visible=()=>get(panel).children.filter(row=>!row.hidden).map(row=>row.children[0].textContent.split(' · ')[0]);
 const slot=i=>run('slots['+i+']');
 try{
  filter.value='';
  run("appointments=[4,5,1,0,2].map((i,n)=>({slot:slots[i],status:n===0||n===4?'cancelada':'pendiente',vehicle:'Demo',reason:'Ejemplo'}));save('iconia_appointments',appointments)");
  const original=storage.get(key);
  run('render()');
  assert.deepEqual(visible(),[0,1,5,4,2].map(slot));
  filter.value='cancelada';filter.onchange();
  assert.deepEqual(visible(),[4,2].map(slot));
  assert.equal(storage.get(key),original);
  assert.equal(run('JSON.stringify(appointments)'),original);
  filter.value='pendiente';filter.onchange();
  const [select,move]=get(panel).children[0].children.slice(-4);
  select.value=slot(3);select.onchange();move.onclick();
  assert.deepEqual(visible(),[1,3,5].map(slot));
  assert.deepEqual(JSON.parse(storage.get(key)).map(a=>a.slot),[4,5,1,3,2].map(slot));
 }finally{
  filter.value=oldFilter;
  if(saved===undefined)storage.delete(key);else storage.set(key,saved);
  context.previous=before;run('appointments=previous;render();renderAgenda()');delete context.previous;
 }
});
for(const panel of ['clientBookings','adminBookings'])test('Combinar franja y disponibilidad en '+panel,()=>{
 const before=run('appointments'),saved=Array.from(storage);
 const period=get(panel+'Period'),toggle=get(panel+'FreeOnly'),status=get(panel+'WeekStatus');
 const other=panel==='clientBookings'?'adminBookings':'clientBookings';
 const visible=id=>get(id+'Week').children.filter(row=>!row.hidden).map(row=>row.children[0].textContent);
 const search=get(panel+'Search'),old=search.value;
 try{
  assert.ok(html.includes('id="'+panel+'Period" aria-controls="'+panel+'Week"'));
  search.value='Demo';
  run("appointments=[slots[2],slots[4]].map(slot=>({slot,status:'pendiente',vehicle:'Demo',reason:'Ejemplo'}));render()");
  const select=get(panel).children[0].children.at(-4);
  select.value=run('slots[0]');select.onchange();
  period.value='morning';period.onchange();
  assert.deepEqual(visible(panel),['Lunes 09:00','Lunes 11:30','Miércoles 10:00','Viernes 12:00']);
  assert.match(status.textContent,/4 de 4/);
  period.value='afternoon';period.onchange();
  assert.deepEqual(visible(panel),['Martes 16:00','Jueves 15:30']);
  toggle.checked=true;toggle.onchange();
  assert.deepEqual(visible(panel),[]);
  assert.match(status.textContent,/0 de 2.*otra franja/);
  assert.equal(visible(other).length,6);
  assert.equal(select.value,run('slots[0]'));
  assert.equal(search.value,'Demo');
  run("appointments[1].status='cancelada';render()");
  assert.deepEqual(visible(panel),['Jueves 15:30']);
  assert.match(status.textContent,/1 de 2/);
  period.value='';period.onchange();
  assert.equal(visible(panel).length,5);
  assert.deepEqual(Array.from(storage),saved);
 }finally{
  toggle.checked=false;period.value='';search.value=old;
  context.previous=before;run('appointments=previous;render()');delete context.previous;
 }
});
for(const panel of ['clientBookings','adminBookings'])test('Ofrecer solo franjas con huecos en '+panel,()=>{
 const before=run('appointments'),saved=Array.from(storage);
 const period=get(panel+'Period'),toggle=get(panel+'FreeOnly'),alternative=get(panel+'Alternative');
 const other=panel==='clientBookings'?'adminBookings':'clientBookings';
 const oldFocus=period.focus;
 let focused=false;
 try{
  assert.ok(html.includes('id="'+panel+'Alternative" aria-controls="'+panel+'Week" hidden'));
  period.focus=()=>{focused=true};
  period.value='morning';
  run("appointments=slots.map(slot=>({slot,status:'pendiente',vehicle:'Demo',reason:'Ejemplo'}));render()");
  toggle.checked=true;toggle.onchange();
  assert.ok(alternative.hidden);
  assert.match(get(panel+'WeekStatus').textContent,/Semana simulada completa/);
  assert.doesNotMatch(get(panel+'WeekStatus').textContent,/otra franja/);
  run("appointments[2].status='cancelada';render()");
  assert.equal(alternative.hidden,false);
  assert.equal(alternative.textContent,'Ver 1 hueco libre por la tarde');
  alternative.onclick();
  assert.ok(focused&&toggle.checked&&alternative.hidden);
  assert.equal(period.value,'afternoon');
  assert.equal(get(other+'Period').value,'');
  assert.deepEqual(get(panel+'Week').children.filter(row=>!row.hidden).map(row=>row.children[0].textContent),['Martes 16:00']);
  run("appointments[2].status='pendiente';appointments[0].status=appointments[1].status='cancelada';render()");
  assert.equal(alternative.textContent,'Ver 2 huecos libres por la mañana');
  toggle.checked=false;toggle.onchange();
  assert.ok(alternative.hidden);
  toggle.checked=true;toggle.onchange();alternative.onclick();
  assert.equal(period.value,'morning');
  assert.deepEqual(Array.from(storage),saved);
 }finally{
  period.focus=oldFocus;toggle.checked=false;period.value='';
  context.previous=before;run('appointments=previous;render()');delete context.previous;
 }
});
test('Ocupación diaria simulada en Administración sin contar cancelaciones ni borradores',()=>{
 const before=run('appointments'),saved=Array.from(storage);
 const list=get('adminDailyOccupancy'),search=get('adminBookingsSearch'),old=search.value;
 const info=i=>list.children[i].children[1].textContent;
 try{
  search.value='Sin coincidencias';
  run("appointments=['pendiente','cancelada','pendiente'].map((status,i)=>({slot:slots[i],status,vehicle:'Demo',reason:'Ejemplo'}));render()");
  assert.equal(list.children.length,5);
  assert.deepEqual(list.children.map(row=>row.children[0].textContent),['Lunes','Martes','Miércoles','Jueves','Viernes']);
  assert.match(info(0),/1 de 2.*11:30/);
  assert.match(info(1),/1 de 1.*Día completo/);
  assert.match(info(2),/0 de 1.*10:00/);
  const select=get('adminBookings').children[0].children.at(-4);
  select.value=run('slots[1]');select.onchange();run('render()');
  assert.match(info(0),/1 de 2.*11:30/);
  run("appointments[0].status='cancelada';render()");
  assert.match(info(0),/0 de 2.*09:00/);
  run("appointments=slots.map(slot=>({slot,status:'pendiente',vehicle:'Demo',reason:'Ejemplo'}));render()");
  assert.ok(list.children.every((_,i)=>info(i).includes('Día completo')));
  assert.equal(search.value,'Sin coincidencias');
  assert.deepEqual(Array.from(storage),saved);
 }finally{
  search.value=old;
  context.previous=before;run('appointments=previous;render()');delete context.previous;
 }
});
for(const panel of ['clientBookings','adminBookings'])test('Consultar solo huecos simulados en '+panel,()=>{
 const before=run('appointments'),saved=Array.from(storage),toggle=get(panel+'FreeOnly');
 const search=get(panel+'Search'),filter=get(panel+'Filter'),old=[search.value,filter.value];
 const other=panel==='clientBookings'?'adminBookings':'clientBookings';
 const visible=id=>get(id+'Week').children.filter(row=>!row.hidden);
 try{
  assert.ok(html.includes('id="'+panel+'FreeOnly" aria-controls="'+panel+'Week"'));
  search.value='Demo';filter.value='pendiente';
  run("appointments=[{slot:slots[0],status:'pendiente',vehicle:'Demo',reason:'Ejemplo'}];render()");
  const select=get(panel).children[0].children.at(-4);
  select.value=run('slots[1]');select.onchange();
  toggle.checked=true;toggle.onchange();
  assert.equal(visible(panel).length,5);
  assert.ok(visible(panel).every(row=>row.children[1].textContent==='Libre'));
  assert.equal(visible(other).length,6);
  assert.equal(select.value,run('slots[1]'));
  assert.match(get(panel+'WeekStatus').textContent,/5 de 6/);
  run("appointments=slots.map(slot=>({slot,status:'pendiente',vehicle:'Demo',reason:'Ejemplo'}));render()");
  assert.equal(visible(panel).length,0);
  assert.match(get(panel+'WeekStatus').textContent,/Semana simulada completa/);
  run("appointments[2].status='cancelada';render()");
  assert.deepEqual(visible(panel).map(row=>row.children[0].textContent),[run('slots[2]')]);
  toggle.checked=false;toggle.onchange();
  assert.equal(visible(panel).length,6);assert.equal(get(panel+'WeekStatus').textContent,'');
  assert.equal(search.value,'Demo');assert.equal(filter.value,'pendiente');
  assert.deepEqual(Array.from(storage),saved);
 }finally{
  toggle.checked=false;[search.value,filter.value]=old;
  context.priorBookings=before;run('appointments=priorBookings;render()');delete context.priorBookings;
 }
});
test('Semana simulada en ambos paneles independiente de filtros y sin detalles de la cita',()=>{
 const panels=['clientBookings','adminBookings'],before=run('appointments');
 const filters=panels.map(id=>get(id+'Filter').value);
 function check(busy){
  for(const id of panels){
   const rows=get(id+'Week').children;
   assert.equal(rows.length,6);
   rows.forEach((row,i)=>assert.deepEqual(row.children.map(child=>child.textContent),
    [run('slots['+i+']'),...(busy.includes(i)?['Ocupado','Ver cita']:['Libre'])]));
  }
 }
 try{
  for(const id of panels){
   assert.equal(html.split('id="'+id+'Week"').length,2);
   get(id+'Filter').value='cancelada';
  }
  run('appointments=[];render()');check([]);
  run("appointments=slots.map(slot=>({slot,status:'pendiente',vehicle:'Demo',reason:'Ejemplo'}));render()");
  check([0,1,2,3,4,5]);
  run("appointments[0].status='cancelada';render()");check([1,2,3,4,5]);
  run("appointments[4].slot=slots[0];render()");check([0,1,2,3,5]);
 }finally{
  panels.forEach((id,i)=>get(id+'Filter').value=filters[i]);
  context.previous=before;run('appointments=previous;render()');delete context.previous;
 }
});
for(const panel of ['clientBookings','adminBookings'])test('Quitar la búsqueda conserva estado y borrador en '+panel,()=>{
 const before=run('appointments'),saved=Array.from(storage);
 const search=get(panel+'Search'),filter=get(panel+'Filter'),clear=get(panel+'ClearSearch');
 const other=get((panel==='clientBookings'?'adminBookings':'clientBookings')+'Search');
 const original=[search.value,filter.value,other.value,search.focus];
 try{
  assert.ok(html.includes('id="'+panel+'ClearSearch" aria-controls="'+panel+'" hidden'));
  search.value='';filter.value='pendiente';other.value='ejemplo';
  run("appointments=['pendiente','cancelada'].map((status,i)=>({slot:slots[i],status,vehicle:'Demo',reason:'Ejemplo'}));render()");
  const [first,second]=get(panel).children,select=first.children.at(-4);
  select.value=run('slots[2]');select.onchange();
  let focus=0,prevented=0;
  search.focus=()=>focus++;
  const query=value=>{search.value=value;search.oninput()};
  query('demo');assert.ok(clear.hidden);
  query('inexistente');assert.equal(clear.hidden,false);assert.ok(first.hidden);
  clear.onclick();
  assert.equal(focus,1);assert.equal(search.value,'');assert.ok(clear.hidden);
  assert.equal(first.hidden,false);assert.ok(second.hidden);
  query('inexistente');
  const event={key:'Escape',preventDefault:()=>prevented++};
  search.onkeydown({...event,isComposing:true});search.onkeydown({...event,key:'Enter'});
  assert.equal(search.value,'inexistente');
  search.onkeydown(event);search.onkeydown(event);
  assert.equal(prevented,1);assert.equal(search.value,'');assert.ok(clear.hidden);
  assert.equal(filter.value,'pendiente');assert.equal(other.value,'ejemplo');
  assert.equal(select.value,run('slots[2]'));assert.deepEqual(Array.from(storage),saved);
 }finally{
  [search.value,filter.value,other.value,search.focus]=original;
  context.priorBookings=before;run('appointments=priorBookings;render()');delete context.priorBookings;
 }
});
for(const panel of ['clientBookings','adminBookings'])test('Buscar citas sin tildes y combinar estado en '+panel,()=>{
 const before=run('appointments'),filter=get(panel+'Filter'),old=filter.value,search=get(panel+'Search');
 const other=panel==='clientBookings'?'adminBookings':'clientBookings';
 const visible=id=>get(id).children.filter(row=>!row.hidden).length;
 const query=value=>{search.value=value;search.oninput()};
 const saved=Array.from(storage);
 try{
  assert(html.includes('id="'+panel+'Search" aria-controls="'+panel+'"'));
  filter.value='';
  run("appointments=['pendiente','cancelada'].map((status,i)=>({slot:slots[3+i],status,vehicle:'León Demo',reason:i?'Aceite':'Revisión'}));render()");
  const summary=get(panel+'Summary').textContent;
  query('  LEON   miercoles  ');assert.equal(visible(panel),1);
  assert.equal(visible(other),2);
  query('10:00 revision');assert.equal(visible(panel),1);
  filter.value='cancelada';filter.onchange();
  const results=get(panel+'Results');
  assert.equal(visible(panel),0);assert.match(results.textContent,/1 coincidencia en «Pendientes»/);
  assert.equal(filter.value,'cancelada');assert.equal(search.value,'10:00 revision');
  const reveal=get(panel+'Reveal');
  assert.equal(reveal.hidden,false);assert.match(reveal.textContent,/Pendientes/);
  let focused=false;
  results.focus=()=>{focused=true};
  try{reveal.onclick()}finally{delete results.focus}
  assert.ok(focused);assert.equal(reveal.hidden,true);
  assert.equal(filter.value,'pendiente');assert.equal(search.value,'10:00 revision');
  assert.equal(visible(panel),1);assert.equal(visible(other),2);
  query('sinresultado');assert.equal(reveal.hidden,true);assert.match(results.textContent,/Sin coincidencias/);
  assert.doesNotMatch(results.textContent,/«Pendientes»/);
  filter.value='pendiente';filter.onchange();query('aceite');
  assert.match(results.textContent,/1 coincidencia en «Canceladas»/);
  assert.match(reveal.textContent,/Canceladas/);reveal.onclick();
  assert.equal(filter.value,'cancelada');assert.equal(search.value,'aceite');
  assert.equal(visible(panel),1);assert.equal(reveal.hidden,true);
  for(const [state,hidden] of [['cancelada','Pendientes'],['pendiente','Canceladas']]){
   filter.value=state;filter.onchange();query('leon');
   assert.equal(visible(panel),1);assert.equal(reveal.hidden,false);
   assert.ok(results.textContent.includes('1 coincidencia en «'+hidden+'»'));
   assert.match(reveal.textContent,/Ver las 2 coincidencias/);
   reveal.onclick();
   assert.equal(filter.value,'');assert.equal(search.value,'leon');
   assert.equal(visible(panel),2);assert.equal(reveal.hidden,true);
   assert.doesNotMatch(results.textContent,/«Pendientes»|«Canceladas»/);
   assert.equal(visible(other),2);assert.deepEqual(Array.from(storage),saved);
  }
  filter.value='cancelada';filter.onchange();query('10:00 revision');
  const reset=get(panel+'Reset'),otherSearch=get(other+'Search');
  assert(html.includes('id="'+panel+'Reset" aria-controls="'+panel+'"'));
  assert.equal(reset.disabled,false);
  otherSearch.value='aceite';otherSearch.oninput();
  reset.onclick();
  assert.equal(search.value,'');assert.equal(filter.value,'');
  assert.equal(visible(panel),2);assert.equal(reset.disabled,true);
  assert.equal(get(panel+'Results').textContent,'');
  assert.equal(otherSearch.value,'aceite');assert.equal(visible(other),1);
  otherSearch.value='';otherSearch.oninput();
  filter.value='cancelada';filter.onchange();assert.equal(reset.disabled,false);
  query('aceite');assert.equal(visible(panel),1);
  assert.match(get(panel+'Results').textContent,/1 de 2/);
  run('render()');assert.equal(visible(panel),1);
  assert.equal(get(panel+'Summary').textContent,summary);
  query('');filter.value='';filter.onchange();assert.equal(visible(panel),2);
  assert.deepEqual(Array.from(storage),saved);
 }finally{
  search.value='';filter.value=old;
  context.previous=before;run('appointments=previous;render()');delete context.previous;
 }
});
for(const panel of ['clientBookings','adminBookings'])test('Regresar al horario semanal sin perder la propuesta en '+panel,()=>{
 const before=run('appointments'),saved=Array.from(storage);
 const period=get(panel+'Period'),search=get(panel+'Search'),filter=get(panel+'Filter');
 const old=[period.value,search.value,filter.value];
 try{
  period.value='morning';search.value='Demo';filter.value='pendiente';
  run("appointments=slots.slice(0,2).map(slot=>({slot,status:'pendiente',vehicle:'Demo',reason:'Ejemplo'}));render()");
  const rows=get(panel).children,week=get(panel+'Week');
  const links=week.children.slice(0,2).map(item=>item.children[2]);
  const back=rows.map(row=>row.children.find(b=>b.textContent==='Volver a la semana'));
  assert.ok(back.every(b=>b&&b.hidden));
  let focused=false,centered=false;
  rows.forEach(row=>row.children[0].focus=()=>{});
  links[1].focus=()=>{focused=true};
  links[1].scrollIntoView=opts=>{centered=opts.block==='center'};
  links[0].onclick();assert.equal(back[0].hidden,false);
  links[1].onclick();assert.ok(back[0].hidden&&!back[1].hidden);
  const select=rows[1].children.at(-4);
  select.value=run('slots[2]');select.onchange();
  back[1].onclick();
  assert.ok(focused&&centered&&back[1].hidden);
  assert.equal(select.value,run('slots[2]'));
  assert.deepEqual([period.value,search.value,filter.value],['morning','Demo','pendiente']);
  links[1].onclick();period.value='afternoon';period.onchange();
  assert.ok(back[1].hidden);
  assert.deepEqual(Array.from(storage),saved);
 }finally{
  [period.value,search.value,filter.value]=old;
  context.previous=before;run('appointments=previous;render()');delete context.previous;
 }
});
for(const panel of ['clientBookings','adminBookings'])test('Ver cita localiza la pendiente del mismo horario en '+panel,()=>{
 const before=run('appointments'),filter=get(panel+'Filter'),search=get(panel+'Search');
 const state=filter.value,query=search.value,saved=Array.from(storage);
 try{
  filter.value='cancelada';search.value='Demo';
  run("appointments=['cancelada','pendiente','pendiente'].map((status,i)=>({slot:slots[i===2?0:3],status,vehicle:'Demo',reason:'Ejemplo'}));render()");
  const rows=get(panel).children,link=get(panel+'Week').children[3].children[2];
  assert.ok(link['aria-label'].includes(run('slots[3]')));
  let focused=false;
  rows[1].children[0].focus=()=>{focused=true};
  assert.ok(rows[1].hidden);
  link.onclick();
  assert.ok(focused);assert.equal(rows[1].hidden,false);
  assert.equal(filter.value,'');assert.equal(search.value,'Demo');
  for(const status of ['pendiente','cancelada']){
   filter.value=status;search.value='inexistente';search.oninput();
   assert.ok(rows[1].hidden);
   link.onclick();
   assert.equal(rows[1].hidden,false);
   assert.equal(filter.value,status==='pendiente'?'pendiente':'');
   assert.equal(search.value,'');
   assert.equal(get(panel+'Reset').disabled,status==='cancelada');
  }
  filter.value='pendiente';search.value='Demo';search.oninput();
  link.onclick();
  assert.equal(filter.value,'pendiente');assert.equal(search.value,'Demo');
  assert.deepEqual(Array.from(storage),saved);
 }finally{
  filter.value=state;search.value=query;
  context.previous=before;run('appointments=previous;render()');delete context.previous;
 }
});
for(const panel of ['clientBookings','adminBookings'])test('La cita sigue visible al moverla desde una búsqueda en '+panel,()=>{
 const before=run('appointments'),saved=storage.get('iconia_appointments');
 const filter=get(panel+'Filter'),search=get(panel+'Search'),other=get(panel==='clientBookings'?'adminBookingsSearch':'clientBookingsSearch');
 const values=[filter.value,search.value,other.value];
 const moveTo=i=>{
  const row=get(panel).children.find(r=>!r.hidden);
  const [select,move]=row.children.slice(-4);
  select.value=run('slots['+i+']');select.onchange();move.onclick();
 };
 try{
  filter.value='pendiente';search.value='lunes';other.value='lunes';
  run("appointments=[{slot:slots[0],status:'pendiente',vehicle:'Demo',reason:'Ejemplo'}];save('iconia_appointments',appointments);render()");
  moveTo(2);
  assert.equal(get(panel).children[0].hidden,false);
  assert.equal(search.value,'');assert.equal(filter.value,'pendiente');
  assert.equal(other.value,'lunes');
  assert.match(get(panel+'Summary').textContent,/limpiado la búsqueda/);
  search.value='Demo';search.oninput();moveTo(3);
  assert.equal(search.value,'Demo');
  assert.equal(get(panel).children[0].hidden,false);
  assert.equal(JSON.parse(storage.get('iconia_appointments'))[0].slot,run('slots[3]'));
 }finally{
  [filter.value,search.value,other.value]=values;
  if(saved===undefined)storage.delete('iconia_appointments');else storage.set('iconia_appointments',saved);
  context.previous=before;run('appointments=previous;render();renderAgenda()');delete context.previous;
 }
});
for(const panel of ['clientBookings','adminBookings']){
 test(panel+' confirma la cancelación simulada y enfoca el resumen sin quitar filtros',()=>{
  const previous=run('appointments'),saved=new Map(storage);
  const filter=get(panel+'Filter'),search=get(panel+'Search'),summary=get(panel+'Summary');
  const before=[filter.value,search.value,summary.focus];
  try{
   let focused=false;
   summary.focus=()=>{focused=true};
   filter.value='pendiente';search.value='Demo';
   run("appointments=[{slot:slots[0],status:'pendiente',vehicle:'Demo',reason:'Ejemplo'}];save('iconia_appointments',appointments);render()");
   const row=get(panel).children[0];
   assert.equal(row.hidden,false);
   row.children.find(b=>b.textContent==='Cancelar solicitud de ejemplo').onclick();
   assert.ok(summary.textContent.includes('Cita simulada cancelada · '+run('slots[0]')));
   assert.match(summary.textContent,/«Canceladas»/);
   assert.ok(focused);assert.equal(summary.tabIndex,-1);
   assert.equal(filter.value,'pendiente');assert.equal(search.value,'Demo');
   assert.equal(get(panel).children[0].hidden,true);
   filter.value='cancelada';filter.onchange();
   assert.equal(get(panel).children[0].hidden,false);
  }finally{
   [filter.value,search.value,summary.focus]=before;
   storage.clear();for(const [key,value] of saved)storage.set(key,value);
   context.previous=previous;run('appointments=previous;render();renderAgenda()');delete context.previous;
  }
 });
}
for(const panel of ['client','admin']){
 test('Acceso a la agenda de '+panel+' conserva filtros, borrador y ruta',()=>{
  const section=html.split('<section id="'+panel+'"')[1].split('</section>')[0];
  const shortcut=section.indexOf('id="'+panel+'AgendaShortcut"');
  assert.ok(shortcut>0 && shortcut<section.indexOf('<form'));
  assert.ok(section.includes('id="'+panel+'AgendaTitle" tabindex="-1"'));
  const title=get(panel+'AgendaTitle'),filter=get(panel+'BookingsFilter'),search=get(panel+'BookingsSearch');
  const field=get('config').elements.name,hash=context.window.location.hash;
  const before=[title.focus,title.scrollIntoView,filter.value,search.value,field.value];
  const events=[];
  try{
   filter.value='pendiente';search.value='lunes';field.value='Borrador ficticio';
   title.focus=options=>events.push(options.preventScroll);
   title.scrollIntoView=options=>events.push(options.block);
   get(panel+'AgendaShortcut').onclick();
   assert.deepEqual(events,[true,'start']);
   assert.equal(context.window.location.hash,hash);
   assert.equal(filter.value,'pendiente');assert.equal(search.value,'lunes');
   assert.equal(field.value,'Borrador ficticio');
  }finally{
   [title.focus,title.scrollIntoView,filter.value,search.value,field.value]=before;
  }
 });
}
test('La búsqueda cuenta solo las citas coincidentes ocultas por estado',()=>{
 const previous=run('appointments'),filter=get('clientBookingsFilter'),search=get('clientBookingsSearch');
 const before=[filter.value,search.value];
 try{
  filter.value='pendiente';search.value='aceite';
  run("appointments=['Aceite','Frenos','Aceite'].map((reason,i)=>({slot:slots[i],status:'cancelada',vehicle:'Demo',reason}));render()");
  assert.match(get('clientBookingsResults').textContent,/2 coincidencias en «Canceladas»/);
  get('clientBookingsReveal').onclick();
  assert.equal(get('clientBookings').children.filter(row=>!row.hidden).length,2);
 }finally{
  [filter.value,search.value]=before;
  context.previous=previous;run('appointments=previous;render()');delete context.previous;
 }
});
for(const panel of ['clientBookings','adminBookings']){
 test('Búsqueda por hora compacta y términos literales en '+panel,()=>{
  const previous=run('appointments'),filter=get(panel+'Filter'),search=get(panel+'Search');
  const before=[filter.value,search.value],saved=new Map(storage);
  const query=value=>{
   search.value=value;search.oninput();
   return get(panel).children.filter(row=>!row.hidden).map(row=>row.children[0].textContent);
  };
  try{
   filter.value='';
   run("appointments=slots.slice(0,3).map((slot,i)=>({slot,status:i===2?'cancelada':'pendiente',vehicle:i===2?'Demo 1200':'Demo',reason:'Revisión'}));render()");
   for(const term of ['9h','09H','lunes 9h revisión','900','0900','9.00','9H00','09:00','lunes 0900 revision']){
    assert.deepEqual(query(term),['Lunes 09:00 · SIMULADA']);
   }
   assert.deepEqual(query('1130'),['Lunes 11:30 · SIMULADA']);
   for(const term of ['11h','1h','6h','130','1:30','lunes 1:30','6:00']){
    assert.deepEqual(query(term),[]);
    assert.equal(get(panel+'Reveal').hidden,true);
   }
   assert.deepEqual(query('lun 11:30'),['Lunes 11:30 · SIMULADA']);
   assert.deepEqual(query('9:00'),['Lunes 09:00 · SIMULADA']);
   assert.deepEqual(query('1200'),['Martes 16:00 · SIMULADA']);
   filter.value='pendiente';filter.onchange();
   assert.deepEqual(query('6:00'),[]);
   assert.equal(get(panel+'Reveal').hidden,true);
   assert.deepEqual(query('16h'),[]);
   assert.equal(get(panel+'Reveal').hidden,false);
   assert.deepEqual(query('1600'),[]);
   get(panel+'Reveal').onclick();
   assert.equal(search.value,'1600');assert.equal(filter.value,'cancelada');
   assert.deepEqual(query('1600'),['Martes 16:00 · SIMULADA']);
   assert.deepEqual(storage,saved);
  }finally{
   [filter.value,search.value]=before;
   context.previous=previous;run('appointments=previous;render()');delete context.previous;
  }
 });
}
for(const panel of ['client','admin']){
 test('La agenda vacía abre la demo sin enviar solicitudes en '+panel,()=>{
  const previous=run('appointments'),section=run('activeSection'),saved=new Map(storage);
  const target=panel+'Bookings',button=get(target+'Start'),search=get(target+'Search');
  const field=get('question'),before=[field.value,search.value];
  try{
   assert.ok(html.includes('id="'+target+'Start" aria-controls="demo" hidden'));
   run("appointments=[];show('demo')");
   field.value='Consulta ficticia sin enviar';
   const messages=get('messages').children.slice(),step=run('booking');
   run("show('"+panel+"')");
   assert.equal(button.hidden,false);
   assert.match(get(target+'Results').textContent,/Pedir cita/);
   button.onclick();
   assert.equal(run('activeSection'),'demo');
   assert.equal(field.value,'Consulta ficticia sin enviar');
   assert.deepEqual(get('messages').children,messages);
   assert.equal(run('booking'),step);
   assert.equal(run('appointments.length'),0);
   assert.deepEqual(storage,saved);
   search.value='sin coincidencias';
   run("appointments=[{slot:slots[0],status:'cancelada',vehicle:'Demo',reason:'Ejemplo'}];render()");
   assert.equal(button.hidden,true);
   assert.doesNotMatch(get(target+'Results').textContent,/Pedir cita/);
  }finally{
   [field.value,search.value]=before;
   context.previous=previous;context.oldSection=section;
   run('appointments=previous;show(oldSection);render();renderAgenda()');
   delete context.previous;delete context.oldSection;
  }
 });
}
for(const panel of ['clientBookings','adminBookings']){
 test('Ofrecer otra simulación solo al consultar Pendientes sin citas activas en '+panel,()=>{
  const previous=run('appointments'),saved=new Map(storage);
  const search=get(panel+'Search'),filter=get(panel+'Filter'),start=get(panel+'Start');
  const before=[search.value,filter.value];
  try{
   search.value='';filter.value='pendiente';
   run("appointments=[{slot:slots[0],status:'cancelada',vehicle:'Demo',reason:'Ejemplo'}];render()");
   assert.equal(start.hidden,false);
   assert.match(get(panel+'Results').textContent,/Todas las citas.*Pedir cita/);
   for(const term of ['Demo','sinresultado']){
    search.value=term;search.oninput();assert.equal(start.hidden,true);
   }
   search.value='';search.oninput();assert.equal(start.hidden,false);
   filter.value='cancelada';filter.onchange();assert.equal(start.hidden,true);
   assert.equal(get(panel).children[0].hidden,false);
   get(panel+'Reset').onclick();assert.equal(start.hidden,true);
   filter.value='pendiente';
   run("appointments.push({slot:slots[1],status:'pendiente',vehicle:'Demo',reason:'Ejemplo'});render()");
   assert.equal(start.hidden,true);
   assert.deepEqual(storage,saved);
  }finally{
   [search.value,filter.value]=before;
   context.previous=previous;run('appointments=previous;render()');delete context.previous;
  }
 });
}
test('Filtros independientes de agenda conservan historial y totales',()=>{
 const previous=run('appointments');
 const client=get('clientBookingsFilter'),admin=get('adminBookingsFilter');
 const visible=id=>get(id).children.filter(row=>!row.hidden);
 try{
  for(const id of ['clientBookings','adminBookings']){
   assert(html.includes('id="'+id+'Filter" aria-controls="'+id+'"'));
  }
  run("appointments=['pendiente','cancelada'].map((status,i)=>({slot:slots[i],status,vehicle:'Demo',reason:'Ejemplo'}));save('iconia_appointments',appointments);render()");
  client.value='pendiente';client.onchange();
  assert.equal(visible('clientBookings').length,1);
  assert.equal(visible('adminBookings').length,2);
  admin.value='cancelada';admin.onchange();
  assert.match(visible('adminBookings')[0].children[1].textContent,/Cancelada/);
  assert.match(get('clientBookingsSummary').textContent,/Pendientes: 1 .*Canceladas: 1/);
  visible('clientBookings')[0].children.find(b=>b.textContent==='Cancelar solicitud de ejemplo').onclick();
  assert.equal(visible('clientBookings').length,0);
  assert.match(get('clientBookingsResults').textContent,/No hay citas pendientes/);
  assert.equal(get('clientBookingsStart').hidden,false);
  assert.equal(visible('adminBookings').length,2);
  client.value='';client.onchange();
  assert.equal(visible('clientBookings').length,2);
  assert.equal(get('clientBookingsResults').textContent,'');
  assert(run('appointments.length===2 && availableSlots().length===slots.length'));
 }finally{
  client.value=admin.value='';context.previous=previous;
  run("appointments=previous;save('iconia_appointments',appointments);render();renderAgenda()");delete context.previous;
 }
});
test('Abrir las citas simuladas desde el taller conserva el chat y muestra la nueva solicitud',()=>{
 const previous=run('appointments'),saved=storage.get('iconia_appointments'),section=run('activeSection');
 const link=get('viewDemoBookings'),filter=get('clientBookingsFilter'),search=get('clientBookingsSearch');
 const state=filter.value,query=search.value;
 try{
  run("appointments=[];save('iconia_appointments',appointments);show('demo');offerAgenda()");
  assert.equal(link.hidden,true);
  filter.value='cancelada';search.value='sin coincidencias';
  get('slot').value=run('slots[0]');get('slot').onchange();
  get('agendaForm').onsubmit({preventDefault(){}});
  assert.equal(link.hidden,false);
  const last=get('messages').children.at(-1),snapshot=Array.from(storage);
  assert.match(last.textContent,/SIMULADA/);
  link.onclick();
  assert.equal(context.window.location.hash,'#/client');
  assert.equal(filter.value,'');assert.equal(search.value,'');
  const rows=get('clientBookings').children;
  assert.equal(rows.length,1);assert.equal(rows[0].hidden,false);
  assert.ok(rows[0].children[0].textContent.includes(run('slots[0]')));
  run("show('demo')");
  assert.equal(get('messages').children.at(-1),last);
  assert.deepEqual(Array.from(storage),snapshot);
 }finally{
  filter.value=state;search.value=query;
  if(saved===undefined)storage.delete('iconia_appointments');else storage.set('iconia_appointments',saved);
  context.previous=previous;context.oldSection=section;
  run('appointments=previous;show(oldSection);render();renderAgenda()');delete context.previous;delete context.oldSection;
 }
});
test('La agenda nunca sustituye un hueco ocupado por otro al actualizar',()=>{
 const previous=run('appointments'),select=get('slot'),button=get('bookBtn');
 const submit=()=>get('agendaForm').onsubmit({preventDefault(){}});
 try{
  fresh();run("appointments=[];save('iconia_appointments',appointments);offerAgenda()");
  assert.equal(select.options[0].value,'');assert(button.disabled);
  submit();assert.equal(run('appointments.length'),0);
  select.value=run('slots[2]');select.onchange();assert(!button.disabled);
  storage.set('iconia_appointments',JSON.stringify([{slot:select.value,status:'pendiente',vehicle:'Demo',reason:'Ejemplo'}]));
  submit();
  assert.equal(run('appointments.length'),1);assert.equal(select.value,'');assert(button.disabled);
  assert.match(get('agendaStatus').textContent,/ya no está libre/);
  select.value=run('slots[3]');select.onchange();assert.equal(get('agendaStatus').textContent,'');
  run("storageSyncIconia({key:'iconia_appointments'})");
  assert(button.disabled);assert.equal(select.value,'');assert.match(get('agendaStatus').textContent,/Vuelve a elegir/);
  select.value=run('slots[3]');select.onchange();submit();
  assert(run('appointments.length===2 && appointments[1].slot===slots[3]'));
  run("appointments=slots.map(slot=>({slot,status:'pendiente'}));renderAgenda()");
  assert(select.disabled&&button.disabled);assert.match(get('agendaStatus').textContent,/No quedan/);
  assert.equal(get('reviewWorkshopHours').hidden,true);
  assert.doesNotMatch(get('agendaStatus').textContent,/Si amplías/);
  run('appointments.pop();renderAgenda()');
  assert(!select.disabled&&button.disabled);
 }finally{
  context.previous=previous;fresh();
  run("appointments=previous;save('iconia_appointments',appointments);render();renderAgenda()");delete context.previous;
 }
});
test('Enlaces directos, historial, sección activa y fragmentos desconocidos',()=>{
 const ids=['home','demo','client','admin'];
 const focused=[];
 const sections=ids.map(id=>({
  id,
  querySelector(selector){
   assert.equal(selector,'h1,h2');
   assert.equal(this.hidden,false);
   return {scrollIntoView(options){assert.equal(options.block,'start')},focus(options){
    assert.equal(this.tabIndex,-1);
    assert.equal(options.preventScroll,true);
    focused.push(id);
   }};
  }
 }));
 const buttons=ids.map(id=>{
  assert(html.includes('aria-controls="'+id+'"'));
  const b=new Element();b.getAttribute=()=>id;b.removeAttribute=k=>delete b[k];return b;
 });
 const handlers={},location={hash:'#/client'},nodes={};
 const doc={getElementById:id=>nodes[id]??=new Element(),createElement:()=>new Element(),
  querySelectorAll:q=>q==='main>section'?sections:q==='nav button[aria-controls]'?buttons:[]};
 const app=vm.createContext({document:doc,window:{location,addEventListener:(k,fn)=>handlers[k]=fn},
  localStorage:{getItem:()=>null},navigator:{},console});
 vm.runInContext(html.match(/<script>([\s\S]*?)<\/script>/)[1],app);
 const check=id=>{
  assert.deepEqual(sections.filter(s=>!s.hidden).map(s=>s.id),[id]);
  assert.deepEqual(buttons.filter(b=>b['aria-current']==='page').map(b=>b.getAttribute()),[id]);
 };
 check('client');assert.match(doc.title,/Cliente/);
 assert.deepEqual(focused,[]);
 app.show('demo');check('demo');assert.equal(location.hash,'#/demo');
 assert.deepEqual(focused,['demo']);
 handlers.hashchange();
 assert.deepEqual(focused,['demo']);
 nodes.question.value='Borrador ficticio';
 location.hash='#/admin';handlers.hashchange();check('admin');
 location.hash='#/demo';handlers.hashchange();check('demo');
 assert.equal(nodes.question.value,'Borrador ficticio');
 for(const hash of ['#/constructor','#/desconocido','']){
  location.hash=hash;handlers.hashchange();check('home');assert.equal(location.hash,hash);
 }
 assert.deepEqual(focused,['demo','admin','demo','home']);
 app.show('client');
 assert.equal(focused.at(-1),'client');
 assert.match(html,/<button id="skipContent" type="button">Saltar al contenido<\/button><header>/);
 for(const section of sections){
  app.show(section.id);
  const previous=location.hash;
  nodes[section.id]=section;
  focused.length=0;
  nodes.skipContent.onclick();
  assert.deepEqual(focused,[section.id]);
  let menuFocus,position;
  buttons.forEach(button=>button.focus=()=>{menuFocus=button.getAttribute('aria-controls')});
  app.window.scrollTo=(x,y)=>{position=[x,y]};
  const search=doc.getElementById('clientBookingsSearch');
  const filter=doc.getElementById('adminBookingsFilter');
  search.value='lunes';filter.value='pendiente';
  nodes.backToMenu.onclick();
  assert.equal(menuFocus,section.id);
  assert.deepEqual(position,[0,0]);
  assert.equal(search.value,'lunes');
  assert.equal(filter.value,'pendiente');
  assert.equal(location.hash,previous);
  assert.equal(nodes.question.value,'Borrador ficticio');
  check(section.id);
 }
});
test('Un único acceso al menú después de las secciones',()=>{
 assert.equal((html.match(/id="backToMenu"/g)||[]).length,1);
 assert.match(html,/<\/section>\s*<button id="backToMenu" type="button" class="secondary">Volver al menú principal<\/button>\s*<\/main>/);
});
test('La demo enlaza a las tarifas de IconIA sin compartir la consulta',()=>{
 const mobile=fs.readFileSync('movil/index.html','utf8');
 const link=mobile.split('<dialog')[0].match(/<a href="([^"]+)">Ver planes de IconIA<\/a>/);
 assert.ok(link);
 for(const path of ['movil/','movil/index.html']){
  const url=new URL(link[1],'https://example.org/Iconia/'+path+'?sector=taller#demo');
  assert.equal(url.href,'https://example.org/Iconia/#tarifas');
 }
 assert.equal(html.split('id="tarifas"').length,2);
 assert.match(html,/id="tarifas"><h2>Planes mensuales<\/h2><p>7 días de prueba cuando el servicio esté operativo\.<br>Sin tarjeta ni renovación automática\./);
});
test('Cliente muestra límites compatibles con el guardado y distingue ediciones locales',()=>{
 const form=get('config'),status=get('configStatus'),original=run('cfg'),oldFormData=context.FormData;
 const previous=storage.get('iconia_config');
 try{
  for(const [key,max] of Object.entries({services:500,name:80,hours:160,contact:160})){
   const field=form.elements[key];
   assert.ok(html.includes('name="'+key+'" maxlength="'+max+'"'));
   assert.ok(html.includes('aria-describedby="count-'+key+'"'));
   field.maxLength=max;
   const before=field.value;
   field.value='x'.repeat(max);form.oninput();
   assert.equal(get('count-'+key).textContent,max+' de '+max);
   assert.match(status.textContent,/sin guardar/);
   field.value=before;form.oninput();assert.equal(status.textContent,'');
  }
  assert.equal(storage.get('iconia_config'),previous);
  context.FormData=function(){return Object.entries(form.elements).map(([k,f])=>[k,f.value])};
  form.elements.services.value='x'.repeat(500);form.oninput();
  form.onsubmit({target:form,preventDefault(){}});
  assert.match(status.textContent,/guardada/);
  assert.equal(JSON.parse(storage.get('iconia_config')).services.length,500);
  form.elements.services.value='Demo';form.oninput();
  assert.match(status.textContent,/sin guardar/);
 }finally{
  context.FormData=oldFormData;context.savedCfg=original;
  run('cfg=savedCfg;fillConfigForm()');delete context.savedCfg;
  if(previous===undefined)storage.delete('iconia_config');else storage.set('iconia_config',previous);
  status.textContent='';
 }
});
test('Cliente señala en orden los campos con solo espacios sin perder el borrador',()=>{
 const form=get('config'),status=get('configStatus'),data=context.FormData;
 const previous=storage.get('iconia_config'),active=run('cfg');
 const labels={name:'Nombre del negocio',hours:'Horario',services:'Servicios',contact:'Contacto'};
 let focused;
 try{
  context.FormData=function(){return Object.entries(form.elements).map(([k,f])=>[k,f.value])};
  for(const key of Object.keys(labels)){
   form.elements[key].value='   ';
   form.elements[key].focus=()=>{focused=key};
  }
  for(const [key,label] of Object.entries(labels)){
   form.oninput();
   const draft=Object.values(form.elements).map(f=>f.value);
   form.onsubmit({target:form,preventDefault(){}});
   assert.equal(focused,key);
   assert.ok(status.textContent.includes(label));
   assert.deepEqual(Object.values(form.elements).map(f=>f.value),draft);
   assert.equal(storage.get('iconia_config'),previous);
   assert.equal(run('cfg'),active);
   form.elements[key].value='Ejemplo';
  }
 }finally{
  for(const key of Object.keys(labels))delete form.elements[key].focus;
  context.FormData=data;run('fillConfigForm()');status.textContent='';
 }
});
test('Cliente indica solo los campos pendientes sin copiar valores del borrador',()=>{
 const form=get('config'),hint=get('demoConfigHint'),{hours,contact}=form.elements;
 const original=hours.value;
 try{
  hours.value='Horario ficticio';contact.value='Contacto ficticio';form.oninput();
  assert.match(hint.textContent,/Sin guardar en Horario, Contacto\./);
  assert.doesNotMatch(hint.textContent,/ficticio/);
  hours.value=original;form.oninput();
  assert.match(hint.textContent,/Sin guardar en Contacto\./);
  assert.doesNotMatch(hint.textContent,/Horario/);
 }finally{
  run('fillConfigForm()');
  get('configStatus').textContent='';
 }
 assert.equal(hint.hidden,true);
 assert.equal(hint.textContent,'');
});
test('Probar asistente distingue el borrador de la configuración activa',()=>{
 const form=get('config'),hint=get('demoConfigHint'),field=form.elements.name;
 const previous=storage.get('iconia_config'),active=run('cfg'),section=run('activeSection');
 try{
  run("show('client')");
  field.value='Borrador de ejemplo';form.oninput();
  assert.match(hint.textContent,/sin los cambios del borrador/);
  assert.equal(hint.hidden,false);
  assert.ok(html.includes('aria-describedby="demoConfigHint" onclick="show(\'demo\')">Probar asistente'));
  run("show('demo')");
  assert.equal(get('botname').textContent,active.name);
  run("show('client')");
  assert.equal(field.value,'Borrador de ejemplo');
  assert.equal(storage.get('iconia_config'),previous);
  field.value=active.name;form.oninput();
  assert.equal(hint.hidden,true);assert.equal(hint.textContent,'');
 }finally{
  context.priorSection=section;
  run('fillConfigForm();show(priorSection)');delete context.priorSection;
  get('configStatus').textContent='';
 }
});
test('Cliente solicita confirmación al salir solo con ediciones pendientes o guardado fallido',()=>{
 const form=get('config'),field=form.elements.name,initial=field.value,original=run('cfg');
 const write=context.localStorage.setItem,oldFormData=context.FormData,previous=storage.get('iconia_config');
 const submit=()=>form.onsubmit({target:form,preventDefault(){}});
 try{
  assert.equal(exitHandlers.size,0);
  const state=get('clientConfigState');
  assert.ok(html.includes('>Cliente<span class="draftCount" id="clientConfigState" hidden>'));
  assert.ok(state.hidden);
  field.value='Demo editada';form.oninput();form.oninput();
  assert.equal(state.hidden,false);
  assert.equal(state.textContent,'Configuración sin guardar');
  assert.equal(exitHandlers.size,1);
  const event={preventDefault(){this.prevented=true}};
  for(const handler of exitHandlers)handler(event);
  assert.equal(event.prevented,true);assert.equal(event.returnValue,true);
  field.value=initial;form.oninput();assert.equal(exitHandlers.size,0);
  context.FormData=function(){return Object.entries(form.elements).map(([k,f])=>[k,f.value])};
  field.value='   ';form.oninput();submit();assert.equal(exitHandlers.size,1);
  context.localStorage.setItem=()=>{throw Error('quota')};
  field.value='Demo temporal';form.oninput();submit();assert.equal(exitHandlers.size,1);
  assert.equal(state.textContent,'Configuración temporal');
  assert.equal(state.hidden,false);
  field.value='Otro borrador';form.oninput();
  assert.equal(state.textContent,'Configuración sin guardar');
  field.value='Demo temporal';form.oninput();
  assert.equal(state.textContent,'Configuración temporal');
  assert.match(get('demoConfigHint').textContent,/configuración temporal/);
  assert.equal(get('demoConfigHint').hidden,false);
  form.oninput();assert.equal(exitHandlers.size,1);
  context.localStorage.setItem=write;submit();assert.equal(exitHandlers.size,0);
  assert.ok(state.hidden);
  assert.equal(state.textContent,'');
  assert.equal(get('demoConfigHint').hidden,true);
 }finally{
  context.localStorage.setItem=write;context.FormData=oldFormData;
  if(previous===undefined)storage.delete('iconia_config');else storage.set('iconia_config',previous);
  context.savedCfg=original;run('cfg=savedCfg;fillConfigForm();el("botname").textContent=cfg.name');delete context.savedCfg;
  get('configStatus').textContent='';
 }
});
test('Cliente deshace cada campo por separado y conserva el resto del borrador',()=>{
 const form=get('config'),ask=context.confirm,saved=Array.from(storage),active=run('JSON.stringify(cfg)');
 const keys=['name','hours','services','contact'];
 const initial=keys.map(key=>form.elements[key].value);
 const focus=keys.map(key=>form.elements[key].focus);
 try{
  let focused;
  for(const key of keys){
   assert.ok(html.includes('type="button" id="undo-'+key+'"'));
   assert.ok(get('undo-'+key).hidden);
   form.elements[key].focus=()=>{focused=key};
   form.elements[key].value='Borrador '+key;
  }
  form.oninput();
  context.confirm=()=>false;
  get('undo-hours').onclick();
  assert.equal(form.elements.hours.value,'Borrador hours');
  context.confirm=()=>true;
  run('configConflict=true');
  for(const [i,key] of keys.entries()){
   const button=get('undo-'+key);
   assert.equal(button.hidden,false);
   button.onclick();
   assert.equal(focused,key);
   assert.ok(button.hidden);
   assert.equal(form.elements[key].value,initial[i]);
   assert.equal(get('count-'+key).textContent,initial[i].length+' de '+form.elements[key].maxLength);
   for(const other of keys.slice(i+1))assert.equal(form.elements[other].value,'Borrador '+other);
   if(i<3)assert.match(get('configStatus').textContent,/otra pestaña/);
   assert.equal(get('undoConfig').disabled,i===3);
  }
  assert.equal(run('JSON.stringify(cfg)'),active);
  assert.deepEqual(Array.from(storage),saved);
 }finally{
  context.confirm=ask;
  keys.forEach((key,i)=>{form.elements[key].focus=focus[i]});
  run('configConflict=false;fillConfigForm()');
  form.oninput();
 }
});
test('Deshacer ediciones de Cliente requiere confirmación y conserva los datos activos',()=>{
 const form=get('config'),undo=get('undoConfig'),ask=context.confirm,write=context.localStorage.setItem;
 const initial=Object.entries(form.elements).map(([key,f])=>[key,f.value]);
 const bookings=run('JSON.stringify(appointments)');
 try{
  context.localStorage.setItem=()=>assert.fail('Deshacer no debe guardar');
  assert.match(html,/<button type="button" id="undoConfig"/);
  assert.equal(undo.disabled,true);
  for(const [key] of initial)form.elements[key].value='Editado';
  form.oninput();assert.equal(undo.disabled,false);
  context.confirm=()=>false;undo.onclick();
  assert.ok(initial.every(([key])=>form.elements[key].value==='Editado'));
  assert.equal(exitHandlers.size,1);
  context.confirm=()=>true;undo.onclick();
  for(const [key,value] of initial){
   assert.equal(form.elements[key].value,value);
   assert.equal(get('count-'+key).textContent,value.length+' de '+form.elements[key].maxLength);
  }
  assert.equal(undo.disabled,true);assert.equal(exitHandlers.size,0);
  assert.equal(run('JSON.stringify(appointments)'),bookings);
  run('configTemporary=true');
  form.elements.name.value='Borrador';form.oninput();undo.onclick();
  assert.match(get('configStatus').textContent,/temporal/);
  assert.equal(exitHandlers.size,1);
 }finally{
  context.confirm=ask;context.localStorage.setItem=write;
  run('configTemporary=false;fillConfigForm()');get('configStatus').textContent='';
 }
});
test('Cliente mantiene la configuración temporal al actualizar otras secciones',()=>{
 const backup=new Map(storage),previous=run('({appointments,leads,cfg})');
 const write=context.localStorage.setItem,data=context.FormData,form=get('config');
 const submit=()=>form.onsubmit({target:form,preventDefault(){}});
 try{
  storage.set('iconia_config',JSON.stringify({...previous.cfg,name:'Demo anterior'}));
  for(const handler of storageHandlers)handler({key:'iconia_config'});
  context.FormData=function(){return Object.entries(form.elements).map(([k,f])=>[k,f.value])};
  context.localStorage.setItem=()=>{throw Error('quota')};
  form.elements.name.value='Demo temporal';form.oninput();submit();
  assert.equal(run('cfg.name'),'Demo temporal');
  for(const key of ['iconia_appointments','iconia_leads']){
   for(const handler of storageHandlers)handler({key});
   assert.equal(run('cfg.name'),'Demo temporal');
   assert.equal(get('botname').textContent,'Demo temporal');
   assert.equal(form.elements.name.value,'Demo temporal');
   assert.equal(get('clientConfigState').textContent,'Configuración temporal');
   assert.equal(JSON.parse(storage.get('iconia_config')).name,'Demo anterior');
   assert.equal(exitHandlers.size,1);
  }
  context.localStorage.setItem=write;submit();
  assert.equal(JSON.parse(storage.get('iconia_config')).name,'Demo temporal');
  assert.ok(get('clientConfigState').hidden);
  assert.equal(exitHandlers.size,0);
 }finally{
  context.localStorage.setItem=write;context.FormData=data;
  storage.clear();for(const [k,v] of backup)storage.set(k,v);
  context.priorPanelState=previous;
  run('({appointments,leads,cfg}=priorPanelState);configTemporary=false;fillConfigForm();el("botname").textContent=cfg.name;render();renderAgenda()');
  delete context.priorPanelState;
  get('configStatus').textContent='';
 }
});
test('Actualizar otra cita conserva solo propuestas inequívocas y disponibles',()=>{
 const backup=new Map(storage),previous=run('({appointments,leads})');
 const slots=run('slots'),key='iconia_appointments';
 const first={created:'2026-12-01T10:00:00.000Z',slot:slots[0],status:'pendiente',vehicle:'Demo',reason:'Ejemplo'};
 const other={...first,created:'2026-12-01T12:00:00.000Z',slot:slots[1]};
 function receive(records){
  storage.set(key,JSON.stringify(records));
  for(const handler of storageHandlers)handler({key,newValue:storage.get(key)});
  assert.equal(storage.get(key),JSON.stringify(records));
 }
 const select=panel=>get(panel+'Bookings').children[0].children.at(-4);
 function choose(panel,time){
  const field=select(panel);field.value=time;field.onchange();
 }
 try{
  receive([first,other]);
  choose('client',slots[2]);choose('admin',slots[3]);
  receive([{...other,slot:slots[4]},first]);
  assert.equal(select('client').value,slots[2]);
  assert.equal(select('admin').value,slots[3]);
  receive([first,{...other,slot:slots[2]}]);
  assert.equal(select('client').value,'');
  assert.equal(select('admin').value,slots[3]);
  receive([{...first,reason:'Otro motivo'},other]);
  assert.equal(select('admin').value,'');
  assert.equal(exitHandlers.size,0);
  receive([first,other]);choose('client',slots[2]);
  receive([first,{...other,created:first.created}]);
  assert.equal(select('client').value,'');
  choose('client',slots[2]);receive([first,other]);
  assert.equal(select('client').value,'');
  assert.equal(exitHandlers.size,0);
 }finally{
  storage.clear();for(const [k,v] of backup)storage.set(k,v);
  context.priorPanelState=previous;
  run('({appointments,leads}=priorPanelState);render();renderAgenda()');
  delete context.priorPanelState;
 }
});
test('El botón de la agenda indica solo el horario simulado elegido y disponible',()=>{
 const before=run('appointments'),snapshot=Array.from(storage);
 const select=get('slot'),button=get('bookBtn'),label='Guardar solicitud simulada';
 try{
  run('appointments=[];renderAgenda()');
  assert.equal(button.textContent,label);assert.ok(button.disabled);
  for(const time of run('slots')){
   select.value=time;select.onchange();
   assert.equal(button.textContent,label+' · '+time);assert.equal(button.disabled,false);
  }
  select.value='';select.onchange();
  assert.equal(button.textContent,label);assert.ok(button.disabled);
  select.value=run('slots[0]');select.onchange();
  run("appointments=[{slot:slots[0],status:'pendiente',vehicle:'Demo',reason:'Ejemplo'}];renderAgenda()");
  assert.equal(button.textContent,label);assert.ok(button.disabled);
  assert.deepEqual(Array.from(storage),snapshot);
 }finally{
  context.priorAppointments=before;run('appointments=priorAppointments;renderAgenda()');delete context.priorAppointments;
 }
});
for(const panel of ['client','admin'])test('Volver desde '+panel+' explica la pérdida de horario en otra pestaña',()=>{
 const before=run('({appointments,booking,activeSection,leads})'),snapshot=new Map(storage);
 const select=get('slot'),button=get('bookBtn'),box=get('agendaBox'),hidden=box.hidden;
 const status=get('agendaStatus'),key='iconia_appointments';
 try{
  run("show('demo');appointments=[];offerAgenda()");
  select.value=run('slots[0]');select.onchange();
  run("show('"+panel+"')");
  const saved=JSON.stringify([{slot:select.value,status:'pendiente',vehicle:'Demo',reason:'Ejemplo'}]);
  storage.set(key,saved);
  for(const handler of storageHandlers)handler({key,newValue:saved});
  assert.match(status.textContent,/ya no está libre/);
  run("show('demo')");
  assert.match(status.textContent,/ya no está libre/);
  assert.equal(select.value,'');assert.ok(button.disabled);
  select.value=run('slots[1]');select.onchange();
  assert.equal(status.textContent,'');assert.equal(button.disabled,false);
  assert.equal(storage.get(key),saved);
 }finally{
  storage.clear();for(const [k,v] of snapshot)storage.set(k,v);
  context.priorDemo=before;
  run('({appointments,booking,leads}=priorDemo);show(priorDemo.activeSection);render();renderAgenda()');
  box.hidden=hidden;delete context.priorDemo;
 }
});
test('Volver a Demo conserva solo una selección activa y libre sin guardar',()=>{
 const before=run('({appointments,booking,activeSection})'),snapshot=Array.from(storage);
 const select=get('slot'),button=get('bookBtn'),box=get('agendaBox'),hidden=box.hidden;
 try{
  run("show('demo');appointments=[];offerAgenda()");
  const time=run('slots[1]');
  select.value=time;select.onchange();
  for(const panel of ['client','admin']){
   run("show('"+panel+"');show('demo')");
   assert.equal(select.value,time);assert.equal(button.disabled,false);
   assert.equal(button.textContent,'Guardar solicitud simulada · '+time);
   assert.equal(run('appointments.length'),0);
  }
  assert.match(get('agendaStatus').textContent,/Aún no se ha guardado/);
  select.value='';select.onchange();
  assert.equal(get('agendaStatus').textContent,'');assert.ok(button.disabled);
  select.value=time;select.onchange();
  run("show('client');appointments=[{slot:slots[1],status:'pendiente',vehicle:'Demo',reason:'Ejemplo'}];show('demo')");
  assert.equal(select.value,'');assert.equal(button.disabled,true);
  assert.match(get('agendaStatus').textContent,/ya no está libre/);
  select.value=run('slots[2]');select.onchange();
  run("show('admin');booking=0;show('demo')");
  assert.equal(select.value,'');assert.equal(button.disabled,true);
  assert.deepEqual(Array.from(storage),snapshot);
 }finally{
  context.priorDemo=before;
  run('({appointments,booking}=priorDemo);show(priorDemo.activeSection);render();renderAgenda()');
  box.hidden=hidden;delete context.priorDemo;
 }
});
test('Los cambios de hora sobreviven a notificaciones ajenas a la agenda',()=>{
 const backup=new Map(storage),previous=run('({appointments,leads,cfg})');
 const notify=key=>{for(const handler of storageHandlers)handler({key})};
 const panels=['clientBookings','adminBookings'];
 const select=id=>get(id).children[0].children.at(-4);
 const time=run('slots[0]');
 try{
  storage.set('iconia_config',JSON.stringify(previous.cfg));
  storage.set('iconia_appointments',JSON.stringify([{slot:time,status:'pendiente',vehicle:'Demo',reason:'Ejemplo'}]));
  notify('iconia_appointments');
  panels.forEach((id,i)=>{
   const field=select(id);
   field.value=run('slots')[i+1];field.onchange();
  });
  const saved=storage.get('iconia_appointments');
  const controls=panels.map(select),slot=get('slot'),book=get('bookBtn');
  slot.value=run('slots[3]');slot.onchange();
  assert.equal(book.disabled,false);
  for(const key of ['iconia_config','iconia_leads']){
   notify(key);
   assert.equal(slot.value,run('slots[3]'));
   assert.equal(book.disabled,false);
   panels.forEach((id,i)=>assert.strictEqual(select(id),controls[i]));
   panels.forEach((id,i)=>assert.equal(select(id).value,run('slots')[i+1]));
   assert.equal(exitHandlers.size,1);
   assert.equal(storage.get('iconia_appointments'),saved);
  }
  storage.set('iconia_appointments',JSON.stringify([{slot:time,status:'cancelada',vehicle:'Demo',reason:'Ejemplo'}]));
  notify('iconia_appointments');
  assert.equal(slot.value,'');
  assert.equal(book.disabled,true);
  assert.equal(run('appointments[0].status'),'cancelada');
  assert.equal(exitHandlers.size,0);
  storage.clear();notify(null);
  assert.equal(run('appointments.length'),0);
 }finally{
  storage.clear();for(const [k,v] of backup)storage.set(k,v);
  context.priorPanelState=previous;
  run('({appointments,leads,cfg}=priorPanelState);fillConfigForm();el("botname").textContent=cfg.name;render();renderAgenda()');
  delete context.priorPanelState;
 }
});
test('Cliente conserva los horarios externos al guardar un nombre editado en otra pestaña',()=>{
 const form=get('config'),key='iconia_config',previous=storage.get(key),initial=run('cfg');
 const ask=context.confirm,data=context.FormData;
 let confirmations=0;
 try{
  form.elements.name.value='Negocio ficticio';form.oninput();
  for(const hours of ['Martes 10:00','Viernes 12:00']){
   storage.set(key,JSON.stringify({...initial,hours}));
   for(const handler of storageHandlers)handler({key});
   assert.equal(form.elements.name.value,'Negocio ficticio');
   assert.equal(form.elements.hours.value,hours);
   assert.equal(get('count-hours').textContent,hours.length+' de 160');
   assert.doesNotMatch(get('demoConfigHint').textContent,/Horario/);
  }
  context.confirm=()=>{confirmations++;return true};
  context.FormData=function(){return Object.entries(form.elements).map(([k,f])=>[k,f.value])};
  form.onsubmit({target:form,preventDefault(){}});
  assert.equal(confirmations,1);
  const saved=JSON.parse(storage.get(key));
  assert.equal(saved.name,'Negocio ficticio');
  assert.equal(saved.hours,'Viernes 12:00');
  assert.equal(exitHandlers.size,0);
 }finally{
  context.confirm=ask;context.FormData=data;
  if(previous===undefined)storage.delete(key);else storage.set(key,previous);
  context.savedCfg=initial;run('cfg=savedCfg;fillConfigForm();el("botname").textContent=cfg.name');delete context.savedCfg;
  get('configStatus').textContent='';
 }
});
test('Cliente actualiza campos limpios y protege el borrador ante cambios de otra pestaña',()=>{
 const form=get('config'),key='iconia_config',previous=storage.get(key),initial=run('cfg');
 const ask=context.confirm,data=context.FormData;
 function receive(name){
  storage.set(key,JSON.stringify({...initial,name}));
  for(const handler of storageHandlers)handler({key});
 }
 try{
  receive('Demo B');
  assert.equal(form.elements.name.value,'Demo B');
  assert.equal(get('count-name').textContent,'6 de 80');
  assert.equal(exitHandlers.size,0);
  form.elements.name.value='Borrador';form.oninput();
  receive('Demo C');
  assert.equal(form.elements.name.value,'Borrador');
  assert.match(get('configStatus').textContent,/otra pestaña/);
  assert.equal(exitHandlers.size,1);
  context.FormData=function(){return Object.entries(form.elements).map(([k,f])=>[k,f.value])};
  context.confirm=()=>false;
  form.onsubmit({target:form,preventDefault(){}});
  assert.equal(JSON.parse(storage.get(key)).name,'Demo C');
  context.confirm=()=>true;
  get('undoConfig').onclick();
  assert.equal(form.elements.name.value,'Demo C');
  assert.equal(exitHandlers.size,0);
  form.elements.name.value='Elegida';form.oninput();receive('Demo D');
  form.onsubmit({target:form,preventDefault(){}});
  assert.equal(JSON.parse(storage.get(key)).name,'Elegida');
  assert.equal(exitHandlers.size,0);
 }finally{
  context.confirm=ask;context.FormData=data;
  if(previous===undefined)storage.delete(key);else storage.set(key,previous);
  context.savedCfg=initial;run('cfg=savedCfg;fillConfigForm();el("botname").textContent=cfg.name');delete context.savedCfg;
  get('configStatus').textContent='';
 }
});
test('Cliente anuncia un único resumen de citas simuladas',()=>{
 const panel=html.split('<section id="client"')[1].split('</section>')[0];
 assert.equal((panel.match(/id="clientBookingsSummary"/g)||[]).length,1);
 assert.match(panel,/<p [^>]*id="clientBookingsSummary"[^>]*role="status"[^>]*aria-atomic="true"/);
 assert(!html.includes('clientSummary'));
});
test('Ambos paneles reflejan agenda vacía, completa y cancelación',()=>{
 const previous=run('appointments');
 const check=pattern=>{
  for(const id of ['clientBookings','adminBookings'])assert.match(get(id+'Summary').textContent,pattern);
 };
 try{
  run('appointments=[];render()');
  check(/Agenda simulada .*Pendientes: 0 .*Canceladas: 0 .*Horarios libres: 6 de 6/);
  run("appointments=slots.map(slot=>({slot,status:'pendiente',vehicle:'Demo',reason:'Ejemplo'}));save('iconia_appointments',appointments);render()");
  check(/Pendientes: 6 .*Sin horarios libres/);
  for(const id of ['clientBookings','adminBookings']){
   assert(!get(id).children.some(row=>row.children.some(c=>c.textContent==='Cambiar horario simulado')));
  }
  get('clientBookings').children[0].children.find(c=>c.textContent==='Cancelar solicitud de ejemplo').onclick();
  check(/Pendientes: 5 .*Canceladas: 1 .*Horarios libres: 1 de 6/);
  assert(get('adminBookings').children[1].children.some(c=>c.textContent==='Cambiar horario simulado'));
 }finally{
  context.previousAppointments=previous;
  run("appointments=previousAppointments;save('iconia_appointments',appointments);render();renderAgenda()");
  delete context.previousAppointments;
 }
});
test('La demo móvil mantiene márgenes seguros y acceso al formulario con poca altura',()=>{
 const mobile=fs.readFileSync('movil/index.html','utf8');
 const css=mobile.split('<style>')[1].split('</style>')[0];
 assert.ok(mobile.includes('viewport-fit=cover'));
 for(const side of ['left','right']){
  assert.ok(css.includes('padding-'+side+':env(safe-area-inset-'+side+',0px)'));
 }
 const compact=css.split('@media(max-height:500px)')[1].split('}}')[0];
 for(const edge of ['top','bottom'])assert.ok(compact.includes('env(safe-area-inset-'+edge));
 assert.ok(css.includes('header .row{flex-wrap:wrap}'));
 assert.match(css,/main\{[^}]*overflow-y:auto/);
 assert.match(css,/#chat\{[^}]*min-height:[1-9]/);
});
test('Restaurante móvil distingue comensales, horarios y contacto',()=>{
 const mobile=fs.readFileSync('movil/index.html','utf8');
 const nodes={},select={add(){},value:'2',selectedIndex:2};
 const doc={querySelector:s=>s==='select'?select:(nodes[s]??=new Element()),createElement:()=>new Element()};
 const window={location:{hash:'#/restaurante'},addEventListener(){},history:{replaceState(){}}};
 const app=vm.createContext({document:doc,Option:class {},navigator:{},window});
 vm.runInContext(mobile.match(/<script>([\s\S]*?)<\/script>/)[1],app);
 const send=text=>{nodes.input.value=text;nodes.form.onsubmit({preventDefault(){}})};
 const last=()=>nodes['#log'].children.at(-1);
 for(const [text,n] of [['Quiero reservar para una persona',1],['Mesa para dos',2],['Reservar para 12 personas',12]]){
  select.onchange();send(text);assert.match(last().textContent,/hora de ejemplo/);
  nodes['#tips'].children[0].onclick();assert(last().textContent.includes('Mesa para '+n+' ·'));
  assert.match(last().textContent,/No se ha reservado/);
 }
 select.onchange();send('Reservar');send('13');assert.match(last().textContent,/1 y 12/);
 send('tres');assert.match(last().textContent,/hora de ejemplo/);
 send('Quiero hablar con alguien');assert.equal(last().className,'humanContact');
});
(async()=>{
 {
  const scope='https://example.test/Iconia/movil/',self={registration:{scope}};
  const urlOf=req=>new URL(req.url||req,scope).pathname;
  const pages=new Map(['./','./index.html'].map(path=>[urlOf(path),'Anterior']));
  let reply,writes=0,fail=false;
  const cache={
   match:async req=>pages.has(urlOf(req))?new Response(pages.get(urlOf(req))):undefined,
   put:async(req,res)=>{
    if(fail)throw Error('Sin espacio');
    writes++;pages.set(urlOf(req),await res.text());
   }
  };
  vm.runInNewContext(fs.readFileSync('movil/sw.js','utf8'),{
   self,URL,Response,caches:{open:async()=>cache},
   fetch:async()=>{if(!reply)throw Error('Sin conexión');return reply.clone()}
  });
  async function visit(path,mode='navigate'){
   const tasks=[];let result;
   self.onfetch({request:{method:'GET',mode,url:new URL(path,scope).href},
    waitUntil:p=>tasks.push(p),respondWith:p=>{result=p}});
   const body=await (await result).text();
   await Promise.all(tasks);return body;
  }
  const htmlPage=body=>new Response(body,{headers:{'Content-Type':'text/html; charset=utf-8'}});
  reply=htmlPage('Actual');assert.equal(await visit('./'),'Actual');
  reply=null;assert.equal(await visit('./index.html'),'Actual');
  const count=writes;
  reply=htmlPage('Parámetros');await visit('./?ejemplo=1');
  reply=htmlPage('Otro');await visit('./otro.html');await visit('./','cors');
  reply=new Response('Error',{status:503,headers:{'Content-Type':'text/html'}});await visit('./');
  reply=new Response('Texto');await visit('./');
  for(const policy of ['private','no-store']){
   reply=htmlPage('Temporal');reply.headers.set('Cache-Control',policy);await visit('./');
  }
  assert.equal(writes,count);
  fail=true;reply=htmlPage('Disponible');assert.equal(await visit('./'),'Disponible');
  reply=null;assert.equal(await visit('./?ejemplo=2'),'Actual');
  fail=false;reply=htmlPage('Última');await visit('./index.html');
  reply=null;const offline=await visit('./');
  test('La demo móvil comparte la última página válida sin conexión entre ambas rutas',()=>{
   assert.equal(offline,'Última');
  });
 }
 {
  const ask=context.confirm,write=context.localStorage.setItem,status=get('backupStatus');
  const before=run('JSON.stringify({leads,appointments})'),prior=status.textContent;
  const prompts=[];
  let writes=0;
  context.confirm=message=>{prompts.push(message);return false};
  context.localStorage.setItem=()=>{writes++};
  const preview=async leads=>{
   const data={tipo:'SOLO DATOS FICTICIOS LOCALES',leads,appointments:[]};
   await get('backupImport').onchange({target:{files:[{size:150,text:async()=>JSON.stringify(data)}]}});
  };
  try{
   for(const [text,expected] of [
    [async()=>{throw Error('MARCADOR_FICTICIO')},/No se pudo leer/],
    [async()=>'MARCADOR_FICTICIO',/JSON válido/],
    [async()=>'{"incompleto":',/JSON válido/],
    [async()=>'null',/copia de IconIA/]
   ]){
    const target={value:'ejemplo.json',files:[{size:50,text}]};
    await get('backupImport').onchange({target});
    test('Administración rechaza la copia sin mostrar su contenido · '+expected,()=>{
     assert.doesNotMatch(status.textContent,/MARCADOR_FICTICIO|SyntaxError|TypeError/);
     assert.match(status.textContent,expected);
     assert.equal(target.value,'');
     assert.equal(prompts.length,0);
     assert.equal(writes,0);
     assert.equal(run('JSON.stringify({leads,appointments})'),before);
    });
   }
   await preview([{business:'Ejemplo reservado',plan:'Básico',status:'nuevo'}]);
   await preview([]);
   test('Administración compara totales y cancelar una copia vacía conserva los registros',()=>{
    assert.equal(prompts.length,2);
    assert.ok(prompts[0].includes('Oportunidades: '+run('leads.length')+' → 1'));
    assert.ok(prompts[0].includes('Citas simuladas: '+run('appointments.length')+' → 0'));
    assert.doesNotMatch(prompts[0],/Ejemplo reservado|copia está vacía/);
    assert.match(prompts[1],/copia está vacía/);
    assert.match(status.textContent,/Restauración cancelada/);
    assert.equal(writes,0);
    assert.equal(run('JSON.stringify({leads,appointments})'),before);
   });
   for(const fail of [false,true]){
    const count=prompts.length;
    let finish;
    const slow=new Promise((resolve,reject)=>{
     finish=()=>fail?reject(Error('Lectura tardía')):resolve(JSON.stringify({
      tipo:'SOLO DATOS FICTICIOS LOCALES',leads:[],appointments:[]
     }));
    });
    const first=get('backupImport').onchange({target:{files:[{size:100,text:()=>slow}]}});
    await preview([{business:'Demo reciente',plan:'Básico',status:'nuevo'}]);
    finish();
    await first;
    test('Administración ignora la lectura anterior '+(fail?'fallida':'válida'),()=>{
     assert.equal(prompts.length,count+1);
     assert.doesNotMatch(prompts.at(-1),/copia está vacía/);
     assert.match(status.textContent,/Restauración cancelada/);
     assert.equal(writes,0);
     assert.equal(run('JSON.stringify({leads,appointments})'),before);
    });
   }
  }finally{
   context.confirm=ask;context.localStorage.setItem=write;status.textContent=prior;
  }
 }
 {
  const mobile=fs.readFileSync('movil/index.html','utf8');
  const nodes={},select={add(){},selectedIndex:0},handlers={};
  const location={origin:'https://example.test',pathname:'/movil/',search:'?test=privado',hash:'#/academia'};
  let copied,updated;
  const window={location,addEventListener:(key,handler)=>handlers[key]=handler,history:{replaceState:(_,title,url)=>updated=url}};
  const navigator={clipboard:{writeText:async url=>{copied=url}}};
  const doc={querySelector:s=>s==='select'?select:(nodes[s]??=new Element()),createElement:()=>new Element()};
  const app=vm.createContext({document:doc,Option:class {},navigator,window});
  vm.runInContext(mobile.match(/<script>([\s\S]*?)<\/script>/)[1],app);
  {
   const status=nodes['#offline']??=new Element();
   nodes.dialog=new Element();
   nodes.dialog.showModal=()=>{nodes.dialog.open=true};
   const open=()=>nodes['#install'].onclick();
   await open();
   assert.match(status.textContent,/conexión/);
   navigator.serviceWorker={controller:{scriptURL:'https://example.test/movil/sw.js'}};
   app.URL=URL;doc.baseURI='https://example.test/movil/?ejemplo=1';
   let cached,lookup;
   window.caches={match:async(url,options)=>{lookup=[url,options.cacheName];return cached}};
   await open();
   assert.match(status.textContent,/No hay copia/);
   cached=new Response('Demo',{headers:{'Content-Type':'text/html'}});
   await open();
   assert.match(status.textContent,/Copia de la demo disponible/);
   const name=fs.readFileSync('movil/sw.js','utf8').match(/const key='([^']+)'/)[1];
   assert.deepEqual(lookup,['https://example.test/movil/index.html',name]);
   cached=new Response('Texto');await open();
   assert.match(status.textContent,/No hay copia/);
   cached=undefined;await open();
   assert.match(status.textContent,/No hay copia/);
   window.caches.match=async()=>{throw Error('Fallo ficticio')};
   await open();
   test('Instalar vuelve a verificar la copia móvil y gestiona errores de lectura',()=>{
    assert.ok(nodes.dialog.open);
    assert.match(status.textContent,/No se pudo comprobar/);
   });
  }
  test('Enlaces desde portada a los siete perfiles móviles y ruta desconocida',()=>{
   assert.equal(select.selectedIndex,5);
   const routes=['taller','peluqueria','restaurante','lavadero','estetica','academia','otro'];
   const picker=html.split('<details class="sectorPicker">')[1].split('</details>')[0];
   assert.match(picker,/reservas son simuladas/);
   const links=Array.from(picker.matchAll(/<a href="([^"]+)">([^<]+)<\/a>/g));
   assert.equal(links.length,routes.length);
   for(const [index,route] of routes.entries()){
    const url=new URL(links[index][1],'https://example.test/Iconia/');
    assert.equal(url.href,'https://example.test/Iconia/movil/#/'+route);
    location.hash=url.hash;handlers.hashchange();
    assert.equal(links[index][2],vm.runInContext('profile[0]',app));
    assert.equal(select.selectedIndex,index);
    assert.equal(vm.runInContext('profile',app),vm.runInContext('profiles',app)[index]);
   }
   location.hash='#/inexistente';handlers.hashchange();assert.equal(select.selectedIndex,0);
   select.selectedIndex=2;select.onchange();
   assert.equal(updated,'https://example.test/movil/#/restaurante');
  });
  nodes.input.value='Texto ficticio que no se comparte';
  await nodes['#copySector'].onclick();
  test('La copia excluye parámetros y conversación',()=>{
   assert.equal(copied,updated);assert.match(nodes['#sectorStatus'].textContent,/copiado/);
  });
  delete navigator.clipboard;
  await nodes['#copySector'].onclick();
  test('Sin portapapeles se muestra el enlace limpio',()=>{
   assert.equal(nodes['#sectorStatus'].textContent,'Copia este enlace de ejemplo: '+updated);
  });
 }
 fresh();
 for(const q of ['No arranca','Hace clic','Si','Seat León']){
  get('question').value=q;
  await get('chat').onsubmit({preventDefault(){}});
 }
 test('Chat real del formulario con el diálogo de la captura',()=>{
  assert.match(get('messages').children.at(-3).textContent,/marca y modelo/);
  assert.match(get('messages').children.at(-1).textContent,/horario/);
  assert(!get('agendaBox').hidden);
 });
test('Cliente detecta el horario externo antes del aviso y vuelve a comprobarlo tras confirmar',()=>{
 const form=get('config'),key='iconia_config',previous=storage.get(key),initial=run('cfg');
 const ask=context.confirm,data=context.FormData;
 const submit=()=>form.onsubmit({target:form,preventDefault(){}});
 const external=hours=>storage.set(key,JSON.stringify({...initial,hours}));
 try{
  context.FormData=function(){return Object.entries(form.elements).map(([k,f])=>[k,f.value])};
  context.confirm=()=>true;
  form.elements.services.value='Diagnóstico ficticio';form.oninput();
  external('Martes de 15 a 18');
  submit();
  assert.equal(JSON.parse(storage.get(key)).hours,'Martes de 15 a 18');
  assert.equal(form.elements.hours.value,'Martes de 15 a 18');
  assert.equal(form.elements.services.value,'Diagnóstico ficticio');
  assert.match(get('configStatus').textContent,/otra pestaña/);
  context.confirm=()=>{external('Viernes de 9 a 13');return true};
  submit();
  assert.equal(JSON.parse(storage.get(key)).hours,'Viernes de 9 a 13');
  assert.equal(form.elements.hours.value,'Viernes de 9 a 13');
  assert.equal(JSON.parse(storage.get(key)).services,initial.services);
  context.confirm=()=>true;
  submit();
  const saved=JSON.parse(storage.get(key));
  assert.equal(saved.services,'Diagnóstico ficticio');
  assert.equal(saved.hours,'Viernes de 9 a 13');
  assert.equal(run("workshopHours().join()"),'Viernes 12:00');
  const write=context.localStorage.setItem;
  try{
   context.localStorage.setItem=()=>{throw Error('quota')};
   form.elements.services.value='Servicio temporal';form.oninput();submit();
   assert.equal(run('configTemporary'),true);
  }finally{context.localStorage.setItem=write}
  external('Martes de 15 a 18');
  submit();
  assert.equal(JSON.parse(storage.get(key)).hours,'Martes de 15 a 18');
  assert.equal(form.elements.services.value,'Servicio temporal');
  assert.match(get('configStatus').textContent,/otra pestaña/);
 }finally{
  context.confirm=ask;context.FormData=data;
  if(previous===undefined)storage.delete(key);else storage.set(key,previous);
  context.savedCfg=initial;run('cfg=savedCfg;fillConfigForm();renderAgenda()');delete context.savedCfg;
  get('configStatus').textContent='';
 }
});
 test('La última cita simulada se localiza por identidad en los dos paneles',()=>{
  let focused;
  const nodes={},field=id=>nodes[id]??=new Element(),data=new Map();
  const app=vm.createContext({
   document:{getElementById:field,createElement:()=>Object.assign(new Element(),{focus(){focused=this}}),querySelectorAll:()=>[]},
   window:{location:{hash:'#/demo'},addEventListener(){},removeEventListener(){}},
   localStorage:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)},navigator:{},console
  });
  const execute=code=>vm.runInContext(code,app);
  execute(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
  assert.equal(field('lastDemoVisit').hidden,true);
  assert.equal(field('trialVisit').hidden,true);
  execute("createAppointment('Lunes 09:00');createAppointment('Martes 16:00')");
  const key='iconia_appointments',saved=JSON.parse(data.get(key));
  assert.equal(saved.length,2);
  assert.equal(field('lastDemoVisit').hidden,false);
  for(const panel of ['client','admin']){
   const target=panel+'Bookings';
   field(target+'Filter').value='cancelada';
   field(target+'Search').value='sin coincidencia';
   const before=data.get(key);
   field(panel+'LastVisit').onclick();
   assert.equal(app.window.location.hash,'#/'+panel);
   assert.equal(focused.textContent,saved[1].slot+' · SIMULADA');
   assert.ok(field(target).children.some(row=>!row.hidden&&row.children[0]===focused));
   assert.equal(data.get(key),before);
   execute("window.location.hash='#tarifas';restoreSection()");
   assert.equal(field('trialVisit').hidden,false);
   assert.doesNotMatch(field('trialAgenda').textContent,/Martes|Viernes/);
   focused=null;
   field(panel+'TrialVisit').onclick();
   assert.equal(app.window.location.hash,'#/'+panel);
   assert.equal(focused.textContent,saved[1].slot+' · SIMULADA');
   assert.equal(data.get(key),before);
   assert.equal(app.window.location.href,undefined);
   execute("show('demo')");
   saved[1].slot='Viernes 12:00';
   data.set(key,JSON.stringify(saved));
   execute("storageSyncIconia({key:'iconia_appointments'})");
   assert.match(field('lastVisitTime').textContent,/Viernes 12:00/);
  }
  saved[1].status='cancelada';
  saved.push({...saved[1],id:'otra',status:'pendiente'});
  data.set(key,JSON.stringify(saved));
  execute("storageSyncIconia({key:'iconia_appointments'})");
  assert.equal(field('lastDemoVisit').hidden,true);
  assert.equal(field('trialVisit').hidden,true);
 });
  function workshopProfile(hours='Martes de 15 a 18'){
   const config=JSON.stringify({name:'Taller ficticio',hours,services:'Revisión',contact:'Ejemplo'});
   const data=new Map([['iconia_config',config]]);
   const nodes={},field=id=>nodes[id]??=new Element();
   const app=vm.createContext({
    document:{getElementById:field,createElement:()=>new Element(),querySelectorAll:()=>[]},
    window:{location:{hash:'#/demo'},addEventListener(){},removeEventListener(){}},
    localStorage:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)},navigator:{},console
   });
   const execute=code=>vm.runInContext(code,app);
   execute(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
   execute('offerAgenda()');
   return {data,field,execute,storage:app.localStorage};
  }
 for(const panel of ['clientBookings','adminBookings']){
  test(panel+' detiene la cancelación si otra pestaña cambia el taller al confirmar',()=>{
   for(const change of [{name:'Taller nuevo'},{hours:'Martes de 15 a 18'}]){
    const {field,execute,data,storage}=workshopProfile('Lunes a viernes, 9:00–18:00');
    const key='iconia_appointments';
    execute("createAppointment('Martes 16:00');render()");
    const before=data.get(key);
    const updated={...JSON.parse(data.get('iconia_config')),...change};
    let writes=0;
    const save=storage.setItem;
    storage.setItem=(k,v)=>{writes++;save(k,v)};
    execute('confirm=()=>{localStorage.setItem("iconia_config",'+JSON.stringify(JSON.stringify(updated))+');return true}');
    const cancel=()=>field(panel).children[0].children.find(b=>b.textContent==='Cancelar solicitud de ejemplo').onclick();
    cancel();
    assert.equal(JSON.parse(data.get(key))[0].status,'pendiente');
    assert.equal(data.get(key),before);
    assert.equal(writes,1); // Solo el cambio de configuración de la otra pestaña.
    assert.equal(field(panel+'Conflict').hidden,false);
    assert.match(field(panel+'ConflictText').textContent,/No se canceló la cita simulada/);
    execute("confirm=()=>true;storageSyncIconia({key:'iconia_config'})");
    cancel();
    assert.equal(JSON.parse(data.get(key))[0].status,'cancelada');
    assert.equal(writes,2);
   }
  });
  for(const action of ['cancelar','mover'])test(panel+' comprueba la agenda tras '+action+' sin repetir la escritura',()=>{
   for(const failure of ['sustitución','lectura']){
    const {execute,field,data,storage}=workshopProfile('Lunes a viernes, 9:00–18:00');
    const key='iconia_appointments';
    const original={id:'demo',created:'2026-01-01T10:00:00Z',slot:'Lunes 09:00',vehicle:'Demo',reason:'Ejemplo',status:'pendiente'};
    data.set(key,JSON.stringify([original]));
    execute("confirm=()=>true;storageSyncIconia({key:'iconia_appointments'})");
    let writes=0;
    const read=storage.getItem;
    storage.setItem=(k,v)=>{
     writes++;
     if(failure==='lectura')storage.getItem=k=>{if(k===key)throw Error('lectura simulada');return read(k)};
     data.set(k,failure==='lectura'?v:JSON.stringify([{...original,slot:'Jueves 15:30'}]));
    };
    const row=field(panel).children[0];
    if(action==='cancelar')row.children.find(b=>b.textContent==='Cancelar solicitud de ejemplo').onclick();
    else{
     const select=row.children.at(-4);
     select.value='Martes 16:00';
     select.onchange();
     row.children.at(-3).onclick();
    }
    assert.equal(field(panel+'Conflict').hidden,false);
    assert.match(field(panel+'ConflictText').textContent,/no se pudo confirmar/i);
    assert.doesNotMatch(field(panel+'Summary').textContent,/Cambio simulado de|Cita simulada cancelada/i);
    if(failure==='lectura')assert.equal(execute('availableSlots().length'),0);
    else assert.equal(execute('appointments[0].slot'),'Jueves 15:30');
    storage.getItem=read;
    field(panel+'Refresh').onclick();
    assert.equal(field(panel+'Conflict').hidden,true);
    assert.equal(execute('JSON.stringify(appointments)'),data.get(key));
    assert.equal(writes,1);
   }
  });
 }
 test('Una segunda cita del widget conserva solo las propuestas de hora aún libres en ambos paneles',()=>{
  const {execute,field,data}=workshopProfile('Lunes a viernes, 9:00–18:00');
  const key='iconia_appointments';
  data.set(key,JSON.stringify([{id:'demo',created:'2026-01-01T10:00:00Z',slot:'Lunes 09:00',vehicle:'Demo',reason:'Ejemplo',status:'pendiente'}]));
  execute("storageSyncIconia({key:'iconia_appointments'})");
  const row=panel=>field(panel+'Bookings').children.find(r=>r.children[0]?.textContent.startsWith('Lunes 09:00'));
  const propose=(panel,time)=>{
   const select=row(panel).children.at(-4);
   select.value=time;
   select.onchange();
  };
  propose('client','Viernes 12:00');
  propose('admin','Martes 16:00');
  execute('offerAgenda()');
  field('slot').value='Martes 16:00';
  field('slot').onchange();
  field('agendaForm').onsubmit({preventDefault(){}});
  assert.deepEqual(JSON.parse(data.get(key)).map(a=>a.slot),['Lunes 09:00','Martes 16:00']);
  execute("show('admin')");
  assert.equal(row('client').children.at(-4).value,'Viernes 12:00');
  assert.match(row('admin').children.at(-2).textContent,/ya no está libre/);
  assert.equal(row('admin').children.at(-3).disabled,true);
 });
 test('Los accesos a la cita revisan cambios de otra pestaña antes de recibir el aviso',()=>{
  for(const panel of ['client','admin'])for(const action of ['LastVisit','TrialVisit']){
   for(const mode of ['movida','sustituida','cancelada']){
    const {execute,field,data}=workshopProfile('Lunes a viernes, 9:00–18:00');
    execute("createAppointment('Martes 16:00')");
    if(action==='TrialVisit')execute("window.location.hash='#tarifas';restoreSection()");
    const key='iconia_appointments',rows=JSON.parse(data.get(key));
    if(mode==='movida')rows[0].slot='Viernes 12:00';
    if(mode==='sustituida')rows[0].created='2020-01-01T10:00:00Z';
    if(mode==='cancelada')rows[0].status='cancelada';
    data.set(key,JSON.stringify(rows));
    execute("const makeNode=document.createElement;document.createElement=()=>Object.assign(makeNode(),{focus(){}})");;
    field(panel+action).onclick();
    assert.equal(execute('activeSection'),panel);
    assert.equal(data.get(key),JSON.stringify(rows));
    if(mode==='movida'){
     assert.match(field('lastVisitTime').textContent,/Viernes 12:00/);
     assert.equal(field('trialVisit').hidden,false);
    }else{
     assert.equal(field('trialVisit').hidden,true);
     assert.equal(field('lastDemoVisit').hidden,true);
     assert.match(field(panel+'BookingsConflictText').textContent,/no se pudo localizar/i);
    }
   }
  }
 });
 test('Una lectura tardía identifica la solicitud simulada sin reenviarla ni atribuirse otra cita',()=>{
  for(const mode of ['propia','otra','cancelada','duplicada','otra fecha','otra pestaña']){
   const {field,execute,data,storage}=workshopProfile('Lunes a viernes, 9:00–18:00');
   const read=storage.getItem;
   let writes=0;
   storage.setItem=(key,value)=>{
    writes++;
    const rows=JSON.parse(value);
    if(mode==='otra')rows[0].id='distinta';
    if(mode==='cancelada')rows[0].status='cancelada';
    if(mode==='duplicada')rows.push({...rows[0],slot:'Lunes 09:00'});
    if(mode==='otra fecha')rows[0].created='2020-01-01T10:00:00Z';
    data.set(key,JSON.stringify(rows));
    storage.getItem=k=>{if(k===key)throw Error('lectura interrumpida');return read(k)};
   };
   const submit=()=>field('agendaForm').onsubmit({preventDefault(){}});
   field('slot').value='Martes 16:00';
   field('slot').onchange();
   submit();
   assert.equal(field('lastDemoVisit').hidden,true);
   field('retryAgenda').onclick();
   assert.equal(field('retryAgenda').hidden,false);
   storage.getItem=read;
   if(mode==='otra pestaña')execute("storageSyncIconia({key:'iconia_appointments'})");
   else field('retryAgenda').onclick();
   const found=mode==='propia'||mode==='otra pestaña';
   assert.equal(field('lastDemoVisit').hidden,!found);
   assert.equal(field('trialVisit').hidden,!found);
   if(found){
    assert.match(field('lastVisitTime').textContent,/simulada.*Martes 16:00.*no.*reenviar/i);
    assert.equal(field('agendaBox').hidden,true);
    assert.equal(execute('booking'),0);
   }
   submit();
   assert.equal(writes,1);
  }
 });
 test('Una segunda solicitud sin confirmar no enlaza a la cita anterior desde el widget ni tarifas',()=>{
  for(const mode of ['sustituida','cancelada','ausente','confirmada']){
   const {field,execute,data,storage}=workshopProfile('Lunes a viernes, 9:00–18:00');
   const key='iconia_appointments';
   const submit=slot=>{
    field('slot').value=slot;
    field('slot').onchange();
    field('agendaForm').onsubmit({preventDefault(){}});
   };
   submit('Martes 16:00');
   assert.match(field('lastVisitTime').textContent,/Martes 16:00/);
   const first=JSON.parse(data.get(key))[0];
   execute('offerAgenda()');
   let writes=0;
   storage.setItem=(k,v)=>{
    assert.equal(k,key);
    writes++;
    const rows=JSON.parse(v);
    if(mode==='sustituida')rows[1].id='otra';
    if(mode==='cancelada')rows[1].status='cancelada';
    if(mode==='ausente')rows.pop();
    data.set(k,JSON.stringify(rows));
   };
   submit('Viernes 12:00');
   const failed=mode!=='confirmada';
   if(failed)assert.match(field('agendaStatus').textContent,/No se pudo confirmar/);
   for(const refresh of [false,true]){
    if(refresh)execute("storageSyncIconia({key:'iconia_appointments'})");
    assert.equal(field('lastDemoVisit').hidden,failed);
    assert.equal(field('trialVisit').hidden,failed);
    if(failed)assert.equal(field('lastVisitTime').textContent,'');
    else assert.match(field('lastVisitTime').textContent,/Viernes 12:00/);
    assert.equal(field('viewDemoBookings').hidden,false);
   }
   assert.deepEqual(JSON.parse(data.get(key))[0],first);
   assert.equal(writes,1);
  }
 });
 test('El widget comprueba la identidad de la cita después de guardar y no repite la escritura',()=>{
  for(const mode of ['sustituida','ilegible','otra hora','otra fecha']){
   const {field,execute,data,storage}=workshopProfile();
   let writes=0;
   const read=storage.getItem;
   storage.setItem=(key,value)=>{
    writes++;
    const rows=JSON.parse(value);
    if(mode==='otra fecha')rows[0].created='2020-01-01T10:00:00Z';
    if(mode==='sustituida')rows[0].id='otra-solicitud';
    if(mode==='ilegible')storage.getItem=()=>{throw Error('lectura simulada')};
    if(mode==='otra hora')rows.push({...rows[0],slot:'Lunes 09:00',id:'otra-solicitud'});
    data.set(key,JSON.stringify(rows));
   };
   field('slot').value='Martes 16:00';field('slot').onchange();
   field('agendaForm').onsubmit({preventDefault(){}});
   const result=field('messages').children.at(-1).textContent;
   if(mode==='otra hora'){
    assert.match(result,/SIMULADA guardada/);
    assert.equal(execute('appointments.length'),2);
   }else{
    assert.match(result,/no se pudo confirmar/i);
    assert.equal(field('agendaStatus').textContent,result);
    assert.equal(field('agendaBox').hidden,false);
    assert.equal(field('bookBtn').disabled,true);
    assert.equal(field('lastDemoVisit').hidden,true);
   }
   storage.getItem=read;
   execute("show('client')");
   assert.equal(execute('availableSlots().length'),0);
   assert.equal(field('clientBookings').childElementCount,mode==='otra hora'?2:1);
   assert.equal(writes,1);
   assert.equal(JSON.parse(data.get('iconia_appointments'))[0].id==='otra-solicitud',mode==='sustituida');
  }
 });
 test('Límite de la demo local: dos perfiles independientes pueden simular el mismo turno',()=>{
  const first=workshopProfile();
  function simulate({field,execute,data}){
   assert.equal(execute('appointments.length'),0);
   assert.deepEqual(Array.from(execute('availableSlots()')),['Martes 16:00']);
   field('slot').value='Martes 16:00';field('slot').onchange();
   field('agendaForm').onsubmit({preventDefault(){}});
   assert.match(field('messages').children.at(-1).textContent,/SIMULADA guardada/);
   assert.equal(JSON.parse(data.get('iconia_appointments')).length,1);
   assert.equal(execute('availableSlots().length'),0);
   for(const panel of ['client','admin']){
    execute("show('"+panel+"')");
    assert.equal(field(panel+'Bookings').childElementCount,1);
   }
  }
  simulate(first);
  const second=workshopProfile();
  assert.equal(second.data.has('iconia_appointments'),false);
  simulate(second);
  assert.equal(first.execute('appointments.length'),1);
  assert.match(html,/id="localAgendaScope">[^<]*otro navegador/i);
  assert.match(html,/id="bookBtn" aria-describedby="localAgendaScope"/);
 });
 test('Cliente verifica el horario al guardar antes de anunciarlo y conserva la edición si hay conflicto',()=>{
  for(const mode of ['otra pestaña','ilegible','sin escritura']){
   const {execute,field,data,storage}=workshopProfile();
   execute("FormData=function(form){return Object.entries(form.elements).map(([k,f])=>[k,f.value])};confirm=()=>false");
   const form=field('config'),submit=()=>form.onsubmit({target:form,preventDefault(){}});
   const key='iconia_config',read=storage.getItem;
   form.elements.hours.value='Viernes de 9 a 13';
   form.oninput();
   let writes=0;
   storage.setItem=(k,v)=>{
    writes++;
    if(mode==='otra pestaña')data.set(k,JSON.stringify({...JSON.parse(v),hours:'Lunes de 9 a 12'}));
    if(mode==='ilegible')storage.getItem=k=>{if(k===key)throw Error('lectura simulada');return read(k)};
   };
   submit();
   assert.match(field('configStatus').textContent,/no se pudo confirmar/i);
   assert.equal(form.elements.hours.value,'Viernes de 9 a 13');
   assert.equal(form.elements.name.value,'Taller ficticio');
   assert.equal(execute('configNeedsWarning'),true);
   assert.deepEqual(Array.from(execute('availableSlots()')),mode==='ilegible'?[]:
    mode==='otra pestaña'?['Lunes 09:00','Lunes 11:30']:['Martes 16:00']);
   storage.getItem=read;
   submit();
   assert.equal(writes,1);
   assert.equal(form.elements.hours.value,'Viernes de 9 a 13');
  }
 });
 test('Cliente no restaura un horario retirado ni sobrescribe campos incompletos sin revisión',()=>{
  const key='iconia_config';
  const workshop={name:'Taller ficticio',hours:'Martes de 15 a 18',services:'Diagnóstico',contact:'Ejemplo'};
  for(const replacement of [undefined,JSON.stringify({...workshop,hours:''}),'{' ]){
   const nodes={},field=id=>nodes[id]??=new Element();
   const data=new Map([[key,JSON.stringify(workshop)]]);
   const app=vm.createContext({
    document:{getElementById:field,createElement:()=>new Element(),querySelectorAll:()=>[]},
    window:{location:{hash:'#/client'},addEventListener(){},removeEventListener(){}},
    localStorage:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)},
    FormData:function(form){return Object.entries(form.elements).map(([k,f])=>[k,f.value])},
    confirm:()=>false,navigator:{},console
   });
   vm.runInContext(html.match(/<script>([\s\S]*?)<\/script>/)[1],app);
   const form=field('config'),submit=()=>form.onsubmit({target:form,preventDefault(){}});
   form.elements.services.value='Revisión ficticia';form.oninput();
   if(replacement===undefined)data.delete(key);else data.set(key,replacement);
   submit();
   assert.equal(data.get(key),replacement);
   assert.match(field('configStatus').textContent,/otra pestaña/);
   assert.equal(form.elements.services.value,'Revisión ficticia');
   assert.notEqual(form.elements.hours.value,workshop.hours);
   for(const k of ['name','contact'])if(!form.elements[k].value)form.elements[k].value=workshop[k];
   form.elements.hours.value='Viernes de 10 a 14';form.oninput();
   submit();
   assert.equal(data.get(key),replacement);
   app.confirm=()=>true;submit();
   assert.equal(JSON.parse(data.get(key)).hours,'Viernes de 10 a 14');
   assert.equal(JSON.parse(data.get(key)).services,'Revisión ficticia');
  }
 });
 test('Una configuración incompleta bloquea turnos hasta reparar el taller sin perder citas',()=>{
  const existing={slot:'Lunes 09:00',vehicle:'Demo',reason:'Ejemplo',status:'pendiente'};
  const valid={name:'Taller ficticio',hours:'Lunes de 9 a 14',services:'Revisión',contact:'Ejemplo'};
  for(const broken of [JSON.stringify({...valid,contact:'  '}),JSON.stringify({...valid,name:''}),
                       JSON.stringify({...valid,services:null}),JSON.stringify({...valid,hours:[valid.hours]}),'null','{']){
   const nodes={},field=id=>nodes[id]??=new Element();
   const data=new Map([['iconia_config',broken],['iconia_appointments',JSON.stringify([existing])]]);
   const app=vm.createContext({
    document:{getElementById:field,createElement:()=>new Element(),querySelectorAll:()=>[]},
    window:{location:{hash:'#/client'},addEventListener(){},removeEventListener(){}},
    localStorage:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)},
    FormData:function(form){return Object.entries(form.elements).map(([k,f])=>[k,f.value])},
    confirm:()=>true,navigator:{},console
   });
   const execute=code=>vm.runInContext(code,app);
   execute(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
   assert.match(execute("show('demo');offerAgenda()"),/configuración.*Cliente/i);
   assert.equal(field('slot').disabled,true);
   assert.equal(execute('availableSlots().length'),0);
   assert.match(execute("createAppointment('Lunes 11:30')"),/configuración.*Cliente/i);
   assert.equal(data.get('iconia_config'),broken);
   execute("show('client')");
   const form=field('config');
   for(const [k,v] of Object.entries(valid))form.elements[k].value=v;
   form.oninput();form.onsubmit({target:form,preventDefault(){}});
   assert.deepEqual(field('slot').children.map(o=>o.value),['','Lunes 11:30']);
   for(const panel of ['clientBookings','adminBookings']){
    assert.match(field(panel+'Summary').textContent,/Horarios libres: 1/);
   }
   data.set('iconia_config',broken);
   assert.match(execute("createAppointment('Lunes 11:30')"),/configuración.*Cliente/i);
   execute("storageSyncIconia({key:'iconia_config'})");
   assert.equal(field('slot').disabled,true);
   assert.equal(data.get('iconia_appointments'),JSON.stringify([existing]));
  }
 });
 test('Recomprobar la agenda del widget excluye el turno ocupado sin repetir el envío',()=>{
  const {execute,field,data,storage}=workshopProfile();
  const key='iconia_appointments';
  let writes=0;
  storage.setItem=()=>{writes++};
  field('slot').value='Martes 16:00';
  field('slot').onchange();
  data.set(key,'{');
  field('agendaForm').onsubmit({preventDefault(){}});
  const retry=field('retryAgenda');
  assert.equal(retry.hidden,false);
  retry.onclick();
  assert.equal(retry.hidden,false);
  assert.equal(field('slot').disabled,true);
  data.set(key,JSON.stringify([{slot:'Martes 16:00',vehicle:'Demo',reason:'Ejemplo',status:'pendiente'}]));
  retry.onclick();
  assert.equal(retry.hidden,true);
  assert.equal(field('bookBtn').disabled,true);
  assert.equal(field('slot').value,'');
  assert.ok(!field('slot').children.some(o=>o.value==='Martes 16:00'));
  assert.equal(execute('appointments.length'),1);
  assert.match(field('trialAgenda').textContent,/Sin huecos/);
  assert.equal(writes,0);
 });
 test('Una agenda dañada al abrir la demo no ofrece citas ni bloquea los paneles',()=>{
  const existing={slot:'Lunes 09:00',vehicle:'Demo',reason:'Ejemplo',status:'pendiente'};
  for(const broken of ['[null]','{','null','{}',JSON.stringify([existing,existing]),'error']){
   let raw=broken,writes=0;
   const nodes={},field=id=>nodes[id]??=new Element();
   const app=vm.createContext({
    document:{getElementById:field,createElement:()=>new Element(),querySelectorAll:()=>[]},
    window:{location:{hash:'#/client'},addEventListener(){},removeEventListener(){}},
    localStorage:{getItem(key){
     if(key!=='iconia_appointments')return null;
     if(raw==='error')throw Error('lectura fallida');
     return raw;
    },setItem(){writes++}},navigator:{},console
   });
   const execute=code=>vm.runInContext(code,app);
   execute(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
   execute("show('admin');show('demo');offerAgenda()");
   for(const id of ['clientBookingsSummary','adminBookingsSummary','schedulePreview','agendaStatus']){
    assert.match(field(id).textContent,/Agenda simulada no disponible/);
   }
   assert.equal(field('slot').disabled,true);
   assert.equal(field('bookBtn').disabled,true);
   assert.equal(execute('availableSlots().length'),0);
   raw=JSON.stringify([existing]);
   execute("show('client');show('demo')");
   assert.equal(field('slot').disabled,false);
   assert.ok(!field('slot').children.some(o=>o.value===existing.slot));
   assert.equal(field('clientBookings').childElementCount,1);
   assert.equal(field('adminBookings').childElementCount,1);
   // La misma avería puede llegar mientras ya se está eligiendo una hora.
   raw=broken;
   execute("storageSyncIconia({key:'iconia_appointments',newValue:'dato'})");
   assert.equal(field('slot').disabled,true);
   assert.equal(field('bookBtn').disabled,true);
   assert.match(field('agendaStatus').textContent,/Agenda simulada no disponible/);
   assert.equal(execute('appointments.length'),1);
   assert.equal(execute('availableSlots().length'),0);
   assert.match(execute('offerAgenda()'),/Agenda simulada no disponible/);
   raw=JSON.stringify([existing]);
   execute("storageSyncIconia({key:'iconia_appointments',newValue:'dato'})");
   assert.equal(field('slot').disabled,false);
   assert.ok(!field('slot').children.some(o=>o.value===existing.slot));
   assert.equal(field('clientBookings').childElementCount,1);
   assert.equal(field('adminBookings').childElementCount,1);
   assert.equal(writes,0);
  }
 });
 // Recorrido de empresa en un navegador simulado aislado, sin abrir correo real.
 {
  const nodes={},field=id=>nodes[id]??=new Element(),data=new Map();
  // Mantener el botón que recibe el manejador al construir cada tarjeta.
  class DemoNode extends Element{
   querySelector(selector){
    if(selector==='button'&&this.innerHTML?.includes('<button'))return this.planButton??=new Element();
    return super.querySelector(selector);
   }
  }
  const app=vm.createContext({
   document:{getElementById:field,createElement:()=>new DemoNode(),querySelectorAll:()=>[]},
   window:{location:{},addEventListener(){},removeEventListener(){}},
   localStorage:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)},
   FormData:function(form){return Object.entries(form.elements).map(([k,f])=>[k,f.value])},
   navigator:{},console
  });
  let resetNotice;
  field('resetChat').addEventListener=(type,fn)=>{if(type==='click')resetNotice=fn};
  const execute=code=>vm.runInContext(code,app);
  execute(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
  const submit=id=>field(id).onsubmit({target:field(id),preventDefault(){}});
  execute("show('client')");
  const form=field('config');
  form.elements.name.value='Taller de ejemplo';
  form.elements.hours.value='Martes de 15 a 18';
  form.oninput();submit('config');
  execute("show('home')");
  const widget=field('workshopWidget'),panel=field('workshopPanel'),demo=field('demo');
  const opener=field('previewWorkshop');
  for(const container of [demo,widget]){
   container.append=node=>{node.parentNode=container};
  }
  demo.append(panel);
  widget.showModal=()=>{widget.open=true};
  widget.close=()=>{widget.open=false};
  test('Tarifas permite revisar el taller y volver al widget sin crear citas ni perder el borrador',()=>{
   const before=Array.from(data),url=app.window.location.href;
   const client=html.split('id="configStatus"')[1].split('id="clientAgendaTitle"')[0];
   assert.match(client,/<a class="comparePlans" id="returnToTrial" href="#tarifas">/);
   assert.equal(field('messages').childElementCount,0);
   const visitPlans=()=>{app.window.location.hash='#tarifas';execute('restoreSection()')};
   visitPlans();
   field('reviewTrial').onclick();
   assert.equal(execute('activeSection'),'client');
   const hours=form.elements.hours,original=hours.value;
   hours.value='Lunes de 9 a 14';form.oninput();
   visitPlans();
   assert.match(field('trialAgenda').textContent,/sin guardar/i);
   field('tryBeforeSignup').onclick();
   assert.equal(widget.open,true);
   assert.match(field('workshopCurrentHours').textContent,/Martes de 15 a 18/);
   field('closeWorkshop').onclick();
   field('reviewTrial').onclick();
   assert.equal(hours.value,'Lunes de 9 a 14');
   assert.equal(execute('appointments.length'),0);
   assert.equal(app.window.location.href,url);
   assert.deepEqual(Array.from(data),before);
   hours.value=original;form.oninput();
   execute("show('home')");
  });
  test('El widget reutiliza el taller sin salir de Inicio',()=>{
   assert.match(html,/id="workshopChanged" hidden/);
   assert.match(html,/id="workshopCurrentHours"/);
   assert.match(html,/<button [^>]*id="previewWorkshop"[^>]*aria-controls="workshopWidget"/);
   assert.match(html,/<dialog id="workshopWidget" aria-labelledby="widgetTitle" aria-describedby="widgetGuide">/);
   assert.equal(html.split('id="workshopPanel"').length,2);
   const previousCount=field('messages').childElementCount;
   opener.onclick();
   assert.equal(field('messages').childElementCount,previousCount);
   assert.ok(field('messages').childElementCount);
   assert.equal(widget.open,true);
   assert.match(field("workshopCurrentHours").textContent,/Martes de 15 a 18/);
   assert.equal(panel.parentNode,widget);
   assert.equal(app.window.location.hash,'#/home');
   assert.equal(field('botname').textContent,'Taller de ejemplo');
   field('question').value='Horario';
   field('closeWorkshop').onclick();
   assert.equal(widget.open,false);
   assert.equal(panel.parentNode,demo);
   opener.onclick();
   assert.equal(field('question').value,'Horario');
   widget.close();widget.onclose();
   assert.equal(panel.parentNode,demo);
   opener.onclick();
  });
  for(const q of ['Horario','Quiero cita','No sé']){
   field('question').value=q;
   await submit('chat');
   if(q==='Horario')assert.match(field('messages').children.at(-1).textContent,/Martes de 15 a 18/);
  }
  assert.equal(field('agendaBox').hidden,false);
  test('El widget ofrece solo los huecos dentro del horario guardado',()=>{
   assert.deepEqual(field('slot').children.map(o=>o.value),['','Martes 16:00']);
   assert.match(execute("createAppointment('Lunes 09:00')"),/no está disponible/);
   assert.equal(execute('appointments.length'),0);
  });
  field('slot').value='Martes 16:00';field('slot').onchange();
  test('El widget exige volver a elegir hora si otra pestaña renombra el taller',()=>{
   const saved=data.get('iconia_config'),slot=field('slot');
   const change=patch=>{
    data.set('iconia_config',JSON.stringify({...JSON.parse(saved),...patch}));
    execute("syncConfigForm({key:'iconia_config'})");
   };
   change({services:'Revisión de ejemplo'});
   assert.equal(slot.value,'Martes 16:00');
   change({name:'Otro nombre ficticio'});
   assert.equal(field('botname').textContent,'Otro nombre ficticio');
   assert.equal(slot.value,'');
   assert.equal(field('bookBtn').disabled,true);
   assert.match(field('agendaStatus').textContent,/nombre del taller/i);
   submit('agendaForm');
   assert.equal(data.has('iconia_appointments'),false);
   change({});
   slot.value='Martes 16:00';slot.onchange();
   assert.equal(field('bookBtn').disabled,false);
   assert.equal(field('agendaStatus').textContent,'');
  });
  test('La demo no sobrescribe una agenda ilegible, incompleta o con turnos duplicados',()=>{
   const key='iconia_appointments',read=app.localStorage.getItem;
   const prior={slot:'Lunes 09:00',status:'pendiente',vehicle:'Demo',reason:'Ejemplo'};
   const cases=['{','null','{}','[null]',JSON.stringify([{slot:prior.slot,status:prior.status}]),
    JSON.stringify([prior,prior]),JSON.stringify([prior])];
   for(const raw of cases){
    data.set(key,raw);
    try{
     if(raw===cases.at(-1))app.localStorage.getItem=k=>{
      if(k===key)throw Error('lectura no disponible');
      return read(k);
     };
     submit('agendaForm');
     assert.equal(data.get(key),raw);
     assert.equal(execute('appointments.length'),0);
     assert.match(field('agendaStatus').textContent,/No se pudo comprobar/);
     assert.match(field('messages').children.at(-1).textContent,/No se pudo comprobar/);
     assert.equal(field('slot').disabled,true);
     assert.equal(field('bookBtn').disabled,true);
     assert.equal(field('retryAgenda').hidden,false);
     assert.equal(field('agendaBox').hidden,false);
    }finally{
     app.localStorage.getItem=read;
     data.delete(key);
     field('retryAgenda').onclick();
     assert.equal(field('retryAgenda').hidden,true);
     assert.equal(field('slot').value,'');
     assert.equal(field('bookBtn').disabled,true);
     field('slot').value='Martes 16:00';
     field('slot').onchange();
    }
   }
  });
  test('Un fallo de guardado deja libre el turno y permite reintentar desde el widget',()=>{
   const before=Array.from(data),write=app.localStorage.setItem;
   try{
    app.localStorage.setItem=()=>{throw Error('quota')};
    submit('agendaForm');
    assert.match(field('messages').children.at(-1).textContent,/No se pudo guardar/);
    assert.match(field('agendaStatus').textContent,/No se pudo guardar/);
    assert.equal(field('agendaBox').hidden,false);
    assert.equal(field('slot').value,'Martes 16:00');
    assert.equal(field('bookBtn').disabled,false);
    assert.equal(execute('appointments.length'),0);
    assert.deepEqual(Array.from(execute('availableSlots()')),['Martes 16:00']);
    assert.deepEqual(Array.from(data),before);
   }finally{
    app.localStorage.setItem=write;
   }
  });
  submit('agendaForm');
  test('El reintento guarda una sola cita aunque se repita el envío',()=>{
   submit('agendaForm');
   assert.equal(field('agendaBox').hidden,true);
   const saved=JSON.parse(data.get('iconia_appointments'));
   assert.equal(saved.length,1);
   assert.equal(saved[0].slot,'Martes 16:00');
  });
  test('Al recargar se conserva la cita del widget en los dos paneles y el turno sigue ocupado',()=>{
   const before=Array.from(data);
   for(const panel of ['client','admin']){
    const nodes={},node=id=>nodes[id]??=new Element();
    const fresh=vm.createContext({
     document:{getElementById:node,createElement:()=>new Element(),querySelectorAll:()=>[]},
     window:{location:{hash:'#/'+panel},addEventListener(){},removeEventListener(){}},
     localStorage:app.localStorage,navigator:{},console
    });
    vm.runInContext(html.match(/<script>([\s\S]*?)<\/script>/)[1],fresh);
    const list=node(panel+'Bookings');
    assert.equal(list.childElementCount,1);
    assert.equal(list.children[0].children[0].textContent,'Martes 16:00 · SIMULADA');
    vm.runInContext("show('demo');offerAgenda()",fresh);
    assert.equal(node('botname').textContent,'Taller de ejemplo');
    assert.equal(node('slot').disabled,true);
    assert.equal(vm.runInContext('availableSlots().length',fresh),0);
    assert.equal(node('trialVisit').hidden,true);
    assert.equal(node('trialHistory').hidden,false);
    node('reviewTrialHistory').onclick();
    assert.equal(node('clientBookings').childElementCount,1);
    assert.deepEqual(Array.from(data),before);
   }
  });
  test('Taller ficticio: configuración, consulta, cita en ambos paneles y solicitud sin alta',()=>{
   assert.equal(field('botname').textContent,'Taller de ejemplo');
   assert.match(field('messages').children.at(-1).textContent,/SIMULADA/);
   field('viewDemoBookings').onclick();
   assert.equal(widget.open,false);
   assert.equal(panel.parentNode,demo);
   assert.equal(app.window.location.hash,'#/client');
   assert.equal(field('clientBookings').childElementCount,1);
   execute("show('admin')");
   assert.equal(field('adminBookings').childElementCount,1);
   execute("show('home');requestPlan('Básico',15)");
   const link=new URL(app.window.location.href);
   assert.equal(link.protocol,'mailto:');
   assert.equal(link.searchParams.get('body'),field('planText').value);
   assert.doesNotMatch(field('planText').value,/Taller de ejemplo|Martes de 15 a 18/);
   assert.equal(execute('leads.length'),0);
   const guide=html.split('id="tallerGuide"')[1]?.split('</details>')[0];
   assert.ok(guide,'Falta el recorrido del taller');
   for(const page of ['client','demo','admin'])assert.ok(guide.includes("show('"+page+"')"));
   assert.match(guide,/sin alta ni cobros/i);
  });
  test('La demo distingue las reglas de la IA opcional antes de elegir un plan',()=>{
   assert.match(html.slice(0,html.indexOf('class="actions"><details class="sectorPicker"')),/demos por sector usan respuestas programadas/);
   const offer=html.slice(html.indexOf('id="beforeSignup"'),html.indexOf('id="plans"'));
   assert.match(offer,/demo móvil usa respuestas programadas/);
   assert.match(offer,/IA local es opcional y experimental/);
   assert.match(offer,/Elegir un plan no activa un servicio de IA/);
  });
  test('Preparar el alta por objetivo no cambia los datos ni inicia el contacto',()=>{
   const before=Array.from(data),draft=field('planText').value;
   const goal=field('trialGoal'),guide=field('trialGuide');
   for(const [value,expected] of [['questions',/desconoce un precio/],['visits',/dos dispositivos/],['handoff',/equipo correcto/],['',/no envía tu elección/]]){
    goal.value=value;
    goal.onchange();
    assert.match(guide.textContent,expected);
    assert.equal(field('planText').value,draft);
    assert.deepEqual(Array.from(data),before);
   }
  });
  test('El acceso directo a tarifas explica el alta antes de elegir un plan',()=>{
   const start=html.indexOf('id="tarifas"'),end=html.indexOf('id="plans"');
   assert.ok(start>=0&&end>start);
   const notice=html.slice(start,end);
   assert.match(notice,/id="beforeSignup"/);
   assert.match(notice,/sin alta ni cobros/i);
   assert.match(notice,/solo se envía si/i);
   assert.match(notice,/datos de clientes/i);
   assert.match(notice,/no se sincroniza entre dispositivos/i);
   assert.match(notice,/no se instala en tu web/i);
   assert.match(notice,/no crea una cuenta/i);
   assert.match(notice,/antes de activar.*privacidad/i);
   assert.doesNotMatch(notice.replace('<div id="trialVisit" hidden>','').replace('<div id="trialHistory" hidden>',''),/<details| hidden|mailto:/);
  });
  test('Los tres planes preparan solo el borrador esperado en el navegador simulado',()=>{
   const before=Array.from(data);
   const plans=[['Básico',15],['Profesional',25],['Premium',50]];
   const cards=field('plans').children;
   assert.equal(cards.length,plans.length);
   for(const [index,[name,price]] of plans.entries()){
    const card=cards[index];
    assert.ok(card.innerHTML.includes('<h2>'+name+'</h2>'));
    assert.ok(card.innerHTML.includes(price+' €<span>/mes</span>'));
    app.window.location.href='';
    card.querySelector('button').onclick();
    assert.equal(field('contactPlan').hidden,false);
    const link=new URL(app.window.location.href);
    assert.equal(link.protocol,'mailto:');
    assert.deepEqual([...link.searchParams.keys()].sort(),['body','subject']);
    assert.ok(link.searchParams.get('subject').includes(name));
    const message=link.searchParams.get('body');
    assert.ok(message.includes(name+' · '+price+' €/mes'));
    assert.equal(message,field('planText').value);
    assert.equal(field('openMail').href,link.href);
    assert.doesNotMatch(decodeURIComponent(link.search),/Taller de ejemplo|Martes de 15 a 18|Martes 16:00|Quiero cita/i);
    assert.equal(execute('leads.length'),0);
    assert.deepEqual(Array.from(data),before);
   }
  });
  test('Tarifas solo devuelve enlaces a los siete ejemplos sin copiar parámetros',()=>{
   const before=Array.from(data),origin=field('sectorReturn');
   for(const route of ['taller','peluqueria','restaurante','lavadero','estetica','academia','otro']){
    app.window.location.hash='#tarifas/'+route;execute('restoreSection()');
    assert.equal(origin.children.length,1);
    assert.equal(origin.children[0].href,'./movil/#/'+route);
   }
   for(const extra of ['','/constructor','/otro?texto=ficticio','/taller/extra','/../']){
    app.window.location.hash='#tarifas'+extra;execute('restoreSection()');
    assert.equal(origin.children.length,0);
   }
   assert.deepEqual(Array.from(data),before);
  });
  test('Cliente y las agendas conservan solo el sector válido al comparar planes',()=>{
   const ids=['returnToTrial','viewDemoBookingsPlans','clientBookingsPlans','adminBookingsPlans'];
   const before=Array.from(data);
   for(const hash of ['#tarifas/restaurante','#tarifas/restaurante/extra','#tarifas/academia','#tarifas']){
    app.window.location.hash=hash;execute('restoreSection()');
    const target=hash.endsWith('/extra')?'#tarifas':hash;
    let prevented=false;
    field('viewDemoBookingsPlans').onclick({preventDefault(){prevented=true}});
    assert.equal(prevented,hash===target);
    app.window.location.hash='#/client';execute('restoreSection()');
    for(const id of ids)assert.equal(field(id).getAttribute('href'),target);
   }
   assert.deepEqual(Array.from(data),before);
  });
  test('Tarifas orienta al taller sin revelar datos ni enviar la solicitud',()=>{
   const before=Array.from(data),url=app.window.location.href;
   const status=field('trialAgenda'),hours=form.elements.hours;
   app.window.location.hash='#tarifas';execute('restoreSection()');
   assert.match(status.textContent,/sin huecos/i);
   assert.doesNotMatch(status.textContent,/Taller de ejemplo|Martes|16:00/i);
   field('trialGoal').value='visits';
   field('trialGoal').onchange();
   assert.doesNotMatch(field('trialGuide').textContent,/Quiero cita/);
   field('trialGoal').value='';
   field('trialGoal').onchange();
   let focused=false;hours.focus=()=>{focused=true};
   field('reviewTrial').onclick();
   assert.ok(focused);
   assert.equal(execute('activeSection'),'client');
   const original=hours.value;
   hours.value='Lunes de 9 a 14';form.oninput();
   assert.match(status.textContent,/sin guardar/i);
   assert.equal(app.window.location.href,url);
   assert.deepEqual(Array.from(data),before);
   hours.value=original;form.oninput();
   assert.match(status.textContent,/sin huecos/i);
  });
  test('La guía del widget respeta el borrador y solo aparece desde tarifas',()=>{
   const launch=field('tryBeforeSignup'),goal=field('trialGoal'),hint=field('widgetGuide');
   launch.focus=opener.focus=()=>{};
   const original=field('question').value;
   field('question').value='Borrador ficticio';
   for(const [choice,expected] of [['questions',/Horario/],['visits',/Sin huecos de ejemplo/],['handoff',/correo de IconIA/]]){
    goal.value=choice;
    launch.onclick({currentTarget:launch});
    assert.equal(hint.hidden,false);
    assert.match(hint.textContent,expected);
    assert.equal(field('question').value,'Borrador ficticio');
    field('closeWorkshop').onclick();
   }
   opener.onclick({currentTarget:opener});
   assert.equal(hint.hidden,true);
   field('closeWorkshop').onclick();
   field('question').value=original;
   goal.value='';
  });
  test('Desde tarifas se prueba el taller sin abrir el correo ni trasladar la consulta móvil',()=>{
   const before=Array.from(data),url=app.window.location.href;
   const notice=html.split('id="beforeSignup"')[1].split('id="plans"')[0];
   assert.match(notice,/id="tryBeforeSignup"[^>]+aria-controls="workshopWidget"/);
   assert.match(notice,/no se transfiere/i);
   app.window.location.hash='#tarifas';execute('restoreSection()');
   field('tryBeforeSignup').onclick();
   assert.equal(widget.open,true);
   assert.equal(panel.parentNode,widget);
   assert.equal(field('botname').textContent,'Taller de ejemplo');
   field('closeWorkshop').onclick();
   assert.equal(widget.open,false);
   assert.equal(app.window.location.hash,'#tarifas');
   assert.equal(app.window.location.href,url);
   assert.deepEqual(Array.from(data),before);
  });
  test('Widget y paneles llevan a tarifas sin enviar datos y permiten volver a la agenda',()=>{
   const before=Array.from(data),url=app.window.location.href;
   for(const id of ['viewDemoBookingsPlans','clientBookingsPlans','adminBookingsPlans']){
    assert.ok(html.includes('id="'+id+'" href="#tarifas" hidden'));
    assert.equal(field(id).hidden,false);
   }
   let focused=0,scrolled=0;
   field('tarifas').focus=()=>focused++;
   field('tarifas').scrollIntoView=()=>scrolled++;
   app.window.location.hash='#/admin';execute('restoreSection()');
   app.window.location.hash='#tarifas';execute('restoreSection()');
   assert.equal(execute('activeSection'),'home');
   opener.onclick();
   let prevented=false;
   field('viewDemoBookingsPlans').onclick({preventDefault(){prevented=true}});
   assert.ok(prevented);
   assert.equal(widget.open,false);
   assert.equal(focused,2);assert.equal(scrolled,2);
   assert.equal(app.window.location.href,url);
   app.window.location.hash='#/admin';execute('restoreSection()');
   assert.equal(field('adminBookings').childElementCount,1);
   assert.deepEqual(Array.from(data),before);
  });
  test('Repetir la demo con el martes ocupado permite revisar el horario sin cancelar la cita',()=>{
   execute("show('home')");
   opener.onclick();
   execute('offerAgenda()');
   const review=field('reviewWorkshopHours'),before=Array.from(data);
   assert.equal(review.hidden,false);
   assert.match(field('agendaStatus').textContent,/Lunes 09:00/);
   assert.doesNotMatch(field('agendaStatus').textContent,/Cancela/);
   assert.equal(field('slot').disabled,true);
   const hours=form.elements.hours;
   let focused=false;hours.focus=()=>{focused=true};
   review.onclick();
   assert.ok(focused);
   assert.equal(widget.open,false);
   assert.equal(execute('activeSection'),'client');
   assert.match(field('schedulePreview').textContent,/Lunes a viernes de 9 a 18/);
   assert.equal(hours.value,'Martes de 15 a 18');
   assert.deepEqual(Array.from(data),before);
   setHours('Lunes a viernes de 9 a 18');
   execute("show('demo')");
   assert.match(field('trialAgenda').textContent,/Hay huecos para simular/);
   assert.equal(review.hidden,true);
   assert.equal(field('agendaBox').hidden,false);
   assert.ok(field('slot').children.some(o=>o.value==='Lunes 09:00'));
   assert.ok(!field('slot').children.some(o=>o.value==='Martes 16:00'));
   assert.equal(data.get('iconia_appointments'),new Map(before).get('iconia_appointments'));
   execute("show('client')");
   setHours('Martes de 15 a 18');
  });
  test('Un horario mal escrito avisa también de la cita afectada antes de guardar',()=>{
   const before=Array.from(data),original=app.confirm;
   let prompt='';
   try{
    app.confirm=message=>{prompt=message;return false};
    setHours('Martes de 15 a 18 / error');
    assert.match(prompt,/bloque 2/);
    assert.match(prompt,/Martes 16:00/);
    assert.deepEqual(Array.from(data),before);
    assert.match(field('configStatus').textContent,/Sin guardar/);
   }finally{
    app.confirm=original;
    form.elements.hours.value=execute('cfg.hours');form.oninput();
   }
  });
  test('Cancelar la reducción de horario conserva cita, configuración y borrador',()=>{
   execute("show('client')");
   const before=Array.from(data),original=app.confirm;
   let prompt='';
   try{
    app.confirm=message=>{prompt=message;return false};
    setHours('Lunes de 9 a 12');
    assert.match(prompt,/Martes 16:00/);
    assert.deepEqual(Array.from(data),before);
    assert.equal(form.elements.hours.value,'Lunes de 9 a 12');
    assert.match(field('schedulePreview').textContent,/Sin guardar/);
   }finally{
    app.confirm=original;
    form.elements.hours.value=execute('cfg.hours');form.oninput();
   }
  });
  test('Cliente detiene el guardado si otra pestaña libera la hora durante el aviso',()=>{
   const key='iconia_appointments',saved=data.get(key),config=data.get('iconia_config'),original=app.confirm;
   try{
    app.confirm=()=>{
     const changed=JSON.parse(saved);
     changed.find(a=>a.slot==='Martes 16:00').status='cancelada';
     data.set(key,JSON.stringify(changed));
     return true;
    };
    setHours('Lunes de 9 a 12');
    assert.match(field('configStatus').textContent,/agenda cambió/);
    assert.equal(data.get('iconia_config'),config);
    assert.notEqual(data.get(key),saved);
   }finally{
    data.set(key,saved);app.confirm=original;
    form.elements.hours.value=execute('cfg.hours');form.oninput();
   }
  });
  test('Cliente anticipa el efecto del horario sin modificar la agenda ni la configuración',()=>{
   execute("show('client')");
   const preview=field('schedulePreview'),before=Array.from(data);
   assert.match(preview.textContent,/Todos los huecos están ocupados/);
   form.elements.hours.value='Lunes de 9 a 12';
   form.oninput();
   assert.match(preview.textContent,/Sin guardar/);
   assert.match(preview.textContent,/Lunes 09:00, Lunes 11:30/);
   assert.match(preview.textContent,/Fuera del horario: 1/);
   assert.equal(execute('availableSlots().length'),0);
   assert.deepEqual(Array.from(data),before);
   app.confirm=()=>true;
   let focused=false;form.elements.hours.focus=()=>{focused=true};
   field('undo-hours').onclick();
   assert.ok(focused);
   assert.doesNotMatch(preview.textContent,/Sin guardar/);
   assert.match(preview.textContent,/Todos los huecos están ocupados/);
  });
  test('Agenda combina horarios por día sin repetir turnos ni omitir errores',()=>{
   const parse=value=>execute('workshopHours('+JSON.stringify(value)+')');
   const hours='Martes de 15 a 18 / Lunes de 9 a 11:30 / Martes de 16 a 17';
   assert.deepEqual(Array.from(parse(hours)),['Lunes 09:00','Martes 16:00']);
   assert.deepEqual(Array.from(parse('Sábado de 9 a 10 / Domingo de 8 a 9')),[]);
   assert.deepEqual(Array.from(parse('Viernes a lunes de 9 a 10/Martes de 15 a 18')),['Lunes 09:00','Martes 16:00']);
   for(const suffix of ['/', '/ Solo mañanas', '/ Martes de 18 a 15', '// Viernes de 11 a 13']){
    assert.equal(parse(hours+suffix),null);
   }
  });
  test('Cliente distingue una franja sin huecos de un horario no reconocido',()=>{
   const preview=field('schedulePreview');
   form.elements.hours.value='Sábado de 9 a 13';
   form.oninput();
   assert.match(preview.textContent,/ningún hueco/);
   form.elements.hours.value='Solo mañanas';
   form.oninput();
   assert.match(preview.textContent,/Formato de horario no reconocido/);
   assert.match(preview.textContent,/Sin disponibilidad/);
   assert.equal(execute('appointments.length'),1);
  });
  test('Cambiar la franja conserva citas previas y excluye la hora de cierre',()=>{
   execute("show('client')");
   form.elements.hours.value='Lunes de 09:00 a 11:30';
   form.oninput();submit('config');
   assert.deepEqual(Array.from(execute('availableSlots()')),['Lunes 09:00']);
   for(const id of ['clientBookings','adminBookings']){
    const rows=field(id+'Week').children;
    assert.deepEqual(rows.map(row=>row.children[0].textContent),['Lunes 09:00','Martes 16:00']);
    assert.match(rows[1].children[1].textContent,/fuera del horario/);
   }
   assert.equal(field('adminDailyOccupancy').childElementCount,2);
   form.elements.hours.value='Martes de 9 a 13';
   form.oninput();submit('config');
   assert.equal(execute('availableSlots().length'),0);
   assert.equal(field('slot').disabled,true);
   assert.match(field('agendaStatus').textContent,/ningún hueco/i);
   assert.equal(execute('appointments.length'),1);
  });
  function setHours(value){
   form.elements.hours.value=value;
   form.oninput();submit('config');
  }
  test('Ambos paneles orientan al reprogramar una cita fuera del horario',()=>{
   for(const id of ['clientBookings','adminBookings']){
    const detail=()=>field(id).children[0].children[1].textContent;
    setHours('Lunes de 9 a 12');
    assert.match(detail(),/Fuera del horario.*Elige otro hueco/);
    setHours('Sábado de 9 a 12');
    assert.match(detail(),/Fuera del horario.*Sin huecos/);
    setHours('Solo mañanas');
    assert.match(detail(),/Horario no reconocido/);
    setHours('Martes de 15 a 18');
    assert.doesNotMatch(detail(),/Fuera del horario|Horario no reconocido/);
   }
  });
  test('El horario semanal filtra el widget, ambos paneles y la ocupación',()=>{
   setHours('Lunes a miércoles, 10:00–12:00');
   assert.deepEqual(field('slot').children.map(o=>o.value),['','Lunes 11:30','Miércoles 10:00']);
   for(const id of ['clientBookings','adminBookings']){
    const rows=field(id+'Week').children;
    assert.deepEqual(rows.map(row=>row.children[0].textContent),['Lunes 11:30','Martes 16:00','Miércoles 10:00']);
    assert.match(rows[1].children[1].textContent,/fuera del horario/);
   }
   assert.equal(field('adminDailyOccupancy').childElementCount,3);
  });
  test('Turnos partidos, solapados y semana cruzada no duplican ni reabren citas',()=>{
   setHours('Lunes a viernes de 9 a 11 y 15:00-17:00');
   assert.deepEqual(Array.from(execute('availableSlots()')),['Lunes 09:00','Miércoles 10:00','Jueves 15:30']);
   setHours('VIERNES a lunes, 09:00–12:00 y 11:00–13:00');
   assert.deepEqual(Array.from(execute('availableSlots()')),['Lunes 09:00','Lunes 11:30','Viernes 12:00']);
  });
  test('Un horario ambiguo no abre toda la agenda ni elimina citas',()=>{
   for(const value of ['Cerrado','Lunes de 12 a 9','Lunes a viernes, 9:00–18:00 y 25:00-26:00']){
    setHours(value);
    assert.equal(execute('availableSlots().length'),0);
    assert.equal(field('slot').disabled,true);
    assert.match(field('agendaHours').textContent,/formato/i);
    assert.equal(execute('appointments.length'),1);
   }
   setHours('Lunes a viernes, 9:00–18:00');
   assert.equal(execute('availableSlots().length'),5);
  });
  test('Una configuración temporal no deja citas en el horario equivocado al recargar',()=>{
   const before=Array.from(data),write=app.localStorage.setItem;
   app.localStorage.setItem=(key,value)=>{
    if(key==='iconia_config')throw Error('Fallo simulado de configuración');
    write(key,value);
   };
   try{
    setHours('Lunes de 9 a 14');
    assert.match(field('configStatus').textContent,/temporal/);
    assert.match(execute("createAppointment('Lunes 09:00')"),/temporal/i);
    assert.match(execute('offerAgenda()'),/temporal/i);
    assert.match(field('trialAgenda').textContent,/temporal/i);
    assert.equal(field('slot').disabled,true);
    assert.equal(field('bookBtn').disabled,true);
    for(const panel of ['clientBookings','adminBookings']){
     const controls=field(panel).children[0].children;
     const select=controls.at(-4);
     select.value='Lunes 09:00';select.onchange();
     assert.equal(controls.at(-3).disabled,true);
     controls.at(-3).onclick();
     assert.match(controls.at(-2).textContent,/temporal/i);
    }
    assert.deepEqual(Array.from(data),before);
   }finally{
    app.localStorage.setItem=write;
   }
   submit('config');
   assert.equal(field('slot').disabled,false);
   assert.equal(field('clientBookings').children[0].children.at(-3).disabled,false);
   assert.equal(data.get('iconia_appointments'),new Map(before).get('iconia_appointments'));
   setHours(JSON.parse(new Map(before).get('iconia_config')).hours);
  });
  test('Una pestaña con horario desactualizado no añade ni mueve citas simuladas',()=>{
   const before=data.get('iconia_appointments'),config=data.get('iconia_config');
   const controls=field('clientBookings').children[0].children;
   const select=controls.at(-4);
   select.value='Lunes 09:00';select.onchange();
   data.set('iconia_config',JSON.stringify({...JSON.parse(config),hours:'Martes de 15 a 18'}));
   controls.at(-3).onclick();
   assert.match(controls.at(-2).textContent,/horario ha cambiado/);
   assert.equal(execute('appointments[0].slot'),'Martes 16:00');
   assert.match(execute("createAppointment('Lunes 09:00')"),/horario ha cambiado/);
   assert.equal(execute('appointments.length'),1);
   assert.equal(data.get('iconia_appointments'),before);
   data.set('iconia_config',config);
  });
  test('Si desaparece la configuración en otra pestaña se detienen los cambios de turno',()=>{
   const before=data.get('iconia_appointments'),config=data.get('iconia_config');
   const controls=field('clientBookings').children[0].children;
   const select=controls.at(-4);
   select.value='Lunes 09:00';select.onchange();
   data.delete('iconia_config');
   try{
    controls.at(-3).onclick();
    assert.match(controls.at(-2).textContent,/nombre del taller ha cambiado/);
    assert.match(execute("createAppointment('Lunes 09:00')"),/nombre del taller ha cambiado/);
    assert.equal(data.get('iconia_appointments'),before);
    assert.equal(data.has('iconia_config'),false);
   }finally{
    data.set('iconia_config',config);
   }
  });
  test('Cambiar el nombre no crea otra empresa y cancelar conserva el borrador y la agenda',()=>{
   const before=Array.from(data),name=form.elements.name;
   let warning='';
   name.value='Taller ficticio B';form.oninput();
   app.confirm=message=>{warning=message;return false};
   submit('config');
   assert.match(warning,/mismo taller/i);
   assert.match(warning,/citas simuladas/i);
   assert.deepEqual(Array.from(data),before);
   assert.equal(name.value,'Taller ficticio B');
   app.confirm=()=>true;
   submit('config');
   assert.equal(field('botname').textContent,'Taller ficticio B');
   assert.equal(data.get('iconia_appointments'),new Map(before).get('iconia_appointments'));
  });
  test('Con el nombre anterior y el mismo horario no se crean ni mueven citas',()=>{
   const config=data.get('iconia_config'),before=data.get('iconia_appointments');
   const controls=field('clientBookings').children[0].children;
   const select=controls.at(-4);
   select.value='Lunes 09:00';select.onchange();
   data.set('iconia_config',JSON.stringify({...JSON.parse(config),name:'Taller ficticio C'}));
   controls.at(-3).onclick();
   assert.match(controls.at(-2).textContent,/nombre del taller ha cambiado/);
   assert.match(execute("createAppointment('Lunes 09:00')"),/nombre del taller ha cambiado/);
   assert.equal(data.get('iconia_appointments'),before);
   data.set('iconia_config',config);
  });
  test('El widget distingue el horario actual de las respuestas previas sin perder citas',()=>{
   const before=data.get('iconia_appointments');
   const oldCount=field('messages').childElementCount;
   assert.ok(oldCount>1);
   const hours=field('workshopCurrentHours'),notice=field('workshopChanged');
   form.elements.hours.value='Viernes de 10 a 14';
   form.oninput();submit('config');
   opener.onclick();
   assert.match(hours.textContent,/Viernes de 10 a 14/);
   assert.equal(notice.hidden,false);
   assert.equal(field('messages').childElementCount,oldCount);
   field('resetChat').onclick();resetNotice();
   assert.equal(notice.hidden,true);
   const current=JSON.parse(data.get('iconia_config'));
   execute("storageSyncIconia({key:'iconia_config'})");
   assert.equal(notice.hidden,true);
   execute("msg('Ejemplo local')");
   data.set('iconia_config',JSON.stringify({...current,hours:'Martes de 15 a 18'}));
   execute("storageSyncIconia({key:'iconia_config'})");
   assert.match(hours.textContent,/Martes de 15 a 18/);
   assert.equal(notice.hidden,false);
   assert.equal(data.get('iconia_appointments'),before);
   field('closeWorkshop').onclick();
  });
  test('Sin diálogo nativo se abre la demo completa',()=>{
   execute("show('home')");
   delete widget.showModal;
   opener.onclick();
   assert.equal(app.window.location.hash,'#/demo');
   execute("show('home')");
  });
 }
 console.log(tests+' comprobaciones superadas');
})().catch(err=>{console.error(err);process.exitCode=1});
