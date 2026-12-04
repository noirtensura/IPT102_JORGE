import { useId, useRef, useState } from 'react';

export interface Choice {
  value: string;
  label: string;
  group?: string;
}

export default function ChoicePicker({ title, choices, value, triggerText, onSelect, search }: {
  title: string;
  choices: Choice[];
  value?: string;
  triggerText?: string;
  onSelect: (value: string) => void;
  search?: boolean;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState('');
  const terms = query.toLowerCase().trim().split(/\s+/);
  const visible = choices.filter(choice => terms.every(term => choice.label.toLowerCase().includes(term)));
  const selected = choices.find(choice => choice.value === value);

  function select(choice: Choice) {
    dialog.current?.close();
    onSelect(choice.value);
  }

  return <>
    <button className="recognition-choice" type="button" aria-haspopup="dialog" aria-controls={id} aria-label={title}
      onClick={() => { setQuery(''); dialog.current?.showModal(); searchBox.current?.focus(); }}>
      <span>{triggerText ?? selected?.label ?? title}</span>
      <svg className="icon" aria-hidden="true"><use href="#i-chevron" /></svg>
    </button>
    <dialog id={id} className="modal recognition-choice-dialog" ref={dialog} aria-labelledby={`${id}-title`}>
      <div className="dialog-heading">
        <h2 id={`${id}-title`}>{title}</h2>
        <button className="icon-button" type="button" aria-label="Close choices" onClick={() => dialog.current?.close()}>
          <svg className="icon" aria-hidden="true"><use href="#i-close" /></svg>
        </button>
      </div>
      {search && <div role="search">
        <input ref={searchBox} type="search" placeholder="Search items" aria-label="Search items" value={query}
          onChange={event => setQuery(event.target.value)} onKeyDown={event => {
            if (event.nativeEvent.isComposing || !['ArrowDown', 'Enter'].includes(event.key)) return;
            event.preventDefault();
            if (event.key === 'Enter' && visible.length === 1) select(visible[0]);
            else list.current?.querySelector('button')?.focus();
          }} />
      </div>}
      <ul className="recognition-choice-list" ref={list}>
        {visible.map(choice => <li key={choice.value}>
          <button type="button" data-value={choice.value} data-selected={choice.value === value} onClick={() => select(choice)}>
            <span>{choice.label}{choice.group && <small>{choice.group}</small>}</span>
            {choice.value === value && <svg className="icon" aria-label="Selected" role="img"><use href="#i-check" /></svg>}
          </button>
        </li>)}
      </ul>
      {!visible.length && <p role="status">No items match your search.</p>}
    </dialog>
  </>;
}
