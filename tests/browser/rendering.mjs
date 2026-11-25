import { createGpu } from '/platform/gpu.js';
import {shaderPass,shaderProgram,shaderImage,shaderState,shaderColor,shaderDepth,additiveBlend} from './shader_fixtures.mjs';
import {restoreSurface} from './context_loss.mjs';

// Pixel checks use the public submission ABI, independent of application layout.
export async function verifyRendering() {
  const errors = [];
  const gpu = await createGpu(error => errors.push(error));
  const canvas = document.createElement('canvas');
  canvas.width = 96; canvas.height = 72;
  const surface = gpu.surface(canvas);
  const maskPixels=new Uint8Array(6).fill(128),imagePixels=new Uint8Array([255,0,0,128]);
  const mask = gpu.mask(surface, maskPixels, 3, 2);
  const image = gpu.image(surface, imagePixels, 1, 1);
  maskPixels.fill(0);imagePixels.fill(0);
  const shader = await gpu.shader(surface, shaderProgram([shaderPass({ vertex: null, vertexBuffers: [], draws: [{count:3,instances:1,first:0,vertexOffset:0,instanceOffset:0,indexed:false,pipeline:0}],
    uniforms:[{name:'blue',group:0,binding:0,type:{scalar:'float32',rows:1,columns:4}}],glslUniforms:[{name:'Base',group:0,binding:0}],
    resources:[{name:'paint',group:0,binding:1,kind:'texture',dimension:'2d',sampleType:'float'},
      {name:'point',group:0,binding:2,kind:'sampler',comparison:false}],
    glslBindings:[{name:'paint',texture:{group:0,binding:1},sampler:{group:0,binding:2}}],
    topology: 'triangle-list', fragment: gpu.backend === 'webgpu'
      ? '@group(0) @binding(0) var<uniform> blue:vec4f;@group(0) @binding(1) var paint:texture_2d<f32>;@group(0) @binding(2) var point:sampler;@fragment fn main() -> @location(0) vec4f { return vec4f(0,0,textureSample(paint,point,vec2f(0.5)).b*blue.x,1); }'
      : '#version 300 es\nprecision highp float;layout(std140) uniform Base{vec4 blue;};uniform sampler2D paint;out vec4 color;void main(){color=vec4(0,0,texture(paint,vec2(0.5)).b*blue.x,1);}'
  }), shaderPass({ vertex: gpu.backend === 'webgpu'
      ? '@vertex fn main(@location(0) position: vec4f) -> @builtin(position) vec4f { return position; }'
      : '#version 300 es\nlayout(location=0) in vec4 position;void main(){gl_Position=position;}',
    vertexBuffers: [{arrayStride:16,stepMode:'vertex',attributes:[{shaderLocation:0,offset:0,format:'float32x4'}]}],
    draws: [{count:3,instances:1,first:0,vertexOffset:0,instanceOffset:0,indexed:false,pipeline:0}],
    uniforms: [{ name: 'gain', group: 1, binding: 5, type:{scalar:'float32',rows:1,columns:4} }],
    glslUniforms:[{name:'Settings',group:1,binding:5}],pipelines:[shaderState(true,'less',additiveBlend)],
    color:shaderColor('output','load'),depth:shaderDepth(),topology: 'triangle-list',
    fragment: gpu.backend === 'webgpu'
      ? '@group(1) @binding(5) var<uniform> gain:vec4f;@fragment fn main()->@location(0) vec4f{return vec4f(gain.x,0,0,0);}'
      : '#version 300 es\nprecision highp float;layout(std140) uniform Settings{vec4 _group_1_binding_5_fs;};out vec4 color;void main(){color=vec4(_group_1_binding_5_fs.x,0,0,0);}'
  })], [shaderImage('depth','depth24plus'),shaderImage('paint','rgba8unorm',1,{kind:'fixed',width:1,height:1}),
    {kind:'sampler',name:'point',minFilter:'nearest',magFilter:'nearest',mipmapFilter:'nearest',
      addressModeU:'clamp-to-edge',addressModeV:'clamp-to-edge',addressModeW:'clamp-to-edge',
      lodMinClamp:0,lodMaxClamp:0,compare:'none',maxAnisotropy:1}]));
  const positions=new Float32Array([-1,-1,0,1,3,-1,0,1,-1,3,0,1]);
  const gain=new Uint8Array(new Float32Array([0.25,0,0,0]).buffer);
  shader.vertexBuffer(1,0,positions);shader.uniformBuffer(1,1,5,0,1,4,gain);
  positions.fill(0);gain.fill(0);
  shader.uniformBuffer(0,0,0,0,1,4,new Uint8Array(new Float32Array([1,0,0,0]).buffer));
  const paint=new Uint8Array([0,0,255,255]);shader.imageBytes('paint',0,0,paint);paint.fill(0);
  const rendered = shader.render(5, 3);
  shader.passEnabled(0,false); // Completed bake passes retain GPU results until the context is lost.
  shader.uniformBuffer(0,0,0,0,1,4,new Uint8Array(new Float32Array([0.125,0,0,0]).buffer));
  shader.imageBytes('paint',0,0,new Uint8Array([255,0,0,255]));
  const clip = { x: -3, y: 4, width: 43, height: 24 };
  const box = (left, top, width, height, value, alpha, texture, bounds) => {
    const vertices = [];
    for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
      vertices.push(left + x * width, top + y * height, x, y, value, value, value, alpha);
    }
    gpu.triangles(surface, new Float32Array(vertices), texture, bounds);
  };
  try {
    for(let cycle=0;cycle<(surface.gl?3:1);cycle++) {
    if(cycle!==0) await restoreSurface(gpu,surface);
    gpu.begin(surface, [0, 0, 0]);
    box(0, 0, 64, 48, 0.25, 1, null, clip);
    box(8, 8, 16, 16, 1, 0.5, null, clip);
    box(28, 8, 8, 16, 1, 1, mask, clip);
    box(48, 28, 12, 12, 1, 1, image, { x: 0, y: 0, width: 64, height: 48 });
    box(48, 4, 12, 12, 1, 1, rendered, { x: 0, y: 0, width: 64, height: 48 });
    gpu.present(surface, 64, 48, 1.5);
    const context = new OffscreenCanvas(96, 72).getContext('2d');
    context.drawImage(canvas, 0, 0);
    const pixel = (x, y) => [...context.getImageData(x, y, 1, 1).data];
    const expected = (x, y, value) => {
      const actual = pixel(x, y);
      if (actual.slice(0, 3).some(channel => Math.abs(channel - value) > 3) || actual[3] !== 255) {
        throw new Error(`Pixel ${x},${y}: ${actual}; expected ${value},${value},${value},255`);
      }
    };
    expected(3, 3, 0);       // Top scissor edge.
    expected(3, 9, 137);     // Linear 0.25 encoded to sRGB.
    expected(18, 18, 207);   // 50% white blended over linear 0.25.
    expected(48, 18, 207);   // Odd-width R8 texture, first row.
    expected(48, 30, 207);   // Odd-width R8 texture, second row.
    expected(65, 18, 0);     // Right scissor edge.
    expected(18, 45, 0);     // Bottom scissor edge.
    const red = pixel(78, 48);
    if (Math.abs(red[0] - 188) > 3 || red[1] !== 0 || red[2] !== 0 || red[3] !== 255)
      throw new Error(`RGBA texture color or alpha was lost: ${red}`);
    const purple = pixel(78, 12);
    if (Math.abs(purple[0] - 137) > 3 || purple[1] !== 0 || purple[2] !== 255)
      throw new Error(`Shader passes, geometry, uniform groups or texture composition failed: ${purple}`);
    if (surface.gl && surface.gl.getError() !== surface.gl.NO_ERROR) throw new Error('WebGL rendering produced an API error');
    if (errors.length) throw errors[0];
    }
  } finally {
    gpu.retire(mask.texture);
    gpu.retire(image.texture);
    shader.close();
    gpu.releaseSurface(surface);
    gpu.close();
  }
}

