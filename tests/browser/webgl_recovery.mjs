import assert from 'node:assert/strict';
import {createWebGlRecovery,webGlError,WebGlContextLostError} from '../../platform/browser/webgl-recovery.js';

assert(webGlError({isContextLost:()=>true},'allocation failed') instanceof WebGlContextLostError);
assert(!(webGlError({isContextLost:()=>false},'allocation failed') instanceof WebGlContextLostError));

const flush=async()=>{for(let i=0;i<12;i++) await Promise.resolve();};
function fixture() {
  const canvas=new EventTarget(),errors=[],events=[];
  let lost=false;
  const recovery=createWebGlRecovery({isContextLost:()=>lost},canvas,{
    suspend:()=>events.push('suspend'),resume:()=>events.push('resume'),error:error=>errors.push(error)
  },()=>events.push('initialize'));
  return {canvas,recovery,events,errors,
    lose() {lost=true;const event=new Event('webglcontextlost',{cancelable:true});canvas.dispatchEvent(event);return event;},
    restore() {lost=false;canvas.dispatchEvent(new Event('webglcontextrestored'));}};
}

{
  const f=fixture();let rebuilt=0,disposed=0;
  f.recovery.track({restore(){rebuilt++;},destroy(){disposed++;}});
  for(let cycle=0;cycle<2;cycle++) {
    assert(f.lose().defaultPrevented,'Context restoration must be enabled');
    assert(f.recovery.suspended);
    let ready=false;const pending=f.recovery.ready().then(()=>{ready=true;});
    await flush();assert(!ready,'Pending uploads must wait for restored resources');
    f.restore();await pending;
    assert(!f.recovery.suspended);assert.equal(rebuilt,cycle+1);
  }
  assert.deepEqual(f.events,['suspend','initialize','resume','suspend','initialize','resume']);
  f.recovery.close();assert.equal(disposed,1);
  assert(!f.lose().defaultPrevented,'Closing must detach the loss listener');
  f.restore();await flush();assert.equal(rebuilt,2);assert.deepEqual(f.errors,[]);
}
{
  const f=fixture();let finish,restores=0;
  const detach=f.recovery.track({async restore(current) {
    restores++;await new Promise(resolve=>{finish=resolve;});
    if(current()) f.events.push('resource');
  },destroy(){}});
  f.lose();f.restore();await flush();f.lose();finish();await flush();
  assert(f.recovery.suspended);assert(!f.events.includes('resume'));
  detach();f.restore();await f.recovery.ready();assert.equal(restores,1);
  f.recovery.close();assert.deepEqual(f.errors,[]);
}
{
  const f=fixture();f.lose();
  const pending=f.recovery.ready();f.recovery.close();
  await assert.rejects(pending,{name:'AbortError'});
  await assert.rejects(f.recovery.ready(),{name:'AbortError'});
  f.restore();await flush();assert(!f.events.includes('resume'));
}
{
  const f=fixture(),controller=new AbortController();f.lose();
  const pending=f.recovery.ready(controller.signal);controller.abort();
  await assert.rejects(pending,{name:'AbortError'});
  f.restore();await f.recovery.ready();
  await assert.rejects(f.recovery.ready(controller.signal),{name:'AbortError'});
  f.recovery.close();assert.deepEqual(f.errors,[]);
}
{
  const f=fixture(),failure=new Error('Resource restoration failed');
  f.recovery.track({restore(){throw failure;},destroy(){}});
  f.lose();const pending=f.recovery.ready();f.restore();
  await assert.rejects(pending,error=>error===failure);
  await assert.rejects(f.recovery.ready(),error=>error===failure);
  assert.deepEqual(f.errors,[failure]);assert(f.recovery.suspended);f.recovery.close();
}
{
  const f=fixture();let finish,created=0,closed=0;
  const creating=f.recovery.create(async()=>{
    created++;if(created===1) await new Promise(resolve=>{finish=resolve;});
    return {close(){closed++;}};
  });
  await flush();f.lose();finish();await flush();assert.equal(closed,1);
  f.restore();const value=await creating;assert.equal(created,2);
  value.close();f.recovery.close();assert.deepEqual(f.errors,[]);
}
console.log('WebGL recovery: repeated loss, upload suspension, interrupted restoration, close and genuine failures passed.');
