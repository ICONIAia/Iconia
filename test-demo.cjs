const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
class Element{
 constructor(){this.children=[];this.style={};this.hidden=false;this.value='';this.textContent='';this.disabled=false;this.elements={name:{},hours:{},services:{},contact:{}}}
 get childElementCount(){return this.children.length}
 append(...nodes){this.children.push(...nodes)}
 replaceChildren(...nodes){this.children=nodes;this.textContent=''}
 scrollIntoView(){}
 querySelector(){return new Element()}
}
const elements={},storage=new Map(), get=id=>elements[id]??=new Element();
const context=vm.createContext({document:{getElementById:get,createElement:()=>new Element(),querySelectorAll:()=>[]},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},navigator:{},console,confirm:()=>true});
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
context.window={location:{}};
for(const [n,p] of [['Básico',15],['Profesional',25],['Premium',50]])test('Contratar '+n,()=>{run("requestPlan('"+n+"',"+p+")");const url=new URL(context.window.location.href);assert.equal(url.protocol,'mailto:');assert.equal(url.pathname,run('contactEmail'));assert(url.searchParams.get('subject').includes(n));assert(url.searchParams.get('body').includes(n+' · '+p+' €/mes'));assert.equal(get('planText').value,url.searchParams.get('body'));assert.equal(get('openMail').href,url.href);assert.equal(get('contactPlan').hidden,false);assert.equal(run('leads.length'),0)});
assert(!html.includes('contratación aún no disponible'));console.log(tests+' comprobaciones totales');