export async function verifyFailureBoundaries() {
  const original = Object.getOwnPropertyDescriptor(Navigator.prototype, 'gpu');
  const getContext = HTMLCanvasElement.prototype.getContext;
  let webGlRequests = 0, destroyed = false;
  const failure = new Error('A rendering pipeline failed after device selection');
  const device = { addEventListener() {}, lost: new Promise(() => {}),
    createShaderModule() { return {}; },
    createBindGroupLayout() { return {}; }, createPipelineLayout() { return {}; },
    async createRenderPipelineAsync() { throw failure; },
    destroy() { destroyed = true; } };
  const use = gpu => Object.defineProperty(Navigator.prototype, 'gpu', { configurable: true, get: () => gpu });
  try {
    HTMLCanvasElement.prototype.getContext = function(kind, ...args) {
      if (kind === 'webgl2') { webGlRequests++; return null; }
      return getContext.call(this, kind, ...args);
    };
    use(undefined);
    const gpu = await createGpu(error => { throw error; });
    let unavailable = false;
    try { gpu.surface(document.createElement('canvas')); }
    catch (error) { unavailable = error.message.includes('Neither a WebGPU device nor a WebGL2 context'); }
    finally { gpu.close(); }
    if (!unavailable) throw new Error('A browser with neither graphics API must fail explicitly');
    const before = webGlRequests;
    use({ async requestAdapter() { return { async requestDevice() { return device; } }; },
      getPreferredCanvasFormat() { return 'bgra8unorm'; } });
    let rejected = false;
    try { await createGpu(error => { throw error; }); }
    catch (error) { rejected = error === failure; }
    if (!rejected || !destroyed || webGlRequests !== before) {
      throw new Error('A pipeline failure must release the device and propagate without changing the graphics API');
    }
  } finally {
    if (original) Object.defineProperty(Navigator.prototype, 'gpu', original);
    else delete Navigator.prototype.gpu;
    HTMLCanvasElement.prototype.getContext = getContext;
  }
}

