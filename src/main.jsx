import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// 🚨 THIS LINE IS ESSENTIAL FOR TAILWIND TO WORK 🚨
import './index.css' 
import App from './App.jsx'

const container = document.getElementById('root');
if (container) {
  createRoot(container).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
} else {
  console.error("Failed to find the root element.");
}