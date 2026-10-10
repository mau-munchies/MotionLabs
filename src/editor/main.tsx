// bundled fonts (Inter + display families)
import '../render/fonts';
import './styles.css';
import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { DialogHost } from './ui/Dialog';
import { ToastHost } from './ui/Toast';

const Kit = import.meta.env.DEV && new URLSearchParams(location.search).get('ui') === 'kit' ? lazy(() => import('./ui/Kit').then(m => ({ default: m.Kit }))) : null;

createRoot(document.getElementById('root')!).render(<><App />{Kit && <Suspense><Kit /></Suspense>}<DialogHost /><ToastHost /></>);
