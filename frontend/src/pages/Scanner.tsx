import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import CameraScanner from '../components/CameraScanner';
import ImageUploader from '../components/ImageUploader';
import { getCatalog, getHealth } from '../services/api';
import type { Catalog } from '../types';

const tabs = [{ id: 'upload', label: 'Upload photo' }, { id: 'camera', label: 'Live camera' }] as const;
type Tab = (typeof tabs)[number]['id'];

export default function Scanner() {
  const [tab, setTab] = useState<Tab>('upload');
  const [catalog, setCatalog] = useState<Catalog>();
  const [connection, setConnection] = useState('Checking detection service…');
  const [available, setAvailable] = useState<boolean>();
  const [attempt, setAttempt] = useState(0);
  const tabList = useRef<HTMLDivElement>(null);
  const infoDialog = useRef<HTMLDialogElement>(null);
  const recheck = useCallback(() => setAttempt(value => value + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    setConnection('Checking detection service…');
    setAvailable(undefined);
    void getHealth(controller.signal).then(({ model_loaded }) => {
      if (controller.signal.aborted) return;
      setAvailable(model_loaded);
      setConnection(model_loaded ? 'Detection service ready' : 'Detection model unavailable');
    }).catch(error => {
      if (controller.signal.aborted) return;
      setAvailable(false);
      setConnection(error.message);
    });
    void getCatalog(controller.signal).then(result => { if (!controller.signal.aborted) setCatalog(result); }).catch(() => {});
    return () => controller.abort();
  }, [attempt]);

  function moveTab(event: KeyboardEvent<HTMLButtonElement>) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 'upload' : event.key === 'End' ? 'camera' : tab === 'upload' ? 'camera' : 'upload';
    setTab(next);
    tabList.current?.querySelector<HTMLButtonElement>(`#recognition-tab-${next}`)?.focus();
  }

  return <section className="panel recognition-panel" aria-label="Multi-object waste scanner">
    <div className="recognition-toolbar">
      <div className="mode-tabs" role="tablist" aria-label="Image source" ref={tabList}>
        {tabs.map(({ id, label }) => <button key={id} className="mode-tab" id={`recognition-tab-${id}`} role="tab"
          aria-selected={tab === id} aria-controls="recognition-tab-panel" tabIndex={tab === id ? 0 : -1} onKeyDown={moveTab} onClick={() => setTab(id)}>{label}</button>)}
      </div>
      <div className="recognition-status">
        <p role="status" data-available={available} title={connection}>
          {available === undefined ? 'Connecting…' : available ? 'Scanner ready' : 'Scanner unavailable'}
        </p>
        {available === false && <button className="text-button" onClick={recheck}>Retry</button>}
        <button className="text-button" onClick={() => infoDialog.current?.showModal()}>Model & privacy</button>
      </div>
    </div>
    <div id="recognition-tab-panel" role="tabpanel" aria-labelledby={`recognition-tab-${tab}`}>
      {tab === 'upload' ? <ImageUploader catalog={catalog} onConnectionChange={() => { if (!available) recheck(); }} /> : <CameraScanner catalog={catalog} />}
    </div>
    <dialog className="modal recognition-info" ref={infoDialog} aria-labelledby="recognition-info-title">
      <div className="dialog-heading"><h2 id="recognition-info-title">Model & privacy</h2>
        <form method="dialog"><button className="icon-button" aria-label="Close model and privacy information"><svg className="icon" aria-hidden="true"><use href="#i-close" /></svg></button></form>
      </div>
      <p>Photos and camera frames go to the detection server for analysis and are discarded after use.</p>
      {catalog && <>
        <h3>Supported objects</h3>
        <p>{catalog.classes.map(({ object_name }) => object_name).join(', ')}.</p>
        <p>Use manual guidance for {catalog.unsupported.join(', ')}. Check bottle and container materials yourself.</p>
      </>}
    </dialog>
  </section>;
}
