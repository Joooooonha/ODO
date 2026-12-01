import { RouterProvider } from '@tanstack/react-router';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createAppRouter } from './app/router';
import './styles/tokens.css';
import './styles/global.css';

// 실제 앱은 항상 로그인을 요구한다(로그인 화면 말고는 모두)
const router = createAppRouter(undefined, { requireLogin: true });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
