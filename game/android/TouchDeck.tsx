import React, {useState} from 'react';
import {MoveArt} from './CardArt';
import {Modal} from './SharedUI';
import {groups} from './interaction';
import type {DesktopView, Manual, Option} from './types';
import type {PlayedMove} from './view-loop';

type Props = {
  view: DesktopView;
  manual: Manual;
  entries: Option[];
  resources: {id:string; name:string; value:string; icon:string}[];
  categories: Record<Option['ui_group'], string>;
  reasons: Record<string, string>;
  previous?: PlayedMove;
  opponentLast?: PlayedMove;
  disabled: boolean;
  onSelect: (entry:string) => void;
  onSubmit: () => void;
};

// Keep the upstream order and flags. Looking at a grey card never changes the pending move.
export function TouchDeck({view,manual,entries,resources,categories,reasons,previous,opponentLast,disabled,onSelect,onSubmit}:Props) {
  const [inspect, setInspect] = useState<Option|null>(null);
  const selected = entries.find(o => o.entry_id === view.selected_entry_id);
  const reason = (o:Option) => reasons[o.reason_code || ''] || '暂不符合使用条件';
  const description = (o:Option) => manual.entries.find(e => e.entry_id === o.entry_id)?.description;
  const enhanced = view.participants.find(p => p.player_id === view.self_id)?.resources.enhanced_xiao;
  const displayName = (o:Option) => enhanced && o.entry_id === 'Xiao' ? '强化削' : o.name;

  return <section className="touch-deck" aria-label="出牌操作区">
    <ul className="touch-stock" aria-label="本拍资源">
      {resources.map(item => <li key={item.id}><MoveArt entryId={item.icon}/><span>{item.name}</span><strong>{item.value}</strong></li>)}
    </ul>
    <div className="touch-groups">
      {groups.map(group => {
        const cards = entries.filter(o => o.ui_group === group);
        return <section className={'touch-group '+group} key={group}>
          <h3>{categories[group]} <span>{cards.filter(o=>o.available).length} / {cards.length}</span></h3>
          <div className="touch-grid">
            {cards.map(o=>{
              const name=o.entry_id==='Charge'?'攒':displayName(o);
              const split=name.indexOf('·');
              return <button type="button" key={o.entry_id} data-entry={o.entry_id}
                className={'touch-card'+(o.available?'':' locked')} disabled={disabled}
                aria-pressed={selected?.entry_id===o.entry_id}
                aria-label={o.available?'选择 '+name:'查看 '+name+' 不可用原因，'+reason(o)}
                onClick={()=>o.available?onSelect(o.entry_id):setInspect(o)}>
                <MoveArt entryId={o.entry_id}/>
                {split!==-1&&<small>{name.slice(0,split)}</small>}
                <strong className={name.slice(split+1).length>4?'wide':''}>{name.slice(split+1)}</strong>
              </button>;
            })}
          </div>
        </section>;
      })}
    </div>
    <footer className="touch-actions">
      {selected?
        <button className="touch-read" onClick={()=>setInspect(selected)} aria-label={'查看'+displayName(selected)+'详情'}>
          <MoveArt entryId={selected.entry_id} full/>
          <span><strong>{displayName(selected)}</strong><small>消耗 {selected.cost_text}</small></span>
          <em>招式详情 ›</em>
        </button>:
        <div className="touch-help">
          <strong>{previous&&opponentLast?'上拍　你 · '+previous.name+'　对手 · '+opponentLast.name:'选择本拍招式'}</strong>
          <span>轻点选招，点灰牌查看使用条件</span>
        </div>}
      <button className="touch-submit" disabled={!selected||disabled} onClick={onSubmit}>确认出招</button>
    </footer>
    {inspect&&<Modal title={displayName(inspect)} className="move-info" onClose={()=>setInspect(null)}>
      <section>
        <MoveArt entryId={inspect.entry_id} full/>
        <div>
          <strong className={inspect.available?'can-play':'cannot-play'}>{inspect.available?'本拍可用':'本拍不可用 · '+reason(inspect)}</strong>
          <p>{description(inspect)}</p>
          <dl><dt>资源要求</dt><dd>{inspect.requirement_text}</dd><dt>出招消耗</dt><dd>{inspect.cost_text}</dd></dl>
        </div>
      </section>
    </Modal>}
  </section>;
}
