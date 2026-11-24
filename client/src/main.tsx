import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { useGameStore } from './store/useGameStore.ts'
import { multiplayerService } from './services/multiplayerService.ts'
import { socketClient } from './services/socket.ts'

if (typeof window !== 'undefined' && import.meta.env.DEV) {
  (window as any).useGameStore = useGameStore;
  (window as any).multiplayerService = multiplayerService;
  (window as any).socketClient = socketClient;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
