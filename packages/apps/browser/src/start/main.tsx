import { createRoot } from 'react-dom/client';
import 'remochi/css';
import './start.css';
import { StartPage } from './StartPage';

createRoot(document.getElementById('root')!).render(<StartPage />);
