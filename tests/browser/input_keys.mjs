// Platform normalization owns key transport; editor behavior stays in DynLex.
import assert from 'node:assert/strict';
import {connectInput} from '../../platform/browser/input.js';

class Target extends EventTarget {
  style = {};
  setAttribute() {}
  remove() {}
  getBoundingClientRect() {return {left:0,top:0};}
}
const canvas = new Target(), input = new Target();
canvas.parentElement = {append(value) {assert.equal(value,input);}};
globalThis.document = new Target();
document.createElement = name => {assert.equal(name,'textarea'); return input;};
document.hasFocus = () => true;
document.activeElement = canvas;
document.hidden = false;
globalThis.window = new Target();
globalThis.devicePixelRatio = 1;
globalThis.ResizeObserver = class {observe() {} disconnect() {}};
globalThis.matchMedia = () => new Target();
const events = [];
let handled = false;
const connection = connectInput({canvas,title:'Test'},(...args) => {events.push(args);return handled;},() => {});
function key(target,code,options={},type='keydown') {
  const event = new Event(type,{cancelable:true});
  Object.assign(event,{code,shiftKey:false,ctrlKey:false,altKey:false,metaKey:false,
    repeat:false,isComposing:false,...options});
  target.dispatchEvent(event);
  return event.defaultPrevented;
}
for (let number=1;number<=25;number++) {
  assert.equal(key(canvas,`F${number}`),false);
  assert.deepEqual(events.at(-1),[3,289+number,0,0,0]);
}
handled=true;
assert.equal(key(input,'Period',{ctrlKey:true}),true);
assert.deepEqual(events.at(-1),[3,46,0,0,2]);
assert.equal(key(input,'Period',{metaKey:true}),true);
assert.deepEqual(events.at(-1),[3,46,0,0,8]);
assert.equal(key(input,'ContextMenu'),true);
assert.deepEqual(events.at(-1),[3,348,0,0,0]);
assert.equal(key(input,'ArrowLeft',{altKey:true}),true);
assert.deepEqual(events.at(-1),[3,263,0,0,4]);
assert.equal(key(input,'KeyZ',{ctrlKey:true}),true);
assert.deepEqual(events.at(-1),[3,90,0,0,2]);
assert.equal(key(input,'Period',{ctrlKey:true}),true,'Ctrl+. must reach shared editor quick fixes.');
assert.deepEqual(events.at(-1),[3,46,0,0,2]);
for (const [code,character] of [['Quote',"'"],['Comma',','],['Minus','-'],['Period','.'],['Slash','/'],
  ['Semicolon',';'],['Equal','='],['BracketLeft','['],['Backslash','\\'],['BracketRight',']'],['Backquote','`']]) {
  key(canvas,code,{shiftKey:true});
  assert.deepEqual(events.at(-1),[3,character.charCodeAt(0),0,0,1]);
  key(canvas,code,{shiftKey:true},'keyup');
  assert.deepEqual(events.at(-1),[6,character.charCodeAt(0),0,0,1]);
}
assert.equal(key(canvas,'F12',{repeat:true}),true);
assert.deepEqual(events.at(-1),[9,301,0,0,0]);
handled=false;
assert.equal(key(input,'Period'),false,'Typing a period must retain native text entry.');
assert.equal(key(input,'Space'),false,'Native text entry must retain printable defaults.');
assert.equal(key(input,'Period'),false,'Unbound punctuation must retain native text entry.');
assert.equal(key(input,'KeyV',{ctrlKey:true}),false,'The clipboard event must remain available.');
assert.equal(key(canvas,'KeyF',{ctrlKey:true}),false,'An unbound shortcut must retain its platform default.');
handled=true;
assert.equal(key(canvas,'KeyF',{ctrlKey:true}),true,'A shared command must suppress its platform default.');
const count = events.length;
assert.equal(key(input,'F12',{isComposing:true}),false);
assert.equal(key(canvas,'Unrecognized'),false);
assert.equal(events.length,count);
connection.close();
console.log('Browser keys preserve native codes and suppress defaults only when shared dispatch handles them.');
