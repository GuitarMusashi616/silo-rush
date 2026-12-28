import { render } from 'preact';
import { App } from './ui/App';
import { GameStore } from './ui/store';
import { Online } from './ui/online';
import './ui/styles.css';
import { installTooltips } from './ui/tooltip';

const store = new GameStore();
const online = new Online(store);
store.start();
render(<App store={store} online={online} />, document.getElementById('app')!);
installTooltips();

// Handy for debugging in the browser console.
(window as unknown as { silo: GameStore }).silo = store;