export async function verifyContextLoading() {
  const errors=[],gpu=await createGpu(error=>errors.push(error));
  const canvas=document.createElement('canvas');canvas.width=16;canvas.height=16;
  const surface=gpu.surface(canvas);let released=false;
  if(!surface.gl) {gpu.releaseSurface(surface);gpu.close();return;}
  const gl=surface.gl;
  const description=shaderProgram([shaderPass({draws:[{count:3,instances:1,first:0,vertexOffset:0,instanceOffset:0,indexed:false,pipeline:0}],
    fragment:'#version 300 es\nprecision highp float;out vec4 color;void main(){color=vec4(0,0,1,1);}'})]);
  const loss=()=>new Promise(resolve=>canvas.addEventListener('webglcontextlost',resolve,{once:true}));
  const wait=async(promise,label)=>{
    let timer;
    try {return await Promise.race([promise,new Promise((resolve,reject)=>{
      timer=setTimeout(()=>reject(new Error(`Timed out during ${label}`)),10000);
    })]);} finally {clearTimeout(timer);}
  };
  try {
    const extension=gl.getExtension('WEBGL_lose_context'),link=gl.linkProgram.bind(gl);
    let interrupt=true;
    gl.linkProgram=program=>{
      link(program);if(interrupt) {interrupt=false;queueMicrotask(()=>extension.loseContext());}
    };
    const lost=loss(),creating=gpu.shader(surface,description);
    await wait(lost,'shader compilation context loss');gl.linkProgram=link;
    const image=gpu.image(surface,new Uint8Array([255,0,0,255]),1,1);
    if(image.texture.handle!==null) throw new Error('A suspended texture upload touched the lost context');
    // Chrome enables synthetic restoration after the loss event finishes dispatching.
    await new Promise(resolve=>setTimeout(resolve,20));
    const ready=gpu.ready(surface);extension.restoreContext();await wait(ready,'restoration with a pending shader');
    const shader=await wait(creating,'restarting shader compilation');
    if(image.texture.handle===null) throw new Error('A pending texture was not uploaded after restoration');
    const output=shader.render(16,16),upload=gl.texSubImage2D.bind(gl);let interruptUpload=true;
    gl.texSubImage2D=(...args)=>{
      if(interruptUpload) {interruptUpload=false;gl.getExtension('WEBGL_lose_context').loseContext();}
      return upload(...args);
    };
    try {
      const pixels=new Uint8Array(16*16*4);
      for(let offset=0;offset<pixels.length;offset+=4) pixels.set([255,0,0,255],offset);
      await restoreSurface(gpu,surface,()=>{shader.imageBytes('output',0,0,pixels);pixels.fill(0);});
      const vertices=[];
      for(const [x,y] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]) vertices.push(x*16,y*16,x,y,1,1,1,1);
      gpu.begin(surface,[0,0,0]);gpu.triangles(surface,new Float32Array(vertices),output,{x:0,y:0,width:16,height:16});
      gpu.present(surface,16,16,1);
      const context=new OffscreenCanvas(16,16).getContext('2d');context.drawImage(canvas,0,0);
      if([...context.getImageData(8,8,1,1).data].some((value,index)=>value!==[255,0,0,255][index]))
        throw new Error('A context loss during image upload discarded the latest pixels');
    } finally {gl.texSubImage2D=upload;}
    shader.close();gpu.retire(image.texture);
    if(gl.getError()!==gl.NO_ERROR) throw new Error('An interrupted shader initialization used stale WebGL objects');
    const finalLoss=loss();gl.getExtension('WEBGL_lose_context').loseContext();await wait(finalLoss,'surface close context loss');
    const pending=gpu.shader(surface,description);
    gpu.releaseSurface(surface);released=true;
    let rejected=false;
    try {await pending;} catch(error) {if(error.name!=='AbortError') throw error;rejected=true;}
    if(!rejected) throw new Error('Closing a suspended surface retained a pending shader request');
    if(errors.length) throw errors[0];
  } finally {if(!released) gpu.releaseSurface(surface);gpu.close();}
}

