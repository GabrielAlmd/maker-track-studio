import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import Preview from './Preview';
import '../../src/index.css';
import './preview.css';
import './direction-c.css';

createRoot(document.getElementById('root')).render(<BrowserRouter><Preview /></BrowserRouter>);
