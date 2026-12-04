import {useEffect,useId,useRef,useState} from 'react';
import {Icon} from './ui';

export type BoostChoice={id:string;title:string;reason:string;percent:number};
export function BoostPicker({choices,selectedId,appliedPercent,busy,onSelect}:{choices:BoostChoice[];selectedId:string;appliedPercent:number;busy:boolean;onSelect:(id:string)=>Promise<boolean>}){
  const [open,setOpen]=useState(false);
  const root=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null),id=useId();
  useEffect(()=>{
    if(!open)return;
    const outside=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node))setOpen(false);};
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();setOpen(false);trigger.current?.focus();}};
    document.addEventListener('pointerdown',outside);root.current?.addEventListener('keydown',escape);
    const element=root.current;
    return()=>{document.removeEventListener('pointerdown',outside);element?.removeEventListener('keydown',escape);};
  },[open]);
  return <div className="stake-boost-picker" ref={root}>
    <button ref={trigger} type="button" className={'boost-count '+(selectedId?'has-boost':'')} aria-label={`${choices.length} boosts available${appliedPercent?`, ${appliedPercent}% applied`:''}`} aria-expanded={open} aria-controls={id} disabled={busy} onClick={()=>setOpen(value=>!value)}>
      <Icon name="gift" size={15}/><b>{choices.length}</b>
    </button>
    <span className="stake-boost-caption">{selectedId&&appliedPercent?`${appliedPercent}% Boost Applied`:'Available Boosts'}</span>
    <div className={'boost-dropdown '+(open?'is-open':'')} inert={!open} aria-hidden={!open}>
      <div><section id={id} className="boost-options" aria-label="Available Profit Boosts">
        <strong>Profit Boosts</strong>
        {!choices.length&&<p>No boosts qualify for these selections.</p>}
        {choices.map(choice=><button type="button" key={choice.id} className={'boost-choice '+(selectedId===choice.id?'selected':'')} disabled={busy} aria-pressed={selectedId===choice.id}
          onClick={async()=>{if(await onSelect(choice.id)){setOpen(false);trigger.current?.focus();}}}>
          <span><strong>{choice.title}</strong><small>{choice.reason}</small></span><b>{choice.percent}%{selectedId===choice.id&&<small>Applied</small>}</b>
        </button>)}
        {selectedId&&<button className="text-button" type="button" disabled={busy} onClick={async()=>{if(await onSelect('')){setOpen(false);trigger.current?.focus();}}}>Remove Boost</button>}
      </section></div>
    </div>
  </div>;
}