export async function verifyContextCreation() {
  const errors=[],gpu=await createGpu(error=>errors.push(error));
  if(gpu.backend!=='webgl') {gpu.close();return;}
  const canvas=document.createElement('canvas');canvas.width=16;canvas.height=16;
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:false,stencil:false});
  const extension=gl.getExtension('WEBGL_lose_context'),allocate=gl.createShader.bind(gl);
  const lost=new Promise(resolve=>canvas.addEventListener('webglcontextlost',resolve,{once:true}));
  let interrupt=true,surface;
  gl.createShader=type=>{
    if(interrupt) {interrupt=false;extension.loseContext();return null;}
    return allocate(type);
  };
  try {
    surface=gpu.surface(canvas);
    const event=await lost;
    await new Promise(resolve=>setTimeout(resolve,20));
    if(!event.defaultPrevented) throw new Error('Initial surface creation did not enable restoration');
    const ready=gpu.ready(surface);extension.restoreContext();await ready;
    gpu.begin(surface,[0.25,0,0]);gpu.present(surface,16,16,1);
    if(gl.getError()!==gl.NO_ERROR||errors.length) throw new Error('A loss during surface initialization did not recover');
  } finally {gl.createShader=allocate;if(surface!==undefined) gpu.releaseSurface(surface);gpu.close();}
}

