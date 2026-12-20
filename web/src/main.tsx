import './v4/styles.css';
import { mountV4App } from './v4/mountV4';

const rootEl = document.getElementById('root');
if (rootEl) {
  mountV4App(rootEl);
}
