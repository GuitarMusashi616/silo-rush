import { render } from 'preact';
import { App } from './ui/App';
import { GameStore } from './ui/store';
import './ui/styles.css';
import { installTooltips } from './ui/tooltip';

const store = new GameStore();
store.start();
render(<App store={store} />, document.getElementById('app')!);
installTooltips();

// Handy for debugging in the browser console.
(window as unknown as { silo: GameStore }).silo = store;