export async function verifyShaderBuffers() {
  const errors=[],gpu=await createGpu(error=>errors.push(error));
  const canvas=document.createElement('canvas');canvas.width=128;canvas.height=64;
  const surface=gpu.surface(canvas);
  const layouts=[
    {arrayStride:16,stepMode:'vertex',attributes:[{shaderLocation:0,offset:0,format:'float32x2'},{shaderLocation:1,offset:8,format:'float32x2'}]},
    {arrayStride:24,stepMode:'instance',attributes:[{shaderLocation:2,offset:0,format:'float32x2'},{shaderLocation:3,offset:8,format:'float32x3'},{shaderLocation:4,offset:20,format:'uint32'}]},
    {arrayStride:8,stepMode:'vertex',attributes:[{shaderLocation:5,offset:0,format:'sint32x2'}]}
  ];
  const vertex=gpu.backend==='webgpu' ? `
    @group(0) @binding(0) var<uniform> minimumVertex:vec4f;
    struct Vertex { @builtin(position) position:vec4f,@location(0) color:vec3f }
    @vertex fn main(@location(0) point:vec2f,@location(1) normal:vec2f,
      @location(2) translation:vec2f,@location(3) tint:vec3f,@location(4) tag:u32,
      @location(5) shift:vec2i,@builtin(instance_index) instance:u32,@builtin(vertex_index) vertex:u32)->Vertex {
      var out:Vertex;
      out.position=vec4f(point+translation+vec2f(f32(shift.x)*0.05,0),0,1);
      let valid=select(0.0,1.0,tag==11u+instance && shift.y==7 && vertex<4u && vertex>=u32(minimumVertex.x));
      out.color=vec3f(tint.r*normal.x*2*valid,tint.g*normal.y*4*valid,1-valid);
      return out;
    }` : `#version 300 es
    precision highp float;precision highp int;
    layout(location=0) in vec2 point;layout(location=1) in vec2 normal;
    layout(location=2) in vec2 translation;layout(location=3) in vec3 tint;
    layout(location=4) in uint tag;layout(location=5) in ivec2 shift;
    layout(std140) uniform Settings{vec4 _group_0_binding_0_minimum_vertex;};
    out vec3 ink;
    void main(){
      gl_Position=vec4(point+translation+vec2(float(shift.x)*0.05,0),0,1);
      float valid=tag==11u+uint(gl_InstanceID)&&shift.y==7&&gl_VertexID<4&&gl_VertexID>=int(_group_0_binding_0_minimum_vertex.x)?1.0:0.0;
      ink=vec3(tint.r*normal.x*2.0*valid,tint.g*normal.y*4.0*valid,1.0-valid);
    }`;
  const fragment=gpu.backend==='webgpu' ? '@fragment fn main(@location(0) color:vec3f)->@location(0) vec4f{return vec4f(color,1);}'
    : '#version 300 es\nprecision highp float;in vec3 ink;out vec4 color;void main(){color=vec4(ink,1);}';
  const shader=await gpu.shader(surface,shaderProgram([shaderPass({vertex,fragment,vertexBuffers:layouts,draws:[],
    uniforms:[{name:'minimum_vertex',group:0,binding:0,type:{scalar:'float32',rows:1,columns:4}}],
    glslUniforms:[{name:'Settings',group:0,binding:0}]})]));
  const vertices=new Float32Array(32),signed=new Int32Array(16);
  vertices.fill(-99);signed.fill(99);
  for(const [index,point] of [[-.2,-.6],[.2,-.6],[.2,.6],[-.2,.6]].entries()) {
    vertices.set([...point,.5,.25],(index+4)*4);signed.set([-2,7],(index+4)*2);
  }
  const instances=new Uint8Array(72),view=new DataView(instances.buffer);
  for(const [index,record] of [[-3,0,0,0,1,99],[-.5,0,1,0,0,11],[.5,0,0,1,0,12]].entries()) {
    for(let component=0;component<5;component++) view.setFloat32(index*24+component*4,record[component],true);
    view.setUint32(index*24+20,record[5],true);
  }
  const verticesForTexture=[];
  for(const [x,y] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]) verticesForTexture.push(x*128,y*64,x,y,1,1,1,1);
  const context=new OffscreenCanvas(128,64).getContext('2d');
  const frame=(minimum=0)=>{
    shader.uniformBuffer(0,0,0,0,1,4,new Uint8Array(new Float32Array([minimum,0,0,0]).buffer));
    const image=shader.render(128,64);
    gpu.begin(surface,[0,0,0]);
    gpu.triangles(surface,new Float32Array(verticesForTexture),image,{x:0,y:0,width:128,height:64});
    gpu.present(surface,128,64,1);context.drawImage(canvas,0,0);
  };
  const expect=(x,y,red,green,blue)=>{
    const actual=[...context.getImageData(x,y,1,1).data];
    if(actual.slice(0,3).some((channel,index)=>Math.abs(channel-[red,green,blue][index])>4)||actual[3]!==255)
      throw new Error(`Typed shader buffers ${gpu.backend} pixel ${x},${y}: ${actual}; expected ${red},${green},${blue},255`);
  };
  try {
    shader.vertexBuffer(0,0,vertices);shader.vertexBuffer(0,1,instances);shader.vertexBuffer(0,2,signed);
    shader.indexBuffer(0,new Uint32Array([99,99,99,0,1,2,0,2,3,99]));
    shader.draws(0,new Uint32Array([6,2,3,4,1,1,0]));
    frame();expect(16,32,255,0,0);expect(90,32,0,255,0);expect(60,32,0,0,0);expect(104,32,0,0,0);
    view.setFloat32(24+8,.25,true);view.setFloat32(48+12,.5,true);
    shader.vertexBuffer(0,1,instances);
    frame();expect(16,32,137,0,0);expect(90,32,0,188,0);
    shader.draws(0,new Uint32Array([3,1,1,4,1,0,0]));
    frame(1);expect(34,32,137,0,0);expect(90,32,0,0,0);
    const grown=new Uint8Array(144);grown.set(instances);shader.vertexBuffer(0,1,grown);
    frame(1);expect(34,32,137,0,0);
    shader.vertexBuffer(0,1,new Uint8Array(24));
    let rejected=false;try{frame(1);}catch(error){rejected=/instance/.test(error.message);}
    if(!rejected) throw new Error('Shrinking a bound stream did not reject an out-of-range draw');
    shader.vertexBuffer(0,1,instances);frame(1);expect(34,32,137,0,0);
    if(surface.gl) {await restoreSurface(gpu,surface);frame(1);expect(34,32,137,0,0);}
    if(surface.gl) {
      const gl=surface.gl,allocate=gl.createBuffer.bind(gl);let interrupt=true;
      gl.createBuffer=()=>{
        if(interrupt) {interrupt=false;gl.getExtension('WEBGL_lose_context').loseContext();return null;}
        return allocate();
      };
      try {
        const expanded=new Float32Array(vertices.length*16);expanded.set(vertices);
        await restoreSurface(gpu,surface,()=>{
          shader.vertexBuffer(0,0,expanded);
          if(shader.bufferBytes(0,0)!==expanded.byteLength) throw new Error('A suspended stream lost its logical byte count');
          const image=shader.render(64,32);
          gpu.begin(surface,[0,0,0]);gpu.triangles(surface,new Float32Array(verticesForTexture),image,{x:0,y:0,width:128,height:64});
          gpu.present(surface,128,64,1);
        });
        frame(1);expect(34,32,137,0,0);
      } finally {gl.createBuffer=allocate;}
    }
    shader.draws(0,new Uint32Array());frame();expect(34,32,0,0,0);
    if(surface.gl&&surface.gl.getError()!==surface.gl.NO_ERROR) throw new Error('Typed shader buffers produced a WebGL API error');
    if(errors.length) throw errors[0];
  } finally { shader.close();gpu.releaseSurface(surface);gpu.close(); }
}

