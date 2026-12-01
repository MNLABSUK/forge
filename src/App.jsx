import { useState } from 'react';
import { ScaleView } from './scale/ScaleView.jsx';
import { StageView } from './stage/StageView.jsx';

export function App() {
  const [tool, setTool] = useState('stage');
  const [frame, setFrame] = useState(null);

  function useInScale(file) {
    setFrame({ file, id: Date.now() });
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
          <button type="button" className={tool === 'stage' ? 'is-on' : ''} onClick={() => setTool('stage')}>
            Stage
          </button>
          <button type="button" className={tool === 'scale' ? 'is-on' : ''} onClick={() => setTool('scale')}>
            Scale
          </button>
        </nav>
      </header>
      <div className="tool" hidden={tool !== 'stage'}>
        <StageView onUseInScale={useInScale} />
      </div>
      <div className="tool" hidden={tool !== 'scale'}>
        <ScaleView incoming={frame} />
      </div>
    </div>
  );
}
