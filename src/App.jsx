import { lazy, Suspense, useState } from 'react';
import { StageView } from './stage/StageView.jsx';

const ScaleView = lazy(() => import('./scale/ScaleView.jsx').then((mod) => ({ default: mod.ScaleView })));

export function App() {
  const [tool, setTool] = useState('stage');
  const [frame, setFrame] = useState(null);
  const [scaleUsed, setScaleUsed] = useState(false);

  function openScale() {
    setScaleUsed(true);
    setTool('scale');
  }

  function useInScale(file) {
    setFrame({ file, id: Date.now() });
    setScaleUsed(true);
    setTool('scale');
  }

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <span>Forge</span>
          <small>Stage and Scale</small>
        </div>
        <nav>
          <button type="button" className={tool === 'stage' ? 'is-on' : ''} aria-label="Stage" aria-pressed={tool === 'stage'} onClick={() => setTool('stage')}>
            Stage
          </button>
          <button type="button" className={tool === 'scale' ? 'is-on' : ''} aria-label="Scale" aria-pressed={tool === 'scale'} onClick={openScale}>
            Scale
          </button>
        </nav>
      </header>
      <div className="tool" hidden={tool !== 'stage'}>
        <StageView onUseInScale={useInScale} />
      </div>
      <div className="tool" hidden={tool !== 'scale'}>
        {scaleUsed ? (
          <Suspense fallback={<p className="status" role="status">Loading Scale…</p>}>
            <ScaleView incoming={frame} />
          </Suspense>
        ) : null}
      </div>
    </div>
  );
}
