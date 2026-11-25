export async function restoreSurface(gpu,surface) {
  const gl=surface.gl,extension=gl.getExtension('WEBGL_lose_context');
  if(extension===null) throw new Error('The context-loss test requires WEBGL_lose_context');
  const oldProgram=surface.program,oldWhite=surface.white.texture.handle;
  const lost=new Promise(resolve=>surface.canvas.addEventListener('webglcontextlost',event=>{
    if(!event.defaultPrevented) throw new Error('The adapter did not enable WebGL context restoration');
    resolve();
  },{once:true}));
  extension.loseContext();await lost;
  if(!surface.suspended) throw new Error('A lost WebGL context did not suspend its surface');
  let completed=false;
  const ready=gpu.ready(surface).then(()=>{completed=true;});
  await new Promise(resolve=>setTimeout(resolve,20));
  if(completed) throw new Error('Resource uploads resumed before context restoration');
  extension.restoreContext();await ready;
  if(surface.suspended||gl.isContextLost()) throw new Error('The restored surface stayed suspended');
  if(surface.program===oldProgram||surface.white.texture.handle===oldWhite)
    throw new Error('Restoration reused invalid WebGL objects');
}

// Exercise a running application, including its retained Wasm and input state.
export async function verifyApplicationRecovery({evaluate,waitFor,settled,screenshot},name) {
  const before=await screenshot(`${name}-before-context-loss`);
  await evaluate(`window.contextLossCanvas=document.querySelector('canvas');
    window.contextLossExtension=contextLossCanvas.getContext('webgl2').getExtension('WEBGL_lose_context');
    window.contextLossEvent=null;
    contextLossCanvas.addEventListener('webglcontextlost',event=>{window.contextLossEvent=event;},{once:true});
    contextLossExtension.loseContext();`);
  await waitFor('window.contextLossEvent!==null');
  if(!await evaluate('window.contextLossEvent.defaultPrevented && document.querySelector("canvas")===window.contextLossCanvas'))
    throw new Error('Context loss discarded the running application');
  const paints=await evaluate('window.uiTest.stats()[0].paints');
  await evaluate('window.contextLossExtension.restoreContext()');
  await waitFor(`window.uiTest.stats()[0]?.paints>${paints}`);await settled();
  const after=await screenshot(`${name}-after-context-restoration`);
  if(before!==after) throw new Error('Restoring the context changed the retained application state or pixels');
}