export async function verifyShaderUniforms() {
  const errors=[],gpu=await createGpu(error=>errors.push(error));
  const canvas=document.createElement('canvas');canvas.width=16;canvas.height=16;
  const surface=gpu.surface(canvas);
  const fragment=gpu.backend==='webgpu'?`
    struct Row { @size(16) value:vec2f }
    struct Matrix { rows:array<Row,3> }
    @group(0) @binding(0) var<uniform> camera:Matrix;
    @group(0) @binding(1) var<uniform> signedInput:vec2i;
    @group(0) @binding(2) var<uniform> unsignedInput:vec3u;
    @fragment fn main()->@location(0) vec4f {
      return vec4f(camera.rows[2].value.y,
        select(0.0,0.5,signedInput.x==(-2147483647-1)),
        select(0.0,1.0,unsignedInput.z==4294967295u),1.0);
    }`:`#version 300 es
    precision highp float;precision highp int;
    layout(std140) uniform Camera {vec2 _group_0_binding_0_rows[3];};
    layout(std140) uniform Signed {ivec2 _group_0_binding_1_signed;};
    layout(std140) uniform Unsigned {uvec3 _group_0_binding_2_unsigned;};
    out vec4 color;
    void main(){color=vec4(_group_0_binding_0_rows[2].y,
      _group_0_binding_1_signed.x==(-2147483647-1)?0.5:0.0,
      _group_0_binding_2_unsigned.z==4294967295u?1.0:0.0,1.0);}`;
  const shader=await gpu.shader(surface,shaderProgram([shaderPass({vertex:null,fragment,vertexBuffers:[],
    draws:[{count:3,instances:1,first:0,vertexOffset:0,instanceOffset:0,indexed:false,pipeline:0}],
    uniforms:[{name:'camera',group:0,binding:0,type:{scalar:'float32',rows:3,columns:2}},
      {name:'signedInput',group:0,binding:1,type:{scalar:'sint32',rows:1,columns:2}},
      {name:'unsignedInput',group:0,binding:2,type:{scalar:'uint32',rows:1,columns:3}}],
    glslUniforms:[{name:'Camera',group:0,binding:0},{name:'Signed',group:0,binding:1},{name:'Unsigned',group:0,binding:2}]})]));
  const matrix=new Float32Array(12);matrix[9]=0.25;
  const vertices=[];
  for(const [x,y] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]) vertices.push(x*16,y*16,x,y,1,1,1,1);
  const context=new OffscreenCanvas(16,16).getContext('2d');
  const frame=()=>{
    const image=shader.render(16,16);
    gpu.begin(surface,[0,0,0]);
    gpu.triangles(surface,new Float32Array(vertices),image,{x:0,y:0,width:16,height:16});
    gpu.present(surface,16,16,1);context.drawImage(canvas,0,0);
    return [...context.getImageData(8,8,1,1).data];
  };
  try {
    shader.uniformBuffer(0,0,0,0,3,2,new Uint8Array(matrix.buffer));
    shader.uniformBuffer(0,0,1,1,1,2,new Uint8Array(new Int32Array([-2147483648,2147483647,0,0]).buffer));
    shader.uniformBuffer(0,0,2,2,1,3,new Uint8Array(new Uint32Array([0,2147483648,4294967295,0]).buffer));
    const first=frame(),persisted=frame(),expected=[137,188,255,255];
    if(first.some((value,index)=>Math.abs(value-expected[index])>3)||first.some((value,index)=>value!==persisted[index]))
      throw new Error(`Typed shader uniforms ${gpu.backend}: ${first}; expected ${expected} and persistent values`);
    matrix[9]=0.5;shader.uniformBuffer(0,0,0,0,3,2,new Uint8Array(matrix.buffer));
    if(Math.abs(frame()[0]-188)>3) throw new Error('A matrix uniform update did not reach the shader');
    if(surface.gl&&surface.gl.getError()!==surface.gl.NO_ERROR) throw new Error('Typed uniforms produced a WebGL API error');
    if(errors.length) throw errors[0];
  } finally {shader.close();gpu.releaseSurface(surface);gpu.close();}
}

