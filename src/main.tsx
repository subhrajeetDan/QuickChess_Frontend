import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import App from './App.tsx';
import './index.css';
import { SessionProvider } from './session/SessionProvider.tsx';

// A "data router" (not <BrowserRouter>) so pages can block leaving (useBlocker): the game page
// asks before leaving a game nobody has joined yet. All routes stay in App's <Routes>.
const router = createBrowserRouter([
  {
    path: '*',
    element: (
      <SessionProvider>
        <App />
      </SessionProvider>
    ),
  },
]);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
