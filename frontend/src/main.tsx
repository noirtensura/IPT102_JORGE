import { createRoot } from 'react-dom/client';
import Scanner from './pages/Scanner';
import './scanner.css';

export function mountScanner(container: HTMLElement) {
  const root = createRoot(container);
  root.render(<Scanner />);
  return () => root.unmount();
}