export async function verifyCompiledShaderUniforms() {
  const artifacts=await fetch('/__tests__/shader-uniforms.json').then(response=>{
    if(!response.ok) throw new Error('Compiled uniform fixtures are missing');
    return response.json();
  });
  if(artifacts.filter(item=>item.kind==='uniform').length!==21||artifacts.filter(item=>item.kind==='arithmetic').length!==14) throw new Error('The compiled uniform/arithmetic corpus is incomplete');
  const errors=[],gpu=await createGpu(error=>errors.push(error));
  const canvas=document.createElement('canvas');canvas.width=16;canvas.height=16;
  const surface=gpu.surface(canvas),context=new OffscreenCanvas(16,16).getContext('2d'),vertices=[];
  for(const [x,y] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]) vertices.push(x*16,y*16,x,y,1,1,1,1);
  try {
    for(const artifact of artifacts) {
      const {scalar,rows,columns}=artifact.type;
      const shader=await gpu.shader(surface,shaderProgram([shaderPass({vertex:null,fragment:artifact[gpu.backend],
        vertexBuffers:[],draws:[{count:3,instances:1,first:0,vertexOffset:0,instanceOffset:0,indexed:false,pipeline:0}],
        uniforms:artifact.uniforms,glslUniforms:artifact.glslUniforms})]));
      try {
        const code={float32:0,sint32:1,uint32:2}[scalar],bytes=new ArrayBuffer(rows*16);
        const values=new ({float32:Float32Array,sint32:Int32Array,uint32:Uint32Array}[scalar])(bytes);
        values.set(artifact.samples);
        shader.uniformBuffer(0,0,3,code,rows,columns,new Uint8Array(bytes));
        const image=shader.render(16,16);
        gpu.begin(surface,[0,0,0]);gpu.triangles(surface,new Float32Array(vertices),image,{x:0,y:0,width:16,height:16});
        gpu.present(surface,16,16,1);context.drawImage(canvas,0,0);
        const pixel=[...context.getImageData(8,8,1,1).data],red=artifact.red===0.25?137:artifact.red===0.5?188:255;
        if(Math.abs(pixel[0]-red)>3||pixel[1]!==0||pixel[2]!==0||pixel[3]!==255)
          throw new Error(`Compiled shader uniform ${gpu.backend} ${artifact.name}: ${pixel}; expected ${red},0,0,255`);
      } finally {shader.close();}
    }
    if(surface.gl&&surface.gl.getError()!==surface.gl.NO_ERROR) throw new Error('Compiled uniforms produced a WebGL API error');
    if(errors.length) throw errors[0];
  } finally {gpu.releaseSurface(surface);gpu.close();}
}
