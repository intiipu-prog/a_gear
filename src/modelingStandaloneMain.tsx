import { createRoot } from 'react-dom/client';
import ModelingStandaloneApp from './ModelingStandaloneApp';
import { ErrorBoundary } from './components/ErrorBoundary';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <ModelingStandaloneApp />
  </ErrorBoundary>
);
